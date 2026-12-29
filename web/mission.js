// Paraclet: the Mission view, a radial map of the engagement.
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
  fade: 1,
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

// The scope as the engagement file states it: hosts and ranges, in or out.
function readScope(text) {
  const scope = { inside: [], outside: [] };
  for (const raw of String(text || "").split("\n")) {
    const line = raw.trim();
    if (!line) continue;
    const out = /out[ -]of[ -]scope|exclud|not in scope|forbidden|do not (touch|test|attack)|off[- ]limits/i.test(line);
    const listy = /scope|target|host|domain|range|network|^[-*+]\s|^\d+[.)]\s/i.test(line);
    const found = [...line.matchAll(IPV4)].map((m) => m[0]);
    if (listy) {
      for (const m of line.matchAll(DOMAIN)) {
        const d = m[0].toLowerCase();
        if (/^\d/.test(d) || NOT_TLDS.has(d.split(".").pop())) continue;
        found.push(d);
      }
    }
    for (const f of found) {
      const list = out ? scope.outside : scope.inside;
      if (!list.includes(f)) list.push(f);
    }
  }
  return scope;
}

function scopeOf(host, scope) {
  if (!host) return "none";
  const match = (list) => list.some((x) => (x.includes("/") ? inCidr(host, x) : x === host || host.endsWith(`.${x}`)));
  if (match(scope.outside)) return "out";
  if (match(scope.inside)) return "in";
  return scope.inside.length ? "unlisted" : "none";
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
  const scope = readScope((s.engagement || {}).text);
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
    for (const h of scope.inside) if (!h.includes("/")) sector(h, h, { scope: "in" });
    for (const x of findings) {
      const host = x.place.host;
      const sec = sector(host || "~general", host || "no host", { scope: scopeOf(host, scope) });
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
      const t = d.place.host ? `${d.place.host}|${d.place.service}` : "";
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

function layout() {
  const m = mission.model;
  if (!m) return;
  const size = Math.min(mission.w, mission.h);
  const g = {
    cx: mission.w / 2, cy: mission.h / 2,
    r0: size * 0.13,          // the mission disc
    r1: size * 0.26,          // the ring of sectors
    // The end of the strips: shorter by kind, whose labels are longer.
    r2: size * (mission.group === "kinds" && !mission.focus ? 0.37 : 0.40),
  };
  m.geo = g;
  const shown = mission.focus ? m.sectors.filter((x) => x.key === mission.focus) : m.sectors;
  const weight = (sec) => Math.max(1, sec.strips.length) + 0.35 * Math.sqrt(sec.count);
  const total = shown.reduce((a, x) => a + weight(x), 0) || 1;
  const gap = shown.length > 1 ? Math.min(0.05, 0.6 / shown.length) : 0;
  const free = Math.PI * 2 - gap * shown.length;
  let a = -Math.PI / 2 + gap / 2;
  for (const sec of m.sectors) {
    sec.hidden = !shown.includes(sec);
    if (sec.hidden) for (const st of sec.strips) for (const d of st.dots) d.x = undefined;
  }
  for (const sec of shown) {
    const span = free * (weight(sec) / total);
    sec.a0 = a; sec.a1 = a + span;
    const n = Math.max(1, sec.strips.length);
    const per = span / n;
    sec.strips.forEach((st, i) => {
      st.a0 = a + per * i; st.a1 = st.a0 + per; st.am = st.a0 + per / 2;
      // Dots run outwards along the strip, in as many columns as needed.
      const reach = g.r2 - g.r1 - 22;
      const stepR = Math.max(9, Math.min(18, reach / Math.max(1, st.dots.length)));
      const perCol = Math.max(1, Math.floor(reach / stepR));
      const cols = Math.ceil(st.dots.length / perCol) || 1;
      st.dots.forEach((d, j) => {
        const col = Math.floor(j / perCol), row = j % perCol;
        const off = cols > 1 ? ((col - (cols - 1) / 2) * Math.min(per * 0.7, 0.05)) : 0;
        const r = g.r1 + 24 + row * stepR;
        d.angle = st.am + off;
        d.x = g.cx + Math.cos(d.angle) * r;
        d.y = g.cy + Math.sin(d.angle) * r;
        d.r = mission.focus ? 7.5 : 6;
      });
    });
    a += span + gap;
  }
}

// --- drawing -------------------------------------------------------------------------

const SEV_FILL = {
  critical: "#ff5a5f", high: "#c81420", medium: "#8f2b23", low: "#7a6f62", info: "#4a403b", hypothesis: "#090808",
};

function arcBand(c, g, a0, a1, rIn, rOut) {
  c.beginPath();
  c.arc(g.cx, g.cy, rOut, a0, a1);
  c.arc(g.cx, g.cy, rIn, a1, a0, true);
  c.closePath();
}

function lit(item) {
  const hv = mission.hover;
  if (!hv) return null;
  if (hv.kind === "dot") {
    const set = new Set([hv.dot]);
    for (const l of mission.model.links) {
      if (l.a === hv.dot) set.add(l.b);
      if (l.b === hv.dot) set.add(l.a);
    }
    return set.has(item);
  }
  return null;
}

function drawMission() {
  const c = mission.ctx, m = mission.model;
  if (!c || !m || !m.geo) return;
  const g = m.geo;
  const dpr = window.devicePixelRatio || 1;
  c.setTransform(dpr, 0, 0, dpr, 0, 0);
  c.fillStyle = COLORS.soot;
  c.fillRect(0, 0, mission.w, mission.h);
  c.globalAlpha = mission.fade;
  const hv = mission.hover;
  const font = (px, weight) => `${weight || 400} ${px}px "IBM Plex Mono", monospace`;

  // Faint guides: the ring and the strips' end.
  c.strokeStyle = COLORS.line;
  c.lineWidth = 1;
  for (const r of [g.r1, g.r2]) { c.beginPath(); c.arc(g.cx, g.cy, r, 0, Math.PI * 2); c.stroke(); }

  // Lines through the middle.
  for (const l of m.links) {
    if (l.a.x === undefined || l.b.x === undefined) continue;
    const on = hv && hv.kind === "dot" && (l.a === hv.dot || l.b === hv.dot);
    c.strokeStyle = on ? COLORS.bone : hv && hv.kind === "dot" ? "#1c1817" : "rgba(200, 20, 32, 0.45)";
    c.lineWidth = on ? 1.6 : 1;
    c.beginPath();
    c.moveTo(l.a.x, l.a.y);
    c.quadraticCurveTo(g.cx + (l.a.x + l.b.x - 2 * g.cx) * 0.12, g.cy + (l.a.y + l.b.y - 2 * g.cy) * 0.12, l.b.x, l.b.y);
    c.stroke();
  }

  for (const sec of m.sectors) {
    if (sec.hidden) continue;
    const secOn = hv && (hv.sector === sec);
    // The sector on the ring: a dark band with its name along it, edged
    // with the colour of its worst finding.
    const band = 11;
    arcBand(c, g, sec.a0, sec.a1, g.r1 - band, g.r1 + band);
    c.fillStyle = secOn ? "#231d1b" : "#161211";
    c.fill();
    c.strokeStyle = sec.scope === "out" ? COLORS.blood : secOn ? COLORS.bone : COLORS.strong;
    c.lineWidth = 1;
    if (sec.scope === "out") c.setLineDash([4, 3]);
    c.stroke();
    c.setLineDash([]);
    const worst = sec.worst >= 0 ? SEVERITIES[sec.worst] : null;
    if (worst) {
      c.beginPath();
      c.arc(g.cx, g.cy, g.r1 + band - 1.5, sec.a0 + 0.004, sec.a1 - 0.004);
      c.strokeStyle = worst === "hypothesis" ? COLORS.strong : SEV_FILL[worst];
      c.lineWidth = 3;
      c.stroke();
    }
    c.font = font(mission.focus ? 13 : 11, 600);
    c.fillStyle = secOn ? COLORS.bone : sec.count === 0 ? COLORS.ash : COLORS.bone;
    curvedText(c, g, sec.label, (sec.a0 + sec.a1) / 2, g.r1, (sec.a1 - sec.a0) * g.r1 - 10);

    for (const st of sec.strips) {
      const stOn = hv && hv.strip === st;
      // The strip: a thin wedge outwards.
      arcBand(c, g, st.a0 + 0.004, st.a1 - 0.004, g.r1 + 13, g.r2);
      c.fillStyle = stOn ? "rgba(226, 216, 196, 0.07)" : st.empty ? "rgba(44, 37, 35, 0.25)" : "rgba(44, 37, 35, 0.55)";
      c.fill();
      // Its label, beyond the end.
      c.save();
      c.translate(g.cx + Math.cos(st.am) * (g.r2 + 6), g.cy + Math.sin(st.am) * (g.r2 + 6));
      const fl = Math.cos(st.am) < 0;
      c.rotate(fl ? st.am + Math.PI : st.am);
      c.textAlign = fl ? "right" : "left";
      c.textBaseline = "middle";
      c.font = font(mission.focus ? 12 : 11);
      c.fillStyle = stOn ? COLORS.bone : st.empty ? COLORS.strong : COLORS.ash;
      const span = (st.a1 - st.a0) * g.r2;
      if (span > 9 || stOn || mission.focus) c.fillText(st.label.length > 22 ? `${st.label.slice(0, 21)}…` : st.label, 0, 0);
      c.restore();

      for (const d of st.dots) {
        const f = d.f;
        const on = lit(d);
        c.globalAlpha = mission.fade * (on === false ? 0.25 : 1);
        const st2 = statusOf(f);
        // A known exploited CVE gets a halo.
        if (/cisa kev/i.test(f.evidence || "")) {
          c.beginPath(); c.arc(d.x, d.y, d.r + 4, 0, Math.PI * 2);
          c.strokeStyle = COLORS.blood; c.lineWidth = 1.2; c.stroke();
        }
        c.beginPath(); c.arc(d.x, d.y, d.r, 0, Math.PI * 2);
        if (st2 === "dismissed" || st2 === "ai") {
          c.fillStyle = COLORS.soot; c.fill();
          c.strokeStyle = st2 === "ai" ? COLORS.blood : COLORS.strong; c.lineWidth = 1; c.stroke();
        } else if (f.severity === "hypothesis") {
          c.fillStyle = COLORS.soot; c.fill();
          c.setLineDash([2, 2]); c.strokeStyle = COLORS.blood; c.lineWidth = 1.4; c.stroke(); c.setLineDash([]);
        } else {
          c.fillStyle = SEV_FILL[f.severity] || COLORS.ash; c.fill();
          if (st2 === "confirmed") { c.strokeStyle = COLORS.bone; c.lineWidth = 1.4; c.stroke(); }
        }
        if (mission.selected && mission.selected.dot === d) {
          c.beginPath(); c.arc(d.x, d.y, d.r + 7, 0, Math.PI * 2);
          c.strokeStyle = COLORS.bone; c.lineWidth = 1; c.stroke();
        }
        c.globalAlpha = mission.fade;
      }
    }
  }

  // The mission disc: name, phase ring, counts.
  const phases = PHASES.length;
  for (let i = 0; i < phases; i++) {
    const a0 = -Math.PI / 2 + (i / phases) * Math.PI * 2 + 0.03;
    const a1 = -Math.PI / 2 + ((i + 1) / phases) * Math.PI * 2 - 0.03;
    arcBand(c, g, a0, a1, g.r0 - 4, g.r0);
    c.fillStyle = i < m.phase ? COLORS.ash : i === m.phase ? COLORS.blood : COLORS.line;
    c.fill();
  }
  c.beginPath(); c.arc(g.cx, g.cy, g.r0 - 8, 0, Math.PI * 2);
  c.fillStyle = hv && hv.kind === "centre" ? "#14100f" : COLORS.soot; c.fill();
  c.textAlign = "center";
  c.textBaseline = "middle";
  const inner = (g.r0 - 14) * 2;
  const focusSec = mission.focus ? m.sectors.find((x) => x.key === mission.focus) : null;
  const title = focusSec ? focusSec.label : missionName(m);
  c.font = font(Math.max(12, Math.min(20, g.r0 / 4)), 600);
  c.fillStyle = COLORS.bone;
  let t = title;
  while (t.length > 3 && c.measureText(t).width > inner) t = `${t.slice(0, -2)}…`;
  c.fillText(t, g.cx, g.cy - 10);
  c.font = font(11);
  c.fillStyle = COLORS.ash;
  const sub = focusSec
    ? `${focusSec.count} finding(s) · back ↩`
    : `${m.phase >= 0 ? PHASES[m.phase] : "no phase yet"} · ${m.all.length} finding(s)`;
  c.fillText(sub, g.cx, g.cy + 12);

  // The hovered thing, named next to the pointer.
  if (hv && hv.kind === "dot" && hv.x !== undefined) {
    const f = hv.dot.f;
    const lines = [`F${f.id} [${f.severity}] ${f.title}`, f.target || hv.dot.place.service];
    c.font = font(12);
    const w = Math.min(420, Math.max(...lines.map((x) => c.measureText(x).width)) + 16);
    let x = hv.x + 14, y = hv.y + 14;
    if (x + w > mission.w) x = hv.x - w - 14;
    if (y + 44 > mission.h) y = hv.y - 50;
    c.globalAlpha = 1;
    c.fillStyle = "rgba(9, 8, 8, 0.94)"; c.fillRect(x, y, w, 42);
    c.strokeStyle = COLORS.strong; c.strokeRect(x + 0.5, y + 0.5, w - 1, 41);
    c.textAlign = "left";
    c.fillStyle = COLORS.bone; c.fillText(clipText(c, lines[0], w - 16), x + 8, y + 14);
    c.fillStyle = COLORS.ash; c.fillText(clipText(c, lines[1], w - 16), x + 8, y + 30);
  }
  c.globalAlpha = 1;
}

// Writes along an arc, centred on `mid`, upright on either half.
function curvedText(c, g, text, mid, r, room) {
  if (room < 18) return;
  const t = clipText(c, text, room);
  const width = c.measureText(t).width;
  const lower = Math.sin(mid) > 0.05;
  const dir = lower ? -1 : 1;
  let a = mid - dir * (width / 2) / r;
  c.save();
  c.textAlign = "center";
  c.textBaseline = "middle";
  for (const ch of t) {
    const w = c.measureText(ch).width;
    const at = a + dir * (w / 2) / r;
    c.save();
    c.translate(g.cx + Math.cos(at) * r, g.cy + Math.sin(at) * r);
    c.rotate(at + (lower ? -Math.PI / 2 : Math.PI / 2));
    c.fillText(ch, 0, 1);
    c.restore();
    a += dir * w / r;
  }
  c.restore();
}

function clipText(c, text, width) {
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

function pick(ev) {
  const m = mission.model;
  if (!m || !m.geo) return null;
  const r = mission.canvas.getBoundingClientRect();
  const x = ev.clientX - r.left, y = ev.clientY - r.top;
  const g = m.geo;
  const dx = x - g.cx, dy = y - g.cy;
  const dist = Math.hypot(dx, dy);
  let best = null, bestD = Infinity;
  for (const sec of m.sectors) {
    if (sec.hidden) continue;
    for (const st of sec.strips) for (const d of st.dots) {
      const dd = Math.hypot(d.x - x, d.y - y);
      if (dd < d.r + 5 && dd < bestD) { best = d; bestD = dd; }
    }
  }
  if (best) {
    const st = best.strip || null;
    return { kind: "dot", dot: best, strip: st, x, y };
  }
  if (dist < g.r0) return { kind: "centre", x, y };
  let ang = Math.atan2(dy, dx);
  for (const sec of m.sectors) {
    if (sec.hidden) continue;
    let a = ang;
    while (a < sec.a0) a += Math.PI * 2;
    while (a > sec.a0 + Math.PI * 2) a -= Math.PI * 2;
    if (a < sec.a0 || a > sec.a1) continue;
    if (dist >= g.r1 - 14 && dist <= g.r1 + 12) return { kind: "sector", sector: sec, x, y };
    if (dist > g.r1 + 12 && dist <= g.r2 + 60) {
      for (const st of sec.strips) if (a >= st.a0 && a <= st.a1) return { kind: "strip", sector: sec, strip: st, x, y };
    }
  }
  return null;
}

function same(a, b) {
  if (!a || !b) return a === b;
  return a.kind === b.kind && a.dot === b.dot && a.strip === b.strip && a.sector === b.sector;
}

function openSector(key) {
  mission.focus = key;
  mission.selected = null;
  mission.fade = 0;
  layout();
  animate();
  renderMissionDetail();
}

function animate() {
  if (mission.frame) return;
  const tick = () => {
    mission.fade = Math.min(1, mission.fade + 0.12);
    drawMission();
    mission.frame = mission.fade < 1 ? requestAnimationFrame(tick) : 0;
  };
  mission.frame = requestAnimationFrame(tick);
}

function setupMission() {
  const cv = $("mission");
  if (!cv) return;
  mission.canvas = cv;
  mission.ctx = cv.getContext("2d");
  try {
    const g = localStorage.getItem("paraclet.mission.group");
    if (g === "targets" || g === "kinds") mission.group = g;
  } catch (_) { /* storage not available */ }
  new ResizeObserver(resizeMission).observe($("mission-box"));
  cv.addEventListener("pointermove", (ev) => {
    const p = pick(ev);
    const changed = !same(p, mission.hover) || (p && p.kind === "dot");
    mission.hover = p;
    cv.style.cursor = p ? "pointer" : "default";
    if (changed) drawMission();
  });
  cv.addEventListener("pointerleave", () => { mission.hover = null; drawMission(); });
  cv.addEventListener("click", (ev) => {
    const p = pick(ev);
    if (!p) { mission.selected = null; renderMissionDetail(); drawMission(); return; }
    if (p.kind === "centre") {
      if (mission.focus) openSector(null);
      else { mission.selected = null; renderMissionDetail(); drawMission(); }
      return;
    }
    if (p.kind === "sector" && !mission.focus) { openSector(p.sector.key); return; }
    mission.selected = p;
    renderMissionDetail();
    drawMission();
  });
  cv.addEventListener("dblclick", (ev) => {
    const p = pick(ev);
    if (p && p.kind === "dot") { ui.selected = p.dot.f.id; ui.status.add(statusOf(p.dot.f)); show("findings"); }
  });
  for (const b of document.querySelectorAll("[data-group]")) {
    b.addEventListener("click", () => {
      mission.group = b.dataset.group;
      try { localStorage.setItem("paraclet.mission.group", mission.group); } catch (_) { /* storage not available */ }
      mission.focus = null;
      mission.selected = null;
      mission.key = "";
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
  drawMission();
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
  const hosts = new Set(all.map((f) => placeOf(f).host).filter(Boolean));
  const untouched = scope.inside.filter((x) => !x.includes("/") && !hosts.has(x));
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
    untouched.length ? [h("p", { class: "muted" }, "In scope, nothing found yet"), h("p", { class: "note-links" }, untouched.map((x) => h("button", { type: "button", class: "wikilink", onclick: () => { if (mission.group !== "targets") { mission.group = "targets"; mission.key = ""; renderMission(ui.state); } openSector(x); } }, x)))] : null,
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
  mission.model = buildModel(s);
  for (const sec of mission.model.sectors) for (const st of sec.strips) for (const d of st.dots) d.strip = st;
  if (mission.focus && !mission.model.sectors.some((x) => x.key === mission.focus)) mission.focus = null;
  mission.selected = null;
  if (prevSel) {
    for (const sec of mission.model.sectors) for (const st of sec.strips) for (const d of st.dots) if (d.f.id === prevSel) mission.selected = { kind: "dot", dot: d };
  }
  mission.hover = null;
  if (!mission.w) resizeMission(); else { layout(); drawMission(); }
  renderMissionDetail();
  $("mission-count").textContent = `${mission.model.sectors.length} ${mission.group === "targets" ? "target(s)" : "kinds"} · ${mission.model.links.length} link(s)`;
}
