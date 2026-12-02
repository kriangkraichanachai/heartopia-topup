import {shopEntries} from "./shop-prices.js";
import { packs } from "./markets.js";
import { checkoutPanel } from "./checkout.js";

const el = id => document.getElementById(id);
const dateText = time => new Intl.DateTimeFormat("th-TH", {dateStyle:"medium", timeStyle:"short"}).format(time);
const baht = new Intl.NumberFormat("th-TH", {style:"currency", currency:"THB"});
const formatLocal = value => value.toLocaleString("th-TH", {maximumFractionDigits:2});
// THB snapshot from open.er-api.com/v6/latest/THB, in local currency per baht.
const sourceRates = {time:1796169752000, rates:{
  THB:1, JPY:4.724835, KRW:39.143453, TWD:0.970289, MYR:0.121878,
  PHP:1.881486, IDR:541.122456, PKR:8.161956, SGD:0.038114
}};
const validAmount = val => Number.isFinite(val) && val > 0;
function cached(key) {
  try { return JSON.parse(localStorage.getItem("heartopia.compare.1."+key)); } catch { return null; }
}
function remember(key, value) {
  try { localStorage.setItem("heartopia.compare.1."+key, JSON.stringify(value)); } catch { /* Still show the result for this visit. */ }
}
function validRates(fx) {
  return validAmount(fx?.time) && fx.time <= Date.now()+300000 &&
    fx.rates?.THB === 1 && ["TWD","PHP","MYR","SGD"].every(currency => validAmount(fx.rates[currency]));
}
function withFallbackRates(snapshot) {
  const rates={...snapshot.rates};
  const fallback=[];
  for (const [currency,rate] of Object.entries(sourceRates.rates)) {
    if (validAmount(rates[currency])) continue;
    rates[currency]=rate;
    fallback.push(currency);
  }
  return {...snapshot,rates,fallback};
}
const savedFx = cached("fx");
let fx = withFallbackRates(validRates(savedFx) && savedFx.time > sourceRates.time ? savedFx : sourceRates);
const quotes = new Map();
const targetMarkets = [
  ["th","ไทย","THB"], ["jp","ญี่ปุ่น","JPY"], ["kr","เกาหลีใต้","KRW"],
  ["tw","ไต้หวัน","TWD"], ["my","มาเลเซีย","MYR"],
  ["ph","ฟิลิปปินส์","PHP"], ["id","อินโดนีเซีย","IDR"], ["pk","ปากีสถาน","PKR"]
];
const shopMarkets = [...targetMarkets, ["sg","สิงคโปร์","SGD"]].map(([code,country,currency]) =>
  ({id:"game-"+code, country, currency, shop:"ร้าน XD", prices:{}}));
