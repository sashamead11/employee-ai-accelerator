// Sanity check after regenerating: every sample still validates and processes.
import { readFileSync } from "node:fs";
import { processResponse, validateSurvey } from "../lib/logic.js";
const company = JSON.parse(readFileSync(new URL("../config/companies/housewares-650m.json", import.meta.url)));
const { samples } = JSON.parse(readFileSync(new URL("../demo/samples.json", import.meta.url)));
for (const s of samples) {
  if (validateSurvey(s.survey, company).length) throw new Error(`${s.id}: bad survey`);
  const p = processResponse(s.survey, s.raw, company);
  if (!p.use_cases.length) throw new Error(`${s.id}: no use cases`);
  console.log(`${s.id}: ${p.use_cases.map((u) => u.flag).join(", ")} | ${p.totals.hours_low}-${p.totals.hours_high} h/wk`);
}
