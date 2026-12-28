#!/usr/bin/env bash
# Scénario de bout en bout : Paraclet contre un vrai serveur tmux isolé, un
# client humain simulé et un faux modèle.
#
#   scripts/e2e.sh [chemin/vers/paraclet]
#
# Rien ne touche le serveur tmux de l'utilisateur : le serveur de test écoute
# sur un socket dans un dossier temporaire. Chaque processus lancé est suivi
# par son PID et arrêté à la sortie. Nécessite tmux, script (util-linux),
# socat, curl et bash.
set -euo pipefail

root=$(cd "$(dirname "$0")/.." && pwd)
bin=$(readlink -f "${1:-$root/paraclet}")
[[ -x "$bin" ]] || { echo "binaire introuvable : $bin (construire avec blood build -o paraclet)" >&2; exit 2; }
for tool in tmux script socat curl; do
  command -v "$tool" >/dev/null || { echo "outil manquant : $tool" >&2; exit 2; }
done

work=$(mktemp -d "${TMPDIR:-/tmp}/paraclet-e2e.XXXXXX")
sock="$work/tmux.sock"
pids=()
cleanup() {
  for pid in "${pids[@]}"; do kill "$pid" 2>/dev/null || true; done
  sleep 0.3
  for pid in "${pids[@]}"; do kill -9 "$pid" 2>/dev/null || true; done
  tmux -S "$sock" kill-server 2>/dev/null || true
  if [[ -n "${KEEP:-}" ]]; then echo "dossier conservé : $work" >&2; else rm -rf "$work"; fi
}
trap cleanup EXIT

fail() { echo "ÉCHEC : $*" >&2; echo "--- sortie standard"; cat "$work/out.txt" >&2 || true; echo "--- erreurs"; cat "$work/err.txt" >&2 || true; exit 1; }
pass() { echo "ok  $*"; }
free_port() { echo $(( 20000 + RANDOM % 20000 )); }

llm_port=$(free_port)
web_port=$(free_port)

# Shell de test : marques OSC 133 dans le prompt, comme le recommande la doc.
shell="env -i HOME=$work TERM=screen PATH=$PATH PS1='\e]133;A\a\u@lab\$ \e]133;B\a' PS0='\e]133;C\a' PROMPT_COMMAND='printf \"\e]133;D;%s\a\" \"\$?\"' bash --norc --noprofile"
tmux -S "$sock" -f /dev/null new-session -d -s recon -x 120 -y 30 "$shell"
tmux -S "$sock" set -g default-command "$shell"
tmux -S "$sock" new-window -d -t recon -n web

# Faux modèle.
"$root/scripts/mock-llm.sh" "$llm_port" 2>"$work/mock.log" &
pids+=($!)

# Client humain : un pty, une entrée en tube jamais alimentée (aucune
# croissance mémoire possible), sortie jetée.
mkfifo "$work/stdin"
sleep 600 >"$work/stdin" &
pids+=($!)
script -qfec "stty cols 160 rows 40; tmux -S '$sock' attach -t recon" /dev/null <"$work/stdin" >/dev/null 2>&1 &
pids+=($!)

cat >"$work/engagement.md" <<'EOF'
# Engagement : Lantern
Scope : 10.10.11.42 uniquement.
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
  [[ -n "$(tmux -S "$sock" list-clients -F '#{client_control_mode}' 2>/dev/null | grep 0)" ]] && break
  sleep 0.1
done

# 1. Diagnostic.
"$bin" check -c "$work/config.toml" -S "$sock" >"$work/check.txt" 2>&1 || fail "check : $(cat "$work/check.txt")"
pass "check"

# 2. Paraclet en veille.
"$bin" -c "$work/config.toml" -S "$sock" --journal "$work/run.jsonl" >"$work/out.txt" 2>"$work/err.txt" &
paraclet=$!
pids+=($paraclet)

for _ in $(seq 100); do
  curl -sf "http://127.0.0.1:$web_port/api/state" >"$work/state.json" 2>/dev/null && break
  sleep 0.1
done
[[ -s "$work/state.json" ]] || fail "l'interface web ne répond pas"
pass "interface web joignable"

