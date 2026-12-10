# Security

- No private keys or secrets live in this repo, and the worker holds no wallet keys by design (non-custodial).
- Secrets the deployment needs (Discord public key, bot token for presence, signing secret for pay links) are set as environment secrets, never committed.
- Report a vulnerability privately: open this repository's Security tab and choose "Report a vulnerability". Only the maintainer sees it. Please don't open a public issue for it.
