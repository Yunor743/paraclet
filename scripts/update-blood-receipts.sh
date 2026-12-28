#!/usr/bin/env bash
# Regenerates nix/blood-receipts/: the provenance receipts Blood needs in its
# package cache to build offline (`blood build --frozen`).
#
# Blood drops these small files (`.git-*`, `.tag-*`, `.ws-*`) next to the
# packages it downloads. Their names and content come from the official
# repository URL, the commit and the package name, never from a local path.
# The Nix build rebuilds the cache from the Blood sources, then copies these
# receipts into it. Run this again after every `blood pkg add|update`
# (needs network access).
set -euo pipefail

root=$(cd "$(dirname "$0")/.." && pwd)
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT

mkdir -p "$work/project" "$work/home"
cp "$root/package.blood" "$root/package.lock" "$work/project/"
# The cache has to live outside the project.
(
  cd "$work/project"
  HOME="$work/home" BLOOD_PKG_CACHE="$work/cache" blood pkg fetch >/dev/null
)

out="$root/nix/blood-receipts"
rm -rf "$out"
mkdir -p "$out"
find "$work/cache" -maxdepth 1 -type f \( -name '.git-*' -o -name '.tag-*' -o -name '.ws-*' \) -exec cp {} "$out/" \;
# Files starting with a dot are sometimes ignored, so rename them.
for f in "$out"/.*; do
  [[ -f "$f" ]] || continue
  mv "$f" "$out/receipt${f##*/}"
done
ls "$out"
