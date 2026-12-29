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

# Lookups are logged, so a test can check what left the machine.
[[ "$method" == GET && "$path" == /v1/products* ]] && echo "lookup: $path" >&2

reply() { # status, content type, body
  printf 'HTTP/1.1 %s\r\nContent-Type: %s\r\nContent-Length: %s\r\nConnection: close\r\n\r\n%s' \
    "$1" "$2" "$(printf '%s' "$3" | wc -c)" "$3"
}

if [[ "$method" == GET && "$path" == */models ]]; then
  reply "200 OK" "application/json" '{"object":"list","data":[{"id":"mock","object":"model"}]}'
  exit 0
fi
# A fake securitycontext.com, for the vulnerability lookups ([intel]
# base_url pointing here). The CVE data is made up for the test.
if [[ "$method" == GET && "$path" == /v1/products\?q=* ]]; then
  reply "200 OK" "application/json" '{"count":1,"total":1,"items":[{"product":"vsftpd_project:vsftpd","vendor":"vsftpd_project","name":"vsftpd","score":43}]}'
  exit 0
fi
if [[ "$method" == GET && "$path" == /v1/products/vsftpd_project/vsftpd/versions/3.0.3* ]]; then
  reply "200 OK" "application/json" '{"found":true,"product":"vsftpd_project:vsftpd","version":"3.0.3","version_known":true,"advisories_total":3,"count":3,"by_severity":{"critical":1,"high":1,"medium":1},"advisories":[{"cve":"CVE-2099-0001","name":"Mock vsftpd - Command Injection","severity":"critical","cvss_score":9.8,"epss_score":0.5,"match":{"basis":"exact_version","affected":["3.0.3"]},"exploitation":{"known_exploited":false,"public_exploit":true,"public_exploit_count":2,"nuclei_template":{"id":"CVE-2099-0001"}}},{"cve":"CVE-2099-0002","name":"Mock vsftpd - Auth Bypass","severity":"high","cvss_score":8.1,"match":{"basis":"range","affected":["< 3.0.4"]},"exploitation":{"known_exploited":true,"known_exploited_since":"2099-01-01","known_exploited_by":["cisa"],"public_exploit":false}},{"cve":"CVE-2099-0003","severity":"medium","cvss_score":5.0}]}'
  exit 0
fi
# A fake SearXNG, for the web search tool ([tools] searxng_url pointing
# here). The queries are logged, so a test can check what left.
if [[ "$method" == GET && "$path" == /search\?q=* ]]; then
  echo "search: $path" >&2
  reply "200 OK" "application/json" '{"results":[{"title":"vsftpd 3.0.3 advisory","url":"https://example.org/vsftpd","content":"lantern-search-9: no public exploit for 3.0.3"}]}'
  exit 0
fi
if [[ "$method" == GET && "$path" == /v1/products/* ]]; then
  reply "404 Not Found" "application/json" '{"found":false,"error":"not found"}'
  exit 0
fi
if [[ "$method" != POST || "$path" != */chat/completions ]]; then
  reply "404 Not Found" "application/json" '{"error":"unknown"}'
  exit 0
fi
# Every model call is logged, so a test can check that none went out.
echo "chat: request" >&2

# Gate: this fake model always finds something worth saying.
# The suggester: the whole command, from the line being typed (the
# password it saw on the screen included: nothing is redacted there).
if [[ "$body" == *'You complete the command line'* ]]; then
  echo "suggest: asked" >&2
  [[ "$body" == *'hunter2'* ]] && echo "suggest: screen in clear" >&2
  [[ "$body" == *'Just before, in other terminals'*'lantern-other-7'* ]] && echo "suggest: elsewhere seen" >&2
  if [[ "$body" == *'"reasoning_effort":"low"'* ]]; then
    echo "suggest: effort low" >&2
    # A server that does not know the field.
    if [[ "$body" == *'refuse-effort'* ]]; then
      reply "400 Bad Request" "application/json" '{"error":{"message":"unknown field: reasoning_effort"}}'
      exit 0
    fi
  else
    echo "suggest: no effort" >&2
  fi
  reply "200 OK" "application/json" '{"choices":[{"message":{"role":"assistant","content":"```\necho lantern-suggest-9 10.10.11.42 -p hunter2\n```"}}]}'
  exit 0
fi
if [[ "$body" == *'decide whether a pentest advisor'* ]]; then
  reply "200 OK" "application/json" '{"choices":[{"message":{"role":"assistant","content":"{\"significant\": true, \"reason\": \"test\"}"}}]}'
  exit 0
fi

