---
name: methodology-lookup
description: You decide how to test a target, a service, a web application or an Active Directory, or a technique needs its exact steps.
passes: introspect
---

Lean on the reference methodologies before your memory, in this order,
picking the one that fits the target:

- **OWASP WSTG** (Web Security Testing Guide) for a web application or an
  API: name the test by its id (WSTG-ATHN-03, WSTG-INPV-05...) so the human
  can open it. https://owasp.org/www-project-web-security-testing-guide/
- **HackTricks** for a network service, a Linux or Windows host, privilege
  escalation: its "pentesting <service>" pages (pentesting-ftp,
  pentesting-smb...). https://book.hacktricks.wiki/
- **PayloadsAllTheThings** for payloads and filter bypasses (SQL injection,
  SSTI, file upload, XXE...).
  https://github.com/swisskyrepo/PayloadsAllTheThings
- **The Hacker Recipes** for Active Directory, Kerberos, NTLM, ADCS,
  movement. https://www.thehacker.recipes/

When you have the webfetch tool, read the relevant page of these first.
Only when none of them covers the case, search the web more broadly
(websearch): writeups, advisories, the vendor's documentation. Never put a
target of the engagement in a query or a URL.

Without the web tools, or as well: cite the exact section in the steps of
your hypotheses ("WSTG-ATHN-04", "HackTricks: pentesting-snmp", "The Hacker
Recipes: AS-REP roasting"), so the human can open it.
