#!/usr/bin/env node
/* RETIRED marketing broadcast module.

   The store's active email flow is verification / auth codes (OTP) only.
   Marketing broadcasts and subscriber sync are disabled. This module is kept
   only because `drop-subscribers.test.mjs` imports its pure helpers
   (dedupeEmails, buildAnnouncement, parseArgs, runAnnouncement, ...) as an
   offline contract test. Its CLI refuses to send.

   Usage:
     node scripts/send-drop-announcement.mjs   # prints retired notice, exits 1
*/
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

export const RESEND_BATCH_MAX = 100;
export const SUPABASE_PAGE_SIZE = 1000;
export const DEFAULT_FROM = "kyrolll <kyrolll@kyrolll.store>";
export const SOURCES = ["beat", "plugin"];
export const SOURCE_FILTERS = ["plugin", "app", "beats", "meltdown-mt-201"];
export const SOURCE_ITEM_ALIASES = { meltdown: "meltdown-mt-201", "meltdown-mt201": "meltdown-mt-201" };
export const MELTDOWN_UNLOCK_AT = "2026-12-25T00:00:00+02:00";
export const DROP_UNLOCKS = { "meltdown-mt-201": MELTDOWN_UNLOCK_AT };
export const SOURCE_COLUMN = { plugin: "plugin", app: "app", beats: "beat" };
export const SOURCE_INTEREST_TYPE = { plugin: "plugin", app: "app_download", beats: "beat" };
export const INTEREST_TYPES = ["beat", "plugin", "app_download", "update"];
export const CATEGORIES = ["beats", "app_and_drops", "support"];
export const ACTIVITY_EVENT_TYPES = ["signup", "download", "drop_interest", "ticket"];
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const RESEND_BATCH_URL = "https://api.resend.com/emails/batch";
const EMAIL_TEMPLATE = readFileSync(new URL("./email-template.html", import.meta.url), "utf8");
const CATEGORY_ALIASES = {
  all: "all", beats: "beats", beat: "beats",
  app_and_drops: "app_and_drops", app: "app_and_drops", apps: "app_and_drops",
  plugin: "app_and_drops", plugins: "app_and_drops", drop: "app_and_drops",
  drops: "app_and_drops", update: "app_and_drops", updates: "app_and_drops",
  support: "support", ticket: "support", tickets: "support"
};
const LEGACY_CATEGORY = {
  beats: "beats", beat: "beats",
  app_and_drops: "app_and_drops", plugin_drop: "app_and_drops",
  plugin_update: "app_and_drops", app_download: "app_and_drops",
  drop_update: "app_and_drops", update: "app_and_drops",
  support: "support", ticket: "support"
};

export function normalizeEmail(value) {
  return String(value == null ? "" : value).trim().toLowerCase();
}

export function normalizeSourceFilter(value) {
  let raw = String(value == null ? "" : value).trim().toLowerCase();
  if (!raw) return "";
  raw = SOURCE_ITEM_ALIASES[raw] || raw;
  if (SOURCE_FILTERS.indexOf(raw) === -1) {
    throw new Error(`source must be one of: ${SOURCE_FILTERS.join(", ")}`);
  }
  return raw;
}

/* A source filter that is an item slug targets the interest log instead of
   the subscriber row's `source` column. */
export function sourceItemSlug(source) {
  const wanted = normalizeSourceFilter(source);
  return SOURCE_COLUMN[wanted] ? "" : wanted;
}

export function matchesSourceFilter(row, source) {
  const wanted = normalizeSourceFilter(source);
  if (!wanted) return true;
  const actual = String(row && row.source || "").trim().toLowerCase();
  if (!SOURCE_COLUMN[wanted]) return true;
  if (wanted === "beats") return actual === "beat" || actual === "beats";
  return actual === wanted;
}

export function normalizeSchedule(value) {
  const raw = String(value == null ? "" : value).trim();
  if (!raw) return "";
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:\d{2})$/.test(raw) || !Number.isFinite(Date.parse(raw))) {
    throw new Error("--schedule must be an ISO-8601 timestamp with a timezone");
  }
  return raw;
}

export function normalizeCategory(value) {
  const raw = String(value == null ? "" : value).trim().toLowerCase();
  if (!raw) return "all";
  return CATEGORY_ALIASES[raw] || raw;
}

