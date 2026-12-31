import { WORDS } from "./words";

export type Kinds = { small: boolean; capital: boolean; digits: boolean; signs: boolean };
const SETS: Record<keyof Kinds, string> = { small: "abcdefghijkmnopqrstuvwxyz", capital: "ABCDEFGHJKLMNPQRSTUVWXYZ", digits: "23456789", signs: "!@#$%&*?-_=+" };

/** A fair choice below `max`: numbers that would favour some letters are thrown away. */
function below(max: number): number {
  const limit = Math.floor(2 ** 32 / max) * max;
  const box = new Uint32Array(1);
  do crypto.getRandomValues(box);
  while (box[0] >= limit);
  return box[0] % max;
}

const pick = (s: ArrayLike<string>) => s[below(s.length)];

export function password(length: number, kinds: Kinds): string {
  const sets = (Object.keys(SETS) as (keyof Kinds)[]).filter((k) => kinds[k]).map((k) => SETS[k]);
  if (!sets.length) return "";
  const all = sets.join("");
  const chars = Array.from({ length }, (_, i) => pick(i < sets.length ? sets[i] : all));
  // one of each kind is certain; now nobody knows where
  for (let i = chars.length - 1; i > 0; i--) {
    const j = below(i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join("");
}

export const passphrase = (count: number) => [...Array.from({ length: count }, () => pick(WORDS)), String(10 + below(90))].join("-");

export function strength(bits: number): { label: string; share: number } {
  const label = bits < 45 ? "Weak" : bits < 60 ? "Fair" : bits < 80 ? "Strong" : "Very strong";
  return { label, share: Math.min(1, bits / 100) };
}
export const passwordBits = (length: number, kinds: Kinds) => length * Math.log2(Math.max(1, (Object.keys(SETS) as (keyof Kinds)[]).reduce((n, k) => n + (kinds[k] ? SETS[k].length : 0), 0)));
export const passphraseBits = (count: number) => count * Math.log2(WORDS.length) + Math.log2(90);
