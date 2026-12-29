# The files the human's tools already write

Many tools leave structured output on disk, better than what Paraclet can
read off the screen. Reading those files needs no network, no token and no
integration with a running tool.

## The idea

Watch a few known files (or a folder the human names) and turn them into
what Paraclet already knows how to use: findings, ledger entries, context
for the analyses.

## Which files

- **hashcat and john potfiles** (`~/.local/share/hashcat/hashcat.potfile`,
  `~/.john/john.pot`): a line appears when a hash is cracked. Paraclet
  matches it to the hash it saw earlier (it knows where it came from: the
  Kerberoast of `svc_sql`, the secretsdump of ws01), adds the account to the
  ledger and says what to do with it. A crack often lands while the human
  is busy elsewhere: this is exactly when a word from Paraclet helps.
- **`nmap -oX`** (and `-oA`): exact services, versions, scripts' output,
  for every host, instead of reading a scrolled screen. Better input for
  the CVE lookups and the Engagement map.
- **`certipy find -json`**: ADCS templates, CAs and the ESC weaknesses
  certipy found, without BloodHound.
- **`nxc` logs and its database** (`~/.nxc/workspaces/*`): every host and
  credential nxc saw.
- **SharpHound or bloodhound-python zips**: plain facts without BloodHound
  running (kerberoastable users, delegations, admins), but not the paths:
  computing the graph in Blood would redo what BloodHound does.
- **ffuf, feroxbuster, gobuster output** (`-o` JSON): the endpoints found,
  for the web side.

## How

- A `[files]` section: which kinds are on, and the paths (the defaults
  above, or the engagement's workspace).
- A file watcher in the main loop's way (a check every few seconds, by
  size and modification time, like the engagement file), reading only what
  was appended.
- One small parser per format, with tests on real files.
- What a file says is redacted before it goes anywhere (a potfile holds
  cleartext passwords: the ledger says "cracked", never the value).
- Hosts out of scope are ignored, as everywhere.

## What it must never do

- Write to those files, or move them.
- Read outside the paths configured: a path from the engagement file or
  the config, never one the model chose.

## Order

1. The potfile: small, and the most useful moment.
2. `nmap -oX`.
3. `certipy find -json`.
4. The rest on demand.

## Open questions

- Should Paraclet find the files itself (the workspace's tree, recent
  files), or only read paths given to it? Safer: only paths given.
