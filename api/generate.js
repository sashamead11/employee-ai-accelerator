// Vercel serverless function: survey answers in, use cases out.
// The Claude API key lives only in Vercel's environment variables
// (ANTHROPIC_API_KEY). It never reaches the browser or the repo.
//
// Body: { survey, company?, gen?, goal?, policy? }
//   survey  the survey answers (a bare survey is also accepted, for the sample scripts)
//   company { name, ticker } for a real public company; omit for the demo company
//   gen     { survey, profile }: what the two background calls returned (either can be null)
//   goal    the employee's goal for AI, in their words (sent to Claude, never saved)
//   policy  { text } or { pdf } (base64): the company's own AI policy (sent to Claude, never saved)
import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { readFileSync } from "node:fs";
import path from "node:path";
import { validateSurvey } from "../lib/logic.js";
import { assembleProfile } from "../lib/assemble.js";
import { SurveyGenSchema, ProfileGenSchema } from "../lib/company-prompt.js";
import { MODEL, ResponseSchema, buildSystem, buildUserMessage } from "../lib/prompt.js";
import { cleanCompany } from "./company.js";

// Config is loaded on first use, inside a try, so a missing file shows up as a clear
// error from the health check instead of crashing the whole function.
const root = process.cwd();
let guidelines, demo, generic, demoSystem, loadError = null;
function loadConfig() {
  if (demoSystem || loadError) return;
  try {
    guidelines = readFileSync(path.join(root, "config", "guidelines.md"), "utf8");
    demo = JSON.parse(readFileSync(path.join(root, "config", "companies", "housewares-650m.json"), "utf8"));
    generic = JSON.parse(readFileSync(path.join(root, "config", "companies", "generic.json"), "utf8"));
    demoSystem = buildSystem(guidelines, demo);
  } catch (err) {
    loadError = String(err?.message || err);
    console.error("Config load failed", err);
  }
}

const MAX_POLICY_TEXT = 60000; // characters, about 15,000 tokens
const MAX_POLICY_PDF = 3_000_000; // base64 characters, about a 2.2 MB file (Vercel caps a request at 4.5 MB)

export default async function handler(req, res) {
  loadConfig();
  if (req.method === "GET") {
    return res.status(200).json({ live: Boolean(process.env.ANTHROPIC_API_KEY) && !loadError, key_found: Boolean(process.env.ANTHROPIC_API_KEY), model: MODEL, ...(loadError ? { config_error: loadError } : {}) });
  }
  if (loadError) return res.status(500).json({ error: "config", message: "The app's settings didn't load on the server." });
  if (req.method !== "POST") return res.status(405).json({ error: "method_not_allowed" });
  if (!process.env.ANTHROPIC_API_KEY) {
    return res.status(503).json({ error: "no_key", message: "Live mode isn't connected yet. Try a sample employee." });
  }

  const body = typeof req.body === "string" ? safeParse(req.body) : req.body;
  if (!body || typeof body !== "object") return res.status(400).json({ error: "bad_survey", message: "Missing survey." });
  const isWrapped = body.survey && typeof body.survey === "object";
  const survey = isWrapped ? body.survey : body;

  // Which company profile: the demo, or one assembled for a real public company.
  let company = demo;
  let system = demoSystem;
  if (isWrapped && body.company) {
    const co = cleanCompany(body.company);
    if (!co) return res.status(400).json({ error: "bad_company", message: "Missing company." });
    const genSurvey = body.gen?.survey ? SurveyGenSchema.safeParse(body.gen.survey) : null;
    const genProfile = body.gen?.profile ? ProfileGenSchema.safeParse(body.gen.profile) : null;
    if ((genSurvey && !genSurvey.success) || (genProfile && !genProfile.success)) {
      return res.status(400).json({ error: "bad_profile", message: "The company profile didn't load properly. Please start again." });
    }
    company = assembleProfile(generic, co, genSurvey?.data || null, genProfile?.data || null, { department: String(body.gen?.fallback_department || "") });
    system = buildSystem(guidelines, company);
  }

  const errors = validateSurvey(survey, company);
  if (errors.length) return res.status(400).json({ error: "bad_survey", message: errors.join(" ") });

  let policy = null;
  if (isWrapped && body.policy) {
    if (typeof body.policy.pdf === "string" && body.policy.pdf) {
      if (body.policy.pdf.length > MAX_POLICY_PDF) return res.status(413).json({ error: "policy_too_big", message: "That policy file is too big. Try a PDF under 2 MB, or paste the text." });
      policy = { pdf: body.policy.pdf.replace(/\s+/g, "") };
    } else if (typeof body.policy.text === "string" && body.policy.text.trim()) {
      if (body.policy.text.length > MAX_POLICY_TEXT) return res.status(413).json({ error: "policy_too_big", message: "That policy is too long. Paste the parts about AI, data and tools." });
      policy = { text: body.policy.text };
    }
  }
  const goal = isWrapped ? String(body.goal ?? "").slice(0, 1000) : "";

  const client = new Anthropic();
  const t0 = Date.now();
  try {
    const response = await client.messages.parse({
      model: MODEL,
      max_tokens: 8000,
      output_config: { effort: "medium", format: zodOutputFormat(ResponseSchema) },
      system,
      messages: [{ role: "user", content: buildUserMessage(survey, company, { goal, policy }) }],
    });
    if (response.stop_reason === "refusal") {
      return res.status(422).json({ error: "refusal", message: "Claude declined this one. Try rewording your goal or tasks." });
    }
    if (response.stop_reason === "max_tokens" || !response.parsed_output) {
      return res.status(502).json({ error: "incomplete", message: "The answer came back incomplete. Please try again." });
    }
    return res.status(200).json({ raw: response.parsed_output, model: response.model, usage: response.usage, ms: Date.now() - t0 });
  } catch (err) {
    if (err instanceof Anthropic.RateLimitError) {
      return res.status(429).json({ error: "rate_limited", message: "Busy right now. Try again in a minute." });
    }
    if (err instanceof Anthropic.AuthenticationError || err instanceof Anthropic.PermissionDeniedError) {
      return res.status(503).json({ error: "no_key", message: "Live mode isn't connected. Try a sample employee." });
    }
    if (err instanceof Anthropic.BadRequestError && policy?.pdf) {
      return res.status(400).json({ error: "bad_policy", message: "Claude couldn't read that PDF. Try pasting the policy text instead." });
    }
    if (err instanceof Anthropic.APIError) {
      console.error("Claude API error", err.status, err.message);
      return res.status(502).json({ error: "api_error", message: "Claude couldn't answer just now. Try again, or use a sample employee." });
    }
    console.error(err);
    return res.status(500).json({ error: "server_error", message: "Something went wrong on our side." });
  }
}

function safeParse(s) {
  try { return JSON.parse(s); } catch { return null; }
}