const existingCurrencies = new Set(shopMarkets.map(m => m.currency));
for (const currency of Intl.supportedValuesOf("currency")) {
  if (currency === "USD" || existingCurrencies.has(currency)) continue;
  shopMarkets.push({id:"game-"+currency.toLowerCase(),country:"หน้าร้าน "+currency,currency,shop:"ร้าน XD",prices:{}});
}
for (const m of shopMarkets) {
  // Older releases stored named markets and currency-only imports separately.
  for (const key of new Set([m.id,"game-"+m.currency.toLowerCase()])) {
    const saved=cached(key);
    if (saved?.origin!=="https://webpay.xd.com" || !validAmount(saved.time) || saved.time>Date.now()) continue;
    for (const [packId,amount] of Object.entries(saved.prices || {})) {
      applyShopPrice({currency:m.currency,packId,amount,time:saved.times?.[packId] ?? saved.time,origin:saved.origin});
    }
  }
}
let restoreId=sessionStorage.getItem("heartopia.pack");
let selected = packs.find(p=>p.id===restoreId) || packs[0];
const discovered=new Map(), variants=new Map();
let filter = "ทั้งหมด";
let showCountries = cached("showCountries") !== false;
const cards = new Map();
const checkout = checkoutPanel();
function priceKey(saved,pack) {
  if (saved?.prices[pack.id]) return pack.id;
  return pack.legacyId && variants.get(pack.legacyId)?.size===1 ? pack.legacyId : pack.id;
}
function offers(pack) {
  return shopMarkets.flatMap(m => {
    const saved = quotes.get(m.id);
    const key=priceKey(saved,pack);
    const amount = (saved ? saved.prices : m.prices)[key];
    if (!validAmount(amount) || !validAmount(fx.rates[m.currency])) return [];
    return [{m, amount, cents:Math.round(amount / fx.rates[m.currency] * 100),
      date:saved ? "อ่านราคา "+dateText(saved.times?.[key] ?? saved.time) : m.date}];
  }).sort((a,b)=>a.cents-b.cents);
}
function lowest(rows) {
  if (new Set(rows.map(r=>r.m.country)).size < 2) return null;
  const first = rows[0];
  const sellers = rows.filter(row => row.cents === first.cents)
    .map(({m}) => m.shop + " " + m.country);
  return { sellers:sellers.join(" / "), total:baht.format(first.cents/100) };
}
function node(tag, className, text) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text) element.textContent = text;
  return element;
}
function render(picked=false) {
  el("other-packs").hidden=!Array.from(discovered.values()).some(p=>p.category==="แพ็กอื่น");
  sessionStorage.setItem("heartopia.pack",selected.id);
  for (const [pack, card] of cards) {
    card.hidden = variants.has(pack.id) || (filter !== "ทั้งหมด" && filter !== pack.category);
    card.setAttribute("aria-pressed",String(pack===selected));
    const rows = offers(pack);
    card.querySelector(".price").textContent = rows.length ? baht.format(rows[0].cents/100) : "รอราคาเปรียบเทียบ";
    const place = card.querySelector(".place");
    place.replaceChildren();
    place.hidden = !showCountries || !rows.length;
    if (rows.length && showCountries) {
      const shown = new Set();
      for (const {m, amount, cents} of rows) {
        if (cents !== rows[0].cents) break;
        const key = [m.country, amount, m.currency].join("/");
        if (shown.has(key)) continue;
        shown.add(key);
        const line = node("span", "market-line");
        line.append(node("b","market-code",m.id.replace(/^game-/,"").split("-")[0].toUpperCase()),
          node("span","market-name",m.country),node("span","local-price",formatLocal(amount)+" "+m.currency));
        place.append(line);
      }
    }
    card.setAttribute("aria-label", [pack.name, card.querySelector(".price").textContent,
      ...Array.from(place.children, line => Array.from(line.children, part => part.textContent).join(" "))
    ].join(" · "));
  }
  el("catalog-summary").textContent=selected.name;
  const rows=offers(selected), best=lowest(rows);
  checkout.select(selected, fx.rates, rows[0]?.m, picked);
  el("winner").textContent=best ? "ราคาต่ำสุดในตลาด XD ที่เทียบได้ · "+best.sellers+" ≈ "+best.total :
    rows.length ? "มีราคา XD จาก "+rows[0].m.country+" ตลาดเดียว · รอราคาแพ็กเดียวกันจากตลาดอื่น" : "ยังมีราคาไม่พอสำหรับเทียบข้ามประเทศ";
  el("mobile-summary").textContent="ดูราคา XD ทุกตลาดของ "+selected.name+" ↓";
  el("comparison-info").textContent = "แพ็กที่เลือกเทียบได้ "+new Set(rows.map(r=>r.m.country)).size+" ตลาด · เรทกลาง "+dateText(fx.time);
  el("ranking").replaceChildren(...rows.map(({m,amount,cents,date})=>{
    const row=node("li");
    const link=node(m.url?"a":"span","",m.country+" · "+m.shop);
    if (m.url) {link.href=m.url; link.target="_blank"; link.rel="noopener";}
    row.append(link,node("strong","",formatLocal(amount)+" "+m.currency+" · ≈ "+baht.format(cents/100)),node("small","",date));
    return row;
  }));
  const available = new Set(rows.map(row => row.m.country));
  const missingPack=[], missingRate=[], unseen=[];
  for (const [code,country,currency] of targetMarkets) {
    if (available.has(country)) continue;
    const saved=quotes.get("game-"+code);
    if (validAmount(saved?.prices[priceKey(saved,selected)])) missingRate.push(country+" ("+currency+")");
    else if (saved) missingPack.push(country);
    else unseen.push(country);
  }
  const count=targetMarkets.length-missingPack.length-missingRate.length-unseen.length;
  el("target-status").textContent=[
    "ราคาเทียบเป็นบาทได้สำหรับแพ็กนี้ "+count+"/"+targetMarkets.length+" ตลาดหลัก",
    missingRate.length && "มีราคาแพ็กแล้ว รอเรท "+missingRate.join(", "),
    missingPack.length && "มีราคาแพ็กอื่นแล้ว ยังขาดราคาของแพ็กนี้ใน "+missingPack.join(", "),
    unseen.length && "ยังไม่มีราคา XD ที่บันทึกไว้สำหรับ "+unseen.join(", ")
  ].filter(Boolean).join(" · ");
  el("rate-note").textContent="เรทกลาง ณ "+dateText(fx.time)+(fx.fallback.length
    ? " · "+fx.fallback.join(", ")+" ใช้เรทสำรอง ณ "+dateText(sourceRates.time) : "");
}
function addCard(pack) {
  const card=node("button","pack"); card.type="button";
  const heading = node("span", "pack-heading");
  if (pack.category === "เพชรหัวใจ") {
    const [base, bonus] = (pack.legacyId || pack.id).split("+").map(Number);
    heading.append(node("strong","pack-count",formatLocal(base)), node("span","pack-unit","เพชรหัวใจ"));
    if (bonus) {
      card.append(node("span","bonus-chip","โบนัส +"+formatLocal(bonus)));
      card.classList.add("with-bonus");
      heading.append(node("span","pack-total","รวม "+formatLocal(base+bonus)+" เพชรหัวใจ"));
    }
  } else {
    heading.append(node("strong","member-name",pack.name));
  }
  card.append(heading,node("span","price"),node("span","place"));
  card.onclick=()=>{
    restoreId=null;
    selected=pack;
    render(true);
    el("checkout-title").focus();
  };
  cards.set(pack,card); el("catalog-packs").append(card);
}
for (const pack of packs) addCard(pack);
function registerPack(row) {
  if (!row.packId.startsWith("xd:") || !row.name) return;
  const known=packs.find(p=>p.id===row.legacyId);
  let pack=discovered.get(row.packId);
  if (!pack) {
    pack={id:row.packId,sku:row.packId.slice(3),name:row.name,category:"แพ็กอื่น"};
    discovered.set(pack.id,pack);
    addCard(pack);
  }
  if (known && !pack.legacyId) {
    pack.legacyId=known.id; pack.name=known.name; pack.category=known.category;
    if (!variants.has(known.id)) variants.set(known.id,new Set());
    variants.get(known.id).add(pack.id);
    if (variants.get(known.id).size>1) {
      for (const id of variants.get(known.id)) discovered.get(id).requiresSku=true;
    }
    cards.get(pack).remove();
    addCard(pack);
    cards.get(known).after(cards.get(pack));
    if (selected===known) selected=pack;
  }
  if (restoreId===pack.id) {selected=pack;restoreId=null;}
}
const countryButton = el("toggle-countries");
function countryLabel() {
  countryButton.textContent = showCountries ? "ซ่อนประเทศบนการ์ด" : "แสดงประเทศบนการ์ด";
  countryButton.setAttribute("aria-expanded", String(showCountries));
}
countryLabel();
countryButton.onclick = () => {
  showCountries = !showCountries;
  remember("showCountries", showCountries);
  countryLabel();
  render();
};
for (const label of ["ทั้งหมด","เพชรหัวใจ","สมาชิก","แพ็กอื่น"]) {
  const btn=node("button","",label); btn.type="button";
  if (label==="แพ็กอื่น") {btn.id="other-packs";btn.hidden=true;}
  btn.setAttribute("aria-pressed",String(filter===label));
  btn.onclick=()=>{
    filter=label;
    restoreId=null;
    if (label!=="ทั้งหมด" && selected.category!==label)
      selected=Array.from(cards.keys()).find(p=>p.category===label && !variants.has(p.id)) || selected;
    for (const other of el("filters").children) other.setAttribute("aria-pressed",String(other===btn));
    render();
  };
  el("filters").append(btn);
}
async function get(url) {
  const response=await fetch(url,{credentials:"omit",referrerPolicy:"no-referrer",redirect:"error",cache:"no-store",signal:AbortSignal.timeout(10000)});
  if (!response.ok) throw Error("Source unavailable");
  return response;
}
async function refreshFx() {
  const json=await (await get("https://open.er-api.com/v6/latest/THB")).json();
  const next={time:json.time_last_update_unix*1000,rates:json.rates};
  if (json.result!=="success" || json.base_code!=="THB" || !validRates(next) || next.time < fx.time) throw Error("Invalid rates");
  fx=withFallbackRates(next); remember("fx",next);
}
async function refreshPrices() {
  const button=el("refresh-prices");
  if(button.disabled) return;
  button.disabled=true;
  el("refresh-status").textContent="กำลังอ่านเรทกลางใหม่…";
  try {
    await refreshFx();
    el("refresh-status").textContent="อัปเดตเรทกลางแล้ว";
  } catch {
    el("refresh-status").textContent="ใช้เรทกลางที่บันทึกไว้";
  } finally {button.disabled=false;render();}

}
el("refresh-prices").onclick=refreshPrices;