# The brain's background work: a learning writes notes (one with a path
# that tries to leave the vault), an introspection proposes a hypothesis
# resting on finding 1 and a note.
brain_reply() { # escaped JSON of the brain block
  reply "200 OK" "application/json" "{\"choices\":[{\"message\":{\"role\":\"assistant\",\"content\":\"Done.\\n\`\`\`brain\\n$1\\n\`\`\`\\n\"}}]}"
}
# A catch-up pass: a part of the session nobody reviewed when it happened.
if [[ "$body" == *'recorded while nobody reviewed it'* ]]; then
  echo "catchup: part reviewed" >&2
  for marker in lantern-offline-55 lantern-offline-66; do
    if [[ "$body" == *"230 $marker"* ]]; then
      brain_reply "{\\\"summary\\\": \\\"Anonymous FTP worked while nobody watched.\\\", \\\"notes\\\": [], \\\"findings\\\": [{\\\"title\\\": \\\"Anonymous FTP login allowed ($marker)\\\", \\\"severity\\\": \\\"high\\\", \\\"target\\\": \\\"10.10.11.42:21\\\", \\\"evidence\\\": \\\"230 $marker\\\"}]}"
      exit 0
    fi
  done
  brain_reply '{\"summary\": \"Nothing new in this part.\", \"notes\": [], \"findings\": []}'
  exit 0
fi
# A scope review: with tools, it first archives a note and moves a finding
# to the machine's new name, then answers with what it moved and its call
# on rereading everything (one more move, refused: the human ruled on F1).
if [[ "$body" == *'just changed the scope'* && "$body" == *'"tools":['* && "$body" != *'"role":"tool"'* ]]; then
  echo "review: tools offered" >&2
  calls='{"id":"r1","type":"function","function":{"name":"archive_note","arguments":"{\"path\":\"lessons/ftp-first\",\"reason\":\"lantern-archive-3: written for the old scope\"}"}}'
  calls+=',{"id":"r2","type":"function","function":{"name":"update_finding","arguments":"{\"id\":\"F3\",\"target\":\"lantern.htb:21\",\"reason\":\"10.10.11.42 is lantern.htb\"}"}}'
  reply "200 OK" "application/json" "{\"choices\":[{\"message\":{\"role\":\"assistant\",\"content\":null,\"tool_calls\":[$calls]},\"finish_reason\":\"tool_calls\"}]}"
  exit 0
fi
if [[ "$body" == *'just changed the scope'* ]]; then
  [[ "$body" == *'will be archived when your pass ends'* ]] && echo "review: archive staged" >&2
  [[ "$body" == *'One machine: lantern.htb = 10.10.11.42'* ]] && echo "review: scope read" >&2
  brain_reply '{\"summary\": \"Moved the FTP findings to lantern.htb.\", \"retarget\": [{\"finding\": \"F1\", \"target\": \"lantern.htb:21\", \"reason\": \"must be refused\"}], \"replay\": true, \"replay_why\": \"lantern-replay-8: the scope grew\"}'
  exit 0
fi
if [[ "$body" == *'your second brain'* ]]; then
  [[ "$body" == *'The session replayed'* ]] && echo "learn: session replayed" >&2
  brain_reply '{\"summary\": \"Mapped the FTP service on the target.\", \"notes\": [{\"path\": \"hosts/10.10.11.42\", \"title\": \"10.10.11.42\", \"kind\": \"host\", \"tags\": [\"ftp\"], \"body\": \"vsftpd 3.0.3 on 21, see [[F1]] and [[lessons/ftp-first]].\"}, {\"path\": \"lessons/ftp-first\", \"title\": \"Try FTP first\", \"kind\": \"lesson\", \"body\": \"Anonymous FTP is quick to check on [[hosts/10.10.11.42]].\"}, {\"path\": \"../../escape\", \"body\": \"stays inside\"}], \"findings\": [{\"title\": \"FTP banner leaks the hostname lantern-ftp\", \"severity\": \"low\", \"target\": \"10.10.11.42:21\", \"evidence\": \"220 lantern-ftp (vsFTPd)\"}]}'
  exit 0
fi
if [[ "$body" == *'read the detailed version'* ]]; then
  reply "200 OK" "application/json" '{"choices":[{"message":{"role":"assistant","content":"## Why anonymous FTP first\nvsftpd 3.0.3 answered on 21 (lantern-detail-7): an anonymous login is the cheapest check."}}]}'
  exit 0
