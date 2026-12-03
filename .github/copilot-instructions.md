# Copilot instructions

Read [AGENTS.md](../AGENTS.md) before making changes. It covers the repo layout, local testing, contract addresses and the safety rules for code that moves funds.

The most important rules:
- Approve exact amounts only.
- Always enforce slippage minimums and a 20-minute deadline.
- Check chainId 56 before every transaction.
- Show no invented data.
- Add no new CDNs or trackers.
- Keep the SRI attributes.