function applyShopPrice(row) {
  if (row.origin !== "https://webpay.xd.com") return;
  const market=shopMarkets.find(m=>m.currency===row.currency);
  if (!market || !validAmount(row.amount)) return;
  if (row.packId.startsWith("xd:")) registerPack(row);
  const prev=quotes.get(market.id);
  const previousTime=prev?.times?.[row.packId] ?? (prev?.prices?.[row.packId] ? prev.time : 0);
  if (previousTime > row.time) return;
  const times=prev?.times || Object.fromEntries(Object.keys(prev?.prices || {}).map(id=>[id,prev.time]));
  quotes.set(market.id,{time:Math.max(prev?.time || 0,row.time),origin:row.origin,
    prices:{...prev?.prices,[row.packId]:row.amount},times:{...times,[row.packId]:row.time}});
  market.url=row.origin+"/heartopia";
}
if (globalThis.chrome?.storage?.local) {
  chrome.storage.onChanged.addListener((changes,area)=>{
    if (area!=="local") return;
    for (const [key,change] of Object.entries(changes)) {
      if (key.startsWith("xd.price.") && change.newValue) {
        applyShopPrice(change.newValue);
        el("catalog-sync").textContent="อ่านแพ็กจากแท็บร้าน XD แล้ว";
      }
    }
    render();
  });
  chrome.storage.local.get(null).then(data=>{
    for (const [key,row] of Object.entries(data)) if (key.startsWith("xd.price.")) applyShopPrice(row);
    render();
  });
}