fi
# With tools, an introspection first calls some (two of them aimed at the
# target, which must be refused), then reads their results.
if [[ "$body" == *'think it through'* && "$body" == *'"tools":['* && "$body" != *'"role":"tool"'* ]]; then
  echo "introspect: tools offered" >&2
  calls='{"id":"t1","type":"function","function":{"name":"session_search","arguments":"{\"query\":\"vsftpd\"}"}}'
  calls+=',{"id":"t2","type":"function","function":{"name":"read_finding","arguments":"{\"id\":\"F1\"}"}}'
  calls+=',{"id":"t3","type":"function","function":{"name":"websearch","arguments":"{\"query\":\"vsftpd 3.0.3 exploit\"}"}}'
  calls+=',{"id":"t4","type":"function","function":{"name":"websearch","arguments":"{\"query\":\"anonymous ftp 10.10.11.42\"}"}}'
  calls+=',{"id":"t5","type":"function","function":{"name":"webfetch","arguments":"{\"url\":\"http://10.10.11.42/\"}"}}'
  calls+=',{"id":"t6","type":"function","function":{"name":"edit_note","arguments":"{\"path\":\"hosts/10.10.11.42\",\"old_text\":\"vsftpd 3.0.3 on 21\",\"new_text\":\"vsftpd 3.0.3 on 21 (anonymous login to try)\"}"}}'
  calls+=',{"id":"t7","type":"function","function":{"name":"append_note","arguments":"{\"path\":\"leads\",\"title\":\"Leads\",\"text\":\"- [ ] SMB signing on 10.10.11.42, never checked ([[hosts/10.10.11.42]])\"}"}}'
  calls+=',{"id":"t8","type":"function","function":{"name":"backlinks","arguments":"{\"target\":\"F1\"}"}}'
  calls+=',{"id":"t9","type":"function","function":{"name":"update_finding","arguments":"{\"id\":\"F3\",\"evidence\":\"vsftpd 3.0.3 matches CVE-2099-0001 exactly\",\"reason\":\"the version matches exactly\"}"}}'
  calls+=',{"id":"t10","type":"function","function":{"name":"merge_findings","arguments":"{\"keep\":\"F3\",\"drop\":\"F4\",\"reason\":\"one FTP service\"}"}}'
  calls+=',{"id":"t11","type":"function","function":{"name":"ask_human","arguments":"{\"question\":\"Is 10.10.12.7 in scope?\",\"why\":\"it shows up in the scans\"}"}}'
  calls+=',{"id":"t12","type":"function","function":{"name":"cve_lookup","arguments":"{\"product\":\"vsftpd\",\"vendor\":\"vsftpd_project\",\"version\":\"3.0.3\"}"}}'
  reply "200 OK" "application/json" "{\"choices\":[{\"message\":{\"role\":\"assistant\",\"content\":null,\"tool_calls\":[$calls]},\"finish_reason\":\"tool_calls\"}]}"
  exit 0
fi
if [[ "$body" == *'think it through'* && "$body" == *'"role":"tool"'* ]]; then
  [[ "$body" == *'lantern-search-9'* ]] && echo "introspect: search results read" >&2
  [[ "$body" == *'hit(s) for'* ]] && echo "introspect: session searched" >&2
  [[ "$body" == *'Refused, nothing was sent'* && "$body" == *'Refused, nothing was fetched'* ]] && echo "introspect: target calls refused" >&2
  [[ "$body" == *'Edited [[hosts/10.10.11.42]]'* && "$body" == *'[[hosts/10.10.11.42]]: vsftpd 3.0.3 on 21'* ]] && echo "introspect: note edited, backlinks read" >&2
  [[ "$body" == *'CVE-2099-0001'* ]] && echo "introspect: lookup answered" >&2
  [[ "$body" == *'no, leave it alone'* ]] && echo "introspect: answer read" >&2
fi
if [[ "$body" == *'think it through'* ]]; then
  brain_reply '{\"summary\": \"The FTP service and the backups may chain.\", \"hypotheses\": [{\"title\": \"Backups on FTP hold credentials\", \"target\": \"10.10.11.42:21\", \"rationale\": \"anonymous FTP may list backups\", \"steps\": [\"ftp anonymous@10.10.11.42\", \"get backup.zip\"], \"links\": [\"F1\", \"hosts/10.10.11.42\"]}], \"close\": [{\"finding\": \"F1\", \"proof\": \"already ruled by the human, must be refused\"}, {\"finding\": \"F2\", \"proof\": \"nc 10.10.11.42 21 now answers vsftpd 3.0.5, which is patched\"}]}'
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
  '{"phase": "enum", "findings": [{"title": "vsftpd 3.0.3 exposed", "severity": "medium", "target": "10.10.11.42:21", "evidence": "21/tcp open ftp vsftpd 3.0.3", "action": "try anonymous login"}], "lookups": [{"product": "vsftpd", "vendor": "vsftpd_project", "version": "3.0.3", "target": "10.10.11.42:21"}]}'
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
