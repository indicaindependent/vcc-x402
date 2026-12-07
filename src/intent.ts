// intent.ts - one Durable Object per payment intent: price lock, single-settle lock, receipt. (Apache-2.0)
import { x402ResourceServer } from "@x402/core/server";
import { HTTPFacilitatorClient } from "@x402/core/server";
import { encodePaymentRequiredHeader, decodePaymentSignatureHeader, encodePaymentResponseHeader } from "@x402/core/http";
import { ExactEvmScheme } from "@x402/evm/exact/server";
import { Env, json, INTENT_TTL_MS, beacon } from "./util";
import { runHandler } from "./handlers";
import { discordFollowup } from "./discord";

export type IntentStatus = "pending" | "verifying" | "paid" | "fulfilled" | "expired" | "settle_unknown";
export interface IntentState {
  id: string; user_id: string; guild_id: string; command: string; args: Record<string, unknown>;
  price_usd: string; price_atomic: string; network: string; pay_to: string;
  created_at: number; expires_at: number; status: IntentStatus;
  tx?: string; payer?: string; result?: string; settle_attempts?: number; last_error?: string; followup?: string;
  sig_header?: string; handler_attempts?: number; refund_needed?: boolean;
}

let SERVER: x402ResourceServer | null = null;
let SERVER_INIT: Promise<void> | null = null;
async function server(env: Env): Promise<x402ResourceServer> {
  if (!SERVER) {
    SERVER = new x402ResourceServer(new HTTPFacilitatorClient({ url: env.FACILITATOR_URL }))
      .register(env.NETWORK as `${string}:${string}`, new ExactEvmScheme());
    SERVER_INIT = SERVER.initialize();
  }
  await SERVER_INIT;
  return SERVER;
}

export class Intent {
  state: DurableObjectState; env: Env;
  constructor(state: DurableObjectState, env: Env) { this.state = state; this.env = env; }

  async load(): Promise<IntentState | undefined> { return this.state.storage.get<IntentState>("s"); }
  async save(s: IntentState) { await this.state.storage.put("s", s); }

  async fetch(req: Request): Promise<Response> {
    const url = new URL(req.url);
    if (url.pathname === "/init") return this.init(await req.json());
    if (url.pathname === "/state") {
      const s = await this.load();
      return s ? json(publicView(s)) : json({ error: "not found" }, 404);
    }
    if (url.pathname === "/settle") return this.settle(req);
    if (url.pathname === "/rl") {   // this DO instance doubles as a durable per-user/per-guild rate limiter
      const lim = Number(url.searchParams.get("limit") || "20"), win = Number(url.searchParams.get("window_ms") || "600000");
      const now = Date.now(); let hits = ((await this.state.storage.get<number[]>("rl")) || []).filter((t) => now - t < win);
      if (hits.length >= lim) return json({ ok: false, retry_after_ms: win - (now - hits[0]) }, 429);
      hits.push(now); await this.state.storage.put("rl", hits); return json({ ok: true, used: hits.length });
    }
    return json({ error: "bad route" }, 404);
  }

  async init(b: Omit<IntentState, "status" | "created_at" | "expires_at">): Promise<Response> {
    if (await this.load()) return json({ error: "exists" }, 409);
    const now = Date.now();
    const s: IntentState = { ...b, status: "pending", created_at: now, expires_at: now + INTENT_TTL_MS };
    await this.save(s);
    await this.state.storage.setAlarm(s.expires_at + 1000);
    return json(publicView(s));
  }

  async alarm() {
    await this.state.blockConcurrencyWhile(async () => {
      const s = await this.load();
      if (!s) return;
      if (s.status === "pending" && Date.now() >= s.expires_at) { s.status = "expired"; await this.save(s); return; }
      if (s.status === "settle_unknown") return this.reconcile(s);
      if (s.status === "paid" && !s.refund_needed) return this.fulfil(s);   // handler retry
    });
  }

