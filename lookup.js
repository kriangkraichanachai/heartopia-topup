import { characterForm } from "./gateway.js";

export async function checkRecipient(request) {
  const granted = await chrome.permissions.request({origins:["https://htp.i-amservice.com/*"]});
  if (!granted) return {status:"permission"};
  const tabs = await chrome.tabs.query({currentWindow:true,url:"https://htp.i-amservice.com/htp.php*"});
  const forms = tabs.filter(tab=>new URL(tab.url).pathname==="/htp.php");
  if (!forms.length) return {status:"noTab"};
  if (forms.length>1) return {status:"multipleTabs"};
  const [entry] = await chrome.scripting.executeScript({
    target:{tabId:forms[0].id}, func:characterForm, args:[request]
  });
  return entry?.result || {status:"noForm"};
}

export const lookupMessages = {
  found:"HTP พบข้อมูลตัวละครในระบบ",
  rejected:"HTP แจ้งว่าไม่พบตัวละครหรือข้อมูลผู้รับไม่ตรงกัน",
  permission:"ต้องอนุญาตให้ส่วนขยายใช้แท็บ HTP ก่อนส่งตรวจ",
  noTab:"เปิดฟอร์ม Heartopia บน HTP และล็อกอินในหน้าต่าง Chrome นี้ แล้วกดส่งตรวจอีกครั้ง",
  multipleTabs:"พบแท็บ HTP หลายแท็บ ให้เปิดฟอร์มที่ต้องการไว้เพียงแท็บเดียวในหน้าต่างนี้",
  noForm:"ยังไม่พบฟอร์มตรวจตัวละครในแท็บ HTP กรุณาล็อกอินและเปิดหน้าที่แสดงช่อง UID และ AID",
  invalid:"ส่งข้อมูลไม่ได้ ตรวจว่าเซิร์ฟเวอร์มีในฟอร์ม HTP และปุ่มตรวจสอบพร้อมใช้งาน",
  pending:"แท็บ HTP กำลังตรวจข้อมูลอยู่ กรุณารอผลก่อนส่งอีกครั้ง",
  changed:"ข้อมูลผู้รับในแท็บ HTP เปลี่ยนระหว่างตรวจ กรุณาตรวจใหม่",
  unconfirmed:"ยังยืนยันผลจาก HTP ไม่ได้ ตรวจสถานะบนแท็บ HTP ก่อนลองใหม่"
};
