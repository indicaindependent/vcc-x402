// util.ts - shared helpers for the vcc-x402 worker (Apache-2.0)
export interface Env {
  INTENTS: DurableObjectNamespace;
  DB: D1Database;
  PAY_TO: string;            // seller payTo address (testnet: our own throwaway address)
  NETWORK: string;           // "eip155:84532" in Phase 1
  FACILITATOR_URL: string;   // "https://x402.org/facilitator" for testnet
  BOT_SECRET: string;        // the bot/core caller's bearer secret for /intents and /receipts
  INTENT_HMAC_KEY: string;   // signs intent ids so pay links can't be forged or enumerated
  BEACON_KEY?: string;       // optional ops-alert webhook key
  BEACON_URL?: string;
  PUBLIC_BASE: string;       // https://<your-worker>.<your-subdomain>.workers.dev
  DISCORD_PUBLIC_KEY?: string; // Discord app public key (hex) for interaction signatures
  DISCORD_API?: string;
  FOLLOWUP_MODE?: string;    // "record" in offline tests: never call Discord
}

export const INTENT_TTL_MS = 14 * 60 * 1000;

export function json(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", ...headers } });
}

function b64url(buf: ArrayBuffer): string {
  return btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export async function hmac(key: string, msg: string): Promise<string> {
  const k = await crypto.subtle.importKey("raw", new TextEncoder().encode(key), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return b64url(await crypto.subtle.sign("HMAC", k, new TextEncoder().encode(msg))).slice(0, 22);
}

export function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let m = 0;
  for (let i = 0; i < a.length; i++) m |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return m === 0;
}

export async function signIntentId(env: Env, id: string): Promise<string> {
  return `${id}.${await hmac(env.INTENT_HMAC_KEY, "intent:" + id)}`;
}

export async function openIntentToken(env: Env, token: string): Promise<string | null> {
  const [id, sig] = token.split(".");
  if (!id || !sig || !/^[a-z0-9]{20}$/.test(id)) return null;
  return safeEqual(sig, await hmac(env.INTENT_HMAC_KEY, "intent:" + id)) ? id : null;
}

export function newId(): string {
  const a = new Uint8Array(20);
  crypto.getRandomValues(a);
  return Array.from(a, (x) => "abcdefghijklmnopqrstuvwxyz0123456789"[x % 36]).join("");
}

export async function sha256hex(s: string): Promise<string> {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return Array.from(new Uint8Array(d), (x) => x.toString(16).padStart(2, "0")).join("");
}

export function bearerOk(req: Request, secret: string): boolean {
  const h = req.headers.get("authorization") || "";
  return !!secret && h.startsWith("Bearer ") && safeEqual(h.slice(7), secret);
}

// Optional ops alerts (WARN/ALERT) to a webhook you configure via BEACON_URL + BEACON_KEY.
export async function beacon(env: Env, level: "INFO" | "WARN" | "ALERT", title: string, text: string): Promise<void> {
  if (!env.BEACON_KEY || !env.BEACON_URL) return;
  try {
    await fetch(env.BEACON_URL, {
      method: "POST",
      headers: { "content-type": "application/json", "x-katet-key": env.BEACON_KEY },
      body: JSON.stringify({ from: "X402", level, title: "[x402] " + title, text: text.slice(0, 3000) }),
    });
  } catch { /* events must never break a payment */ }
}

// $ string -> atomic USDC (6 decimals), integers only, no floats.
export function usdToAtomic(usd: string): string | null {
  const m = /^\$?(\d{1,6})(?:\.(\d{1,6}))?$/.exec(usd.trim());
  if (!m) return null;
  return (BigInt(m[1]) * 1000000n + BigInt((m[2] || "").padEnd(6, "0"))).toString();
}

// Durable rate limits (per user 20 / 10 min, per guild 300 / 10 min), shared by the API and the Discord adapter.
export async function rateOk(env: Env, key: string, limit: number, windowMs: number): Promise<boolean> {
  const stub = env.INTENTS.get(env.INTENTS.idFromName("rl:" + key));
  const r = await stub.fetch(`https://do/rl?limit=${limit}&window_ms=${windowMs}`, { method: "POST" });
  return r.status !== 429;
}