  // Run the paid command. On failure: retry up to 3 times (30 s apart), then flag refund + ops ALERT.
  async fulfil(s: IntentState) {
    try {
      s.result = await runHandler(s.command, s.args); s.status = "fulfilled"; await this.save(s);
      await this.env.DB.prepare("UPDATE receipts SET fulfilled=1 WHERE intent_id=?").bind(s.id).run();
      try {
        const link = s.tx && s.tx.startsWith("0x") ? ` Receipt: https://sepolia.basescan.org/tx/${s.tx}` : "";
        s.followup = await discordFollowup(this.env as any, s.args, `${s.result}${link}`);
      } catch (e) { s.followup = "error " + String((e as Error)?.message || e).slice(0, 80); }
      if (s.followup.startsWith("failed") || s.followup.startsWith("error"))
        await beacon(this.env, "WARN", "paid, Discord reply failed", `intent ${s.id} ${s.command}: ${s.followup}`);
      await this.save(s);
    } catch (e) {
      s.handler_attempts = (s.handler_attempts || 0) + 1;
      s.last_error = "handler failed: " + String((e as Error)?.message || e).slice(0, 200);
      if (s.handler_attempts >= 4) {
        s.refund_needed = true; await this.save(s);
        await beacon(this.env, "ALERT", "paid but not fulfilled: refund needed", `intent ${s.id} ${s.command} ${s.price_usd} tx ${s.tx} payer ${s.payer}: ${s.last_error} (1 try + 3 retries)`);
      } else {
        await this.save(s); await this.state.storage.setAlarm(Date.now() + 30000);
      }
    }
  }

  // Facilitator died mid-settle. Ask the chain (not the facilitator) whether the authorization nonce was used.
  async reconcile(s: IntentState) {
    let payload: any;
    try { payload = decodePaymentSignatureHeader(s.sig_header || ""); } catch { return; }
    const auth = payload?.payload?.authorization || {};
    const used = await nonceUsed(this.env, String(auth.from || ""), String(auth.nonce || ""));
    if (used === null) { await this.state.storage.setAlarm(Date.now() + 60000); return; }   // RPC unsure: look again later
    if (used) {
      s.status = "paid"; s.payer = auth.from; s.tx = s.tx || ("nonce:" + auth.nonce); s.last_error = "reconciled: nonce used on-chain"; await this.save(s);
      await this.env.DB.prepare("INSERT OR IGNORE INTO receipts(intent_id,user_id,guild_id,command,price_atomic,network,pay_to,payer,tx,paid_at) VALUES(?,?,?,?,?,?,?,?,?,?)")
        .bind(s.id, s.user_id, s.guild_id, s.command, s.price_atomic, s.network, s.pay_to, s.payer || "", s.tx, Date.now()).run();
      return this.fulfil(s);
    }
    if (Number(auth.validBefore || 0) * 1000 < Date.now() + 15000) {   // signature about to lapse unused: nothing moved, release
      s.status = "pending"; s.last_error = "reconciled: nothing settled, authorization lapsed"; await this.save(s); return;
    }
    const srv = await server(this.env);
    const reqs = await srv.buildPaymentRequirements({ scheme: "exact", payTo: s.pay_to, price: s.price_usd, network: s.network as `${string}:${string}`, maxTimeoutSeconds: 300 });
    s.settle_attempts = (s.settle_attempts || 0) + 1; await this.save(s);
    try {
      const st: any = await srv.settlePayment(payload, reqs[0]);
      const sr = st?.settleResponse ?? st;
      if (sr?.success) {
        s.status = "paid"; s.tx = sr.transaction; s.payer = sr.payer; s.last_error = "reconciled: settled on retry"; await this.save(s);
        await this.env.DB.prepare("INSERT OR IGNORE INTO receipts(intent_id,user_id,guild_id,command,price_atomic,network,pay_to,payer,tx,paid_at) VALUES(?,?,?,?,?,?,?,?,?,?)")
          .bind(s.id, s.user_id, s.guild_id, s.command, s.price_atomic, s.network, s.pay_to, s.payer || "", s.tx || "", Date.now()).run();
        return this.fulfil(s);
      }
      s.last_error = "retry settle failed: " + String(sr?.errorReason || "unknown"); await this.save(s);
    } catch (e) { s.last_error = "retry settle threw: " + String((e as Error)?.message || e).slice(0, 150); await this.save(s); }
    await this.state.storage.setAlarm(Date.now() + 60000);
  }

