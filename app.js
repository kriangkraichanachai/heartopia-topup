"use strict";

const byId = id => document.getElementById(id);
const shopUrl = url => /^https:\/\/webpay\.(?:xd\.com|starforce\.tw)\/heartopia\/?(?:[?#]|$)/.test(url || "");
const fullPage = Boolean(byId("workflow"));
let gateway;
let storefront;
let tab;
let key;
let snapshot;
let busy = false;
let inputRevision = 0;

function usesHeartopiaManifest() {
  const manifest = chrome.runtime.getManifest();
  return manifest.permissions?.includes("scripting") &&
    manifest.host_permissions?.includes("https://htp.i-amservice.com/*");
}

async function run(func, ...args) {
  const target = fullPage ? (func === characterForm ? gateway : storefront) : tab;
  if (!target) throw Error("missing-tab");
  const [entry] = await chrome.scripting.executeScript({ target: { tabId: target.id }, func, args });
  if (!entry?.result) throw Error("page-changed");
  return entry.result;
}
async function session() {
  return (await chrome.storage.session.get(key))[key] || {};
}
function displayRecipient(recipient) {
  byId("clear").hidden = !recipient;
  byId("recipient").textContent = recipient ? "HTP ยืนยัน " + recipient.name + " · " + recipient.server + "\nUID " + recipient.uid : "";
}
function lockShop() {
  for (const id of ["choose", "review", "packs"]) byId(id).disabled = true;
}
async function readShop(action = "read") {
  if (busy) return;
  busy = true;
  lockShop();
  const revision = inputRevision;
  const verifyDisabled = byId("verify").disabled;
  if (fullPage) byId("verify").disabled = true;
  const previous = byId("packs").value;
  try {
    const recipient = (await session()).recipient;
    displayRecipient(recipient);
    const target = action === "review" && snapshot?.selection
      ? { ...snapshot.selection, quantity: snapshot.quantity, channelPrice: snapshot.channelPrice }
      : snapshot?.items.find(item => item.name === previous) || null;
    let result = await run(inspectShop, action, recipient || null, target);
    if (fullPage && action === "choose" && result.acted) {
      byId("payment").textContent = "กำลังอ่านราคาช่องทางชำระจากร้าน…";
      for (let attempt = 0; attempt < 4; attempt++) {
        await new Promise(resolve => setTimeout(resolve, 400));
        result = await run(inspectShop, "read", recipient, null);
        if (!result.match || (result.selection?.name === target.name && result.channelPrice)) break;
      }
      if (result.selection?.name === target.name) action = "read";
    }
    if (fullPage && revision !== inputRevision) return;
    snapshot = result;
    const status = !recipient ? "ตรวจผู้รับผ่าน HTP ก่อนเลือกแพ็ก" : !result.match
      ? "ข้อมูลผู้รับไม่ตรงหรือยังอ่านไม่ได้ ตรวจตัวละครและเซิร์ฟเวอร์ในร้านอีกครั้ง"
      : "ชื่อและเซิร์ฟเวอร์ตรงกับผล HTP";
    byId("summary").textContent = [result.name && result.server ? result.name + " · " + result.server : "", status].filter(Boolean).join("\n");
    const items = result.items.filter(item => item.available && (!fullPage || result.match));
    byId("packs").replaceChildren(...items.map(item =>
      new Option([item.name, item.price, item.limit].filter(Boolean).join(" · "), item.name)));
    if (items.some(item => item.name === previous)) byId("packs").value = previous;
    byId("packs").disabled = byId("choose").disabled = !result.match || !items.length;
    byId("review").disabled = !result.ready || action === "choose" ||
      (fullPage && byId("packs").value !== result.selection?.name);
    let payment = result.myCard ? "MyCard · ยังอ่านยอดไต้หวัน TWD ไม่ได้" : "ร้านยังไม่แสดงช่องทาง MyCard";
    if (result.ready) payment = [result.selection.name, "จำนวน " + result.quantity, "ยอด MyCard " + result.channelPrice].join(" · ");
    if (action === "choose") payment = result.acted ? "เลือกแพ็กแล้ว รอให้ราคาโหลดและกดอ่านราคาอีกครั้ง" : "ข้อมูลเปลี่ยน กรุณาตรวจผู้รับและเลือกแพ็กอีกครั้ง";
    if (action === "review" && !result.acted) payment = "ราคา แพ็ก หรือข้อมูลผู้รับเปลี่ยน กรุณาตรวจรายการใหม่";
    byId("payment").textContent = payment;
    if (fullPage) {
      const state = await session();
      if (state.recipient?.uid !== recipient?.uid || state.recipient?.aid !== recipient?.aid ||
          state.recipient?.server !== recipient?.server || state.recipient?.name !== recipient?.name) {
        resetOffers();
        displayRecipient(state.recipient);
        return;
      }
      await renderPrices(items, result);
    }
    if (action === "review" && result.acted) {
      if (fullPage) await chrome.tabs.update(storefront.id, { active: true });
      else window.close();
    }
  } catch {
    snapshot = null;
    if (fullPage) { byId("quotes").replaceChildren(); byId("rate-note").hidden = true; }
    byId("packs").replaceChildren();
    byId("summary").textContent = "อ่านข้อมูลร้านไม่ได้ เปิดส่วนขยายบนแท็บ Heartopia อีกครั้ง";
    byId("payment").textContent = "";
  } finally {
    if (fullPage) byId("verify").disabled = verifyDisabled;
    busy = false;
  }
}

async function prepareGateway(readPlayer = false) {
  const state = await run(characterForm, null, readPlayer);
  const select = byId("gateway-server");
  const previousServer = select.value;
  select.replaceChildren(...state.servers.map(item => new Option(item.name, item.value)));
  select.value = !state.player && state.servers.some(s => s.value === previousServer) ? previousServer : state.currentServer;
  if (state.player) {
    const stored = (await session()).recipient;
    if (stored && (stored.uid !== state.player.uid || stored.aid !== state.player.aid ||
        stored.server !== select.selectedOptions[0]?.text)) {
      await chrome.storage.session.remove(key);
      displayRecipient(null);
    }
    byId("gateway-uid").value = state.player.uid;
    byId("gateway-aid").value = state.player.aid;
  }
  byId("gateway-form").hidden = false;
  byId("verify").disabled = false;
  byId("gateway-help").textContent = "ตรวจ UID, AID และเซิร์ฟเวอร์ แล้วกดตรวจชื่อผ่าน HTP";
  byId("gateway-form").onsubmit = async event => {
    event.preventDefault();
    if (busy) return;
    busy = true;
    if (fullPage) resetOffers();
    const attempt = crypto.randomUUID();
    const request = { server: select.value, uid: byId("gateway-uid").value.trim(), aid: byId("gateway-aid").value.trim() };
    const controls = [...event.currentTarget.elements];
    controls.forEach(el => { el.disabled = true; });
    try {
      await chrome.storage.session.set({ [key]: { attempt } });
      displayRecipient(null);
      byId("gateway-help").textContent = "กำลังรอผลตรวจจาก HTP…";
      const result = await run(characterForm, request);
      if ((await session()).attempt !== attempt) return;
      if (result.status === "verified") {
        await chrome.storage.session.set({ [key]: { attempt, recipient: result.recipient } });
        displayRecipient(result.recipient);
        byId("gateway-help").textContent = "เปิดร้าน Heartopia ในหน้าต่าง Chrome นี้ แล้วเลือกตัวละครเดียวกัน";
      } else {
        byId("gateway-help").textContent = result.status === "rejected" ? "HTP ปฏิเสธข้อมูลหรือข้อมูลที่ตอบกลับไม่ตรง กรุณาตรวจผู้รับ" :
          "ยังยืนยันผู้รับไม่ได้ ตรวจผลบน HTP กรุณาตรวจ UID, AID และเซิร์ฟเวอร์ให้ตรง แล้วลองใหม่";
      }
    } catch { byId("gateway-help").textContent = "ติดต่อฟอร์ม HTP ไม่ได้ กรุณาเปิดส่วนขยายใหม่"; }
    finally { controls.forEach(el => { el.disabled = false; }); busy = false; }
    if (fullPage && storefront && (await session()).recipient) await readShop();
  };
  return Boolean(state.player);
}

function resetOffers() {
  snapshot = null;
  lockShop();
  byId("packs").replaceChildren();
  byId("quotes").replaceChildren();
  byId("rate-note").hidden = true;
  byId("payment").textContent = "";
  byId("summary").textContent = "ตรวจผู้รับเพื่อดูแพ็กที่ร้านเปิดขาย";
}

async function connectTabs(readPlayer = false) {
  const status = byId("connect-status");
  if (!usesHeartopiaManifest()) {
    lockShop();
    byId("connect").disabled = false;
    byId("verify").disabled = true;
    const manifest = chrome.runtime.getManifest();
    status.textContent = "Chrome ยังโหลด " + manifest.name + " รุ่น " + manifest.version +
      " อยู่ · เปิด chrome://extensions กด Reload (↻) ที่ส่วนขยาย ID " + chrome.runtime.id +
      " แล้วเปิดหน้า Heartopia อีกครั้ง";
    byId("summary").textContent = "รอ Chrome โหลดสิทธิ์ของส่วนขยาย Heartopia";
    return;
  }
  if (busy) {
    status.textContent = "กำลังตรวจผู้รับหรืออ่านราคา รอให้เสร็จแล้วกดเชื่อมแท็บอีกครั้ง";
    return;
  }
  status.textContent = "กำลังค้นหาแท็บ HTP ในหน้าต่างนี้…";
  byId("connect").disabled = true;
  byId("verify").disabled = true;
  byId("gateway-form").onsubmit = event => event.preventDefault();
  resetOffers();
  try {
    const tabs = await chrome.tabs.query({ windowId: tab.windowId, url: [
      "https://htp.i-amservice.com/*", "https://webpay.xd.com/heartopia*", "https://webpay.starforce.tw/heartopia*"
    ] });
    // Choose the last-used matching tab in this window. The recipient and price are checked again on each action.
    tabs.sort((a,b) => (b.lastAccessed || 0) - (a.lastAccessed || 0));
    gateway = tabs.find(t => gatewayTab(t.url));
    storefront = tabs.find(t => shopUrl(t.url));
    byId("shop-tools").hidden = !storefront;
    if (gateway) {
      try {
        const imported = await prepareGateway(readPlayer);
        status.textContent = imported ? "เชื่อม HTP แล้ว · ดึง UID, AID และเซิร์ฟเวอร์มาแล้ว"
          : readPlayer ? "เชื่อม HTP แล้ว · ข้อมูลในแท็บยังไม่ครบ กรอกผู้รับในฟอร์มด้านบนได้เลย"
          : "พบฟอร์ม HTP แล้ว · กดเชื่อมแท็บเพื่อดึงข้อมูลผู้รับ";
      } catch (error) {
        const permitted = await chrome.permissions.contains({origins: ["https://htp.i-amservice.com/*"]});
        if (!permitted || /permission|cannot access contents/i.test(error.message)) {
          status.textContent = "พบแท็บ HTP แต่ Chrome ยังไม่ให้ส่วนขยายอ่านเว็บนี้ · ตรวจสิทธิ์การเข้าถึง htp.i-amservice.com ในรายละเอียดส่วนขยาย แล้วกดเชื่อมใหม่";
        } else {
          status.textContent = "พบแท็บ HTP แต่ยังอ่านฟอร์มไม่ได้ · เปิดแท็บที่เห็นช่อง UID, AID และเซิร์ฟเวอร์ แล้วกลับมากดเชื่อมใหม่";
        }
      }
    } else {
      status.textContent = tabs.some(t => t.url?.startsWith("https://htp.i-amservice.com/login.php"))
        ? "พบหน้าเข้าสู่ระบบ HTP · หลังล็อกอิน ให้เปิดหน้าตรวจ UID แล้วกดเชื่อมใหม่"
        : "ยังไม่พบแท็บ HTP · เปิด HTP ในหน้าต่าง Chrome เดียวกัน แล้วกดเชื่อมใหม่";
    }
    if (!gateway || byId("verify").disabled) byId("gateway-help").textContent = "";
    if (storefront) await readShop();
    else byId("summary").textContent = "เปิดร้าน Heartopia เลือกตัวละคร แล้วกดเชื่อมแท็บอีกครั้ง";
  } catch {
    status.textContent = "อ่านแท็บไม่ได้ · โหลดส่วนขยายใหม่ใน Chrome แล้วเปิดจากไอคอนอีกครั้ง";
  } finally { byId("connect").disabled = false; }
}

async function exchangeRates() {
  const key = "heartopia.fx.THB";
  const cached = (await chrome.storage.session.get(key))[key];
  if (cached?.until > Date.now()) return cached.rates;
  try {
    const response = await fetch("https://open.er-api.com/v6/latest/THB", {
      credentials: "omit", referrerPolicy: "no-referrer", signal: AbortSignal.timeout(4000)
    });
    if (!response.ok) return {};
    const data = await response.json();
    const until = data.time_next_update_unix * 1000;
    if (data.result !== "success" || data.base_code !== "THB" || !(until > Date.now()) || !data.rates) return {};
    await chrome.storage.session.set({ [key]: { until, rates: data.rates } });
    return data.rates;
  } catch { return {}; }
}

async function renderPrices(items, result) {
  const container = byId("quotes");
  container.replaceChildren();
  byId("rate-note").hidden = true;
  if (!items.length) return;
  const revision = inputRevision;
  const rates = items.some(item => !item.price.includes("THB")) ? await exchangeRates() : {};
  if (revision !== inputRevision) return;
  function asBaht(raw) {
    const tag = raw.match(/THB|NTD|NT\$|TWD|USD/i)?.[0]?.toUpperCase();
    const currency = tag === "NTD" || tag === "NT$" ? "TWD" : tag;
    const amount = Number(raw.replace(/[^0-9.]/g, ""));
    const factor = currency === "THB" ? 1 : rates[currency];
    if (!(factor > 0)) return "ยังไม่มีเรท";
    if (currency !== "THB") byId("rate-note").hidden = false;
    return (amount / factor).toLocaleString("th-TH", {style:"currency",currency:"THB"});
  }
  if (result.ready && !byId("review").disabled) {
    byId("payment").textContent += "\nประมาณ " + asBaht(result.channelPrice);
  }
  const table = document.createElement("table");
  const head = table.createTHead().insertRow();
  for (const label of ["แพ็ก", "ราคาในร้าน", "ประมาณ (บาท)"]) {
    const th = document.createElement("th");
    th.textContent = label;
    head.append(th);
  }
  const rows = table.createTBody();
  for (const item of items) {
    const row = rows.insertRow();
    const pick = document.createElement("button");
    pick.type = "button";
    pick.textContent = item.name;
    pick.onclick = () => { if (!busy) { byId("packs").value = item.name; readShop("choose"); } };
    row.insertCell().append(pick);
    row.insertCell().textContent = item.price;
    row.insertCell().textContent = asBaht(item.price);
  }
  container.append(table);
}

async function openPopup() {
  if (!globalThis.chrome?.tabs?.query) {
    if (fullPage) {
      byId("connect").disabled = true;
      byId("connect-status").textContent = "หน้านี้เชื่อมแท็บได้เมื่อเปิดจากไอคอนส่วนขยายใน Chrome";
      byId("gateway-help").textContent = "เปิดหน้าเต็มจากไอคอนส่วนขยาย INBLACKM · Heartopia ใน Chrome เพื่อเชื่อมแท็บ HTP และร้าน";
      return;
    }
    byId("gateway-help").textContent = "บน Chrome ให้เปิด HTP แล้วกดไอคอน INBLACKM · Heartopia เพื่อตรวจผู้รับ";
    byId("summary").textContent = "ดูราคาโดยประมาณได้จากแคตตาล็อกด้านล่าง";
    return;
  }
  tab = fullPage ? await chrome.tabs.getCurrent() : (await chrome.tabs.query({active: true, currentWindow: true}))[0];
  key = "heartopia.recipient." + tab.windowId;
  displayRecipient((await session()).recipient);
  byId("clear").onclick = async () => {
    await chrome.storage.session.remove(key);
    displayRecipient(null);
    if (fullPage) resetOffers();
    else if (shopUrl(tab.url)) await readShop();
  };
  if (fullPage) {
    byId("connect").onclick = () => connectTabs(true);
    byId("gateway-form").oninput = async () => {
      inputRevision++;
      resetOffers();
      displayRecipient(null);
      await chrome.storage.session.remove(key);
    };
    byId("packs").onchange = () => {
      byId("review").disabled = true;
      byId("payment").textContent = "เลือกแพ็กและดูราคาชำระก่อนยืนยัน";
    };
    await connectTabs();
    return;
  }
  if (gatewayTab(tab.url)) await prepareGateway();
  if (shopUrl(tab.url)) {
    byId("shop-tools").hidden = false;
    await readShop();
  } else byId("summary").textContent = "เปิดส่วนขยายบนแท็บร้านเพื่อดูราคาและช่องทางที่ใช้ได้";
}
byId("choose").onclick = () => readShop("choose");
byId("review").onclick = () => readShop("review");
byId("refresh").onclick = () => readShop();
if (!fullPage && globalThis.chrome?.tabs?.query) {
  byId("workspace-link").onclick = async event => {
    event.preventDefault();
    const current = tab || (await chrome.tabs.query({active:true,currentWindow:true}))[0];
    const url = chrome.runtime.getURL("app.html");
    const existing = await chrome.runtime.getContexts({contextTypes:["TAB"], documentUrls:[url], windowIds:[current.windowId]});
    if (existing.length) await chrome.tabs.update(existing[0].tabId, {active:true});
    else await chrome.tabs.create({url,windowId:current.windowId});
    window.close();
  };
}
openPopup().catch(() => {
  lockShop();
  byId("gateway-help").textContent = "เปิดส่วนขยายใหม่จากไอคอนใน Chrome";
  if (fullPage) byId("connect-status").textContent = "เริ่มการเชื่อมต่อไม่ได้ · โหลดส่วนขยายใหม่ใน Chrome";
});
