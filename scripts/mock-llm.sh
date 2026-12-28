#!/usr/bin/env bash
# Faux serveur compatible OpenAI, pour essayer Paraclet sans modèle réel.
#
#   scripts/mock-llm.sh 18080
#   paraclet -c <(printf '[llm]\nbase_url = "http://127.0.0.1:18080/v1"\n')
#
# Répond à POST /v1/chat/completions par un flux SSE (ou une réponse JSON si
# "stream": false) contenant un conseil et un bloc de constats, et à
# GET /v1/models par une liste d'un modèle. Nécessite socat.
set -euo pipefail

if [[ "${1:-}" != "--respond" ]]; then
  port=${1:-18080}
  self=$(readlink -f "$0")
  echo "faux modèle sur http://127.0.0.1:$port/v1 (Ctrl-C pour arrêter)" >&2
  exec socat "TCP-LISTEN:$port,bind=127.0.0.1,reuseaddr,fork" SYSTEM:"'$self' --respond"
fi

# --- une connexion : lecture de la requête -----------------------------------
read -r method path _ || exit 0
length=0
while IFS= read -r line; do
  line=${line%$'\r'}
  [[ -z "$line" ]] && break
  if [[ "${line,,}" == content-length:* ]]; then
    length=${line#*:}
    length=${length//[!0-9]/}
  fi
done
body=""
if (( length > 0 )); then
  body=$(head -c "$length")
fi

reply() { # statut, type, corps
  printf 'HTTP/1.1 %s\r\nContent-Type: %s\r\nContent-Length: %s\r\nConnection: close\r\n\r\n%s' \
    "$1" "$2" "$(printf '%s' "$3" | wc -c)" "$3"
}

if [[ "$method" == GET && "$path" == */models ]]; then
  reply "200 OK" "application/json" '{"object":"list","data":[{"id":"mock","object":"model"}]}'
  exit 0
fi
if [[ "$method" != POST || "$path" != */chat/completions ]]; then
  reply "404 Not Found" "application/json" '{"error":"inconnu"}'
  exit 0
fi

# Portier : le modèle répond toujours « significatif ».
if [[ "$body" == *'filtres les appels'* ]]; then
  reply "200 OK" "application/json" '{"choices":[{"message":{"role":"assistant","content":"{\"significant\": true, \"reason\": \"essai\"}"}}]}'
  exit 0
fi

# Accents graves littéraux : ce sont les commandes du conseil, pas des substitutions.
# shellcheck disable=SC2016
advice=(
  'CONTEXTE: l'\''humain énumère le service FTP de 10.10.11.42.'
  'HYPOTHÈSE: vsftpd 3.0.3 accepte peut-être la connexion anonyme.'
  'PROCHAINES ÉTAPES:'
  '1. Tester l'\''accès anonyme — `ftp anonymous@10.10.11.42`'
  '2. Lister les partages — `nxc ftp 10.10.11.42 -u anonymous -p '\'''\''`'
  'ATTENTION: 10.10.12.7 n'\''est pas dans le scope.'
  ''
  '```paraclet'
  '{"phase": "énum", "constats": [{"titre": "vsftpd 3.0.3 exposé", "gravite": "moyenne", "cible": "10.10.11.42:21", "preuve": "21/tcp open ftp vsftpd 3.0.3", "action": "tester l'\''accès anonyme"}]}'
  '```'
)

json_escape() { # échappe pour une chaîne JSON
  local s=$1
  s=${s//\\/\\\\}
  s=${s//\"/\\\"}
  printf '%s' "$s"
}

if [[ "$body" == *'"stream":false'* ]]; then
  content=""
  for l in "${advice[@]}"; do content+="$(json_escape "$l")\\n"; done
  reply "200 OK" "application/json" "{\"choices\":[{\"message\":{\"role\":\"assistant\",\"content\":\"$content\"}}]}"
  exit 0
fi

printf 'HTTP/1.1 200 OK\r\nContent-Type: text/event-stream\r\nCache-Control: no-cache\r\nConnection: close\r\n\r\n'
printf 'data: {"choices":[{"delta":{"role":"assistant"}}]}\n\n'
for l in "${advice[@]}"; do
  # Deux fragments par ligne, pour éprouver le découpage.
  half=$(( ${#l} / 2 ))
  printf 'data: {"choices":[{"delta":{"content":"%s"}}]}\n\n' "$(json_escape "${l:0:half}")"
  sleep 0.02
  printf 'data: {"choices":[{"delta":{"content":"%s\\n"}}]}\n\n' "$(json_escape "${l:half}")"
done
printf 'data: [DONE]\n\n'
