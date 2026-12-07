// discord.ts - Discord interactions adapter for vcc-x402 (Apache-2.0).
// Policy (Discord Monetization Requirements, eff. Oct 7 2024): a paid command unlocks on an x402 payment OR a
// matching Discord Premium Apps entitlement. The x402 price may never be lower than the Discord SKU price;
// the button text never says "cheaper". /tip is a tip, not a paid capability, so it has no SKU.
import { Env, json, newId, signIntentId, usdToAtomic, rateOk } from "./util";
import { PRICES, runHandler } from "./handlers";

// command -> Discord SKU id that grants it (filled in when the app's SKUs exist; empty = no Discord SKU yet)
export const SKU_FOR: Record<string, string> = { echo: "", tip: "" };
const EPHEMERAL = 64;

function hex2bytes(h: string): Uint8Array { const o = new Uint8Array(h.length / 2); for (let i = 0; i < o.length; i++) o[i] = parseInt(h.substr(i * 2, 2), 16); return o; }

export async function verifyDiscord(req: Request, publicKeyHex: string, body: string): Promise<boolean> {
  const sig = req.headers.get("x-signature-ed25519"), ts = req.headers.get("x-signature-timestamp");
  if (!sig || !ts || !publicKeyHex || !/^[0-9a-f]{128}$/i.test(sig)) return false;
  if (Math.abs(Date.now() / 1000 - Number(ts)) > 300) return false;   // replay window 5 min
  try {
    const key = await crypto.subtle.importKey("raw", hex2bytes(publicKeyHex), { name: "Ed25519" }, false, ["verify"]);
    return await crypto.subtle.verify("Ed25519", key, hex2bytes(sig), new TextEncoder().encode(ts + body));
  } catch { return false; }
}

function opt(data: any, name: string): unknown {
  return (data?.options || []).find((o: any) => o.name === name)?.value;
}

export async function handleInteraction(req: Request, env: Env & { DISCORD_PUBLIC_KEY: string }): Promise<Response> {
  const body = await req.text();
  if (!(await verifyDiscord(req, env.DISCORD_PUBLIC_KEY, body))) return new Response("bad signature", { status: 401 });
  const i = JSON.parse(body);
  if (i.type === 1) return json({ type: 1 });                       // PING
  if (i.type !== 2) return json({ type: 4, data: { content: "Unsupported interaction.", flags: EPHEMERAL } });
  const command = String(i.data?.name || "");
  const user_id = String(i.member?.user?.id || i.user?.id || "");
  const guild_id = String(i.guild_id || "0");
  // VCC lock: in VCC only /tip works, and only in #bot-commands.
  if (guild_id === "1369465755208388700") {
    const ch = String(i.channel_id || (i.channel && i.channel.id) || "");
    if (String(i.data?.name || "") !== "tip") return json({ type: 4, data: { content: "That command isn't available here.", flags: EPHEMERAL } });
    if (ch !== "1371207542017101974") return json({ type: 4, data: { content: "Please use /tip in <#1371207542017101974>.", flags: EPHEMERAL } });
  }
  const price = PRICES[command];
  if (!price || !/^\d{5,25}$/.test(user_id)) return json({ type: 4, data: { content: "Unknown command.", flags: EPHEMERAL } });
  const args: Record<string, unknown> = command === "echo" ? { text: String(opt(i.data, "text") ?? "") } : {};

  // Parity gate: a matching Discord entitlement unlocks the command with no x402 payment.
  let skuMap: Record<string, string> = SKU_FOR;
  try { if ((env as any).SKU_MAP) skuMap = { ...SKU_FOR, ...JSON.parse((env as any).SKU_MAP) }; } catch { /* bad SKU_MAP = defaults */ }
  const sku = skuMap[command];
  const ents: any[] = Array.isArray(i.entitlements) ? i.entitlements : [];
  const now = Date.now();
  const entitled = !!sku && ents.some((e) => e.sku_id === sku && !e.deleted && (!e.ends_at || Date.parse(e.ends_at) > now) && (!e.consumed));
  if (entitled) {
    const result = await runHandler(command, args);
    return json({ type: 4, data: { content: result, flags: EPHEMERAL } });
  }

  if (!(await rateOk(env, `u:${guild_id}:${user_id}`, 20, 600000)) || !(await rateOk(env, `g:${guild_id}`, 300, 600000)))
    return json({ type: 4, data: { content: "Too many payment requests. Try again in a few minutes.", flags: EPHEMERAL } });
  // x402 lane: create an intent and show a Pay link. Follow-up goes back through the interaction token (15 min).
  const id = newId();
  const stub = env.INTENTS.get(env.INTENTS.idFromName(id));
  const r = await stub.fetch("https://do/init", { method: "POST", body: JSON.stringify({
    id, user_id, guild_id, command, args: { ...args, _discord: { application_id: String(i.application_id || ""), token: String(i.token || "") } },
    price_usd: price, price_atomic: usdToAtomic(price), network: env.NETWORK, pay_to: env.PAY_TO }) });
  if (!r.ok) return json({ type: 4, data: { content: "Couldn't start the payment. Try again in a minute.", flags: EPHEMERAL } });
  const url = `${env.PUBLIC_BASE}/pay/${await signIntentId(env, id)}`;
  const what = command === "tip" ? `Send a ${price} USDC tip` : `\`/${command}\` costs ${price} USDC`;
  const buttons: any[] = [{ type: 2, style: 5, label: `Pay ${price} with a wallet`, url }];
  if (sku) buttons.push({ type: 2, style: 6, sku_id: sku });      // Discord's own purchase button (Premium Apps)
  return json({ type: 4, data: { flags: EPHEMERAL,
    content: `${what}. Testnet (Base Sepolia), no real money. The link works for 14 minutes and is single-use; you'll get the result here once it settles.`,
    components: [{ type: 1, components: buttons }] } });
}

// Called by the Intent DO after a successful settle + handler run.
export async function discordFollowup(env: Env & { DISCORD_API?: string; FOLLOWUP_MODE?: string }, args: any, content: string): Promise<string> {
  const d = args?._discord;
  if (!d?.application_id || !d?.token) return "no-discord";
  if (env.FOLLOWUP_MODE === "record") return "recorded";            // offline tests: never call Discord
  const base = env.DISCORD_API || "https://discord.com/api/v10";
  const r = await fetch(`${base}/webhooks/${d.application_id}/${d.token}`, { method: "POST",
    headers: { "content-type": "application/json" }, body: JSON.stringify({ content: content.slice(0, 1900), flags: EPHEMERAL }) });
  return r.ok ? "sent" : `failed ${r.status}`;
}
