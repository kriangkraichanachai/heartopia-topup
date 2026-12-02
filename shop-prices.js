import {packs} from "./markets.js";
const currencies = Intl.supportedValuesOf("currency").filter(currency => currency !== "USD");
export function shopPrices(draft) {
  const aliases={KRW:["KRW","₩","원"],THB:["THB","฿"],TWD:["TWD","NTD","NT$"],SGD:["SGD","S$"],MYR:["MYR","RM"],PHP:["PHP","₱"]};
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
      const price=raw.normalize("NFKC").trim().toUpperCase();
      const symbol=(aliases[currency] || [currency]).find(s=>price.startsWith(s)||price.endsWith(s));
      if (!symbol) continue;
      const value=price.replace(symbol,"").trim();
      if (!/^(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d{1,2})?$/.test(value)) continue;
      const amount=Number(value.replaceAll(",",""));
      if (Number.isFinite(amount) && amount > 0) prices[pack.id]=amount;
    }
    if (Object.keys(prices).length) candidates.set(currency,prices);
  }
  return candidates;
}
