#!/usr/bin/env bash
# Diff vendored pinned dependencies against the npm pack of the versions in
# v3-periphery v1.0.0 package.json. Expected result: no output and exit 0.
# OpenZeppelin's published build/ artifacts are not source and are not vendored.
set -euo pipefail
cd "$(dirname "$0")/../.."

TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
mkdir -p "$TMP/oz" "$TMP/b64" "$TMP/lib" "$TMP/v2"

npm pack @openzeppelin/contracts@3.4.1-solc-0.7-2 --pack-destination "$TMP" >/dev/null
npm pack base64-sol@1.0.1 --pack-destination "$TMP" >/dev/null
npm pack @uniswap/lib@4.0.1-alpha --pack-destination "$TMP" >/dev/null
npm pack @uniswap/v2-core@1.0.1 --pack-destination "$TMP" >/dev/null

tar -xzf "$TMP"/openzeppelin-contracts-3.4.1-solc-0.7-2.tgz -C "$TMP/oz"
tar -xzf "$TMP"/base64-sol-1.0.1.tgz -C "$TMP/b64"
tar -xzf "$TMP"/uniswap-lib-4.0.1-alpha.tgz -C "$TMP/lib"
tar -xzf "$TMP"/uniswap-v2-core-1.0.1.tgz -C "$TMP/v2"

diff -ru --exclude build "$TMP/oz/package" contracts/v3/dependencies/@openzeppelin/contracts
diff -ru "$TMP/b64/package/base64.sol" contracts/v3/dependencies/base64-sol/base64.sol
diff -ru "$TMP/b64/package/LICENSE" contracts/v3/dependencies/base64-sol/LICENSE
diff -ru "$TMP/b64/package/package.json" contracts/v3/dependencies/base64-sol/package.json
diff -ru "$TMP/b64/package/README.md" contracts/v3/dependencies/base64-sol/README.md
diff -ru "$TMP/lib/package/contracts" contracts/v3/dependencies/@uniswap/lib/contracts
diff -ru "$TMP/lib/package/LICENSE" contracts/v3/dependencies/@uniswap/lib/LICENSE
diff -ru "$TMP/lib/package/package.json" contracts/v3/dependencies/@uniswap/lib/package.json
diff -ru "$TMP/v2/package/contracts" contracts/v3/dependencies/@uniswap/v2-core/contracts
diff -ru "$TMP/v2/package/LICENSE" contracts/v3/dependencies/@uniswap/v2-core/LICENSE
diff -ru "$TMP/v2/package/package.json" contracts/v3/dependencies/@uniswap/v2-core/package.json
echo "no diff against pinned npm packages"
