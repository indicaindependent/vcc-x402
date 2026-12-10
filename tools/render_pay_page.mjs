// Renders the real pay page from src/page.ts with obviously fake demo data, in three states, for the README.
// Usage: node tools/render_pay_page.mjs <outdir>  then screenshot each .html (README shots: Chrome headless, 2x).
import { readFileSync, writeFileSync, mkdirSync } from "fs";
import { fileURLToPath, pathToFileURL } from "url";
import { dirname, join } from "path";
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const out = process.argv[2] || "pay-demo"; mkdirSync(out, { recursive: true });
const src = readFileSync(join(root, "src/page.ts"), "utf8")            // strip the few TypeScript annotations
  .replace("(s: unknown)", "(s)").replace("}[c]!))", "}[c]))").replace("payPage(s: any, token: string): string", "payPage(s, token)");
const mod = join(out, "page.mjs"); writeFileSync(mod, src);
const { payPage } = await import(pathToFileURL(mod).href);
const base = { network: "eip155:84532", command: "tip", price_usd: "$0.01", pay_to: "0xDEMO00000000000000000000000000000000DEMO" };
const now = Date.now();
const mk = (s) => payPage({ ...base, ...s }, "demo-token").replace('<script src="/pay.js"></script>', "");
writeFileSync(join(out, "pay-pending.html"), mk({ status: "pending", expires_at: now + 14 * 60000 }));
// "paid" and "expired": the same DOM changes src/payclient.ts makes in showDone() and startPoll()
writeFileSync(join(out, "pay-paid.html"), mk({ status: "fulfilled", expires_at: now })
  .replace('<div id="msg"></div><a id="tx" target="_blank" rel="noopener"></a>', '<div id="msg">Paid. Thank you for the tip.</div><a id="tx" target="_blank" rel="noopener" href="#">View transaction</a>'));
writeFileSync(join(out, "pay-expired.html"), mk({ status: "expired", expires_at: now - 60000 })
  .replace('<div id="msg"></div>', '<div id="msg">This link expired. You were not charged.</div>'));
console.log("wrote 3 pages to", out);
