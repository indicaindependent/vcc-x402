<picture>
  <source media="(prefers-color-scheme: light)" srcset="docs/assets/banner-light.svg">
  <img src="docs/assets/banner-dark.svg" alt="x402: pay-per-command micropayments for Discord. VCC-001, VCC on discord, open source, Apache-2.0, testnet: no real money." width="100%">
</picture>

<p align="center">
  <b>Open-source x402 micropayment middleware for Discord, built for VCC.</b><br>
  Type <code>/tip</code>, sign once, done. USDC goes straight from your wallet to the recipient.
</p>

<p align="center">
  <code>v0.1.0</code> &nbsp;.&nbsp; testnet: Base Sepolia, test USDC, no real money &nbsp;.&nbsp; Cloudflare Workers &nbsp;.&nbsp; Apache-2.0 &nbsp;.&nbsp; a VCC release
</p>

<table>
  <tr>
    <td width="33%"><img src="docs/screens/pay-page-pending.png" alt="Pay page before paying: tip, $0.01 USDC on Base Sepolia (test), link expires in 14 minutes, Connect wallet and pay button"></td>
    <td width="33%"><img src="docs/screens/pay-page-paid.png" alt="Pay page after paying: status fulfilled, Already paid, Paid. Thank you for the tip, View transaction link"></td>
    <td width="33%"><img src="docs/screens/pay-page-expired.png" alt="Pay page after the link ran out: status expired, This link expired. You were not charged."></td>
  </tr>
  <tr>
    <td><sub>Open the link and pay with your own wallet.</sub></td>
    <td><sub>The page flips to Already paid by itself.</sub></td>
    <td><sub>Links expire after 14 minutes. No charge.</sub></td>
  </tr>
</table>

<sub>The real pay page from <code>src/page.ts</code>, rendered with made-up demo data (<code>tools/render_pay_page.mjs</code>).</sub>

## What it does

x402 lets a Discord server take tiny payments behind slash commands, without ever touching anyone's money.

- **One signature.** Your wallet signs one USDC authorization (EIP-3009). No gas for the payer, no Send screen.
- **Wallet to wallet.** The payment goes straight from you to the payout address. The worker holds no keys and
  no funds.
- **No account.** Nothing to sign up for. You need a browser wallet such as Coinbase Wallet or MetaMask.
- **Safe when things break.** Each link settles at most once, expires on a timer, and is rate limited. 21
  recorded checks, below.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: light)" srcset="docs/assets/discord-reply-light.svg">
    <img src="docs/assets/discord-reply-dark.svg" alt="Illustration of the private reply in Discord: Send a $0.01 tip. Testnet (Base Sepolia), no real money. The link works for 14 minutes and is single-use. Button: Pay $0.01 with a wallet." width="62%">
  </picture>
</p>

## How a tip works

<picture>
  <source media="(prefers-color-scheme: light)" srcset="docs/assets/how-a-tip-works-light.svg">
  <img src="docs/assets/how-a-tip-works-dark.svg" alt="Five steps: type /tip, get a private single-use link, sign once, it settles on-chain through an x402 facilitator, done in Discord" width="100%">
</picture>

1. `/tip` reaches the worker (`src/discord.ts`). It checks Discord's Ed25519 signature, creates a payment intent
   and replies privately with a pay link.
2. The pay page (`src/page.ts`, `src/payclient.ts`) connects your wallet, switches to Base Sepolia and asks for one
   signature. It tells you to sign, not send.
3. The worker settles through an x402 facilitator (`src/index.ts`, `@x402/hono`), runs the paid action
   (`src/handlers.ts`) and posts the result back in Discord.
4. The page polls its own status and flips to **Already paid** (with the transaction link) or **Expired**.

## Two ways to pay

<picture>
  <source media="(prefers-color-scheme: light)" srcset="docs/assets/two-ways-to-pay-light.svg">
  <img src="docs/assets/two-ways-to-pay-dark.svg" alt="People pay in Discord through a slash command and the pay page; agents and scripts pay over HTTP 402 at POST /x/command" width="100%">
</picture>

The same worker also speaks plain x402 at `POST /x/<command>`: an unpaid request gets `402 Payment Required`, an
x402 client pays inside the request, and the result comes back in the response. No Discord, no pay page. That
makes every paid command usable by AI agents and scripts too.

