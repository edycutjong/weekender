# Contributing to Weekend Desk

Thanks for looking. Issues and pull requests are welcome.

## Setup

```bash
pnpm install        # Node 22+, pnpm 10
pnpm lint           # eslint
npx tsc --noEmit    # typecheck
pnpm test           # unit tests (vitest)
pnpm build          # production build
pnpm dev            # http://localhost:3104
```

All four checks run in CI on every pull request, together with CodeQL, gitleaks and `pnpm audit`.

## Ground rules

- Do not edit anything under `data/` or `docs/receipts/`: sealed calls, backtest records and fixtures are evidence, regenerated only by the scripts that produced them.
- The frozen rule (`RULE.md`, `desk.json`) is hashed; changing it means a new rule version, not an edit.
- Never commit secrets. Use `.env` locally (git-ignored); `.env.example` lists the names.

## Versioning

Releases are automatic and follow [Semantic Versioning](https://semver.org). Write commit messages (and PR titles, since we squash-merge) as [Conventional Commits](https://www.conventionalcommits.org):

| Prefix | Effect |
|---|---|
| `fix:` | patch release |
| `feat:` | minor release |
| `feat!:` or a `BREAKING CHANGE:` footer | major release |
| `docs:`, `chore:`, `ci:`, `test:`, `refactor:` | no release on their own |

[release-please](https://github.com/googleapis/release-please) keeps a release pull request open on `main` with the next version and `CHANGELOG.md`. Merging it tags `vX.Y.Z`, publishes the GitHub Release and deploys to production.
