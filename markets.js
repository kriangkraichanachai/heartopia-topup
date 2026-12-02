// Price lists use the same pack keys as the catalog. Amounts are per pack, in local currency.
export const packs = [
  ["20", "20 เพชรหัวใจ", "1F4H0gzK5"], ["60", "60 เพชรหัวใจ", "1F4H0Kjx5"],
  ["300+20", "300+20 เพชรหัวใจ", "1F4H18WFm"], ["680+50", "680+50 เพชรหัวใจ", "1F4H1w0Rz"],
  ["1280+90", "1280+90 เพชรหัวใจ", "1F4H1O585"], ["1980+150", "1980+150 เพชรหัวใจ", "1F4H25c2U"],
  ["3280+270", "3280+270 เพชรหัวใจ", "1F4H2mZ83"], ["6480+570", "6480+570 เพชรหัวใจ", "1F4H2Ea2P"],
  ["junior", "สมาชิกสมาคมลูกโอ๊กระดับต้น", "1F4K23DlN"], ["formal", "สมาชิกทางการลูกโอ๊กทองคำ", "1F4K1Iyzd"],
].map(([id, name, image]) => ({id, name, image, category: ["junior","formal"].includes(id) ? "สมาชิก" : "เพชรหัวใจ"}));

function market(id, country, currency, shop, url, date, amounts, prefix) {
  return {id, country, currency, shop, url, date, prefix,
    prices: Object.fromEntries(packs.map((pack, i) => [pack.id, amounts[i]]))};
}
const joy = "https://www.joytify.com/";
export const markets = [
  market("th-htp", "ไทย", "THB", "HTP", null, "เห็นในร้าน 1 ธ.ค. 2569",
    [15,35,169,369,699,1060,1760,3390,19,99]),
  market("tw", "ไต้หวัน", "TWD", "คู่มือ MyCard", "https://app.mycard520.com.tw/heartopia/", "ราคาในคู่มือ · ไม่ระบุเวลาอ่าน",
    [15,33,170,340,640,990,1640,3200,19,100]),
  market("th", "ไทย", "THB", "Joytify", joy+"th-th/heartopia", "ตารางร้าน 1 ธ.ค. 2569",
    [20.16,37.2,188.82,393.12,736.29,1120.27,1873.45,3599.69,20.99,120.62], "฿"),
  market("sg", "สิงคโปร์", "SGD", "Joytify", joy+"en-sg/heartopia", "ตารางร้าน 1 ธ.ค. 2569",
    [0.76,1.41,7.15,14.88,27.87,42.41,70.93,136.28,0.79,4.57], "S$"),
  market("ph", "ฟิลิปปินส์", "PHP", "Joytify", joy+"en-ph/heartopia", "ตารางร้าน 1 ธ.ค. 2569",
    [37.66,69.47,352.64,734.18,1375.08,2092.21,3498.85,6722.77,39.2,225.26], "₱"),
  market("my", "มาเลเซีย", "MYR", "Joytify", joy+"en-my/heartopia", "ตารางร้าน 26 พ.ย. 2569",
    [2.47,4.56,23.14,48.18,90.25,137.31,229.63,441.22,2.57,14.78], "RM"),
];

export function readPrices(html, prefix) {
  const prices = {};
  // Read public table text only. Remote markup is never inserted into an extension document.
  for (const [row] of html.matchAll(/<tr\b[^>]*>[\s\S]*?<\/tr>/gi)) {
    const cells = [...row.matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/gi)]
      .map(m => m[1].replace(/<[^>]*>/g, "").replace(/&nbsp;|&#160;|&#xA0;/gi, " ").trim());
    if (cells.length !== 2 || !cells[1].startsWith(prefix)) continue;
    const title = cells[0].replace(/^Heartopia\s+/i, "").replace(/\s*\+\s*/g, "+");
    const id = title.match(/^([\d+]+) Heart Diamonds?$/i)?.[1] ||
      title.match(/^GAMG (Junior|Formal) Membership$/i)?.[1].toLowerCase();
    const raw = cells[1].slice(prefix.length).trim();
    if (!packs.some(p => p.id === id) || !/^(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d{1,2})?$/.test(raw)) continue;
    const amount = Number(raw.replaceAll(",", ""));
    if (amount > 0) prices[id] = amount;
  }
  if (!Object.keys(prices).length) throw new Error("No comparable public prices");
  return prices;
}
