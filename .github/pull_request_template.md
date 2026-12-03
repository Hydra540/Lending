## Summary
<!-- What changes and why -->

## Testing
- [ ] Tested at 1440x900 and 375x812
- [ ] Zero console errors, no horizontal overflow
- [ ] Live quote checked against pool 0x4d6d27e419181d384bb56d884e917eda1e5acd6e (V3 changes)
- [ ] Other pages smoke-tested (if shared files changed)

## Safety (code that moves funds)
- [ ] Exact-amount approvals only
- [ ] Slippage minimums and 20-minute deadline enforced
- [ ] chainId 56 checked before every transaction
- [ ] No new CDNs, trackers or invented data; SRI kept

## Screenshots