async function importShop() {
  const id=location.hash.match(/^#import=([a-f0-9-]{36})$/i)?.[1];
  if (!id) return;
  const draft=(await chrome.storage.session.get(id))[id];
  el("shop-import").hidden=false;
  const message=el("import-status"), select=el("import-market");
  el("market-label").hidden=true;
  message.textContent="ยังอ่านราคาแพ็กที่เทียบได้จากแท็บร้านไม่ได้ เปิดหน้าที่เห็นชื่อแพ็กและราคาแล้วกดไอคอนอีกครั้ง";
  if (!Array.isArray(draft?.rows) || Date.now()-draft.time>30*60*1000) return;
  const candidates=new Set();
  for (const row of shopEntries(draft)) {
    candidates.add(row.currency);
    applyShopPrice({...row,time:draft.time,origin:draft.origin});
  }
  if (!candidates.size) return;
  render();
  const choices=shopMarkets.filter(m=>candidates.has(m.currency));
  const connect = market => {
    checkout.connect(draft,market,fx.rates);
  };
  if (choices.length===1 && draft.origin==="https://webpay.xd.com") {
    message.textContent="อ่านราคาจากแท็บร้าน "+choices[0].currency+" แล้ว";
  }
  else {
    el("market-label").hidden=false;
    select.add(new Option("ตามตลาดบนการ์ดแพ็ก",""));
    for (const m of choices) select.add(new Option(m.country+" · "+m.currency,m.id));
    message.textContent="อ่านราคาแล้ว · เลือกสกุลเงินเองได้สำหรับแพ็กที่กำลังดู";
    select.onchange=()=>{const market=choices.find(m=>m.id===select.value);if(market) connect(market);else render(true);};
  }
  await chrome.storage.session.remove(id);
  history.replaceState(null,"",location.pathname);
}
render();
window.addEventListener("hashchange",()=>{
  if (/^#import=[a-f0-9-]{36}$/i.test(location.hash)) location.reload();
});
refreshPrices();
if (globalThis.chrome?.runtime?.id) {
  const status=el("catalog-sync");
  el("catalog-shop").onclick=event=>{
    event.preventDefault();
    chrome.runtime.sendMessage({type:"focus-xd-shop"}).catch(()=>window.open(el("catalog-shop").href,"_blank","noopener"));
  };
  chrome.runtime.sendMessage({type:"sync-xd-catalog"}).then(result=>{
    status.textContent=result?.count ? "อ่านแพ็กจากแท็บร้าน XD แล้ว" :
      "รอรายการแพ็กจากร้าน XD · ถ้าร้านขอให้ล็อกอินหรือเลือกตัวละคร ให้ทำในแท็บร้าน";
  }).catch(()=>{status.textContent="เปิดแท็บร้าน XD เพื่ออ่านแพ็ก";});
}
importShop().catch(()=>{el("import-status").textContent="อ่านราคาที่ส่งมาจากแท็บร้านไม่ได้";});
