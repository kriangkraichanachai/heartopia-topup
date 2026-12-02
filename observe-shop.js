(() => {
  if (globalThis.heartopiaWatching || location.origin!=="https://webpay.xd.com") return;
  globalThis.heartopiaWatching=true;
  let timer;
  function notify() {
    if (timer) return;
    timer=setTimeout(()=>{
      timer=null;
      if (/^\/heartopia\/?$/.test(location.pathname))
        chrome.runtime.sendMessage({type:"read-xd-catalog"}).catch(()=>{});
    },250);
  }
  new MutationObserver(notify).observe(document.documentElement,{childList:true,subtree:true,
    characterData:true,attributes:true,attributeFilter:["class","hidden","style"]});
  notify();
})();
