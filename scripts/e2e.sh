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
# cannot grow), output thrown away.
mkfifo "$work/stdin"
sleep 600 >"$work/stdin" &
pids+=($!)
# CI runners have no usable TERM (unset or "dumb"), and tmux refuses to attach
# to such a terminal: the simulated human always gets a real one.
TERM=xterm-256color script -qfec "stty cols 160 rows 40; tmux -S '$sock' attach -t recon" /dev/null <"$work/stdin" >/dev/null 2>&1 &
pids+=($!)

cat >"$work/engagement.md" <<'EOF'
# Engagement: Lantern
Scope: 10.10.11.42 only.
EOF
cat >"$work/config.toml" <<EOF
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
pass "check"

# 2. Paraclet watching.
"$bin" -c "$work/config.toml" -S "$sock" --journal "$work/run.jsonl" --save "$work/paraclet.save" >"$work/out.txt" 2>"$work/err.txt" &
paraclet=$!
pids+=("$paraclet")

for _ in $(seq 100); do
  curl -sf "http://127.0.0.1:$web_port/api/state" >"$work/state.json" 2>/dev/null && break
  sleep 0.1
done
[[ -s "$work/state.json" ]] || fail "the web UI does not answer"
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

grep -q 'hunter2' "$work/run.jsonl" && fail "a secret leaked into the context that was sent"
grep -q 'DB_PASSWORD=<SECRET_1>' "$work/run.jsonl" || fail "secret not replaced by its placeholder"
pass "redaction of the context that was sent"

kill -TERM "$paraclet"
for _ in $(seq 50); do
  kill -0 "$paraclet" 2>/dev/null || break
  sleep 0.1
done
kill -0 "$paraclet" 2>/dev/null && fail "Paraclet does not stop on SIGTERM"
wait "$paraclet" || true
if tmux -S "$sock" list-clients -F '#{client_control_mode}' | grep -q 1; then fail "a control client is still attached"; fi
pass "clean stop on SIGTERM, control clients detached"

# The session file: written as it went, private, and resumed by the next run.
[[ -s "$work/paraclet.save" ]] || fail "no session file"
[[ "$(stat -c %a "$work/paraclet.save")" == 600 ]] || fail "the session file is readable by others"
grep -q '"title":"vsftpd 3.0.3 exposed"' "$work/paraclet.save" || fail "finding missing from the session file"
grep -q hunter2 "$work/paraclet.save" && fail "a secret was written to the session file"
grep -q 'DB_PASSWORD=<SECRET_1>' "$work/paraclet.save" || fail "the command history is missing from the session file"
"$bin" -c "$work/config.toml" -S "$sock" --no-web --save "$work/paraclet.save" >"$work/out2.txt" 2>"$work/err2.txt" &
resumed=$!
pids+=("$resumed")
for _ in $(seq 50); do
  grep -q "resuming the session" "$work/err2.txt" 2>/dev/null && break
  sleep 0.1
done
kill -TERM "$resumed" 2>/dev/null || true
wait "$resumed" || true
grep -q "resuming the session saved in $work/paraclet.save: 1 finding" "$work/err2.txt" || { cat "$work/err2.txt" >&2; fail "the session was not resumed"; }
grep -q "~ \\[medium\\] vsftpd 3.0.3 exposed" "$work/out2.txt" || fail "resumed finding not printed"
printf 'not a session' >"$work/bad.save"
if "$bin" -c "$work/config.toml" -S "$sock" --no-web --save "$work/bad.save" >/dev/null 2>"$work/err3.txt"; then fail "an unreadable session file was accepted"; fi
[[ "$(cat "$work/bad.save")" == "not a session" ]] || fail "an unreadable session file was overwritten"
grep -q "move it away" "$work/err3.txt" || fail "no advice for an unreadable session file"
pass "session saved as it goes, resumed, and never overwritten when unreadable"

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

echo "end-to-end scenario passed"
