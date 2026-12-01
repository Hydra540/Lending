#!/usr/bin/env python3
"""Build Remix bundles whose bytecode matches the multi-file solc 0.7.6 build.

Each bundle is a copy of the contract and its imports. Only npm-style import
paths are rewritten to relative paths. No other source edits.

solc 0.7.6 emits different bytecode for a single concatenated file, and it
aborts with "Stack too deep" on a concatenated NFTDescriptor. These bundles
compile to the same creation and runtime bytecode as `forge build --profile v3`.
"""
from __future__ import annotations

import os
import re
import shutil
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
FLAT = ROOT / "contracts" / "v3" / "flattened"

# Bundle directory -> entry sources. The descriptor bundle holds both contracts
# because the descriptor links NFTDescriptor.
BUNDLES = {
    "SwapRouter": (
        "contracts/v3/periphery/contracts/SwapRouter.sol",
    ),
    "NonfungiblePositionManager": (
        "contracts/v3/periphery/contracts/NonfungiblePositionManager.sol",
    ),
    "QuoterV2": (
        "contracts/v3/periphery/contracts/lens/QuoterV2.sol",
    ),
    "descriptor": (
        "contracts/v3/periphery/contracts/NonfungibleTokenPositionDescriptor.sol",
        "contracts/v3/periphery/contracts/libraries/NFTDescriptor.sol",
    ),
}

REMAPS = (
    ("@uniswap/v3-core/", "contracts/v3/core/"),
    ("@openzeppelin/contracts/", "contracts/v3/dependencies/@openzeppelin/contracts/"),
    ("@uniswap/lib/", "contracts/v3/dependencies/@uniswap/lib/"),
    ("@uniswap/v2-core/", "contracts/v3/dependencies/@uniswap/v2-core/"),
    ("base64-sol/", "contracts/v3/dependencies/base64-sol/"),
)

IMPORT_RE = re.compile(
    r"""(?P<prefix>import\s+(?:[^'"]*?\s+from\s+)?)(?P<q>['"])(?P<path>[^'"]+)(?P=q)"""
)

# Shorter Remix paths. Relative imports inside a package stay valid.
OUT_PREFIXES = (
    ("contracts/v3/periphery/contracts/", "periphery/"),
    ("contracts/v3/core/contracts/", "core/"),
    ("contracts/v3/dependencies/@openzeppelin/contracts/", "openzeppelin/"),
    ("contracts/v3/dependencies/@uniswap/lib/", "uniswap-lib/"),
    ("contracts/v3/dependencies/@uniswap/v2-core/", "v2-core/"),
    ("contracts/v3/dependencies/base64-sol/", "base64-sol/"),
)


def resolve_import(current: Path, spec: str) -> Path:
    if spec.startswith("."):
        return (current.parent / spec).resolve()
    for prefix, dest in REMAPS:
        if spec.startswith(prefix):
            return (ROOT / dest / spec[len(prefix) :]).resolve()
    raise SystemExit(f"unresolved import {spec!r} from {current}")


def repo_rel(path: Path) -> Path:
    return path.resolve().relative_to(ROOT.resolve())


def rel_import(from_file: Path, to_file: Path) -> str:
    rel = os.path.relpath(to_file, from_file.parent)
    rel = rel.replace(os.sep, "/")
    if not rel.startswith("."):
        rel = "./" + rel
    return rel


def bundle_rel(path: Path) -> Path:
    rel = repo_rel(path).as_posix()
    for src, dest in OUT_PREFIXES:
        if rel.startswith(src):
            return Path(dest + rel[len(src) :])
    raise SystemExit(f"no bundle prefix for {rel}")


def collect(start: Path) -> dict[Path, Path]:
    """Map absolute source path -> path relative to the bundle root."""
    seen: dict[Path, Path] = {}
    stack = [start.resolve()]
    while stack:
        path = stack.pop()
        if path in seen:
            continue
        if not path.is_file():
            raise SystemExit(f"missing import target {path}")
        seen[path] = bundle_rel(path)
        text = path.read_text()
        for match in IMPORT_RE.finditer(text):
            stack.append(resolve_import(path, match.group("path")))
    return seen


def rewrite(text: str, source: Path, current_out: Path, bundle: Path, mapping: dict[Path, Path]) -> str:
    def repl(match: re.Match[str]) -> str:
        target = resolve_import(source, match.group("path"))
        dest = bundle / mapping[target]
        return f"{match.group('prefix')}{match.group('q')}{rel_import(current_out, dest)}{match.group('q')}"

    return IMPORT_RE.sub(repl, text)


def build(name: str, roots: tuple[str, ...]) -> None:
    bundle = FLAT / name
    if bundle.exists():
        shutil.rmtree(bundle)
    mapping: dict[Path, Path] = {}
    for rel in roots:
        mapping.update(collect((ROOT / rel).resolve()))
    for src, rel in mapping.items():
        dest = bundle / rel
        dest.parent.mkdir(parents=True, exist_ok=True)
        dest.write_text(rewrite(src.read_text(), src, dest, bundle, mapping))
        print(f"wrote {dest.relative_to(ROOT)}")


def main() -> None:
    for name, roots in BUNDLES.items():
        build(name, roots)


if __name__ == "__main__":
    main()
