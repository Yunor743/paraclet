// Paraclet: the Engagement view, a radial map of the engagement.
//
// The mission sits in the centre, with its phase. Around it, a ring of
// sectors: the targets (hosts, those of the scope included, explored or
// not), or the kinds of findings. Each sector grows strips outwards (the
// services of a target, the sub-kinds of a kind), and each dot on a strip
// is a finding. Lines through the middle join findings that belong
// together: a hypothesis and what it rests on, one CVE on two hosts, or
// (grouped by kind) findings on the same target, which shows the chains.
//
// Built from /api/state only, drawn on a canvas, every label set as text.
// Loaded after app.js, whose helpers (h, $, fill, ui, show...) it uses.
"use strict";

// The kinds, and their sub-kinds, in the order of an engagement.
const KINDS = [
  ["recon", "Recon", ["hosts & ports", "versions", "dns & subdomains", "other"]],
  ["network", "Network services", ["ftp", "ssh", "smb", "rdp & winrm", "databases", "mail", "snmp & others"]],
  ["web", "Web", ["injection", "xss", "access control", "files & paths", "ssrf", "auth & sessions", "cms & config"]],
  ["vulns", "Vulnerabilities", ["known exploited", "critical cves", "other cves"]],
  ["creds", "Credentials", ["passwords", "hashes", "keys & tokens", "accounts"]],
  ["ad", "Active Directory", ["kerberos", "ldap & users", "adcs", "acl & delegation"]],
  ["privesc", "Privilege escalation", ["linux", "windows", "containers"]],
  ["lateral", "Lateral movement", ["pivots & tunnels", "remote execution"]],
  ["goals", "Objectives", ["flags", "sensitive data"]],
];

const PORTS = {
  21: "ftp", 22: "ssh", 23: "telnet", 25: "smtp", 53: "dns", 80: "http", 88: "kerberos", 110: "pop3",
  111: "rpcbind", 135: "msrpc", 139: "netbios", 143: "imap", 161: "snmp", 389: "ldap", 443: "https",
  445: "smb", 465: "smtps", 587: "smtp", 636: "ldaps", 993: "imaps", 1433: "mssql", 1521: "oracle",
  2049: "nfs", 3000: "http", 3268: "ldap-gc", 3306: "mysql", 3389: "rdp", 5000: "http", 5432: "postgres",
  5900: "vnc", 5985: "winrm", 5986: "winrm", 6379: "redis", 8000: "http", 8080: "http", 8443: "https",
  9200: "elastic", 27017: "mongodb",
};

const mission = {
  canvas: null, ctx: null, w: 0, h: 0,
  group: "targets",
  // Layers: hypotheses on, false positives (and AI closes) off.
  show: { hypothesis: true, dismissed: false },
  focus: null,          // the sector opened full circle, by key
  hover: null,          // { kind: "dot"|"strip"|"sector"|"centre", ... }
  selected: null,
  model: null,
  key: "",
  frame: 0,
  // Motion: the camera (eased towards its goal), the clock, the pointer.
  cam: { x: 0, y: 0, s: 1 }, goal: { x: 0, y: 0, s: 1 },
  now: 0, last: 0, introAt: 0, intro: 0, spin: 0, reduce: false,
  pointer: { x: -1, y: -1 }, drag: null, moved: false,
  labels: [],
};

// --- reading the state ---------------------------------------------------------------

const IPV4 = /\b(?:25[0-5]|2[0-4]\d|1?\d?\d)(?:\.(?:25[0-5]|2[0-4]\d|1?\d?\d)){3}(?:\/\d{1,2})?\b/g;
const DOMAIN = /\b(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,24}\b/gi;
const NOT_TLDS = new Set(["md", "txt", "py", "sh", "json", "toml", "yaml", "yml", "conf", "log", "php", "js", "html", "zip", "bak", "xml", "ps1", "exe", "dll"]);

function ipNum(ip) {
  return ip.split(".").reduce((a, b) => a * 256 + Number(b), 0);
}

function inCidr(ip, cidr) {
  const [net, bits] = cidr.split("/");
  const n = Number(bits);
  if (!/^\d+(\.\d+){3}$/.test(ip) || Number.isNaN(n)) return false;
  const size = 2 ** (32 - n);
  return Math.floor(ipNum(ip) / size) === Math.floor(ipNum(net) / size);
}

// The scope comes read by Paraclet (src/scope.blood): hosts and ranges in or
// out, the names of one machine (cap.htb = 10.129.12.218), and the addresses
// a machine left (10.129.12.180 -> 10.129.12.218).
function scopeFrom(s) {
  const sc = s.scope || {};
  return { inside: sc.inside || [], outside: sc.outside || [], aliases: sc.aliases || [], moved: sc.moved || [] };
}

// The name a machine goes by: an address it left gives the one it has now,
// then the first of its names. One machine, one sector.
function canonical(host, scope) {
  let h = String(host || "").toLowerCase();
  for (let i = 0; i < 4; i++) {
    const m = scope.moved.find((x) => x[0] === h);
    if (!m) break;
    h = m[1];
  }
  const g = scope.aliases.find((x) => x.includes(h));
  return g ? g[0] : h;
}

// Every name of a machine, the one it goes by first.
function namesOf(key, scope) {
  const out = [key];
  for (const g of scope.aliases) if (g.includes(key)) for (const n of g) if (!out.includes(n)) out.push(n);
  for (const m of scope.moved) if (canonical(m[0], scope) === key && !out.includes(m[0])) out.push(m[0]);
  return out;
}

function scopeOf(key, scope) {
  if (!key) return "none";
  const names = namesOf(key, scope);
  const match = (list) => list.some((x) => names.some((host) => (x.includes("/") ? inCidr(host, x) : x === host || host.endsWith(`.${x}`))));
  if (match(scope.outside)) return "out";
  if (match(scope.inside)) return "in";
  return scope.inside.length ? "unlisted" : "none";
}

// A sector's name: the machine's current names (not the addresses it left).
function machineLabel(key, scope) {
  const g = scope.aliases.find((x) => x.includes(key));
  return g ? g.join(" · ") : key;
}

