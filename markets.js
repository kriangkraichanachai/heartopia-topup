// Price lists use the same pack keys as the catalog. Amounts are per pack, in local currency.
export const packs = [
  ["20", "20 เพชรหัวใจ", "1F4H0gzK5"], ["60", "60 เพชรหัวใจ", "1F4H0Kjx5"],
  ["300+20", "300+20 เพชรหัวใจ", "1F4H18WFm"], ["680+50", "680+50 เพชรหัวใจ", "1F4H1w0Rz"],
  ["1280+90", "1280+90 เพชรหัวใจ", "1F4H1O585"], ["1980+150", "1980+150 เพชรหัวใจ", "1F4H25c2U"],
  ["3280+270", "3280+270 เพชรหัวใจ", "1F4H2mZ83"], ["6480+570", "6480+570 เพชรหัวใจ", "1F4H2Ea2P"],
  ["junior", "สมาชิกสมาคมลูกโอ๊กระดับต้น", "1F4K23DlN"], ["formal", "สมาชิกทางการลูกโอ๊กทองคำ", "1F4K1Iyzd"],
].map(([id, name, image]) => ({id, name, image, category: ["junior","formal"].includes(id) ? "สมาชิก" : "เพชรหัวใจ"}));
