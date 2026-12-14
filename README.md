# Employee AI Accelerator

**Find the highest-value AI work across a company in a week, and know what ships Monday.**

**Live demo:** [employee-ai-accelerator.vercel.app](https://employee-ai-accelerator.vercel.app) · **2-minute walkthrough:** [Loom to come]

Built by Sasha Mead, with Claude Code.

## Try it in 2 minutes

You can run it yourself in 2 minutes:

1. Open the demo and type a U.S.-listed public company and your role, such as "Accounts payable specialist".
2. Say in a sentence what you'd most like AI to help you with. Optionally, add your company's AI policy. While you type, Claude builds a survey for your role at that company.
3. Tick three or four tasks, say roughly what share of your week each takes, and tick the data they touch.
4. Hit **Get my use cases**. Claude returns a personal plan in 20 to 30 seconds.
5. Open **Leadership view** to see your answers rolled up.

No time? Tap any sample employee on the first screen to see a finished plan.

## What it does

An AI audit usually starts with a survey and interviews. Employees fill in the survey and get nothing back. Tenex's [public AI strategy playbook](https://www.tenex.co/playbooks/build-an-ai-strategy-that-works) puts it well: "Employees don't always tell managers what's broken, but they will tell a survey."

This survey gives something back, and it's tailored to the person's company and role. In five minutes, each employee gets their own plan, aimed first at the goal they wrote in their own words:

- **Quick wins** they can start Monday with an approved tool, each with a ready-to-paste prompt.
- **Bigger bets** where an agent runs the whole workflow and a person approves the result. These go to the company's AI Office with one tap.

Leadership gets a ranked view of where the value is:

- **The agent roadmap:** bigger bets ranked by estimated value, with the decision that unlocks each one.
- **Ship Monday:** green quick wins that need nothing from anyone.
- **What's blocking value:** which guidelines hold up the most value, so leaders know which decisions to make first.
- **What people want from AI:** a short theme for each person's goal, counted across the company.
- Value by department, hours by business KPI, the AI Office queue, and the tasks people most want help with.

## Flags

Every use case gets a flag. The flags show speed to value, not just risk.

| Flag | Means | Typical reason |
| --- | --- | --- |
| Green | Ship now | Approved tool, data cleared for it |
| Yellow | One fix first | Check a partner agreement with Legal, have IT turn on a feature, or get AI Office approval for a supervised agent |
| Red | Needs a decision | Restricted data (such as payroll or background checks) without an approved use case, or AI making decisions about people. Every red comes with a version that's allowed today |

**Claude suggests, code checks.** Claude proposes each use case and its flag. Code then re-checks it against the company's tool and data rules and raises the flag if Claude was too lenient. Code never lowers a flag. The rules live in `lib/logic.js`, and `npm test` runs the checks.

## Time saved and value

Every number is a range, and the math is shown on the page. Claude only judges how well AI fits a task. Code does the arithmetic.

- **Time saved per week** = the task's hours × the share of that time AI can take.
  - Task hours come from the share of the week the employee enters, at a 40-hour week.
  - Share AI can take, by fit: automate 50–80% (bigger bets), high 30–50%, medium 15–30%, low 5–15%.
- **Value per year** (leadership view only) = hours saved × 46 weeks × (salary midpoint × 1.3 ÷ 2,080).
- Red ideas count zero until approved and are shown separately.
- Every total is a sum of use-case rows, so any number traces back to a specific idea.

All of these inputs are labeled **Assumed**: the fit bands, the 40-hour week, 46 weeks, the 1.3 loaded-cost multiplier and the salary ranges. A real engagement would replace them with the client's numbers. The real measure is a 30-day check-in on hours saved and whether each KPI moved.

Each use case also names the business KPI it moves, such as deductions recovered or forecast error. It's marked **direct** when the use case changes the KPI itself and **indirect** when it feeds it. KPIs are named, not priced.

## Your company

**Type any U.S.-listed public company.** The name or ticker is checked against Nasdaq's public list of U.S.-listed companies (Nasdaq, NYSE and other U.S. exchanges). While the person writes their goal, two short Claude calls run in the background:

1. **Role and tasks** (a few seconds): Claude checks the role makes sense, then returns 6 to 8 tasks that role does at that company, a typical salary range, and data types specific to the company, such as partner data.
2. **Company profile** (about 10 seconds): what the company does, a few facts, the six value levers to aim at, and any brands or regulations that matter.

Both come from Claude's own knowledge, with no web search, so they're fast and labeled **Assumed**: they may be out of date. If a call fails, the survey falls back to general tasks for the department, and the plan falls back to a generic profile and says so. Private or unknown companies are turned away for now.

## The sample employees

The seven sample employees work at **a $650M housewares company**, an outside-in profile built only from a real listed company's public filings, earnings materials and job postings, then anonymized. It is not affiliated with or endorsed by that company. Every item in the profile is labeled:

- **Published:** from the company's filings, earnings materials or job postings
- **Similar company:** from a job posting for the same role at a similar company
- **Assumed:** a placeholder a real client would confirm or replace

The guidelines are generic, so any company can adopt them.

## Your company's AI policy (optional)

A person can upload their company's AI policy as a PDF or text, or paste it in. It sits on top of the generic guidelines, and **the stricter rule wins**. If the policy bans a tool, data type or use, the flag goes up and the plan cites the policy. If the policy seems to allow something the guidelines flag, the flag stays, with a note to confirm with the company's AI owner. The policy is sent to Claude for that plan only and isn't saved.

## Who has used it

Sasha built and tested it; there are no outside testers yet. The seven sample employees are real Claude output: a GitHub Action sends each sample survey through the live site and saves what comes back.

## How it's built

| Piece | What it does |
| --- | --- |
| `index.html` | The whole front end, plain HTML and JavaScript with no build step |
| `api/generate.js` | The Vercel serverless function that writes the plan, so the API key stays on the server |
| `api/company.js` | The two short background calls for a real public company: role and tasks, and the company profile |
| `lib/assemble.js` | Builds a full company profile from the generic one plus what those calls return, the same way in the browser and on the server |
| `lib/prompt.js` | What Claude receives, and the structured output schema |
| `lib/logic.js` | The rule check, time and value math, and the leadership rollup |
| `config/guidelines.md` | The Employee AI Guidelines: plain-language and generic |
| `config/companies/` | The base profile used for every company, and the sample employees' company profile |
| `config/tickers.json` | The list of U.S.-listed public companies, refreshed from Nasdaq's symbol directory by a GitHub Action |
| `demo/samples.json` | Seven sample employees, so the demo works instantly |

**Tooling:** Claude API (Claude Haiku 5.5 with structured outputs), Vercel, GitHub Actions, and Claude Code. One person's run, three Claude calls in all, costs well under a cent.

## Limits

- **The leadership view only shows responses from your own browser**, plus the labeled sample employees. Responses are stored in the visitor's browser, and there's no shared database yet. A shared store is the next step for a real rollout.
- All value figures are estimates built on Assumed inputs, as described above.
- Responses are saved without names. The goal and any policy aren't saved; only Claude's short theme for the goal is.
- Profiles for real companies come from Claude's training data, so they can be out of date. Public companies only for now.
- Not a formal policy or legal advice.

## Run your own copy

1. Fork this repo and import it into Vercel.
2. In Vercel, add the environment variable `ANTHROPIC_API_KEY` with a key from the Claude Console. Optional: set `CLAUDE_MODEL` to use a different model.
3. Deploy. Without a key, the site runs in demo mode with the sample employees.

Adoption levels are adapted from Tenex's public AI strategy playbook.
