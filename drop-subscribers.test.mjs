/* Offline checks for the shared drop-subscriber store: the Supabase migration
   contract, the browser bridge (window.KYROlll_SUBSCRIBERS), the storefront
   wiring, and the Resend bulk sender's payload, de-duplication and batching.

   Nothing here touches the network: fetch is always a stub. Run with
   `node --test drop-subscribers.test.mjs`. */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import {
  CATEGORIES,
  INTEREST_TYPES,
  RESEND_BATCH_MAX,
  buildAnnouncement,
  chunk,
  dedupeEmails,
  fetchInterestEmails,
  interestsUrl,
  maskEmail,
  matchesCategory,
  matchesInterestRow,
  normalizeEmail,
  parseArgs,
  runAnnouncement,
  subscribersUrl,
} from "./scripts/send-drop-announcement.mjs";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");

/* A value that crossed the vm boundary carries the sandbox's prototypes, so it
   is compared as plain data. */
const plain = (value) => JSON.parse(JSON.stringify(value));

const jsonResponse = (body, status = 200) => ({
  ok: status >= 200 && status < 300,
  status,
  json: () => Promise.resolve(body),
  text: () => Promise.resolve(typeof body === "string" ? body : JSON.stringify(body)),
});

function subscribersContext(config, fetchImpl) {
  const calls = [];
  const window = {
    KYROlll_SUPABASE: config,
    fetch: fetchImpl || ((url, options) => {
      calls.push({ url: String(url), options });
      return Promise.resolve(jsonResponse(null));
    }),
  };
  vm.runInContext(read("./supabase-subscribers.js"), vm.createContext({ window }));
  return { api: window.KYROlll_SUBSCRIBERS, calls };
}

