// Shared URL-cleaning logic used by both the popup and the service worker.
// Keeping it in one module prevents the two entry points from drifting apart.
//
// This file holds LOGIC ONLY. Every parameter name lives in `rules.json`, so
// rules can be reviewed, diffed and contributed without touching code, and so a
// future remote rules feed can reuse this exact parse path.
//
// Design rule: a param is only added to a GLOBAL set if it has no legitimate
// function anywhere (pure ad/analytics identifiers). Anything that could be
// meaningful on some site (search query, sort, share tokens like `s`/`t`) is
// scoped to the hosts where it is known to be tracking (hostRules).

export const DEFAULT_SETTINGS = {
  removeUtm: true,
  removeClickIds: true,
  removeRef: true,
  removeTextFragment: true,
  // Opt-in. Keeps only the parameters a page is known to need and drops every
  // other one, instead of dropping only the names the rules recognise. It can
  // break a site the rules have no keep-list for, so it ships off by default
  // and the popup always shows the result before anything is copied.
  strictMode: false,
};

// ── Rule loading ────────────────────────────────────────────────────────────
// Parameter names are lowercased here rather than trusted from the data file:
// the matcher lowercases the name it reads from the URL, so an entry like
// `sourceType` would otherwise never match and would fail silently.

const lower = (list) => (Array.isArray(list) ? list.map((s) => String(s).toLowerCase()) : []);

export function compileRules(raw) {
  if (!raw || typeof raw !== "object") return null;
  return {
    rulesVersion: raw.rulesVersion || "unknown",
    neverStrip: new Set(lower(raw.neverStrip)),
    campaignPrefixes: lower(raw.campaignPrefixes),
    clickIds: new Set(lower(raw.clickIds)),
    refTracking: new Set(lower(raw.refTracking)),
    trackingPrefixes: lower(raw.trackingPrefixes),
    siteTracking: new Set(lower(raw.siteTracking)),
    strictKeep: new Set(lower(raw.strictKeep)),
    hostRules: (Array.isArray(raw.hostRules) ? raw.hostRules : []).map((r) => ({
      name: r.name || "",
      domains: lower(r.domains),
      domainsAnyTld: lower(r.domainsAnyTld),
      excludeHosts: lower(r.excludeHosts),
      params: new Set(lower(r.params)),
      // Families like Mercado Libre's `matt_*` run to dozens of names that
      // change per campaign, so a host rule can match by prefix too.
      paramPrefixes: lower(r.paramPrefixes),
      // Only consulted in strict mode: the names this host actually needs.
      keepParams: new Set(lower(r.keepParams)),
    })),
  };
}

let cachedRules = null;

// Loads the packaged rules.json. Cached after the first call.
export async function loadRules() {
  if (cachedRules) return cachedRules;
  const url = chrome.runtime.getURL("rules.json");
  const raw = await (await fetch(url)).json();
  cachedRules = compileRules(raw);
  return cachedRules;
}

// ── Host matching ───────────────────────────────────────────────────────────

function underDomain(host, domain) {
  return host === domain || host.endsWith("." + domain);
}

// Matches a brand across country TLDs: `google` -> google.com, google.co.uk.
// Trailing labels are capped at two so that google.com.example.org does not
// pick up Google's rules.
function underAnyTld(host, base) {
  const labels = host.split(".");
  const i = labels.lastIndexOf(base);
  if (i === -1 || i === labels.length - 1) return false;
  const tail = labels.slice(i + 1);
  return tail.length <= 2 && tail.every((l) => /^[a-z]{2,}$/.test(l));
}

function hostRuleFor(host, rules) {
  for (const rule of rules.hostRules) {
    if (rule.excludeHosts.some((e) => underDomain(host, e))) continue;
    const hit =
      rule.domains.some((d) => underDomain(host, d)) ||
      rule.domainsAnyTld.some((b) => underAnyTld(host, b));
    if (hit) return rule;
  }
  return null;
}

export function isValidHttpUrl(url) {
  try {
    const u = new URL(url);
    return u.protocol === "http:" || u.protocol === "https:";
  } catch {
    return false;
  }
}

// ── The decision for a single parameter name ────────────────────────────────
// `name` must already be lowercased. Shared by the query string and the
// fragment so the two can never drift apart.

