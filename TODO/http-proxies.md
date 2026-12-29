# HTTP proxies: the web side of the engagement

Today Paraclet only sees the terminal. On a web target most of the work
happens in a proxy (Burp, Caido, ZAP...): requests replayed, parameters
fuzzed, issues raised by a scanner. The analyses miss all of it.

## The idea

Read the proxy's traffic and the issues it found, so the advice sees the
web side too: "you sent 40 requests to `/api/user?id=`, the responses
differ in length for ids 1 to 3: an IDOR is worth checking", or "Burp
flagged a reflected parameter on `/search` that you never came back to".

What Paraclet needs from a proxy is narrow, and the same for all of them.
So the first connector is built on one **HTTP source**, and each proxy is
only an adapter to it.

## The HTTP source

Two kinds of records:

- **an exchange**: host, method, path, query, status, request and response
  headers, a cut of the bodies, when, and the proxy's tool it came through
  (proxy, repeater, intruder, scanner);
- **an issue**: title, severity, URL, evidence, the tool's confidence.

Everything below is written once, for every proxy.

### Read only, through Paraclet's own allowlist

Paraclet keeps, per connector, the list of tools or API calls it may use,
by name, and refuses the rest, whatever the server offers and even when
the server has a read-only mode of its own. The same idea as the tmux
allowlist: the guarantee lives in Paraclet's code, not in a setting of
somebody else's tool. No request sent from Paraclet, no scan started, no
setting changed.

A new invariant in AGENTS.md: *a connector only reads, through its
allowlist*.

### Redaction

Secrets are masked like the terminal's before anything reaches the model
or the disk: cookies, `Authorization` and other credential headers, and
the bodies too, since JWTs, session tokens and API keys pass there. The
redactor's patterns (`jwt`, `bearer`, `api_key`...) already cover a good
part; headers need a rule of their own (mask the value of a known list of
header names).

### Scope

The engagement scope is the filter: traffic to hosts out of scope is
ignored, and never stored. A proxy sees everything the browser does
(telemetry, CDNs, other tabs), so this filter matters more here than in
the terminal.

### Volume

A proxy history holds thousands of requests; sending them as they are
would drown the context. Group them by endpoint (method and path with the
variable parts folded: `/api/user/{id}`), and keep what is new or stands
out:

- a host or an endpoint seen for the first time;
- 5xx errors, stack traces in a response;
- redirects to a login page, 401 and 403 that change with a parameter;
- a parameter reflected in the response;
- responses whose length varies with one parameter.

Bodies are cut (a few hundred bytes around what matters). The grouped view
is what goes to the model; the details stay on disk for the brain's tools.

### Where it enters Paraclet

- A new section of the analysis message, "Web traffic since the last
  analysis", with the grouped view, inside the existing budget.
- Issues raised by the proxy become findings like the CVE lookups do, with
  the proxy as their source, so the human rules them true or false like the
  others.
- A brain tool to search the stored exchanges, like the session search.

### Tests

A fake server per adapter in the end-to-end scenario, answering like the
real one, with secrets in headers and bodies to check the redaction, and
hosts out of scope to check the filter.

## MCP or the proxy's own API

MCP is made for agents that act: dozens of tools, many of which send
traffic. Paraclet only reads. Where a proxy has a stable API of its own,
reading it is simpler, easier to test and less exposed to a tool renamed
in a new version. MCP is worth it where it is the official way in.

## Order

1. Burp, on the HTTP source.
2. The HAR import: it works with every tool and is the tests' format.
3. Caido, if the users are on Hack The Box and bug bounty.
4. ZAP and Open Suite only when someone asks.

## Burp MCP

[Burp MCP](https://portswigger.net/burp/documentation/desktop/tools/burp-mcp)
is built into Burp Suite Professional; an older open-source extension,
[PortSwigger/mcp-server](https://github.com/PortSwigger/mcp-server), does
the same and listens on `127.0.0.1:9876` by default (Streamable HTTP at
`/mcp`, legacy SSE at the root; no token). Burp is the tool of client
engagements, so it comes first.

- Read the proxy history and the issues Burp found.
- The extension asks in Burp for approval before reading the proxy
  history. Reading it on a schedule needs its auto-approval: to document,
  with what it means (any MCP client on the machine could then read it).
- Its tools are not listed in its README: read
  `src/main/kotlin/net/portswigger/mcp/tools/Tools.kt` to build the
  allowlist. Some send requests, and the config-editing ones sit behind a
  checkbox of their own.
- Paraclet speaks plain HTTP to `127.0.0.1`: no TLS needed (invariant: no
  Blood TLS).

## HAR import

Burp, ZAP, Caido, mitmproxy and the browsers' developer tools all export
HAR files. Watching a folder of exports (`[http] har_dir`) works with all of
them, offline, with no token and no API to follow. Less live than a
connector (the human exports when they want), but a cheap fallback, the
only way in for a browser-only workflow, and a good format for the tests.

## Caido

[Caido](https://caido.io/) is much used in bug bounty and CTFs.

- No official MCP server found (`caido/mcp-server` answers 404). A
  community one, [c0tton-fluff/caido-mcp-server](https://github.com/c0tton-fluff/caido-mcp-server)
  (Go, MIT, stdio), has a server-side `--read-only` mode and masks
  credential headers by default; it exposes 86 tools, many of which act
  (sending requests, races on raw sockets, tamper rules).
- Its access token comes from the Caido GUI and expires after about seven
  days: tiresome over a long engagement.
- Probably better: read Caido's own GraphQL API, which that server wraps,
  rather than depend on a third-party project.
- Move it before Burp if most users are on Hack The Box and bug bounty
  rather than client engagements.

## ZAP

No official ZAP MCP server found, and none is needed: ZAP has a stable REST
API with a key. ZAP is mostly used for automated scans in CI, little as an
interactive proxy: only on demand.

## Open Suite

[Open Suite](https://github.com/open-web-security/open-suite) is a
Burp-like suite in Java (AGPL-3.0, ZAP's scanner inside) with a built-in MCP
("Agents": a token per agent, a pause switch, a record of the calls). Its
tools and how active the project stays are not known yet: watch it, don't
integrate it now.

## Open questions

- Should the grouped web view trigger analyses on its own (a burst of 500
  errors), or only ride along with the terminal's triggers?
- How long to keep exchanges on disk: they hold the client's data, even
  redacted.
