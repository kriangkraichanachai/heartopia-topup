(() => {
  function readRows() {
        return [...document.querySelectorAll(".product-card")].filter(card =>
          card.getClientRects().length && getComputedStyle(card).visibility === "visible" &&
          !card.closest('[disabled],[aria-disabled="true"],.disabled,.sold-out') &&
          !/(?:限購|สต็อก|stock|max)\s*[:：]?\s*0\b/i.test(card.querySelector(".product-limit")?.innerText || "")
        ).map(card=>[card.querySelector(".product-name")?.innerText.trim(),card.querySelector(".product-price")?.innerText.trim()])
          .filter(([name,price])=>name && price);
  }
  let last, timer;
  function publish() {
    if (!/^\/heartopia\/?$/.test(location.pathname)) return;
    const rows=readRows();
    const signature=JSON.stringify(rows);
    if (signature===last) return;
    last=signature;
    if(rows.length) chrome.runtime.sendMessage({type:"shop-prices",rows}).catch(()=>{last=null;});
  }
  new MutationObserver(()=>{
    if(timer) return;
    timer=setTimeout(()=>{timer=null;publish();},300);
  }).observe(document.body,{childList:true,subtree:true,characterData:true,attributes:true,attributeFilter:["class","hidden","style"]});
  publish();
})();
