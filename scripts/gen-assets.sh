#!/usr/bin/env bash
# Embarque l'interface web (web/) dans le binaire : génère src/web/assets.blood.
#
# Blood n'a pas d'équivalent à include_bytes : chaque fichier devient une
# constante base64, décodée à la demande par le serveur. Relancer ce script
# après toute modification de web/ ; `scripts/gen-assets.sh --check` échoue si
# le fichier généré n'est pas à jour (utilisé par la CI).
set -euo pipefail

root=$(cd "$(dirname "$0")/.." && pwd)
out="$root/src/web/assets.blood"

# chemin publié | fichier source | type MIME | immuable (cache long)
assets=(
  "/|index.html|text/html; charset=utf-8|false"
  "/assets/app.css|app.css|text/css; charset=utf-8|false"
  "/assets/app.js|app.js|text/javascript; charset=utf-8|false"
  "/favicon.svg|favicon.svg|image/svg+xml|true"
  "/assets/paraclet.webp|paraclet.webp|image/webp|true"
  "/assets/fonts/jacquard-24.woff2|fonts/jacquard-24.woff2|font/woff2|true"
  "/assets/fonts/ibm-plex-mono-400.woff2|fonts/ibm-plex-mono-400.woff2|font/woff2|true"
  "/assets/fonts/ibm-plex-mono-600.woff2|fonts/ibm-plex-mono-600.woff2|font/woff2|true"
)

generate() {
  echo "/// Fichier généré par scripts/gen-assets.sh depuis web/ : ne pas modifier à la main."
  echo "namespace paraclet.web"
  echo
  echo "/// Contenu embarqué : (chemin, type MIME, immuable, base64)."
  echo "pub fn embedded() -> Vec<(str, str, bool, str)> {"
  echo "    ["
  for entry in "${assets[@]}"; do
    IFS='|' read -r path file mime immutable <<<"$entry"
    data=$(base64 -w0 "$root/web/$file")
    printf '        ("%s", "%s", %s, "%s"),\n' "$path" "$mime" "$immutable" "$data"
  done
  echo "    ]"
  echo "}"
}

if [[ "${1:-}" == "--check" ]]; then
  if ! diff -q <(generate) "$out" >/dev/null; then
    echo "src/web/assets.blood n'est pas à jour : lancez scripts/gen-assets.sh" >&2
    exit 1
  fi
  exit 0
fi

generate >"$out"
echo "généré : ${out#"$root"/}"
