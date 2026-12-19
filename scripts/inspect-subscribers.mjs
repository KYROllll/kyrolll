#!/usr/bin/env node
/* Read-only summary of drop_subscribers, grouped by source / category.

   Usage:
     SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... node scripts/inspect-subscribers.mjs
*/
import { pathToFileURL } from "node:url";

const base = String(process.env.SUPABASE_URL || "").replace(/\/+$/, "");
const key = String(process.env.SUPABASE_SERVICE_ROLE_KEY || "");
if (!base || !key) {
  console.error("SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required");
  process.exit(1);
}

const url = `${base}/rest/v1/drop_subscribers?select=source,section,metadata,verified,unsubscribed,opted_in&limit=10000`;
const res = await fetch(url, { headers: { apikey: key, Authorization: `Bearer ${key}`, Accept: "application/json" } });
if (!res.ok) { console.error(`read failed: HTTP ${res.status}`); process.exit(1); }
const rows = await res.json();
const counts = {};
for (const row of rows) {
  const meta = row && row.metadata && typeof row.metadata === "object" ? row.metadata : {};
  const category = String(meta.category || meta.interest || row.source || "unknown").toLowerCase();
  const keyName = `${row.source || "unknown"} / ${category}`;
  counts[keyName] = (counts[keyName] || 0) + 1;
}
console.log(`total rows: ${rows.length}`);
console.log(`opted in: ${rows.filter((r) => r.opted_in).length}`);
console.log(`verified: ${rows.filter((r) => r.verified).length}`);
console.log(`unsubscribed: ${rows.filter((r) => r.unsubscribed).length}`);
Object.keys(counts).sort().forEach((name) => console.log(`${name}: ${counts[name]}`));
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) process.exit(0);
