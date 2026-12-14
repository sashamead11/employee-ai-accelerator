// Builds config/tickers.json, the list of U.S.-listed public companies, from
// Nasdaq's public symbol directory (Nasdaq-listed, plus NYSE, NYSE American and
// other U.S. exchanges). ETFs, test issues, warrants, rights, units and
// preferred shares are left out. Run by the "Update ticker list" GitHub Action.
import { writeFileSync } from "node:fs";

const SOURCES = [
  // Symbol|Security Name|Market Category|Test Issue|Financial Status|Round Lot Size|ETF|NextShares
  { url: "https://www.nasdaqtrader.com/dynamic/SymDir/nasdaqlisted.txt", symbol: "Symbol" },
  // ACT Symbol|Security Name|Exchange|CQS Symbol|ETF|Round Lot Size|Test Issue|NASDAQ Symbol
  { url: "https://www.nasdaqtrader.com/dynamic/SymDir/otherlisted.txt", symbol: "ACT Symbol" },
];

// "Apple Inc. - Common Stock" -> "Apple Inc."
const cleanName = (s) => s.split(" - ")[0].replace(/\s+(Class [A-Z] )?(Common Stock|Ordinary Shares|American Depositary Shares?)\b.*$/i, "").trim();
const SKIP = /\b(warrants?|rights?|units?|preferred|depositary shares? representing|notes? due|debentures?)\b/i;

const seen = new Set();
const rows = [];
for (const src of SOURCES) {
  const r = await fetch(src.url, { headers: { "User-Agent": "employee-ai-accelerator ticker list (github.com/sashamead11/employee-ai-accelerator)" } });
  if (!r.ok) {
    console.error(`${src.url} failed: HTTP ${r.status}`);
    process.exit(1);
  }
  const lines = (await r.text()).trim().split(/\r?\n/);
  const head = lines[0].split("|");
  const [iSym, iName, iEtf, iTest] = [src.symbol, "Security Name", "ETF", "Test Issue"].map((h) => head.indexOf(h));
  for (const line of lines.slice(1)) {
    if (line.startsWith("File Creation Time")) continue;
    const f = line.split("|");
    if (f[iTest] === "Y" || f[iEtf] === "Y" || SKIP.test(f[iName] || "")) continue;
    const t = String(f[iSym] || "").trim().toUpperCase();
    const name = cleanName(String(f[iName] || ""));
    if (!t || !name || seen.has(t)) continue;
    seen.add(t);
    rows.push([t, name]);
  }
}
if (rows.length < 3000) {
  console.error(`Only ${rows.length} tickers; the source looks wrong, so nothing was written.`);
  process.exit(1);
}
rows.sort((a, b) => a[0].localeCompare(b[0]));
writeFileSync(new URL("../config/tickers.json", import.meta.url), JSON.stringify({ source: "Nasdaq Trader symbol directory", updated: new Date().toISOString().slice(0, 10), rows }) + "\n");
console.log(`Wrote ${rows.length} tickers.`);
