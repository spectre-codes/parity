# What PARITY does not do

PARITY is decision support, not legal advice. All people and amounts in the demo are synthetic.

## The Disclosure Firewall

- **What it stops:** working out one person's exact pay by combining published averages, such as subtracting one from another. This includes a single worker who also uses their own pay.
- **What it does not stop:**
  - Narrowing someone's pay down to a range.
  - Anything learned from medians.
  - Several workers pooling their own salaries.
  - One person's raise. If only one person's pay changed between two answers, the difference shows their exact raise. PARITY does not block this yet.
  - A raise that everyone knows about. If everyone gets the same known raise, someone can correct for it and work out the pay of a person who left. PARITY does not block this yet.
  - A group where everyone earns the same. The average is then everyone's pay.
- **Art. 9 report numbers are not in the pool.** The firewall does not check an answer against published Art. 9 figures. The indicators in the app are shown to HR only.
- **Workers may always disclose their own pay (Art. 7(5)).** PARITY controls only what the employer releases.
- **Only answers sent through PARITY and moves into Done are checked.** PARITY cannot stop HR from typing figures into a normal comment.
- **Closing a request in any way, also as cancelled, needs an approved answer.** The check is on every move into a status that Jira counts as done.

## Who can see pay

- **Anyone who administers the PARITY project or the Jira site counts as HR** and can see pay data.
- **A representative who works in the same group may work out a colleague's pay.** PARITY removes only the person who asked, because Atlassian accounts are not linked to workers.
- **Workers cannot open PARITY to see their own pay.** HR must give it to them separately.

## Not built yet

- **No import of real employee data.** The app runs on a synthetic company.
- **Art. 9:** only indicators (a), (c) and (f) are calculated.
- **The Rovo agent only explains.** It has no actions and no access to PARITY's data.
- **Nothing is deleted on a schedule.** The data stays until an administrator resets or removes the demo.

## Figures and deadlines

- **Hourly pay is annual pay ÷ 2,080.** This is an assumption (52 weeks of 40 hours). Contracts differ.
- **Jira's own "Time to resolution" box is not PARITY's deadline.** It is Jira Service Management's default timer. The legal deadline is the one PARITY shows.

## The ledger

- **What it keeps about people:** the worker ID and pay version number of everyone in the group, the approver's account ID, and the name and ID of the representatives' team or project role. The account IDs of the recipients are stored in a separate table; the entry holds only their number and a SHA-256 of the list.
- **The head anchor is in the same database as the ledger.** It catches partial or accidental deletion of the newest entries. It does not stop someone with full access to the database, who could change both.
- **Missing newest entries are a warning, not a stop.** PARITY shows it in the HR review, the issue panel and the Ledger tab, but HR can still approve. The firewall then checks only against the entries that are left. A newest entry that was replaced by another one with a correct hash gives the same warning. Any other changed entry does stop approvals.
- **The anchor is written just after the entry, not together with it,** because Forge SQL has no transactions. If that second write fails, the newest entry is not anchored until the next approval or the next "Verify ledger". If the anchor itself is missing, "Verify ledger" sets a new one and says so.
- **Two approvals at the same moment:** the second is checked again against the first. This is unit-tested. It was also tried once on real Forge SQL, on 19 December 2026 with an earlier version: of four approvals sent at once, three got separate entries and one was refused, because its request was already approved.

## Speed on Forge (measured)

With the demo company, which has 119 workers in its records:

| What | Time | How it was measured |
|---|---|---|
| Opening PARITY | 0.8 to 1.3 s | In the browser, 20 December 2026, version 3.23.0 |
| One firewall check | 0.8 to 1.2 s | The same |
| The slowest call (representatives) | 2.3 s | The same |
| The check when a request moves to Done | 26 to 405 ms | Inside Forge, from the production logs: 16 runs on 19 and 20 December 2026, versions up to 3.24.0 |

**Large data on Forge is not measured.** PARITY loads whole tables, and Forge SQL limits one response to 4 MiB ([Forge SQL limits](https://developer.atlassian.com/platform/forge/limits-sql/)).

## Scale (measured)

Measured on 20 December 2026 on a laptop (Intel Core Ultra 7 255H, Node v24.23.0) with synthetic companies. Results: [bench/results.json](bench/results.json).

- **These are engine-only times.** They leave out database loading, the ledger check and the permission check. They were not measured on Forge, which allows 25 seconds per call ([Forge invocation limits](https://developer.atlassian.com/platform/forge/limits-invocation/)).
- **About 12.5 workers per category:** one decision took at most 1.8 s in every case, from 100 to 100,000 workers with up to 500 earlier answers. The slowest was 5,000 workers with 500 earlier answers. At 100,000 workers with 500 earlier answers, the median was 172 ms and the maximum 407 ms.
- **Larger categories are slower.** With 10,000 workers and 100 per category:
  - 50 earlier answers: median 218 ms.
  - 200 earlier answers: about 2.9 s. This was a trial run with a profiler on, so it is not in `bench/results.json`.
  - 500 earlier answers: not measured. Building the pool had reached 417 answers after 37 minutes and hit the 1-hour cap before 500. **Whether a decision fits under 25 seconds there is unknown.**
- **Where the time goes:** in that 200-answer trial, 93% was spent in `inSpan` (`engine/firewall.ts`). It runs once per worker who appears in earlier answers with two or more pay versions, for example before and after a raise. Planned next step, not built yet: an incremental span check.
- **Correctness at scale:** 0 disagreements with the independent checker `sim/checker.py`, and 0 exact salaries exposed, over 200 decisions at 1,000 workers and 50 at 10,000.
