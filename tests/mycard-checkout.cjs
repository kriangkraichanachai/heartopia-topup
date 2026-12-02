// Requires playwright-core and Chromium with CDP Extensions.triggerAction support.
// Run with node --test tests/mycard-checkout.cjs. All shop responses are fixtures.
const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { chromium } = require("playwright-core");

const extension = path.resolve(__dirname, "..");
const origin = "https://webpay.xd.com";
test("opening the panel discovers XD SKUs beyond page one and compares them across shop tabs", async t => {
  const context=await chromium.launchPersistentContext("",{
    executablePath:process.env.CHROMIUM_PATH || chromium.executablePath(),headless:true,
    args:["--disable-extensions-except="+extension,"--load-extension="+extension,"--disable-background-networking",
      "--host-resolver-rules=MAP * ~NOTFOUND"]
  });
  t.after(()=>context.close());
  await context.route(/^https?:/,route=>{
    const url=new URL(route.request().url());
    if (url.origin!==origin) return route.abort();
    const japan=url.searchParams.has("fixture-jp");
    const item=(sku,name,amount,extra={})=>({productSkuCode:sku,productSkuName:name,
      salePrice:amount,currency:japan?"JPY":"THB",quantity:99,...extra});
    const products=[item("d60","60 Heart Diamonds",50),item("a",japan?"週末パック":"แพ็กสุดสัปดาห์",japan?100:35),
      item("b","แพ็กสุดสัปดาห์",japan?250:90),item("sold","Sold out",60,{quantity:0}),item("us","USD pack",1,{currency:"USD"})];
    return route.fulfill({contentType:"text/html; charset=utf-8",body:`<div id="products"><div class="product-card">
      <span class="product-name">60 Heart Diamonds</span></div></div><script>
      const items=${JSON.stringify(products)};
      const products=document.getElementById("products");
      products.__vue__={_setupProxy:{processedData:{flattenedProducts:items},
        filteredProducts:items.slice(0,2),paginatedProducts:items.slice(0,1),selectedSkuCode:"d60"}};
      </script>`});
  });
  const worker=context.serviceWorkers()[0] || await context.waitForEvent("serviceworker");
  const panel=await context.newPage();
  const panelUrl=new URL("app.html",worker.url()).href;
  const opened=context.waitForEvent("page");
  await panel.goto(panelUrl);
  const shop=await opened;
  // Chromium may start a worker-created tab before Playwright attaches its fixture route.
  const initial=await worker.evaluate(async()=> (await chrome.tabs.query({url:"https://webpay.xd.com/heartopia*"})).map(t=>t.url));
  assert.deepEqual(initial,[origin+"/heartopia?lang=th_TH"]);
  await shop.goto(initial[0]);
  const first=panel.locator("#catalog-packs button:visible").filter({hasText:"แพ็กสุดสัปดาห์"});
  await first.nth(1).waitFor();
  assert.equal(await first.count(),2);
  await first.filter({hasText:"35 THB"}).click();
  await panel.locator("#winner").getByText(/ตลาดเดียว/).waitFor();
  assert.equal(context.pages().filter(p=>p.url().startsWith(origin)).length,1);
  assert.equal(await panel.locator("#catalog-packs button:visible").filter({has:panel.getByText("60",{exact:true})}).count(),1);
  const jp=await context.newPage();
  await jp.goto(origin+"/heartopia?fixture-jp");
  await first.filter({hasText:"100 JPY"}).click();
  await panel.locator("#winner").getByText(/ร้าน XD ญี่ปุ่น/).waitFor();
  assert.match(await panel.locator("#ranking").innerText(),/35 THB/);
  await panel.reload();
  await panel.locator("#ranking").getByText(/100 JPY/).waitFor();
  assert.equal(await worker.evaluate(async()=>Object.keys(await chrome.storage.local.get(null))
    .some(k=>k.includes("xd:sold") || k.includes("xd:us"))),false);
  assert.equal(context.pages().filter(p=>p.url().startsWith(origin)).length,2);
});
const shopFixture = `<!doctype html><meta charset="utf-8">
  <div class="ant-form-item"><label>Character</label><select><option>Test Player</option></select></div>
  <div class="ant-form-item"><label>Server</label><select><option>SEA</option></select></div>
  <div class="product-card active"><span class="product-name">60 Heart Diamonds</span>
    <span class="product-price">NT$33</span></div>
  <div class="product-card"><span class="product-name">60เพชรหัวใจ</span><span class="product-price">USD 0.99</span></div>
  <div class="product-card"><span class="product-name">20 เพชรหัวใจ</span><span class="product-price">JPY 100</span></div>
  ${["KRW","THB","MYR","PHP","IDR","PKR"].map(code =>
    `<div class="product-card"><span class="product-name">20 Heart Diamonds</span><span class="product-price">${code} 100</span></div>`).join("")}
  <div class="product-card"><span class="product-name">60 Heart Diamonds</span><span class="product-price">THB 50</span></div>
  ${["4,400원","RM12.90","₱ 119.50","Rp15.000,00","PKRs. 1,250"].map(price =>
    `<div class="product-card"><span class="product-name">สมาชิกทางการลูกโอ๊กทองคำ</span><span class="product-price">${price}</span></div>`).join("")}
  <input class="order-quantity__input" value="1">
  <div class="channel checked"><span class="header-name">MyCard</span><span class="price">NT$35</span></div>
  <div class="home-submit"><input type="checkbox" checked>
    <button class="btn-submit" onclick="location.href='/fixture/mycard'">Confirm Order</button></div>`;

