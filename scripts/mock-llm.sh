#!/usr/bin/env bash
# Fake OpenAI-compatible server, to try Paraclet without a real model.
#
#   scripts/mock-llm.sh 18080
#   paraclet -c <(printf '[llm]\nbase_url = "http://127.0.0.1:18080/v1"\n')
#
# Answers POST /v1/chat/completions with an SSE stream (or a JSON answer when
# "stream": false) holding a piece of advice and a findings block, and
# GET /v1/models with a one-model list. Needs socat.
set -euo pipefail

if [[ "${1:-}" != "--respond" ]]; then
  port=${1:-18080}
  self=$(readlink -f "$0")
  echo "fake model on http://127.0.0.1:$port/v1 (Ctrl-C to stop)" >&2
  exec socat "TCP-LISTEN:$port,bind=127.0.0.1,reuseaddr,fork" SYSTEM:"'$self' --respond"
fi

# --- one connection: read the request -------------------------------------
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

reply() { # status, content type, body
  printf 'HTTP/1.1 %s\r\nContent-Type: %s\r\nContent-Length: %s\r\nConnection: close\r\n\r\n%s' \
    "$1" "$2" "$(printf '%s' "$3" | wc -c)" "$3"
}

if [[ "$method" == GET && "$path" == */models ]]; then
  reply "200 OK" "application/json" '{"object":"list","data":[{"id":"mock","object":"model"}]}'
  exit 0
fi
if [[ "$method" != POST || "$path" != */chat/completions ]]; then
  reply "404 Not Found" "application/json" '{"error":"unknown"}'
  exit 0
fi

# Gate: this fake model always finds something worth saying.
if [[ "$body" == *'decide whether a pentest advisor'* ]]; then
  reply "200 OK" "application/json" '{"choices":[{"message":{"role":"assistant","content":"{\"significant\": true, \"reason\": \"test\"}"}}]}'
  exit 0
fi

# The backticks are literal: they quote the commands in the advice.
# shellcheck disable=SC2016
advice=(
  'CONTEXT: the human is enumerating the FTP service on 10.10.11.42.'
  'HYPOTHESIS: vsftpd 3.0.3 may accept anonymous login.'
  'NEXT STEPS:'
  '1. Try anonymous login: `ftp anonymous@10.10.11.42`'
  '2. List the shares: `nxc ftp 10.10.11.42 -u anonymous -p '\'''\''`'
  'WARNING: 10.10.12.7 is out of scope.'
  ''
  '```paraclet'
  '{"phase": "enum", "findings": [{"title": "vsftpd 3.0.3 exposed", "severity": "medium", "target": "10.10.11.42:21", "evidence": "21/tcp open ftp vsftpd 3.0.3", "action": "try anonymous login"}]}'
  '```'
)

json_escape() { # escape for a JSON string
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
  # Two pieces per line, to exercise the line splitting on the other side.
  half=$(( ${#l} / 2 ))
  printf 'data: {"choices":[{"delta":{"content":"%s"}}]}\n\n' "$(json_escape "${l:0:half}")"
  sleep 0.02
  printf 'data: {"choices":[{"delta":{"content":"%s\\n"}}]}\n\n' "$(json_escape "${l:half}")"
done
printf 'data: [DONE]\n\n'
