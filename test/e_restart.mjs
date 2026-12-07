import fs from "node:fs";
import { wrapFetchWithPaymentFromConfig } from "@x402/fetch";
import { ExactEvmScheme } from "@x402/evm/exact/client";
import { privateKeyToAccount } from "viem/accounts";
const S = JSON.parse(fs.readFileSync((process.env.X402_TEST_SECRETS || "./.secrets.json"))); const B = (process.env.X402_BASE || "http://127.0.0.1:8787");
const ua = (u, i) => u instanceof Request ? fetch(new Request(u, { headers: new Headers([...u.headers, ["user-agent", "vcc-x402-test/0.1"]]) })) : fetch(u, { ...(i||{}), headers: { ...(i?.headers||{}), "user-agent": "vcc-x402-test/0.1" } });
if (process.argv[2] === "create") {
  const i = await (await ua(B + "/intents", { method: "POST", headers: { "content-type": "application/json", authorization: "Bearer " + S.BOT_SECRET }, body: JSON.stringify({ user_id: (process.env.TEST_USER_ID || "100000000000000001"), guild_id: "1234567890", command: "echo", args: { text: "survived restart" } }) })).json();
  fs.writeFileSync("/tmp/e_intent.json", JSON.stringify(i)); console.log("created", i.intent_id, i.status);
} else {
  const i = JSON.parse(fs.readFileSync("/tmp/e_intent.json"));
  const pay = wrapFetchWithPaymentFromConfig(ua, { schemes: [{ network: "eip155:84532", client: new ExactEvmScheme(privateKeyToAccount(S.buyer_key)) }] });
  const j = await (await pay(i.pay_url + "/settle", { method: "POST" })).json();
  console.log((j.status === "fulfilled" && j.result === "echo: survived restart" ? "PASS" : "FAIL") + " E worker redeployed mid-flow, intent survives and pays ::", j.status, j.result, j.tx);
}
