// Shared logic for the Employee AI Accelerator.
// Claude suggests; this code checks. Everything here is plain arithmetic and
// fixed rules, so it gives the same answer every time. It runs in the browser
// and in the serverless function.

export const FLAG_ORDER = { green: 0, yellow: 1, red: 2 };
export const CATEGORY_ORDER = ["Public", "Internal", "Confidential", "Restricted"];
export const GUIDELINE_NAMES = {
  1: "Use your work account",
  2: "Match the data to the tool",
  3: "Use as little personal data as the task needs",
  4: "Restricted data needs an approved use case",
  5: "Check data that came from someone else",
  6: "Respect brand and content owners",
  7: "You own the output",
  8: "No AI decisions about people",
  9: "Regulated claims get expert review",
  10: "A person reviews anything that leaves the company",
  11: "Ask before connecting anything",
  12: "Approved automations stay supervised",
  13: "Report mistakes fast",
};
// Guidelines that, when cited, mean at least this flag.
// Supervised agents and connections (11, 12) are a quick AI Office approval, not a blocker.
const GUIDELINE_MIN_FLAG = { 3: "yellow", 5: "yellow", 6: "yellow", 9: "yellow", 10: "yellow", 11: "yellow", 12: "yellow", 4: "red", 8: "red" };

export const ADOPTION_LEVELS = {
  1: "One person using a tool",
  2: "One person changing a process",
  3: "A team workflow",
  4: "A cross-team workflow",
};

export function allRoles(company) {
  const out = [];
  for (const d of company.departments) for (const r of d.roles) out.push({ ...r, department: d.name });
  return out;
}

export function findRole(company, roleId) {
  return allRoles(company).find((r) => r.id === roleId) || null;
}

const roundHalf = (x) => Math.round(x * 2) / 2;
const maxFlag = (a, b) => (FLAG_ORDER[a] >= FLAG_ORDER[b] ? a : b);

function highestCategory(ids, company) {
  let best = -1;
  for (const id of ids || []) {
    const dt = company.data_types.items.find((d) => d.id === id);
    if (dt) best = Math.max(best, CATEGORY_ORDER.indexOf(dt.category));
  }
  return best < 0 ? "Internal" : CATEGORY_ORDER[best];
}

