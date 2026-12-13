// Vercel serverless function: the two short background calls for a real public company.
// POST { step: "survey", company: { name, ticker }, role }  -> role, tasks and data types
// POST { step: "profile", company: { name, ticker } }       -> context, value levers, brands
// The Claude API key lives only in Vercel's environment variables.
import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { MODEL } from "../lib/prompt.js";
import { findTicker } from "../lib/tickers.js";
import { SurveyGenSchema, ProfileGenSchema, surveySystem, surveyUser, profileSystem, profileUser } from "../lib/company-prompt.js";

const STEPS = {
  survey: { schema: SurveyGenSchema, system: surveySystem, user: (b) => surveyUser(b.company, b.role) },
  profile: { schema: ProfileGenSchema, system: profileSystem, user: (b) => profileUser(b.company) },
};

export default async function handler(req, res) {
  if (req.method !== "POST") return res.status(405).json({ error: "method_not_allowed" });
  if (!process.env.ANTHROPIC_API_KEY) {
    return res.status(503).json({ error: "no_key", message: "Live mode isn't connected yet. Try the demo company." });
  }
  const body = typeof req.body === "string" ? safeParse(req.body) : req.body;
  const step = STEPS[body?.step];
  if (!step) return res.status(400).json({ error: "bad_request", message: "Unknown step." });

  const company = cleanCompany(body.company);
  if (!company) return res.status(400).json({ error: "bad_company", message: "Type a public company's name or ticker." });
  const listed = findTicker(company.ticker || company.name);
  if (listed === false) {
    return res.status(400).json({ error: "not_public", message: "That isn't on the list of U.S.-listed public companies. This works for public companies only for now." });
  }
  if (listed) Object.assign(company, listed);
  const role = String(body.role ?? "").replace(/\s+/g, " ").trim().slice(0, 100);
  if (body.step === "survey" && role.length < 2) return res.status(400).json({ error: "bad_role", message: "Type your role." });

  const client = new Anthropic();
  const t0 = Date.now();
  try {
    // Short answers: thinking off and low effort keep these to a few seconds.
    const response = await client.messages.parse({
      model: MODEL,
      max_tokens: 3000,
      thinking: { type: "disabled" },
      output_config: { effort: "low", format: zodOutputFormat(step.schema) },
      system: step.system(),
      messages: [{ role: "user", content: step.user({ company, role }) }],
    });
    if (response.stop_reason === "refusal") return res.status(422).json({ error: "refusal", message: "Claude declined this one. Try a different role or company." });
    if (response.stop_reason === "max_tokens" || !response.parsed_output) {
      return res.status(502).json({ error: "incomplete", message: "The answer came back incomplete. Please try again." });
    }
    return res.status(200).json({ result: response.parsed_output, company, model: response.model, usage: response.usage, ms: Date.now() - t0 });
  } catch (err) {
    if (err instanceof Anthropic.RateLimitError) return res.status(429).json({ error: "rate_limited", message: "Busy right now. Try again in a minute." });
    if (err instanceof Anthropic.AuthenticationError || err instanceof Anthropic.PermissionDeniedError) {
      return res.status(503).json({ error: "no_key", message: "Live mode isn't connected. Try the demo company." });
    }
    if (err instanceof Anthropic.APIError) {
      console.error("Claude API error", err.status, err.message);
      return res.status(502).json({ error: "api_error", message: "Claude couldn't answer just now." });
    }
    console.error(err);
    return res.status(500).json({ error: "server_error", message: "Something went wrong on our side." });
  }
}

export function cleanCompany(c) {
  if (!c || typeof c !== "object") return null;
  const name = String(c.name ?? "").replace(/\s+/g, " ").trim().slice(0, 120);
  const ticker = String(c.ticker ?? "").replace(/[^A-Za-z0-9.\-]/g, "").slice(0, 12).toUpperCase();
  if (!name && !ticker) return null;
  return { name: name || ticker, ticker };
}

function safeParse(s) {
  try { return JSON.parse(s); } catch { return null; }
}
