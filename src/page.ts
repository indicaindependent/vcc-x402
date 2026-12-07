// page.ts - the pay page HTML. No inline script (CSP script-src 'self'); all logic lives in /pay.js. (Apache-2.0)
const esc = (s: unknown) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));

export function payPage(s: any, token: string): string {
  const testnet = s.network === "eip155:84532";
  const mins = Math.max(0, Math.round((s.expires_at - Date.now()) / 60000));
  const done = s.status === "paid" || s.status === "fulfilled";
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Pay ${esc(s.price_usd)} USDC</title>
<style>body{font:16px/1.5 system-ui,sans-serif;background:#0f1115;color:#e8e8e8;display:flex;justify-content:center;padding:32px}
main{max-width:440px;width:100%;background:#181b22;border:1px solid #2a2f3a;border-radius:12px;padding:24px}
h1{font-size:20px;margin:0 0 4px}.price{font-size:32px;font-weight:700;margin:12px 0}.row{display:flex;justify-content:space-between;color:#a9b0bd;font-size:14px;margin:4px 0}
.badge{display:inline-block;background:#3a2f00;color:#ffd666;border-radius:6px;padding:2px 8px;font-size:12px}
button{width:100%;margin-top:18px;padding:14px;font-size:16px;font-weight:600;border:0;border-radius:8px;background:#3b82f6;color:#fff;cursor:pointer}
button:disabled{background:#3a4150;cursor:default}#msg{margin-top:14px;min-height:24px;color:#cfd5df}a{color:#7fb0ff}
.note{font-size:12px;color:#8a93a3;margin-top:16px}</style></head>
<body><main id="app" data-network="${esc(s.network)}" data-token="${esc(token)}">
${testnet ? '<span class="badge">TEST NETWORK: no real money</span>' : ""}
<h1>${esc(s.command)}</h1><div class="price">${esc(s.price_usd)} <small>USDC</small></div>
<div class="row"><span>Network</span><span>${testnet ? "Base Sepolia (test)" : "Base"}</span></div>
<div class="row"><span>Paid to</span><span title="${esc(s.pay_to)}">${esc(String(s.pay_to).slice(0, 6))}...${esc(String(s.pay_to).slice(-4))}</span></div>
<div class="row"><span>Status</span><span>${esc(s.status)}</span></div>
<div class="row"><span>Link expires</span><span>${done ? "-" : mins + " min"}</span></div>
<button id="pay" ${done || s.status === "expired" ? "disabled" : ""}>${done ? "Already paid" : s.status === "expired" ? "Expired" : "Connect wallet and pay"}</button>
<div id="msg"></div><a id="tx" target="_blank" rel="noopener"></a>
<p class="note">Your wallet will show a signature request, not a Send screen. This page updates by itself once the payment settles.</p>
<p class="note">You sign one USDC transfer for exactly this price, straight to the seller. This service never holds your money or keys, and the bot will never DM you a pay link.</p>
</main><script src="/pay.js"></script></body></html>`;
}
