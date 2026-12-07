// stress_p1.mjs - Phase 1 stress matrix against the live testnet worker. Node 24. Reads ../private secrets.
import fs from "node:fs";
import { wrapFetchWithPaymentFromConfig } from "@x402/fetch";
import { ExactEvmScheme } from "@x402/evm/exact/client";
import { privateKeyToAccount } from "viem/accounts";
import { createPublicClient, http, erc20Abi } from "viem";
import { baseSepolia } from "viem/chains";

const S = JSON.parse(fs.readFileSync(new URL((process.env.X402_TEST_SECRETS || "./.secrets.json"), import.meta.url)));
const B = (process.env.X402_BASE || "http://127.0.0.1:8787");
const USDC = "0x036CbD53842c5426634e7929541eC2318f3dCF7e";
const UA = { "user-agent": "vcc-x402-test/0.1" };
const chain = createPublicClient({ chain: baseSepolia, transport: http("https://sepolia.base.org") });
const bal = async (a) => Number(await chain.readContract({ address: USDC, abi: erc20Abi, functionName: "balanceOf", args: [a] })) / 1e6;
const buyer = privateKeyToAccount(S.buyer_key), broke = privateKeyToAccount(S.seller_key);
// The x402 client calls fetch with a Request object (payment-signature header lives ON the Request), so keep it intact.
let LAST_SIG = null;
const uaFetch = (u, i) => {
  if (u instanceof Request) { const h = new Headers(u.headers); h.set("user-agent", UA["user-agent"]); if (h.get("payment-signature")) LAST_SIG = h.get("payment-signature"); return fetch(new Request(u, { headers: h })); }
  const h = new Headers(i?.headers || {}); h.set("user-agent", UA["user-agent"]); if (h.get("payment-signature")) LAST_SIG = h.get("payment-signature"); return fetch(u, { ...(i || {}), headers: h });
};
const payFetch = (acct) => wrapFetchWithPaymentFromConfig(uaFetch, { schemes: [{ network: "eip155:84532", client: new ExactEvmScheme(acct) }] });
const results = [];
const rec = (name, pass, detail) => { results.push({ name, pass, detail }); console.log((pass ? "PASS " : "FAIL ") + name + " :: " + detail); };
async function intent(command, args = {}) {
  const r = await fetch(B + "/intents", { method: "POST", headers: { ...UA, "content-type": "application/json", authorization: "Bearer " + S.BOT_SECRET },
    body: JSON.stringify({ user_id: (process.env.TEST_USER_ID || "100000000000000001"), guild_id: "1234567890", command, args }) });
  return r.json();
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const b0 = await bal(buyer.address), s0 = await bal(S.seller_addr);
console.log("start balances buyer", b0, "seller", s0);

// 1 happy path
const i1 = await intent("echo", { text: "hello" });
const r1 = await payFetch(buyer)(i1.pay_url + "/settle", { method: "POST" });
const j1 = await r1.json();
rec("1 happy path pays + fulfils", r1.status === 200 && j1.status === "fulfilled" && /^0x[0-9a-f]{64}$/i.test(j1.tx || ""), `http ${r1.status} status ${j1.status} result "${j1.result}" tx ${j1.tx}`);

// 2 second attempt on a paid intent returns already_paid, no new charge
const r2 = await payFetch(buyer)(i1.pay_url + "/settle", { method: "POST" });
const j2 = await r2.json();
rec("2 repeat pay on settled intent is refused", j2.already_paid === true, `http ${r2.status} already_paid=${j2.already_paid}`);

// 3 concurrent double-click: two parallel payments on one fresh intent
const i3 = await intent("echo", { text: "race" });
const [ra, rb] = await Promise.all([payFetch(buyer)(i3.pay_url + "/settle", { method: "POST" }), payFetch(buyer)(i3.pay_url + "/settle", { method: "POST" })]);
const ja = await ra.json(), jb = await rb.json();
const settledOnce = [ja, jb].filter((j) => j.status === "fulfilled" && !j.already_paid).length === 1;
rec("3 concurrent double-pay settles once", settledOnce, `A ${ra.status} ${ja.status}/${ja.already_paid ?? ""}  B ${rb.status} ${jb.status}/${jb.already_paid ?? ""}`);

// 4 replay: take a signed payment for intent X, present it to intent Y
const i4a = await intent("echo", { text: "x" }), i4b = await intent("echo", { text: "y" });
const pr = await fetch(i4a.pay_url + "/settle", { method: "POST", headers: UA });
LAST_SIG = null;
await (await payFetch(buyer)(i4a.pay_url + "/settle", { method: "POST" })).json();
const sigHeader = LAST_SIG;
const r4 = await fetch(i4b.pay_url + "/settle", { method: "POST", headers: { ...UA, "payment-signature": sigHeader } });
const j4 = await r4.json();
rec("4 replayed signature on another intent is refused", r4.status !== 200 && j4.status !== "fulfilled", `http ${r4.status} status ${j4.status} error ${j4.error}`);

// 5 handler failure after settlement: paid, not fulfilled, ops ALERT expected
const i5 = await intent("echo", { text: "__fail__" });
const r5 = await payFetch(buyer)(i5.pay_url + "/settle", { method: "POST" });
const j5 = await r5.json();
rec("5 handler failure leaves paid-not-fulfilled", j5.status === "paid" && !!j5.tx, `http ${r5.status} status ${j5.status} tx ${j5.tx}`);

// 6 wallet with no USDC is refused before anything settles
const i6 = await intent("echo", { text: "broke" });
const r6 = await payFetch(broke)(i6.pay_url + "/settle", { method: "POST" }).catch((e) => ({ status: "throw", json: async () => ({ error: String(e.message).slice(0, 120) }) }));
const j6 = await r6.json();
rec("6 unfunded wallet is refused", r6.status !== 200 && j6.status !== "fulfilled", `http ${r6.status} error ${j6.error}`);

// 7 agent lane pure x402
const r7 = await payFetch(buyer)(B + "/x/echo", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ text: "agent" }) });
const t7 = await r7.text();
rec("7 agent lane pays + returns result", r7.status === 200 && t7.includes("echo: agent"), `http ${r7.status} ${t7.slice(0, 100)}`);

// 8 forged pay link
const r8 = await fetch(B + "/pay/" + i1.intent_id + ".AAAAAAAAAAAAAAAAAAAAAA/settle", { method: "POST", headers: UA });
rec("8 forged pay link refused", r8.status === 404, `http ${r8.status}`);

await sleep(8000);
const b1 = await bal(buyer.address), s1 = await bal(S.seller_addr);
const expectPaid = [1, 3, 5].length * 0.001 + 0.001; // intents 1, 3 (once), 5 (paid) + agent lane; replay (4a) also paid once
const moved = +(b0 - b1).toFixed(6), recvd = +(s1 - s0).toFixed(6);
rec("9 on-chain: buyer debit == seller credit, no double charge", Math.abs(moved - recvd) < 1e-9 && Math.abs(moved - (expectPaid + 0.001)) < 1e-9,
  `buyer -${moved} seller +${recvd} expected ${(expectPaid + 0.001).toFixed(3)} (5 payments x $0.001)`);
fs.writeFileSync(new URL("./stress_p1_results.json", import.meta.url), JSON.stringify({ at: new Date().toISOString(), b0, b1, s0, s1, results }, null, 1));
console.log(`\n${results.filter((r) => r.pass).length}/${results.length} passed`);
