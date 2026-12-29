#!/usr/bin/env bash
# End-to-end scenario: Paraclet against a real, isolated tmux server, a
# simulated human client and a fake model.
#
#   scripts/e2e.sh [path/to/paraclet]
#
# Nothing touches the user's tmux server: the test server listens on a socket
# in a temporary directory. Every process we start is tracked by its PID and
# stopped on exit. Needs tmux, script (util-linux), socat, curl and bash.
set -euo pipefail

root=$(cd "$(dirname "$0")/.." && pwd)
bin=$(readlink -f "${1:-$root/paraclet}")
[[ -x "$bin" ]] || { echo "binary not found: $bin (build it with blood build -o paraclet)" >&2; exit 2; }
for tool in tmux script socat curl; do
  command -v "$tool" >/dev/null || { echo "missing tool: $tool" >&2; exit 2; }
done

work=$(mktemp -d "${TMPDIR:-/tmp}/paraclet-e2e.XXXXXX")
sock="$work/tmux.sock"
pids=()
cleanup() {
  for pid in "${pids[@]}"; do kill "$pid" 2>/dev/null || true; done
  sleep 0.3
  for pid in "${pids[@]}"; do kill -9 "$pid" 2>/dev/null || true; done
  tmux -S "$sock" kill-server 2>/dev/null || true
  if [[ -n "${KEEP:-}" ]]; then echo "kept work directory: $work" >&2; else rm -rf "$work"; fi
}
trap cleanup EXIT

fail() { echo "FAILED: $*" >&2; echo "--- standard output"; cat "$work/out.txt" >&2 || true; echo "--- errors"; cat "$work/err.txt" >&2 || true; exit 1; }
pass() { echo "ok  $*"; }
free_port() { echo $(( 20000 + RANDOM % 20000 )); }

llm_port=$(free_port)
web_port=$(free_port)

# Test shell: OSC 133 marks in the prompt, as the docs recommend.
shell="env -i HOME=$work TERM=screen PATH=$PATH PS1='\e]133;A\a\u@lab\$ \e]133;B\a' PS0='\e]133;C\a' PROMPT_COMMAND='printf \"\e]133;D;%s\a\" \"\$?\"' bash --norc --noprofile"
tmux -S "$sock" -f /dev/null new-session -d -s recon -x 120 -y 30 "$shell"
tmux -S "$sock" set -g default-command "$shell"
tmux -S "$sock" new-window -d -t recon -n web

# Fake model.
"$root/scripts/mock-llm.sh" "$llm_port" 2>"$work/mock.log" &
pids+=($!)

# Human client: a pty, an input pipe that never gets any data (so memory
# cannot grow), what tmux draws on it kept in screen.log.
mkfifo "$work/stdin"
sleep 600 >"$work/stdin" &
pids+=($!)
# CI runners have no usable TERM (unset or "dumb"), and tmux refuses to attach
# to such a terminal: the simulated human always gets a real one.
TERM=xterm-256color script -qfec "stty cols 160 rows 40; tmux -S '$sock' attach -t recon" "$work/screen.log" <"$work/stdin" >/dev/null 2>&1 &
pids+=($!)

cat >"$work/engagement.md" <<'EOF'
# Engagement: Lantern
Scope: 10.10.11.42 only.
EOF
cat >"$work/config.toml" <<EOF
[state]
screen_capture_secs = 0.5
[trigger]
idle_secs = 1
focus_stable_secs = 1
min_interval_secs = 2
heartbeat_secs = 0
[context]
engagement_path = "engagement.md"
[llm]
base_url = "http://127.0.0.1:$llm_port/v1"
model = "mock"
[web]
port = $web_port
[intel]
base_url = "http://127.0.0.1:$llm_port"
EOF

for _ in $(seq 50); do
  curl -sf "http://127.0.0.1:$llm_port/v1/models" >/dev/null && break
  sleep 0.1
done
for _ in $(seq 50); do
  tmux -S "$sock" list-clients -F '#{client_control_mode}' 2>/dev/null | grep -q 0 && break
  sleep 0.1
done

# 1. Setup check.
"$bin" check -c "$work/config.toml" -S "$sock" >"$work/check.txt" 2>&1 || fail "check: $(cat "$work/check.txt")"
grep -q 'opsec standard: nothing leaves the machine' "$work/check.txt" || fail "check does not say what leaves the machine"
pass "check"

# The opsec level caps the config and the command line: refused at once,
# never silently replaced. (timeout: a refusal missed would start watching.)
printf 'opsec = "strict"\n[llm]\nbase_url = "http://127.0.0.1:%s/v1"\nmodel = "mock"\n' "$llm_port" >"$work/strict.toml"
{ cat "$work/strict.toml"; printf '[tools]\nwebfetch = true\n'; } >"$work/strict-bad.toml"
timeout 10 "$bin" check -c "$work/strict-bad.toml" -S "$sock" >"$work/opsec.txt" 2>&1 && fail "opsec strict let webfetch through"
grep -q 'webfetch is above opsec "strict"' "$work/opsec.txt" || fail "opsec strict: no reason given: $(cat "$work/opsec.txt")"
timeout 10 "$bin" -c "$work/strict.toml" -S "$sock" --no-save --no-redact >"$work/opsec.txt" 2>&1 && fail "opsec strict let --no-redact through"
grep -q -- '--no-redact is above opsec "strict"' "$work/opsec.txt" || fail "opsec strict: --no-redact refused without a reason: $(cat "$work/opsec.txt")"
timeout 10 "$bin" -c "$work/strict.toml" -S "$sock" --no-save >"$work/opsec.txt" 2>&1 && fail "opsec strict let a web UI without a password through"
grep -q 'wants a password on the web UI' "$work/opsec.txt" || fail "opsec strict: the web UI password was not asked for: $(cat "$work/opsec.txt")"
pass "opsec: strict refuses webfetch, --no-redact and a web UI without a password, each with its reason"

# 2. Paraclet watching.
"$bin" -c "$work/config.toml" -S "$sock" --journal "$work/run.jsonl" --save "$work/paraclet.save" >"$work/out.txt" 2>"$work/err.txt" &
paraclet=$!
for _ in $(seq 50); do grep -q '^paraclet: opsec ' "$work/err.txt" && break; sleep 0.1; done
grep -q '^paraclet: opsec standard: nothing leaves the machine' "$work/err.txt" || fail "the banner does not say what leaves the machine"
pids+=("$paraclet")

for _ in $(seq 100); do
  curl -sf "http://127.0.0.1:$web_port/api/state" >"$work/state.json" 2>/dev/null && break
  sleep 0.1
done
[[ -s "$work/state.json" ]] || fail "the web UI does not answer"
# The scripts it serves must parse: a broken one leaves the UI blank.
if command -v node >/dev/null 2>&1; then
  for js in app.js mission.js workspace.js; do
    curl -sf "http://127.0.0.1:$web_port/assets/$js" >"$work/$js" || fail "the web UI does not serve $js"
    node --check "$work/$js" || fail "the web UI's $js does not parse"
  done
fi
pass "web UI reachable"

tmux -S "$sock" send-keys -t recon:0 'echo "21/tcp open ftp vsftpd 3.0.3"; export DB_PASSWORD=hunter2' Enter
for _ in $(seq 150); do
  grep -q "vsftpd 3.0.3 exposed" "$work/out.txt" 2>/dev/null && break
  sleep 0.1
