# Security Policy

## Supported versions

Only the latest release (and `main`) receives fixes.

## Reporting a vulnerability

Please do not open a public issue. Report privately through GitHub:
[Report a vulnerability](https://github.com/edycutjong/weekender/security/advisories/new).

Include what you found, how to reproduce it, and the affected file or route. Expect an acknowledgement within a few days.

## Scope notes

- Weekend Desk holds no user accounts and no private keys: the web app only reads public Solana data and public CoinGecko-derived records, and the Seal page signs in the visitor's own wallet.
- Sealed calls are Solana Memo transactions and cannot be edited or deleted after landing; that is by design, not a vulnerability.
- Secrets (CoinGecko key, wallet keys) are never committed. The repo is scanned with gitleaks on every push; see `.github/workflows/security.yml`.