test("the migration creates one normalised, opt-in-only subscriber table", () => {
  const sql = read("./supabase/migrations/20261213120000_drop_subscribers.sql");

  assert.match(sql, /create table if not exists public\.drop_subscribers/);
  for (const column of ["id uuid", "email text", "source text", "opted_in boolean", "verified boolean", "created_at timestamptz"]) {
    assert.ok(sql.includes(column), `the table declares ${column}`);
  }
  assert.match(sql, /constraint drop_subscribers_email_unique unique \(email\)/, "one row per address");
  assert.match(sql, /constraint drop_subscribers_email_normalised check \(email = lower\(btrim\(email\)\)\)/,
    "stored addresses are lower-cased and trimmed");
  assert.match(sql, /check \(source in \('beat', 'app', 'plugin'\)\)/, "only the known sources are stored");
  assert.match(sql, /alter table public\.drop_subscribers enable row level security/);
  assert.match(sql, /revoke all on table public\.drop_subscribers from anon, authenticated/,
    "the browser can never read the list");
  assert.match(sql, /create policy "drop_subscribers anon opt-in insert"[\s\S]*?with check \(\s*opted_in is true/,
    "the insert policy only accepts a real opt-in");
  assert.match(sql, /create policy "drop_subscribers no public read"[\s\S]*?using \(false\)/,
    "no public SELECT policy hands out addresses");
  assert.match(sql, /security definer[\s\S]*?set search_path = public, pg_temp/,
    "the upsert RPC is definer-scoped with a pinned search path");
  assert.match(sql, /on conflict \(email\) do update/, "a repeat submission updates the one row");
  assert.match(sql, /grant execute on function public\.subscribe_drop_subscriber\(text, text, boolean, boolean\)\s*to anon, authenticated, service_role/);
});

const CONTEXT_SQL = "./supabase/migrations/20261213130000_subscriber_context_and_support.sql";
const TICKET_SQL = "./supabase/migrations/20261213140000_drop_support_ticket_name.sql";

test("the context migration extends the one subscriber row and keeps it locked", () => {
  const sql = read(CONTEXT_SQL);

  for (const column of [
    "add column if not exists section text",
    "add column if not exists item_id text",
    "add column if not exists item_title text",
    "add column if not exists metadata jsonb",
  ]) {
    assert.ok(sql.includes(column), `the table gains ${column}`);
  }
  assert.match(sql, /check \(section in \('FREE BEATS', 'STUDIO TOOLS'\)\)/, "only the store's own sections are stored");
  assert.match(sql, /check \(jsonb_typeof\(metadata\) = 'object'\)/, "metadata is always an object");
  assert.match(sql, /drop function if exists public\.subscribe_drop_subscriber\(text, text, boolean, boolean\)/,
    "the narrow RPC is replaced, not overloaded");
  assert.match(sql, /p_section text default 'FREE BEATS'[\s\S]*?p_metadata jsonb default '\{\}'::jsonb/,
    "the wider RPC keeps every new argument optional");
  assert.match(sql, /if coalesce\(p_opted_in, true\) is not true then\s*return;/, "a clear consent box still stores nothing");
  assert.match(sql, /if v_section not in \('FREE BEATS', 'STUDIO TOOLS'\)/, "an unknown section is refused");
  assert.match(sql, /if jsonb_typeof\(v_metadata\) <> 'object' or octet_length\(v_metadata::text\) > 4000/,
    "an oversized or unshaped metadata blob is dropped");
  assert.match(sql, /on conflict \(email\) do update/, "one address is still one row");
  assert.match(sql, /section = excluded\.section/, "a later submission refreshes the context");
  assert.match(sql, /verified = public\.drop_subscribers\.verified or excluded\.verified/, "a verified row never loses its mark");
});

test("the support migration keeps tickets out of the address register", () => {
  const sql = read(CONTEXT_SQL);

  assert.match(sql, /create table if not exists public\.support_tickets/);
  for (const column of ["id uuid primary key", "email text not null", "subject text not null", "message text not null", "context jsonb", "created_at timestamptz"]) {
    assert.ok(sql.includes(column), `the ticket table declares ${column}`);
  }
  assert.match(sql, /alter table public\.support_tickets enable row level security/);
  assert.match(sql, /revoke all on table public\.support_tickets from anon, authenticated/, "the browser can never read a ticket");
  assert.match(sql, /create policy "support_tickets no public read"[\s\S]*?using \(false\)/, "no public SELECT policy hands out tickets");
  assert.match(sql, /create or replace function public\.submit_support_ticket\([\s\S]*?security definer[\s\S]*?set search_path = public, pg_temp/,
    "the ticket RPC is definer-scoped with a pinned search path");
  assert.match(sql, /grant execute on function public\.submit_support_ticket\(text, text, text, text, jsonb\)\s*to anon, authenticated, service_role/);
  assert.doesNotMatch(sql, /insert into public\.drop_subscribers[\s\S]{0,200}support/i, "a ticket never lands in the subscriber table");
});

test("the ticket table drops the unused name column and its RPC no longer takes one", () => {
  const sql = read(TICKET_SQL);

  assert.match(sql, /alter table public\.support_tickets\s*drop column if exists name/,
    "the column is removed, not left behind");
  assert.match(sql, /drop function if exists public\.submit_support_ticket\(text, text, text, text, jsonb\)/,
    "the old five-argument signature goes before the column does");
  assert.match(sql, /create or replace function public\.submit_support_ticket\(\s*p_email text,\s*p_subject text,\s*p_message text,\s*p_context jsonb default '\{\}'::jsonb\s*\)/,
    "the replacement takes address, subject, message and context only");
  assert.match(sql, /insert into public\.support_tickets \(email, subject, message, context\)/,
    "the insert never names a column that no longer exists");
  assert.doesNotMatch(sql, /\bp_name\b|\bv_name\b|\b(name,|, name)\b/, "no name value survives in the RPC");
  assert.match(sql, /grant execute on function public\.submit_support_ticket\(text, text, text, jsonb\)\s*to anon, authenticated, service_role/);
});

test("the browser bridge normalises an address and writes it through the RPC", async () => {
  const { api, calls } = subscribersContext({
    url: "https://store.supabase.co/", anonKey: "publishable-key",
  });

  assert.equal(normalizeEmail("  Fan@Example.COM "), "fan@example.com");
  assert.equal(api.normalizeEmail("  Fan@Example.COM "), "fan@example.com");
  assert.equal(api.normalizeSource("BEAT"), "beat");
  assert.equal(api.normalizeSource("mailing"), "", "an unknown source is refused");
  assert.equal(api.endpointUrl(), "https://store.supabase.co/rest/v1/rpc/subscribe_drop_subscriber");

  const result = await api.save({ email: "  Fan@Example.COM ", source: "beat", optedIn: true, verified: true });
  assert.deepEqual(plain(result), { ok: true });
  assert.equal(calls.length, 1, "one write per submission");
  assert.equal(calls[0].url, "https://store.supabase.co/rest/v1/rpc/subscribe_drop_subscriber");
  assert.equal(calls[0].options.method, "POST");
  assert.equal(calls[0].options.headers.apikey, "publishable-key");
  assert.equal(calls[0].options.headers.Authorization, "Bearer publishable-key");
  assert.deepEqual(JSON.parse(calls[0].options.body), {
    p_email: "fan@example.com",
    p_source: "beat",
    p_opted_in: true,
    p_verified: true,
    p_section: "FREE BEATS",
    p_item_id: null,
    p_item_title: null,
    p_metadata: {},
  });
});

test("the bridge sends the section, the item and a bounded metadata record", () => {
  const { api } = subscribersContext({ url: "https://store.supabase.co", anonKey: "key" });

  const beat = api.payloadFor({
    email: "Fan@Example.com", source: "beat", optedIn: true, verified: true,
    section: "FREE BEATS", itemId: "beat-9", itemTitle: "[FREE 100%] FLESH",
    metadata: { surface: "beat gate", package: "exclusive", beat: { bpm: 130, key: "AM" }, actions: ["email gate"] },
  });
  assert.equal(beat.p_section, "FREE BEATS");
  assert.equal(beat.p_item_id, "beat-9");
  assert.equal(beat.p_item_title, "[FREE 100%] FLESH");
  assert.deepEqual(plain(beat.p_metadata), {
    surface: "beat gate", package: "exclusive", beat: { bpm: 130, key: "AM" }, actions: ["email gate"],
  });

  const app = api.payloadFor({ email: "a@b.co", source: "app", itemId: "macArm64", itemTitle: "kyrolll MANAGER" });
  assert.equal(app.p_section, "STUDIO TOOLS", "the app gate belongs to STUDIO TOOLS without being told");
  assert.equal(api.payloadFor({ email: "a@b.co", source: "plugin" }).p_section, "STUDIO TOOLS");
  assert.equal(api.normalizeSection("free beats", "app"), "FREE BEATS", "an explicit section wins");
  assert.equal(api.normalizeSection("merch", "beat"), "FREE BEATS", "an unknown section falls back to the source");

  const dirty = api.cleanMetadata({
    surface: "beat gate",
    nested: { a: 1, b: { deep: true } },
    list: ["one", "two", { bad: true }, 3],
    huge: "x".repeat(500),
    func: function () {},
    nothing: null,
    ["k".repeat(60)]: "wide key",
  });
  assert.deepEqual(plain(dirty), {
    surface: "beat gate",
    nested: { a: 1 },
    list: ["one", "two", 3],
    huge: "x".repeat(300),
  });
  assert.deepEqual(plain(api.cleanMetadata(null)), {});
  assert.deepEqual(plain(api.cleanMetadata(["nope"])), {}, "metadata is an object or nothing");
});

test("the desk writes a ticket through its own RPC, not the subscriber register", async () => {
  const { api, calls } = subscribersContext({ url: "https://store.supabase.co/", anonKey: "publishable-key" });

  assert.equal(api.ticketEndpointUrl(), "https://store.supabase.co/rest/v1/rpc/submit_support_ticket");
  const result = await api.submitTicket({
    email: "Fan@Example.com", subject: "Download help", message: "The WAV did not save on my phone.",
    context: { surface: "support desk", page: "/support.html" },
  });
  assert.equal(result.ok, true);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, "https://store.supabase.co/rest/v1/rpc/submit_support_ticket");
  assert.deepEqual(JSON.parse(calls[0].options.body), {
    p_email: "fan@example.com",
    p_subject: "Download help",
    p_message: "The WAV did not save on my phone.",
    p_context: { surface: "support desk", page: "/support.html" },
  });

  const short = subscribersContext({ url: "https://store.supabase.co", anonKey: "key" });
  assert.equal((await short.api.submitTicket({ email: "a@b.co", subject: "hi", message: "too short" })).skipped, true,
    "a ticket that fails validation is never sent");
  assert.equal(short.calls.length, 0);

  const unconfigured = subscribersContext({ url: "", anonKey: "key" });
  assert.equal((await unconfigured.api.submitTicket({ email: "a@b.co", subject: "Help", message: "Long enough text." })).skipped, true,
    "a preview falls back instead of posting into nothing");
});

test("the bridge never writes without consent and never throws", async () => {
  const configured = { url: "https://store.supabase.co", anonKey: "key" };

  const optedOut = subscribersContext(configured);
  assert.deepEqual(plain(await optedOut.api.save({ email: "a@b.co", source: "beat", optedIn: false })),
    { ok: false, skipped: true, reason: "not opted in" });
  assert.equal(optedOut.calls.length, 0, "a clear consent box stores nothing");

  const badEmail = subscribersContext(configured);
  assert.equal((await badEmail.api.save({ email: "not-an-address", source: "beat", optedIn: true })).skipped, true);
  assert.equal(badEmail.calls.length, 0);

  const unconfigured = subscribersContext({ url: "", anonKey: "key" });
  assert.equal((await unconfigured.api.save({ email: "a@b.co", source: "app", optedIn: true })).skipped, true,
    "a local preview with Supabase off writes nothing");

  const refused = subscribersContext(configured, () => Promise.resolve(jsonResponse("nope", 500)));
  assert.deepEqual(plain(await refused.api.save({ email: "a@b.co", source: "app", optedIn: true })),
    { ok: false, error: "HTTP 500" });

  const offline = subscribersContext(configured, () => Promise.reject(new Error("offline")));
  assert.deepEqual(plain(await offline.api.save({ email: "a@b.co", source: "app", optedIn: true })),
    { ok: false, error: "offline" });

  assert.equal(subscribersContext(configured).api.payloadFor({ email: "X@Y.IO" }).p_source, "beat",
    "no source means the beat gate");
});

test("both storefront gates write their opt-in to the register, not Formspree", () => {
  const downloads = read("./downloads.js");
  const studio = read("./studio.js");
  const index = read("./index.html");
  const download = read("./download.html");

  assert.match(downloads, /saveDropSubscriber\(email, "beat", optin, true, beatSubscriberContext\(beat, pack, serial\)\)/,
    "the beat gate records a beat opt-in with its context");
  assert.match(downloads, /KYROlll_SUBSCRIBERS/, "the beat gate uses the shared bridge");
  assert.match(downloads, /section: "FREE BEATS"/, "the beat opt-in names its section");
  assert.match(downloads, /itemId: beat && beat\.id[\s\S]*?itemTitle: beat && beat\.title/, "the beat is the item");
  assert.match(downloads, /surface: "beat gate"/, "the flow is recorded in metadata");
  assert.match(studio, /recordAppSubscriber/, "the MANAGER gate records its own opt-in");
  assert.match(studio, /section: "STUDIO TOOLS"/, "the MANAGER opt-in names its section");
  assert.match(studio, /product: "kyrolll MANAGER"[\s\S]*?build: \{ key: key, file: file/, "the released build is the item context");
  assert.match(studio, /\/plugin\/i\.test\(String\(key \|\| ""\)\) \? "plugin" : "app"/,
    "a plug-in build is tagged as such");
  assert.doesNotMatch(studio, /appFormspreeEndpoint|APP_FORMSPREE_ENDPOINT/, "the app gate no longer posts to Formspree");
  assert.doesNotMatch(read("./catalog.js"), /appFormspreeEndpoint/, "the retired app form is gone from the catalog");

  for (const page of [index, download]) {
    assert.match(page, /<script src="supabase-subscribers\.js\?v=\d+"><\/script>/, "the bridge ships on every gated page");
  }
});

test("the support desk stores a ticket in Supabase and keeps its fallback", () => {
  const support = read("./support.js");
  const supportPage = read("./support.html");

  assert.match(support, /submitTicket\(\{/, "the desk writes through the ticket RPC");
  assert.match(support, /var SUPPORT_ENDPOINT = "https:\/\/formspree\.io\/f\/mrpplrlg"/,
    "the desk's own form stays as the preview fallback");
  assert.match(support, /if \(supabaseOnline\(\)\) \{[\s\S]*?submitTicket[\s\S]*?\}[\s\S]*?fetch\(endpoint\(\)/,
    "Supabase is used first and only one channel is posted to");
  assert.doesNotMatch(support, /subscribe_drop_subscriber|rest\/v1\/drop_subscribers/, "a ticket never touches the address register");
  assert.match(supportPage, /<script src="supabase-config\.js\?v=\d+"><\/script>/, "the desk knows the project URL");
  assert.match(supportPage, /<script src="supabase-subscribers\.js\?v=\d+"><\/script>/, "the desk loads the bridge");
});

test("announcement addresses are normalised and de-duplicated", () => {
  const emails = dedupeEmails([
    { email: "Fan@Example.com" },
    "fan@example.com ",
    { email: " FAN@EXAMPLE.COM" },
    "second@list.io",
    "not-an-address",
    { email: "" },
    null,
  ]);
  assert.deepEqual(emails, ["fan@example.com", "second@list.io"]);
  assert.deepEqual(dedupeEmails([]), []);
  assert.equal(maskEmail("Fan@Example.com"), "f***@example.com");
});

test("announcements batch the way Resend expects", () => {
  const emails = Array.from({ length: 250 }, (_, i) => `fan${i}@list.io`);
  const batches = chunk(emails, 100);
  assert.deepEqual(batches.map((batch) => batch.length), [100, 100, 50]);
  assert.equal(RESEND_BATCH_MAX, 100, "batches never exceed the provider limit");
  assert.equal(chunk(emails, 1000)[0].length, 250, "an oversized request is clamped by the sender, not the chunker");
});

test("the announcement payload names the drop type, escapes copy and points at the drop", () => {
  const beat = buildAnnouncement({
    subject: "NEW DROP — FLESH",
    type: "beat",
    summary: "A free exclusive just landed <in> the archive & it is gone once.",
    url: "https://www.kyrolll.store/?focus=flesh",
  });
  assert.equal(beat.subject, "NEW DROP — FLESH");
  assert.equal(beat.kicker, "kyrolll BEAT DROP");
  assert.equal(beat.category, "beats");
  assert.match(beat.text, /OPEN THE DROP: https:\/\/www\.kyrolll\.store\/\?focus=flesh/);
  assert.match(beat.html, /&lt;in&gt; the archive &amp; it is gone once\./);
  assert.match(beat.html, /href="https:\/\/www\.kyrolll\.store\/\?focus=flesh"/);
  assert.doesNotMatch(beat.html, /<in>/, "subscriber copy cannot inject markup");
  assert.match(beat.html, /assets\/kyrolll-logo\.png/, "the branded template carries the flower emblem");
  assert.match(beat.html, /font-family:Georgia/, "the editorial card uses the serif display headline");
  assert.match(beat.html, /background-image:linear-gradient/, "the card is the dark-glass treatment");
  assert.match(beat.html, /CATEGORY · BEATS/, "the category is printed on the card");
  assert.match(beat.html, />kyrolll<\/span>/, "the wordmark stays lowercase kyrolll");
  assert.doesNotMatch(beat.html, /kyroill/, "the store domain is spelled kyrolll");
  assert.doesNotMatch(beat.text, /kyroill/, "the text part carries the right domain");

  const plugin = buildAnnouncement({
    subject: "SOUL 2.0", type: "plugin", summary: "The plug-in update is live.",
    url: "https://www.kyrolll.store/?view=tools",
  });
  assert.equal(plugin.kicker, "kyrolll PLUG-IN / APP DROP");
  assert.equal(plugin.category, "app_and_drops");
  assert.match(plugin.text, /OPEN THE TOOLS/);
  assert.match(plugin.html, /CATEGORY · APP &amp; DROPS/);

  const support = buildAnnouncement({
    subject: "SUPPORT", type: "plugin", category: "support", summary: "Support note.",
    url: "https://www.kyrolll.store/support.html",
  });
  assert.equal(support.category, "support");

  assert.throws(() => buildAnnouncement({ subject: "x", summary: "y", type: "merch", url: "https://a.b" }), /type must be one of/);
  assert.throws(() => buildAnnouncement({ subject: "x", summary: "y", type: "beat", url: "not a url" }), /url must be an/);
  assert.throws(() => buildAnnouncement({ subject: "x", summary: "y", type: "beat", category: "merch", url: "https://a.b" }), /category must be one of/);
});

test("the command parses a full drop announcement and defaults to a dry run", () => {
  const args = parseArgs([
    "--type", "plugin", "--subject", "SOUL", "--summary", "Update is live.",
    "--url", "https://www.kyrolll.store/?view=tools", "--batch-size", "25", "--limit", "10",
    "--category", "app_and_drops", "--item-slug", "kyrolll-soul",
    "--test-email", "Tester@Example.com",
  ]);
  assert.equal(args.type, "plugin");
  assert.equal(args.batchSize, 25);
  assert.equal(args.limit, 10);
  assert.equal(args.category, "app_and_drops");
  assert.equal(args.itemSlug, "kyrolll-soul");
  assert.equal(args.testEmail, "tester@example.com");
  assert.equal(args.yes, false, "sending needs an explicit --yes");
  assert.deepEqual(CATEGORIES, ["beats", "app_and_drops", "support"]);
  assert.equal(parseArgs(["--category", "beats"]).category, "beats");
  assert.equal(parseArgs(["--category", "support"]).category, "support");
  assert.equal(parseArgs(["--category", "apps"]).category, "app_and_drops", "legacy aliases collapse to app_and_drops");
  assert.throws(() => parseArgs(["--category", "merch"]), /category must be one of/);
  assert.throws(() => parseArgs(["--test-email", "not-an-address"]), /test email must be a valid address/);
  assert.throws(() => parseArgs(["--subject"]), /needs a value/);
  assert.throws(() => parseArgs(["--bogus"]), /unknown flag/);
  assert.match(subscribersUrl("https://store.supabase.co/", 0, 1000),
    /^https:\/\/store\.supabase\.co\/rest\/v1\/drop_subscribers\?select=email%2Csource%2Csection%2Citem_id%2Citem_title%2Cmetadata%2Cverified%2Cunsubscribed&opted_in=eq\.true&unsubscribed=eq\.false&order=created_at\.asc&limit=1000&offset=0$/);
  assert.equal(matchesCategory({ source: "beat" }, "beats"), true);
  assert.equal(matchesCategory({ source: "plugin", metadata: { category: "plugin_drop" } }, "app_and_drops"), true);
  assert.equal(matchesCategory({ source: "app" }, "app_and_drops"), true);
  assert.equal(matchesCategory({ source: "plugin" }, "beats"), false);
  assert.equal(matchesCategory({ source: "support" }, "support"), true);
  assert.equal(matchesCategory({ source: "beat" }, "support"), false);
});

test("--test-email sends or previews only to that address without reading the list", async () => {
  const reads = [];
  const sends = [];
  const fetchImpl = (url, options = {}) => {
    if (!options.method || options.method === "GET") {
      reads.push(String(url));
      return Promise.resolve(jsonResponse([]));
    }
    const body = JSON.parse(options.body);
    sends.push({ url: String(url), body });
    return Promise.resolve(jsonResponse({ data: [] }));
  };

  const preview = await runAnnouncement({
    subject: "TEST DROP", type: "beat", category: "beats",
    summary: "A test preview.", url: "https://www.kyrolll.store/",
    testEmail: "Tester@Example.com", dryRun: true, fetchImpl, log: () => {},
  });
  assert.equal(preview.dryRun, true);
  assert.equal(preview.recipients, 1);
  assert.equal(preview.testEmail, "tester@example.com");
  assert.equal(reads.length, 0, "a test send never reads the subscriber list");
  assert.equal(sends.length, 0, "dry run sends nothing");

  const live = await runAnnouncement({
    subject: "TEST DROP", type: "beat", category: "beats",
    summary: "A test send.", url: "https://www.kyrolll.store/",
    testEmail: "Tester@Example.com", dryRun: false, fetchImpl, log: () => {},
    supabaseUrl: "https://store.supabase.co", serviceKey: "service-key",
    apiKey: "resend-key", from: "kyrolll <drops@kyrolll.store>",
  });
  assert.equal(reads.length, 0, "the audience is still never touched");
  assert.equal(live.sent, 1);
  assert.equal(sends.length, 1);
  assert.deepEqual(sends[0].body.map((message) => message.to), [["tester@example.com"]]);
});

test("a dry run reads the list, de-duplicates it and sends nothing", async () => {
  const calls = [];
  const fetchImpl = (url) => {
    calls.push(String(url));
    return Promise.resolve(jsonResponse([
      { email: "Fan@Example.com" }, { email: "fan@example.com" }, { email: "two@list.io" },
    ]));
  };
  const lines = [];
  const result = await runAnnouncement({
    subject: "NEW DROP", type: "beat", summary: "It is live.", url: "https://www.kyrolll.store/",
    supabaseUrl: "https://store.supabase.co", serviceKey: "service-key",
    dryRun: true, fetchImpl, log: (line) => lines.push(line),
  });
  assert.equal(result.dryRun, true);
  assert.equal(result.recipients, 2, "the list is de-duplicated before it is counted");
  assert.equal(result.sent, 0);
  assert.equal(calls.length, 1, "one read, no send");
  assert.match(calls[0], /opted_in=eq\.true/, "only opted-in addresses are read");
  assert.ok(lines.some((line) => /recipients: 2/.test(line)));
  assert.ok(lines.some((line) => /t\.\*\*\*|f\*\*\*@example\.com/.test(line)), "samples are masked in the log");
});

test("a real run sends every opted-in address in batches and reports a refused batch", async () => {
  const reads = [];
  const sends = [];
  const rows = Array.from({ length: 120 }, (_, i) => ({ email: `fan${i}@list.io` }));
  const fetchImpl = (url, options = {}) => {
    if (!options.method || options.method === "GET") {
      reads.push(String(url));
      return Promise.resolve(jsonResponse(rows));
    }
    const body = JSON.parse(options.body);
    sends.push({ url: String(url), recipients: body.map((message) => message.to[0]), body });
    if (sends.length === 2) return Promise.resolve(jsonResponse("server error", 500));
    return Promise.resolve(jsonResponse({ data: [] }));
  };
  const result = await runAnnouncement({
    subject: "NEW DROP", type: "beat", summary: "It is live.", url: "https://www.kyrolll.store/",
    supabaseUrl: "https://store.supabase.co", serviceKey: "service-key",
    apiKey: "resend-key", from: "kyrolll <drops@kyrolll.store>", batchSize: 50,
    dryRun: false, fetchImpl, log: () => {},
  });

  assert.equal(reads.length, 1);
  assert.deepEqual(sends.map((send) => send.recipients.length), [50, 50, 20]);
  assert.ok(sends.every((send) => send.url === "https://api.resend.com/emails/batch"));
  assert.equal(sends[0].body[0].from, "kyrolll <drops@kyrolll.store>");
  assert.equal(sends[0].body[0].subject, "NEW DROP");
  assert.equal(new Set(sends.flatMap((send) => send.recipients)).size, 120, "each address is mailed once");
  assert.equal(result.sent, 70, "accepted batches are counted, the refused one is not");
  assert.equal(result.failures.length, 1);
  assert.equal(result.failures[0].status, 500);
  assert.match(result.failures[0].error, /server error/, "the provider's answer is kept for the report");
});


const INTERESTS_SQL = "./supabase/migrations/20261221000000_subscriber_interests.sql";

test("the activity migration unifies categories, sources and the service-role feed", () => {
  const sql = read("./supabase/migrations/20261221120000_activity_feed_and_categories.sql");

  assert.match(sql, /add column if not exists category text/);
  assert.match(sql, /add column if not exists event_type text/);
  assert.match(sql, /add column if not exists message text/);
  assert.match(sql, /check \(category in \('beats', 'app_and_drops', 'support'\)\)/, "three activity categories");
  assert.match(sql, /check \(event_type in \('signup', 'download', 'drop_interest', 'ticket'\)\)/, "four event types");
  assert.match(sql, /check \(source in \('web', 'app', 'manager'\)\)/, "three activity sources");
  assert.ok(sql.indexOf("drop constraint if exists subscriber_interests_source_known") <
    sql.indexOf("set source = case"), "the legacy source check is dropped before rows are rewritten");
  assert.match(sql, /drop function if exists public\.record_subscriber_interest\(text, text, text, text, text, jsonb\)/,
    "the six-argument RPC is replaced, not overloaded");
  assert.match(sql, /create or replace function public\.record_subscriber_interest\([\s\S]*?p_category text default null,[\s\S]*?p_event_type text default null,[\s\S]*?p_message text default ''/);
  assert.match(sql, /grant execute on function\s+public\.record_subscriber_interest\(text, text, text, text, text, jsonb, text, text, text\)\s+to anon, authenticated, service_role/);
  assert.match(sql, /create view public\.activity_feed as/);
  for (const column of ["created_at", "email", "category", "event_type", "source", "item_slug", "item_name", "message", "notes"]) {
    assert.ok(sql.includes(column), `the activity feed surfaces ${column}`);
  }
  assert.match(sql, /from public\.support_tickets t/, "support tickets join the feed");
  assert.match(sql, /'support'::text as category/, "tickets are category support");
  assert.match(sql, /'ticket'::text as event_type/, "tickets are event type ticket");
  assert.match(sql, /t\.message as message/, "the full ticket message is surfaced");
  assert.match(sql, /revoke all on table public\.activity_feed from anon, authenticated/);
  assert.match(sql, /grant select on table public\.activity_feed to service_role/);
});

test("the interest log links every event to the one subscriber row and stays locked", () => {
  const sql = read(INTERESTS_SQL);

  assert.match(sql, /create table if not exists public\.subscriber_interests/);
  for (const column of [
    "id uuid primary key",
    "subscriber_id uuid not null references public.drop_subscribers(id) on delete cascade",
    "email text not null",
    "interest_type text not null",
    "item_slug text not null",
    "item_name text not null",
    "source text not null",
    "metadata jsonb",
    "created_at timestamptz",
  ]) {
    assert.ok(sql.includes(column), `the interest table declares ${column}`);
  }
  assert.match(sql, /check \(interest_type in \('beat', 'plugin', 'app_download', 'update'\)\)/,
    "only the known interest kinds are stored");
  assert.match(sql, /check \(source in \('tools', 'drop', 'beats', 'manager', 'update'\)\)/,
    "only the known interest sources are stored");
  assert.match(sql, /check \(email = lower\(btrim\(email\)\)\)/, "the linked address is normalised");
  assert.match(sql, /alter table public\.subscriber_interests enable row level security/);
  assert.match(sql, /revoke all on table public\.subscriber_interests from anon, authenticated/,
    "the browser can never list interest events");
  assert.match(sql, /create policy "subscriber_interests no public read"[\s\S]*?using \(false\)/,
    "no public SELECT policy hands out events");
  assert.match(sql, /create or replace function public\.record_subscriber_interest\([\s\S]*?security definer[\s\S]*?set search_path = public, pg_temp/,
    "the interest RPC is definer-scoped with a pinned search path");
  assert.match(sql, /if v_subscriber is null then\s*raise exception 'unknown subscriber'/,
    "an interest can never exist without a consenting subscriber row");
  assert.match(sql, /grant execute on function\s+public\.record_subscriber_interest\(text, text, text, text, text, jsonb\)\s*to anon, authenticated, service_role/);
});

test("the bridge logs an interest event only after the subscriber write succeeds", async () => {
  const { api, calls } = subscribersContext({ url: "https://store.supabase.co", anonKey: "key" });

  assert.equal(api.interestEndpointUrl(), "https://store.supabase.co/rest/v1/rpc/record_subscriber_interest");
  assert.equal(INTEREST_TYPES.join(","), "beat,plugin,app_download,update");
  assert.equal(api.normalizeInterestType("PLUGIN"), "plugin");
  assert.equal(api.normalizeInterestType("merch"), "");
  assert.equal(api.normalizeInterestSource("drop", "plugin"), "web", "legacy drop source collapses to web");
  assert.equal(api.normalizeInterestSource("manager", "app_download"), "manager");
  assert.equal(api.normalizeInterestSource("nope", "plugin"), "web", "an unknown source defaults from the type");
  assert.equal(api.normalizeCategory("app_and_drops"), "app_and_drops");
  assert.equal(api.normalizeCategory("plugin_drop", "plugin"), "app_and_drops");
  assert.equal(api.normalizeCategory("", "beat"), "beats");
  assert.equal(api.normalizeEventType("drop_interest", "plugin"), "drop_interest");
  assert.equal(api.normalizeEventType("", "plugin"), "drop_interest");
  assert.equal(api.normalizeEventType("", "beat"), "download");

  const result = await api.save({
    email: "Fan@Example.com", source: "plugin", optedIn: true, verified: false,
    section: "STUDIO TOOLS", itemId: "meltdown-mt-201", itemTitle: "kyrolll MELTDOWN (MT-201)",
    metadata: { surface: "drop notify gate", category: "plugin_drop" },
    interest: { type: "plugin", slug: "Meltdown-MT-201", name: "kyrolll MELTDOWN", source: "drop", metadata: { dropId: "MT-201" } },
  });
  assert.deepEqual(plain(result), { ok: true });
  assert.equal(calls.length, 2, "the subscriber row is written before its interest event");
  assert.match(calls[0].url, /\/rest\/v1\/rpc\/subscribe_drop_subscriber$/);
  assert.match(calls[1].url, /\/rest\/v1\/rpc\/record_subscriber_interest$/);
  assert.deepEqual(JSON.parse(calls[1].options.body), {
    p_email: "fan@example.com",
    p_interest_type: "plugin",
    p_item_slug: "meltdown-mt-201",
    p_item_name: "kyrolll MELTDOWN",
    p_source: "web",
    p_category: "app_and_drops",
    p_event_type: "drop_interest",
    p_message: "",
    p_metadata: { dropId: "MT-201" },
  });

  const direct = subscribersContext({ url: "https://store.supabase.co", anonKey: "key" });
  assert.deepEqual(plain(await direct.api.recordInterest({ email: "a@b.co", type: "beat", slug: "flesh", name: "FLESH" })), { ok: true });
  const directBody = JSON.parse(direct.calls[0].options.body);
  assert.equal(directBody.p_source, "web", "the interest source defaults to web");
  assert.equal(directBody.p_category, "beats", "the interest category defaults from the type");
  assert.equal(directBody.p_event_type, "download", "a beat download is a download event");

  const skip = subscribersContext({ url: "https://store.supabase.co", anonKey: "key" });
  assert.equal((await skip.api.recordInterest({ email: "bad", type: "beat", slug: "flesh" })).skipped, true);
  assert.equal((await skip.api.recordInterest({ email: "a@b.co", type: "merch", slug: "flesh" })).skipped, true);
  assert.equal((await skip.api.recordInterest({ email: "a@b.co", type: "beat", slug: "" })).skipped, true);
  assert.equal(skip.calls.length, 0, "an invalid interest event never reaches the network");

  const failedCalls = [];
  const failing = subscribersContext({ url: "https://store.supabase.co", anonKey: "key" },
    (url) => {
      failedCalls.push(String(url));
      return Promise.resolve(jsonResponse(null, /interest/.test(String(url)) ? 500 : 200));
    });
  assert.deepEqual(plain(await failing.api.save({ email: "a@b.co", source: "beat", optedIn: true, interest: { type: "beat", slug: "flesh" } })),
    { ok: true }, "a refused interest log never changes the subscriber result");
  assert.equal(failedCalls.length, 2);
  assert.match(failedCalls[1], /record_subscriber_interest$/);
});

test("targeted sends intersect the interest log with active subscribers and drop unsubscribes", async () => {
  const args = parseArgs([
    "--type", "plugin", "--subject", "MT-201", "--summary", "Meltdown drops.",
    "--url", "https://www.kyrolll.store/?view=releases",
    "--category", "app_and_drops",
    "--interest-type", "plugin", "--item-slug", "meltdown-mt-201",
  ]);
  assert.equal(args.interestType, "plugin");
  assert.equal(args.itemSlug, "meltdown-mt-201");
  assert.equal(args.category, "app_and_drops");
  assert.throws(() => parseArgs(["--interest-type", "merch"]), /interest type must be one of/);

  assert.match(interestsUrl("https://store.supabase.co/", 0, 1000, { interestType: "plugin", itemSlug: "meltdown-mt-201", category: "app_and_drops" }),
    /^https:\/\/store\.supabase\.co\/rest\/v1\/subscriber_interests\?select=email%2Cinterest_type%2Citem_slug%2Citem_name%2Ccategory%2Cevent_type%2Csource%2Ccreated_at&order=created_at\.asc&limit=1000&offset=0&interest_type=eq\.plugin&item_slug=eq\.meltdown-mt-201&category=eq\.app_and_drops$/);
  assert.equal(matchesInterestRow({ email: "a@b.co", interest_type: "plugin", item_slug: "meltdown-mt-201", category: "app_and_drops" }, { interestType: "plugin", itemSlug: "meltdown-mt-201", category: "app_and_drops" }), true);
  assert.equal(matchesInterestRow({ email: "a@b.co", interest_type: "plugin", item_slug: "kyrolll-soul", category: "app_and_drops" }, { interestType: "plugin", itemSlug: "meltdown-mt-201", category: "app_and_drops" }), false);
  assert.equal(matchesInterestRow({ email: "a@b.co", interest_type: "beat", item_slug: "flesh", category: "beats" }, { interestType: "beat", category: "app_and_drops" }), false);

  const reads = [];
  const fetchImpl = (url) => {
    const target = String(url);
    reads.push(target);
    if (/subscriber_interests/.test(target)) {
      return Promise.resolve(jsonResponse([
        { email: "Fan@Example.com", interest_type: "plugin", item_slug: "meltdown-mt-201" },
        { email: "fan@example.com", interest_type: "plugin", item_slug: "meltdown-mt-201" },
        { email: "other@list.io", interest_type: "plugin", item_slug: "meltdown-mt-201" },
        { email: "soul@list.io", interest_type: "plugin", item_slug: "kyrolll-soul" },
      ]));
    }
    return Promise.resolve(jsonResponse([
      { email: "fan@example.com", source: "plugin", opted_in: true, unsubscribed: false },
      { email: "other@list.io", source: "plugin", opted_in: true, unsubscribed: true },
      { email: "unrelated@list.io", source: "plugin", opted_in: true, unsubscribed: false },
    ]));
  };
  const lines = [];
  const result = await runAnnouncement({
    type: "plugin", subject: "MT-201", summary: "It drops on 25 Dec 2026.", url: "https://www.kyrolll.store/?view=releases",
    category: "app_and_drops", interestType: "plugin", itemSlug: "meltdown-mt-201",
    supabaseUrl: "https://store.supabase.co", serviceKey: "service-key",
    dryRun: true, fetchImpl, log: (line) => lines.push(line),
  });
  assert.equal(result.recipients, 1, "only an interested, still-subscribed address is counted");
  assert.equal(result.dryRun, true);
  assert.equal(result.sent, 0);
  assert.equal(reads.length, 2, "one interest read and one subscriber read, no send");
  assert.match(reads[0], /\/rest\/v1\/subscriber_interests\?/);
  assert.match(reads[0], /interest_type=eq\.plugin/);
  assert.match(reads[0], /item_slug=eq\.meltdown-mt-201/);
  assert.match(reads[0], /category=eq\.app_and_drops/);
  assert.match(reads[1], /opted_in=eq\.true/);
  assert.match(reads[1], /unsubscribed=eq\.false/);
  const log = lines.join("\n");
  assert.match(log, /target: interest_type=plugin item_slug=meltdown-mt-201 category=app_and_drops/);
  assert.match(log, /interest matches: 2 address\(es\)/);
  assert.match(log, /recipients: 1 \(deduplicated\)/);
  assert.match(log, /sample: f\*\*\*@example\.com/);

  const none = await fetchInterestEmails({ supabaseUrl: "https://store.supabase.co", serviceKey: "k" });
  assert.equal(none, null, "a broadcast without target filters never touches the interest table");
});

test("the storefront records distinct interests for beats, plugin drops and app downloads", () => {
  const studio = read("./studio.js");
  const downloads = read("./downloads.js");
  const html = read("./index.html");

  assert.match(downloads, /interest: \{\s*type: "beat",\s*slug: \(beat && \(beat\.slug \|\| beat\.id\)\) \|\| "",/, "a beat gate logs the beat interest");
  assert.match(downloads, /source: "web",\s*category: "beats",\s*eventType: "download"/, "a beat gate logs a beats download");

  assert.match(studio, /function dropNotifyMeta\(\)/, "the MELTDOWN drop has its own notify meta");
  assert.doesNotMatch(studio, /function pluginUpdateNotifyMeta\(\)/, "the SOUL update notify meta is gone");
  assert.doesNotMatch(studio, /defaultNotifyMeta/, "the generic notify fallback is gone");
  assert.match(studio, /openNotifyGate\(dropNotifyMeta\(\)\)/, "the drop button opens the drop notify gate");
  assert.doesNotMatch(studio, /data-studio-notify/, "the SOUL strip no longer opens a notify gate");
  assert.match(studio, /"PLUGIN DROP \/\/ " \+ info\.id/, "the drop gate shows its MT-201 badge");
  assert.doesNotMatch(studio, /EMAIL ME TOO|notify-gate-email|notify-gate-optin|data-notify-send/,
    "the MT-201 modal no longer collects a marketing email");
  const notifyGateSource = studio.slice(studio.indexOf("function openNotifyGate"), studio.indexOf("function managerGateMeta"));
  assert.doesNotMatch(notifyGateSource, /KYROlll_SUBSCRIBERS/, "the MT-201 modal writes no subscriber row");
  assert.match(notifyGateSource, /handOverDropCalendar/, "the MT-201 modal immediately hands over the .ics");
  assert.match(notifyGateSource, /trackEvent\("modal_open"/, "the MT-201 modal logs an anonymous open event");
  assert.match(studio, /trackEvent\("ics_download"/, "the drop .ics hand-over logs an anonymous download event");
  assert.match(studio, /trackEvent\("plugin_action"/, "MELTDOWN build actions are counted");
  assert.match(studio, /trackEvent\("button_click"/, "studio button clicks are counted");
  assert.match(studio, /type: "app_download",\s*slug: "kyrolll-manager",\s*name: "kyrolll MANAGER",\s*source: "manager",\s*category: "app_and_drops",\s*eventType: "download"/);
  assert.match(studio, /interest: context\.interest/, "the app gate sends its interest with the subscriber save");
  assert.match(html, /data-meltdown-builds-toggle[^>]*data-meltdown-notify[^>]*>[\s\S]*RELEASE PASS \(\.ICS\)/, "MELTDOWN carries one clean calendar CTA");
  assert.doesNotMatch(html, /EMAIL ME TOO|notify-gate-email/, "the tools markup asks for no marketing email");
  assert.doesNotMatch(html, /data-meltdown-calendar/, "the calendar action lives inside the pass modal, not inline");
  assert.match(studio, /data-meltdown-calendar/, "the pass modal carries the calendar action");
  assert.doesNotMatch(html, /data-meltdown-reminder|SET REMINDER/, "the duplicate reminder button is gone");
  assert.doesNotMatch(html, /data-studio-notify/, "the SOUL strip notify button is gone");
});

/* ------------------------------------------- site event analytics (no email) */

function eventsContext(config, fetchImpl) {
  const calls = [];
  const window = {
    KYROlll_SUPABASE: config,
    fetch: fetchImpl || ((url, options) => {
      calls.push({ url: String(url), options });
      return Promise.resolve(jsonResponse(null));
    }),
  };
  vm.runInContext(read("./site-events.js"), vm.createContext({ window }));
  return { api: window.KYROlll_EVENTS, calls };
}

test("the analytics migration adds anonymous site_events and event_counters with no email", () => {
  const sql = read("./supabase/migrations/20261222000000_site_events_and_counters.sql");
  assert.match(sql, /create table if not exists public\.site_events/);
  assert.match(sql, /create table if not exists public\.event_counters/);
  assert.match(sql, /create primary key|primary key \(event, surface, category, item_slug\)/);
  assert.match(sql, /create or replace function public\.track_site_event/);
  assert.match(sql, /grant execute on function[\s\S]*to anon, authenticated, service_role/);
  assert.match(sql, /enable row level security/);
  assert.match(sql, /revoke all on table public\.site_events from public, anon, authenticated/);
  assert.match(sql, /grant select on table public\.site_events to service_role/);
  for (const event of ["button_click", "ics_download", "modal_open", "beat_action", "plugin_action"]) {
    assert.ok(sql.includes(`'${event}'`), `the schema allows ${event}`);
  }
  const eventsTable = sql.slice(sql.indexOf("create table if not exists public.site_events"), sql.indexOf("create table if not exists public.event_counters"));
  const countersTable = sql.slice(sql.indexOf("create table if not exists public.event_counters"), sql.indexOf("alter table public.site_events enable"));
  for (const table of [eventsTable, countersTable]) {
    assert.doesNotMatch(table, /\bemail\s+(text|varchar)/i, "no analytics table stores an email column");
    assert.doesNotMatch(table, /\b(address|phone)\s+(text|varchar)/i, "no analytics table stores contact details");
  }
  assert.match(sql, /key !~\* '\(e-\?mail\|address\|phone\|contact\)'/i, "the RPC drops email-like metadata keys");
});

test("the site-events helper counts interactions and never carries an email", async () => {
  const { api, calls } = eventsContext({ url: "https://store.supabase.co", anonKey: "sb_pub" });
  const result = await api.track("ics_download", {
    surface: "beat focus",
    category: "beats",
    itemSlug: "THE-FLOW",
    itemName: "FUTURE TYPE BEAT - THE FLOW",
    metadata: { file: "kyrolll-the-flow-reminder.ics", email: "fan@example.com", contact: "x", note: "me@example.com", kind: "beat" },
  });
  assert.deepEqual(plain(result), { ok: true });
  assert.equal(calls.length, 1);
  assert.match(calls[0].url, /\/rest\/v1\/rpc\/track_site_event$/);
  const body = JSON.parse(calls[0].options.body);
  assert.equal(body.p_event, "ics_download");
  assert.equal(body.p_surface, "beat focus");
  assert.equal(body.p_category, "beats");
  assert.equal(body.p_item_slug, "the-flow");
  assert.equal(body.p_email, undefined, "the payload has no email field");
  assert.equal(body.p_metadata.file, "kyrolll-the-flow-reminder.ics");
  assert.equal(body.p_metadata.kind, "beat");
  assert.equal(body.p_metadata.email, undefined, "an email key is dropped");
  assert.equal(body.p_metadata.contact, undefined, "a contact key is dropped");
  assert.equal(body.p_metadata.note, undefined, "an email-shaped value is dropped");
  assert.doesNotMatch(JSON.stringify(body), /@/, "no address leaves the browser through analytics");

  const unknown = await api.track("subscribe_email", { surface: "x" });
  assert.equal(plain(unknown).skipped, true, "unknown events are never sent");
  assert.equal(calls.length, 1);
});

test("the site-events helper skips when Supabase is off and never rejects", async () => {
  const { api, calls } = eventsContext({ url: "", anonKey: "" });
  const off = await api.track("button_click", { surface: "tools" });
  assert.equal(plain(off).skipped, true);
  assert.equal(calls.length, 0);
  const failing = eventsContext({ url: "https://store.supabase.co", anonKey: "k" }, () => Promise.reject(new Error("offline")));
  const failed = await failing.api.track("modal_open", { surface: "tools" });
  assert.equal(plain(failed).ok, false);
  assert.match(plain(failed).error, /offline/);
  for (const file of ["index.html", "download.html", "support.html"]) {
    assert.match(read(`./${file}`), /site-events\.js\?v=\d+/, `${file} loads the analytics helper`);
  }
  for (const file of ["studio.js", "script.js", "storefront.js"]) {
    assert.match(read(`./${file}`), /KYROlll_EVENTS/, `${file} wires the analytics helper`);
  }
});