done
grep -q "paraclet · " "$work/out.txt" || fail "no analysis printed"
grep -q "NEXT STEPS" "$work/out.txt" || fail "advice not printed"
grep -q "+ \[medium\] vsftpd 3.0.3 exposed" "$work/out.txt" || fail "finding not printed"
grep -q '```paraclet' "$work/out.txt" && fail "the data block must not be printed"
pass "streamed analysis and finding on standard output"

# The state is published again at most every 250 ms.
for _ in $(seq 30); do
  curl -s "http://127.0.0.1:$web_port/api/state" >"$work/state.json"
  grep -q '"title":"vsftpd 3.0.3 exposed"' "$work/state.json" && break
  sleep 0.1
done
grep -q '"title":"vsftpd 3.0.3 exposed"' "$work/state.json" || { cat "$work/state.json" >&2; fail "finding missing from /api/state"; }
grep -q '"phase":"enum"' "$work/state.json" || fail "phase missing"
pass "finding published in /api/state"

# The model asked for a lookup of vsftpd 3.0.3: the known exploited and the
# critical CVEs become findings, the rest stays as context.
for _ in $(seq 100); do
  grep -q 'CVE-2099-0001' "$work/out.txt" && break
  sleep 0.1
done
grep -q 'intel: vsftpd_project:vsftpd 3.0.3: 3 CVE(s), 1 critical, 1 known exploited' "$work/out.txt" || fail "no lookup summary on standard output"
grep -q '+ \[high\] CVE-2099-0002 Mock vsftpd - Auth Bypass' "$work/out.txt" || fail "the known exploited CVE did not become a finding"
grep -q '+ \[critical\] CVE-2099-0001' "$work/out.txt" || fail "the critical CVE did not become a finding"
grep -q 'CVE-2099-0003' "$work/out.txt" && fail "a medium CVE became a finding"
for _ in $(seq 30); do
  [[ -s "$work/paraclet.save/intel.json" ]] && break
  sleep 0.1
done
grep -q '"cve":"CVE-2099-0002"' "$work/paraclet.save/intel.json" || fail "the lookup was not saved"
grep -q 'lookup: /v1/products/vsftpd_project/vsftpd/versions/3.0.3' "$work/mock.log" || fail "the lookup did not reach the service"
grep 'lookup:' "$work/mock.log" | grep -q '10.10.11.42' && fail "a target reached the lookup service"
pass "vulnerability lookups: known exploited and critical CVEs as findings"

code=$(curl -s -o /dev/null -w '%{http_code}' -H "Host: evil.example:$web_port" "http://127.0.0.1:$web_port/api/state")
[[ "$code" == 421 ]] || fail "foreign Host accepted ($code)"
code=$(curl -s -o /dev/null -w '%{http_code}' -X POST "http://127.0.0.1:$web_port/api/analyze")
[[ "$code" == 403 ]] || fail "POST without the header accepted ($code)"
pass "DNS rebinding and CSRF protections"

before=$(grep -c '"type":"analysis"' "$work/run.jsonl" || true)
curl -s -X POST -H 'X-Paraclet: analyze' "http://127.0.0.1:$web_port/api/analyze" >/dev/null
for _ in $(seq 100); do
  after=$(grep -c '"type":"analysis"' "$work/run.jsonl" || true)
  (( after > before )) && break
  sleep 0.1
done
(( after > before )) || fail "the analysis requested from the web UI did not happen"
grep -q '"trigger":"manual"' "$work/run.jsonl" || fail "manual trigger missing from the journal"
pass "manual analysis from the web UI"

# The advice stays short; its detailed version is written in the background.
for _ in $(seq 100); do
  curl -s "http://127.0.0.1:$web_port/api/state" >"$work/state-detail.json"
  grep -q 'lantern-detail-7' "$work/state-detail.json" && break
  sleep 0.1
done
grep -q '"detail_status":"done"' "$work/state-detail.json" || fail "no advice got its detailed version"
grep -q 'lantern-detail-7' "$work/state-detail.json" || fail "the detailed version is not in the state"
grep -q 'lantern-detail-7' "$work/out.txt" && fail "the detailed version was printed on standard output"
pass "advice kept short, its detailed version written in the background"

grep -q 'hunter2' "$work/run.jsonl" && fail "a secret leaked into the context that was sent"
grep -q 'DB_PASSWORD=<SECRET_1>' "$work/run.jsonl" || fail "secret not replaced by its placeholder"
pass "redaction of the context that was sent"

kill -TERM "$paraclet"
for _ in $(seq 50); do
  kill -0 "$paraclet" 2>/dev/null || break
  sleep 0.1
done
kill -0 "$paraclet" 2>/dev/null && fail "Paraclet does not stop on SIGTERM"
status=0
wait "$paraclet" || status=$?
# Killed by the signal (143) would mean the loop never saw it: nothing saved.
[[ $status == 0 ]] || fail "Paraclet was killed by SIGTERM instead of stopping (exit $status)"
grep -q '^paraclet: stopping' "$work/err.txt" || fail "Paraclet did not stop through its own loop on SIGTERM"
if tmux -S "$sock" list-clients -F '#{client_control_mode}' | grep -q 1; then fail "a control client is still attached"; fi
pass "clean stop on SIGTERM, control clients detached"

# The engagement folder: written as it went, private, secret-free.
save="$work/paraclet.save"
events="$save/runs/001/events.jsonl"
for f in "$save/engagement.json" "$save/runs/001/run.json" "$events"; do
  [[ -s "$f" ]] || fail "missing from the engagement folder: $f"
  [[ "$(stat -c %a "$f")" == 600 ]] || fail "readable by others: $f"
done
grep -q '"title":"vsftpd 3.0.3 exposed"' "$save/engagement.json" || fail "finding missing from engagement.json"
grep -rq hunter2 "$save" && fail "a secret was written to the engagement folder"
grep -q 'DB_PASSWORD=<SECRET_1>' "$events" || fail "the command is missing from the run's journal"
grep -q '"type":"analysis"' "$events" || fail "the analyses are missing from the run's journal"
grep -q '"type":"detail".*lantern-detail-7' "$events" || fail "the detailed version is not in the run's journal"
[[ -d "$save/brain" ]] || fail "no brain/ folder in the engagement folder"
[[ -s "$save/skills/README.md" ]] || fail "no skills/ folder, or no README in it"
pass "engagement folder written as it goes, private, without secrets, brain/ and skills/ ready"

# Same tmux server: the run goes on. A second Paraclet on the folder stops.
"$bin" -c "$work/config.toml" -S "$sock" --no-web --save "$save" >"$work/out2.txt" 2>"$work/err2.txt" &
resumed=$!
pids+=("$resumed")
for _ in $(seq 50); do
  grep -q "resuming run 1" "$work/err2.txt" 2>/dev/null && break
  sleep 0.1
done
if "$bin" -c "$work/config.toml" -S "$sock" --no-web --save "$save" >/dev/null 2>"$work/err3.txt"; then fail "two Paraclet ran on one folder"; fi
grep -q "another Paraclet is already using" "$work/err3.txt" || fail "no explanation for the locked folder"
kill -TERM "$resumed" 2>/dev/null || true
wait "$resumed" || true
grep -q "paraclet.save: resuming run 1, 3 finding(s)" "$work/err2.txt" || { cat "$work/err2.txt" >&2; fail "the run was not resumed"; }
grep -q "~ \\[medium\\] vsftpd 3.0.3 exposed" "$work/out2.txt" || fail "resumed finding not printed"
[[ -e "$save/runs/002" ]] && fail "a new run was opened on the same tmux server"
pass "same tmux server: the run goes on, one Paraclet per folder"

