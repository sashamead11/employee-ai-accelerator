// Builds config/tickers.json from the SEC's public list of company tickers.
// Run by the "Update ticker list" GitHub Action. The SEC asks automated clients
// to identify themselves in the User-Agent; set SEC_USER_AGENT to override.
import { writeFileSync } from "node:fs";

const ua = process.env.SEC_USER_AGENT || "employee-ai-accelerator (github.com/sashamead11/employee-ai-accelerator)";
const r = await fetch("https://www.sec.gov/files/company_tickers.json", { headers: { "User-Agent": ua, Accept: "application/json" } });
if (!r.ok) {
  console.error(`SEC list failed: HTTP ${r.status}`);
  process.exit(1);
}
const data = await r.json();
const titleCase = (s) => s.toLowerCase().replace(/\b([a-z])/g, (m) => m.toUpperCase());
const seen = new Set();
const rows = [];
for (const v of Object.values(data)) {
  const t = String(v.ticker).toUpperCase();
  if (seen.has(t)) continue;
  seen.add(t);
  rows.push([t, titleCase(String(v.title))]);
}
writeFileSync(new URL("../config/tickers.json", import.meta.url), JSON.stringify({ source: "SEC company_tickers.json", updated: new Date().toISOString().slice(0, 10), rows }) + "\n");
console.log(`Wrote ${rows.length} tickers.`);
