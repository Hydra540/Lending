#!/usr/bin/env python3
"""Build a Remix bundle for the position descriptor.

solc 0.7.6 aborts with "Stack too deep" when NFTDescriptor and
NonfungibleTokenPositionDescriptor are concatenated into one file. This
script copies the unmodified sources and rewrites only npm-style imports to
relative paths, preserving each package's layout. Bytecode matches the
multi-file build (metadata.bytecodeHash = none).
"""
from __future__ import annotations

import os
import re
import shutil
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "contracts" / "v3" / "flattened" / "descriptor"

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

ROOTS = (
    "contracts/v3/periphery/contracts/NonfungibleTokenPositionDescriptor.sol",
    "contracts/v3/periphery/contracts/libraries/NFTDescriptor.sol",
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


def rewrite(text: str, current_out: Path, mapping: dict[Path, Path]) -> str:
    source = out_to_src[current_out]

    def repl(match: re.Match[str]) -> str:
        target = resolve_import(source, match.group("path"))
        dest = OUT / mapping[target]
        return f"{match.group('prefix')}{match.group('q')}{rel_import(current_out, dest)}{match.group('q')}"

    return IMPORT_RE.sub(repl, text)


def main() -> None:
    if OUT.exists():
        shutil.rmtree(OUT)
    mapping: dict[Path, Path] = {}
    for rel in ROOTS:
        mapping.update(collect((ROOT / rel).resolve()))

    global out_to_src
    out_to_src = {}
    for src, rel in mapping.items():
        dest = OUT / rel
        dest.parent.mkdir(parents=True, exist_ok=True)
        out_to_src[dest] = src
        dest.write_text(rewrite(src.read_text(), dest, mapping))
        print(f"wrote {dest.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
