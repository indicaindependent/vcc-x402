// stress_p1b.mjs - remaining Phase 1 stress-matrix rows against the live testnet worker.
import fs from "node:fs";
import { wrapFetchWithPaymentFromConfig } from "@x402/fetch";
import { ExactEvmScheme } from "@x402/evm/exact/client";
import { privateKeyToAccount } from "viem/accounts";
import { createPublicClient, http, erc20Abi } from "viem";
import { baseSepolia } from "viem/chains";

const S = JSON.parse(fs.readFileSync(new URL((process.env.X402_TEST_SECRETS || "./.secrets.json"), import.meta.url)));
const B = (process.env.X402_BASE || "http://127.0.0.1:8787");
const UA = "vcc-x402-test/0.1";
const chain = createPublicClient({ chain: baseSepolia, transport: http("https://sepolia.base.org") });
const bal = async (a) => Number(await chain.readContract({ address: "0x036CbD53842c5426634e7929541eC2318f3dCF7e", abi: erc20Abi, functionName: "balanceOf", args: [a] })) / 1e6;
const buyer = privateKeyToAccount(S.buyer_key);
let LAST_SIG = null;
const uaFetch = (u, i) => {
  if (u instanceof Request) { const h = new Headers(u.headers); h.set("user-agent", UA); if (h.get("payment-signature")) LAST_SIG = h.get("payment-signature"); return fetch(new Request(u, { headers: h })); }
  const h = new Headers(i?.headers || {}); h.set("user-agent", UA); return fetch(u, { ...(i || {}), headers: h });
};
const pay = (net = "eip155:84532") => wrapFetchWithPaymentFromConfig(uaFetch, { schemes: [{ network: net, client: new ExactEvmScheme(buyer) }] });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = [];
const rec = (n, p, d) => { results.push({ n, p, d }); console.log((p ? "PASS " : "FAIL ") + n + " :: " + d); };
async function intent(command, args = {}, user = (process.env.TEST_USER_ID || "100000000000000001")) {
  const r = await uaFetch(B + "/intents", { method: "POST", headers: { "content-type": "application/json", authorization: "Bearer " + S.BOT_SECRET },
    body: JSON.stringify({ user_id: user, guild_id: "1234567890", command, args }) });
  return { ...(await r.json()), http: r.status };
}
const state = async (u) => (await uaFetch(u + "/state")).json();
const which = process.argv[2] || "all";
const b0 = await bal(buyer.address);
let expectDebit = 0;

if (which === "all" || which === "A") {   // facilitator dies mid-settle
  const i = await intent("echo", { text: "__settle_down__" });
  const r = await pay()(i.pay_url + "/settle", { method: "POST" });
  const j = await r.json();
  let st = j; for (let k = 0; k < 12 && st.status !== "fulfilled"; k++) { await sleep(10000); st = await state(i.pay_url); }
  rec("A facilitator down mid-settle -> locked, then auto-reconciled once", r.status === 502 && st.status === "fulfilled" && /reconciled/.test(st.note || ""),
    `first ${r.status} ${j.status}; after reconcile ${st.status} (${st.note}) tx ${st.tx}`);
  expectDebit += 0.001;
}
if (which === "all" || which === "C") {   // tampered amount: a $0.01 tip signature presented to a $0.001 echo intent... and the reverse
  const tip = await intent("tip"); LAST_SIG = null;
  const echo = await intent("echo", { text: "cheap" });
  await (await pay()(echo.pay_url + "/settle", { method: "POST" })).json(); expectDebit += 0.001;
  const cheapSig = LAST_SIG;   // signed for $0.001
  const r = await uaFetch(tip.pay_url + "/settle", { method: "POST", headers: { "payment-signature": cheapSig } });
  const j = await r.json(); const st = await state(tip.pay_url);
  rec("C underpaying signature ($0.001 for a $0.01 intent) refused", r.status !== 200 && st.status === "pending", `http ${r.status} ${j.error} intent ${st.status}`);
}
if (which === "all" || which === "G") {   // wrong network: client only speaks Base mainnet
  const i = await intent("echo", { text: "wrongnet" });
  let err = ""; try { await pay("eip155:8453")(i.pay_url + "/settle", { method: "POST" }); } catch (e) { err = String(e.message).slice(0, 90); }
  const st = await state(i.pay_url);
  rec("G wrong-network wallet: clear error, intent not consumed", st.status === "pending", `client: ${err || "(no throw)"}; intent ${st.status}`);
}
if (which === "all" || which === "D") {   // intent spam
  const u = "99999" + Math.floor(Math.random() * 1e9);
  const codes = []; for (let k = 0; k < 22; k++) codes.push((await intent("echo", { text: "s" }, u)).http);
  rec("D intent spam: per-user cap 20 / 10 min", codes.slice(0, 20).every((c) => c === 200) && codes[20] === 429 && codes[21] === 429, codes.join(","));
}
if (which === "all" || which === "F") {   // load: 50 paid commands inside one minute
  const t0 = Date.now(); const out = [];
  const users = Array.from({ length: 50 }, (_, k) => "77777" + String(k).padStart(4, "0") + Math.floor(Math.random() * 1e4));
  for (let w = 0; w < 5; w++) {
    const batch = await Promise.all(users.slice(w * 10, w * 10 + 10).map(async (u) => {
      const i = await intent("echo", { text: "load" }, u);
      const r = await pay()(i.pay_url + "/settle", { method: "POST" }); return r.json();
    }));
    out.push(...batch);
  }
  const secs = ((Date.now() - t0) / 1000).toFixed(1);
  const ok = out.filter((j) => j.status === "fulfilled"); const txs = new Set(ok.map((j) => j.tx));
  expectDebit += ok.length * 0.001;
  rec("F load: 50 paid commands, all settled once", ok.length === 50 && txs.size === 50 && Number(secs) <= 60, `${ok.length}/50 fulfilled, ${txs.size} distinct tx, ${secs}s`);
}
if (which === "all" || which === "B") {   // handler throws every time: 1 try + 3 retries, then refund flag + ops ALERT
  const i = await intent("echo", { text: "__fail__" });
  const j = await (await pay()(i.pay_url + "/settle", { method: "POST" })).json(); expectDebit += 0.001;
  let st = j; for (let k = 0; k < 14 && !st.refund_needed; k++) { await sleep(10000); st = await state(i.pay_url); }
  rec("B handler failure: retried 3x, then refund flagged", st.status === "paid" && st.refund_needed === true && st.handler_attempts === 4, `status ${st.status} attempts ${st.handler_attempts} refund_needed ${st.refund_needed}`);
}
await sleep(8000);
const b1 = await bal(buyer.address); const moved = +(b0 - b1).toFixed(6);
rec("Z on-chain debit matches payments exactly (no double charge)", Math.abs(moved - expectDebit) < 1e-9, `buyer -${moved}, expected ${expectDebit.toFixed(3)}`);
fs.writeFileSync(new URL(`./stress_p1b_${which}.json`, import.meta.url), JSON.stringify({ at: new Date().toISOString(), b0, b1, results }, null, 1));
console.log(`${results.filter((r) => r.p).length}/${results.length} passed`);
