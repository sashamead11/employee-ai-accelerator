// Quick checks on the rule check and the math. Run: npm test
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { checkUseCase, processResponse, rollup, validateSurvey } from "../lib/logic.js";
import { assembleProfile, ROLE_ID } from "../lib/assemble.js";

const company = JSON.parse(readFileSync(new URL("../config/companies/housewares-650m.json", import.meta.url)));
const { samples } = JSON.parse(readFileSync(new URL("../demo/samples.json", import.meta.url)));
const base = { title: "t", task_index: 0, what_to_do: "", tool_id: "claude_enterprise", data_type_ids: ["internal_docs"], kpi_lever_id: "L3", kpi_type: "direct", kpi_how: "", flag: "green", guidelines: [], flag_reason: "", first_step: "", compliant_alternative: "", fit: "high", fit_reason: "", starter_prompt: "", adoption_level: 1, suggest_ai_office: false };

// Restricted data is never green.
assert.equal(checkUseCase({ ...base, data_type_ids: ["background_checks"] }, company).flag, "red");
// Partner data is at least yellow.
assert.equal(checkUseCase({ ...base, data_type_ids: ["retailer_deductions"] }, company).flag, "yellow");
// Public tools can't take Confidential data: tool is swapped and the flag goes up.
const swapped = checkUseCase({ ...base, tool_id: "public_free", data_type_ids: ["forecasts_budgets"] }, company);
assert.equal(swapped.tool_id, "claude_enterprise");
assert.equal(swapped.flag, "yellow");
// Unknown tool needs approval first (yellow), and supervised automations need AI Office approval (yellow).
assert.equal(checkUseCase({ ...base, tool_id: "some_plugin" }, company).flag, "yellow");
assert.equal(checkUseCase({ ...base, tool_id: "supervised_automation", kind: "bigger_bet", fit: "automate" }, company).flag, "yellow");
assert.equal(checkUseCase({ ...base, guidelines: [11] }, company).flag, "yellow");
// A supervised automation with Restricted data is still red.
assert.equal(checkUseCase({ ...base, tool_id: "supervised_automation", data_type_ids: ["payroll"] }, company).flag, "red");
// Citing guideline 8 means red.
assert.equal(checkUseCase({ ...base, guidelines: [8] }, company).flag, "red");
// Unknown lever becomes Time only.
assert.equal(checkUseCase({ ...base, kpi_lever_id: "L9" }, company).kpi_name, "Time only");
// The rule check never lowers a flag.
assert.equal(checkUseCase({ ...base, flag: "red", compliant_alternative: "x" }, company).flag, "red");

// % of week converts at 40 h. Over 100% is rejected.
assert.ok(validateSurvey({ role_id: "edi_analyst", region: "US", tasks: [{ label: "a", pct: 60 }, { label: "b", pct: 50 }], data_types: [] }, company).length > 0);
// Math matches the How It Works example: 25% of 40 h = 10 h, high fit -> 3 to 5 h; $65K-$75K -> about $6K-$10K.
const cb = { survey: { role_id: "chargeback_analyst", region: "US", tasks: [{ label: "Dispute invalid claims", pct: 25 }], data_types: [] }, raw: { use_cases: [{ ...base, task_index: 0, fit: "high" }] } };
const p = processResponse(cb.survey, cb.raw, company);
assert.equal(p.use_cases[0].hours_low, 3);
assert.equal(p.use_cases[0].hours_high, 5);
assert.ok(p.use_cases[0].value_low > 5500 && p.use_cases[0].value_low < 6500, String(p.use_cases[0].value_low));
assert.ok(p.use_cases[0].value_high > 9500 && p.use_cases[0].value_high < 10500, String(p.use_cases[0].value_high));

// Every sample survey is valid, and rollup totals are sums of rows.
for (const s of samples) assert.deepEqual(validateSurvey(s.survey, company), [], s.id);
const R = rollup(samples, company);
const rowSum = R.rows.filter((r) => !r.blocked).reduce((x, r) => x + r.value_high, 0);
assert.equal(R.totals.value_high, rowSum);

// A real public company: the generic profile plus what the two background calls return.
const generic = JSON.parse(readFileSync(new URL("../config/companies/generic.json", import.meta.url)));
const genSurvey = { recognized_public_company: true, company_name: "Acme", role_ok: true, role_message: "", department: "Finance", title: "AP Specialist", salary_low: 60000, salary_high: 80000,
  tasks: ["Match invoices", "Pay vendors", "Answer supplier emails"], data_types: [{ label: "Supplier invoices", category: "Confidential", partner: "suppliers" }, { label: "Vendor bank details", category: "Restricted", partner: "" }] };
const genProfile = { summary: "s", facts: ["f"], levers: [1, 2, 3, 4, 5, 6].map((i) => ({ name: `Lever ${i}`, kpi: "k" })), brands_note: "", regulated_claims_note: "", regulations_note: "" };
const acme = assembleProfile(generic, { name: "Acme", ticker: "acme" }, genSurvey, genProfile);
assert.equal(acme.name, "Acme (ACME)");
assert.equal(acme.departments[0].roles[0].id, ROLE_ID);
assert.equal(acme.value_levers.levers[2].name, "Lever 3");
// Generated data types keep the rules: partner data is yellow, Restricted is red.
assert.equal(checkUseCase({ ...base, kpi_lever_id: "L1", data_type_ids: ["co_data_1"] }, acme).flag, "yellow");
assert.equal(checkUseCase({ ...base, kpi_lever_id: "L1", data_type_ids: ["co_data_2"] }, acme).flag, "red");
const acmeSurvey = { role_id: ROLE_ID, region: "US", tasks: [{ label: "Match invoices", pct: 30 }], data_types: ["co_data_1"] };
assert.deepEqual(validateSurvey(acmeSurvey, acme), []);
// Without the profile call, levers fall back to the generic ones; without the role call, general department tasks.
assert.equal(assembleProfile(generic, { name: "Acme" }, genSurvey, null).value_levers.levers[0].name, generic.value_levers.levers[0].name);
assert.equal(assembleProfile(generic, { name: "Acme" }, null, genProfile, { department: "Sales" }).departments[0].roles[0].title, "Sales role");
// The leadership rollup uses each response's own profile.
const acmeResp = { survey: acmeSurvey, raw: { use_cases: [{ ...base, kpi_lever_id: "L2", data_type_ids: ["co_data_1"] }], goal_theme: "Faster invoice matching" }, profile: acme };
const RA = rollup([acmeResp, acmeResp], acme);
assert.equal(RA.goals[0].count, 2);
assert.equal(Object.keys(RA.byLever)[0], "Lever 2");

for (const s of samples) {
  const q = processResponse(s.survey, s.raw, company);
  const raised = q.use_cases.filter((u) => u.rule_notes.length);
  console.log(`${s.id}: ${q.use_cases.map((u) => u.flag).join(", ")} | ${q.totals.hours_low}-${q.totals.hours_high} h/wk${raised.length ? ` | rule check notes on ${raised.length}` : ""}`);
}
console.log(`Rollup: ${R.totals.use_cases} use cases, $${R.totals.value_low}-$${R.totals.value_high}/yr, blocked $${R.totals.blocked_low}-$${R.totals.blocked_high}`);
console.log("All checks passed.");