function isTracking(name, settings, rules, hostRule) {
  // Absolute protection: destination parameters, access tokens and core
  // content identifiers are never removed, whatever the lists below say.
  if (rules.neverStrip.has(name)) return false;

  if (settings.removeUtm && rules.campaignPrefixes.some((p) => name.startsWith(p))) return true;
  if (settings.removeClickIds && rules.clickIds.has(name)) return true;
  if (settings.removeRef) {
    if (rules.refTracking.has(name) || rules.siteTracking.has(name)) return true;
    if (rules.trackingPrefixes.some((p) => name.startsWith(p))) return true;
    if (hostRule) {
      if (hostRule.params.has(name)) return true;
      if (hostRule.paramPrefixes.some((p) => name.startsWith(p))) return true;
    }
  }
  return false;
}

// Strict mode: a name survives only if some keep-list names it AND no rule
// calls it tracking. The blocklist still wins, so `s` on x.com goes even
// though short names are otherwise kept.
function keptByStrictMode(name, settings, rules, hostRule) {
  if (isTracking(name, settings, rules, hostRule)) return false;
  if (rules.neverStrip.has(name)) return true;
  if (hostRule && hostRule.keepParams.has(name)) return true;
  return rules.strictKeep.has(name);
}

function safeDecode(s) {
  try {
    return decodeURIComponent(s.replace(/\+/g, " "));
  } catch {
    return s;
  }
}

// ── Fragment ────────────────────────────────────────────────────────────────
// Single-page shops (Mercado Livre is the loud example) move the whole
// tracking payload behind `#`, where a query-string cleaner never looks.
// Only the blocklist runs here, never strict mode: an OAuth implicit-flow
// response also lives in the fragment, and allowlisting it would break logins.
//
// The pairs are filtered as raw text instead of going through URLSearchParams,
// because re-serialising would re-encode names the page may read verbatim.

function cleanFragment(u, settings, rules, hostRule) {
  const hash = u.hash;
  if (hash.length < 2) return 0;

  const qIdx = hash.indexOf("?");
  let prefix, body;
  if (qIdx !== -1) {
    // `#/route?a=b` — an SPA route with its own query string.
    prefix = hash.slice(0, qIdx + 1);
    body = hash.slice(qIdx + 1);
  } else {
    prefix = "#";
    body = hash.slice(1);
    // A bare `#anchor` or a `#/route/42` is not a parameter list.
    if (!body.includes("=") || body.includes("/")) return 0;
  }
  if (!body.includes("=")) return 0;

  const pairs = body.split("&");
  const kept = pairs.filter((pair) => {
    const eq = pair.indexOf("=");
    if (eq === -1) return true; // a flag, not a named value — leave it
    const name = safeDecode(pair.slice(0, eq)).toLowerCase();
    return !isTracking(name, settings, rules, hostRule);
  });

  const removed = pairs.length - kept.length;
  if (!removed) return 0;

  const rest = kept.join("&");
  if (rest) u.hash = prefix + rest;
  else u.hash = prefix === "#" ? "" : prefix.slice(0, -1); // drop the trailing "?"
  return removed;
}

// Returns { clean, removed, safe }. On any doubt it fails safe to the original URL.
export function cleanUrl(original, settings, rules) {
  // Fail-safe: only process http(s)
  if (!isValidHttpUrl(original)) {
    return { clean: original, removed: 0, safe: true };
  }

  // Fail-safe: without rules we must not guess at what to strip.
  if (!rules) {
    return { clean: original, removed: 0, safe: false };
  }

  let u;
  try {
    u = new URL(original);
  } catch {
    return { clean: original, removed: 0, safe: false };
  }

  const hostRule = settings.removeRef ? hostRuleFor(u.hostname.toLowerCase(), rules) : null;
  // Strict mode needs the keep-list even when the ref toggle is off.
  const keepRule = hostRule || hostRuleFor(u.hostname.toLowerCase(), rules);

  const toDelete = [];
  for (const [key] of u.searchParams) {
    const k = key.toLowerCase();
    if (settings.strictMode) {
      if (!keptByStrictMode(k, settings, rules, keepRule)) toDelete.push(key);
      continue;
    }
    if (isTracking(k, settings, rules, hostRule)) toDelete.push(key);
  }

  // delete removes ALL instances of that key
  for (const k of toDelete) u.searchParams.delete(k);
  let removed = toDelete.length;

  // Optionally strip the :~: text-fragment directive (#:~:text=…),
  // keeping any real anchor before it (e.g. #section).
  if (settings.removeTextFragment && u.hash.includes(":~:")) {
    const before = u.hash.split(":~:")[0];
    u.hash = before === "#" ? "" : before;
    removed += 1;
  }

  removed += cleanFragment(u, settings, rules, hostRule);

  const out = u.toString();

  // Edge fail-safe: if cleaning produced an invalid/empty string, fall back.
  if (!out || !isValidHttpUrl(out)) {
    return { clean: original, removed: 0, safe: false };
  }

  return { clean: out, removed, safe: true };
}
