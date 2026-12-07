# Security

- No private keys or secrets live in this repo, and the worker holds no wallet keys by design (non-custodial).
- Secrets the deployment needs (Discord public key, bot token for presence, signing secret for pay links) are set as environment secrets, never committed.
- Report a vulnerability privately via GitHub Security Advisories on this repo. Please don't open a public issue for it.