test("a JPY winner routes checkout to the live Japanese shop even when imported from Malaysia", async t=>{
  const context=await chromium.launchPersistentContext("",{
    executablePath:process.env.CHROMIUM_PATH || chromium.executablePath(),headless:true,
    args:["--disable-extensions-except="+extension,"--load-extension="+extension,"--enable-unsafe-extension-debugging",
      "--disable-background-networking","--host-resolver-rules=MAP * ~NOTFOUND"]
  });
  t.after(()=>context.close());
  await context.route(/^https?:/,route=>{
    const url=new URL(route.request().url());
    if(url.origin!==origin) return route.abort();
    const jp=url.searchParams.has("jp");
    const catalog=jp?"JPY 60":"MYR 1.81", charge=jp?"JPY 63":"MYR 1.81";
    return route.fulfill({contentType:"text/html; charset=utf-8",body:`
      <div class="ant-form-item"><label>Character</label><select><option>Sample</option></select></div>
      <div class="ant-form-item"><label>Server</label><select><option>SEA</option></select></div>
      <div class="product-card active"><b class="product-name">20 Heart Diamonds</b><span class="product-price">${catalog}</span></div>
      <input class="order-quantity__input" value="1">
      <div class="channel checked"><b class="header-name">Credit Card</b><span class="price">${charge}</span></div>`});
  });
  const worker=context.serviceWorkers()[0] || await context.waitForEvent("serviceworker");
  await worker.evaluate(()=>chrome.storage.local.set({"xd.price.JPY.20":{
    currency:"JPY",packId:"20",amount:60,time:Date.now(),origin:"https://webpay.xd.com"}}));
  const malaysia=await context.newPage();
  await malaysia.goto(origin+"/heartopia?my");
  const cdp=await context.browser().newBrowserCDPSession();
  const {targetInfos}=await cdp.send("Target.getTargets",{filter:[{type:"tab"}]});
  const opened=context.waitForEvent("page");
  await cdp.send("Extensions.triggerAction",{id:new URL(worker.url()).host,targetId:targetInfos.find(t=>t.url===malaysia.url()).targetId});
  const panel=await opened;
  await panel.locator("#import-status").getByText(/MYR/).waitFor();
  await panel.locator("#pay-market").getByText("ญี่ปุ่น (JPY)").waitFor();
  await panel.locator("#read-charge").click();
  await panel.locator("#pay-status").getByText(/ยังไม่พบแท็บร้าน XD.*JPY/).waitFor();
  assert.equal(await panel.locator("#pay-total").innerText(),"—");
  const japan=await context.newPage();
  await japan.goto(origin+"/heartopia?jp");
  await panel.locator("#read-charge").click();
  await panel.locator("#pay-total").getByText("63.00 JPY").waitFor();
  await japan.close();
  await panel.locator("#read-charge").click();
  await panel.locator("#pay-status").getByText(/ยังไม่พบแท็บร้าน XD.*JPY/).waitFor();
  assert.equal(await panel.locator("#pay-total").innerText(),"—");
  assert.equal(await panel.locator("#pay-open").isDisabled(),true);
});

