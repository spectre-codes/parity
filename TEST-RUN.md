# Test run, 20 December 2026

## Live check in Jira

Current version: 3.25.0 (production), 20 December 2026. The full run below was done on 3.24.0 the same day, by hand in the browser as a site administrator. 3.25.0 changes three things on screen and nothing in the engine, the server or the permissions. See "Check of 3.25.0".

- **Site A:** parity-judge-test, looked at only. Nothing was reset, approved, sent or created there.
- **Site B:** one-atlas-i2v4i, the full run.

| Step | Site | Result | What was checked |
|---|---|---|---|
| 1. Menu icon | A | PASS | The PARITY icon is in Jira's menu |
| 2. Tabs | A | PASS | All seven tabs open |
| 3. Open a request | A | PASS | PARITY-3: the page moves to the card, BLOCKED is visible |
| 4. Issue panel | A | PASS | PARITY-3: the group and the averages are shown above the approve button |
| 5. Reset, then Cancel | B | PASS | PARITY asks first. After Cancel: same four requests, same six ledger entries |
| 6. Reset the demo | B | PASS | Seven steps finish, then "Open the requests". 119 workers, 11 categories, 4 earlier answers, requests PARITY-29 to PARITY-32 |
| 7. Maria's case | B | PASS | PARITY-29: BLOCKED with the proof. Approved for the representatives: Works Council, read from Teamwork Graph |
| 8. Workflow check | B | PASS | PARITY-30 has no approved answer. Jira refused Done: "PARITY: approve an answer for this request first (open it in the PARITY page or panel)." |
| 9. Greek request | B | PASS | PARITY-31: BLOCKED, broader group approved |
| 10. Malta request | B | PASS | PARITY-32: exact averages approved and sent. The public reply says "Your own pay level is not written in this ticket. HR gives it to you separately." and contains no single person's pay |
| 11. Act as a worker | B | PASS | The only woman in Lead Engineer asked (PARITY-33). The proof says "1 woman" and "Here the average itself is that person's pay." |
| 12. Ledger | B | PASS | "Chain verified · 7 entries". The tamper test found the change at entry 4 of a test copy |
| 13. Fallback role | B | PASS | "Save fallback role" is disabled until a role is chosen. No role was saved |
| 14. Production logs | A and B | PASS | No errors since the deploy |

Jira's consent prompt was not tested live: PARITY does not appear in the account's connected apps, so no per-user access could be removed. The automated tests cover how PARITY passes the prompt on.

### Check of 3.25.0

On site B, looked at only. Nothing was reset, approved or sent.

| Change | Result | What was checked |
|---|---|---|
| The issue panel names other options only when there are some | PASS | Live: PARITY-30 is blocked and has other options, the sentence is there. PARITY-32 is SAFE and already sent, so its panel has no approval line. Local run with a fake Jira: a SAFE request before approval shows only "Approval is final." No such request was open on site B |
| Card titles are level 2 headings | PASS | Live: the Indicators tab looks the same. Local run of the same build: every tab has one level 1 heading, then only level 2 |
| The blocked count stays inside its grey box at 320 px | PASS | Local run at 320 px in light and dark. Not checked in Jira |
| Production logs | PASS | No errors since the deploy |

## Automated tests

`npm test`: 55 tests, all pass.

- **Attack search:** 2,000 random sequences, 39,426 decisions. An independent Python checker disagreed with 0 of them and found 0 leaks.
- **Maria's case:** first average €45,908.33, second average €45,620.00, recovered pay €47,349.98 (actual €47,350.00). PARITY blocks the second answer.