// Rule check: raise the flag where Claude was too lenient. Never lowers it.
export function checkUseCase(uc, company) {
  const out = { ...uc, guidelines: [...new Set((uc.guidelines || []).map(Number))].sort((a, b) => a - b) };
  const notes = [];
  let flag = FLAG_ORDER[uc.flag] !== undefined ? uc.flag : "yellow";
  const raise = (to, guideline, note) => {
    if (FLAG_ORDER[to] > FLAG_ORDER[flag]) notes.push(note);
    flag = maxFlag(flag, to);
    if (guideline && !out.guidelines.includes(guideline)) out.guidelines.push(guideline);
  };

  const tools = company.approved_tools.tools;
  const dataTypes = (uc.data_type_ids || []).map((id) => company.data_types.items.find((d) => d.id === id)).filter(Boolean);
  const category = highestCategory(uc.data_type_ids, company);
  out.category = category;

  let tool = tools.find((t) => t.id === uc.tool_id);
  if (!tool) {
    raise("yellow", 11, "The tool isn't on the approved list yet.");
    if (!out.first_step) out.first_step = `Ask the ${company.ai_owner.name} to approve the tool (guideline 11).`;
    out.tool_name = uc.tool_id ? `${uc.tool_id} (not approved)` : "No approved tool named";
  } else {
    if (category === "Restricted" && !(company.approved_tools.approved_restricted_use_cases || []).length) {
      const names = dataTypes.filter((d) => d.category === "Restricted").map((d) => d.label.toLowerCase());
      raise("red", 4, `Uses Restricted data (${names.join("; ")}) with no approved use case.`);
    } else if (!tool.allowed.includes(category)) {
      const fallback = tools.find((t) => t.allowed.includes(category) && !t.needs_it_enablement && !t.needs_ai_office_approval);
      if (fallback) {
        notes.push(`Swapped from "${tool.name}" to "${fallback.name}": the first isn't cleared for ${category} data.`);
        raise("yellow", 2, `Tool swapped: the suggested tool isn't cleared for ${category} data.`);
        if (!out.first_step) out.first_step = `Use ${fallback.name}, not a personal account.`;
        tool = fallback;
      } else {
        raise("red", 2, `No approved tool is cleared for ${category} data.`);
      }
    }
    if (tool.needs_ai_office_approval) {
      raise("yellow", 12, "Automations need AI Office approval first.");
      if (!out.first_step) out.first_step = `Get ${company.ai_owner.name} approval: name an owner, have a person approve before it changes anything, and keep a log (guideline 12).`;
    }
    if (tool.needs_it_enablement) {
      raise("yellow", null, "The software's AI feature has to be turned on by IT first.");
      if (!out.first_step) out.first_step = "Ask IT to turn on the AI feature in this software.";
    }
    out.tool_id = tool.id;
    out.tool_name = tool.name;
  }

  const partner = dataTypes.filter((d) => d.partner);
  if (partner.length) {
    raise("yellow", 5, "Uses partner data that comes with agreement terms.");
    if (!out.first_step) out.first_step = `Check with Legal that the agreements with ${partner.map((p) => p.partner).join(" and ")} allow AI use.`;
  }

  for (const g of out.guidelines) {
    const min = GUIDELINE_MIN_FLAG[g];
    if (min) raise(min, null, `Cites guideline ${g} (${GUIDELINE_NAMES[g]}), which needs at least ${min}.`);
  }
  out.guidelines.sort((a, b) => a - b);

  if (flag === "yellow" && !out.first_step) out.first_step = "Have a person review the output before it's used.";
  if (flag === "red" && !out.compliant_alternative) out.compliant_alternative = `Leave out the blocked data, or ask the ${company.ai_owner.name} to approve this use case.`;
  if (flag === "green") { out.first_step = ""; out.compliant_alternative = ""; }
  if (flag === "yellow") out.compliant_alternative = "";

  const lever = company.value_levers.levers.find((l) => l.id === uc.kpi_lever_id);
  if (!lever) {
    out.kpi_lever_id = "time_only";
    out.kpi_type = "none";
    out.kpi_name = "Time only";
  } else {
    out.kpi_name = lever.name;
    out.kpi_type = uc.kpi_type === "direct" ? "direct" : "indirect";
  }

  out.kind = uc.kind === "bigger_bet" ? "bigger_bet" : "quick_win";
  out.flag = flag;
  out.raised = FLAG_ORDER[flag] > FLAG_ORDER[uc.flag] || notes.some((n) => n.startsWith("Swapped"));
  out.rule_notes = notes;
  return out;
}

// Task time is asked as % of the work week; code converts it to hours.
export function taskHours(t, company) {
  if (t.pct !== undefined && t.pct !== null && t.pct !== "") return (Number(t.pct) || 0) / 100 * company.value_assumptions.hours_per_week;
  return Number(t.hours) || 0;
}

