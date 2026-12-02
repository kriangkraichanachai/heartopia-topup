import { markets, packs, readPrices } from "./markets.js";
import { checkoutPanel } from "./checkout.js";

const el = id => document.getElementById(id);
const dateText = time => new Intl.DateTimeFormat("th-TH", {dateStyle:"medium", timeStyle:"short"}).format(time);
const baht = new Intl.NumberFormat("th-TH", {style:"currency", currency:"THB"});
const formatLocal = value => value.toLocaleString("th-TH", {maximumFractionDigits:2});
const sourceRates = {time:1796083351000, rates:{THB:1,TWD:0.97016,PHP:1.879286,MYR:0.121669,SGD:0.038079}};
const validAmount = val => Number.isFinite(val) && val > 0;
function cached(key) {
  try { return JSON.parse(localStorage.getItem("heartopia.compare.1."+key)); } catch { return null; }
}
function remember(key, value) {
  try { localStorage.setItem("heartopia.compare.1."+key, JSON.stringify(value)); } catch { /* Still show the result for this visit. */ }
}
function validRates(fx) {
  return validAmount(fx?.time) && fx.time <= Date.now()+300000 &&
    fx.rates?.THB === 1 && markets.every(m => validAmount(fx.rates[m.currency]));
}
const savedFx = cached("fx");
let fx = validRates(savedFx) && savedFx.time > sourceRates.time ? savedFx : sourceRates;
const quotes = new Map();
const shopMarkets = markets.filter(m=>m.id!=="th-htp").map(m=>({...m,id:"game-"+m.id,shop:"ร้านเกม",prices:{}}));
const targetMarkets = [
  ["th","ไทย","THB"], ["jp","ญี่ปุ่น","JPY"], ["kr","เกาหลีใต้","KRW"],
  ["tw","ไต้หวัน","TWD"], ["my","มาเลเซีย","MYR"],
  ["ph","ฟิลิปปินส์","PHP"], ["id","อินโดนีเซีย","IDR"], ["pk","ปากีสถาน","PKR"]
];
for (const [code,country,currency] of targetMarkets) {
  if (!shopMarkets.some(m => m.country === country)) {
    shopMarkets.push({id:"game-"+code,country,currency,shop:"ร้าน XD",prices:{}});
  }
}
const existingCurrencies = new Set(markets.map(m => m.currency));
for (const currency of Intl.supportedValuesOf("currency")) {
  if (currency === "USD" || existingCurrencies.has(currency)) continue;
  shopMarkets.push({id:"game-"+currency.toLowerCase(),country:"หน้าร้าน "+currency,currency,shop:"ร้าน XD",prices:{}});
}
for (const m of shopMarkets) {
  const saved=cached(m.id);
  if (validAmount(saved?.time) && saved.time<=Date.now() && saved.prices &&
      ["https://webpay.xd.com","https://webpay.starforce.tw"].includes(saved.origin)) {
    m.url=saved.origin+"/heartopia";
    quotes.set(m.id,saved);
  }
}
for (const market of markets) {
  const saved = market.prefix && cached(market.id);
  if (validAmount(saved?.time) && saved.time <= Date.now() && packs.some(p => validAmount(saved.prices?.[p.id]))) quotes.set(market.id, saved);
}
let selected = packs.find(p=>p.id===sessionStorage.getItem("heartopia.pack")) || packs[0];
let filter = "ทั้งหมด";
let showCountries = cached("showCountries") !== false;
const cards = new Map();
const checkout = checkoutPanel();
function offers(pack) {
  return [...markets,...shopMarkets].flatMap(m => {
    const saved = quotes.get(m.id);
    const amount = (saved ? saved.prices : m.prices)[pack.id];
    if (!validAmount(amount) || !validAmount(fx.rates[m.currency])) return [];
    return [{m, amount, cents:Math.round(amount / fx.rates[m.currency] * 100),
      date:saved ? "อ่านราคา "+dateText(saved.time) : m.date}];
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
function render() {
  sessionStorage.setItem("heartopia.pack",selected.id);
  checkout.select(selected, fx.rates);
  for (const [pack, card] of cards) {
    card.hidden = filter !== "ทั้งหมด" && filter !== pack.category;
    card.setAttribute("aria-pressed",String(pack===selected));
    const rows = offers(pack);
    const best = lowest(rows);
    card.querySelector(".price").textContent = best?.total || "รอราคาเปรียบเทียบ";
    const place = card.querySelector(".place");
    place.replaceChildren();
    place.hidden = !showCountries || !best;
    if (best && showCountries) {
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
  el("winner").textContent=best ? "ราคาอ้างอิงต่ำสุด · "+best.sellers+" ≈ "+best.total : "ยังมีราคาไม่พอสำหรับเทียบข้ามประเทศ";
  el("mobile-summary").textContent="ดูราคาทุกร้านของ "+selected.name+" ↓";
  el("comparison-info").textContent = "แพ็กที่เลือกเทียบได้ "+new Set(rows.map(r=>r.m.country)).size+" ตลาด · เรทกลาง "+dateText(fx.time);
  el("ranking").replaceChildren(...rows.map(({m,amount,cents,date})=>{
    const row=node("li");
    const link=node(m.url?"a":"span","",m.country+" · "+m.shop);
    if (m.url) {link.href=m.url; link.target="_blank"; link.rel="noopener";}
    row.append(link,node("strong","",formatLocal(amount)+" "+m.currency+" · ≈ "+baht.format(cents/100)),node("small","",date));
    return row;
  }));
  const available = new Set(rows.map(row => row.m.country));
  const pending = targetMarkets.filter(([,country]) => !available.has(country)).map(([,country]) => country);
  el("target-status").textContent = "ราคาเทียบเป็นบาทได้สำหรับแพ็กนี้ "+(targetMarkets.length-pending.length)+"/"+targetMarkets.length+" ตลาดหลัก"+
    (pending.length ? " · รอราคาหรือเรทของ "+pending.join(", ") : "");
  el("rate-note").textContent="เรทกลาง ณ "+dateText(fx.time);
}
for (const pack of packs) {
  const card=node("button","pack"); card.type="button";
  const heading = node("span", "pack-heading");
  if (pack.category === "เพชรหัวใจ") {
    const [base, bonus] = pack.id.split("+").map(Number);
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
    selected=pack;
    render();
    el("checkout-title").focus();
  };
  cards.set(pack,card); el("catalog-packs").append(card);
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
for (const label of ["ทั้งหมด","เพชรหัวใจ","สมาชิก"]) {
  const btn=node("button","",label); btn.type="button";
  btn.setAttribute("aria-pressed",String(filter===label));
  btn.onclick=()=>{
    filter=label;
    if (label!=="ทั้งหมด" && selected.category!==label) selected=packs.find(p=>p.category===label);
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
  fx=next; remember("fx",next);
}
async function refreshPrices() {
  const button=el("refresh-prices");
  if(button.disabled) return;
  button.disabled=true;
  el("refresh-status").textContent="กำลังอ่านตารางราคาและเรทใหม่…";
  try {
    const stores=markets.filter(m=>m.prefix);
    const [fxResult,...results]=await Promise.allSettled([refreshFx(),...stores.map(async m=>{
      const html=await (await get(m.url)).text();
      const entry={prices:readPrices(html,m.prefix),time:Date.now()};
      quotes.set(m.id,entry); remember(m.id,entry);
    })]);
    const failed=stores.filter((_,i)=>results[i].status==="rejected");
    el("refresh-status").textContent=[
      "อ่านตาราง Joytify ได้ "+(stores.length-failed.length)+"/"+stores.length+" ประเทศ",
      failed.length ? "ใช้ราคาที่บันทึกไว้สำหรับ "+failed.map(m=>m.country).join(", ") : "",
      fxResult.status==="rejected" ? "ใช้เรทที่บันทึกไว้" : "อัปเดตเรทแล้ว"
    ].filter(Boolean).join(" · ");
    render();
  } finally {button.disabled=false;}
}
el("refresh-prices").onclick=refreshPrices;

async function importShop() {
  const id=location.hash.match(/^#import=([a-f0-9-]{36})$/i)?.[1];
  if (!id) return;
  const draft=(await chrome.storage.session.get(id))[id];
  el("shop-import").hidden=false;
  const message=el("import-status"), button=el("save-import"), select=el("import-market");
  button.disabled=true;
  el("market-label").hidden=true;
  message.textContent="ยังอ่านราคาแพ็กที่เทียบได้จากแท็บร้านไม่ได้ เปิดหน้าที่เห็นชื่อแพ็กและราคาแล้วกดไอคอนอีกครั้ง";
  if (!Array.isArray(draft?.rows) || Date.now()-draft.time>30*60*1000) return;
  const aliases={THB:["THB","฿"],TWD:["TWD","NTD","NT$"],SGD:["SGD","S$"],MYR:["MYR","RM"],PHP:["PHP","₱"]};
  const candidates=new Map();
  for (const m of shopMarkets) {
    if (draft.origin==="https://webpay.starforce.tw" && m.currency!=="TWD") continue;
    const prices={};
    for (const [name,raw] of draft.rows) {
      const title=name.trim().replace(/\s*\+\s*/g,"+");
      const pack=packs.find(p=>title===p.name) || packs.find(p=>p.id===(
        title.match(/^(\d+(?:\+\d+)?)\s*(?:Heart Diamonds?|心鑽|เพชรหัวใจ)$/i)?.[1] ||
        title.match(/^GAMG (Junior|Formal) Membership$/i)?.[1].toLowerCase()));
      if (!pack) continue;
      const price=raw.trim().toUpperCase();
      const symbol=(aliases[m.currency] || [m.currency]).find(s=>price.startsWith(s)||price.endsWith(s));
      if (!symbol) continue;
      const value=price.replace(symbol,"").trim();
      if (!/^(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d{1,2})?$/.test(value)) continue;
      const amount=Number(value.replaceAll(",",""));
      if (validAmount(amount)) prices[pack.id]=amount;
    }
    if (Object.keys(prices).length) candidates.set(m,prices);
  }
  if (!candidates.size) return;
  el("market-label").hidden=false;
  select.add(new Option("ยืนยันประเทศตามหน้าร้าน",""));
  for (const [m] of candidates) select.add(new Option(m.country+" · "+m.currency,m.id));
  message.textContent="ยืนยันประเทศที่เห็นในร้านเพื่อบันทึกราคาต่อแพ็ก";
  select.onchange=()=>{button.disabled=!select.value;};
  button.onclick=async()=>{
    const m=shopMarkets.find(item=>item.id===select.value);
    if (!m || !candidates.has(m)) return;
    const entry={origin:draft.origin,time:draft.time,prices:candidates.get(m)};
    m.url=entry.origin+"/heartopia"; quotes.set(m.id,entry); remember(m.id,entry);
    checkout.connect(draft,m,fx.rates);
    render(); button.disabled=true; select.disabled=true;
    message.textContent="เพิ่มราคา "+Object.keys(entry.prices).length+" แพ็กจาก "+m.country+" แล้ว";
    if (!validAmount(fx.rates[m.currency])) message.textContent+=" · รอเรท "+m.currency+" เพื่อเทียบเป็นบาท กดอัปเดตราคาและเรท";
    await chrome.storage.session.remove(id);
    history.replaceState(null,"",location.pathname);
  };
}
render();
window.addEventListener("hashchange",()=>{
  if (/^#import=[a-f0-9-]{36}$/i.test(location.hash)) location.reload();
});
refreshPrices();
importShop().catch(()=>{el("import-status").textContent="อ่านราคาที่ส่งมาจากแท็บร้านไม่ได้";});