# What can't be read is never overwritten.
mkdir "$work/bad.save"
printf 'not json' >"$work/bad.save/engagement.json"
if "$bin" -c "$work/config.toml" -S "$sock" --no-web --save "$work/bad.save" >/dev/null 2>"$work/err3.txt"; then fail "an unreadable engagement.json was accepted"; fi
[[ "$(cat "$work/bad.save/engagement.json")" == "not json" ]] || fail "an unreadable engagement.json was overwritten"
grep -q "move it away" "$work/err3.txt" || fail "no advice for an unreadable folder"
printf 'x' >"$work/file.save"
if "$bin" -c "$work/config.toml" -S "$sock" --no-web --save "$work/file.save" >/dev/null 2>"$work/err3.txt"; then fail "a file was used as the engagement folder"; fi
grep -q "is there a file with that name" "$work/err3.txt" || fail "no explanation for a file in place of the folder"
pass "unreadable folders and files in the way are left alone"

# The pentester rules the finding a false positive and writes a note: both
# reach the model, and the finding is never brought up again.
"$bin" -c "$work/config.toml" -S "$sock" --journal "$work/run3.jsonl" --save "$save" >"$work/out3.txt" 2>"$work/err6.txt" &
ruled=$!
pids+=("$ruled")
for _ in $(seq 100); do
  curl -sf "http://127.0.0.1:$web_port/api/state" >/dev/null 2>&1 && break
  sleep 0.1
