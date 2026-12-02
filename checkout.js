import { checkRecipient, lookupMessages } from "./lookup.js";
import { parseShopAmount } from "./shop-prices.js";

// Serialized by chrome.scripting. Read only the choices and amounts visible on the merchant page.
export function inspectCheckout(input) {
  if (!["https://webpay.xd.com","https://webpay.starforce.tw"].includes(location.origin) ||
      location.origin !== input.origin || !/^\/heartopia\/?$/.test(location.pathname)) return {error:"page"};
  const visible = element => !!element?.getClientRects().length && getComputedStyle(element).visibility === "visible";
  const text = element => visible(element) ? element.innerText.trim() : "";
  function choice(pattern) {
    const field = [...document.querySelectorAll(".ant-form-item")].find(el =>
      pattern.test(text(el.querySelector("label")).replace(/[：:]$/,"").trim()));
    const control = field?.querySelector('[role="combobox"],select');
    if (!visible(control)) return "";
    return control.tagName === "SELECT" ? control.selectedOptions[0]?.text.trim() :
      text(control.querySelector(".ant-select-selection-selected-value")) || text(control);
  }
  const name = choice(/^(ชื่อตัวละคร|角色名稱|角色名|character name|character)$/i);
  const server = choice(/^(เซิร์ฟเวอร์เกม|遊戲伺服器|伺服器|game server|server)$/i);
  if (!name || !server) return {error:"player"};
  const norm = s => s.replace(/\s+/g,"").toLowerCase();
  if (input.recipientServer && norm(server)!==norm(input.recipientServer)) return {error:"server"};
  const cards = [...document.querySelectorAll(".product-card.active")].filter(visible);
  if (cards.length !== 1 || cards[0].closest('[disabled],[aria-disabled=true],.disabled,.sold-out')) return {error:"pack"};
  const product = text(cards[0].querySelector(".product-name"));
  if (input.sku) {
    let sku;
    for (let el=cards[0]; el; el=el.parentElement) {
      const list=el.__vue__?._setupProxy;
      if (Array.isArray(list?.paginatedProducts)) {sku=list.selectedSkuCode;break;}
    }
    if (String(sku || "")!==input.sku) return {error:"pack"};
  } else if (!input.names.some(label=>norm(label)===norm(product))) return {error:"pack"};
  const qty = document.querySelector(".order-quantity__input");
  if (!visible(qty) || qty.value !== "1") return {error:"quantity"};
  const channels = [...document.querySelectorAll(".channel.checked")].filter(visible);
  if (channels.length !== 1 || channels[0].closest('[disabled],[aria-disabled=true],.disabled')) return {error:"channel"};
  const channel = text(channels[0].querySelector(".header-name"));
  const myCard = /^my\s*card$/i.test(channel);
  if (myCard && input.currency !== "TWD") return {error:"currency"};
  if (!myCard && !/^(credit(?:\s*\/\s*debit)? card|debit card|บัตรเครดิต(?:\s*\/\s*เดบิต)?|信用卡)$/i.test(channel)) return {error:"channel"};
  const rawAmount = text(channels[0].querySelector(".price:not(del):not(s)"));
  if (!rawAmount) return {error:"currency"};
  const account = document.body.innerText.match(/^\s*ID\s*[:：]\s*(\d+)\s*$/im)?.[1] || "";
  const quote = {name,server,account,product,quantity:1,channel,currency:input.currency,rawAmount};
  if (!input.expected) return {quote};
  for (const field of ["name","server","account","product","quantity","channel","currency"]) {
    if (quote[field] !== input.expected[field]) return {error:"changed"};
  }
  if (rawAmount !== input.expected.rawAmount) return {quote};
  const terms = document.querySelector(".home-submit input[type=checkbox]");
  if (!terms?.checked) return {error:"terms"};
  const submit = document.querySelector(".home-submit .btn-submit");
  if (!visible(submit) || submit.closest('[disabled],[aria-disabled=true],.disabled') ||
      !/^(ยืนยันการสั่งซื้อ|確認訂單|确认订单|confirm order)$/i.test(text(submit))) return {error:"review"};
  submit.scrollIntoView({block:"center"});
  // MyCard's documented next step is provider checkout. Other card flows stay under manual control.
  if (!myCard) return {manual:true};
  if (document.documentElement.dataset.heartopiaOrderStarted) return {error:"started"};
  document.documentElement.dataset.heartopiaOrderStarted="1";
  submit.click();
  return {started:true};
}

