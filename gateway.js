// Runs inside HTP. Only its visible verification control may be activated.
export async function characterForm(request) {
  if (location.origin !== "https://htp.i-amservice.com" || location.pathname !== "/htp.php") return null;
  const uid = document.getElementById("inputUid");
  const aid = document.getElementById("inputAid");
  const verify = document.getElementById("btnCheckName");
  const form = uid?.closest("form") || document.getElementById("topupForm");
  if (!form || !form.contains(aid) || !form.contains(verify)) return null;
  const visible = el => el?.getClientRects().length > 0 && getComputedStyle(el).visibility === "visible";
  const server = [...form.querySelectorAll("select")].find(select =>
    visible(select) && [...select.options].some(option => option.text.trim() === "SEA"));
  if (![server, uid, aid, verify].every(visible)) return null;
  const servers = [...server.options].filter(option => option.value && !option.disabled)
    .map(option => ({ value: option.value, name: option.text.trim() }));
  const normalize = value => value.replace(/\s+/g,"").toLowerCase();
  const option = servers.find(item => normalize(item.name) === normalize(request.server));
  if (!option || !request.uid || !/^[0-9]+$/.test(request.aid)) return {status:"invalid"};
  const expectedServer = option.name;

  if (globalThis.heartopiaVerifying || verify.getAttribute("aria-busy")==="true") return {status:"pending"};
  if (verify.type === "submit" && verify.form) return {status:"invalid"};
  function fill(field, value) {
    field.value = value;
    field.dispatchEvent(new Event("input", { bubbles: true }));
    field.dispatchEvent(new Event("change", { bubbles: true }));
  }
  fill(server, option.value);
  fill(uid, request.uid);
  fill(aid, request.aid);
  const sameRequest = () => uid.value === request.uid && aid.value === request.aid && server.value === option.value;
  if (!sameRequest() || !uid.checkValidity() || !aid.checkValidity() || verify.disabled ||
      (verify.type === "submit" && verify.form)) return { status: "invalid" };

  // Only a fresh, labelled provider result may unlock the shop. A successful click is not verification.
  const results = () => [...document.querySelectorAll("#charNameResult,#nameResult,#checkResult,#uidResult")].filter(visible);
  const identityKey = JSON.stringify([request.server, request.uid, request.aid]);
  const previousUnresolved = globalThis.heartopiaUnresolved;
  const uncertain = previousUnresolved && previousUnresolved !== identityKey;
  globalThis.heartopiaUnresolved = identityKey;
  globalThis.heartopiaVerifying = true;
  const baseline = new Map(results().map(el => [el, el.innerText]));
  return new Promise(resolve => {
    const finish = result => {
      observer.disconnect();
      clearTimeout(timer);
      globalThis.heartopiaVerifying = false;
      if (["verified","found","rejected"].includes(result.status)) globalThis.heartopiaUnresolved = null;
      resolve(result);
    };
    const observer = new MutationObserver(records => {
      if (!sameRequest()) return finish({ status: "changed" });
      for (const el of results()) {
        const text = el.innerText.trim();
        const previousText = baseline.get(el)?.trim();
        baseline.set(el, text);
        const rewritten = el.id === "charNameResult" && records.some(r =>
          r.type === "characterData" ? el.contains(r.target) :
            r.type === "childList" && (r.target === el || el.contains(r.target)) &&
              [...r.addedNodes].some(node=>node.textContent?.trim()));
        if (!text || (text === previousText && !rewritten)) continue;
        if (/เชื่อมต่อ|เครือข่าย|ล้มเหลว|network|timeout|service unavailable/i.test(text)) return finish({status:"unconfirmed"});
        if (/ไม่พบ(?:ข้อมูล)?(?:ตัวละคร|ผู้เล่น|บัญชี)|(?:UID|AID|เซิร์ฟเวอร์|ข้อมูล)(?:ไม่ตรง|ไม่ถูกต้อง)|(?:character|player|account) not found/i.test(text))
          return finish({status:uncertain ? "unconfirmed" : "rejected"});
        if (/ไม่พบ|ไม่สำเร็จ|ไม่ถูกต้อง|invalid|not verified|failed/i.test(text)) return finish({status:"unconfirmed"});
        const name = text.match(/(?:^|\s)(?:ชื่อตัวละคร|ชื่อผู้เล่น|character name|nickname|角色名稱)[ \t]*[:：][ \t]*([^\n]+?)(?=\s+(?:UID|AID|server|เซิร์ฟเวอร์|伺服器)\s*[:：]|\n|$)/i)?.[1]?.trim();
        const echoedUid = text.match(/^\s*UID\s*[:：]\s*(\S+)/im)?.[1];
        const echoedAid = text.match(/^\s*AID\s*[:：]\s*(\S+)/im)?.[1];
        const echoedServer = text.match(/^(?:เซิร์ฟเวอร์|server|伺服器)\s*[:：]\s*([^\n]+)/im)?.[1]?.trim();
        if ((echoedUid && echoedUid !== request.uid) || (echoedAid && echoedAid !== request.aid) ||
            (echoedServer && echoedServer !== expectedServer)) return finish({ status: "changed" });
        const echoed = echoedUid === request.uid && echoedAid === request.aid && echoedServer === expectedServer;
        const found = el.id === "charNameResult" && /^(?:[✅✓✔\s️])*พบข้อมูลตัวละครในระบบ(?:\s|$)/u.test(text);
        const confirmed = found || /ตรวจสอบ(?:ข้อมูล)?สำเร็จ|ตรวจสอบถูกต้อง|ยืนยันสำเร็จ|\bverified\b|verification successful|驗證成功/i.test(text);
        if (name && (echoed || (confirmed && !uncertain))) {
          return finish({ status: "verified", recipient: { uid: request.uid, aid: request.aid, server: expectedServer, name } });
        }
        if (found && (echoed || !uncertain)) return finish({status:"found"});
      }
    });
    observer.observe(document.body, { subtree: true, childList: true, attributes: true, characterData: true });
    const timer = setTimeout(() => finish({ status: "unconfirmed" }), 15000);
    verify.click();
  });
}