  async settle(req: Request): Promise<Response> {
    // The whole body runs inside blockConcurrencyWhile, so two tabs/double-clicks are strictly serialized:
    // the second caller only ever sees the first caller's final state ("already paid").
    let out: Response = json({ error: "unreachable" }, 500);
    await this.state.blockConcurrencyWhile(async () => { out = await this.settleLocked(req); });
    return out;
  }

  async settleLocked(req: Request): Promise<Response> {
    const s = await this.load();
    if (!s) return json({ error: "not found" }, 404);
    if (s.status === "paid" || s.status === "fulfilled") return json({ already_paid: true, ...publicView(s) });
    if (s.status === "expired" || (s.status === "pending" && Date.now() > s.expires_at)) {
      if (s.status !== "expired") { s.status = "expired"; await this.save(s); }
      return json({ error: "intent expired", ...publicView(s) }, 410);
    }
    const srv = await server(this.env);
    const resource = { url: `${this.env.PUBLIC_BASE}/pay/${s.id}`, description: `${s.command} for ${s.price_usd} USDC`, mimeType: "application/json" };
    // Price is LOCKED at intent creation: requirements are rebuilt only from the stored price and payTo.
    const reqs = await srv.buildPaymentRequirements({ scheme: "exact", payTo: s.pay_to, price: s.price_usd, network: s.network as `${string}:${string}`, maxTimeoutSeconds: 300 });
    const sigHeader = req.headers.get("payment-signature") || req.headers.get("x-payment");
    if (!sigHeader) {
      const pr = await srv.createPaymentRequiredResponse(reqs, resource);
      return json(pr, 402, { "PAYMENT-REQUIRED": encodePaymentRequiredHeader(pr) });
    }
    let payload;
    try { payload = decodePaymentSignatureHeader(sigHeader); } catch { return json({ error: "malformed payment signature" }, 400); }
    const match = reqs[0];
    s.status = "verifying"; s.sig_header = sigHeader; await this.save(s);
    try {
      const v: any = await srv.verifyPayment(payload, match);
      const ok = v?.isValid ?? v?.verifyResponse?.isValid;
      if (!ok) {
        s.status = "pending"; s.last_error = String(v?.invalidReason ?? v?.verifyResponse?.invalidReason ?? "invalid"); await this.save(s);
        const pr = await srv.createPaymentRequiredResponse(reqs, resource, s.last_error);
        return json({ ...pr, error: s.last_error }, 402, { "PAYMENT-REQUIRED": encodePaymentRequiredHeader(pr) });
      }
    } catch (e) {
      s.status = "pending"; s.last_error = "verify failed: " + String((e as Error)?.message || e).slice(0, 200); await this.save(s);
      return json({ error: s.last_error }, 502);
    }
    let st: any;
    try {
      if ((this.env as any).TEST_SETTLE_FAIL === "1" && (s.args as any)?.text === "__settle_down__" && !s.settle_attempts) throw new Error("TEST: facilitator unreachable");
      st = await srv.settlePayment(payload, match);
      // Busy facilitator (concurrent txs from its own wallet): retry up to 3 times with jittered backoff.
      // Each retry first asks the CHAIN whether this authorization already went through, so it can never charge twice.
      for (let k = 1; k <= 3; k++) {
        const ok0 = st?.success ?? st?.settleResponse?.success;
        const why = String(st?.errorReason ?? st?.settleResponse?.errorReason ?? "");
        if (ok0 || !/transaction_failed|nonce too low|replacement|timeout|rate/i.test(why)) break;
        await new Promise((r) => setTimeout(r, 1200 * k + Math.floor(Math.random() * 1500)));
        const auth = (payload as any)?.payload?.authorization || {};
        const used = await nonceUsed(this.env, String(auth.from || ""), String(auth.nonce || ""));
        if (used === true) { st = { success: true, transaction: "nonce:" + auth.nonce, payer: auth.from, network: s.network }; break; }
        s.settle_attempts = (s.settle_attempts || 0) + 1; await this.save(s);
        st = await srv.settlePayment(payload, match);
      }
    } catch (e) {
      // We cannot know whether the chain saw it. Keep the intent locked (no second payment can be taken),
      // alert, and let an operator/alarm reconcile. Never mark it pending again: that could double-charge.
      s.status = "settle_unknown"; s.settle_attempts = (s.settle_attempts || 0) + 1;
      s.last_error = "settle threw: " + String((e as Error)?.message || e).slice(0, 200); await this.save(s);
      await beacon(this.env, "ALERT", "settle outcome unknown", `intent ${s.id} ${s.command} ${s.price_usd} - ${s.last_error}. Auto-reconcile runs in 20 s.`);
      await this.state.storage.setAlarm(Date.now() + 20000);
      return json({ error: "settlement outcome unknown; you will not be charged twice", ...publicView(s) }, 502);
    }
    const success = st?.success ?? st?.settleResponse?.success;
    if (!success) {
      s.status = "pending"; s.last_error = String(st?.errorReason ?? st?.settleResponse?.errorReason ?? "settle failed"); await this.save(s);
      await beacon(this.env, "WARN", "settle failed", `intent ${s.id}: ${s.last_error}`);
      return json({ error: s.last_error, ...publicView(s) }, 402);
    }
    const sr = st?.settleResponse ?? st;
    s.status = "paid"; s.tx = sr.transaction; s.payer = sr.payer; await this.save(s);
    await this.env.DB.prepare("INSERT OR IGNORE INTO receipts(intent_id,user_id,guild_id,command,price_atomic,network,pay_to,payer,tx,paid_at) VALUES(?,?,?,?,?,?,?,?,?,?)")
      .bind(s.id, s.user_id, s.guild_id, s.command, s.price_atomic, s.network, s.pay_to, s.payer || "", s.tx || "", Date.now()).run();
    await this.fulfil(s);
    return json(publicView(s), 200, { "PAYMENT-RESPONSE": encodePaymentResponseHeader(sr) });
  }
}

