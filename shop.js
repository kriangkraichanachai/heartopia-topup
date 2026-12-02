"use strict";

// Runs in the active shop tab. Read the same product and channel cards shown to the player.
function inspectShop(action, recipient, target) {
  if (!["https://webpay.xd.com", "https://webpay.starforce.tw"].includes(location.origin) || !/^\/heartopia\/?$/.test(location.pathname)) return null;
  const visible = el => el?.getClientRects().length > 0 && getComputedStyle(el).visibility === "visible";
  const text = el => el?.innerText.trim() || "";
  const unavailable = el => !!el.closest('[disabled],[aria-disabled="true"],.disabled,.sold-out');
  const fields = [...document.querySelectorAll(".ant-form-item")].filter(visible);
  function choice(label) {
    const field = fields.find(el => label.test(text(el.querySelector("label")).replace(/[：:]\s*$/, "").trim()));
    const control = field?.querySelector('[role="combobox"],select');
    if (!visible(control)) return "";
    return control.tagName === "SELECT" ? text(control.selectedOptions[0]) : text(control);
  }
  const server = choice(/^(เซิร์ฟเวอร์เกม|伺服器|遊戲伺服器|server|game server)$/i);
  const name = choice(/^(ชื่อตัวละคร|角色名稱|角色名|character|character name)$/i);
  const body = document.body.innerText;
  const uid = body.match(/^\s*(?:UID|角色\s*UID|UID ตัวละคร)\s*[:：]\s*([A-Za-z0-9_-]+)[ \t]*$/im)?.[1] || "";
  const aid = body.match(/^\s*AID\s*[:：]\s*(\d+)[ \t]*$/im)?.[1] || "";
  const match = Boolean(name && server && recipient && recipient.name === name && recipient.server === server &&
    (!uid || uid === recipient.uid) && (!aid || aid === recipient.aid));
  const money = /^(?:(?:THB|TWD|NTD|NT\$|USD)\s*[\d,]+(?:\.\d{1,2})?|[\d,]+(?:\.\d{1,2})?\s*(?:THB|TWD|NTD|NT\$|USD))$/i;
  const taiwanPrice = value => money.test(value) && /TWD|NTD|NT\$/i.test(value);
  const cards = [...document.querySelectorAll(".product-card")].filter(visible);
  const items = cards.map(card => {
    const name = text(card.querySelector(".product-name"));
    const price = text(card.querySelector(".product-price"));
    const limit = text(card.querySelector(".product-limit"));
    const available = !unavailable(card) && !/(?:สต็อก|限購|庫存|stock)\s*[:：]?\s*0\b/i.test(limit);
    return { name, price, limit, available: available && taiwanPrice(price), active: card.classList.contains("active") };
  });
  const selection = items.find(item => item.active && item.available);
  const quantity = document.querySelector(".order-quantity__input")?.value || "";
  const channels = [...document.querySelectorAll(".channel-content")].filter(visible);
  const myCard = channels.find(el => /^my\s*card(?:\s*(?:點數卡|點數|會員扣點))?$/i.test(text(el.querySelector(".header-name"))) &&
    !unavailable(el) && !el.closest('.channel-card.disabled'));
  const currentPrice = myCard?.querySelector(".price:not(del):not(s)");
  const channelPrice = visible(currentPrice) ? text(currentPrice) : "";
  const ready = Boolean(match && selection && taiwanPrice(selection.price) && taiwanPrice(channelPrice) && /^[1-9]\d*$/.test(quantity));
  let acted = false;
  if (action === "choose" && match) {
    const index = items.findIndex(item => item.available && item.name === target?.name && item.price === target.price);
    if (index >= 0 && items.filter(item => item.name === target.name).length === 1) {
      cards[index].click();
      acted = true;
    }
  }
  if (action === "review" && ready && selection.name === target?.name &&
      selection.price === target.price && channelPrice === target.channelPrice && quantity === target.quantity) {
    myCard.scrollIntoView({ block: "center" });
    acted = true;
  }
  return { name, server, uid, aid, match, items, selection, quantity, myCard: Boolean(myCard), channelPrice, ready, acted };
}
