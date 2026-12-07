# Claims and evidence

On 2026-12-05 the VCC announcement said VCC would be the first server with its own
custom-branded, open-source x402 middleware for Discord, for anyone looking to monetize code, automate
micropayments, or gate exclusive access inside Discord. This file maps each part of that to what is
in this repo today. "Shipped" means running in VCC now. "Roadmap" means not built yet.

| Claim | Status | Evidence |
|---|---|---|
| Open source | Shipped | This repo, Apache-2.0 licensed (matches the x402 project) |
| Custom-branded for VCC | Shipped | `brand/` (own avatar and banner), bot named x402, VCC server lock in `src/discord.ts` |
| x402 middleware for Discord | Shipped | `src/` (Cloudflare Worker + Hono, `@x402/*` libraries), Discord interactions in `src/discord.ts` |
| Automate micropayments | Shipped (testnet) | `/tip` and `/echo`: pay link, one wallet signature, settles USDC on Base Sepolia; on-chain tx hashes in `test/results/` |
| Non-custodial | Shipped | Worker holds no wallet keys; payments go payer to payout address directly |
| Safe under failure | Shipped | 21 stress cases in `test/results/` (double pay, expiry, facilitator outage, retries, load). One case failed on 2026-12-05 and passes on re-run 2026-12-07 (`t6_rerun_20261207.txt`) |
| Exclusively for VCC | Shipped | In VCC only `/tip` is registered and it only answers in #bot-commands |
| Monetize code (paid commands for any bot) | Partial | `/echo` is the reference paid command; a documented plug-in API for other bots is roadmap |
| Gate exclusive access (paid roles) | Roadmap (v0.2) | Not built yet |
| Real money (Base mainnet) | Roadmap | Testnet only until a mainnet review is done |

The deployed worker is built from exactly this source: building `src/` with the command in
`package.json` produced a bundle byte-identical to the deployed build (sha256 prefix 99cacb7892292bbd)
on 2026-12-07.