const errors = {
  page:"แท็บร้านเปลี่ยนแล้ว เปิดส่วนขยายจากแท็บร้านอีกครั้ง",
  player:"เลือกตัวละครและเซิร์ฟเวอร์ในร้านก่อน",
  server:"เซิร์ฟเวอร์ผู้รับกับเซิร์ฟเวอร์ในร้านต่างกัน ตรวจชื่อทั้งสองแห่งก่อนอ่านยอดอีกครั้ง",
  pack:"เลือกแพ็กเดียวกับที่แสดงในกล่องนี้บนหน้าร้าน แล้วอ่านยอดอีกครั้ง",
  quantity:"ตั้งจำนวนเป็น 1 แพ็กบนหน้าร้าน แล้วอ่านยอดอีกครั้ง",
  channel:"เลือก MyCard หรือช่องทางบัตรที่ร้านแสดง แล้วอ่านยอดอีกครั้ง",
  currency:"สกุลเงินของช่องทางที่เลือกไม่ตรงกับประเทศที่นำเข้า ตรวจรายการในร้านอีกครั้ง",
  changed:"ข้อมูลผู้รับ แพ็ก หรือยอดเปลี่ยนไป กรุณาอ่านยอดและยืนยันใหม่",
  terms:"อ่านและยืนยันเงื่อนไขบนหน้าร้านก่อน แล้วตรวจยอดอีกครั้ง",
  review:"เปิดแท็บร้านเพื่อตรวจขั้นตอนยืนยันที่ร้านแสดง",
  started:"ส่งคำสั่งให้ร้านแล้ว กลับไปตรวจสถานะออเดอร์ในแท็บร้าน",
};
export function checkoutPanel() {
  const el=id=>document.getElementById(id);
  let source, pack, targetMarket, override=false, factor, quote, busy=false, sent=false, revision=0;
  const uid=el("lookup-uid"), aid=el("lookup-aid");
  const serverChoice=el("lookup-server"), feedback=el("lookup-status");
  const checkButton=el("check-character");
  let recipientRevision=0;
  const savedServer=sessionStorage.getItem("heartopia.server");
  if (savedServer!==null) {
    const normalize=value=>value.replace(/\s+/g,"").toLowerCase();
    const match=Array.from(serverChoice.options).find(option=>normalize(option.value)===normalize(savedServer));
    serverChoice.value=match?.value || "";
  }
  uid.value=sessionStorage.getItem("heartopia.uid") || "";
  aid.value=sessionStorage.getItem("heartopia.aid") || "";
  const recipientReady=()=>Boolean(serverChoice.value && uid.value.trim()) && /^[0-9]+$/.test(aid.value);
  const status=text=>{el("pay-status").textContent=text;};
  function controls() {
    el("read-charge").disabled=(!source && !targetMarket) || busy || sent;
    el("pay-confirm").disabled=!recipientReady() || !quote || busy || sent;
    el("pay-open").disabled=el("pay-confirm").disabled || !el("pay-confirm").checked;
  }
  function reset() {
    revision++; quote=null;
    el("pay-confirm").checked=false;
    el("pay-player").textContent="รอข้อมูลจากร้าน";
    el("pay-channel").textContent=el("pay-total").textContent="—";
    el("pay-source").textContent="ยังไม่ได้อ่านยอดจากร้าน";
    el("pay-baht").textContent="";
    el("pay-open").textContent="ยืนยันและไปหน้าชำระของร้าน";
    status(sent ? errors.started : targetMarket && !override ?
      "อ่านยอดจริงจากร้าน XD "+targetMarket.country+" ("+targetMarket.currency+") สำหรับแพ็กนี้" :
      source ? "เลือกแพ็กและช่องทางในแท็บร้าน แล้วกดอ่านยอดจากร้าน" : "รอราคาแพ็กจากร้าน XD");
    controls();
  }
  function formatAmount(amount, currency) {
    return amount.toLocaleString("th-TH",{minimumFractionDigits:2,maximumFractionDigits:2})+" "+currency;
  }
  function showEstimate() {
    el("pay-baht").textContent=quote && factor>0 ?
      "ประมาณ "+(quote.amount/factor).toLocaleString("th-TH",{style:"currency",currency:"THB"}) : "";
  }
  function showQuote(next) {
    const previous=quote;
    quote=next;
    el("pay-confirm").checked=false;
    el("pay-player").textContent=[quote.name,quote.server,quote.account && "ID บัญชี "+quote.account].filter(Boolean).join(" · ");
    el("pay-channel").textContent=quote.channel;
    const total=formatAmount(quote.amount,quote.currency);
    el("pay-total").textContent=total;
    el("pay-source").textContent="อ่านยอดได้ 1 ช่องทาง · "+new URL(source.origin).host+" · "+
      new Date().toLocaleString("th-TH",{dateStyle:"medium",timeStyle:"short"})+
      " · ค่าธรรมเนียมเพิ่มเติมให้ตรวจที่ผู้ให้บริการชำระเงิน";
    showEstimate();
    const isMyCard=/^my\s*card$/i.test(quote.channel);
    el("pay-open").textContent=isMyCard ? "ไปชำระผ่าน MyCard · "+source.country+" · "+total :
      "กลับไปยืนยันในร้าน · "+quote.channel+" · "+total;
    if (previous && previous.channel===quote.channel && previous.currency===quote.currency &&
        previous.product===quote.product && previous.amount!==quote.amount) {
      status("ยอดเปลี่ยนจาก "+formatAmount(previous.amount,previous.currency)+" เป็น "+total+" กรุณาตรวจยอดและยืนยันอีกครั้ง");
    } else {
      status(isMyCard ? "เมื่อยืนยัน ร้านจะเปิดขั้นตอน MyCard สำหรับยอดนี้" : "เมื่อยืนยัน ให้ดำเนินการต่อที่ปุ่มของร้าน");
    }
  }
  async function run(submit=false,focusOnly=false) {
    if ((!source && !targetMarket) || busy || (sent && !focusOnly) || (submit && (!recipientReady() || !quote || !el("pay-confirm").checked))) return;
    let generation=revision;
    busy=true; controls();
    try {
      if (!override && !submit) {
        const match=await chrome.runtime.sendMessage({type:"find-checkout-tab",currency:targetMarket.currency,
          packId:pack.id,legacyId:pack.requiresSku?null:pack.legacyId,preferredTabId:source?.tabId});
        if (generation!==revision) return;
        if (!match?.documentId) {
          source=null;reset();
          status("ยังไม่พบแท็บร้าน XD ที่แสดงแพ็กนี้เป็น "+targetMarket.currency+" · เปิดร้านที่แสดงราคา"+targetMarket.country+" แล้วกดอ่านยอดอีกครั้ง");
          return;
        }
        if (quote && (source?.documentId!==match.documentId || source?.sku!==match.sku)) {
          reset();generation=revision;
        }
        source={...match,hasSkus:Boolean(match.sku),currency:targetMarket.currency,country:targetMarket.country};
      }
      if (focusOnly) {
        const tab=await chrome.tabs.update(source.tabId,{active:true});
        await chrome.windows.update(tab.windowId,{focused:true});
        return;
      }
      const names=[pack.name];
      const id=pack.legacyId || pack.id;
      if (pack.category==="เพชรหัวใจ") names.push(id+" Heart Diamond",id+" Heart Diamonds",id+" 心鑽");
      else if (id==="junior" || id==="formal") names.push("GAMG "+(id==="junior"?"Junior":"Formal")+" Membership");
      const sku=source.sku || (source.hasSkus ? pack.sku : undefined);
      if (pack.sku && !sku && (!pack.legacyId || pack.requiresSku)) {reset();status(errors.pack);return;}
      const [entry]=await chrome.scripting.executeScript({target:{tabId:source.tabId,documentIds:[source.documentId]},
        world:sku?"MAIN":"ISOLATED",func:inspectCheckout,args:[{origin:source.origin,names,sku,currency:source.currency,recipientServer:serverChoice.value,expected:submit?quote:null}]});
      if (generation!==revision) return;
      const result=entry?.result;
      if (!result || result.error) {
        if (result?.error==="started") sent=true;
        reset();status(errors[result?.error] || errors.page);return;
      }
      if (result.quote) {
        const amount=parseShopAmount(result.quote.rawAmount,source.currency);
        if (amount === null) {reset();status(errors.currency);return;}
        showQuote({...result.quote,amount});
      } else if (submit && (result.started || result.manual)) {
        sent=Boolean(result.started);
        reset();
        status(result.manual ? "กลับไปยังปุ่มยืนยันของร้านแล้ว ตรวจยอดและดำเนินการบนแท็บร้าน" : errors.started);
        // Keep a newly opened provider tab active; otherwise bring the original shop forward.
        const current=await chrome.tabs.getCurrent().catch(()=>null);
        if (current?.active) await chrome.tabs.update(source.tabId,{active:true}).catch(()=>{});
      }
    } catch {
      if (generation===revision) {if (submit) sent=true;reset();status(submit?"ยังยืนยันผลไม่ได้ ตรวจสถานะในแท็บร้านก่อนทำรายการใหม่":errors.page);}
    } finally {busy=false;controls();}
  }
  function updateRecipient() {
    recipientRevision++;
    sessionStorage.setItem("heartopia.server",serverChoice.value);
    el("pay-server").textContent=serverChoice.value || "—";
    sessionStorage.setItem("heartopia.uid",uid.value);
    sessionStorage.setItem("heartopia.aid",aid.value);
    el("pay-uid").textContent=uid.value.trim() || "—";
    el("pay-aid").textContent=aid.value || "—";
    const invalidAid=aid.validity.patternMismatch;
    aid.setAttribute("aria-invalid",String(invalidAid));
    feedback.dataset.state=invalidAid ? "error" : "";
    feedback.textContent=invalidAid ? "กรอก AID เป็นตัวเลข 0–9 เท่านั้น" : "";
    reset();
  }
  uid.addEventListener("input",updateRecipient);
  aid.addEventListener("input",updateRecipient);
  serverChoice.addEventListener("change",updateRecipient);
  el("character-form").addEventListener("submit",async event=>{
    event.preventDefault();
    if (checkButton.disabled) return;
    const missing=!serverChoice.value ? serverChoice : !uid.value.trim() ? uid : !recipientReady() ? aid : null;
    if (missing) {
      feedback.dataset.state="error";
      feedback.textContent=missing===serverChoice ? "เลือกเซิร์ฟเวอร์ของตัวละคร" :
        missing===uid ? "กรอก UID ของตัวละคร" : "กรอก AID เป็นตัวเลข 0–9";
      missing.focus();
      return;
    }
    const currentRevision=recipientRevision;
    checkButton.disabled=true;
    feedback.dataset.state="pending";
    feedback.textContent="กำลังตรวจข้อมูลกับ HTP…";
    try {
      const result=await checkRecipient({uid:uid.value.trim(),aid:aid.value,server:serverChoice.value});
      if (currentRevision!==recipientRevision) return;
      const named=result.status==="verified" && result.recipient?.name;
      feedback.dataset.state=named || result.status==="found" ? "ok" : "error";
      feedback.textContent=named ? "HTP ยืนยันตัวละคร "+result.recipient.name+" · "+result.recipient.server
        : lookupMessages[result.status] || lookupMessages.unconfirmed;
    } catch {
      if (currentRevision===recipientRevision) {
        feedback.dataset.state="error";
        feedback.textContent=lookupMessages.unconfirmed;
      }
    } finally { checkButton.disabled=false; }
  });
  updateRecipient();
  el("read-charge").onclick=()=>run();
  el("pay-confirm").onchange=controls;
  el("pay-open").onclick=()=>run(true);
  el("go-shop").onclick=event=>{
    if(source || targetMarket) {event.preventDefault();run(false,true);}
  };
  return {
    select(next,rates,market,picked){
      const changed=next!==pack;
      if (changed || picked) {
        override=false;
        el("import-market").value="";
      }
      const targetChanged=targetMarket?.currency!==market?.currency;
      targetMarket=market;
      factor=rates[override?source?.currency:market?.currency];
      if (!changed && !(picked && !override) && (!targetChanged || override)) {showEstimate();return;}
      if (!override) {
        source=null;
        el("pay-market").textContent=market?market.country+" ("+market.currency+")":"—";
        el("go-shop").textContent=market?"ไปแท็บร้าน XD "+market.country+" ↗":"เปิดร้าน Heartopia ↗";
      }
      pack=next;el("pay-pack").textContent=pack.name;reset();
    },
    connect(draft,market,rates){
      if (!Number.isInteger(draft.tabId) || !draft.documentId) return;
      override=true;
      source={tabId:draft.tabId,documentId:draft.documentId,origin:draft.origin,currency:market.currency,country:market.country,
        hasSkus:draft.origin==="https://webpay.xd.com" && draft.rows.some(row=>row[2])};
      factor=rates[source.currency];sent=false;
      el("pay-market").textContent=market.country+" ("+market.currency+")";el("go-shop").textContent="กลับไปแท็บร้าน ↗";reset();
    }
  };
}
