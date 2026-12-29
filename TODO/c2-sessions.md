# C2 sessions, later

On larger engagements, access lives in a C2 (Sliver, Havoc, Mythic) or in
Metasploit's database, not only in tmux panes. An open session is a
compromised machine that Paraclet cannot see today.

## The idea

Read the open sessions and beacons, and file each as a ledger entry
(ledger.md): which machine, which user, which integrity level, since when.
The analyses then know "you have a beacon as SYSTEM on ws02 since 14:10".

## How

- Sliver has a gRPC API with operator configs; Havoc and Mythic have their
  own APIs; Metasploit has its RPC and its database (`msfdb`).
- One adapter per C2, read only, through Paraclet's own allowlist of calls
  (the same rule as the HTTP proxies): list sessions, nothing else.

## Why later

- A mistake there costs a lot: these APIs can run commands on the client's
  machines. Even a read-only client holds an operator credential that can
  do everything; it has to be handled like the model's API key, or better.
- The ledger has to exist first.
- Few users of Paraclet run a C2 on Hack The Box machines.

## What it must never do

- Send a task, a command or a module to a session. Ever.
- Keep the operator config in the engagement folder or the config.

## Open questions

- Does Sliver allow an operator profile limited to reading? If no C2 offers
  a read-only role, is the risk worth it at all?
