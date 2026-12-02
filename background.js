import {shopEntries} from "./shop-prices.js";
import {readShopRows} from "./read-shop.js";

chrome.action.onClicked.addListener(async tab => {
  const url = chrome.runtime.getURL("app.html");
  const contexts = await chrome.runtime.getContexts({contextTypes:["TAB"],windowIds:[tab.windowId]});
  const pages = contexts.filter(page=>page.documentUrl?.split("#")[0]===url);
  if (/^https:\/\/webpay\.(xd\.com|starforce\.tw)\/heartopia\/?(?:[?#]|$)/.test(tab.url || "")) {
    let rows = [];
    let documentId;
    try {
      const [entry] = await chrome.scripting.executeScript({target:{tabId:tab.id},world:"MAIN",func:readShopRows});
      rows=entry?.result || [];
      documentId=entry?.documentId;
    } catch { /* The comparison page reports an unreadable shop. */ }
    const id=crypto.randomUUID();
    await chrome.storage.session.set({[id]:{origin:new URL(tab.url).origin,time:Date.now(),rows,tabId:tab.id,documentId}});
    if (pages.length===1) await chrome.tabs.update(pages[0].tabId,{active:true,url:url+"#import="+id});
    else await chrome.tabs.create({windowId:tab.windowId,url:url+"#import="+id});
    return;
  }
  const [existing] = pages;
  if (existing) await chrome.tabs.update(existing.tabId, {active: true});
  else await chrome.tabs.create({windowId: tab.windowId, url});
});


const shopUrl="https://webpay.xd.com/heartopia";
const shopPage=/^https:\/\/webpay\.xd\.com\/heartopia\/?(?:[?#]|$)/;
const snapshots=new Map();
const pending=new Map();
chrome.tabs.onRemoved.addListener(id=>snapshots.delete(id));

async function scan(tabId,documentId) {
  const target={tabId,...(documentId?{documentIds:[documentId]}:{})};
  const [entry]=await chrome.scripting.executeScript({target,world:"MAIN",func:readShopRows,args:[true]});
  if (!entry || !Array.isArray(entry.result)) return 0;
  const signature=JSON.stringify(entry.result), prev=snapshots.get(tabId);
  if (prev?.documentId===entry.documentId && prev.signature===signature) return prev.count;
  const origin="https://webpay.xd.com", time=Date.now(), updates={};
  for (const row of shopEntries({origin,rows:entry.result}))
    updates["xd.price."+row.currency+"."+row.packId]={...row,time,origin};
  const count=Object.keys(updates).length;
  if (count) await chrome.storage.local.set(updates);
  snapshots.set(tabId,{documentId:entry.documentId,signature,count});
  return count;
}
function queueScan(tabId,documentId) {
  const previous=pending.get(tabId) || Promise.resolve();
  const next=previous.catch(()=>{}).then(()=>scan(tabId,documentId));
  pending.set(tabId,next);
  const clear=()=>{if(pending.get(tabId)===next) pending.delete(tabId);};
  next.then(clear,clear);
  return next;
}
async function shopTabs() {
  return (await chrome.tabs.query({url:shopUrl+"*"})).filter(tab=>shopPage.test(tab.url || tab.pendingUrl));
}
async function findCheckoutTab({currency,packId,legacyId,preferredTabId}) {
  const origin="https://webpay.xd.com";
  const tabs=await shopTabs();
  tabs.sort((a,b)=>Number(b.id===preferredTabId)-Number(a.id===preferredTabId) || b.lastAccessed-a.lastAccessed);
  for (const tab of tabs) {
    try {
      const [entry]=await chrome.scripting.executeScript({target:{tabId:tab.id},world:"MAIN",func:readShopRows,args:[true]});
      const matches=Array.from(shopEntries({origin,rows:entry.result})).filter(row=>row.currency===currency &&
        (row.packId===packId || row.packId===legacyId || row.legacyId===packId));
      if (matches.length!==1) continue;
      return {tabId:tab.id,documentId:entry.documentId,origin,sku:matches[0].packId.startsWith("xd:")?matches[0].packId.slice(3):null};
    } catch { /* A tab may close or navigate while the catalog is being read. */ }
  }
  return null;
}
async function syncCatalog() {
  const tabs=await shopTabs();
  if (!tabs.length) {
    await chrome.tabs.create({url:shopUrl+"?lang=th_TH",active:false});
    return {opened:true,count:0};
  }
  const counts=await Promise.all(tabs.map(async tab=>{
    try {
      await chrome.scripting.executeScript({target:{tabId:tab.id},files:["observe-shop.js"]});
      return await queueScan(tab.id);
    } catch {return 0;}
  }));
  return {count:counts.reduce((a,b)=>a+b,0)};
}
async function focusShop() {
  if (syncing) await syncing;
  const [tab]=await shopTabs();
  if (tab) {
    await chrome.tabs.update(tab.id,{active:true});
    await chrome.windows.update(tab.windowId,{focused:true});
  } else await chrome.tabs.create({url:shopUrl+"?lang=th_TH"});
  return true;
}
let syncing;
chrome.runtime.onMessage.addListener((msg,sender,reply)=>{
  let task;
  if (msg?.type==="read-xd-catalog" && sender.frameId===0 && shopPage.test(sender.url || "")) {
    task=queueScan(sender.tab.id,sender.documentId);
  } else if (msg?.type==="find-checkout-tab" && sender.url?.split("#")[0]===chrome.runtime.getURL("app.html")) {
    task=findCheckoutTab(msg);
  } else if (msg?.type==="sync-xd-catalog" && sender.url?.split("#")[0]===chrome.runtime.getURL("app.html")) {
    syncing ??= syncCatalog().finally(()=>{syncing=null;});
    task=syncing;
  } else if (msg?.type==="focus-xd-shop" && sender.url?.split("#")[0]===chrome.runtime.getURL("app.html")) {
    task=focusShop();
  } else return;
  task.then(reply,()=>reply({error:true}));
  return true;
});
