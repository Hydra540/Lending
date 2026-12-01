#!/usr/bin/env python3
"""Compile each Remix input with its Uniswap settings and compare bytecode.

solc 0.7.6, evmVersion istanbul, metadata.bytecodeHash none, optimizer on.
Runs: factory and pool 800, SwapRouter and QuoterV2 1_000_000,
NonfungiblePositionManager 2_000, NFTDescriptor and the descriptor 1_000.

Creation and runtime bytecode must equal out/v3 (the multi-file profile v3 build).
The descriptor links NFTDescriptor; both sides are compared after the same
placeholder address is written in, which is the bytecode Remix deploys.
UniswapV3Pool is taken from the flattened factory compile. Its creation
bytecode must also hash to PoolAddress.POOL_INIT_CODE_HASH.
"""
from __future__ import annotations

import json
import os
import re
import stat
import subprocess
import sys
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
FLAT = ROOT / "contracts" / "v3" / "flattened"
OUT = ROOT / "out" / "v3"
POOL_INIT_CODE_HASH = "0xe34f199b19b2b4f47f68442619d555527d244f78a3297ea89325f843f87b8b54"
PLACEHOLDER = re.compile(r"__\$[0-9a-fA-F]{34}\$__")
LINK_ADDR = "11" * 20


SOLC_URL = "https://binaries.soliditylang.org/linux-amd64/solc-linux-amd64-v0.7.6+commit.7338295f"


def solc_candidates() -> list[Path]:
    home = Path.home()
    xdg = Path(os.environ.get("XDG_DATA_HOME", home / ".local" / "share"))
    roots = [
        Path(os.environ["SOLC"]) if os.environ.get("SOLC") else None,
        home / ".solc" / "solc-0.7.6",
        home / ".svm" / "0.7.6" / "solc-0.7.6",
        home / ".local" / "share" / "svm" / "0.7.6" / "solc-0.7.6",
        xdg / "svm" / "0.7.6" / "solc-0.7.6",
        home / ".foundry" / "svm" / "0.7.6" / "solc-0.7.6",
        home / ".foundry" / "cache" / "solc-0.7.6",
    ]
    svm_home = os.environ.get("SVM_HOME")
    if svm_home:
        roots.append(Path(svm_home) / "0.7.6" / "solc-0.7.6")
    return [path for path in roots if path is not None]


def find_solc() -> str:
    for path in solc_candidates():
        if path.is_file() and os.access(path, os.X_OK):
            return str(path)
    # Foundry's svm directory name differs by version. Search the usual roots only.
    home = Path.home()
    xdg = Path(os.environ.get("XDG_DATA_HOME", home / ".local" / "share"))
    for root in (home / ".svm", home / ".local" / "share" / "svm", xdg / "svm", home / ".foundry"):
        if not root.is_dir():
            continue
        for path in root.rglob("solc-0.7.6"):
            if path.is_file() and os.access(path, os.X_OK):
                return str(path)
    dest = home / ".solc" / "solc-0.7.6"
    dest.parent.mkdir(parents=True, exist_ok=True)
    print(f"downloading solc 0.7.6 to {dest}", file=sys.stderr)
    urllib.request.urlretrieve(SOLC_URL, dest)
    dest.chmod(dest.stat().st_mode | stat.S_IXUSR | stat.S_IXGRP | stat.S_IXOTH)
    return str(dest)


def solc_version(solc: str) -> str:
    out = subprocess.check_output([solc, "--version"], text=True)
    for line in out.splitlines():
        if "Version:" in line:
            return line.split("Version:", 1)[1].strip()
    return out.strip()


def compile_sources(solc: str, base: Path, entry: Path, runs: int) -> dict:
    cmd = [
        solc,
        "--optimize",
        "--optimize-runs",
        str(runs),
        "--evm-version",
        "istanbul",
        "--metadata-hash",
        "none",
        "--combined-json",
        "bin,bin-runtime",
    ]
    cmd.extend(["--base-path", str(base), "--allow-paths", str(base), str(entry.relative_to(base))])
    cwd = base
    proc = subprocess.run(cmd, cwd=cwd, text=True, capture_output=True)
    if proc.returncode != 0:
        sys.stderr.write(proc.stderr)
        raise SystemExit(f"solc failed for {entry}")
    return json.loads(proc.stdout)["contracts"]


