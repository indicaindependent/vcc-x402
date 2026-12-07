// discord_sim.mjs - simulated Discord interactions against the live testnet worker (no Discord involved).
import fs from "node:fs"; import crypto from "node:crypto";
import { wrapFetchWithPaymentFromConfig } from "@x402/fetch";
import { ExactEvmScheme } from "@x402/evm/exact/client";
import { privateKeyToAccount } from "viem/accounts";
const S = JSON.parse(fs.readFileSync(new URL((process.env.X402_TEST_SECRETS || "./.secrets.json"), import.meta.url)));
const B = (process.env.X402_BASE || "http://127.0.0.1:8787"), UA = "vcc-x402-test/0.1";
const priv = crypto.createPrivateKey(S.test_discord_priv_pem);
const res = []; const rec = (n, ok, d) => { res.push(ok); console.log((ok ? "PASS " : "FAIL ") + n + " :: " + d); };
async function send(i, { forge = false, oldTs = false } = {}) {
  const body = JSON.stringify(i), ts = String(Math.floor(Date.now() / 1000) - (oldTs ? 900 : 0));
  let sig = crypto.sign(null, Buffer.from(ts + body), priv).toString("hex");
  if (forge) sig = sig.slice(0, -2) + (sig.endsWith("00") ? "11" : "00");
  const r = await fetch(B + "/discord/interactions", { method: "POST", headers: { "user-agent": UA, "content-type": "application/json", "x-signature-ed25519": sig, "x-signature-timestamp": ts }, body });
  return { status: r.status, j: await r.json().catch(() => null) };
}
const cmd = (name, extra = {}) => ({ type: 2, application_id: "111111111111111111", token: "sim-token-" + Date.now(), guild_id: "1234567890",
  member: { user: { id: (process.env.TEST_USER_ID || "100000000000000001") } }, data: { name, options: name === "echo" ? [{ name: "text", value: "from discord sim" }] : [] }, ...extra });

let r = await send({ type: 1 }); rec("1 PING answered", r.status === 200 && r.j?.type === 1, `http ${r.status} type ${r.j?.type}`);
r = await send({ type: 1 }, { forge: true }); rec("2 forged signature refused", r.status === 401, `http ${r.status}`);
r = await send({ type: 1 }, { oldTs: true }); rec("3 stale (15 min old) signature refused", r.status === 401, `http ${r.status}`);
r = await send(cmd("nosuch")); rec("4 unknown command handled", r.j?.data?.content === "Unknown command.", r.j?.data?.content);
r = await send(cmd("tip"));
const tipBtn = r.j?.data?.components?.[0]?.components || [];
rec("5 /tip shows ephemeral Pay link, no Discord SKU button", r.j?.data?.flags === 64 && tipBtn.length === 1 && tipBtn[0].style === 5 && /\/pay\//.test(tipBtn[0].url), `${tipBtn.length} button(s): ${tipBtn.map(b => b.label || b.sku_id).join(", ")}`);
r = await send(cmd("echo", { entitlements: [{ sku_id: "999", deleted: false }] }));
rec("6 unrelated entitlement does NOT unlock (no SKU configured yet)", !!r.j?.data?.components, `content: ${String(r.j?.data?.content).slice(0, 60)}`);
r = await send(cmd("echo"));
const url = r.j?.data?.components?.[0]?.components?.[0]?.url;
const uaFetch = (u, i) => u instanceof Request ? fetch(new Request(u, { headers: new Headers([...u.headers, ["user-agent", UA]]) })) : fetch(u, { ...(i || {}), headers: { ...(i?.headers || {}), "user-agent": UA } });
const pay = wrapFetchWithPaymentFromConfig(uaFetch, { schemes: [{ network: "eip155:84532", client: new ExactEvmScheme(privateKeyToAccount(S.buyer_key)) }] });
const pr = await pay(url + "/settle", { method: "POST" }); const pj = await pr.json();
rec("7 pay from Discord link: fulfilled + Discord reply prepared", pj.status === "fulfilled" && pj.followup === "recorded", `http ${pr.status} status ${pj.status} followup ${pj.followup} tx ${pj.tx}`);
const st = await (await uaFetch(url + "/state")).json();
rec("8 interaction token never exposed by the public state", !JSON.stringify(st).includes("sim-token"), `keys: ${Object.keys(st).join(",")}`);
console.log(`\n${res.filter(Boolean).length}/${res.length} passed`);