/* Accepts `[{ email }]` rows or plain strings, keeps only valid addresses and
   returns each address once, in first-seen order. */
export function matchesCategory(row, category) {
  const wanted = normalizeCategory(category);
  if (!wanted || wanted === "all") return true;
  if (CATEGORIES.indexOf(wanted) === -1) return false;
  const source = String(row && row.source || "").trim().toLowerCase();
  const type = String(row && (row.interest_type || row.type) || "").trim().toLowerCase();
  const metadata = (row && row.metadata && typeof row.metadata === "object") ? row.metadata : {};
  let value = String(row && (row.category || row.activity_category) || metadata.category || metadata.interest || "").trim().toLowerCase();
  value = LEGACY_CATEGORY[value] || value;
  if (CATEGORIES.indexOf(value) === -1) value = "";
  if (!value) {
    if (type === "beat" || source === "beat" || source === "beats") value = "beats";
    else if (type === "plugin" || type === "app_download" || type === "update" ||
      source === "plugin" || source === "app" || source === "manager" ||
      source === "tools" || source === "drop" || source === "update") value = "app_and_drops";
    else if (source === "support" || type === "ticket") value = "support";
  }
  return value === wanted;
}

export function dedupeEmails(rows) {
  const seen = new Set();
  const out = [];
  for (const row of rows || []) {
    const email = normalizeEmail(row && typeof row === "object" ? row.email : row);
    if (!EMAIL_RE.test(email) || seen.has(email)) continue;
    seen.add(email);
    out.push(email);
  }
  return out;
}

export function chunk(list, size) {
  const width = Math.max(1, Math.floor(Number(size) || RESEND_BATCH_MAX));
  const out = [];
  for (let i = 0; i < list.length; i += width) out.push(list.slice(i, i + width));
  return out;
}

export function maskEmail(email) {
  const value = normalizeEmail(email);
  const at = value.indexOf("@");
  if (at <= 0) return value ? "***" : "";
  const name = value.slice(0, at);
  return (name.charAt(0) || "*") + "***" + value.slice(at);
}