def pick(contracts: dict, name: str) -> dict:
    hits = [v for k, v in contracts.items() if k.endswith(":" + name)]
    if len(hits) != 1:
        raise SystemExit(f"expected one {name}, found {len(hits)}")
    return hits[0]


def hex_code(value: str) -> str:
    if value.startswith("0x"):
        value = value[2:]
    return value.lower()


def linked(value: str) -> str:
    return PLACEHOLDER.sub(LINK_ADDR, hex_code(value))


def artifact(file_name: str, contract: str) -> dict:
    path = OUT / file_name / f"{contract}.json"
    if not path.is_file():
        raise SystemExit(f"missing {path}. Run forge build --profile v3 first.")
    return json.loads(path.read_text())


def compare(label: str, compiled: dict, art: dict) -> tuple[bool, int, int]:
    creation = linked(compiled["bin"])
    runtime = linked(compiled["bin-runtime"])
    art_creation = linked(art["bytecode"]["object"])
    art_runtime = linked(art["deployedBytecode"]["object"])
    ok = creation == art_creation and runtime == art_runtime
    created = len(creation) // 2
    deployed = len(runtime) // 2
    status = "match" if ok else "MISMATCH"
    print(f"{label:42} {status:8} creation={created:6} runtime={deployed:6}")
    if not ok:
        print(f"  creation equal={creation == art_creation} runtime equal={runtime == art_runtime}")
        print(f"  artifact creation={len(art_creation) // 2} runtime={len(art_runtime) // 2}")
    return ok, created, deployed


def main() -> None:
    solc = find_solc()
    version = solc_version(solc)
    if "0.7.6" not in version:
        raise SystemExit(f"need solc 0.7.6, got {version}")
    print("solc", version)

    checks = []

    factory_src = compile_sources(solc, FLAT, FLAT / "UniswapV3Factory.sol", 800)
    checks.append(compare("UniswapV3Factory", pick(factory_src, "UniswapV3Factory"), artifact("UniswapV3Factory.sol", "UniswapV3Factory")))
    pool = pick(factory_src, "UniswapV3Pool")
    checks.append(compare("UniswapV3Pool", pool, artifact("UniswapV3Pool.sol", "UniswapV3Pool")))
    digest = subprocess.check_output(["cast", "keccak", "0x" + hex_code(pool["bin"])], text=True).strip()
    hash_ok = digest.lower() == POOL_INIT_CODE_HASH.lower()
    print(f"{'UniswapV3Pool init code hash':42} {'match' if hash_ok else 'MISMATCH':8} {digest}")
    if not hash_ok:
        print(f"  expected {POOL_INIT_CODE_HASH}")

    bundles = [
        ("SwapRouter", "SwapRouter", FLAT / "SwapRouter", FLAT / "SwapRouter" / "periphery" / "SwapRouter.sol", 1_000_000, "SwapRouter.sol"),
        ("NonfungiblePositionManager", "NonfungiblePositionManager", FLAT / "NonfungiblePositionManager", FLAT / "NonfungiblePositionManager" / "periphery" / "NonfungiblePositionManager.sol", 2_000, "NonfungiblePositionManager.sol"),
        ("QuoterV2", "QuoterV2", FLAT / "QuoterV2", FLAT / "QuoterV2" / "periphery" / "lens" / "QuoterV2.sol", 1_000_000, "QuoterV2.sol"),
        ("NFTDescriptor", "NFTDescriptor", FLAT / "descriptor", FLAT / "descriptor" / "periphery" / "libraries" / "NFTDescriptor.sol", 1_000, "NFTDescriptor.sol"),
        ("NonfungibleTokenPositionDescriptor", "NonfungibleTokenPositionDescriptor", FLAT / "descriptor", FLAT / "descriptor" / "periphery" / "NonfungibleTokenPositionDescriptor.sol", 1_000, "NonfungibleTokenPositionDescriptor.sol"),
    ]
    for label, name, base, entry, runs, art_file in bundles:
        compiled = compile_sources(solc, base, entry, runs)
        checks.append(compare(label, pick(compiled, name), artifact(art_file, name)))

    if not hash_ok or not all(ok for ok, _, _ in checks):
        raise SystemExit(1)
    print("all 7 contracts match the multi-file build; pool init code hash matches")


if __name__ == "__main__":
    main()
