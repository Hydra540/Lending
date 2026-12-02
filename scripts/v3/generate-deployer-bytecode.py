#!/usr/bin/env python3
"""Write tools/v3-deployer/bytecode.json from the profile v3 build.

Creation bytecode is copied from out/v3 (forge build --profile v3).
solc 0.7.6, evmVersion istanbul, metadata.bytecodeHash none.
Optimizer runs: factory 800, SwapRouter and QuoterV2 1_000_000,
NonfungiblePositionManager 2_000, NFTDescriptor and the descriptor 1_000.

The descriptor keeps its NFTDescriptor link placeholder. The page replaces
that placeholder with the deployed library address.

--check rebuilds the file in memory and exits 1 when the committed file differs.
It also checks the vendored ethers hash against the README and the page SRI.
"""
from __future__ import annotations

import argparse
import base64
import hashlib
import json
import os
import re
import shutil
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "out" / "v3"
PAGE = ROOT / "tools" / "v3-deployer"
DEST = PAGE / "bytecode.json"
ETHERS = PAGE / "ethers-6.17.0.umd.min.js"
SOLC = "0.7.6+commit.7338295f"
PLACEHOLDER = re.compile(r"__\$[0-9a-fA-F]{34}\$__")

# Sizes are the creation and runtime bytecode of this exact build.
# Runtime sizes are the ones published in contracts/v3/DEPLOY_REMIX.md.
CONTRACTS = [
    {
        "id": "factory",
        "name": "UniswapV3Factory",
        "file": "UniswapV3Factory.sol",
        "runs": 800,
        "types": [],
        "creation": 24939,
        "runtime": 24535,
        "link": False,
    },
    {
        "id": "swapRouter",
        "name": "SwapRouter",
        "file": "SwapRouter.sol",
        "runs": 1_000_000,
        "types": ["address", "address"],
        "creation": 12335,
        "runtime": 12070,
        "link": False,
    },
    {
        "id": "nftDescriptor",
        "name": "NFTDescriptor",
        "file": "NFTDescriptor.sol",
        "runs": 1_000,
        "types": [],
        "creation": 24579,
        "runtime": 24541,
        "link": False,
    },
    {
        "id": "tokenDescriptor",
        "name": "NonfungibleTokenPositionDescriptor",
        "file": "NonfungibleTokenPositionDescriptor.sol",
        "runs": 1_000,
        "types": ["address", "bytes32"],
        "creation": 5504,
        "runtime": 5311,
        "link": True,
    },
    {
        "id": "positionManager",
        "name": "NonfungiblePositionManager",
        "file": "NonfungiblePositionManager.sol",
        "runs": 2_000,
        "types": ["address", "address", "address"],
        "creation": 25321,
        "runtime": 24384,
        "link": False,
    },
    {
        "id": "quoterV2",
        "name": "QuoterV2",
        "file": "QuoterV2.sol",
        "runs": 1_000_000,
        "types": ["address", "address"],
        "creation": 8492,
        "runtime": 8273,
        "link": False,
    },
]


def fail(message: str) -> None:
    raise SystemExit(message)


def load_artifact(spec: dict) -> dict:
    path = OUT / spec["file"] / f"{spec['name']}.json"
    if not path.is_file():
        fail(f"missing {path}. Run forge build --profile v3 first.")
    return json.loads(path.read_text())


def metadata_of(art: dict) -> dict:
    meta = art["metadata"]
    if isinstance(meta, str):
        meta = json.loads(meta)
    return meta


def bytecode_object(section: dict, label: str) -> str:
    if not isinstance(section, dict) or not isinstance(section.get("object"), str):
        fail(f"{label} bytecode.object is missing")
    return section["object"]


def byte_len(bytecode: str) -> int:
    if not bytecode.startswith("0x"):
        fail("creation bytecode is missing the 0x prefix")
    body = bytecode[2:]
    if len(body) % 2 != 0:
        fail("creation bytecode has an odd length")
    return len(body) // 2


