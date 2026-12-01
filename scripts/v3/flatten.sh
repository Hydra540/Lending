#!/usr/bin/env bash
# Regenerate Remix inputs under contracts/v3/flattened/.
# UniswapV3Factory is one file: that concatenation matches the multi-file bytecode.
# The other contracts are relative-import bundles (npm imports rewritten only).
set -euo pipefail
cd "$(dirname "$0")/../.."

export FOUNDRY_PROFILE=v3
forge build --profile v3 >/dev/null

OUT=contracts/v3/flattened
mkdir -p "$OUT"

forge flatten contracts/v3/core/contracts/UniswapV3Factory.sol -o "$OUT/UniswapV3Factory.sol"
echo "wrote $OUT/UniswapV3Factory.sol"

python3 scripts/v3/flatten_descriptor.py

# Single-file concatenations of these contracts do not match the multi-file bytecode.
rm -f "$OUT/SwapRouter.sol" "$OUT/NonfungiblePositionManager.sol" "$OUT/QuoterV2.sol" \
  "$OUT/NFTDescriptor.sol" "$OUT/NonfungibleTokenPositionDescriptor.sol"

echo "Remix inputs are generated. They are not the upstream trees."
echo "Check bytecode with: python3 scripts/v3/check-remix-bytecode.py"
