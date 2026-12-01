#!/usr/bin/env bash
# Diff contracts/v3/core/contracts against Uniswap v3-core tag v1.0.0 and
# contracts/v3/periphery/contracts against Uniswap v3-periphery tag v1.3.0.
# Expected result: no output and exit 0.
set -euo pipefail
cd "$(dirname "$0")/../.."

CORE_COMMIT="e3589b192d0be27e100cd0daaf6c97204fdb1899"
PERIPHERY_COMMIT="80f26c86c57b8a5e4b913f42844d4c8bd274d058"

TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

git clone --depth 1 --branch v1.0.0 https://github.com/Uniswap/v3-core.git "$TMP/v3-core"
git clone --depth 1 --branch v1.3.0 https://github.com/Uniswap/v3-periphery.git "$TMP/v3-periphery"

got_core="$(git -C "$TMP/v3-core" rev-parse HEAD)"
got_periphery="$(git -C "$TMP/v3-periphery" rev-parse HEAD)"
if [[ "$got_core" != "$CORE_COMMIT" ]]; then
  echo "v3-core v1.0.0 peeled to $got_core, expected $CORE_COMMIT" >&2
  exit 1
fi
if [[ "$got_periphery" != "$PERIPHERY_COMMIT" ]]; then
  echo "v3-periphery v1.0.0 peeled to $got_periphery, expected $PERIPHERY_COMMIT" >&2
  exit 1
fi

diff -ru "$TMP/v3-core/contracts" contracts/v3/core/contracts
diff -ru "$TMP/v3-periphery/contracts" contracts/v3/periphery/contracts
echo "no diff against Uniswap v3-core v1.0.0 and v3-periphery v1.3.0"