def constructor_types(art: dict) -> list[str]:
    ctors = [item for item in art["abi"] if item.get("type") == "constructor"]
    if len(ctors) > 1:
        fail("more than one constructor in the artifact")
    if not ctors:
        return []
    return [inp["type"] for inp in ctors[0].get("inputs", [])]


def link_sites(link_references: dict) -> list[dict]:
    sites = []
    for source, libs in link_references.items():
        if not isinstance(libs, dict):
            fail("linkReferences has an unexpected shape")
        for library, refs in libs.items():
            for ref in refs:
                sites.append(
                    {
                        "source": source,
                        "library": library,
                        "start": ref["start"],
                        "length": ref["length"],
                    }
                )
    return sites


def assert_hex_after_placeholder(body: str, placeholder: str | None) -> None:
    stripped = body.replace(placeholder, "") if placeholder else body
    if not re.fullmatch(r"[0-9a-fA-F]+", stripped):
        fail("creation bytecode is not hex")


def assert_placeholder_replaces(body: str, placeholder: str, sites: list[dict]) -> None:
    sample = "11" * 20
    linked = body.replace(placeholder, sample)
    if placeholder in linked or "__$" in linked:
        fail("NFTDescriptor placeholder was not fully replaced in the self-check")
    if not re.fullmatch(r"[0-9a-fA-F]+", linked):
        fail("linked descriptor bytecode is not hex")
    if len(linked) != len(body):
        fail("linking changed the descriptor bytecode length")
    for site in sites:
        start = site["start"] * 2
        width = site["length"] * 2
        if linked[start : start + width].lower() != sample:
            fail("NFTDescriptor placeholder offset was not replaced")


def contract_record(spec: dict) -> dict:
    art = load_artifact(spec)
    meta = metadata_of(art)
    compiler = meta.get("compiler", {}).get("version")
    settings = meta.get("settings", {})
    optimizer = settings.get("optimizer", {})
    if compiler != SOLC:
        fail(f"{spec['name']} compiler is {compiler}, expected {SOLC}")
    if settings.get("evmVersion") != "istanbul":
        fail(f"{spec['name']} evmVersion is not istanbul")
    if settings.get("metadata", {}).get("bytecodeHash") != "none":
        fail(f"{spec['name']} bytecodeHash is not none")
    if optimizer.get("enabled") is not True or optimizer.get("runs") != spec["runs"]:
        fail(f"{spec['name']} optimizer runs are {optimizer.get('runs')}, expected {spec['runs']}")
    types = constructor_types(art)
    if types != spec["types"]:
        fail(f"{spec['name']} constructor types are {types}, expected {spec['types']}")

    creation = bytecode_object(art["bytecode"], spec["name"])
    runtime = bytecode_object(art["deployedBytecode"], spec["name"] + " runtime")
    if byte_len(creation) != spec["creation"]:
        fail(f"{spec['name']} creation size is {byte_len(creation)}, expected {spec['creation']}")
    if byte_len(runtime) != spec["runtime"]:
        fail(f"{spec['name']} runtime size is {byte_len(runtime)}, expected {spec['runtime']}")

    body = creation[2:]
    found = PLACEHOLDER.findall(body)
    unique = sorted(set(found))
    sites = link_sites(art["bytecode"].get("linkReferences") or {})
    runtime_found = PLACEHOLDER.findall(runtime[2:])
    if spec["link"]:
        if len(unique) != 1:
            fail(f"{spec['name']} should have one NFTDescriptor placeholder, found {unique}")
        placeholder = unique[0]
        if len(found) != len(sites) or len(found) < 1:
            fail(f"{spec['name']} placeholder count does not match linkReferences")
        if runtime_found != found and set(runtime_found) != {placeholder}:
            fail(f"{spec['name']} runtime placeholder does not match the creation bytecode")
        for site in sites:
            if site["library"] != "NFTDescriptor" or not site["source"].endswith("NFTDescriptor.sol"):
                fail(f"{spec['name']} links something other than NFTDescriptor")
            if site["length"] != 20:
                fail("link placeholder is not 20 bytes")
            start = site["start"] * 2
            if body[start : start + 40] != placeholder:
                fail("linkReferences offset does not point at the placeholder")
        assert_hex_after_placeholder(body, placeholder)
        assert_placeholder_replaces(body, placeholder, sites)
        offsets = [site["start"] for site in sites]
        count = len(found)
    else:
        if found or sites or runtime_found:
            fail(f"{spec['name']} has an unexpected library link")
        placeholder = None
        offsets = []
        count = 0
        assert_hex_after_placeholder(body, None)

    return {
        "id": spec["id"],
        "name": spec["name"],
        "optimizerRuns": spec["runs"],
        "runtimeBytes": spec["runtime"],
        "constructorTypes": spec["types"],
        "linkPlaceholder": placeholder,
        "linkPlaceholderCount": count,
        "linkPlaceholderOffsets": offsets,
        "bytecode": creation,
    }