// Hours and value. Claude only judges fit; code does the arithmetic.
export function processResponse(survey, raw, company) {
  const role = findRole(company, survey.role_id);
  const va = company.value_assumptions;
  const tasks = (survey.tasks || []).map((t) => ({ ...t, hours: taskHours(t, company) }));
  const surveyedHours = tasks.reduce((s, t) => s + (Number(t.hours) || 0), 0);
  const ucs = (raw.use_cases || []).map((uc) => checkUseCase(uc, company));

  // If two use cases help with the same task, they split that task's hours.
  const perTask = {};
  for (const uc of ucs) perTask[uc.task_index] = (perTask[uc.task_index] || 0) + 1;

  const rate = role ? ((role.salary[0] + role.salary[1]) / 2) * va.loaded_cost_multiplier / va.hours_per_year : 0;
  for (const uc of ucs) {
    const task = tasks[uc.task_index];
    const taskHours = task ? (Number(task.hours) || 0) / perTask[uc.task_index] : 0;
    const band = va.fit_bands[uc.fit] || va.fit_bands.low;
    uc.task_pct = task ? Number(task.pct) || Math.round((task.hours / va.hours_per_week) * 100) : 0;
    uc.task_label = task ? (task.custom ? "Custom task" : task.label) : "Unmatched task";
    uc.task_label_private = task ? task.label : "";
    uc.task_hours = taskHours;
    uc.band = band;
    uc.hours_low = roundHalf(taskHours * band[0]);
    uc.hours_high = roundHalf(taskHours * band[1]);
    uc.value_low = Math.round(uc.hours_low * va.weeks_per_year * rate);
    uc.value_high = Math.round(uc.hours_high * va.weeks_per_year * rate);
    uc.blocked = uc.flag === "red";
  }

  const live = ucs.filter((u) => !u.blocked);
  const sum = (arr, k) => arr.reduce((s, u) => s + u[k], 0);
  const totals = {
    surveyed_hours: surveyedHours,
    hours_low: sum(live, "hours_low"),
    hours_high: sum(live, "hours_high"),
    blocked_low: sum(ucs.filter((u) => u.blocked), "hours_low"),
    blocked_high: sum(ucs.filter((u) => u.blocked), "hours_high"),
    value_low: sum(live, "value_low"),
    value_high: sum(live, "value_high"),
  };
  const quick = live.filter((u) => u.kind === "quick_win");
  const bets = live.filter((u) => u.kind === "bigger_bet");
  totals.quick_low = sum(quick, "hours_low"); totals.quick_high = sum(quick, "hours_high");
  totals.bet_low = sum(bets, "hours_low"); totals.bet_high = sum(bets, "hours_high");
  // The check-this note looks at quick wins; bigger bets are meant to be big and go through the AI Office.
  const mid = (totals.quick_low + totals.quick_high) / 2;
  totals.check_this = surveyedHours > 0 && mid > va.check_this_share * surveyedHours;
  return { role, department: role ? role.department : "Unknown", use_cases: ucs, totals, rate };
}

