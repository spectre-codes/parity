# Gate 2 results (measured 2026-12-19)

Synthetic companies, 12 simulated months. Rates are assumptions fixed before the first run (`sim/world.ts`): 15% leave per year, refilled after 15-60 days; 5% change level per year, half with a pay change; 85% get a raise in month 7. 200 random companies of 60 workers, 40 of 300.

Reproduce: `node sim/run.ts <60|300> <companies> <share asking per month>`, then `python3 -I sim/checker.py < sim/out/audits-*.jsonl`.

## Naive minimum group size: workers whose pay anyone can compute

| Workers | Ask per month | k | Fully answered | Companies with a leak | Exposed workers, mean (max) |
|---|---|---|---|---|---|
| 60 | 2% | 3 | 37.2% | 39% | 0.52 (4) |
| 60 | 2% | 5 | 8.6% | 21.5% | 0.27 (4) |
| 60 | 2% | 10 | 0.1% | 0% | 0.00 (0) |
| 60 | 5% | 3 | 36.8% | 85% | 2.04 (6) |
| 60 | 5% | 5 | 8% | 57% | 0.86 (4) |
| 60 | 5% | 10 | 0.1% | 0% | 0.00 (0) |
| 60 | 10% | 3 | 37% | 98.5% | 4.22 (13) |
| 60 | 10% | 5 | 7.9% | 79% | 1.73 (6) |
| 60 | 10% | 10 | 0.1% | 0% | 0.00 (0) |
| 300 | 2% | 3 | 85.4% | 100% | 13.60 (21) |
| 300 | 2% | 5 | 62.4% | 100% | 12.28 (21) |
| 300 | 2% | 10 | 10.2% | 100% | 6.65 (12) |
| 300 | 5% | 3 | 84.9% | 100% | 34.65 (50) |
| 300 | 5% | 5 | 62.2% | 100% | 31.07 (44) |
| 300 | 5% | 10 | 9.9% | 100% | 17.27 (30) |
| 300 | 10% | 3 | 84.5% | 100% | 53.17 (83) |
| 300 | 10% | 5 | 62.3% | 100% | 46.80 (71) |
| 300 | 10% | 10 | 10% | 100% | 25.60 (40) |

## PARITY: share of requests by outcome (0 exposed workers in every run)