def build_payload() -> dict:
    return {
        "solc": SOLC,
        "evmVersion": "istanbul",
        "bytecodeHash": "none",
        "contracts": [contract_record(spec) for spec in CONTRACTS],
    }


def render(payload: dict) -> str:
    return json.dumps(payload, indent=2) + "\n"


PIN_IDS = ["factory", "swapRouter", "nftDescriptor", "tokenDescriptor", "positionManager", "quoterV2"]


def cast_bin() -> str:
    found = shutil.which("cast")
    if found:
        return found
    home = Path.home() / ".foundry" / "bin" / "cast"
    if home.is_file():
        return str(home)
    override = os.environ.get("CAST")
    if override and Path(override).is_file():
        return override
    fail("cast is required to hash creation bytecode")


def cast_keccak(data_hex: str) -> str:
    proc = subprocess.run([cast_bin(), "keccak", data_hex], text=True, capture_output=True)
    if proc.returncode != 0:
        fail(proc.stderr.strip() or "cast keccak failed")
    digest = proc.stdout.strip().lower()
    if not re.fullmatch(r"0x[0-9a-f]{64}", digest):
        fail(f"cast keccak returned {digest!r}")
    return digest


def creation_hash(bytecode: str) -> str:
    """Match deploy.js: hash hex bytecode as bytes, and unlinked text as UTF-8."""
    body = bytecode[2:] if bytecode.startswith("0x") else bytecode
    if re.fullmatch(r"[0-9a-fA-F]+", body or ""):
        encoded = bytecode if bytecode.startswith("0x") else "0x" + body
    else:
        encoded = "0x" + bytecode.encode("utf-8").hex()
    return cast_keccak(encoded)


def pinned_hashes(js: str) -> dict[str, str]:
    block = re.search(r"const PINNED_CREATION_HASH = \{([^}]+)\}", js)
    if not block:
        fail("deploy.js is missing PINNED_CREATION_HASH")
    ids = re.findall(
        r"(factory|swapRouter|nftDescriptor|tokenDescriptor|positionManager|quoterV2)\s*:\s*\"(0x[0-9a-fA-F]{64})\"",
        block.group(1),
    )
    if [item[0] for item in ids] != PIN_IDS:
        fail("PINNED_CREATION_HASH must list the six contracts in deploy order")
    return {name: value.lower() for name, value in ids}


def verify_pinned_hashes(payload: dict, js: str) -> None:
    pins = pinned_hashes(js)
    for item in payload["contracts"]:
        actual = creation_hash(item["bytecode"])
        expected = pins.get(item["id"])
        if actual != expected:
            fail(f"{item['name']} creation hash {actual} does not match pinned hash {expected}")


