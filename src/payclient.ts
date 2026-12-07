// payclient.ts - browser script for the pay page (bundled to /pay.js). Uses the buyer's own injected wallet. (Apache-2.0)
import { wrapFetchWithPaymentFromConfig } from "@x402/fetch";
import { ExactEvmScheme } from "@x402/evm/exact/client";
import { createWalletClient, custom } from "viem";
import { baseSepolia, base } from "viem/chains";

const $ = (id: string) => document.getElementById(id) as HTMLElement;
const say = (t: string) => { $("msg").textContent = t; };

let polling: any = null;
function showDone(d: any, chainId: number) {
  ($("pay") as HTMLButtonElement).disabled = true;
  $("pay").textContent = "Already paid";
  say("Paid. " + (d.result || ""));
  if (d.tx) { const a = $("tx") as HTMLAnchorElement; a.href = (chainId === 8453 ? "https://basescan.org/tx/" : "https://sepolia.basescan.org/tx/") + d.tx; a.textContent = "View transaction"; }
}
function startPoll() {
  if (polling) return;
  const chainId = ($("app").dataset.network === "eip155:8453") ? 8453 : 84532;
  polling = setInterval(async () => {
    try {
      const r = await fetch(location.pathname + "/state", { cache: "no-store" });
      if (!r.ok) return;
      const d = await r.json();
      if (d.status === "paid" || d.status === "fulfilled") { clearInterval(polling); showDone(d, chainId); }
      else if (d.status === "expired") { clearInterval(polling); ($("pay") as HTMLButtonElement).disabled = true; $("pay").textContent = "Expired"; say("This link expired. You were not charged."); }
    } catch { /* keep polling */ }
  }, 2000);
}
async function pay() {
  const eth = (window as any).ethereum;
  if (!eth) { say("No browser wallet found. Install Coinbase Wallet or MetaMask, then reload."); return; }
  const net = $("app").dataset.network || "eip155:84532";
  const chain = net === "eip155:8453" ? base : baseSepolia;
  ($("pay") as HTMLButtonElement).disabled = true;
  startPoll();
  try {
    const [addr] = await eth.request({ method: "eth_requestAccounts" });
    try { await eth.request({ method: "wallet_switchEthereumChain", params: [{ chainId: "0x" + chain.id.toString(16) }] }); } catch { /* user may already be on it */ }
    const wallet = createWalletClient({ account: addr, chain, transport: custom(eth) });
    const signer = { address: addr as `0x${string}`, signTypedData: (m: any) => wallet.signTypedData({ account: addr, ...m }) };
    const f = wrapFetchWithPaymentFromConfig(fetch, { schemes: [{ network: net as any, client: new ExactEvmScheme(signer as any) }] });
    say("Your wallet will ask you to SIGN, not send. Approve the signature request. If it opens a Send screen, close that: it is not this payment.");
    const r = await f(location.pathname + "/settle", { method: "POST" });
    const d = await r.json();
    if (r.ok) {
      if (polling) clearInterval(polling);
      ($("pay") as HTMLButtonElement).textContent = "Already paid";
      say(d.already_paid ? "Already paid. Nothing more was charged." : "Paid. " + (d.result || ""));
      if (d.tx) { const a = $("tx") as HTMLAnchorElement; a.href = (chain.id === 8453 ? "https://basescan.org/tx/" : "https://sepolia.basescan.org/tx/") + d.tx; a.textContent = "View transaction"; }
    } else { say("Not paid: " + (d.error || r.status) + ". You were not charged."); ($("pay") as HTMLButtonElement).disabled = false; }
  } catch (e: any) {
    say("Payment cancelled or failed: " + String(e?.shortMessage || e?.message || e).slice(0, 160));
    ($("pay") as HTMLButtonElement).disabled = false;
  }
}
document.addEventListener("DOMContentLoaded", () => { $("pay")?.addEventListener("click", pay); });