// USDC (EIP-3009) authorizationState(authorizer, nonce) -> true/false, or null if the RPC can't answer.
async function nonceUsed(env: Env, from: string, nonce: string): Promise<boolean | null> {
  if (!/^0x[0-9a-fA-F]{40}$/.test(from) || !/^0x[0-9a-fA-F]{64}$/.test(nonce)) return null;
  const USDC = env.NETWORK === "eip155:8453" ? "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913" : "0x036CbD53842c5426634e7929541eC2318f3dCF7e";
  const rpc = env.NETWORK === "eip155:8453" ? "https://mainnet.base.org" : "https://sepolia.base.org";
  const data = "0xe94a0102" + from.slice(2).toLowerCase().padStart(64, "0") + nonce.slice(2).toLowerCase();
  try {
    const r = await fetch(rpc, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "eth_call", params: [{ to: USDC, data }, "latest"] }) });
    const j: any = await r.json();
    if (typeof j?.result !== "string" || j.result.length < 66) return null;
    return BigInt(j.result) !== 0n;
  } catch { return null; }
}

export function publicView(s: IntentState) {
  return { intent_id: s.id, command: s.command, price_usd: s.price_usd, network: s.network, pay_to: s.pay_to,
    status: s.status, expires_at: s.expires_at, tx: s.tx, payer: s.payer, result: s.result, followup: s.followup,
    handler_attempts: s.handler_attempts, refund_needed: s.refund_needed, note: s.last_error };
}