## Safe under failure

<picture>
  <source media="(prefers-color-scheme: light)" srcset="docs/assets/safety-checks-light.svg">
  <img src="docs/assets/safety-checks-dark.svg" alt="21 recorded checks from test/results: double pay, replayed signatures, underpayment, forged links, facilitator outage, handler failure, spam limits, 50-payment load test and on-chain balance checks, all passing" width="100%">
</picture>

Every check is recorded in [`test/results/`](test/results) with the raw responses. The settlement transactions in
those files are real Base Sepolia transactions with status success, sent to the network's test USDC contract.
For example, the happy-path payment:
[`0x845074c4...b064f1`](https://sepolia.basescan.org/tx/0x845074c4bc2e9e2eda08e41642bdd1cbcc11eb4eaf41e5925daa0547c9b064f1).

## Where it stands

<picture>
  <source media="(prefers-color-scheme: light)" srcset="docs/assets/status-light.svg">
  <img src="docs/assets/status-dark.svg" alt="v0.1.0 status: open source, VCC branding, testnet micropayments, non-custodial, 21 failure checks and a byte-identical deployed build are shipped; a plug-in API for other bots is partial; paid roles are roadmap for v0.2; mainnet comes after a review" width="100%">
</picture>

Exactly what is shipped and what is not, with evidence: [CLAIMS.md](CLAIMS.md). History: [CHANGELOG.md](CHANGELOG.md).

**Plays by Discord's rules.** The adapter is built for Discord's Premium Apps model: if a command is also sold as a
Discord SKU, a matching entitlement unlocks it with no x402 payment. No Discord SKUs are set up yet. `/tip` is a
tip, not a paid feature, so it has none.

## Run it yourself

```bash
npm install
npm run build            # dist/worker.js
# deploy dist/worker.js as a Cloudflare Worker with these secrets/vars:
#   PAY_TO, NETWORK, FACILITATOR_URL, BOT_SECRET, INTENT_HMAC_KEY, PUBLIC_BASE, DISCORD_PUBLIC_KEY
#   bindings: INTENTS (Durable Object), DB (D1). Optional: BEACON_URL + BEACON_KEY for ops alerts
X402_BASE=https://<your-worker>.workers.dev npm run test:stress
```

Register your slash commands against your own Discord application and point its Interactions Endpoint URL at
the worker. The optional presence service in `presence/` keeps the bot shown online; it connects with gateway
intents 0, so it reads no messages and no member lists.

## In this repository

| Path | What it is |
|---|---|
| [`src/`](src) | The Cloudflare Worker (Hono): `discord.ts` interactions and server lock, `intent.ts` one Durable Object per payment, `handlers.ts` paid actions, `page.ts` and `payclient.ts` the pay page |
| [`presence/`](presence) | Tiny Node service that keeps the bot shown online |
| [`test/`](test) | Discord simulator and stress suites; [`test/results/`](test/results) holds the recorded runs |
| [`brand/`](brand) | Avatar and banner |
| [`tools/`](tools) | Rebuilds this page's artwork from the brand colours and the recorded results, and renders the pay page with demo data |
| [`CLAIMS.md`](CLAIMS.md) | What is shipped and what is not, with evidence |

## Security

No secrets live in this repo, and the worker holds no wallet keys by design. To report a vulnerability, open this
repository's Security tab and choose "Report a vulnerability". Details: [SECURITY.md](SECURITY.md).

## A VCC release

x402 is **VCC-001**, the first release from **VCC on discord**. Vibe coding is the new release scene, and VCC
ships in it: real source, real licences and claims you can test. VCC-002 is
[Lanewire](https://github.com/indicaindependent/vcc-lanewire). Want to release your own tools under your own
brand? Start with **[the VCC hub](https://github.com/indicaindependent/vcc)**.

```
VCC // ship it again.
```

---

<sub>Built on the open <a href="https://x402.org">x402</a> payment protocol and its <code>@x402</code> libraries.
Not made by, endorsed by or affiliated with Discord, Coinbase, Circle or Cloudflare; their names are used only to
say what this works with. Testnet only: no real money moves until a mainnet review is done. Licence:
<a href="LICENSE">Apache-2.0</a>. Built by <a href="https://github.com/indicaindependent">Indica Independent Media</a>.</sub>
