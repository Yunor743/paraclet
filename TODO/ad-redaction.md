# Redaction for Active Directory secrets

An Active Directory engagement fills the terminal with secrets the
redactor does not all know yet. This comes before any AD integration
(BloodHound, the ledger): those secrets already pass through today.

## What is already masked

`src/redact.blood` has built-in patterns for NTLM pairs (`LM:NT`, as in
secretsdump lines), NetNTLMv1 and NetNTLMv2 (Responder captures), pass the
hash on a command line (`-H`, `-hashes`, `--hashes`), Unix hashes,
impacket targets with a password (`DOM/user:pass@host`), `user%pass` for
SMB tools, `-p`/`--password` flags, JWTs and bearer tokens.

## What is missing

- **Kerberos hashes**: `$krb5tgs$23$*user$REALM$spn*$...` (Kerberoasting),
  `$krb5asrep$23$user@REALM:...` (AS-REP roasting), `$krb5pa$...`. They are
  crackable offline: as sensitive as a password.
- **Tickets in base64**: Rubeus prints `.kirbi` tickets as long base64
  blocks (`doIF...`), impacket writes `.ccache` files and `describeTicket`
  prints their content. A ticket is a live credential until it expires.
- **A lone NT hash** where the context says it is one: `nxc smb ... --sam`
  or `--ntds` output, `secretsdump` with only the NT part, mimikatz's
  `NTLM : 8846f7eaee8fb117ad06bdd830b7586c`. A bare 32 hex characters is too
  common to mask everywhere (MD5 sums, ids), so the pattern needs the
  context: a label (`NTLM`, `NT:`), a known line shape (`user:rid:lm:nt:::`).
- **AES keys**: `aes256-cts-hmac-sha1-96:...` lines from secretsdump.
- **DPAPI and LSA secrets**: `dpapi_machinekey:0x...`, `$MACHINE.ACC:...`,
  `DefaultPassword` from LSA dumps.
- **`description` and `info` attributes**: admins often write passwords
  there (`description: Temp pass Summer2024!`), and ldapsearch,
  `nxc ldap --users`, `GetADUsers.py`, enum4linux print them. Masking the
  whole value of those attributes when it looks like a password is safer
  than guessing.
- **GPP passwords**: `cpassword="..."` in `Groups.xml` (and the cleartext
  `gpp-decrypt` prints next to it).
- **LAPS and gMSA**: `ms-Mcs-AdmPwd`, `msLAPS-Password`, gMSA blobs and the
  NT hash tools derive from them.

## How

- Each one is a `Builtin` pattern in `src/redact.blood`, with the named
  group `s` for the part to mask, like the existing ones.
- Tests in `redact_tests.blood` with real-looking samples from each tool
  (and false positives that must stay: an MD5 sum in `md5sum` output, a
  git commit id).
- The placeholder keeps the kind (`<SECRET_3>` today); maybe a hint of what
  it was (`<NT_HASH_3>`, `<TGS_3>`) so the model still understands the step
  ("crack the TGS") without seeing it.

## Why it matters beyond the model

The engagement folder, the journal and the git history keep what was
redacted before the disk. A secret the redactor misses is in the history
for good (a commit keeps what a later edit removes).

## Open questions

- A hint in the placeholder helps the model, but tells a reader of the
  journal what kind of secret it was: acceptable?
