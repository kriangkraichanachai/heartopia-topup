// Serialized into the shop tab. Return only the product fields used by the catalog.
export function readShopRows(xdOnly=false) {
  if (xdOnly && location.origin!=="https://webpay.xd.com") return [];
  if (!["https://webpay.xd.com","https://webpay.starforce.tw"].includes(location.origin) ||
      !/^\/heartopia\/?$/.test(location.pathname)) return [];
  const cards=Array.from(document.querySelectorAll(".product-card")).filter(card =>
    card.getClientRects().length && getComputedStyle(card).visibility === "visible");
  if (location.origin === "https://webpay.xd.com") {
    // XD builds its ordinary pack list before applying the category filter and pagination.
    for (let el=document.querySelector(".product-grid-container") || cards[0]; el; el=el.parentElement) {
      const view=el.__vue__?._setupProxy;
      if (!Array.isArray(view?.filteredProducts) || !Array.isArray(view.paginatedProducts)) continue;
      const rows=[];
      const products=view.processedData?.flattenedProducts;
      for (const p of Array.isArray(products) && products.length ? products : view.filteredProducts) {
        if (!(p?.quantity>0) || typeof p.productSkuName!=="string" || !p.productSkuCode ||
            !/^[A-Z]{3}$/.test(p.currency) || !/^[0-9]+(?:\.[0-9]+)?$/.test(String(p.salePrice))) continue;
        rows.push([p.productSkuName,p.currency+" "+Number(p.salePrice),String(p.productSkuCode)]);
      }
      if (rows.length) return rows;
    }
  }
  return cards.filter(card => !card.closest('[disabled],[aria-disabled="true"],.disabled,.sold-out') &&
    !/(?:限購|สต็อก|stock|max)\s*[:：]?\s*0\b/i.test(card.querySelector(".product-limit")?.innerText || ""))
    .map(card=>[card.querySelector(".product-name")?.innerText.trim(),card.querySelector(".product-price")?.innerText.trim()])
    .filter(([name,price])=>name && price);
}
