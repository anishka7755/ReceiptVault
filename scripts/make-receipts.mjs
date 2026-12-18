// Renders the synthetic receipts used by tests and manual checks. Invented shops only.
// Run: node scripts/make-receipts.mjs
import { chromium } from '@playwright/test';

const OUT = 'server/test/fixtures/receipts';
const STYLE = `<style>body{margin:0;padding:24px;width:340px;font:15px/1.5 monospace;background:#fff;color:#111}
h1{font-size:20px;text-align:center;margin:0}p{margin:2px 0;text-align:center}table{width:100%;margin:12px 0;border-top:1px dashed;border-bottom:1px dashed}
td:last-child{text-align:right}.total{font-size:18px;font-weight:bold}</style>`;
const rows = (list) => list.map(([a, b]) => `<tr><td>${a}</td><td>${b}</td></tr>`).join('');

const CAFE = `${STYLE}<h1>TIFFIN HOUSE</h1><p>14 Lake Road, Pune</p><p>Bill 2041 &nbsp; 15/12/2026 19:30</p>
<table>${rows([['Masala Dosa x2', '160.00'], ['Filter Coffee x2', '60.00'], ['Subtotal', '220.00'], ['GST 5%', '11.00'], ['Discount', '-6.00']])}
<tr class="total"><td>TOTAL</td><td>Rs 225.00</td></tr></table>
<table>${rows([['Cash given', '500.00'], ['Change', '275.00']])}</table><p>Thank you, visit again</p>`;
const INVOICE = `${STYLE}<h1>BRIGHT POWER</h1><p>Electricity bill</p><p>Bill date: 10 December 2026</p>
<table>${rows([['Units used', '312'], ['Energy charges', '₹2,184.00'], ['Fixed charges', '₹150.00'], ['Tax', '₹116.50']])}
<tr class="total"><td>Amount paid</td><td>₹2,450.50</td></tr></table><p>Paid by UPI</p>`;
const HISTORY = `${STYLE}<h1>Payment history</h1><p>14 December 2026</p>
<table>${rows([['Chai Point<br>UPI 09:12', '₹40.00'], ['City Cabs<br>UPI 10:05', '₹230.00'], ['Green Basket Grocery<br>UPI 18:47', '₹684.00']])}</table>`;

const browser = await chromium.launch(process.platform === 'win32' ? { channel: 'chrome' } : {});
const page = await browser.newPage({ viewport: { width: 388, height: 420 }, deviceScaleFactor: 2 });
for (const [name, html] of [['receipt-clear', CAFE], ['payment-history', HISTORY]]) {
  await page.setContent(html);
  await page.screenshot({ path: `${OUT}/${name}.png`, fullPage: true });
}
await page.setContent(INVOICE);
await page.pdf({ path: `${OUT}/invoice.pdf`, width: '400px', height: '520px', printBackground: true });
await browser.close();
