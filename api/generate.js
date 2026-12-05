// Vercel serverless function: survey answers in, use cases out.
// The Claude API key lives only in Vercel's environment variables
// (ANTHROPIC_API_KEY). It never reaches the browser or the repo.
import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { readFileSync } from "node:fs";
import path from "node:path";
import { validateSurvey } from "../lib/logic.js";
import { MODEL, ResponseSchema, buildSystem, buildUserMessage } from "../lib/prompt.js";

const root = process.cwd();
const guidelines = readFileSync(path.join(root, "config", "guidelines.md"), "utf8");
const company = JSON.parse(readFileSync(path.join(root, "config", "companies", "housewares-650m.json"), "utf8"));
const system = buildSystem(guidelines, company);

export default async function handler(req, res) {
  if (req.method === "GET") {
    return res.status(200).json({ live: Boolean(process.env.ANTHROPIC_API_KEY), model: MODEL });
  }
  if (req.method !== "POST") return res.status(405).json({ error: "method_not_allowed" });
  if (!process.env.ANTHROPIC_API_KEY) {
    return res.status(503).json({ error: "no_key", message: "Live mode isn't connected yet. Try a sample employee." });
  }

  const survey = typeof req.body === "string" ? safeParse(req.body) : req.body;
  const errors = validateSurvey(survey, company);
  if (errors.length) return res.status(400).json({ error: "bad_survey", message: errors.join(" ") });

  const client = new Anthropic();
  try {
    const response = await client.messages.parse({
      model: MODEL,
      max_tokens: 8000,
      output_config: { effort: "medium", format: zodOutputFormat(ResponseSchema) },
      system,
      messages: [{ role: "user", content: buildUserMessage(survey, company) }],
    });
    if (response.stop_reason === "refusal") {
      return res.status(422).json({ error: "refusal", message: "Claude declined this one. Try rewording a custom task." });
    }
    if (response.stop_reason === "max_tokens" || !response.parsed_output) {
      return res.status(502).json({ error: "incomplete", message: "The answer came back incomplete. Please try again." });
    }
    return res.status(200).json({ raw: response.parsed_output, model: response.model, usage: response.usage });
  } catch (err) {
    if (err instanceof Anthropic.RateLimitError) {
      return res.status(429).json({ error: "rate_limited", message: "Busy right now. Try again in a minute." });
    }
    if (err instanceof Anthropic.AuthenticationError || err instanceof Anthropic.PermissionDeniedError) {
      return res.status(503).json({ error: "no_key", message: "Live mode isn't connected. Try a sample employee." });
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