| Workers | Ask per month | Policy | Exact | Repeated (as of date) | Coarser group | Art. 12(3) route | Data age, 95th pct |
|---|---|---|---|---|---|---|---|
| 60 | 2% | as in brief | 32% | 0% | 41.8% | 26.2% | 0 days |
| 60 | 2% | monthly snapshot | 31.3% | 0% | 41.4% | 27.3% | 29 days |
| 60 | 2% | quarterly snapshot | 32% | 0% | 41.4% | 26.6% | 87 days |
| 60 | 2% | wait for 3 changes | 32% | 2.9% | 40.8% | 24.3% | 64 days |
| 60 | 2% | reissue last | 32.2% | 5.3% | 39.1% | 23.3% | 142 days |
| 60 | 2% | monthly + reissue | 31.6% | 6% | 38.4% | 23.9% | 154 days |
| 60 | 5% | as in brief | 27.7% | 0% | 38.4% | 33.9% | 0 days |
| 60 | 5% | monthly snapshot | 27.5% | 0% | 38.2% | 34.3% | 29 days |
| 60 | 5% | quarterly snapshot | 27.5% | 0% | 39.6% | 32.9% | 86 days |
| 60 | 5% | wait for 3 changes | 27.8% | 4.9% | 37.2% | 30.1% | 96 days |
| 60 | 5% | reissue last | 27.9% | 8.8% | 35.2% | 28.1% | 182 days |
| 60 | 5% | monthly + reissue | 27.7% | 9% | 35% | 28.3% | 198 days |
| 60 | 10% | as in brief | 24.9% | 0% | 34.5% | 40.5% | 0 days |
| 60 | 10% | monthly snapshot | 25.7% | 0% | 34.5% | 39.8% | 29 days |
| 60 | 10% | quarterly snapshot | 26.4% | 0% | 38.2% | 35.4% | 86 days |
| 60 | 10% | wait for 3 changes | 25.1% | 7.1% | 33.1% | 34.7% | 107 days |
| 60 | 10% | reissue last | 25.3% | 11.5% | 31% | 32.2% | 181 days |
| 60 | 10% | monthly + reissue | 25.9% | 10.6% | 31.4% | 32% | 188 days |
| 300 | 2% | as in brief | 51.6% | 0% | 24.8% | 23.7% | 0 days |
| 300 | 2% | monthly snapshot | 53.8% | 0% | 23.8% | 22.4% | 29 days |
| 300 | 2% | quarterly snapshot | 58.8% | 0% | 23.9% | 17.3% | 86 days |
| 300 | 2% | wait for 3 changes | 55.6% | 18.5% | 14.8% | 11.1% | 94 days |
| 300 | 2% | reissue last | 56.4% | 28.3% | 9.5% | 5.8% | 132 days |
| 300 | 2% | monthly + reissue | 57.7% | 26% | 10.1% | 6.2% | 152 days |
| 300 | 5% | as in brief | 40.3% | 0% | 20.8% | 38.9% | 0 days |
| 300 | 5% | monthly snapshot | 44.2% | 0% | 21.3% | 34.4% | 29 days |
| 300 | 5% | quarterly snapshot | 54.8% | 0% | 21.3% | 23.9% | 86 days |
| 300 | 5% | wait for 3 changes | 43.2% | 25.8% | 13.5% | 17.5% | 113 days |
| 300 | 5% | reissue last | 44.5% | 39.6% | 8.1% | 7.8% | 144 days |
| 300 | 5% | monthly + reissue | 47.6% | 36.5% | 7.9% | 8% | 164 days |
| 300 | 10% | as in brief | 37% | 0% | 18.5% | 44.5% | 0 days |
| 300 | 10% | monthly snapshot | 41.7% | 0% | 19.3% | 39% | 29 days |
| 300 | 10% | quarterly snapshot | 53.5% | 0% | 20.4% | 26% | 86 days |
| 300 | 10% | wait for 3 changes | 39.2% | 29.1% | 11.1% | 20.7% | 109 days |
| 300 | 10% | reissue last | 40.2% | 44.1% | 6.8% | 8.9% | 142 days |
| 300 | 10% | monthly + reissue | 43.5% | 40.4% | 7.2% | 9% | 164 days |

### Chosen policy (Harvey, 2026-12-19)

Blocked answers repeat the category's last safe answer if it is at most 90 days old, labelled "as of <date>"; otherwise coarser group, then Art. 12(3) route. Cells: exact / repeated / coarser / route (data age, 95th pct). Reproduce with `chosen` as the fourth argument.

| Policy | 60 workers, 5% | 300 workers, 5% | 300 workers, 10% | Exposed workers |
|---|---|---|---|---|
| repeat up to 90 days | 27.7 / 3.5 / 37.5 / 31.2% (63 days) | 43.4 / 24.1 / 14.1 / 18.5% (78 days) | 39.5 / 29.1 / 11.1 / 20.3% (79 days) | 0 |

Requests in a category with only 1 or 2 women or men, which no exact average can answer safely: 62.8% (60 workers, 2%), 63.2% (60 workers, 5%), 63% (60 workers, 10%), 14.6% (300 workers, 2%), 15.1% (300 workers, 5%), 15.5% (300 workers, 10%).

## Worked examples

- Simulated company (60 workers, seed 2, k = 5, Engineering L2, one sex): 7 x 48,305.29 - 6 x 49,441.83 = 41,486.05. Actual pay: 41,486.
- Demo scenario (`sim/maria.ts`): 6 x 45,908.33 - 5 x 45,620.00 = 47,349.98. Actual pay: 47,350. PARITY: first answer SAFE, second BLOCKED.
- In the 200 companies of 60 (k = 5, 5% ask), all 172 exposed workers fell to one subtraction of two averages rounded to cents; largest error EUR 0.08.

## Independent Python checker

- Attack search: 2,000 random sequences, 39,426 decisions (13,278 SAFE, 26,148 BLOCKED), 0 disagreements, 0 leaks. It rejected all three deliberately broken engines.
- Simulated pools: 3,690 re-audited (all of 60 workers at 5% and 10%; 10 of 40 companies of 300 at 5%), 0 mismatches.
