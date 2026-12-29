# BloodHound CE: attack paths in Active Directory

BloodHound fits Paraclet better than a proxy does: it holds an analysis
already made (the attack paths in the domain), not traffic, and reading it
touches no target, since the data was collected already. Paraclet knows
from the terminal what was just obtained; together they give "you just got
`svc_sql`: it has GenericWrite on `IT-Admins`, which has a path to Domain
Admins in 3 hops".

Depends on the ledger (ledger.md) for the "just obtained" part, and on the
AD redaction (ad-redaction.md).

## What BloodHound CE offers

[BloodHound CE](https://github.com/SpecterOps/BloodHound) (SpecterOps,
Apache-2.0) listens on `127.0.0.1:8080` by default (its docker-compose binds
only to localhost).

- **Cypher**: `POST /api/v2/graphs/cypher` with
  `{"query": "...", "include_properties": true}` runs a query against the
  graph. The API does not restrict it to reads: a query can write.
- **Attack path findings**: listed in the API reference (to verify).
- **Auth**, two ways:
  - a JWT (`Authorization: Bearer ...`) that expires after 8 hours: not
    fit for a long engagement;
  - a token id and key that do not expire, every request signed: headers
    `Authorization: bhesignature <token id>`, `RequestDate` (RFC 3339) and
    `Signature`, an HMAC-SHA256 chain keyed with the token key over the
    method and URI, then the date cut to the hour, then the body, in
    base64.

## Not through an MCP server

- [MorDavid/BloodHound-MCP-AI](https://github.com/MorDavid/BloodHound-MCP-AI)
  (Python, stdio) talks to Neo4j directly, the legacy BloodHound, not CE.
  About 80 fixed queries, good ones, but also `query_bloodhound`, which
  runs any Cypher, writes included.
- [mwnickerson/bloodhound_mcp](https://github.com/mwnickerson/bloodhound_mcp)
  (Python, GPL-3.0, stdio) uses the CE API, which is better, but also runs
  any Cypher, uploads files and creates nodes.

Paraclet calls the API itself.

## How it would work

### No Cypher from the model

Paraclet ships its own fixed queries, with parameters (a principal, a
domain), and only sends those. Nothing to check for being read-only: no
other query can leave. A token with a read-only role on top.

The first set:

- shortest path from X to tier zero (Domain Admins, DCs, Enterprise
  Admins);
- what X controls directly (outbound control: GenericAll, GenericWrite,
  WriteDacl, ForceChangePassword, AddMember...);
- the groups X belongs to, nested;
- where X is admin, where X can RDP or PSRemote;
- kerberoastable and AS-REP roastable accounts;
- unconstrained, constrained and resource-based delegations;
- vulnerable ADCS templates (ESC1 to ESC8) and who can enroll.

MorDavid's fixed queries are a good starting list.

### Triggered by what was obtained

When a new principal enters the ledger, its queries run in the
background (the intel worker's way: their own task, never in the
analyses' way), and the answer goes with the next analysis as a short
section: "svc_sql: GenericWrite on IT-Admins; IT-Admins -> AdminTo ->
dc01". The brain gets a tool, `bloodhound_paths(from)`, limited to the same
queries, for the introspection.

### Owned stays in Paraclet

Marking a node owned in BloodHound is a write, and the human's call. The
ledger is Paraclet's list of owned principals; the web UI may suggest
"mark svc_sql owned in BloodHound" for the human to do.

### Signing

HMAC-SHA256: check whether Blood's standard library has it. Otherwise
`openssl dgst -sha256 -mac HMAC` as a subprocess, like curl and git, with
the key on its standard input (invariant: a key never in argv). The token
key is a secret like the model's API key: never in the config, read from
the environment or a file.

## Confidentiality

An AD export is the client's whole directory: names, groups, machines,
often passwords in descriptions.

- Off by default (`[bloodhound] enabled = false`).
- A clear warning at start when the model is not local.
- Only the paths and the names that matter are sent, never a dump of
  nodes; properties left out unless one query needs one.
- Redacted like the rest (descriptions especially).

## Tests

A fake BloodHound API in the end-to-end scenario that checks the
signature, answers the fixed queries, and refuses anything else.

## Open questions

- Several domains, trusts: one BloodHound per engagement, or a domain
  filter from the engagement file's scope?
- Should a path found become a finding ("path from svc_sql to Domain
  Admins"), for the human to rule on?
