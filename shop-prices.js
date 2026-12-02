import {packs} from "./markets.js";
const currencies = Intl.supportedValuesOf("currency").filter(currency => currency !== "USD");
const aliases = {
  KRW:["KRW","₩","원"], THB:["THB","฿"], TWD:["TWD","NTD","NT$"], SGD:["SGD","S$"],
  MYR:["MYR","RM"], PHP:["PHP","₱"], IDR:["IDR","RP.","RP"], PKR:["PKR","PKRS.","PKRS"]
};
export function parseShopAmount(raw, currency) {
  const price = raw.normalize("NFKC").trim().toUpperCase();
  const tokens = aliases[currency] || [currency];
  for (const token of tokens) {
    let digits;
    if (price.startsWith(token)) digits = price.slice(token.length).trim();
    else if (price.endsWith(token)) digits = price.slice(0,-token.length).trim();
    else continue;
    if (currency === "IDR" && /^(?:\d+|\d{1,3}(?:\.\d{3})+)(?:,\d{1,2})?$/.test(digits)) {
      digits = digits.replaceAll(".","").replace(",",".");
    } else if (/^(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d{1,2})?$/.test(digits) ||
        (currency === "PKR" && /^\d{1,2}(?:,\d{2})+,\d{3}(?:\.\d{1,2})?$/.test(digits))) {
      digits = digits.replaceAll(",","");
    } else continue;
    const amount = Number(digits);
    if (Number.isFinite(amount) && amount > 0) return amount;
  }
  return null;
}
export function shopPrices(draft) {
  const candidates=new Map();
  for (const currency of currencies) {
    if (draft.origin==="https://webpay.starforce.tw" && currency!=="TWD") continue;
    const prices={};
    for (const [name,raw] of draft.rows) {
      const title=name.trim().replace(/\s*\+\s*/g,"+");
      const pack=packs.find(p=>title===p.name) || packs.find(p=>p.id===(
        title.match(/^(\d+(?:\+\d+)?)\s*(?:Heart Diamonds?|心鑽|เพชรหัวใจ)$/i)?.[1] ||
        title.match(/^GAMG (Junior|Formal) Membership$/i)?.[1].toLowerCase()));
      if (!pack) continue;
      const amount=parseShopAmount(raw,currency);
      if (amount !== null) prices[pack.id]=amount;
    }
    if (Object.keys(prices).length) candidates.set(currency,prices);
  }
  return candidates;
}
