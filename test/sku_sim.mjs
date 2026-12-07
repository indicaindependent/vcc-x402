import fs from "node:fs"; import crypto from "node:crypto";
const S = JSON.parse(fs.readFileSync(new URL((process.env.X402_TEST_SECRETS || "./.secrets.json"), import.meta.url)));
const B = (process.env.X402_BASE || "http://127.0.0.1:8787"); const priv = crypto.createPrivateKey(S.test_discord_priv_pem);
async function send(i) { const body = JSON.stringify(i), ts = String(Math.floor(Date.now() / 1000));
  const sig = crypto.sign(null, Buffer.from(ts + body), priv).toString("hex");
  const r = await fetch(B + "/discord/interactions", { method: "POST", headers: { "user-agent": "vcc-x402-test/0.1", "content-type": "application/json", "x-signature-ed25519": sig, "x-signature-timestamp": ts }, body }); return r.json(); }
const base = (ents) => ({ type: 2, application_id: "111111111111111111", token: "t", guild_id: "1234567890", member: { user: { id: (process.env.TEST_USER_ID || "100000000000000001") } }, data: { name: "echo", options: [{ name: "text", value: "entitled" }] }, entitlements: ents });
const SKU = "555000000000000001"; let ok = 0;
let j = await send(base([{ sku_id: SKU, deleted: false }]));
let p = j?.data?.content === "echo: entitled" && !j?.data?.components; ok += p; console.log((p ? "PASS" : "FAIL") + " A Discord entitlement unlocks with no payment ::", j?.data?.content);
j = await send(base([{ sku_id: SKU, deleted: false, ends_at: "2026-01-01T00:00:00Z" }]));
const btns = j?.data?.components?.[0]?.components || [];
p = btns.length === 2 && btns[1].style === 6 && btns[1].sku_id === SKU; ok += p; console.log((p ? "PASS" : "FAIL") + " B expired entitlement -> both buy options shown (wallet + Discord store) ::", btns.map(b => b.style).join(","));
j = await send(base([{ sku_id: SKU, deleted: true }]));
p = (j?.data?.components?.[0]?.components || []).length === 2; ok += p; console.log((p ? "PASS" : "FAIL") + " C deleted (refunded) entitlement does not unlock");
console.log(ok + "/3 passed");
