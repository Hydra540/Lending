#!/usr/bin/env bash
# Regenerate contracts/v3/flattened/*.sol from the unmodified v1.0.0 sources.
# Requires Foundry. Uses the v3 profile (solc 0.7.6 and the Uniswap remappings).
set -euo pipefail
cd "$(dirname "$0")/../.."

export FOUNDRY_PROFILE=v3
forge build --profile v3 >/dev/null

OUT=contracts/v3/flattened
mkdir -p "$OUT"

flatten() {
  local src="$1"
  local dest="$2"
  forge flatten "$src" -o "$OUT/$dest"
  echo "wrote $OUT/$dest"
}

flatten contracts/v3/core/contracts/UniswapV3Factory.sol UniswapV3Factory.sol
flatten contracts/v3/periphery/contracts/SwapRouter.sol SwapRouter.sol
flatten contracts/v3/periphery/contracts/NonfungiblePositionManager.sol NonfungiblePositionManager.sol
flatten contracts/v3/periphery/contracts/lens/QuoterV2.sol QuoterV2.sol

# solc 0.7.6 cannot compile a single-file concatenation of NFTDescriptor
# ("Stack too deep" compiler error). Emit a relative-import bundle instead.
python3 scripts/v3/flatten_descriptor.py
rm -f "$OUT/NFTDescriptor.sol" "$OUT/NonfungibleTokenPositionDescriptor.sol"

echo "Flattened files are generated. They are not upstream sources."
echo "Descriptor bundle: $OUT/descriptor/ (import paths rewritten for Remix only)."
