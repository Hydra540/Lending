# Uniswap V3 source verification

The Solidity under `contracts/v3/core/contracts` and `contracts/v3/periphery/contracts` is an unmodified copy of the upstream tags. License headers are the upstream headers. Nothing in those trees was edited.

## Commits

Checked against the GitHub tag objects (annotated tags peeled to the commit):

| Repo | Tag | Annotated tag object | Commit |
| --- | --- | --- | --- |
| [Uniswap/v3-core](https://github.com/Uniswap/v3-core) | `v1.0.0` | `ef64f51d0f0dca5346c903484f3e6a771dd69d59` | `e3589b192d0be27e100cd0daaf6c97204fdb1899` |
| [Uniswap/v3-periphery](https://github.com/Uniswap/v3-periphery) | `v1.3.0` | `6cd299b1882eae1d557c55793934ff68ac5d0a1f` | `80f26c86c57b8a5e4b913f42844d4c8bd274d058` |

`v3-periphery` `v1.0.0` is `464a8a49611272f7349c970e0fadb7ec1d3c1086`. That tag has `Quoter`, not `QuoterV2`, and `NonfungibleTokenPositionDescriptor` takes only `address _WETH9`. `QuoterV2` is in the tree from tag `v1.1.1`. The `bytes32 nativeCurrencyLabelBytes` constructor is in tag `v1.3.0`. This tree uses core `v1.0.0` and periphery `v1.3.0` so both the pool init code and those contracts are the upstream ones. `v3-periphery` `v1.3.0` still depends on `@uniswap/v3-core` `1.0.0`.

`PoolAddress.POOL_INIT_CODE_HASH` is the upstream constant and was not edited:

`0xe34f199b19b2b4f47f68442619d555527d244f78a3297ea89325f843f87b8b54`

`scripts/v3/check-init-code-hash.sh` prints `keccak256` of `UniswapV3Pool` creation bytecode from `out/v3` and compares it to that constant. `test/fork/BnbV3.t.sol` asserts the same equality, and that the constant is still the text in `PoolAddress.sol`.

`scripts/v3/check-remix-bytecode.py` compiles every Remix input with solc 0.7.6, `istanbul`, `bytecodeHash` `none`, and that contract's optimizer runs. It asserts creation and runtime bytecode equal `out/v3` for `UniswapV3Factory`, `SwapRouter`, `NonfungiblePositionManager`, `QuoterV2`, `NFTDescriptor`, `NonfungibleTokenPositionDescriptor`, and `UniswapV3Pool` (taken from the flattened factory). It also asserts `keccak256` of that pool creation bytecode equals `POOL_INIT_CODE_HASH`. The descriptor comparison is after writing the same library address over the link placeholder, which is the bytecode Remix deploys.

Reproduce the bytecode with solc `0.7.6+commit.7338295f`, optimizer enabled, 800 runs, `evmVersion` `istanbul` (the 0.7.6 default; the hardhat configs do not set another one), `metadata.bytecodeHash` `"none"`. No `viaIR`. No optimizer `details` block. A Remix compile that leaves the default `ipfs` metadata hash does not reproduce it. See `contracts/v3/DEPLOY_REMIX.md`.

## Diff against upstream

```bash
scripts/v3/diff-upstream.sh
```

The script clones `v3-core` tag `v1.0.0` and `v3-periphery` tag `v1.3.0`, checks the peeled commits above, and runs `diff -ru` on the two `contracts/` trees. Expected result: no diff, exit 0.

## Compiler settings

Recorded from each repo's `hardhat.config.ts` (also copied next to the sources):

| Scope | solc | evmVersion | bytecodeHash | optimizer runs |
| --- | --- | --- | --- | --- |
| v3-core, every contract | 0.7.6 | istanbul (compiler default) | none | 800 |
| v3-periphery default (`SwapRouter`, `QuoterV2`, and the rest without an override) | 0.7.6 | istanbul | none | 1 000 000 |
| `NonfungiblePositionManager.sol` and `contracts/test/MockTimeNonfungiblePositionManager.sol` | 0.7.6 | istanbul | none | 2 000 |
| `NonfungibleTokenPositionDescriptor.sol`, `libraries/NFTDescriptor.sol`, `contracts/test/NFTDescriptorTest.sol` | 0.7.6 | istanbul | none | 1 000 |

Foundry profile `v3` in `foundry.toml` uses those settings. `contracts/v3/**` is skipped in the default profile, so `forge build` / the existing V2 tests do not compile this tree. `forge build --profile v3` writes artifacts to `out/v3`. The fork test deploys from those artifacts.

Deployed bytecode size with those settings (24 576 byte limit):

| Contract | Runs | Bytes |
| --- | ---: | ---: |
| UniswapV3Factory | 800 | 24 535 |
| UniswapV3Pool | 800 | 22 142 |
| SwapRouter | 1 000 000 | 12 070 |
| QuoterV2 | 1 000 000 | 8 273 |
| NFTDescriptor | 1 000 | 24 541 |
| NonfungibleTokenPositionDescriptor | 1 000 | 5 311 |
| NonfungiblePositionManager | 2 000 | 24 384 |

## Pinned dependencies

From `v3-periphery` `v1.3.0` `package.json` / `yarn.lock`. Vendored under `contracts/v3/dependencies/`. Solidity source only; the published OpenZeppelin `build/` artifacts are not source and are not included.

| Package | Version | Resolved tarball |
| --- | --- | --- |
| `@openzeppelin/contracts` | `3.4.1-solc-0.7-2` | `contracts-3.4.1-solc-0.7-2.tgz` |
| `base64-sol` | `1.0.1` | `base64-sol-1.0.1.tgz` |
| `@uniswap/lib` | `4.0.1-alpha` | `lib-4.0.1-alpha.tgz` |
| `@uniswap/v2-core` | `1.0.1` | `v2-core-1.0.1.tgz` |
| `@uniswap/v3-core` | `1.0.0` | the `contracts/v3/core` tree, not a second copy |

```bash
scripts/v3/diff-dependencies.sh
```

Expected result: no diff, exit 0. The OpenZeppelin comparison excludes `build/`.

`@uniswap/v2-core` `UniswapV2Pair.sol` and the other implementations are `pragma solidity =0.5.16`. They are vendored and skipped by the `v3` profile. `V3Migrator` only imports `IUniswapV2Pair.sol`. `base64.sol` has no pragma (upstream); solc warns and still compiles it as part of `NFTDescriptor`. The file was not edited.

## What is not the upstream tree

- `contracts/v3/flattened/` is generated by `scripts/v3/flatten.sh`. `UniswapV3Factory.sol` is one concatenated file; that concatenation matches the multi-file bytecode. `SwapRouter/`, `NonfungiblePositionManager/`, `QuoterV2/`, and `descriptor/` are copies of the sources with only npm import paths rewritten to relative paths. A single-file concatenation of those contracts does not match (and `NFTDescriptor` does not compile). `check-remix-bytecode.py` checks the bundles.
- `contracts/v3/remix/*.json` are compiler configs for Remix. They are not Uniswap files.
- `foundry.toml` profile `v3`, and the V3 build plus the Remix bytecode check in `.github/workflows/forge-test.yml`. `permissions: contents: read` is unchanged. `BSC_RPC_URL` still comes from `secrets.BSC_RPC_URL`, with the public dataseed fallback already in that workflow.
- Upstream `contracts/test/` files are in the tree (the diff covers them) and are skipped at compile time.

Fee tiers in the factory constructor are still 500 / 3000 / 10000. `enableFeeAmount(2500, 50)` is not called and is not added to the source. No PancakeSwap contracts were added.
