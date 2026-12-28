#!/usr/bin/env bash
# Régénère nix/blood-receipts/ : les reçus de provenance que Blood exige dans
# son cache de paquets pour construire hors ligne (`blood build --frozen`).
#
# Blood dépose ces petits fichiers (`.git-*`, `.tag-*`, `.ws-*`) à côté des
# paquets téléchargés ; leur nom et leur contenu dérivent de l'URL du dépôt
# officiel, du commit et du nom du paquet, jamais d'un chemin local. Le build
# Nix reconstruit le cache à partir des sources de Blood puis y copie ces
# reçus. À relancer après chaque `blood pkg add|update` (réseau requis).
set -euo pipefail

root=$(cd "$(dirname "$0")/.." && pwd)
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT

mkdir -p "$work/project" "$work/home"
cp "$root/package.blood" "$root/package.lock" "$work/project/"
# Le cache doit être hors du projet.
(
  cd "$work/project"
  HOME="$work/home" BLOOD_PKG_CACHE="$work/cache" blood pkg fetch >/dev/null
)

out="$root/nix/blood-receipts"
rm -rf "$out"
mkdir -p "$out"
find "$work/cache" -maxdepth 1 -type f \( -name '.git-*' -o -name '.tag-*' -o -name '.ws-*' \) -exec cp {} "$out/" \;
# Les fichiers commençant par un point sont parfois ignorés : on les renomme.
for f in "$out"/.*; do
  [[ -f "$f" ]] || continue
  mv "$f" "$out/receipt${f##*/}"
done
ls "$out"
