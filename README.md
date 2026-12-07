# vcc-x402

**Open-source x402 micropayment middleware for Discord, built for VCC.**
Version 0.1.0 · testnet (Base Sepolia, test USDC, no real money) · Apache-2.0

Type `/tip` in Discord, open the pay link, connect a wallet and **sign** once. USDC moves straight from your
wallet to the recipient. No gas for the payer, no account, and the bot never holds your funds or keys.

## How it works
1. A slash command hits the worker (`src/discord.ts`), which creates a payment intent and replies privately with a pay link.
2. The pay page (`src/page.ts`, `src/payclient.ts`) connects your wallet, switches to Base Sepolia and asks for one EIP-3009 signature. It tells you to sign, not send.
3. The worker settles through an x402 facilitator (`src/index.ts`, `@x402/hono`), then runs the paid action (`src/handlers.ts`) and posts the result back to Discord.
4. The page polls its own status and flips to **Already paid** (with the tx link) or **Expired**, no refresh needed.

Each link settles at most once, expires on a timer, and is rate limited per user and per server.

## Layout
- `src/`: the Cloudflare Worker (Hono). `discord.ts` interactions and server lock, `intent.ts` payment intents, `handlers.ts` paid actions, `page.ts`/`payclient.ts` pay page.
- `presence/`: tiny Node service that keeps the bot shown online (gateway intents 0, reads no messages).
- `test/`: Discord simulator and stress suites; `test/results/` holds the recorded runs with on-chain tx hashes.
- `brand/`: avatar and banner.

## Run it yourself
```bash
npm install
npm run build            # dist/worker.js
# deploy dist/worker.js as a Cloudflare Worker with these secrets/vars:
#   PAY_TO, NETWORK, FACILITATOR_URL, BOT_SECRET, INTENT_HMAC_KEY, PUBLIC_BASE, DISCORD_PUBLIC_KEY
#   bindings: INTENTS (Durable Object), DB (D1). Optional: BEACON_URL + BEACON_KEY for ops alerts
X402_BASE=https://<your-worker>.workers.dev npm run test:stress
```
Register your slash commands against your own Discord application, and point its Interactions Endpoint URL at the worker.

## Status
See [CLAIMS.md](CLAIMS.md) for exactly what is shipped versus roadmap, and [CHANGELOG.md](CHANGELOG.md).
Roadmap: paid role gating (v0.2), a plug-in API so any bot can add paid commands, mainnet after review.

## Security
[SECURITY.md](SECURITY.md). No secrets in this repo; the worker is non-custodial by design.
