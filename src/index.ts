// index.ts - vcc-x402 core worker (Base Sepolia testnet). Apache-2.0.
// Non-custodial: no keys, no funds. payTo = the seller's address; buyers sign in their own wallet.
import { Hono } from "hono";
import { paymentMiddleware, x402ResourceServer } from "@x402/hono";
import { HTTPFacilitatorClient } from "@x402/core/server";
import { ExactEvmScheme } from "@x402/evm/exact/server";
import { Env, json, newId, signIntentId, openIntentToken, bearerOk, usdToAtomic, rateOk } from "./util";
import { PRICES, runHandler } from "./handlers";
import { payPage } from "./page";
import { PAY_JS } from "./payjs.generated";
import { handleInteraction } from "./discord";
export { Intent } from "./intent";

const app = new Hono<{ Bindings: Env }>();
const SEC = { "x-content-type-options": "nosniff", "referrer-policy": "no-referrer", "x-frame-options": "DENY" };

app.get("/health", (c) => json({ ok: true, network: c.env.NETWORK, phase: 1 }));

// --- Human lane: the bot (holding BOT_SECRET) creates an intent, then shows the user a Pay button. ---
app.post("/intents", async (c) => {
  if (!bearerOk(c.req.raw, c.env.BOT_SECRET)) return json({ error: "unauthorized" }, 401);
  const b = await c.req.json<any>().catch(() => null);
  if (!b || !/^\d{5,25}$/.test(String(b.user_id)) || !/^\d{5,25}$/.test(String(b.guild_id))) return json({ error: "user_id and guild_id required" }, 400);
  const price = PRICES[String(b.command)];
  if (!price) return json({ error: "unknown command" }, 400);
  if (!(await rateOk(c.env, `u:${b.guild_id}:${b.user_id}`, 20, 600000)) || !(await rateOk(c.env, `g:${b.guild_id}`, 300, 600000)))
    return json({ error: "rate limited" }, 429);
  const id = newId();
  const stub = c.env.INTENTS.get(c.env.INTENTS.idFromName(id));
  const r = await stub.fetch("https://do/init", { method: "POST", body: JSON.stringify({
    id, user_id: String(b.user_id), guild_id: String(b.guild_id), command: String(b.command),
    args: (b.args && typeof b.args === "object") ? b.args : {}, price_usd: price,
    price_atomic: usdToAtomic(price), network: c.env.NETWORK, pay_to: c.env.PAY_TO }) });
  if (!r.ok) return json({ error: "init failed" }, 500);
  const token = await signIntentId(c.env, id);
  return json({ ...(await r.json<any>()), pay_url: `${c.env.PUBLIC_BASE}/pay/${token}` });
});

async function intentStub(c: any) {
  const id = await openIntentToken(c.env, c.req.param("token"));
  return id ? c.env.INTENTS.get(c.env.INTENTS.idFromName(id)) : null;
}

app.get("/pay.js", () => new Response(PAY_JS, { headers: { "content-type": "text/javascript", "cache-control": "no-store", ...SEC } }));
app.get("/pay/:token", async (c) => {
  const stub = await intentStub(c);
  if (!stub) return new Response("Not found", { status: 404, headers: SEC });
  const r = await stub.fetch("https://do/state");
  if (!r.ok) return new Response("Not found", { status: 404, headers: SEC });
  return new Response(payPage(await r.json(), c.req.param("token")), { headers: { "content-type": "text/html; charset=utf-8",
    "content-security-policy": "default-src 'self'; script-src 'self'; style-src 'unsafe-inline'; connect-src 'self' https:; img-src 'self' data:", ...SEC } });
});
app.get("/pay/:token/state", async (c) => {
  const stub = await intentStub(c);
  return stub ? stub.fetch("https://do/state") : json({ error: "not found" }, 404);
});
app.post("/pay/:token/settle", async (c) => {
  const stub = await intentStub(c);
  if (!stub) return json({ error: "not found" }, 404);
  const h = new Headers();
  for (const k of ["payment-signature", "x-payment"]) { const v = c.req.header(k); if (v) h.set(k, v); }
  return stub.fetch("https://do/settle", { method: "POST", headers: h });
});

// --- Discord interactions endpoint (signature-verified; unused until a Discord app points here) ---
app.post("/discord/interactions", (c) => handleInteraction(c.req.raw, c.env as any));

// --- Receipts (seller/bot side) ---
app.get("/receipts", async (c) => {
  if (!bearerOk(c.req.raw, c.env.BOT_SECRET)) return json({ error: "unauthorized" }, 401);
  const user = c.req.query("user_id"), guild = c.req.query("guild_id");
  const q = user ? c.env.DB.prepare("SELECT * FROM receipts WHERE user_id=? ORDER BY paid_at DESC LIMIT 200").bind(user)
    : guild ? c.env.DB.prepare("SELECT * FROM receipts WHERE guild_id=? ORDER BY paid_at DESC LIMIT 500").bind(guild)
    : c.env.DB.prepare("SELECT * FROM receipts ORDER BY paid_at DESC LIMIT 200");
  return json({ receipts: (await q.all()).results });
});

// --- Agent lane: pure x402 (402 -> sign -> settle), no human, no Discord. ---
let AGENT_MW: any = null;
app.use("/x/*", async (c, next) => {
  if (!AGENT_MW) {
    const srv = new x402ResourceServer(new HTTPFacilitatorClient({ url: c.env.FACILITATOR_URL }))
      .register(c.env.NETWORK as `${string}:${string}`, new ExactEvmScheme());
    const routes: Record<string, any> = {};
    for (const [cmd, price] of Object.entries(PRICES)) routes[`POST /x/${cmd}`] = {
      accepts: [{ scheme: "exact", price, network: c.env.NETWORK, payTo: c.env.PAY_TO }],
      description: `vcc-x402 ${cmd}`, mimeType: "application/json" };
    AGENT_MW = paymentMiddleware(routes, srv);
  }
  return AGENT_MW(c, next);
});
app.post("/x/:cmd", async (c) => {
  const args = await c.req.json<any>().catch(() => ({}));
  try { return json({ ok: true, result: await runHandler(c.req.param("cmd"), args || {}) }); }
  catch (e) { return json({ ok: false, error: String((e as Error).message) }, 500); }
});

app.notFound(() => json({ error: "not found" }, 404));
export default app;