export function escapeHTML(value) {
  return String(value == null ? "" : value).replace(/[&<>"']/g, (c) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  }[c]));
}

function assertHttpUrl(value, label) {
  let url;
  try { url = new URL(String(value || "")); }
  catch (error) { throw new Error(`${label} must be an absolute URL`); }
  if (!/^https?:$/.test(url.protocol)) throw new Error(`${label} must be an http(s) URL`);
  return url.toString();
}

/* One announcement, rendered for both parts from scripts/email-template.html.
   `dropType` chooses the kicker line and CTA label, so a plug-in drop never
   reads as a beat drop. `category` is the unified activity category. */
export function buildAnnouncement(input) {
  const subject = String((input && input.subject) || "").trim();
  const summary = String((input && input.summary) || "").trim();
  const dropType = String((input && input.type) || "beat").trim().toLowerCase();
  if (!subject) throw new Error("subject is required");
  if (!summary) throw new Error("summary is required");
  if (SOURCES.indexOf(dropType) === -1) {
    throw new Error(`type must be one of: ${SOURCES.join(", ")}`);
  }
  const rawCategory = normalizeCategory(input && input.category);
  const category = rawCategory === "all"
    ? (dropType === "plugin" ? "app_and_drops" : "beats")
    : rawCategory;
  if (CATEGORIES.indexOf(category) === -1) {
    throw new Error(`category must be one of: ${CATEGORIES.join(", ")}`);
  }
  const url = assertHttpUrl(input && input.url, "url");
  const kicker = dropType === "plugin" ? "kyrolll PLUG-IN / APP DROP" : "kyrolll BEAT DROP";
  const label = dropType === "plugin" ? "OPEN THE TOOLS" : "OPEN THE DROP";
  const categoryLabel = category === "beats"
    ? "CATEGORY · BEATS"
    : category === "support"
      ? "CATEGORY · SUPPORT"
      : "CATEGORY · APP & DROPS";
  const footerNote = "You get this because you opted in at kyrolll.store.";
  const preheader = summary.length > 140 ? `${summary.slice(0, 137).trimEnd()}…` : summary;

  const text = [
    kicker,
    "",
    summary,
    "",
    `${label}: ${url}`,
    "",
    "kyrolll — BUILT FOR YOUR WORLD",
    footerNote
  ].join("\n");

  const html = EMAIL_TEMPLATE
    .replaceAll("{{SUBJECT}}", escapeHTML(subject))
    .replaceAll("{{PREHEADER}}", escapeHTML(preheader))
    .replaceAll("{{KICKER}}", escapeHTML(kicker))
    .replaceAll("{{SUMMARY}}", escapeHTML(summary))
    .replaceAll("{{URL}}", escapeHTML(url))
    .replaceAll("{{LABEL}}", escapeHTML(label))
    .replaceAll("{{CATEGORY}}", escapeHTML(categoryLabel))
    .replaceAll("{{FOOTER_NOTE}}", escapeHTML(footerNote));

  return { subject, summary, type: dropType, category, url, kicker, text, html };
}

export function parseArgs(argv) {
  const args = {
    type: "beat", subject: "", summary: "", url: "", from: "",
    category: "all", interestType: "", itemSlug: "", testEmail: "",
    source: "", schedule: "",
    verifiedOnly: false, batchSize: RESEND_BATCH_MAX, limit: 0,
    yes: false, dryRun: false
  };
  const list = argv || [];
  for (let i = 0; i < list.length; i += 1) {
    const token = String(list[i]);
    const next = () => {
      const value = list[i + 1];
      if (value == null || String(value).startsWith("--")) throw new Error(`${token} needs a value`);
      i += 1;
      return String(value);
    };
    switch (token) {
      case "--type": args.type = next().toLowerCase(); break;
      case "--subject": args.subject = next(); break;
      case "--summary": args.summary = next(); break;
      case "--url": args.url = next(); break;
      case "--from": args.from = next(); break;
      case "--source": args.source = normalizeSourceFilter(next()); break;
      case "--schedule": args.schedule = normalizeSchedule(next()); break;
      case "--category": {
        const category = normalizeCategory(next());
        if (category !== "all" && CATEGORIES.indexOf(category) === -1) {
          throw new Error(`category must be one of: all, ${CATEGORIES.join(", ")}`);
        }
        args.category = category;
        break;
      }
      case "--to":
      case "--test-email": {
        const address = normalizeEmail(next());
        if (!EMAIL_RE.test(address)) throw new Error("test email must be a valid address");
        args.testEmail = address;
        break;
      }
      case "--interest-type":
      case "--interest": {
        const type = next().trim().toLowerCase();
        if (INTEREST_TYPES.indexOf(type) === -1) {
          throw new Error(`interest type must be one of: ${INTEREST_TYPES.join(", ")}`);
        }
        args.interestType = type;
        break;
      }
      case "--item-slug":
      case "--item": args.itemSlug = next().trim().toLowerCase(); break;
      case "--verified-only": args.verifiedOnly = true; break;
      case "--batch-size": args.batchSize = Number(next()); break;
      case "--limit": args.limit = Number(next()); break;
      case "--yes": args.yes = true; break;
      case "--dry-run": args.dryRun = true; break;
      case "--help":
      case "-h": args.help = true; break;
      default: throw new Error(`unknown flag: ${token}`);
    }
  }
  return args;
}

export function subscribersUrl(baseUrl, offset, pageSize, options) {
  const opts = options || {};
  const base = String(baseUrl || "").replace(/\/+$/, "");
  if (!/^https?:\/\//i.test(base)) throw new Error("SUPABASE_URL must be an http(s) URL");
  const params = new URLSearchParams({
    select: "email,source,section,item_id,item_title,metadata,verified,unsubscribed",
    opted_in: "eq.true",
    unsubscribed: "eq.false",
    order: "created_at.asc",
    limit: String(pageSize),
    offset: String(offset)
  });
  if (opts.verifiedOnly) params.set("verified", "eq.true");
  const source = normalizeSourceFilter(opts.source);
  if (source && SOURCE_COLUMN[source]) params.set("source", `eq.${SOURCE_COLUMN[source]}`);
  return `${base}/rest/v1/drop_subscribers?${params.toString()}`;
}

/* The interest log query for targeted sends. A row is one interest event
   linked to the subscriber; the sender intersects its emails with the
   opted-in, not-unsubscribed subscriber rows below. */
export function interestsUrl(baseUrl, offset, pageSize, options) {
  const opts = options || {};
  const base = String(baseUrl || "").replace(/\/+$/, "");
  if (!/^https?:\/\//i.test(base)) throw new Error("SUPABASE_URL must be an http(s) URL");
  const params = new URLSearchParams({
    select: "email,interest_type,item_slug,item_name,category,event_type,source,created_at",
    order: "created_at.asc",
    limit: String(pageSize),
    offset: String(offset)
  });
  if (opts.interestType) params.set("interest_type", `eq.${String(opts.interestType).trim().toLowerCase()}`);
  if (opts.itemSlug) params.set("item_slug", `eq.${String(opts.itemSlug).trim().toLowerCase()}`);
  const sourceType = SOURCE_INTEREST_TYPE[normalizeSourceFilter(opts.source)];
  if (!opts.interestType && opts.itemSlug && sourceType) params.set("interest_type", `eq.${sourceType}`);
  const category = normalizeCategory(opts.category);
  if (category && category !== "all") params.set("category", `eq.${category}`);
  return `${base}/rest/v1/subscriber_interests?${params.toString()}`;
}

export function matchesInterestRow(row, options) {
  const opts = options || {};
  if (!row || typeof row !== "object") return false;
  if (!EMAIL_RE.test(normalizeEmail(row.email))) return false;
  const type = String(row.interest_type || "").trim().toLowerCase();
  const slug = String(row.item_slug || "").trim().toLowerCase();
  if (opts.interestType && type !== String(opts.interestType).trim().toLowerCase()) return false;
  if (opts.itemSlug && slug !== String(opts.itemSlug).trim().toLowerCase()) return false;
  if (opts.category && !matchesCategory(row, opts.category)) return false;
  return true;
}

/* Read every interest event matching the target filters, page by page, and
   return the set of interested addresses. Returns null when no target filter
   is active so an ordinary broadcast never touches the interest table. */
export async function fetchInterestEmails(options) {
  const opts = options || {};
  const interestType = String(opts.interestType || "").trim().toLowerCase();
  const itemSlug = String(opts.itemSlug || "").trim().toLowerCase() || sourceItemSlug(opts.source);
  const category = normalizeCategory(opts.category);
  const source = normalizeSourceFilter(opts.source);
  if (!interestType && !itemSlug) return null;
  const effectiveInterestType = interestType || (itemSlug ? SOURCE_INTEREST_TYPE[source] || "" : "");
  const fetchImpl = opts.fetchImpl || fetch;
  const pageSize = Math.max(1, Math.min(SUPABASE_PAGE_SIZE, Number(opts.pageSize) || SUPABASE_PAGE_SIZE));
  const emails = new Set();
  for (let offset = 0; ; offset += pageSize) {
    const res = await fetchImpl(interestsUrl(opts.supabaseUrl, offset, pageSize, { interestType: effectiveInterestType, itemSlug, category, source }), {
      headers: {
        apikey: String(opts.serviceKey || ""),
        Authorization: `Bearer ${String(opts.serviceKey || "")}`,
        Accept: "application/json"
      }
    });
    if (!res || !res.ok) {
      const body = res && typeof res.text === "function" ? await res.text().catch(() => "") : "";
      throw new Error(`interest read failed: HTTP ${res ? res.status : 0} ${body}`.trim());
    }
    const page = await res.json();
    if (!Array.isArray(page) || page.length === 0) break;
    for (const row of page) {
      if (matchesInterestRow(row, { interestType: effectiveInterestType, itemSlug, category })) emails.add(normalizeEmail(row.email));
    }
    if (page.length < pageSize) break;
  }
  return emails;
}

/* Read every opted-in address, page by page. The service-role key bypasses RLS
   and is the only reader of the list. */
export async function fetchSubscribers(options) {
  const opts = options || {};
  const fetchImpl = opts.fetchImpl || fetch;
  const pageSize = Math.max(1, Math.min(SUPABASE_PAGE_SIZE, Number(opts.pageSize) || SUPABASE_PAGE_SIZE));
  const limit = Number(opts.limit) > 0 ? Number(opts.limit) : Infinity;
  const rows = [];

  for (let offset = 0; rows.length < limit; offset += pageSize) {
    const res = await fetchImpl(subscribersUrl(opts.supabaseUrl, offset, pageSize, opts), {
      headers: {
        apikey: String(opts.serviceKey || ""),
        Authorization: `Bearer ${String(opts.serviceKey || "")}`,
        Accept: "application/json"
      }
    });
    if (!res || !res.ok) {
      const body = res && typeof res.text === "function" ? await res.text().catch(() => "") : "";
      throw new Error(`subscriber read failed: HTTP ${res ? res.status : 0} ${body}`.trim());
    }
    const page = await res.json();
    if (!Array.isArray(page) || page.length === 0) break;
    rows.push(...page);
    if (page.length < pageSize) break;
  }
  const targetEmails = opts.targetEmails instanceof Set ? opts.targetEmails : null;
  const filtered = rows.filter((row) => {
    if (!row || typeof row !== "object") return false;
    if (row.opted_in === false || row.unsubscribed === true) return false;
    if (targetEmails && !targetEmails.has(normalizeEmail(row.email))) return false;
    if (!matchesSourceFilter(row, opts.source)) return false;
    return matchesCategory(row, opts.category || "all");
  });
  return filtered.slice(0, limit);
}

export function recipientMessage(email, announcement, from, schedule) {
  const message = {
    from,
    to: [email],
    subject: announcement.subject,
    html: announcement.html,
    text: announcement.text
  };
  if (schedule) message.scheduled_at = schedule;
  return message;
}

/* Send in batches of `batchSize` through Resend's batch endpoint. A refused
   batch is recorded and the rest still go out. */
export async function sendAnnouncement(options) {
  const opts = options || {};
  const fetchImpl = opts.fetchImpl || fetch;
  const from = String(opts.from || "").trim();
  if (!from) throw new Error("a sender address (RESEND_FROM or --from) is required");
  if (!opts.apiKey) throw new Error("RESEND_API_KEY is required");
  const batchSize = Math.max(1, Math.min(RESEND_BATCH_MAX, Number(opts.batchSize) || RESEND_BATCH_MAX));
  const emails = opts.emails || [];
  const schedule = normalizeSchedule(opts.schedule || opts.scheduledAt);
  const batches = chunk(emails, batchSize);
  const failures = [];
  let sent = 0;

  for (let index = 0; index < batches.length; index += 1) {
    const batch = batches[index];
    const body = batch.map((email) => recipientMessage(email, opts.announcement, from, schedule));
    let res;
    try {
      res = await fetchImpl(RESEND_BATCH_URL, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${opts.apiKey}`,
          "Content-Type": "application/json",
          Accept: "application/json"
        },
        body: JSON.stringify(body)
      });
    } catch (error) {
      failures.push({ batch: index + 1, count: batch.length, status: 0, error: (error && error.message) || "network error" });
      continue;
    }
    if (!res || !res.ok) {
      let detail = "";
      try { detail = res && typeof res.text === "function" ? await res.text() : ""; } catch (error) { detail = ""; }
      failures.push({ batch: index + 1, count: batch.length, status: res ? res.status : 0, error: detail || "request refused" });
      continue;
    }
    sent += batch.length;
    if (typeof opts.onBatch === "function") opts.onBatch({ batch: index + 1, total: batches.length, count: batch.length });
  }

  return { sent, batches: batches.length, failures };
}

/* Whole run, with injection points so the tests can exercise it offline. */
export async function runAnnouncement(options) {
  const opts = options || {};
  const fetchImpl = opts.fetchImpl || fetch;
  const log = opts.log || (() => {});
  const announcement = opts.announcement || buildAnnouncement(opts);
  const interestType = String(opts.interestType || "").trim().toLowerCase();
  const source = normalizeSourceFilter(opts.source);
  const itemSlug = String(opts.itemSlug || "").trim().toLowerCase() || sourceItemSlug(source);
  const category = normalizeCategory(opts.category);
  const schedule = normalizeSchedule(opts.schedule || opts.scheduledAt);
  const testEmail = normalizeEmail(opts.testEmail);
  if (testEmail && !EMAIL_RE.test(testEmail)) throw new Error("test email must be a valid address");
  const unlockAt = DROP_UNLOCKS[itemSlug];
  if (unlockAt) {
    const unlockMs = Date.parse(unlockAt);
    if (schedule && Date.parse(schedule) < unlockMs) {
      throw new Error(`refusing to schedule ${itemSlug} before unlock (${unlockAt})`);
    }
    if (!opts.dryRun) {
      const nowMs = opts.now != null ? Date.parse(opts.now) : Date.now();
      const sendMs = schedule ? Date.parse(schedule) : nowMs;
      if (sendMs < unlockMs) {
        throw new Error(`refusing to send ${itemSlug} before unlock (${unlockAt}) — pass --schedule ${unlockAt}`);
      }
    }
  }

  let emails;
  let targetEmails = null;
  let rows = [];
  if (testEmail) {
    /* A test send never touches the audience list: only the named address. */
    emails = [testEmail];
  } else {
    targetEmails = await fetchInterestEmails({
      supabaseUrl: opts.supabaseUrl,
      serviceKey: opts.serviceKey,
      pageSize: opts.pageSize,
      interestType,
      itemSlug,
      category,
      source,
      fetchImpl
    });
    rows = await fetchSubscribers({
      supabaseUrl: opts.supabaseUrl,
      serviceKey: opts.serviceKey,
      pageSize: opts.pageSize,
      limit: opts.limit,
      category,
      source,
      verifiedOnly: opts.verifiedOnly,
      targetEmails,
      fetchImpl
    });
    emails = dedupeEmails(rows);
  }
  const batchSize = Math.max(1, Math.min(RESEND_BATCH_MAX, Number(opts.batchSize) || RESEND_BATCH_MAX));
  const plan = {
    subject: announcement.subject,
    type: announcement.type,
    category: announcement.category || (category === "all" ? undefined : category),
    url: announcement.url,
    source: source || undefined,
    item: itemSlug || undefined,
    schedule: schedule || undefined,
    testEmail: testEmail || undefined,
    recipients: emails.length,
    batches: chunk(emails, batchSize).length,
    batchSize
  };

  log(`subject: ${plan.subject}`);
  log(`type: ${plan.type}`);
  log(`category: ${category}`);
  log(`url: ${plan.url}`);
  if (source) log(`source: ${source}`);
  if (itemSlug) log(`item: ${itemSlug}`);
  if (schedule) log(`schedule: ${schedule}`);
  if (interestType || itemSlug || (category && category !== "all")) {
    const shownType = interestType || (itemSlug ? SOURCE_INTEREST_TYPE[source] || "" : "");
    log(`target: interest_type=${shownType || "*"} item_slug=${itemSlug || "*"} category=${category || "all"}`);
  }
  if (testEmail) log(`test email: ${maskEmail(testEmail)} (only this address; audience list not read)`);
  if (targetEmails) log(`interest matches: ${targetEmails.size} address(es) before consent/unsubscribe filter`);
  log(`recipients: ${plan.recipients} (deduplicated)`);
  log(`batches: ${plan.batches} x up to ${plan.batchSize}`);
  emails.slice(0, 3).forEach((email) => log(`  sample: ${maskEmail(email)}`));

  if (opts.dryRun) {
    emails.forEach((email) => log(`  email: ${email}`));
    log("dry run — nothing was sent (pass --yes to send)");
    return { ...plan, dryRun: true, sent: 0, failures: [] };
  }
  if (!emails.length) {
    log("no opted-in subscribers — nothing to send");
    return { ...plan, dryRun: false, sent: 0, failures: [] };
  }

  const result = await sendAnnouncement({
    emails, announcement, apiKey: opts.apiKey, from: opts.from, batchSize, fetchImpl, schedule,
    onBatch: ({ batch, total, count }) => log(`  batch ${batch}/${total} accepted (${count})`)
  });

  log(`sent: ${result.sent} / ${emails.length}`);
  if (result.failures.length) {
    log(`failed batches: ${result.failures.length}`);
    result.failures.forEach((failure) => {
      log(`  batch ${failure.batch} (${failure.count} emails) → HTTP ${failure.status}: ${failure.error}`);
    });
  }
  return { ...plan, dryRun: false, ...result };
}

async function main() {
  console.error("Marketing broadcasts are disabled. Email is used only for verification/auth codes (OTP).");
  return 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().then((code) => { process.exitCode = code; });
}
