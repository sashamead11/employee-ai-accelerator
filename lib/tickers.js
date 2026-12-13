// Server-side check against the list of U.S.-listed public companies
// (config/tickers.json, built from the SEC's public company_tickers.json by
// scripts/update-tickers.mjs). Returns the matching { name, ticker }, false if
// the list is loaded and has no match, or null if there's no list yet, in which
// case the role call's own "recognized public company" check is the only gate.
import { readFileSync } from "node:fs";
import path from "node:path";

let rows;
function load() {
  if (rows !== undefined) return rows;
  try {
    rows = JSON.parse(readFileSync(path.join(process.cwd(), "config", "tickers.json"), "utf8")).rows;
  } catch {
    rows = null;
  }
  return rows;
}

export const normName = (s) => String(s ?? "").toLowerCase().replace(/[^a-z0-9]+/g, " ").replace(/\b(inc|corp|corporation|co|company|ltd|plc|holdings?|group|the)\b/g, " ").replace(/\s+/g, " ").trim();

export function findTicker(q) {
  const list = load();
  if (!list) return null;
  const s = String(q ?? "").trim();
  if (!s) return false;
  const up = s.toUpperCase();
  const byTicker = list.find(([t]) => t === up);
  if (byTicker) return { ticker: byTicker[0], name: byTicker[1] };
  const n = normName(s);
  const byName = n && list.find(([, name]) => normName(name) === n);
  return byName ? { ticker: byName[0], name: byName[1] } : false;
}