// Where a finding is: its host, and the service on it.
function placeOf(f) {
  const t = String(f.target || "").trim();
  const text = `${f.title} ${f.evidence || ""}`;
  let host = "", service = "";
  let m = t.match(/^([a-z][a-z0-9+.-]*):\/\/(?:[^@/]*@)?(\[[^\]]+\]|[^/:?#]+)(?::(\d+))?/i);
  if (m) {
    host = m[2].toLowerCase();
    const scheme = m[1].toLowerCase();
    const port = m[3] || (scheme === "https" ? "443" : scheme === "http" ? "80" : "");
    service = port ? `${port}/${PORTS[port] || scheme}` : scheme;
  } else if ((m = t.match(/^([^@\s]+)@([^:\s/]+)(?::(\d+))?/))) {
    host = m[2].toLowerCase();
    service = m[3] ? `${m[3]}/${PORTS[m[3]] || "tcp"}` : "accounts";
  } else if ((m = t.match(/^(\[[^\]]+\]|[a-z0-9.-]+):(\d+)/i))) {
    host = m[1].toLowerCase();
    service = `${m[2]}/${PORTS[m[2]] || "tcp"}`;
  } else {
    const ip = t.match(IPV4) || text.match(IPV4);
    if (ip) host = ip[0].replace(/\/\d+$/, "");
    else {
      const d = [...t.matchAll(DOMAIN)].map((x) => x[0].toLowerCase()).find((x) => !NOT_TLDS.has(x.split(".").pop()));
      if (d) host = d;
    }
  }
  if (!service) {
    const p = text.match(/\b(\d{1,5})\/(tcp|udp)\b/i);
    if (p) service = `${p[1]}/${PORTS[p[1]] || p[2].toLowerCase()}`;
    else if (/\b(user|account|password|credential|login)\b/i.test(text)) service = "accounts";
    else service = "host";
  }
  return { host, service };
}

function sub(list, i) {
  return list[Math.min(i, list.length - 1)];
}

// The kind of a finding, and its sub-kind, from what it says.
function kindOf(f) {
  const t = `${f.title} ${f.target || ""} ${f.evidence || ""}`.toLowerCase();
  const k = (key) => KINDS.find((x) => x[0] === key)[2];
  if (/cve-\d{4}-\d+/.test(t)) {
    if (/cisa kev|known exploited/.test(t)) return ["vulns", "known exploited"];
    return ["vulns", f.severity === "critical" ? "critical cves" : "other cves"];
  }
  if (/flag\{|user\.txt|root\.txt|proof\.txt|\bflag\b/.test(t)) return ["goals", "flags"];
  if (/\b(pii|customer data|database dump|sensitive (data|file)|confidential|backup)\b/.test(t)) return ["goals", "sensitive data"];
  if (/kerberoast|as-?rep|kerberos|\btgt\b|\btgs\b|krbtgt/.test(t)) return ["ad", "kerberos"];
  if (/ad ?cs|certipy|esc\d|certificate template/.test(t)) return ["ad", "adcs"];
  if (/dcsync|genericall|writedacl|delegation|\bacl\b|bloodhound|gpo/.test(t)) return ["ad", "acl & delegation"];
  if (/domain controller|active directory|\bldap\b.*(user|bind)|samaccount|\bntds\b/.test(t)) return ["ad", "ldap & users"];
  if (/\bsuid\b|\bsudo\b|setuid|capabilit|\bcron\b|kernel exploit|linpeas|\bpkexec\b|polkit/.test(t)) return ["privesc", "linux"];
  if (/seimpersonate|potato|unquoted service|winpeas|alwaysinstallelevated|token privilege|\buac\b/.test(t)) return ["privesc", "windows"];
  if (/docker|container|kubernetes|\bk8s\b|lxd/.test(t)) return ["privesc", "containers"];
  if (/pivot|tunnel|chisel|ligolo|proxychains|port forward|socks/.test(t)) return ["lateral", "pivots & tunnels"];
  if (/psexec|wmiexec|evil-winrm|lateral|pass[- ]the[- ](hash|ticket)/.test(t)) return ["lateral", "remote execution"];
  if (/\b(ntlm|hash|md5|sha1|bcrypt|\$2[aby]\$|\$6\$)\b/.test(t)) return ["creds", "hashes"];
  if (/(private key|id_rsa|api[ _-]?key|token|jwt|secret key|bearer)/.test(t)) return ["creds", "keys & tokens"];
  if (/(password|passwd|credential|login successful|valid cred)/.test(t)) return ["creds", "passwords"];
  if (/\b(username|valid user|user list|account)\b/.test(t)) return ["creds", "accounts"];
  if (/sql ?i|sql injection|command injection|\brce\b|template injection|ssti|xxe|deserializ/.test(t)) return ["web", "injection"];
  if (/\bxss\b|cross[- ]site scripting/.test(t)) return ["web", "xss"];
  if (/\bidor\b|access control|unauthori[sz]ed|privilege.*web|admin panel|forbidden bypass/.test(t)) return ["web", "access control"];
  if (/\blfi\b|\brfi\b|path traversal|directory traversal|file upload|directory listing|\.git\b|backup file/.test(t)) return ["web", "files & paths"];
  if (/\bssrf\b/.test(t)) return ["web", "ssrf"];
  if (/session|cookie|jwt|oauth|\bauth(entication)?\b|csrf/.test(t) && /https?:|web|http/.test(t)) return ["web", "auth & sessions"];
  if (/wordpress|joomla|drupal|\bcms\b|https?:\/\/|\bhttp\b|nginx|apache|iis|tomcat|web server|endpoint|header/.test(t)) return ["web", "cms & config"];
  const net = k("network");
  if (/\bftp\b|vsftpd|proftpd/.test(t)) return ["network", net[0]];
  if (/\bssh\b|openssh/.test(t)) return ["network", net[1]];
  if (/\bsmb\b|samba|\bshare\b|netbios|\bcifs\b/.test(t)) return ["network", net[2]];
  if (/\brdp\b|winrm|\bvnc\b/.test(t)) return ["network", net[3]];
  if (/mysql|mariadb|postgres|mssql|oracle|redis|mongodb|elastic/.test(t)) return ["network", net[4]];
  if (/smtp|imap|pop3|\bmail\b/.test(t)) return ["network", net[5]];
  if (/snmp|\bnfs\b|rpcbind|telnet|\bdns\b/.test(t)) return ["network", net[6]];
  const recon = k("recon");
  if (/subdomain|\bvhost\b|dns|zone transfer/.test(t)) return ["recon", recon[2]];
  if (/version|banner|\bv?\d+\.\d+(\.\d+)?\b/.test(t)) return ["recon", recon[1]];
  if (/open port|\bports?\b|nmap|host (is )?up|exposed|service/.test(t)) return ["recon", recon[0]];
  return ["recon", sub(recon, 3)];
}

function visible(f) {
  const st = statusOf(f);
  if (st === "dismissed" || st === "ai") return mission.show.dismissed;
  if (f.severity === "hypothesis") return mission.show.hypothesis;
  return true;
}

// Sectors, strips and dots for the current grouping.
function buildModel(s) {
  const scope = scopeFrom(s);
  const findings = (s.findings || []).filter(visible).map((f) => ({ f, place: placeOf(f), kind: kindOf(f) }));
  const sectors = [];
  const byKey = new Map();
  const sector = (key, label, extra) => {
    if (!byKey.has(key)) {
      const x = { key, label, strips: [], byStrip: new Map(), count: 0, worst: -1, ...extra };
      byKey.set(key, x);
      sectors.push(x);
    }
    return byKey.get(key);
  };
  const strip = (sec, key, label, extra) => {
    if (!sec.byStrip.has(key)) {
      const x = { key, label, dots: [], ...extra };
      sec.byStrip.set(key, x);
      sec.strips.push(x);
    }
    return sec.byStrip.get(key);
  };
  if (mission.group === "targets") {
    for (const h of scope.inside) {
      if (h.includes("/")) continue;
      const key = canonical(h, scope);
      sector(key, machineLabel(key, scope), { scope: "in" });
    }
    for (const x of findings) {
      const host = x.place.host ? canonical(x.place.host, scope) : "";
      const sec = sector(host || "~general", host ? machineLabel(host, scope) : "no host", { scope: scopeOf(host, scope) });
      strip(sec, x.place.service, x.place.service).dots.push(x);
    }
    for (const sec of sectors) {
      if (sec.strips.length === 0) strip(sec, "~untouched", "not explored yet", { empty: true });
    }
    // In scope first, then by address, the hosts without one last.
    const rank = { in: 0, unlisted: 1, none: 1, out: 2 };
    sectors.sort((a, b) => (a.key === "~general") - (b.key === "~general") || rank[a.scope] - rank[b.scope] || a.label.localeCompare(b.label, undefined, { numeric: true }));
  } else {
    for (const [key, label, subs] of KINDS) {
      const sec = sector(key, label, {});
      for (const sk of subs) strip(sec, sk, sk, { empty: true });
    }
    for (const x of findings) {
      const sec = byKey.get(x.kind[0]);
      const st = strip(sec, x.kind[1], x.kind[1]);
      st.empty = false;
      st.dots.push(x);
    }
  }
  for (const sec of sectors) {
    for (const st of sec.strips) {
      st.dots.sort((a, b) => b.f.rank - a.f.rank || a.f.id - b.f.id);
      sec.count += st.dots.length;
      for (const d of st.dots) sec.worst = Math.max(sec.worst, d.f.rank);
    }
  }
  // Lines: hypotheses and what they rest on, one CVE on two places, and
  // (by kind) findings on the same target.
  const dotOf = new Map();
  for (const sec of sectors) for (const st of sec.strips) for (const d of st.dots) dotOf.set(d.f.id, d);
  const links = [];
  const seen = new Set();
  const link = (a, b, why) => {
    if (!a || !b || a === b) return;
    const k = a.f.id < b.f.id ? `${a.f.id}-${b.f.id}` : `${b.f.id}-${a.f.id}`;
    if (seen.has(k)) return;
    seen.add(k);
    links.push({ a, b, why });
  };
  for (const d of dotOf.values()) {
    for (const l of d.f.links || []) {
      const m = String(l).match(/^(?:f|finding[- ])(\d+)$/i);
      if (m) link(d, dotOf.get(Number(m[1])), "rests on");
    }
  }
  const cves = new Map();
  for (const d of dotOf.values()) {
    const m = d.f.title.match(/CVE-\d{4}-\d+/i);
    if (!m) continue;
    const id = m[0].toUpperCase();
    if (cves.has(id)) link(d, cves.get(id), "same CVE"); else cves.set(id, d);
  }
  if (mission.group === "kinds") {
    const byTarget = new Map();
    for (const d of dotOf.values()) {
      const t = d.place.host ? `${canonical(d.place.host, scope)}|${d.place.service}` : "";
      if (!t) continue;
      if (!byTarget.has(t)) byTarget.set(t, []);
      byTarget.get(t).push(d);
    }
    for (const group of byTarget.values()) {
      for (let i = 1; i < group.length; i++) {
        if (group[i].kind[0] !== group[i - 1].kind[0]) link(group[i - 1], group[i], "same target");
      }
    }
  }
  return { scope, sectors, links, all: s.findings || [], phase: s.phase_index, engagement: s.engagement || {} };
}

// --- layout --------------------------------------------------------------------------
//
// World units are pixels at zoom 1, the centre at 0,0. From the middle out:
// the mission disc, a node per sector, fibers from each node to its strips,
// the strips (one bar per finding, longer the more serious), an outer ring
// with the strips' names, and the sectors' names beyond.

// The panel over the right side of the map (none on a narrow screen).
function panelWidth() {
  return mission.w > 900 ? 352 : 0;
}

function geometry() {
  const u = Math.max(150, Math.min((mission.w - panelWidth()) / 2 - 178, mission.h / 2 - 56));
  return { u, r0: u * 0.25, rN: u * 0.45, rB: u * 0.6, rE: u * 0.86, rO: u * 0.9, rL: u * 1.0 };
}

// Where everything should be. The drawing eases towards it, so a change
// (a sector opened, a new finding, the other grouping) moves rather than jumps.
function layout() {
  const m = mission.model;
  if (!m) return;
  const g = geometry();
  m.geo = g;
  const shown = mission.focus ? m.sectors.filter((x) => x.key === mission.focus) : m.sectors;
  const weight = (sec) => Math.max(1, sec.strips.length) + 0.45 * Math.sqrt(sec.count);
  const total = shown.reduce((a, x) => a + weight(x), 0) || 1;
  const gap = shown.length > 1 ? Math.min(0.06, 0.7 / shown.length) : 0.02;
  const free = Math.PI * 2 - gap * shown.length;
  const start = -Math.PI / 2, end = start + Math.PI * 2;
  let a = start + gap / 2;
  let before = true;
  for (const sec of m.sectors) {
    sec.hidden = !shown.includes(sec);
    if (!sec.hidden) {
      const span = free * (weight(sec) / total);
      sec.a0 = a; sec.a1 = a + span;
      a += span + gap;
      before = false;
    } else {
      // Folded away against the opened one, on its side of the circle.
      sec.a0 = sec.a1 = before ? start : end;
    }
    sec.al = sec.hidden ? 0 : 1;
    sec.am = (sec.a0 + sec.a1) / 2;
    sec.nodeR = 4 + 1.4 * Math.sqrt(sec.count);
    const n = Math.max(1, sec.strips.length);
    const per = (sec.a1 - sec.a0) / n;
    sec.strips.forEach((st, i) => {
      st.a0 = sec.a0 + per * i; st.a1 = st.a0 + per; st.am = st.a0 + per / 2;
      st.al = sec.al;
      // One bar per finding, the most serious in the middle of the strip.
      const order = [];
      st.dots.forEach((d, j) => (j % 2 ? order.unshift(d) : order.push(d)));
      const width = Math.max(0, per - Math.min(per * 0.25, 0.03));
      const pitch = order.length ? width / order.length : 0;
      const px = pitch * g.rB;
      order.forEach((d, j) => {
        d.ang = st.am - width / 2 + pitch * (j + 0.5);
        d.rad = g.rB + (g.rE - g.rB) * (0.34 + 0.132 * d.f.rank);
        d.size = Math.max(2.2, Math.min(mission.focus ? 7.5 : 5.5, px * 0.42));
        d.al = sec.al;
      });
    });
  }
}

// Carries the drawn positions over from the previous model, so what stays
// moves to its new place and what is new grows from its node.
function carry(prev, m) {
  const g = m.geo;
  const old = new Map();
  if (prev) {
    for (const sec of prev.sectors) {
      old.set(`s:${sec.key}`, sec);
      for (const st of sec.strips) {
        old.set(`t:${sec.key}|${st.key}`, st);
        for (const d of st.dots) old.set(`d:${d.f.id}`, d);
      }
    }
  }
  for (const sec of m.sectors) {
    const o = old.get(`s:${sec.key}`);
    sec.ca0 = o ? o.ca0 : sec.am; sec.ca1 = o ? o.ca1 : sec.am;
    sec.cal = o ? o.cal : 0; sec.cdim = o ? o.cdim : 1; sec.cnode = o ? o.cnode : 0;
    for (const st of sec.strips) {
      const p = old.get(`t:${sec.key}|${st.key}`);
      st.ca0 = p ? p.ca0 : st.am; st.ca1 = p ? p.ca1 : st.am; st.cal = p ? p.cal : 0;
      for (const d of st.dots) {
        const q = old.get(`d:${d.f.id}`);
        d.cang = q ? q.cang : d.ang;
        d.crad = q ? q.crad : g.rB;
        d.cal = q ? q.cal : 0;
        d.csize = q ? q.csize : 0;
      }
    }
  }
}

// One step of easing, `dt` milliseconds after the last.
function missionStep(dt) {
  const m = mission.model;
  if (!m) return;
  const k = mission.reduce ? 1 : 1 - Math.exp(-dt / 190);
  const ease = (o, from, to) => { o[from] += (o[to] - o[from]) * k; };
  const cam = mission.cam, goal = mission.goal;
  cam.x += (goal.x - cam.x) * k; cam.y += (goal.y - cam.y) * k; cam.s += (goal.s - cam.s) * k;
  const lit = related();
  for (const sec of m.sectors) {
    ease(sec, "ca0", "a0"); ease(sec, "ca1", "a1"); ease(sec, "cal", "al");
    sec.dim = lit ? (lit.sectors.get(sec) || 0.28) : 1;
    ease(sec, "cdim", "dim");
    sec.nodeT = sec.nodeR; ease(sec, "cnode", "nodeT");
    for (const st of sec.strips) {
      ease(st, "ca0", "a0"); ease(st, "ca1", "a1"); ease(st, "cal", "al");
      for (const d of st.dots) {
        ease(d, "cang", "ang"); ease(d, "crad", "rad"); ease(d, "cal", "al"); ease(d, "csize", "size");
        d.dim = lit && lit.dots ? (lit.dots.has(d) ? 1 : 0.2) : 1;
        if (d.cdim === undefined) d.cdim = 1;
        ease(d, "cdim", "dim");
      }
    }
  }
  // The opening turn: the whole map swings in for its first second and a half.
  const p = mission.reduce ? 1 : Math.max(0, Math.min(1, (mission.now - mission.introAt) / 1500));
  const s = p * p * (3 - 2 * p);
  mission.spin = -(1 - s) * 0.5;
  mission.intro = s;
}

// What the pointer is on, and what goes with it: the rest dims.
function related() {
  const hv = mission.hover || (mission.selected && mission.selected.kind === "dot" ? mission.selected : null);
  if (!hv || !mission.model) return null;
  const sectors = new Map();
  if (hv.kind === "dot") {
    const dots = new Set([hv.dot]);
    for (const l of mission.model.links) {
      if (l.a === hv.dot) dots.add(l.b);
      if (l.b === hv.dot) dots.add(l.a);
    }
    for (const d of dots) sectors.set(d.sector, d === hv.dot ? 1 : 0.85);
    return { sectors, dots };
  }
  if (hv.sector) {
    sectors.set(hv.sector, 1);
    for (const b of mission.model.bundles) {
      if (b.a === hv.sector && !sectors.has(b.b)) sectors.set(b.b, 0.8);
      if (b.b === hv.sector && !sectors.has(b.a)) sectors.set(b.a, 0.8);
    }
    return { sectors, dots: null };
  }
  return null;
}

// Links between findings of two sectors, drawn as one bundle node to node.
function bundle(m) {
  const pairs = new Map();
  m.bundles = [];
  m.inner = [];
  for (const l of m.links) {
    const a = l.a.sector, b = l.b.sector;
    if (a === b) { m.inner.push(l); continue; }
    const k = a.key < b.key ? `${a.key}\u0000${b.key}` : `${b.key}\u0000${a.key}`;
    if (!pairs.has(k)) {
      const x = { a, b, links: [], seed: hash(k) };
      pairs.set(k, x);
      m.bundles.push(x);
    }
    pairs.get(k).links.push(l);
  }
}

function hash(text) {
  let x = 2166136261;
  for (let i = 0; i < text.length; i++) x = Math.imul(x ^ text.charCodeAt(i), 16777619);
  return ((x >>> 0) % 10000) / 10000;
}

// --- drawing -------------------------------------------------------------------------

const SEV_FILL = {
  critical: "#ff5a5f", high: "#c81420", medium: "#8f2b23", low: "#7a6f62", info: "#4a403b", hypothesis: "#090808",
};
const BONE = "226, 216, 196";
const SPARK = "#ff4d3f";

function polar(a, r) {
  const t = a + mission.spin;
  return [Math.cos(t) * r, Math.sin(t) * r];
}

function arcBand(c, a0, a1, rIn, rOut) {
  const s = mission.spin;
  c.beginPath();
  c.arc(0, 0, rOut, a0 + s, a1 + s);
  c.arc(0, 0, rIn, a1 + s, a0 + s, true);
  c.closePath();
}

function quadAt(p, t) {
  const u = 1 - t;
  return [u * u * p[0] + 2 * u * t * p[2] + t * t * p[4], u * u * p[1] + 2 * u * t * p[3] + t * t * p[5]];
}

function cubicAt(p, t) {
  const u = 1 - t, a = u * u * u, b = 3 * u * u * t, c = 3 * u * t * t, d = t * t * t;
  return [a * p[0] + b * p[2] + c * p[4] + d * p[6], a * p[1] + b * p[3] + c * p[5] + d * p[7]];
}

// The curve of a bundle: through the middle for sectors far apart, bowed
// inwards for neighbours.
function bundleCurve(b, g) {
  const p0 = polar((b.a.ca0 + b.a.ca1) / 2, g.rN - b.a.cnode - 2);
  const p1 = polar((b.b.ca0 + b.b.ca1) / 2, g.rN - b.b.cnode - 2);
  let d = Math.abs(((b.a.ca0 + b.a.ca1) - (b.b.ca0 + b.b.ca1)) / 2) % (Math.PI * 2);
  if (d > Math.PI) d = Math.PI * 2 - d;
  const pull = 0.3 + 0.62 * (d / Math.PI);
  return [p0[0], p0[1], (p0[0] + p1[0]) / 2 * (1 - pull), (p0[1] + p1[1]) / 2 * (1 - pull), p1[0], p1[1]];
}

// A fiber: from a sector's node out to the foot of one bar.
function fiberCurve(sec, ang, g) {
  const am = (sec.ca0 + sec.ca1) / 2;
  const a = polar(am, g.rN + sec.cnode + 1);
  const b = polar(am, g.rN + (g.rB - g.rN) * 0.45);
  const c = polar(ang, g.rB - (g.rB - g.rN) * 0.3);
  const d = polar(ang, g.rB);
  return [a[0], a[1], b[0], b[1], c[0], c[1], d[0], d[1]];
}

function hot(f) {
  return f.severity === "critical" || /cisa kev/i.test(f.evidence || "");
}

function drawMission() {
  const c = mission.ctx, m = mission.model;
  if (!c || !m || !m.geo) return;
  const g = m.geo;
  const dpr = window.devicePixelRatio || 1;
  const cam = mission.cam;
  const now = mission.now;
  const still = mission.reduce;
  c.setTransform(dpr, 0, 0, dpr, 0, 0);
  c.fillStyle = COLORS.soot;
  c.fillRect(0, 0, mission.w, mission.h);
  c.setTransform(dpr * cam.s, 0, 0, dpr * cam.s, dpr * (mission.w / 2 - cam.x * cam.s), dpr * (mission.h / 2 - cam.y * cam.s));
  const px = 1 / cam.s;
  const font = (size, weight) => `${weight || 400} ${size}px "IBM Plex Mono", monospace`;
  const intro = mission.intro;
  const hv = mission.hover;

  // Faint guides.
  c.lineWidth = px;
  c.strokeStyle = `rgba(${BONE}, ${0.05 * intro})`;
  for (const r of [g.rN, g.rB]) { c.beginPath(); c.arc(0, 0, r, 0, Math.PI * 2); c.stroke(); }

  // Bundles through the middle, with sparks running along them.
  for (const b of m.bundles) {
    const al = Math.min(b.a.cal, b.b.cal) * intro;
    if (al < 0.02) continue;
    const dim = Math.min(b.a.cdim, b.b.cdim);
    const p = bundleCurve(b, g);
    c.beginPath(); c.moveTo(p[0], p[1]); c.quadraticCurveTo(p[2], p[3], p[4], p[5]);
    c.strokeStyle = `rgba(${BONE}, ${al * (0.12 + 0.5 * dim * dim)})`;
    c.lineWidth = (0.8 + Math.log2(1 + b.links.length) * 0.7) * px;
    c.stroke();
    if (still) continue;
    const n = Math.min(4, 1 + b.links.length);
    for (let j = 0; j < n; j++) {
      const speed = 3200 + b.seed * 1800;
      let t = (now / speed + j / n + b.seed) % 1;
      if (j % 2) t = 1 - t;
      const [x, y] = quadAt(p, t);
      c.beginPath(); c.arc(x, y, 1.8 * px + 0.6, 0, Math.PI * 2);
      c.fillStyle = SPARK; c.globalAlpha = al * dim * Math.sin(Math.PI * t) ** 0.5; c.fill();
      c.globalAlpha = 1;
    }
  }

  // Links inside one sector: a short loop through its node.
  for (const l of m.inner) {
    const sec = l.a.sector;
    const al = sec.cal * intro * Math.min(l.a.cal, l.b.cal);
    if (al < 0.02) continue;
    const pa = polar(l.a.cang, g.rB), pb = polar(l.b.cang, g.rB);
    const pn = polar((sec.ca0 + sec.ca1) / 2, g.rN + (g.rB - g.rN) * 0.2);
    c.beginPath(); c.moveTo(pa[0], pa[1]); c.quadraticCurveTo(pn[0], pn[1], pb[0], pb[1]);
    const on = hv && hv.kind === "dot" && (hv.dot === l.a || hv.dot === l.b);
    c.strokeStyle = on ? `rgba(${BONE}, ${al})` : `rgba(200, 20, 32, ${al * 0.55 * sec.cdim})`;
    c.lineWidth = (on ? 1.5 : 1) * px;
    c.stroke();
  }

  for (const sec of m.sectors) {
    const al = sec.cal * intro;
    if (al < 0.01) continue;
    const dim = sec.cdim;
    const am = (sec.ca0 + sec.ca1) / 2;
    const span = sec.ca1 - sec.ca0;

    // Fibers, one per finding, fanning from the node to its bar.
    c.lineWidth = 0.8 * px;
    for (const st of sec.strips) {
      if (st.dots.length === 0) {
        const p = fiberCurve(sec, (st.ca0 + st.ca1) / 2, g);
        c.setLineDash([2 * px, 3 * px]);
        c.strokeStyle = `rgba(${BONE}, ${al * 0.12 * dim})`;
        c.beginPath(); c.moveTo(p[0], p[1]); c.bezierCurveTo(p[2], p[3], p[4], p[5], p[6], p[7]); c.stroke();
        c.setLineDash([]);
        continue;
      }
      for (const d of st.dots) {
        const p = fiberCurve(sec, d.cang, g);
        const a2 = al * d.cal * d.cdim;
        c.strokeStyle = hot(d.f) ? `rgba(255, 77, 63, ${a2 * 0.55})` : `rgba(${BONE}, ${a2 * 0.22})`;
        c.beginPath(); c.moveTo(p[0], p[1]); c.bezierCurveTo(p[2], p[3], p[4], p[5], p[6], p[7]); c.stroke();
        // The serious ones pulse: a spark runs out to them now and then.
        if (!still && hot(d.f)) {
          const t = ((now / 2600) + hash(String(d.f.id))) % 1;
          if (t < 0.7) {
            const [x, y] = cubicAt(p, t / 0.7);
            c.beginPath(); c.arc(x, y, 1.5 * px + 0.5, 0, Math.PI * 2);
            c.fillStyle = SPARK; c.globalAlpha = a2; c.fill(); c.globalAlpha = 1;
          }
        }
      }
    }

    // The strips: a faint wedge, and a bar per finding.
    for (const st of sec.strips) {
      const sal = st.cal * intro;
      if (sal < 0.01) continue;
      const stOn = hv && hv.strip === st;
      arcBand(c, st.ca0 + 0.004, st.ca1 - 0.004, g.rB, g.rE);
      c.fillStyle = stOn ? `rgba(${BONE}, 0.06)` : `rgba(${BONE}, ${(st.dots.length ? 0.025 : 0.012) * sal})`;
      c.fill();
      for (const d of st.dots) {
        const a2 = sal * d.cal * d.cdim;
        if (a2 < 0.01) continue;
        const [x0, y0] = polar(d.cang, g.rB);
        const [x1, y1] = polar(d.cang, d.crad);
        d.x = x1; d.y = y1;
        c.strokeStyle = `rgba(${BONE}, ${a2 * 0.5})`;
        c.lineWidth = Math.max(0.7 * px, d.csize * 0.3);
        c.beginPath(); c.moveTo(x0, y0); c.lineTo(x1, y1); c.stroke();
        drawDot(c, d, a2, px, now);
      }
    }

    // The outer ring, with the strips' names along it.
    c.lineWidth = px;
    c.strokeStyle = sec.scope === "out" ? `rgba(200, 20, 32, ${al * 0.9})` : `rgba(${BONE}, ${al * (0.18 + 0.3 * dim)})`;
    if (sec.scope === "out") c.setLineDash([4 * px, 3 * px]);
    c.beginPath(); c.arc(0, 0, g.rO, sec.ca0 + mission.spin + 0.006, sec.ca1 + mission.spin - 0.006); c.stroke();
    c.setLineDash([]);
    const stripFont = mission.focus ? 11 : 9.5;
    c.font = font(stripFont);
    for (const st of sec.strips) {
      const sal = st.cal * intro;
      const sm = (st.ca0 + st.ca1) / 2;
      const [tx0, ty0] = polar(sm, g.rO);
      const [tx1, ty1] = polar(sm, g.rO + 4);
      c.strokeStyle = `rgba(${BONE}, ${sal * 0.35})`;
      c.beginPath(); c.moveTo(tx0, ty0); c.lineTo(tx1, ty1); c.stroke();
      const stOn = hv && hv.strip === st;
      c.fillStyle = `rgba(${BONE}, ${sal * (stOn ? 1 : st.dots.length ? 0.55 * dim + 0.1 : 0.22)})`;
      curvedText(c, st.label, sm, g.rO + 10, (st.ca1 - st.ca0) * (g.rO + 10) - 6);
    }

    // The node: a ring, its edge red when the sector holds a serious finding.
    const [nx, ny] = polar(am, g.rN);
    const nr = sec.cnode;
    const secOn = hv && hv.sector === sec && hv.kind !== "dot";
    c.beginPath(); c.arc(nx, ny, nr + 3, 0, Math.PI * 2);
    c.fillStyle = COLORS.soot; c.fill();
    const worst = sec.worst >= 0 ? SEVERITIES[sec.worst] : null;
    const red = sec.strips.some((st) => st.dots.some((d) => hot(d.f)));
    c.lineWidth = 1.2 * px;
    if (sec.count === 0 || sec.scope === "out") c.setLineDash([2.5 * px, 2.5 * px]);
    c.strokeStyle = sec.scope === "out" || red ? `rgba(255, 77, 63, ${al})` : `rgba(${BONE}, ${al * (0.45 + 0.55 * dim)})`;
    c.stroke();
    c.setLineDash([]);
    if (red && !still) {
      const pulse = (now % 2200) / 2200;
      c.beginPath(); c.arc(nx, ny, nr + 3 + pulse * 10, 0, Math.PI * 2);
      c.strokeStyle = `rgba(255, 77, 63, ${al * (1 - pulse) * 0.6})`; c.stroke();
    }
    c.beginPath(); c.arc(nx, ny, Math.max(1.6, nr * 0.32), 0, Math.PI * 2);
    c.fillStyle = sec.count ? `rgba(${BONE}, ${al * (0.4 + 0.6 * dim)})` : `rgba(${BONE}, ${al * 0.25})`;
    c.fill();
    if (secOn) {
      c.beginPath(); c.arc(nx, ny, nr + 7, 0, Math.PI * 2);
      c.strokeStyle = `rgba(${BONE}, ${al})`; c.lineWidth = px; c.stroke();
    }

    // Its name beyond the ring, level, with a leader line.
    sec.labelBox = null;
    if (span * g.rL > 4 || mission.focus) {
      const t = am + mission.spin;
      const cx = Math.cos(t), cy = Math.sin(t);
      const lx = cx * g.rL, ly = cy * (g.rL + 6);
      c.strokeStyle = `rgba(${BONE}, ${al * 0.22})`;
      c.setLineDash([1.5 * px, 2.5 * px]);
      c.beginPath(); c.moveTo(cx * (g.rO + 4), cy * (g.rO + 4)); c.lineTo(cx * (g.rL - 8), cy * (g.rL - 2)); c.stroke();
      c.setLineDash([]);
      const align = cx > 0.2 ? "left" : cx < -0.2 ? "right" : "center";
      const title = clipText(c, sec.label, 150, font(12.5, 600));
      const subline = sec.count === 0
        ? (mission.group === "targets" ? "not explored yet" : "nothing yet")
        : `${sec.count} finding${sec.count > 1 ? "s" : ""}${worst ? ` · worst ${worst}` : ""}`;
      c.font = font(12.5, 600);
      const w = Math.max(c.measureText(title).width, Math.min(150, subline.length * 6));
      const bx = align === "left" ? lx : align === "right" ? lx - w : lx - w / 2;
      const by = ly + (cy < -0.2 ? -26 : cy > 0.2 ? 0 : -13);
      const box = { x: bx - 4, y: by - 4, w: w + 8, h: 34 };
      const clash = mission.labels.some((o) => box.x < o.x + o.w && o.x < box.x + box.w && box.y < o.y + o.h && o.y < box.y + box.h);
      if (!clash || secOn || mission.focus) {
        mission.labels.push(box);
        sec.labelBox = box;
        c.textAlign = align;
        c.textBaseline = "top";
        c.fillStyle = sec.scope === "out" ? `rgba(255, 77, 63, ${al})` : `rgba(${BONE}, ${al * (secOn ? 1 : 0.4 + 0.6 * dim)})`;
        c.fillText(title, lx, by);
        c.font = font(10);
        c.fillStyle = `rgba(156, 146, 130, ${al * (0.5 + 0.5 * dim)})`;
        c.fillText(clipText(c, sec.scope === "out" ? `OUT OF SCOPE · ${subline}` : subline, 150), lx, by + 16);
      }
    }
  }
  mission.labels = [];

  // The middle: shade over the bundles, the phase ring, the mission's name.
  const shade = c.createRadialGradient(0, 0, g.r0 * 0.4, 0, 0, g.r0 * 1.5);
  shade.addColorStop(0, "rgba(9, 8, 8, 0.96)");
  shade.addColorStop(1, "rgba(9, 8, 8, 0)");
  c.fillStyle = shade;
  c.beginPath(); c.arc(0, 0, g.r0 * 1.5, 0, Math.PI * 2); c.fill();
  const phases = PHASES.length;
  for (let i = 0; i < phases; i++) {
    const a0 = -Math.PI / 2 + (i / phases) * Math.PI * 2 + 0.04;
    const a1 = -Math.PI / 2 + ((i + 1) / phases) * Math.PI * 2 - 0.04;
    arcBand(c, a0 - mission.spin, a0 - mission.spin + (a1 - a0) * intro, g.r0 - 3, g.r0);
    c.fillStyle = i < m.phase ? COLORS.ash : i === m.phase ? COLORS.blood : COLORS.line;
    c.fill();
  }
  if (m.phase >= 0 && !still) {
    // A spark circling the current phase.
    const a0 = -Math.PI / 2 + (m.phase / phases) * Math.PI * 2 + 0.04;
    const a1 = -Math.PI / 2 + ((m.phase + 1) / phases) * Math.PI * 2 - 0.04;
    const t = (now % 3000) / 3000;
    const a = a0 + (a1 - a0) * t;
    c.beginPath(); c.arc(Math.cos(a) * (g.r0 - 1.5), Math.sin(a) * (g.r0 - 1.5), 2 * px + 0.5, 0, Math.PI * 2);
    c.fillStyle = SPARK; c.globalAlpha = intro * Math.sin(Math.PI * t); c.fill(); c.globalAlpha = 1;
  }
  c.textAlign = "center";
  c.textBaseline = "middle";
  const focusSec = mission.focus ? m.sectors.find((x) => x.key === mission.focus) : null;
  const title = focusSec ? focusSec.label : missionName(m);
  const big = font(Math.max(12, Math.min(18, g.r0 / 4)), 600);
  c.font = big;
  c.fillStyle = `rgba(${BONE}, ${intro})`;
  c.fillText(clipText(c, title, (g.r0 - 12) * 2, big), 0, -12);
  c.font = font(10);
  c.fillStyle = `rgba(156, 146, 130, ${intro})`;
  const lines = focusSec
    ? [`${focusSec.count} finding(s)`, "back ↩"]
    : [m.phase >= 0 ? `phase: ${PHASES[m.phase]}` : "no phase yet", `${m.all.length} finding(s)`];
  c.fillText(lines[0], 0, 6);
  c.fillText(lines[1], 0, 20);

  // Screen space from here: the crosshair and the hovered thing's name.
  c.setTransform(dpr, 0, 0, dpr, 0, 0);
  const pt = mission.pointer;
  if (pt.x >= 0 && !mission.drag) {
    c.fillStyle = `rgba(${BONE}, 0.05)`;
    c.fillRect(Math.round(pt.x), 0, 1, mission.h);
    c.fillRect(0, Math.round(pt.y), mission.w, 1);
    if (!hv) {
      const [wx, wy] = missionToWorld(pt.x, pt.y);
      const r = Math.hypot(wx, wy);
      let a = Math.atan2(wy, wx) - mission.spin;
      if (a < -Math.PI / 2) a += Math.PI * 2;
      const sec = m.sectors.find((x) => !x.hidden && a >= x.a0 && a <= x.a1);
      const where = r < g.r0 ? "mission" : sec ? sec.label : "";
      c.font = font(10);
      c.textAlign = "left";
      c.textBaseline = "alphabetic";
      c.fillStyle = `rgba(${BONE}, 0.3)`;
      const deg = String(Math.round(((a + Math.PI / 2) * 180) / Math.PI) % 360).padStart(3, "0");
      c.fillText(`${deg}°  r ${String(Math.round(r)).padStart(4, "0")}${where ? `  ${where}` : ""}`, Math.min(pt.x + 8, mission.w - 220), Math.min(pt.y + 16, mission.h - 8));
    }
  }
  if (hv && hv.kind === "dot") {
    const f = hv.dot.f;
    const lines = [`F${f.id} [${f.severity}] ${f.title}`, f.target || hv.dot.place.service];
    c.font = font(12);
    const w = Math.min(420, Math.max(...lines.map((x) => c.measureText(x).width)) + 16);
    let x = pt.x + 14, y = pt.y + 14;
    if (x + w > mission.w) x = pt.x - w - 14;
    if (y + 44 > mission.h) y = pt.y - 50;
    c.fillStyle = "rgba(9, 8, 8, 0.94)"; c.fillRect(x, y, w, 42);
    c.strokeStyle = COLORS.strong; c.lineWidth = 1; c.strokeRect(x + 0.5, y + 0.5, w - 1, 41);
    c.textAlign = "left"; c.textBaseline = "middle";
    c.fillStyle = COLORS.bone; c.fillText(clipText(c, lines[0], w - 16), x + 8, y + 14);
    c.fillStyle = COLORS.ash; c.fillText(clipText(c, lines[1], w - 16), x + 8, y + 30);
  }
}

function drawDot(c, d, al, px, now) {
  const f = d.f;
  const r = d.csize;
  if (r < 0.3) return;
  const st = statusOf(f);
  c.globalAlpha = al;
  if (/cisa kev/i.test(f.evidence || "")) {
    // A known exploited CVE breathes.
    const swell = mission.reduce ? 0 : 1.5 * Math.sin(now / 420);
    c.beginPath(); c.arc(d.x, d.y, r + 3.5 + swell, 0, Math.PI * 2);
    c.strokeStyle = SPARK; c.lineWidth = 1.2 * px; c.stroke();
  }
  c.beginPath(); c.arc(d.x, d.y, r, 0, Math.PI * 2);
  if (st === "dismissed" || st === "ai") {
    c.fillStyle = COLORS.soot; c.fill();
    c.strokeStyle = st === "ai" ? COLORS.blood : COLORS.strong; c.lineWidth = px; c.stroke();
  } else if (f.severity === "hypothesis") {
    c.fillStyle = COLORS.soot; c.fill();
    c.setLineDash([2 * px, 2 * px]); c.strokeStyle = COLORS.blood; c.lineWidth = 1.3 * px; c.stroke(); c.setLineDash([]);
  } else {
    c.fillStyle = SEV_FILL[f.severity] || COLORS.ash; c.fill();
    if (st === "confirmed") { c.strokeStyle = COLORS.bone; c.lineWidth = 1.3 * px; c.stroke(); }
  }
  if (mission.selected && mission.selected.dot === d) {
    // The selected finding: a slowly turning dashed ring.
    c.beginPath(); c.arc(d.x, d.y, r + 6, 0, Math.PI * 2);
    c.setLineDash([3 * px, 3 * px]);
    c.lineDashOffset = mission.reduce ? 0 : -now / 60 * px;
    c.strokeStyle = COLORS.bone; c.lineWidth = px; c.stroke();
    c.setLineDash([]); c.lineDashOffset = 0;
  }
  c.globalAlpha = 1;
}

// Writes along an arc, centred on `mid`, upright on either half.
function curvedText(c, text, mid, r, room) {
  if (room < 16) return;
  const t = clipText(c, text, room);
  const width = c.measureText(t).width;
  const at0 = mid + mission.spin;
  const lower = Math.sin(at0) > 0.05;
  const dir = lower ? -1 : 1;
  let a = at0 - dir * (width / 2) / r;
  c.save();
  c.textAlign = "center";
  c.textBaseline = "middle";
  for (const ch of t) {
    const w = c.measureText(ch).width;
    const at = a + dir * (w / 2) / r;
    c.save();
    c.translate(Math.cos(at) * r, Math.sin(at) * r);
    c.rotate(at + (lower ? -Math.PI / 2 : Math.PI / 2));
    c.fillText(ch, 0, 0);
    c.restore();
    a += dir * w / r;
  }
  c.restore();
}

function clipText(c, text, width, font) {
  if (font) c.font = font;
  let t = String(text);
  while (t.length > 3 && c.measureText(t).width > width) t = `${t.slice(0, -2)}…`;
  return t;
}

function missionName(m) {
  const text = m.engagement.text || "";
  const heading = text.split("\n").map((l) => l.trim()).find((l) => /^#\s+\S/.test(l));
  if (heading) return heading.replace(/^#\s+/, "");
  if (m.engagement.path) return m.engagement.path.split("/").pop().replace(/\.[a-z]+$/i, "");
  return "the mission";
}

// --- pointing ------------------------------------------------------------------------

function missionToWorld(x, y) {
  const cam = mission.cam;
  return [(x - mission.w / 2) / cam.s + cam.x, (y - mission.h / 2) / cam.s + cam.y];
}

function pick(ev) {
  const m = mission.model;
  if (!m || !m.geo) return null;
  const rect = mission.canvas.getBoundingClientRect();
  const sx = ev.clientX - rect.left, sy = ev.clientY - rect.top;
  const [x, y] = missionToWorld(sx, sy);
  const g = m.geo;
  const slack = 5 / mission.cam.s;
  let best = null, bestD = Infinity;
  for (const sec of m.sectors) {
    if (sec.hidden) continue;
    for (const st of sec.strips) for (const d of st.dots) {
      if (d.x === undefined || d.cal < 0.5) continue;
      const dd = Math.hypot(d.x - x, d.y - y);
      if (dd < d.csize + slack && dd < bestD) { best = d; bestD = dd; }
    }
  }
  if (best) return { kind: "dot", dot: best, strip: best.strip, sector: best.sector };
  const dist = Math.hypot(x, y);
  if (dist < g.r0) return { kind: "centre" };
  for (const sec of m.sectors) {
    if (sec.hidden || !sec.labelBox) continue;
    const b = sec.labelBox;
    if (x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h) return { kind: "sector", sector: sec };
  }
  let a = Math.atan2(y, x) - mission.spin;
  while (a < -Math.PI / 2) a += Math.PI * 2;
  while (a >= Math.PI * 1.5) a -= Math.PI * 2;
  for (const sec of m.sectors) {
    if (sec.hidden || a < sec.a0 || a > sec.a1) continue;
    const [nx, ny] = polar(sec.am, g.rN);
    if (Math.hypot(nx - x, ny - y) < sec.nodeR + 10 / mission.cam.s) return { kind: "sector", sector: sec };
    if (dist > g.rN - 14 && dist < g.rB - 2) return { kind: "sector", sector: sec };
    if (dist >= g.rB - 2 && dist <= g.rO + 30) {
      for (const st of sec.strips) if (a >= st.a0 && a <= st.a1) return { kind: "strip", sector: sec, strip: st };
    }
  }
  return null;
}

function openSector(key) {
  mission.focus = key;
  mission.selected = null;
  layout();
  fitCamera();
  renderMissionDetail();
}

function fitCamera() {
  // Centred in the room the panel leaves.
  Object.assign(mission.goal, { x: panelWidth() / 2, y: 0, s: 1 });
}

// Runs while the tab shows: the easing, the sparks, the pulses.
function loop(t) {
  mission.frame = requestAnimationFrame(loop);
  if (document.hidden || !mission.canvas || mission.canvas.offsetParent === null) { mission.last = 0; return; }
  const dt = mission.last ? Math.min(64, t - mission.last) : 16;
  mission.last = t;
  mission.now = t;
  if (!mission.introAt) mission.introAt = t;
  missionStep(dt);
  drawMission();
}

function setupMission() {
  const cv = $("mission");
  if (!cv) return;
  mission.canvas = cv;
  mission.ctx = cv.getContext("2d");
  mission.reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  try {
    const g = localStorage.getItem("paraclet.mission.group");
    if (g === "targets" || g === "kinds") mission.group = g;
  } catch (_) { /* storage not available */ }
  new ResizeObserver(resizeMission).observe($("mission-box"));
  cv.addEventListener("pointerdown", (ev) => {
    mission.drag = { x: ev.clientX, y: ev.clientY, cx: mission.goal.x, cy: mission.goal.y };
    mission.moved = false;
    cv.setPointerCapture(ev.pointerId);
  });
  cv.addEventListener("pointermove", (ev) => {
    const rect = cv.getBoundingClientRect();
    mission.pointer = { x: ev.clientX - rect.left, y: ev.clientY - rect.top };
    const dr = mission.drag;
    if (dr) {
      const dx = ev.clientX - dr.x, dy = ev.clientY - dr.y;
      if (Math.hypot(dx, dy) > 4) mission.moved = true;
      if (mission.moved) {
        mission.goal.x = mission.cam.x = dr.cx - dx / mission.cam.s;
        mission.goal.y = mission.cam.y = dr.cy - dy / mission.cam.s;
        cv.style.cursor = "grabbing";
        return;
      }
    }
    const p = pick(ev);
    mission.hover = p;
    cv.style.cursor = p ? "pointer" : "grab";
  });
  cv.addEventListener("pointerup", (ev) => {
    const dragged = mission.moved;
    mission.drag = null;
    cv.style.cursor = "grab";
    if (dragged) return;
    const p = pick(ev);
    if (!p) { mission.selected = null; renderMissionDetail(); return; }
    if (p.kind === "centre") {
      if (mission.focus) openSector(null);
      else { mission.selected = null; fitCamera(); renderMissionDetail(); }
      return;
    }
    if (p.kind === "sector" && !mission.focus) { openSector(p.sector.key); return; }
    mission.selected = p;
    renderMissionDetail();
  });
  cv.addEventListener("pointerleave", () => { mission.hover = null; mission.pointer = { x: -1, y: -1 }; });
  cv.addEventListener("wheel", (ev) => {
    ev.preventDefault();
    const rect = cv.getBoundingClientRect();
    const sx = ev.clientX - rect.left, sy = ev.clientY - rect.top;
    const goal = mission.goal;
    const s = Math.max(0.5, Math.min(6, goal.s * Math.exp(-0.0016 * ev.deltaY)));
    // Zooms about the pointer: the point under it stays under it.
    const wx = (sx - mission.w / 2) / goal.s + goal.x, wy = (sy - mission.h / 2) / goal.s + goal.y;
    goal.x = wx - (sx - mission.w / 2) / s;
    goal.y = wy - (sy - mission.h / 2) / s;
    goal.s = s;
  }, { passive: false });
  cv.addEventListener("dblclick", (ev) => {
    const p = pick(ev);
    if (p && p.kind === "dot") { ui.selected = p.dot.f.id; ui.status.add(statusOf(p.dot.f)); show("findings"); return; }
    if (!p) fitCamera();
  });
  for (const b of document.querySelectorAll("[data-group]")) {
    b.addEventListener("click", () => {
      mission.group = b.dataset.group;
      try { localStorage.setItem("paraclet.mission.group", mission.group); } catch (_) { /* storage not available */ }
      mission.focus = null;
      mission.selected = null;
      mission.key = "";
      fitCamera();
      renderMission(ui.state);
    });
  }
  for (const b of document.querySelectorAll("[data-layer]")) {
    b.addEventListener("click", () => {
      mission.show[b.dataset.layer] = !mission.show[b.dataset.layer];
      mission.key = "";
      renderMission(ui.state);
    });
  }
  mission.frame = requestAnimationFrame(loop);
}

function resizeMission() {
  const box = $("mission-box");
  if (!box || !mission.canvas) return;
  const dpr = window.devicePixelRatio || 1;
  mission.w = box.clientWidth;
  mission.h = Math.max(380, box.clientHeight);
  mission.canvas.width = Math.round(mission.w * dpr);
  mission.canvas.height = Math.round(mission.h * dpr);
  mission.canvas.style.width = `${mission.w}px`;
  mission.canvas.style.height = `${mission.h}px`;
  layout();
  if (!mission.drag) fitCamera();
}

// --- the panel beside it -------------------------------------------------------------

function dotItem(d) {
  const f = d.f;
  return h("li", null,
    h("button", { type: "button", class: "wikilink", onclick: () => { ui.selected = f.id; ui.status.add(statusOf(f)); show("findings"); } },
      `F${f.id} [${f.severity}] ${f.title}`),
    f.target ? h("span", { class: "muted small" }, ` ${f.target}`) : null);
}

function renderMissionDetail() {
  const m = mission.model;
  const box = $("mission-detail");
  if (!m || !box) return;
  const sel = mission.selected;
  if (sel && sel.kind === "dot") {
    const f = sel.dot.f;
    fill(box,
      h("p", { class: "muted small" }, `F${f.id} · ${f.severity} · ${statusOf(f) === "ai" ? "closed by AI" : statusOf(f)}`),
      h("h3", null, f.title),
      h("dl", null,
        h("dt", null, "target"), h("dd", null, f.target || "none"),
        h("dt", null, "service"), h("dd", null, sel.dot.place.service),
        h("dt", null, "kind"), h("dd", null, `${KINDS.find((k) => k[0] === sel.dot.kind[0])[1]} › ${sel.dot.kind[1]}`)),
      f.evidence ? h("pre", null, f.evidence) : null,
      f.action ? h("p", null, ...withCode(f.action)) : null,
      linkedTo(sel.dot),
      h("div", { class: "actions" }, h("button", { type: "button", class: "filter", onclick: () => { ui.selected = f.id; ui.status.add(statusOf(f)); show("findings"); } }, "open in findings")));
    return;
  }
  if (sel && sel.kind === "strip") {
    const st = sel.strip;
    fill(box,
      h("p", { class: "muted small" }, sel.sector.label),
      h("h3", null, st.label),
      st.dots.length ? h("ul", { class: "related" }, st.dots.map(dotItem))
        : h("p", { class: "muted" }, mission.group === "kinds" ? "Nothing of this kind yet. Worth a look?" : "Nothing found here yet."));
    return;
  }
  if (mission.focus) {
    const sec = m.sectors.find((x) => x.key === mission.focus);
    if (sec) {
      fill(box,
        h("p", { class: "muted small" }, mission.group === "targets" ? `target · ${scopeLabel(sec.scope)}` : "kind"),
        h("h3", null, sec.label),
        sec.strips.flatMap((st) => [h("p", { class: "muted" }, `${st.label} (${st.dots.length})`),
          st.dots.length ? h("ul", { class: "related" }, st.dots.map(dotItem)) : null]),
        h("div", { class: "actions" }, h("button", { type: "button", class: "filter", onclick: () => openSector(null) }, "back to the mission")));
      return;
    }
  }
  fill(box, ...missionSummary(m));
}

function scopeLabel(s) {
  return s === "in" ? "in scope" : s === "out" ? "OUT OF SCOPE" : s === "unlisted" ? "not in the scope list" : "scope unknown";
}

function linkedTo(dot) {
  const out = [];
  for (const l of mission.model.links) {
    if (l.a === dot) out.push([l.b, l.why]);
    else if (l.b === dot) out.push([l.a, l.why]);
  }
  if (!out.length) return null;
  return [h("p", { class: "muted" }, "Linked"), h("ul", { class: "related" }, out.map(([d, why]) => h("li", null,
    h("button", { type: "button", class: "wikilink", onclick: () => { mission.selected = { kind: "dot", dot: d }; renderMissionDetail(); drawMission(); } }, `F${d.f.id} ${d.f.title}`),
    h("span", { class: "muted small" }, ` ${why}`))))];
}

// What the pentester wants at a glance: the worst, what waits for them,
// and what nobody looked at yet.
function missionSummary(m) {
  const all = m.all;
  const open = all.filter((f) => statusOf(f) !== "dismissed" && statusOf(f) !== "ai");
  const worst = open.filter((f) => f.severity === "critical" || /cisa kev/i.test(f.evidence || "")).sort((a, b) => b.rank - a.rank);
  const review = all.filter((f) => statusOf(f) === "review" && f.severity !== "hypothesis");
  const hyps = all.filter((f) => statusOf(f) === "review" && f.severity === "hypothesis");
  const aiClosed = all.filter((f) => statusOf(f) === "ai");
  const scope = m.scope;
  // Machines, by the name they go by: one with two names counts once.
  const hosts = new Set(all.map((f) => placeOf(f).host).filter(Boolean).map((x) => canonical(x, scope)));
  const untouched = [...new Set(scope.inside.filter((x) => !x.includes("/")).map((x) => canonical(x, scope)))].filter((x) => !hosts.has(x));
  const outside = [...hosts].filter((x) => scopeOf(x, scope) === "out");
  const kinds = new Set(open.map((f) => kindOf(f)[0]));
  const blank = KINDS.filter((k) => !kinds.has(k[0])).map((k) => k[1]);
  const pickF = (f) => h("li", null, h("button", { type: "button", class: "wikilink", onclick: () => { ui.selected = f.id; ui.status.add(statusOf(f)); show("findings"); } }, `F${f.id} [${f.severity}] ${f.title}`), f.target ? h("span", { class: "muted small" }, ` ${f.target}`) : null);
  return [
    h("p", { class: "muted small" }, "mission"),
    h("h3", null, missionName(m)),
    h("dl", null,
      h("dt", null, "phase"), h("dd", null, m.phase >= 0 ? PHASES[m.phase] : "not known yet"),
      h("dt", null, "scope"), h("dd", null, scope.inside.length ? `${scope.inside.length} entry(ies)${scope.outside.length ? `, ${scope.outside.length} excluded` : ""}` : "not stated in the engagement file"),
      h("dt", null, "targets"), h("dd", null, `${hosts.size} touched${untouched.length ? `, ${untouched.length} not explored yet` : ""}`),
      h("dt", null, "findings"), h("dd", null, `${open.length} open · ${review.length} to review · ${hyps.length} hypothesis(es)`)),
    outside.length ? h("p", { class: "error" }, `Out of scope, yet in the findings: ${outside.join(", ")}`) : null,
    worst.length ? [h("p", { class: "muted" }, "Most serious (critical, known exploited)"), h("ul", { class: "related" }, worst.slice(0, 8).map(pickF))] : null,
    review.length ? [h("p", { class: "muted" }, "Waiting for your verdict"), h("ul", { class: "related" }, review.slice(0, 8).map(pickF))] : null,
    aiClosed.length ? [h("p", { class: "muted" }, "Closed by the AI, to check"), h("ul", { class: "related" }, aiClosed.map(pickF))] : null,
    hyps.length ? [h("p", { class: "muted" }, "Hypotheses to explore"), h("ul", { class: "related" }, hyps.slice(0, 6).map(pickF))] : null,
    untouched.length ? [h("p", { class: "muted" }, "In scope, nothing found yet"), h("p", { class: "note-links" }, untouched.map((x) => h("button", { type: "button", class: "wikilink", onclick: () => { if (mission.group !== "targets") { mission.group = "targets"; mission.key = ""; renderMission(ui.state); } openSector(x); } }, machineLabel(x, scope))))] : null,
    blank.length && all.length ? [h("p", { class: "muted" }, "Kinds with nothing yet"), h("p", { class: "small" }, blank.join(" · "))] : null,
    h("p", { class: "muted small" }, "Click a sector to open it, a strip or a dot to read it, the centre to come back. Double click a dot to open the finding."),
  ];
}

// --- entry point, from render() in app.js --------------------------------------------

function renderMission(s) {
  if (!s || !mission.canvas) return;
  for (const b of document.querySelectorAll("[data-group]")) b.setAttribute("aria-pressed", b.dataset.group === mission.group ? "true" : "false");
  for (const b of document.querySelectorAll("[data-layer]")) b.setAttribute("aria-pressed", mission.show[b.dataset.layer] ? "true" : "false");
  // Rebuilt only when what it shows changed.
  const key = JSON.stringify([mission.group, mission.show, s.phase_index, (s.engagement || {}).text, (s.findings || []).map((f) => [f.id, f.severity, f.verdict, f.ai_tag, f.target, f.title, (f.links || []).join(",")])]);
  if (key === mission.key) return;
  mission.key = key;
  const prevSel = mission.selected && mission.selected.dot ? mission.selected.dot.f.id : null;
  const prev = mission.model;
  mission.model = buildModel(s);
  for (const sec of mission.model.sectors) for (const st of sec.strips) for (const d of st.dots) { d.strip = st; d.sector = sec; }
  bundle(mission.model);
  if (mission.focus && !mission.model.sectors.some((x) => x.key === mission.focus)) mission.focus = null;
  mission.selected = null;
  if (prevSel) {
    for (const sec of mission.model.sectors) for (const st of sec.strips) for (const d of st.dots) if (d.f.id === prevSel) mission.selected = { kind: "dot", dot: d };
  }
  mission.hover = null;
  if (!mission.w) resizeMission(); else layout();
  carry(prev, mission.model);
  if (!prev) mission.introAt = 0;
  renderMissionDetail();
  $("mission-count").textContent = `${mission.model.sectors.length} ${mission.group === "targets" ? "target(s)" : "kinds"} · ${mission.model.links.length} link(s)`;
}
