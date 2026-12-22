// Exact rationals on BigInt. Always reduced, denominator > 0.
export interface Frac { readonly n: bigint; readonly d: bigint }

const abs = (x: bigint) => (x < 0n ? -x : x);
function gcd(a: bigint, b: bigint): bigint {
  a = abs(a); b = abs(b);
  while (b) [a, b] = [b, a % b];
  return a;
}

export function frac(n: bigint | number, d: bigint | number = 1n): Frac {
  let nn = BigInt(n), dd = BigInt(d);
  if (dd === 0n) throw new Error('zero denominator');
  if (dd < 0n) { nn = -nn; dd = -dd; }
  if (dd === 1n) return { n: nn, d: dd };
  const g = gcd(nn, dd);
  return g === 1n ? { n: nn, d: dd } : { n: nn / g, d: dd / g };
}

export const ONE = frac(1);
export const isZero = (a: Frac) => a.n === 0n;
export const neg = (a: Frac): Frac => ({ n: -a.n, d: a.d });
export const sub = (a: Frac, b: Frac) => a.d === b.d ? frac(a.n - b.n, a.d) : frac(a.n * b.d - b.n * a.d, a.d * b.d);
export const mul = (a: Frac, b: Frac) => frac(a.n * b.n, a.d * b.d);
export const div = (a: Frac, b: Frac) => frac(a.n * b.d, a.d * b.n);
export const str = (a: Frac) => (a.d === 1n ? `${a.n}` : `${a.n}/${a.d}`);
