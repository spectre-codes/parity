"""Independent checker for the PARITY firewall. Shares no code with the TypeScript engine.

Plain exact Gaussian elimination, once per attacker, on fractions.Fraction.
stdin: JSON lines
  {"mode":"steps","steps":[{"groups":[[var,...],...],"safe":bool},...]}   re-decide every step
  {"mode":"audit","pool":[[var,...],...],"outsider":n,"colleague":n}      count exposed workers
A var is "worker#version".
"""
import json
import sys
from fractions import Fraction


def eliminate(matrix, ncols):
    """Reduced row-echelon form of a dense matrix; returns the nonzero rows."""
    rows = [r[:] for r in matrix]
    top = 0
    for c in range(ncols):
        p = next((i for i in range(top, len(rows)) if rows[i][c]), None)
        if p is None:
            continue
        rows[top], rows[p] = rows[p], rows[top]
        lead = rows[top][c]
        if lead != 1:
            rows[top] = [x / lead if x else x for x in rows[top]]
        pivot = rows[top]
        for i in range(len(rows)):
            f = rows[i][c]
            if i != top and f:
                rows[i] = [a - f * b if b else a for a, b in zip(rows[i], pivot)]
        top += 1
        if top == len(rows):
            break
    return rows[:top]


def known(matrix, cols):
    """Variables whose value follows from the rows: unit rows of the reduced form."""
    out = set()
    for row in eliminate(matrix, len(cols)):
        nz = [i for i, x in enumerate(row) if x]
        if len(nz) == 1:
            out.add(cols[nz[0]])
    return out


def attack(pool):
    """(workers exposed to anyone, workers exposed to anyone or to one colleague)"""
    cols = sorted({v for g in pool for v in g})
    if not cols:
        return set(), set()
    at = {v: i for i, v in enumerate(cols)}
    base = []
    for g in {tuple(sorted(g)) for g in pool}:
        row = [Fraction(0)] * len(cols)
        for v in g:
            row[at[v]] = Fraction(1)
        base.append(row)
    base = eliminate(base, len(cols))
    worker = lambda v: v.split("#")[0]
    outsider = {worker(v) for v in known(base, cols)}
    anyone = set(outsider)
    for a in {worker(v) for v in cols}:
        own = []
        for v in cols:
            if worker(v) == a:
                row = [Fraction(0)] * len(cols)
                row[at[v]] = Fraction(1)
                own.append(row)
        anyone |= {worker(v) for v in known(base + own, cols)} - {a}
    return outsider, anyone


def main():
    n = dict(sequences=0, steps=0, safe=0, blocked=0, disagree=0, leaks=0, audits=0, audit_mismatch=0)
    for line in sys.stdin:
        t = json.loads(line)
        if t["mode"] == "steps":
            n["sequences"] += 1
            pool = []
            for s in t["steps"]:
                trial = pool + s["groups"]
                safe = not attack(trial)[1]
                n["steps"] += 1
                n["safe" if safe else "blocked"] += 1
                n["disagree"] += safe != s["safe"]
                if s["safe"]:
                    pool = trial
            n["leaks"] += len(attack(pool)[1])
        else:
            n["audits"] += 1
            o, c = attack(t["pool"])
            n["audit_mismatch"] += (len(o), len(c)) != (t["outsider"], t["colleague"])
    print(json.dumps(n))
    sys.exit(1 if n["disagree"] or n["leaks"] or n["audit_mismatch"] else 0)


if __name__ == "__main__":
    main()
