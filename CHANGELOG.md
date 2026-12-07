# Changelog

## v0.1.0 (testnet) - 2026-12-07
First public release. Running live in VCC on Base Sepolia (test USDC, no real money).
- `/tip` slash command: pay link, wallet signs one USDC authorization (EIP-3009), no gas for the payer.
- `/echo` paid test command (test server only), including a deliberate failure case for stress tests.
- Non-custodial: funds go straight from the payer's wallet to the payout address. The worker never holds keys or funds.
- Pay page: "sign, don't send" guidance, live status polling that flips to "Already paid" (with tx link) or "Expired" without a refresh.
- Replay and double-pay protection: each pay link settles at most once; expired links lock.
- Rate limits per user and per server.
- Server lock: in VCC only `/tip` is available, and only in #bot-commands (`src/discord.ts`).
- Presence service (`presence/`): keeps the bot shown online, gateway intents 0 (reads no messages).
