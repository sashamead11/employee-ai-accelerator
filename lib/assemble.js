// Builds a full company profile for a real public company from the generic
// base profile plus what Claude returned in the two background calls.
// Runs in the browser (to draw the survey) and on the server (to check the
// survey and write the prompt), so both sides always build the same profile.
// No dependencies, so the page can import it directly.

const clip = (s, n) => String(s ?? "").replace(/\s+/g, " ").trim().slice(0, n);
const CATEGORIES = ["Public", "Internal", "Confidential", "Restricted"];

export const ROLE_ID = "your_role";

// company: { name, ticker }
// survey: the role call's answer (role, tasks, data types), or null
// profile: the profile call's answer (context, levers, brands), or null
// fallback: { department } when the role call failed and the person picked a department
export function assembleProfile(base, company, survey, profile, fallback) {
  const p = JSON.parse(JSON.stringify(base));
  const ticker = clip(company?.ticker, 12).toUpperCase();
  const name = clip(company?.name, 120) || ticker || "your company";
  p.id = `co-${ticker || name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;
  p.name = ticker ? `${name} (${ticker})` : name;
  p.short_name = name;
  p.ticker = ticker;
  p.generated = { survey: Boolean(survey), profile: Boolean(profile) };

  if (profile) {
    p.context = {
      label: "Assumed",
      summary: clip(profile.summary, 400),
      facts: (profile.facts || []).slice(0, 6).map((f) => clip(f, 300)).filter(Boolean),
    };
    const levers = (profile.levers || []).slice(0, 6).filter((l) => l && l.name);
    if (levers.length >= 3) {
      p.value_levers = {
        label: "Assumed",
        note: "Built by Claude from what it knows about the company. Use cases should aim first at these, not only at saving hours.",
        levers: levers.map((l, i) => ({ id: `L${i + 1}`, name: clip(l.name, 60), kpi: clip(l.kpi, 160) })),
      };
    }
    p.brands_and_claims = { ...p.brands_and_claims };
    if (clip(profile.brands_note, 10)) p.brands_and_claims.brands = { label: "Assumed", text: clip(profile.brands_note, 400) };
    if (clip(profile.regulated_claims_note, 10)) p.brands_and_claims.regulated_claims = { label: "Assumed", text: clip(profile.regulated_claims_note, 400) };
    if (clip(profile.regulations_note, 10)) p.brands_and_claims.regulations = { label: "Assumed", text: clip(profile.regulations_note, 400) };
  } else {
    p.context = { label: "Assumed", summary: `${name}, a public company. The tailored company profile wasn't available, so this uses the generic profile.`, facts: [] };
  }

  let role;
  if (survey) {
    const extra = (survey.data_types || []).slice(0, 6).map((d, i) => ({
      id: `co_data_${i + 1}`,
      label: clip(d.label, 120),
      category: CATEGORIES.includes(d.category) ? d.category : "Confidential",
      ...(clip(d.partner, 4) ? { partner: clip(d.partner, 120) } : {}),
    })).filter((d) => d.label);
    p.data_types = { ...p.data_types, items: [...p.data_types.items, ...extra] };
    const lo = Math.max(20000, Math.min(600000, Math.round(Number(survey.salary_low) || 70000)));
    const hi = Math.max(lo, Math.min(800000, Math.round(Number(survey.salary_high) || lo * 1.3)));
    role = {
      id: ROLE_ID,
      title: clip(survey.title, 80) || "Your role",
      department: clip(survey.department, 60) || "Your department",
      label: "Role and tasks Assumed: built by Claude from the role you typed",
      salary: [lo, hi],
      tasks: (survey.tasks || []).slice(0, 8).map((t) => clip(t, 160)).filter(Boolean),
      levers: [],
    };
  } else {
    const fb = (base.fallback_roles || []).find((r) => r.department === fallback?.department) || (base.fallback_roles || [])[0];
    role = fb && {
      id: ROLE_ID,
      title: fb.title,
      department: fb.department,
      label: "General tasks for this department: the tailored survey wasn't available",
      salary: fb.salary,
      tasks: fb.tasks,
      levers: [],
    };
  }
  p.departments = role ? [{ name: role.department, roles: [role] }] : [];
  delete p.fallback_roles;
  return p;
}
