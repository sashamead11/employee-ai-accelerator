# Employee AI Accelerator

**Find the highest-value AI work across a company in a week, and know what can ship Monday.**

Employees answer a five-minute survey about their role and weekly tasks. Claude turns each person's answers into three to five specific AI use cases, checked against a set of Employee AI Guidelines and a company profile. Each person gets their own plan back. Leadership gets the top opportunities ranked by estimated value, each tagged green (ship now), yellow (one fix first) or red (needs a decision).

**Demo:** [link to come] · **2-minute walkthrough:** [Loom to come]

You can run it yourself in 2 minutes: open the demo, pick a role, choose a few tasks, and see your plan and the updated leadership view.

## Why

Tenex's [public AI strategy playbook](https://www.tenex.co/playbooks/build-an-ai-strategy-that-works) says "Employees don't always tell managers what's broken, but they will tell a survey." Most audit surveys collect information and give employees nothing back. This one returns each person's own use cases, ready to try, which should lift response rates and start adoption on day one.

## Inputs to outputs

| Step | What happens |
| --- | --- |
| Survey | Role (14 roles across Finance, HR, Procurement and Sourcing, IT, Supply Chain and Sales), region, up to five tasks with weekly hours and a starred "hand this off" task, data types touched, and current AI use |
| Use cases | Claude reads the guidelines, the company profile and the answers, and returns structured use cases: tool, data touched, flag and the guidelines behind it, the KPI it moves (direct or indirect), how well AI fits the task, a starter prompt and an adoption level |
| Rule check | Code re-checks every suggestion: the tool must be approved and cleared for the data; Restricted data is never green; partner data is at least yellow; KPIs must come from the profile's value levers. It can raise a flag, never lower one |
| Hours and value | Code, not Claude, does the math: task hours × the share AI can take for that fit (high 30–50%, medium 15–30%, low 5–15%). Leadership sees dollars: hours × 46 weeks × (salary midpoint × 1.3 ÷ 2,080). Red ideas count zero until approved |
| Personal plan | Each use case with its first step (yellow) or allowed-today version (red), the math, and a copyable prompt. Team and cross-team ideas can be sent to the AI Office with one tap |
| Leadership view | Top opportunities by value, value by department, hours by value lever, what's blocking value by guideline, the AI Office queue, where time goes, and who answered |

All bands, rates and salary ranges are labeled Assumed. The real measure is a 30-day check-in on hours saved and whether each KPI moved.

## The demo company

The demo uses **a $650M housewares company**, an outside-in profile built from a real listed company's filings, earnings materials and job postings, then anonymized. It isn't affiliated with or endorsed by that company. Every item in the profile is labeled **Published**, **Similar company** or **Assumed**. Swap in another company by editing `config/companies/*.json`; the guidelines stay generic.

## How it's built

- `index.html`: the whole front end, plain HTML and JavaScript, no build step
- `api/generate.js`: one Vercel serverless function that calls the Claude API, so the API key stays on the server
- `lib/logic.js`: the rule check, hours and value math, and the leadership rollup (shared by the page and the server)
- `lib/prompt.js`: what Claude receives, and the output schema
- `config/guidelines.md`: Employee AI Guidelines, generic and plain-language
- `config/companies/housewares-650m.json`: the company profile
- `demo/samples.json`: seven sample employees, so the demo works with no live calls

Built by Sasha Mead. Tooling: Claude API (Claude Haiku 5.5, structured outputs), Vercel (Hobby plan), GitHub. Built with Claude Code.

**Privacy:** responses are saved without names. Custom task text goes to Claude to generate use cases but isn't saved.

## Run your own copy

1. Fork this repo and import it into Vercel.
2. In Vercel, add an environment variable `ANTHROPIC_API_KEY` with a key from the Claude Console. Optional: `CLAUDE_MODEL` to use a different model.
3. Deploy. Without a key, the site runs in demo mode with the sample employees.

`npm test` runs the rule-check and math checks. `npm run samples` regenerates the sample employees through Claude.

## Current limits

- Live responses are kept in the visitor's browser. A shared store for the leadership view is the next step.
- The sample employees are placeholders until regenerated through live mode.
- Adoption levels are adapted from Tenex's public AI strategy playbook.