def sha256_file(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def verify_ethers() -> str:
    if not ETHERS.is_file():
        fail(f"missing vendored ethers file: {ETHERS}")
    digest = sha256_file(ETHERS)
    sri = base64.b64encode(bytes.fromhex(digest)).decode()
    readme = (PAGE / "README.md").read_text()
    recorded = re.findall(r"^sha256:\s*([0-9a-f]{64})\s*$", readme, re.MULTILINE)
    if recorded != [digest]:
        fail(f"README sha256 does not match {ETHERS.name}: {digest}")
    if "ethers-6.17.0.umd.min.js" not in readme or "6.17.0" not in readme:
        fail("README must name ethers 6.17.0 and ethers-6.17.0.umd.min.js")
    html = (PAGE / "index.html").read_text()
    js = (PAGE / "deploy.js").read_text()
    if 'src="./ethers-6.17.0.umd.min.js"' not in html:
        fail("index.html does not load the vendored ethers file")
    if 'crossorigin="anonymous"' not in html:
        fail("ethers script is missing crossorigin")
    integrity = re.findall(r'integrity="sha256-([A-Za-z0-9+/=]+)"', html)
    if integrity != [sri]:
        fail("index.html SRI does not match the vendored ethers file")
    for path, text in ((PAGE / "index.html", html), (PAGE / "deploy.js", js)):
        if re.search(r"https?:|wss?:|ipfs:", text, re.I):
            fail(f"{path.name} contains a remote URL")
    if js.count("fetch(") != 1 or 'fetch("./bytecode.json"' not in js:
        fail("deploy.js must fetch only ./bytecode.json")
    for banned in (
        "enableFeeAmount",
        "setFeeProtocol",
        "setOwner",
        "collectProtocol",
        "JsonRpcProvider",
        "getDefaultProvider",
        "FetchRequest",
        "new ethers.Wallet",
        "privateKey",
        "PRIVATE_KEY",
        "mnemonic",
        "XMLHttpRequest",
        "WebSocket",
    ):
        if banned in js:
            fail(f"deploy.js contains {banned}")
    return digest


def explain_mismatch(current: str, expected: str) -> None:
    print("bytecode.json does not match the profile v3 creation bytecode.", file=sys.stderr)
    print("Regenerate it with: python3 scripts/v3/generate-deployer-bytecode.py", file=sys.stderr)
    try:
        got = json.loads(current) if current else {}
        exp = json.loads(expected)
    except json.JSONDecodeError:
        print("bytecode.json is not the generated JSON file.", file=sys.stderr)
        return
    got_contracts = {item.get("id"): item for item in got.get("contracts", [])}
    for item in exp["contracts"]:
        other = got_contracts.get(item["id"])
        if other is None:
            print(f"  missing {item['id']}", file=sys.stderr)
            continue
        if other.get("bytecode") != item["bytecode"]:
            print(f"  {item['name']} creation bytecode differs", file=sys.stderr)
        for key, value in item.items():
            if key != "bytecode" and other.get(key) != value:
                print(f"  {item['name']} field {key} differs", file=sys.stderr)


def main() -> None:
    parser = argparse.ArgumentParser(description="Generate tools/v3-deployer/bytecode.json from out/v3")
    parser.add_argument("--check", action="store_true", help="fail if the committed bytecode file differs")
    args = parser.parse_args()
    payload = build_payload()
    text = render(payload)
    digest = verify_ethers()
    verify_pinned_hashes(payload, (PAGE / "deploy.js").read_text())
    if args.check:
        current = DEST.read_text() if DEST.is_file() else ""
        if current != text:
            explain_mismatch(current, text)
            raise SystemExit(1)
        print("bytecode.json matches the profile v3 creation bytecode")
        print("pinned creation hashes match deploy.js")
        print("ethers sha256", digest)
        return
    DEST.parent.mkdir(parents=True, exist_ok=True)
    DEST.write_text(text)
    print(f"wrote {DEST}")
    for spec in CONTRACTS:
        print(f"{spec['name']:42} runs={spec['runs']:<8} creation={spec['creation']:6} runtime={spec['runtime']:6}")


if __name__ == "__main__":
    main()