tmux -S "$sock" send-keys -t recon:0 'echo "21/tcp open ftp vsftpd 3.0.3"; export DB_PASSWORD=hunter2' Enter
for _ in $(seq 150); do
  grep -q "vsftpd 3.0.3 exposé" "$work/out.txt" 2>/dev/null && break
  sleep 0.1
done
grep -q "paraclet · " "$work/out.txt" || fail "aucune analyse affichée"
grep -q "PROCHAINES ÉTAPES" "$work/out.txt" || fail "conseil non affiché"
grep -q "+ \[moyenne\] vsftpd 3.0.3 exposé" "$work/out.txt" || fail "constat non affiché"
grep -q '```paraclet' "$work/out.txt" && fail "le bloc de données ne doit pas s'afficher"
pass "analyse streamée et constat sur la sortie standard"

# L'état est republié au plus toutes les 250 ms.
for _ in $(seq 30); do
  curl -s "http://127.0.0.1:$web_port/api/state" >"$work/state.json"
  grep -q '"title":"vsftpd 3.0.3 exposé"' "$work/state.json" && break
  sleep 0.1
done
grep -q '"title":"vsftpd 3.0.3 exposé"' "$work/state.json" || { cat "$work/state.json" >&2; fail "constat absent de /api/state"; }
grep -q '"phase":"énum"' "$work/state.json" || fail "phase absente"
pass "constat publié dans /api/state"

code=$(curl -s -o /dev/null -w '%{http_code}' -H "Host: evil.example:$web_port" "http://127.0.0.1:$web_port/api/state")
[[ "$code" == 421 ]] || fail "Host étranger accepté ($code)"
code=$(curl -s -o /dev/null -w '%{http_code}' -X POST "http://127.0.0.1:$web_port/api/analyze")
[[ "$code" == 403 ]] || fail "POST sans en-tête accepté ($code)"
pass "protections DNS rebinding et CSRF"

before=$(grep -c '"type":"analysis"' "$work/run.jsonl" || true)
curl -s -X POST -H 'X-Paraclet: analyze' "http://127.0.0.1:$web_port/api/analyze" >/dev/null
for _ in $(seq 100); do
  after=$(grep -c '"type":"analysis"' "$work/run.jsonl" || true)
  (( after > before )) && break
  sleep 0.1
done
(( after > before )) || fail "l'analyse demandée depuis l'interface n'a pas eu lieu"
grep -q '"trigger":"manual"' "$work/run.jsonl" || fail "déclencheur manuel absent du journal"
pass "analyse manuelle depuis l'interface"

grep -q 'hunter2' "$work/run.jsonl" && fail "un secret a fuité dans le contexte envoyé"
grep -q 'DB_PASSWORD=<SECRET_1>' "$work/run.jsonl" || fail "secret non remplacé par son placeholder"
pass "redaction du contexte envoyé"

kill -TERM "$paraclet"
for _ in $(seq 50); do
  kill -0 "$paraclet" 2>/dev/null || break
  sleep 0.1
done
kill -0 "$paraclet" 2>/dev/null && fail "Paraclet ne s'arrête pas sur SIGTERM"
wait "$paraclet" || true
[[ -z "$(tmux -S "$sock" list-clients -F '#{client_control_mode}' | grep 1)" ]] || fail "client de contrôle resté attaché"
pass "arrêt propre sur SIGTERM, clients de contrôle détachés"

# Une commande tapée pendant l'observation : ses marques OSC 133 sont vues.
"$bin" state -S "$sock" --settle 2 >"$work/state.txt" 2>&1 &
state_pid=$!
pids+=($state_pid)
sleep 0.7
tmux -S "$sock" send-keys -t recon:0 'id' Enter
wait "$state_pid" || fail "state"
grep -q "\[regardé\]" "$work/state.txt" || fail "state : pane regardé absent"
grep -q "osc133" "$work/state.txt" || fail "state : OSC 133 non détecté"
pass "commande state"

"$bin" prompt -S "$sock" -c "$work/config.toml" --settle 0.5 >"$work/prompt.txt" 2>/dev/null || fail "prompt"
grep -q "# 2. Terminal regardé" "$work/prompt.txt" || fail "prompt : section focus absente"
grep -q "hunter2" "$work/prompt.txt" && fail "prompt : secret visible"
pass "commande prompt"

echo "scénario de bout en bout réussi"
