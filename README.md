# PARITY

PARITY is a Jira Service Management app for HR teams that answer pay information requests under Directive (EU) 2023/970. It checks every answer against all earlier ones and blocks the answer that would reveal one person's exact pay.

## The problem

Six women do the same job. One asks for the average pay, and HR answers: €45,908.33. Then Maria leaves. Someone asks again, and HR answers for the five who stayed: €45,620.00.

6 × the first average − 5 × the second = **€47,349.98**. Maria earned €47,350.00.

A rule like "never answer for fewer than 5 people" lets both answers out.

## How it works

1. **A request starts a deadline.** Each pay information request is a Jira request with its legal deadline: two months at most, 8 days in Malta.
2. **The firewall checks the answer.** It treats every published average as an equation, uses exact fractions, and looks for a way to solve it for one person's pay. It sees only who is in each group, never the amounts.
3. **HR sees why an answer is blocked,** as a sum, and what can be sent instead: an earlier answer, a broader group, or the exact averages for the workers' representatives only.
4. **Jira enforces it.** A workflow validator refuses to move a request to Done without an approved answer.
5. **Every approved answer goes into a ledger.** The entries are chained with SHA-256, so a changed entry is noticed.

This version runs on an invented company. All people and amounts are synthetic.

## Atlassian parts it uses

- **Jira and Jira Service Management:** the project, the requests, a workflow validator, an issue panel and the PARITY page
- **Forge SQL:** the only place where a worker's pay is stored
- **Teamwork Graph:** the members of the team that represents the workers
- **Rovo:** a small agent that explains figures. It has no actions and no access to PARITY's data

The app has no external servers.

## Run the tests

You need Node 24 and Python 3.

```
npm install
npm test
npm run typecheck
```

`npm test` also runs `sim/checker.py`, a second checker written separately in Python, on 2,000 random attack sequences.

## Read more

- [JUDGES.md](JUDGES.md): install PARITY and see it in 5 minutes
- [LIMITS.md](LIMITS.md): what PARITY does not do, and measured speed
- [TEST-RUN.md](TEST-RUN.md): what was tested, and how

PARITY is decision support, not legal advice.
