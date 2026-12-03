# Contributing to SoneVibe

Thanks for helping. Bug reports, UI improvements, docs and tests are all welcome.

## Before you start

- For anything larger than a small fix, open an issue first so we can agree on the approach.
- Security issues: do **not** open a public issue. Follow [SECURITY.md](SECURITY.md).

## Development

See [AGENTS.md](AGENTS.md) for the layout, local commands, test checklist and safety rules. In short:

```bash
cd docs && python3 -m http.server 8765
```

## Pull requests

- Branch from `main` and keep each PR focused on one topic.
- UI changes: test at 1440x900 and 375x812 with zero console errors and no horizontal overflow, and add screenshots.
- Code that builds transactions must keep exact approvals, slippage minimums, the 20-minute deadline and the chainId 56 check.
- Do not change contract addresses, and do not add trackers, analytics or new CDNs.
- UI text is in English. The brand is "SoneVibe V3".

## Code of conduct

Be respectful and constructive. Harassment and scams are not tolerated.
