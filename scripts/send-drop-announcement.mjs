#!/usr/bin/env node
/* Send one drop announcement to every opted-in subscriber.

   Reads `drop_subscribers` from Supabase (service role key, opted_in = true),
   de-duplicates the addresses, and sends the same announcement through Resend
   in batches. It is a dry run unless `--yes` is passed, so a copy-paste cannot
   mail the list by accident.

   Usage:
     SUPABASE_URL=https://<ref>.supabase.co \
     SUPABASE_SERVICE_ROLE_KEY=... \
     RESEND_API_KEY=... \
     RESEND_FROM="kyrolll <drops@kyrolll.store>" \
     node scripts/send-drop-announcement.mjs \
       --type beat \
       --category beats \
       --subject "NEW DROP — FLESH" \
       --summary "A new free exclusive just landed in the archive." \
       --url "https://www.kyrolll.store/?focus=flesh"

   Flags:
     --type beat|plugin     Which catalog the drop belongs to (default: beat)
     --category NAME        Activity category: all|beats|app_and_drops|support
     --interest-type KIND   Only subscribers with this interest event:
                            beat|plugin|app_download|update
     --item-slug SLUG       Only subscribers interested in this exact item
                            (e.g. meltdown-mt-201, kyrolll-soul, a beat slug)
     --test-email ADDRESS   Send/preview only to this address; never reads the
                            subscriber list. Still a dry run without --yes.
     --verified-only        Only verified addresses
     --subject "..."        Email subject line
     --summary "..."        One or two short sentences
     --url "https://..."    Where the email points
     --batch-size N         Emails per Resend request (default 100, max 100)
     --limit N              Stop after N recipients (a test run)
     --from "..."           Override RESEND_FROM
     --dry-run              Force a dry run (default when --yes is absent)
     --yes                  Really send

   The HTML body is rendered from scripts/email-template.html: the dark-glass
   editorial card with the lowercase kyrolll wordmark and flower emblem.

   Exit code is 0 only when every batch was accepted; a refused batch is
   reported and the run exits 1.
*/
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

export const RESEND_BATCH_MAX = 100;
export const SUPABASE_PAGE_SIZE = 1000;
export const SOURCES = ["beat", "plugin"];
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
    "kyrolll — WORLD IS JUST FOR YOU",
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
      case "--category": {
        const category = normalizeCategory(next());
        if (category !== "all" && CATEGORIES.indexOf(category) === -1) {
          throw new Error(`category must be one of: all, ${CATEGORIES.join(", ")}`);
        }
        args.category = category;
        break;
      }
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
  const itemSlug = String(opts.itemSlug || "").trim().toLowerCase();
  const category = normalizeCategory(opts.category);
  if (!interestType && !itemSlug) return null;
  const fetchImpl = opts.fetchImpl || fetch;
  const pageSize = Math.max(1, Math.min(SUPABASE_PAGE_SIZE, Number(opts.pageSize) || SUPABASE_PAGE_SIZE));
  const emails = new Set();
  for (let offset = 0; ; offset += pageSize) {
    const res = await fetchImpl(interestsUrl(opts.supabaseUrl, offset, pageSize, { interestType, itemSlug, category }), {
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
      if (matchesInterestRow(row, { interestType, itemSlug, category })) emails.add(normalizeEmail(row.email));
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
    return matchesCategory(row, opts.category || "all");
  });
  return filtered.slice(0, limit);
}

export function recipientMessage(email, announcement, from) {
  return {
    from,
    to: [email],
    subject: announcement.subject,
    html: announcement.html,
    text: announcement.text
  };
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
  const batches = chunk(emails, batchSize);
  const failures = [];
  let sent = 0;

  for (let index = 0; index < batches.length; index += 1) {
    const batch = batches[index];
    const body = batch.map((email) => recipientMessage(email, opts.announcement, from));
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
  const itemSlug = String(opts.itemSlug || "").trim().toLowerCase();
  const category = normalizeCategory(opts.category);
  const testEmail = normalizeEmail(opts.testEmail);
  if (testEmail && !EMAIL_RE.test(testEmail)) throw new Error("test email must be a valid address");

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
      fetchImpl
    });
    rows = await fetchSubscribers({
      supabaseUrl: opts.supabaseUrl,
      serviceKey: opts.serviceKey,
      pageSize: opts.pageSize,
      limit: opts.limit,
      category,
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
    testEmail: testEmail || undefined,
    recipients: emails.length,
    batches: chunk(emails, batchSize).length,
    batchSize
  };

  log(`subject: ${plan.subject}`);
  log(`type: ${plan.type}`);
  log(`category: ${category}`);
  log(`url: ${plan.url}`);
  if (interestType || itemSlug || (category && category !== "all")) {
    log(`target: interest_type=${interestType || "*"} item_slug=${itemSlug || "*"} category=${category || "all"}`);
  }
  if (testEmail) log(`test email: ${maskEmail(testEmail)} (only this address; audience list not read)`);
  if (targetEmails) log(`interest matches: ${targetEmails.size} address(es) before consent/unsubscribe filter`);
  log(`recipients: ${plan.recipients} (deduplicated)`);
  log(`batches: ${plan.batches} x up to ${plan.batchSize}`);
  emails.slice(0, 3).forEach((email) => log(`  sample: ${maskEmail(email)}`));

  if (opts.dryRun) {
    log("dry run — nothing was sent (pass --yes to send)");
    return { ...plan, dryRun: true, sent: 0, failures: [] };
  }
  if (!emails.length) {
    log("no opted-in subscribers — nothing to send");
    return { ...plan, dryRun: false, sent: 0, failures: [] };
  }

  const result = await sendAnnouncement({
    emails, announcement, apiKey: opts.apiKey, from: opts.from, batchSize, fetchImpl,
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
  const args = parseArgs(process.argv.slice(2));
  if (args.help) {
    console.log("See the header of scripts/send-drop-announcement.mjs for usage.");
    return 0;
  }
  const env = process.env;
  const dryRun = args.dryRun || !args.yes;
  const from = args.from || env.RESEND_FROM || "";

  let result;
  try {
    result = await runAnnouncement({
      type: args.type,
      category: args.category,
      interestType: args.interestType,
      itemSlug: args.itemSlug,
      testEmail: args.testEmail,
      verifiedOnly: args.verifiedOnly,
      subject: args.subject,
      summary: args.summary,
      url: args.url,
      supabaseUrl: env.SUPABASE_URL,
      serviceKey: env.SUPABASE_SERVICE_ROLE_KEY,
      apiKey: env.RESEND_API_KEY,
      from,
      batchSize: args.batchSize,
      limit: args.limit,
      dryRun,
      log: (line) => console.log(line)
    });
  } catch (error) {
    console.error(`announcement failed: ${(error && error.message) || error}`);
    return 1;
  }
  return result.failures.length ? 1 : 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().then((code) => { process.exitCode = code; });
}