done
api() { curl -s -o /dev/null -w '%{http_code}' -X POST -H 'X-Paraclet: finding' -H 'Content-Type: application/json' -d "$2" "http://127.0.0.1:$web_port$1"; }
[[ "$(api /api/findings/1/verdict '{"verdict":"false_positive","comment":"banner only, the service is filtered"}')" == 202 ]] || fail "verdict refused"
# shellcheck disable=SC2016 # the backticks are markdown, not a command
[[ "$(api /api/findings/1/notes '{"text":"## Checked\n- `nmap -sV` again: **filtered**"}')" == 202 ]] || fail "note refused"
[[ "$(api /api/findings/1/verdict '{"verdict":"maybe"}')" == 400 ]] || fail "a bad verdict was accepted"
[[ "$(api /api/findings/1/severity '{"severity":"low"}')" == 202 ]] || fail "severity change refused"
[[ "$(api /api/findings/1/severity '{"severity":"apocalyptic"}')" == 400 ]] || fail "a bad severity was accepted"
for _ in $(seq 50); do
  grep -q '"verdict":"false_positive"' "$save/engagement.json" && grep -q 'Checked' "$save/engagement.json" && grep -q '"severity_locked":true' "$save/engagement.json" && break
  sleep 0.1
done
grep -q '"verdict":"false_positive"' "$save/engagement.json" || fail "the verdict was not saved"
grep -q 'nmap -sV' "$save/engagement.json" || fail "the note was not saved"
grep -q '"severity":"low"' "$save/engagement.json" || fail "the severity set by the pentester was not saved"
grep -q '"severity_locked":true' "$save/engagement.json" || fail "the severity is not locked against the model"
# The state is published again at most every 250 ms.
for _ in $(seq 30); do
  curl -s "http://127.0.0.1:$web_port/api/state" >"$work/state3.json"
  grep -q '"verdict_comment":"banner only, the service is filtered"' "$work/state3.json" && break
  sleep 0.1
done
grep -q '"verdict_comment":"banner only, the service is filtered"' "$work/state3.json" || fail "the verdict is missing from /api/state"
curl -s -X POST -H 'X-Paraclet: analyze' "http://127.0.0.1:$web_port/api/analyze" >/dev/null
for _ in $(seq 100); do
  grep -q '"type":"analysis"' "$work/run3.jsonl" 2>/dev/null && grep -q '"status":"done"' "$work/run3.jsonl" && break
  sleep 0.1
done
kill -TERM "$ruled" 2>/dev/null || true
wait "$ruled" || true
grep -q 'FALSE POSITIVE according to the human: banner only' "$work/run3.jsonl" || fail "the model was not told about the verdict"
grep -q 'human note: ## Checked' "$work/run3.jsonl" || fail "the model was not given the note"
# Its only mention is the reminder printed at startup, before the verdict.
[[ "$(grep -c 'vsftpd 3.0.3 exposed' "$work/out3.txt")" == 1 ]] || fail "a false positive was brought up again"
grep -q '+ \[' "$work/out3.txt" && fail "a false positive came back as a new finding"
grep -q '"type":"finding"' "$work/run3.jsonl" && fail "a false positive was recorded again"
pass "verdicts and notes: saved, given to the model, false positives silenced"

# The brain: with no interval to wait for, Paraclet learns (notes in the
# vault), then thinks it over (a hypothesis becomes a finding).
cp "$work/config.toml" "$work/brain.toml"
printf '[brain]\nmode = "scheduled"\nlearn_every_minutes = 0\nintrospect_every_minutes = 0\n' >>"$work/brain.toml"
printf '[tools]\nwebsearch = true\nwebfetch = true\nsearch_provider = "searxng"\nsearxng_url = "http://127.0.0.1:%s"\n' "$llm_port" >>"$work/brain.toml"
"$bin" -c "$work/brain.toml" -S "$sock" --save "$save" >"$work/out7.txt" 2>"$work/err7.txt" &
thinker=$!
pids+=("$thinker")
brain="$save/brain"
for _ in $(seq 150); do
  grep -q 'Backups on FTP hold credentials' "$save/engagement.json" 2>/dev/null && break
  sleep 0.1
done
for f in "$brain/hosts/10.10.11.42.md" "$brain/lessons/ftp-first.md"; do
  [[ -s "$f" ]] || { cat "$work/err7.txt" >&2; fail "missing from the vault: $f"; }
  [[ "$(stat -c %a "$f")" == 600 ]] || fail "readable by others: $f"
done
grep -q '^kind: host' "$brain/hosts/10.10.11.42.md" || fail "a note lost its front matter"
grep -q '\[\[F1\]\]' "$brain/hosts/10.10.11.42.md" || fail "a note lost its links"
[[ -s "$brain/escape.md" ]] || fail "a path leaving the vault was not brought back inside"
[[ -e "$work/escape.md" || -e "$save/escape.md" ]] && fail "a note was written outside the vault"
ls "$brain"/journal/*-learn-*.md >/dev/null 2>&1 || fail "no journal note for the learning"
ls "$brain"/journal/*-introspect-*.md >/dev/null 2>&1 || fail "no journal note for the introspection"
grep -q '"type":"thought"' "$save/runs/001/events.jsonl" || fail "the thoughts are not in the run's journal"
grep -q '"severity":"hypothesis"' "$save/engagement.json" || fail "the hypothesis did not become a finding"
grep -q '"links":\["F1","hosts/10.10.11.42"\]' "$save/engagement.json" || fail "the hypothesis lost what it rests on"
grep -q 'learn: session replayed' "$work/mock.log" || fail "the learning did not get the session replayed"
# The introspection called tools: the memory and the web answered, and the
# calls aimed at the target were refused without leaving.
grep -q 'introspect: tools offered' "$work/mock.log" || fail "the introspection was not offered tools"
grep -q 'introspect: session searched' "$work/mock.log" || fail "session_search gave nothing back"
grep -q 'introspect: search results read' "$work/mock.log" || fail "the web search results did not reach the model"
grep -q 'introspect: target calls refused' "$work/mock.log" || fail "a web call aimed at the target was not refused"
grep -q 'search: /search?q=vsftpd%203.0.3%20exploit' "$work/mock.log" || fail "the web search did not reach the provider"
grep 'search:' "$work/mock.log" | grep -q '10.10.11.42' && fail "a target reached the search provider"
grep -q '"tools":\["session_search: vsftpd","read_finding: F1","websearch: vsftpd 3.0.3 exploit","websearch refused: it holds an IP address","webfetch refused: it points at an IP address","edit_note: hosts/10.10.11.42","append_note: leads","backlinks: F1","update_finding: F3","merge_findings: F4 into F3","ask_human: Is 10.10.12.7 in scope?","cve_lookup: vsftpd_project:vsftpd 3.0.3' "$save/runs/001/events.jsonl" || fail "the thought lost its tool calls"
# What the tools staged was applied once the pass was over: the vault, the
# findings (with the reason the human reads), a question for the human.
grep -q 'introspect: note edited, backlinks read' "$work/mock.log" || fail "edit_note or backlinks gave the model nothing"
grep -q 'introspect: lookup answered' "$work/mock.log" || fail "cve_lookup gave the model nothing"
grep -q '"kind":"introspect".*"notes":\["hosts/10.10.11.42","leads"' "$save/runs/001/events.jsonl" || fail "the notes the tools staged were not written"
grep -q 'SMB signing on 10.10.11.42' "$brain/leads.md" || fail "append_note did not create leads.md"
[[ "$(stat -c %a "$brain/leads.md")" == 600 ]] || fail "leads.md is readable by others"
grep -q '"id":3,[^}]*"evidence":"vsftpd 3.0.3 matches CVE-2099-0001 exactly[^}]*"ai_note":"F4 merged into it by the AI: one FTP service"' "$save/engagement.json" || fail "the AI's update or merge did not reach F3"
grep -q '"id":4,[^}]*"verdict":"false_positive","verdict_comment":"Duplicate of F3, merged by the AI: one FTP service"[^}]*"ai_tag":"autoclose by AI"' "$save/engagement.json" || fail "the duplicate F4 was not closed"
grep -q '"updated":\[3\],"merged":\[4\],"asked":\[1\]' "$save/runs/001/events.jsonl" || fail "the thought does not list what its tools changed"
grep -q '"questions":\[{"id":1,[^}]*"text":"Is 10.10.12.7 in scope?","why":"it shows up in the scans","answer":""' "$save/engagement.json" || fail "the question was not kept"
grep -q 'Paraclet asks (answer in the web UI, Introspection tab): Is 10.10.12.7 in scope?' "$work/out7.txt" || fail "the question was not printed"
grep -q '"title":"FTP banner leaks the hostname lantern-ftp"' "$save/engagement.json" || fail "the finding the learning caught was not recorded"
grep -q '+ \[low\] FTP banner leaks the hostname lantern-ftp' "$work/out7.txt" || fail "the finding the learning caught was not printed"
# The introspection closed F2 with its proof; F1, ruled by the human, stays.
for _ in $(seq 50); do
  grep -q '"ai_tag":"autoclose by AI"' "$save/engagement.json" && break
  sleep 0.1
done
grep -q '"id":2,[^}]*"verdict":"false_positive","verdict_comment":"nc 10.10.11.42 21 now answers vsftpd 3.0.5, which is patched"[^}]*"ai_tag":"autoclose by AI"' "$save/engagement.json" || fail "the AI did not close F2 with its proof"
grep -q '"id":1,[^}]*"verdict_comment":"banner only, the service is filtered"[^}]*"ai_tag":""' "$save/engagement.json" || fail "the AI touched a finding the human ruled on"
[[ "$(curl -s -o /dev/null -w '%{http_code}' -X POST -H 'X-Paraclet: verdict' -d '{"verdict":"true_positive","comment":"still 3.0.3 here"}' "http://127.0.0.1:$web_port/api/findings/2/verdict")" == 202 ]] || fail "reclassifying refused"
for _ in $(seq 50); do
  grep -q '"ai_tag":"AI Misclassification"' "$save/engagement.json" && break
  sleep 0.1
done
grep -q '"id":2,[^}]*"verdict":"true_positive"[^}]*"ai_tag":"AI Misclassification"' "$save/engagement.json" || fail "the reclassified finding is not tagged AI Misclassification"
# Published again at most every 250 ms, like the state.
for _ in $(seq 30); do
  curl -s "http://127.0.0.1:$web_port/api/brain" >"$work/brain.json"
  grep -q '"id":"hosts/10.10.11.42"' "$work/brain.json" && break
  sleep 0.1
done
grep -q '"id":"hosts/10.10.11.42"' "$work/brain.json" || fail "the vault is missing from /api/brain"
grep -q '"text":"F1","kind":"finding","id":"1"' "$work/brain.json" || fail "links are not resolved in /api/brain"
[[ "$(curl -s -o /dev/null -w '%{http_code}' -X POST -H 'X-Paraclet: answer' -d '{"text":"no, leave it alone"}' "http://127.0.0.1:$web_port/api/questions/1/answer")" == 202 ]] || fail "answering the question refused"
for _ in $(seq 50); do
  grep -q '"answer":"no, leave it alone"' "$save/engagement.json" && break
  sleep 0.1
done
grep -q '"answer":"no, leave it alone"' "$save/engagement.json" || fail "the answer was not kept"
[[ "$(curl -s -o /dev/null -w '%{http_code}' -X POST -H 'X-Paraclet: think' "http://127.0.0.1:$web_port/api/think")" == 202 ]] || fail "think now refused"
for _ in $(seq 100); do
  [[ "$(grep -c '"kind":"introspect"' "$save/runs/001/events.jsonl")" -ge 2 ]] && break
  sleep 0.1
done
[[ "$(grep -c '"kind":"introspect"' "$save/runs/001/events.jsonl")" -ge 2 ]] || fail "think now did not lead to an introspection"
for _ in $(seq 150); do
  grep -q 'introspect: answer read' "$work/mock.log" && break
  sleep 0.1
done
grep -q 'introspect: answer read' "$work/mock.log" || fail "the next introspection did not get the human's answer"
kill -TERM "$thinker" 2>/dev/null || true
wait "$thinker" || true
grep -q '"id":2,[^}]*"verdict":"true_positive"[^}]*"ai_tag":"AI Misclassification"' "$save/engagement.json" || fail "the AI closed again a finding the human took back"
pass "brain: notes learned in the vault from the session replayed, missed findings caught, hypotheses from introspection, think now"
pass "autoclose by AI: proof required, human rulings untouched, AI Misclassification locks it"
pass "tools of the brain: session, vault edits, finding updates and merges, a question answered, CVE lookups, web calls at targets refused"

# A change of scope: a small edit does nothing; a real change is proposed
# once the file is still, reviewed by the model when the human agrees
# (findings moved to the machine's new name, a note archived), then the
# whole engagement reread. The folder's history gets a checkpoint before
# and after, and the human archives and restores a note.
cp "$work/config.toml" "$work/scope.toml"
printf '[scope]\nsettle_secs = 1\n[brain]\nmode = "off"\n[catchup]\nlag_minutes = 0\nchunk_chars = 1000000\n[save]\ncommit_every_minutes = 0\n' >>"$work/scope.toml"
"$bin" -c "$work/scope.toml" -S "$sock" --save "$save" >"$work/out16.txt" 2>"$work/err16.txt" &
scoper=$!
pids+=("$scoper")
for _ in $(seq 100); do
  curl -sf "http://127.0.0.1:$web_port/api/state" >/dev/null 2>&1 && break
  sleep 0.1
done
[[ -d "$save/.git" ]] || fail "the engagement folder is not a git repository"
[[ -z "$(find "$save/.git" -type f -perm /077)" ]] || fail "the history is readable by others"
git -C "$save" check-ignore -q runs/001/events.jsonl || fail "the history keeps the runs' journals"
git -C "$save" remote | grep -q . && fail "the history has a remote"
printf '\nNo brute force, please.\n' >>"$work/engagement.md"
sleep 4
state=$(curl -s "http://127.0.0.1:$web_port/api/state")
grep -q '"scope_review":{"state":""' <<<"$state" || fail "a small edit was taken for a change of scope"
grep -q 'Engagement file reloaded.' <<<"$state" || fail "the small edit was not read"
printf -- '- lantern.htb = 10.10.11.42\n- 10.10.11.50\n' >>"$work/engagement.md"
for _ in $(seq 100); do
  curl -s "http://127.0.0.1:$web_port/api/state" >"$work/state16.json"
  grep -q '"scope_review":{"state":"proposed"' "$work/state16.json" && break
  sleep 0.1
done
grep -q '"scope_review":{"state":"proposed","kind":"extend"' "$work/state16.json" || { cat "$work/err16.txt" >&2; fail "the change of scope was not proposed for a review"; }
grep -q '"aliases":\[\["lantern.htb","10.10.11.42"\]\]' "$work/state16.json" || fail "the scope's names of one machine are not read"
grep -q 'The scope changed: .*new in scope: 10.10.11.50' "$work/out16.txt" || fail "the change of scope was not printed"
[[ "$(api /api/scope '{"review":"maybe"}')" == 400 ]] || fail "a bad answer to the change of scope was accepted"
[[ "$(api /api/scope '{"review":true}')" == 202 ]] || fail "the review was refused"
for _ in $(seq 200); do
  grep -q '"kind":"review"' "$save/runs/001/events.jsonl" && grep -q 'catch-up reread everything recorded with the new scope' "$save/runs/001/events.jsonl" && break
  sleep 0.1
done
grep -q 'review: tools offered' "$work/mock.log" || fail "the scope review was not offered tools"
grep -q 'review: scope read' "$work/mock.log" || fail "the scope review did not get the scope as read"
grep -q 'review: archive staged' "$work/mock.log" || fail "archive_note gave the model nothing"
grep -q '"kind":"review","run":1,[^}]*"reason":"scope"' "$save/runs/001/events.jsonl" || fail "the scope review is not in the journal"
grep -q '"id":3,[^}]*"target":"lantern.htb:21"' "$save/engagement.json" || fail "the review did not move F3 to the machine's name"
grep -q '"id":1,[^}]*"target":"10.10.11.42:21"' "$save/engagement.json" || fail "the review moved a finding the human ruled on"
grep -q '^archived_why: lantern-archive-3' "$brain/lessons/ftp-first.md" || fail "the note was not archived"
ls "$brain"/journal/*-review-*.md >/dev/null 2>&1 || fail "no journal note for the scope review"
grep -q 'lantern-replay-8' "$save/runs/001/events.jsonl" || fail "the review's call on rereading was not told"
grep -q 'catch-up reread everything recorded with the new scope' "$save/runs/001/events.jsonl" || fail "the whole engagement was not reread"
grep -q '"scope":{"inside":\["10.10.11.42","lantern.htb","10.10.11.50"\]' "$save/engagement.json" || fail "the reviewed scope was not kept"
# The human archives a note, then restores it.
[[ "$(api /api/brain/archive '{"id":"hosts/10.10.11.42","reason":"lantern-human-4"}')" == 202 ]] || fail "archiving refused"
for _ in $(seq 50); do grep -q '^archived_why: lantern-human-4' "$brain/hosts/10.10.11.42.md" && break; sleep 0.1; done
grep -q '^archived_why: lantern-human-4' "$brain/hosts/10.10.11.42.md" || fail "the human could not archive a note"
[[ "$(api /api/brain/restore '{"id":"hosts/10.10.11.42"}')" == 202 ]] || fail "restoring refused"
for _ in $(seq 50); do grep -q '^archived' "$brain/hosts/10.10.11.42.md" || break; sleep 0.1; done
grep -q '^archived' "$brain/hosts/10.10.11.42.md" && fail "the human could not restore a note"
kill -TERM "$scoper" 2>/dev/null || true
wait "$scoper" || true
git -C "$save" log --format=%s >"$work/history.txt"
grep -q '^Before the scope review: lantern.htb = 10.10.11.42 are one machine; new in scope: 10.10.11.50' "$work/history.txt" || { cat "$work/history.txt" >&2; fail "no checkpoint before the scope review"; }
grep -q '^After the scope review' "$work/history.txt" || fail "no checkpoint after the scope review"
grep -q '^The catch-up reread the whole engagement with the new scope' "$work/history.txt" || fail "no checkpoint once the engagement was reread"
git -C "$save" show --stat HEAD~1 >/dev/null 2>&1 || fail "the history has a single commit"
git -C "$save" log --format=%an | sort -u | grep -qx Paraclet || fail "the history is not committed by Paraclet"
[[ -z "$(git -C "$save" status --porcelain -- brain engagement.json)" ]] || fail "the last state is not committed"
pass "change of scope: small edit ignored, change proposed, reviewed (findings moved, note archived), engagement reread; history in git; notes archived and restored by hand"

# The suggester: the human types the start of a command and presses M-s
# (on the real client's keyboard, through its pty); Paraclet shows the whole
# command, the second press types the rest, and nothing runs until Enter. A
# suggestion is withdrawn when the line changes; the key is unbound at the
# end, and no suggestion reaches the engagement folder.
cp "$work/config.toml" "$work/suggest.toml"
printf '[brain]\nmode = "off"\n[suggester]\nenabled = true\n' >>"$work/suggest.toml"
"$bin" -c "$work/suggest.toml" -S "$sock" --save "$save" >"$work/out17.txt" 2>"$work/err17.txt" &
suggester=$!
pids+=("$suggester")
for _ in $(seq 100); do
  tmux -S "$sock" list-keys -T root M-s 2>/dev/null | grep -q paraclet-suggest && break
  sleep 0.1
done
tmux -S "$sock" list-keys -T root M-s 2>/dev/null | grep -q paraclet-suggest || { cat "$work/err17.txt" >&2; fail "the suggester's key is not bound"; }
# Something done in another terminal just before.
tmux -S "$sock" select-window -t recon:web
sleep 0.5
printf 'echo lantern-other-7\r' >"$work/stdin"
sleep 1
tmux -S "$sock" select-window -t recon:0
sleep 0.5
ready() { [[ "$(tmux -S "$sock" show-options -gqv @paraclet-ready)" == 1 ]]; }
printf 'echo lantern-sug' >"$work/stdin"
sleep 0.5
printf '\033s' >"$work/stdin"
for _ in $(seq 100); do ready && break; sleep 0.1; done
ready || { cat "$work/err17.txt" >&2; fail "no suggestion offered"; }
grep -q 'suggest: screen in clear' "$work/mock.log" || fail "the suggester did not send the screen as it is"
grep -q 'suggest: elsewhere seen' "$work/mock.log" || fail "the suggester did not get what another terminal did just before"
grep -q 'suggest: effort low' "$work/mock.log" || fail "the suggester did not ask for a low reasoning effort"
for _ in $(seq 50); do grep -aqF 'paraclet > echo lantern-suggest-9 10.10.11.42 -p hunter2' "$work/screen.log" && break; sleep 0.1; done
grep -aqF 'paraclet > echo lantern-suggest-9 10.10.11.42 -p hunter2' "$work/screen.log" && grep -aqF '[M-s: type it]' "$work/screen.log" || fail "the suggestion is not in the human's status line"
printf '\033s' >"$work/stdin"
sleep 0.5
line=$(tmux -S "$sock" capture-pane -p -t recon:0 | grep 'lantern-suggest-9' | tail -n 1)
[[ "$line" == *'$ echo lantern-suggest-9 10.10.11.42 -p hunter2' ]] || { tmux -S "$sock" capture-pane -p -t recon:0 >&2; fail "the suggestion was not typed: [$line]"; }
ready && fail "the suggestion is still ready once typed"
tmux -S "$sock" capture-pane -p -t recon:0 | grep -qx 'lantern-suggest-9 10.10.11.42 -p hunter2' && fail "the suggestion ran without Enter"
printf '\r' >"$work/stdin"
for _ in $(seq 50); do tmux -S "$sock" capture-pane -p -t recon:0 | grep -qx 'lantern-suggest-9 10.10.11.42 -p hunter2' && break; sleep 0.1; done
tmux -S "$sock" capture-pane -p -t recon:0 | grep -qx 'lantern-suggest-9 10.10.11.42 -p hunter2' || fail "the typed suggestion did not run on Enter"
# Typing on withdraws it.
printf 'echo lantern-sug' >"$work/stdin"
sleep 0.5
printf '\033s' >"$work/stdin"
for _ in $(seq 100); do ready && break; sleep 0.1; done
ready || fail "no second suggestion offered"
printf 'x' >"$work/stdin"
for _ in $(seq 50); do ready || break; sleep 0.1; done
ready && fail "a stale suggestion was kept"
printf '\025' >"$work/stdin"
# A server that refuses reasoning_effort: asked again without it.
printf 'echo refuse-effort' >"$work/stdin"
sleep 0.5
printf '\033s' >"$work/stdin"
for _ in $(seq 50); do grep -q 'suggest: no effort' "$work/mock.log" && break; sleep 0.1; done
grep -q 'suggest: no effort' "$work/mock.log" || fail "the suggester did not ask again without reasoning_effort"
grep -q 'refused reasoning_effort' "$work/err17.txt" || fail "the refused reasoning_effort was not told"
printf '\025' >"$work/stdin"
kill -TERM "$suggester" 2>/dev/null || true
wait "$suggester" || true
tmux -S "$sock" list-keys -T root M-s >/dev/null 2>&1 && fail "the suggester's key is still bound"
[[ -z "$(tmux -S "$sock" list-buffers -F '#{buffer_name}' | grep paraclet)" ]] || fail "the suggester left buffers behind"
pass "suggester: what another terminal just did in its context, a low effort (dropped when refused), M-s shows the command in the status line, M-s again types it, nothing runs before Enter, a stale one withdrawn, key unbound at the end"

# Earlier commands of every terminal, and full-screen programs: what less
# showed is kept, though it leaves nothing in the scrollback.
if command -v less >/dev/null 2>&1; then
  "$bin" -c "$work/config.toml" -S "$sock" --journal "$work/run8.jsonl" --save "$save" >"$work/out8.txt" 2>"$work/err8.txt" &
  viewer=$!
  pids+=("$viewer")
  for _ in $(seq 100); do
    curl -sf "http://127.0.0.1:$web_port/api/state" >/dev/null 2>&1 && break
    sleep 0.1
  done
  sleep 1
  for k in 1 2 3 4 5 6; do
    tmux -S "$sock" send-keys -t recon:0 "echo trail-$k" Enter
    sleep 0.2
  done
  printf 'listen = 10.10.11.42:8080\nmarker = lantern-config-7731\n' >"$work/app.conf"
  tmux -S "$sock" send-keys -t recon:0 "less $work/app.conf" Enter
  sleep 2
  tmux -S "$sock" send-keys -t recon:0 q
  sleep 2
  before=$(grep -c '"type":"analysis"' "$work/run8.jsonl" 2>/dev/null || true)
  curl -s -X POST -H 'X-Paraclet: analyze' "http://127.0.0.1:$web_port/api/analyze" >/dev/null
  for _ in $(seq 100); do
    [[ $(grep -c '"type":"analysis"' "$work/run8.jsonl" 2>/dev/null || true) -gt ${before:-0} ]] && break
    sleep 0.1
  done
  last=$(grep '"type":"analysis"' "$work/run8.jsonl" | tail -n 1)
  kill -TERM "$viewer" 2>/dev/null || true
  wait "$viewer" || true
  grep -q '"type":"screen".*"program":"less".*lantern-config-7731' "$events" || fail "what less showed is not in the run's journal"
  grep -q '# 10. Full-screen views' <<<"$last" || fail "the full-screen view is not given to the model"
  grep -q 'lantern-config-7731' <<<"$last" || fail "the model does not get what less showed"
  grep -q 'Earlier commands, every terminal' <<<"$last" || fail "the earlier commands are not given to the model"
  pass "full-screen programs (less) kept and given to the model, earlier commands too"
else
  echo "skip full-screen views: no less here"
fi

# A shell nested on the alternate screen ([nested]): a tmux inside the pane,
# like one in a container. To the outer tmux it is one command that never
# ends; its commands are read from the screen instead.
cp "$work/config.toml" "$work/nested.toml"
printf '[nested]\nenabled = true\ncapture_secs = 0.3\nsettle_secs = 1\n' >>"$work/nested.toml"
cat >"$work/inner.sh" <<EOF
#!/bin/sh
exec env -u TMUX tmux -S "$work/in.sock" -f /dev/null new-session -s inner "env -i HOME=$work TERM=screen PATH=$PATH PS1='root@box# ' bash --norc --noprofile"
EOF
chmod +x "$work/inner.sh"
"$bin" -c "$work/nested.toml" -S "$sock" --journal "$work/run9.jsonl" --save "$save" >"$work/out9.txt" 2>"$work/err9.txt" &
nester=$!
pids+=("$nester")
for _ in $(seq 100); do
  curl -sf "http://127.0.0.1:$web_port/api/state" >/dev/null 2>&1 && break
  sleep 0.1
done
tmux -S "$sock" send-keys -t recon:0 "$work/inner.sh" Enter
for _ in $(seq 50); do
  tmux -S "$work/in.sock" has-session -t inner 2>/dev/null && break
  sleep 0.1
done
sleep 1.5
tmux -S "$work/in.sock" send-keys -t inner 'echo lantern-nested-42' Enter
sleep 1
tmux -S "$work/in.sock" send-keys -t inner 'echo [+] lantern-found' Enter
for _ in $(seq 100); do
  grep -q '"trigger":"\(command_finished\|notable\)"' "$work/run9.jsonl" 2>/dev/null && cat "$save"/runs/*/events.jsonl | grep -q '"source":"nested_screen"' && break
  sleep 0.1
done
tmux -S "$work/in.sock" kill-server 2>/dev/null || true
kill -TERM "$nester" 2>/dev/null || true
wait "$nester" || true
cat "$save"/runs/*/events.jsonl | grep -q '"type":"command".*"cmd":"echo lantern-nested-42".*"output":"lantern-nested-42".*"source":"nested_screen"' || { cat "$work/err9.txt" >&2; fail "the command typed in the nested tmux was not read from its screen"; }
grep -q '"type":"analysis".*"trigger":"\(command_finished\|notable\)"' "$work/run9.jsonl" || fail "the nested command did not call the model"
cat "$save"/runs/*/events.jsonl | grep '"source":"nested_screen"' | grep -q '0:bash\*' && fail "the inner status bar was read into a command"
pass "nested shell (a tmux inside the pane): commands read from its screen, the model called"

# Offline on site, then the catch-up: everything is recorded and nothing is
# asked; back online, what nobody reviewed is reread and the findings it
# holds are caught, by `paraclet catchup` and on its own once the model
# answers.
off="$work/offline.save"
cp "$work/config.toml" "$work/offline.toml"
printf '[catchup]\nlag_minutes = 0\n[brain]\nmode = "scheduled"\n' >>"$work/offline.toml"
offline_session() { # marker
  chats=$(grep -c '^chat: request' "$work/mock.log" || true)
  "$bin" -c "$work/offline.toml" -S "$sock" --offline --save "$off" >"$work/out10.txt" 2>"$work/err10.txt" &
  local offliner=$!
  pids+=("$offliner")
  for _ in $(seq 100); do
    curl -sf "http://127.0.0.1:$web_port/api/state" >/dev/null 2>&1 && break
    sleep 0.1
  done
  tmux -S "$sock" send-keys -t recon:0 "echo '230 $1'" Enter
  for _ in $(seq 100); do
    grep -q "230 $1" "$off"/runs/*/events.jsonl 2>/dev/null && break
    sleep 0.1
  done
  curl -s "http://127.0.0.1:$web_port/api/state" | grep -q '"offline":true' || fail "the web UI does not say it is offline"
  sleep 1
  kill -TERM "$offliner" 2>/dev/null || true
  wait "$offliner" || true
  grep -q 'offline (recording only' "$work/err10.txt" || fail "offline is not said at start"
  grep -q "230 $1" "$off"/runs/*/events.jsonl || fail "an offline session was not recorded"
  [[ "$(grep -c '^chat: request' "$work/mock.log" || true)" == "$chats" ]] || fail "an offline Paraclet called the model"
}
offline_session lantern-offline-55
"$bin" catchup -c "$work/offline.toml" --save "$off" >"$work/out11.txt" 2>"$work/err11.txt" || { cat "$work/err11.txt" >&2; fail "paraclet catchup failed"; }
grep -q 'catchup: part reviewed' "$work/mock.log" || fail "the catch-up never reached the model"
grep -q '"title":"Anonymous FTP login allowed (lantern-offline-55)"' "$off/engagement.json" || { cat "$work/err11.txt" >&2; fail "the catch-up did not catch the finding"; }
grep -q '"label":"catch-up"' "$off/engagement.json" || fail "the caught finding does not say where it comes from"
grep -q 'new finding(s), reviewed up to' "$work/err11.txt" || fail "paraclet catchup does not sum up"
grep -q '"kind":"catchup"' "$off"/runs/*/events.jsonl || fail "the catch-up pass is not in the journal"
"$bin" catchup -c "$work/offline.toml" --save "$off" >/dev/null 2>"$work/err12.txt" || fail "a second catch-up failed"
grep -q 'catch-up: 0 pass(es)' "$work/err12.txt" || fail "a second catch-up reread what was reviewed"
# Offline again, then online: the catch-up starts on its own.
offline_session lantern-offline-66
"$bin" -c "$work/offline.toml" -S "$sock" --save "$off" >"$work/out13.txt" 2>"$work/err13.txt" &
online=$!
pids+=("$online")
for _ in $(seq 200); do
  grep -q 'lantern-offline-66' "$off/engagement.json" 2>/dev/null && break
  sleep 0.1
done
kill -TERM "$online" 2>/dev/null || true
wait "$online" || true
grep -q '"title":"Anonymous FTP login allowed (lantern-offline-66)"' "$off/engagement.json" || { cat "$work/err13.txt" >&2; fail "the catch-up did not start on its own once online"; }
pass "offline: recorded, nothing asked; the catch-up catches what was missed (paraclet catchup, and on its own back online)"

# A read-only view of a saved engagement: the web UI, nothing else. It
# connects to no tmux and no model, refuses every change, writes nothing.
view_port=$(free_port)
sums() { find "$off" -type f -exec sha256sum {} + | sort; find "$off" -mindepth 1 -printf "%p %s %T@\n" | sort; }
sums >"$work/sums.before"
chats=$(grep -c '^chat: request' "$work/mock.log" || true)
"$bin" webview-only -c "$work/offline.toml" --save "$off" --port "$view_port" >"$work/out14.txt" 2>"$work/err14.txt" &
viewer=$!
pids+=("$viewer")
for _ in $(seq 100); do
  curl -sf "http://127.0.0.1:$view_port/api/state" >"$work/view.json" 2>/dev/null && break
  sleep 0.1
done
grep -q '"read_only":true' "$work/view.json" || { cat "$work/err14.txt" >&2; fail "the view does not say it is read only"; }
grep -q 'Anonymous FTP login allowed (lantern-offline-55)' "$work/view.json" || fail "the view does not show the saved findings"
curl -sf "http://127.0.0.1:$view_port/api/brain" >/dev/null || fail "the view does not serve the brain"
code=$(curl -s -o /dev/null -w '%{http_code}' -X POST -H 'X-Paraclet: think' "http://127.0.0.1:$view_port/api/think")
[[ "$code" == 403 ]] || fail "the view accepted a change ($code)"
code=$(curl -s -o /dev/null -w '%{http_code}' -X POST -H 'X-Paraclet: finding' -d '{"verdict":"false_positive"}' "http://127.0.0.1:$view_port/api/findings/1/verdict")
[[ "$code" == 403 ]] || fail "the view accepted a verdict ($code)"
sleep 6
kill -TERM "$viewer" 2>/dev/null || true
wait "$viewer" || true
sums >"$work/sums.after"
diff -q "$work/sums.before" "$work/sums.after" >/dev/null || { diff "$work/sums.before" "$work/sums.after" >&2; fail "the read-only view changed the folder"; }
[[ "$(grep -c '^chat: request' "$work/mock.log" || true)" == "$chats" ]] || fail "the read-only view called the model"
grep -q 'read-only view of' "$work/err14.txt" || fail "the view does not say what it is at start"
pass "webview-only: the saved engagement in the web UI, no tmux, no model, every change refused, nothing written"

# A password on the web UI: nothing without logging in, a wrong password
# refused, the right one gives a session cookie.
pw_port=$(free_port)
"$bin" webview-only -c "$work/offline.toml" --save "$off" --port "$pw_port" -p 'lantern s3cr=t' >/dev/null 2>"$work/err15.txt" &
guarded=$!
pids+=("$guarded")
for _ in $(seq 100); do
  curl -s -o /dev/null "http://127.0.0.1:$pw_port/login" 2>/dev/null && break
  sleep 0.1
done
grep -q 'password protected' "$work/err15.txt" || fail "the start does not say the UI is password protected"
grep -q 'shows in ps' "$work/err15.txt" || fail "-p does not warn that it shows in ps"
[[ "$(curl -s -o /dev/null -w '%{http_code}' "http://127.0.0.1:$pw_port/api/state")" == 401 ]] || fail "the API answers without a session"
[[ "$(curl -s -o /dev/null -w '%{http_code} %{redirect_url}' "http://127.0.0.1:$pw_port/")" == "303 http://127.0.0.1:$pw_port/login" ]] || fail "the UI does not send to the login page"
curl -s "http://127.0.0.1:$pw_port/login" | grep -q 'name="password"' || fail "no login page"
[[ "$(curl -s -o /dev/null -w '%{redirect_url}' --data-urlencode 'password=wrong' "http://127.0.0.1:$pw_port/login")" == *"/login?wrong=1" ]] || fail "a wrong password was not refused"
curl -s -c "$work/cookies.txt" -o /dev/null --data-urlencode 'password=lantern s3cr=t' "http://127.0.0.1:$pw_port/login"
grep -q 'paraclet_session' "$work/cookies.txt" || fail "the right password gave no session"
[[ "$(curl -s -b "$work/cookies.txt" -o /dev/null -w '%{http_code}' "http://127.0.0.1:$pw_port/api/state")" == 200 ]] || fail "the session does not open the API"
[[ "$(curl -s -o /dev/null -w '%{http_code}' -H 'Origin: http://evil.example' --data-urlencode 'password=lantern s3cr=t' "http://127.0.0.1:$pw_port/login")" == 403 ]] || fail "a login from another site was accepted"
kill -TERM "$guarded" 2>/dev/null || true
wait "$guarded" || true
pass "web UI password: login page, API closed without a session, wrong password refused, session cookie"

# A command typed while state is watching: its OSC 133 marks are seen.
"$bin" state -S "$sock" --settle 2 >"$work/state.txt" 2>&1 &
state_pid=$!
pids+=("$state_pid")
sleep 0.7
tmux -S "$sock" send-keys -t recon:0 'id' Enter
wait "$state_pid" || fail "state"
grep -q "\[watched\]" "$work/state.txt" || fail "state: watched pane missing"
grep -q "osc133" "$work/state.txt" || fail "state: OSC 133 not detected"
pass "state command"

"$bin" prompt -S "$sock" -c "$work/config.toml" --settle 0.5 >"$work/prompt.txt" 2>/dev/null || fail "prompt"
grep -q "# 2. Terminal the human is watching" "$work/prompt.txt" || fail "prompt: focus section missing"
grep -q "hunter2" "$work/prompt.txt" && fail "prompt: secret visible"
pass "prompt command"

# Skills: the built-in one, and the user's own from [skills] dir.
mkdir -p "$work/skills"
printf -- '---\nname: smb-null-session\ndescription: An SMB service shows up.\n---\nTry a null session first.\n' >"$work/skills/smb.md"
printf -- 'no front matter here\n' >"$work/skills/broken.md"
cp "$work/config.toml" "$work/skills.toml"
printf '[skills]\ndir = "skills"\n' >>"$work/skills.toml"
"$bin" prompt -S "$sock" -c "$work/skills.toml" --settle 0.5 >"$work/prompt2.txt" 2>"$work/prompt2.err" || fail "prompt with skills"
grep -q "## Skill: vulnerability-lookup" "$work/prompt2.txt" || fail "the built-in skill is not in the system prompt"
grep -q "## Skill: smb-null-session" "$work/prompt2.txt" || fail "the user skill is not in the system prompt"
grep -q "broken.md skipped" "$work/prompt2.err" || fail "a broken skill was not reported"
printf 'disabled = ["vulnerability-lookup"]\n' >>"$work/skills.toml"
"$bin" prompt -S "$sock" -c "$work/skills.toml" --settle 0.5 >"$work/prompt3.txt" 2>/dev/null || fail "prompt with a skill disabled"
grep -q "## Skill: vulnerability-lookup" "$work/prompt3.txt" && fail "a disabled skill is still given to the model"
pass "skills: built-in and user skills in the system prompt, disabled ones left out"

# tmux restarted (a reboot, a week later): the next run opens, and the
# earlier one becomes memory for the model. Last, as it kills the server.
tmux -S "$sock" kill-server
# The old server must be gone before a new one takes the socket.
for _ in $(seq 100); do
  [[ -S "$sock" ]] || break
  sleep 0.1
done
sleep 0.3
tmux -S "$sock" -f /dev/null new-session -d -s recon -x 120 -y 30 "$shell" || { sleep 1; tmux -S "$sock" -f /dev/null new-session -d -s recon -x 120 -y 30 "$shell"; }
# This engagement's own skill, in paraclet.save/skills/, read at start.
mkdir -p "$save/skills"
printf -- '---\nname: lantern-rules\ndescription: Anything on the Lantern hosts.\n---\nNo brute force on 10.10.11.43.\n' >"$save/skills/lantern.md"
"$bin" -c "$work/config.toml" -S "$sock" --dry-run --save "$save" >"$work/out4.txt" 2>"$work/err4.txt" &
restarted=$!
pids+=("$restarted")
for _ in $(seq 100); do
  curl -sf "http://127.0.0.1:$web_port/api/state" >/dev/null 2>&1 && break
  sleep 0.1
done
curl -s "http://127.0.0.1:$web_port/api/state" >"$work/state4.json"
grep -q '"name":"lantern-rules"' "$work/state4.json" || fail "the engagement's own skill was not loaded"
grep -q 'README.md skipped' "$work/err4.txt" && fail "the skills README was taken for a skill"
grep -q '"name":"README"' "$work/state4.json" && fail "the skills README is listed as a skill"
grep -q 'No brute force on 10.10.11.43' "$work/state4.json" || fail "the skills are served without their guide"
grep -q '"save":"[^"]*paraclet.save"' "$work/state4.json" || fail "the state does not say where the engagement folder is"
curl -s -X POST -H 'X-Paraclet: analyze' "http://127.0.0.1:$web_port/api/analyze" >/dev/null
for _ in $(seq 100); do
  grep -q "# 7. Earlier runs" "$work/out4.txt" 2>/dev/null && break
  sleep 0.1
done
kill -TERM "$restarted" 2>/dev/null || true
wait "$restarted" || true
grep -q "run 2 starts (tmux was restarted)" "$work/err4.txt" || { cat "$work/err4.txt" >&2; fail "no new run after the tmux restart"; }
[[ -s "$save/runs/002/run.json" ]] || fail "run 002 missing"
grep -q '"digest":"Run 1, ' "$save/runs/001/run.json" || fail "run 1 has no digest"
grep -q "# 7. Earlier runs of this engagement" "$work/out4.txt" || fail "the model is not told about the earlier run"
grep -q "## Run 1, " "$work/out4.txt" || fail "run 1 missing from the earlier runs"
grep -q "# 8. Your notes" "$work/out4.txt" || fail "the analyses do not read the brain"
grep -q '\[\[hosts/10.10.11.42\]\]' "$work/out4.txt" || fail "the brain index is missing from the context"
# With a model at hand, the earlier run gets its recap.
"$bin" -c "$work/config.toml" -S "$sock" --no-web --save "$save" >/dev/null 2>"$work/err5.txt" &
recap=$!
pids+=("$recap")
for _ in $(seq 100); do
  grep -q "recap of run 1 written" "$work/err5.txt" 2>/dev/null && break
  sleep 0.1
done
kill -TERM "$recap" 2>/dev/null || true
wait "$recap" || true
grep -q "recap of run 1 written" "$work/err5.txt" || { cat "$work/err5.txt" >&2; fail "no recap for run 1"; }
grep -q '"recap":"[^"]' "$save/runs/001/run.json" || fail "the recap was not saved"
pass "tmux restarted: a new run, the earlier one summed up, the engagement's own skills read"

echo "end-to-end scenario passed"
