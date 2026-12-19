// Draws a made-up receipt for an entry. The caller opens and closes the browser page.
import { createHash } from 'node:crypto';

const STYLE = `body{margin:0;padding:26px;width:340px;font:15px/1.6 monospace;background:#fffdf8;color:#1c1c1c}
h1{font-size:20px;text-align:center;margin:0 0 4px;text-transform:uppercase}p{margin:2px 0;text-align:center}
table{width:100%;margin:14px 0;border-top:1px dashed;border-bottom:1px dashed}td:last-child{text-align:right}
.total{font-size:18px;font-weight:bold}`;

export async function drawReceipt(page, entry) {
  const tax = Math.round(entry.amount * 5) / 100;
  const [year, month, day] = entry.date.split('-');
  await page.setContent(`<style>${STYLE}</style><h1>${entry.merchant}</h1>
    <p>${day}/${month}/${year} ${entry.time}</p>
    <table><tr><td>${entry.note}</td><td>${(entry.amount - tax).toFixed(2)}</td></tr>
    <tr><td>Tax</td><td>${tax.toFixed(2)}</td></tr>
    <tr class="total"><td>TOTAL</td><td>Rs ${entry.amount.toFixed(2)}</td></tr></table>
    <p>Paid by UPI</p><p>Thank you, visit again</p>`);
  const buffer = await page.screenshot({ type: 'jpeg', quality: 85, fullPage: true });
  return { buffer, mimeType: 'image/jpeg', sha256: createHash('sha256').update(buffer).digest('hex') };
}
