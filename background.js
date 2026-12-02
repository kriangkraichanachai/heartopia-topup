import {shopPrices} from "./shop-prices.js";
"use strict";

chrome.action.onClicked.addListener(async tab => {
  const url = chrome.runtime.getURL("app.html");
  const contexts = await chrome.runtime.getContexts({contextTypes:["TAB"],windowIds:[tab.windowId]});
  const pages = contexts.filter(page=>page.documentUrl?.split("#")[0]===url);
  if (/^https:\/\/webpay\.(xd\.com|starforce\.tw)\/heartopia\/?(?:[?#]|$)/.test(tab.url || "")) {
    // Only the product names and displayed prices are needed for comparison.
    let rows = [];
    let documentId;
    try {
      const [entry] = await chrome.scripting.executeScript({target:{tabId:tab.id},func:()=>{
        return [...document.querySelectorAll(".product-card")].filter(card =>
          card.getClientRects().length && getComputedStyle(card).visibility === "visible" &&
          !card.closest('[disabled],[aria-disabled="true"],.disabled,.sold-out') &&
          !/(?:限購|สต็อก|stock|max)\s*[:：]?\s*0\b/i.test(card.querySelector(".product-limit")?.innerText || "")
        ).map(card=>[card.querySelector(".product-name")?.innerText.trim(),card.querySelector(".product-price")?.innerText.trim()])
          .filter(([name,price])=>name && price);
      }});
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

chrome.runtime.onMessage.addListener((msg,sender,reply)=>{
  if (msg?.type!=="shop-prices" || sender.frameId!==0 ||
      !/^https:\/\/webpay\.(xd\.com|starforce\.tw)\/heartopia\/?(?:[?#]|$)/.test(sender.url || "")) return;
  const origin=new URL(sender.url).origin, time=Date.now(), updates={};
  if (origin !== "https://webpay.xd.com") return;
  for (const [currency,prices] of shopPrices({origin,rows:msg.rows})) {
    for (const [packId,amount] of Object.entries(prices))
      updates["xd.price."+currency+"."+packId]={currency,packId,amount,time,origin};
  }
  chrome.storage.local.set(updates).then(()=>reply(true),()=>reply(false));
  return true;
});