// Leadership rollup. Every total is a sum of use-case rows.
// A response can carry its own company profile (resp.profile), as live
// responses for a real public company do; otherwise the given company is used.
export function rollup(responses, company) {
  const rows = [];
  const byDept = {};
  const byLever = {};
  const blocking = {};
  const answered = {};
  const handOff = [];
  const queue = [];
  const goals = {};
  let deptHours = {};

  for (const resp of responses) {
    const co = resp.profile || company;
    const p = processResponse(resp.survey, resp.raw, co);
    const theme = String(resp.raw?.goal_theme || "").trim();
    if (theme) goals[theme.toLowerCase()] = { theme, count: (goals[theme.toLowerCase()]?.count || 0) + 1 };
    const dept = p.department;
    const roleTitle = p.role ? p.role.title : "Unknown role";
    answered[dept] = answered[dept] || {};
    answered[dept][roleTitle] = (answered[dept][roleTitle] || 0) + 1;
    deptHours[dept] = (deptHours[dept] || 0) + p.totals.surveyed_hours;
    for (const t of resp.survey.tasks || []) if (t.starred) handOff.push({ dept, role: roleTitle, task: t.custom ? "Custom task" : t.label, hours: taskHours(t, co), pct: t.pct });

    p.use_cases.forEach((uc, i) => {
      const row = { ...uc, dept, role: roleTitle, source: resp.source, response_id: resp.id };
      rows.push(row);
      byDept[dept] = byDept[dept] || { value_low: 0, value_high: 0, blocked_low: 0, blocked_high: 0, hours_low: 0, hours_high: 0, count: 0 };
      const d = byDept[dept];
      d.count++;
      if (uc.blocked) { d.blocked_low += uc.value_low; d.blocked_high += uc.value_high; }
      else { d.value_low += uc.value_low; d.value_high += uc.value_high; d.hours_low += uc.hours_low; d.hours_high += uc.hours_high; }

      const lk = uc.kpi_name; // by name, since generated profiles number their levers separately
      byLever[lk] = byLever[lk] || { name: uc.kpi_name, count: 0, direct: 0, indirect: 0, hours_low: 0, hours_high: 0 };
      byLever[lk].count++;
      if (uc.kpi_type === "direct") byLever[lk].direct++;
      if (uc.kpi_type === "indirect") byLever[lk].indirect++;
      if (!uc.blocked) { byLever[lk].hours_low += uc.hours_low; byLever[lk].hours_high += uc.hours_high; }

      if (uc.flag !== "green") {
        for (const g of uc.guidelines.length ? uc.guidelines : [0]) {
          const key = g || "other";
          blocking[key] = blocking[key] || { guideline: g, name: g ? GUIDELINE_NAMES[g] : "IT enablement or review step", red: 0, yellow: 0, bets: 0, value_low: 0, value_high: 0 };
          blocking[key][uc.flag]++;
          if (uc.kind === "bigger_bet") blocking[key].bets++;
          blocking[key].value_low += uc.value_low;
          blocking[key].value_high += uc.value_high;
        }
      }
      if (uc.suggest_ai_office && (resp.ai_office_confirmed || []).includes(i)) queue.push(row);
    });
  }

  const byValue = (a, b) => (b.value_low + b.value_high) - (a.value_low + a.value_high) || FLAG_ORDER[a.flag] - FLAG_ORDER[b.flag];
  const bets = rows.filter((r) => r.kind === "bigger_bet").sort(byValue);
  const shipMonday = rows.filter((r) => r.kind === "quick_win" && r.flag === "green").sort(byValue);
  const top = [...rows].sort((a, b) => (b.value_low + b.value_high) - (a.value_low + a.value_high) || FLAG_ORDER[a.flag] - FLAG_ORDER[b.flag]);
  const sum = (k) => Object.values(byDept).reduce((s, d) => s + d[k], 0);
  return {
    rows, top, bets, shipMonday, byDept, byLever, answered, handOff, queue, deptHours,
    goals: Object.values(goals).sort((a, b) => b.count - a.count),
    blocking: Object.values(blocking).sort((a, b) => (b.value_low + b.value_high) - (a.value_low + a.value_high)),
    totals: { value_low: sum("value_low"), value_high: sum("value_high"), blocked_low: sum("blocked_low"), blocked_high: sum("blocked_high"), hours_low: sum("hours_low"), hours_high: sum("hours_high"), responses: responses.length, use_cases: rows.length },
  };
}

// Input checks shared by the page and the server.
export function validateSurvey(s, company) {
  const errors = [];
  if (!s || typeof s !== "object") return ["Missing survey."];
  if (!findRole(company, s.role_id)) errors.push("Pick a role.");
  if (!["US", "Europe", "Asia Pacific"].includes(s.region)) errors.push("Pick a region.");
  const tasks = Array.isArray(s.tasks) ? s.tasks : [];
  if (tasks.length < 1 || tasks.length > 5) errors.push("Pick one to five tasks.");
  for (const t of tasks) {
    const pct = Number(t.pct);
    if (!t.label || typeof t.label !== "string" || t.label.length > 200) errors.push("Each task needs a short description (200 characters at most).");
    if (!(pct >= 1 && pct <= 100)) errors.push("Give each task a share of your week between 1% and 100%.");
  }
  if (tasks.reduce((x, t) => x + (Number(t.pct) || 0), 0) > 100) errors.push("Your tasks add up to more than 100% of your week.");
  const ids = new Set(company.data_types.items.map((d) => d.id));
  if (!Array.isArray(s.data_types) || s.data_types.some((d) => !ids.has(d))) errors.push("Unknown data type.");
  return [...new Set(errors)];
}

export const fmtMoney = (n) => (n >= 1000 ? `$${Math.round(n / 1000)}K` : `$${Math.round(n)}`);
export const fmtHours = (n) => (Number.isInteger(n) ? String(n) : n.toFixed(1));
