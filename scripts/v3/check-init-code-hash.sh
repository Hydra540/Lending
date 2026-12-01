#!/usr/bin/env bash
# Print keccak256 of UniswapV3Pool creation bytecode from the v3 profile artifacts
# and the constant in PoolAddress.sol. They must be equal.
set -euo pipefail
cd "$(dirname "$0")/../.."

if [[ ! -f out/v3/UniswapV3Pool.sol/UniswapV3Pool.json ]]; then
  forge build --profile v3 >/dev/null
fi

python3 - << 'PY'
import json, subprocess
from pathlib import Path

art = json.loads(Path("out/v3/UniswapV3Pool.sol/UniswapV3Pool.json").read_text())
obj = art["bytecode"]["object"]
meta = art["metadata"]
if isinstance(meta, str):
    meta = json.loads(meta)
settings = meta["settings"]
print("solc", meta["compiler"]["version"])
print("optimizer", json.dumps(settings["optimizer"]))
print("evmVersion", settings.get("evmVersion"))
print("metadata", json.dumps(settings.get("metadata")))
digest = subprocess.check_output(["cast", "keccak", obj], text=True).strip()
constant = None
for line in Path("contracts/v3/periphery/contracts/libraries/PoolAddress.sol").read_text().splitlines():
    if "POOL_INIT_CODE_HASH" in line and "0x" in line:
        constant = line.split("0x", 1)[1].split(";")[0].strip()
        constant = "0x" + constant
        break
print("keccak256(UniswapV3Pool creation bytecode) =", digest)
print("PoolAddress.POOL_INIT_CODE_HASH            =", constant)
if digest.lower() != constant.lower():
    raise SystemExit("MISMATCH")
print("match")
PY