test("localized storefront amounts require a matching currency and valid grouping", async () => {
  const {parseShopAmount,shopPrices} = await import("../shop-prices.js");
  for (const [currency, price, expected] of [
    ["IDR","Rp15.000",15000], ["IDR","IDR 15,000.50",15000.5], ["IDR","15.000,50 Rp",15000.5],
    ["KRW","₩4,400",4400], ["PKR","PKR 1,25,000",125000], ["PKR","Rs 250",null],
    ["PHP","$10",null], ["IDR","Rp 1.23.45",null], ["MYR","₱100",null]
  ]) assert.equal(parseShopAmount(price,currency),expected,price);
  assert.equal(shopPrices({origin,rows:[["20 Heart Diamonds","Rs 250"],["20 Heart Diamonds","USD 5"]]}).size,0);
});

test("auto-compares five XD markets and rechecks MyCard before handoff", async t => {
  const context = await chromium.launchPersistentContext("", {
    executablePath: process.env.CHROMIUM_PATH || chromium.executablePath(),
    headless: true,
    args: [
      "--disable-extensions-except=" + extension, "--load-extension=" + extension,
      "--enable-unsafe-extension-debugging", "--disable-background-networking",
      "--host-resolver-rules=MAP * ~NOTFOUND"
    ]
  });
  t.after(() => context.close());
  let handoffs = 0;
  await context.route(/^https?:/, async route => {
    const url = new URL(route.request().url());
    if (url.origin === origin && url.pathname === "/heartopia") {
      return route.fulfill({contentType:"text/html; charset=utf-8", body:shopFixture});
    }
    if (url.origin === origin && url.pathname === "/fixture/mycard") {
      handoffs++;
      return route.fulfill({contentType:"text/plain", body:"Fixture checkout"});
    }
    if (url.href === "https://www.joytify.com/en-ph/heartopia") {
      return route.fulfill({contentType:"text/html; charset=utf-8",
        body:"<table><tr><td>60 Heart Diamonds</td><td>₱10</td></tr></table>"});
    }
    return route.abort(); // Remaining markets and FX use the packaged reference data.
  });
  const worker = context.serviceWorkers()[0] || await context.waitForEvent("serviceworker");
  const extensionId = new URL(worker.url()).host;
  const shop = await context.newPage();
  await shop.goto(origin + "/heartopia");
  await worker.evaluate(async () => {
    for(let i=0;i<100;i++){
      const rows=await chrome.storage.local.get(null);
      if(rows["xd.price.KRW.formal"]?.amount===4400 && rows["xd.price.TWD.60"]?.amount===33 && rows["xd.price.JPY.20"]?.amount===100 && !rows["xd.price.USD.60"]) return;
      await new Promise(resolve=>setTimeout(resolve,50));
    }
    throw Error("Expected automatic shop prices before clicking the extension");
  });
  const browserCdp = await context.browser().newBrowserCDPSession();
  const {targetInfos} = await browserCdp.send("Target.getTargets", {filter:[{type:"tab"}]});
  const shopTab = targetInfos.find(tab => tab.url === shop.url());
  assert.ok(shopTab, "Chromium exposed the fixture shop as a tab target");
  const nextPage = context.waitForEvent("page");
  await browserCdp.send("Extensions.triggerAction", {id:extensionId, targetId:shopTab.targetId});
  const panel = await nextPage;
  await panel.locator('#import-market option[value="game-tw"]').waitFor({state:"attached"});
  assert.equal(await panel.locator('#import-market option[value="game-usd"], #import-market option[value="game-us"]').count(), 0);
  assert.equal(await panel.locator('#import-market option[value="game-jp"]').count(), 1);
  for (const code of ["jp","th","tw","ph","my","kr","id","pk"]) {
    assert.equal(await panel.locator(`#import-market option[value="game-${code}"]`).count(), 1);
  }
  await panel.locator("#import-market").selectOption("game-tw");
  await panel.locator("#catalog-packs button").filter({hasText:"สมาชิกทางการลูกโอ๊กทองคำ"}).click();
  await panel.locator("#target-status").getByText(/5\/8 ตลาดหลัก/).waitFor();
  const ranking = await panel.locator("#ranking li").allInnerTexts();
  const expectedMarkets = [
    ["อินโดนีเซีย","15,000 IDR"], ["ฟิลิปปินส์","119.5 PHP"], ["มาเลเซีย","12.9 MYR"],
    ["เกาหลีใต้","4,400 KRW"], ["ปากีสถาน","1,250 PKR"]
  ];
  assert.equal(ranking.length,expectedMarkets.length);
  for (const [index,[country,price]] of expectedMarkets.entries()) {
    assert.ok(ranking[index].includes(country) && ranking[index].includes(price),ranking[index]);
    assert.match(ranking[index],/฿[\d,.]+/);
  }
  await panel.locator("#winner").getByText(/ร้าน XD อินโดนีเซีย/).waitFor();
  await panel.locator("#lookup-uid").fill("test-60");
  await panel.locator("#lookup-aid").fill("12345");
  await panel.locator("#catalog-packs button").filter({has:panel.getByText("60", {exact:true})}).click();
  await panel.locator("#winner").getByText(/ราคาต่ำสุดในตลาด XD ที่เทียบได้.*ไต้หวัน/).waitFor();
  assert.doesNotMatch(await panel.locator("#ranking").innerText(), /Joytify|HTP|คู่มือ MyCard/);
  assert.equal(await panel.locator("#pay-open").isDisabled(), true);

  async function readCharge() { await panel.locator("#read-charge").click(); }
  await panel.locator("#import-market").selectOption("game-id");
  await shop.locator(".channel .header-name").evaluate(el => { el.textContent="Credit Card"; });
  await shop.locator(".channel .price").evaluate(el => { el.textContent="Rp15.000,50"; });
  await readCharge();
  await panel.locator("#pay-total").getByText("15,000.50 IDR").waitFor();
  await panel.locator("#pay-confirm").check();
  await shop.locator(".channel .price").evaluate(el => { el.textContent="RM15.00"; });
  await panel.locator("#pay-open").click();
  await panel.locator("#pay-status").getByText(/สกุลเงินของช่องทางที่เลือกไม่ตรง/).waitFor();
  assert.equal(await panel.locator("#pay-open").isDisabled(),true);
  await shop.locator(".channel .header-name").evaluate(el => { el.textContent="MyCard"; });
  await shop.locator(".channel .price").evaluate(el => { el.textContent="NT$35"; });
  await panel.locator("#import-market").selectOption("game-tw");
  await shop.locator(".order-quantity__input").fill("2");
  await readCharge();
  await panel.getByText("ตั้งจำนวนเป็น 1 แพ็กบนหน้าร้าน แล้วอ่านยอดอีกครั้ง").waitFor();
  assert.equal(await panel.locator("#pay-confirm").isDisabled(), true);
  await shop.locator(".order-quantity__input").fill("1");
  await readCharge();
  await panel.getByRole("button", {name:/MyCard.*ไต้หวัน.*35.00 TWD/}).waitFor();
  assert.equal(await panel.locator("#pay-total").innerText(), "35.00 TWD");
  assert.match(await panel.locator("#pay-source").innerText(), /1 ช่องทาง/);
  const importedRow = panel.locator("#ranking li").filter({hasText:"ไต้หวัน · ร้าน XD"});
  assert.match(await importedRow.innerText(), /33 TWD/);
  await shop.locator(".active .product-price").evaluate(el => {el.textContent="NT$32";});
  await importedRow.getByText(/32 TWD/).waitFor();
  assert.equal(await panel.locator("#pay-total").innerText(), "35.00 TWD");
  await panel.locator("#pay-confirm").check();
  await shop.locator(".channel .price").evaluate(el => { el.textContent = "NT$38"; });
  await panel.locator("#pay-open").click();
  await panel.locator("#pay-status").getByText(/35.00 TWD.*38.00 TWD/).waitFor();
  assert.equal(await panel.locator("#pay-confirm").isChecked(), false);
  assert.equal(await panel.locator("#pay-open").isDisabled(), true);
  assert.equal(handoffs, 0);

  await panel.locator("#pay-confirm").check();
  await shop.locator(".product-card.active .product-name").evaluate(el => { el.textContent = "20 Heart Diamonds"; });
  await panel.locator("#pay-open").click();
  await panel.locator("#pay-status").getByText(/เลือกแพ็กเดียวกับ/).waitFor();
  assert.equal(await panel.locator("#pay-open").isDisabled(), true);
  assert.equal(handoffs, 0);
  await shop.locator(".product-card.active .product-name").evaluate(el => { el.textContent = "60 Heart Diamonds"; });
  await readCharge();
  await panel.getByRole("button", {name:/MyCard.*38.00 TWD/}).waitFor();
  await panel.locator("#pay-confirm").check();
  await panel.locator("#pay-open").click();
  await shop.waitForURL(origin + "/fixture/mycard");
  assert.equal(handoffs, 1);
  assert.equal(await panel.locator("#pay-open").isDisabled(), true);
});
