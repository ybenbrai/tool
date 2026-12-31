import { diffArrays } from "diff";

export type Options = { ignoreCase: boolean; ignoreSpaces: boolean; ignorePunctuation: boolean; by: "word" | "letter" };
export type Part = { text: string; changed: boolean };
export type Row = { kind: "same" | "changed" | "removed" | "added"; left?: Part[]; right?: Part[]; leftNo?: number; rightNo?: number };
export type Result = { rows: Row[]; added: number; removed: number; similarity: number };

const keyOf = (text: string, o: Options) => {
  let key = o.ignoreCase ? text.toLocaleLowerCase() : text;
  if (o.ignorePunctuation) key = key.replace(/[\p{P}\p{S}]+/gu, "");
  if (o.ignoreSpaces) key = key.replace(/\s+/g, "");
  return key;
};

type Token = { text: string; key: string };
function tokensOf(line: string, o: Options): Token[] {
  const pieces = o.by === "letter" ? [...line] : (line.match(/\s+|[\p{L}\p{N}\p{M}_'’]+|[^\s\p{L}\p{N}\p{M}_]/gu) ?? []);
  return pieces.map((text) => ({ text, key: keyOf(text, o) }));
}

/** What does not count (a space, a comma) stays visible, but is never marked. */
function partsOf(tokens: Token[], changed: Set<Token>): Part[] {
  const parts: Part[] = [];
  for (const t of tokens) {
    const mark = changed.has(t);
    const last = parts[parts.length - 1];
    if (last && last.changed === mark) last.text += t.text;
    else parts.push({ text: t.text, changed: mark });
  }
  return parts;
}

function compareLine(a: string, b: string, o: Options) {
  const left = tokensOf(a, o), right = tokensOf(b, o);
  const la = left.filter((t) => t.key !== ""), lb = right.filter((t) => t.key !== "");
  const gone = new Set<Token>(), fresh = new Set<Token>();
  let i = 0, j = 0, same = 0;
  const changes = diffArrays(la, lb, { comparator: (x, y) => x.key === y.key, timeout: 1500 });
  if (!changes) (la.forEach((t) => gone.add(t)), lb.forEach((t) => fresh.add(t)));
  else
    for (const c of changes) {
      const n = c.value.length;
      if (c.removed) for (const t of la.slice(i, (i += n))) gone.add(t);
      else if (c.added) for (const t of lb.slice(j, (j += n))) fresh.add(t);
      else {
        for (const t of la.slice(i, i + n)) same += t.key.length;
        i += n;
        j += n;
      }
    }
  // spaces only count when nothing else changed
  const count = (set: Set<Token>) => [...set].filter((t) => t.key.trim()).length || Math.min(1, set.size);
  return { left: partsOf(left, gone), right: partsOf(right, fresh), gone: count(gone), fresh: count(fresh), same };
}

const linesOf = (text: string) => (text === "" ? [] : text.replace(/\r\n?/g, "\n").split("\n"));

export function compare(a: string, b: string, o: Options): Result {
  const left = linesOf(a).map((text) => ({ text, key: keyOf(text, o) }));
  const right = linesOf(b).map((text) => ({ text, key: keyOf(text, o) }));
  const rows: Row[] = [];
  let i = 0, j = 0, added = 0, removed = 0, same = 0;
  const whole = (text: string): Part[] => [{ text, changed: true }];
  const size = (list: { key: string }[]) => list.reduce((n, l) => n + l.key.length, 0);

  const block = (gone: typeof left, fresh: typeof right) => {
    let g = 0, f = 0;
    while (g < gone.length && f < fresh.length) {
      const line = compareLine(gone[g].text, fresh[f].text, o);
      const longest = Math.max(gone[g].key.length, fresh[f].key.length);
      // Two lines with nothing in common are not one changed line
      if (longest > 0 && line.same / longest < 0.25) {
        if (gone.length - g > fresh.length - f) {
          rows.push({ kind: "removed", left: whole(gone[g].text), leftNo: ++i });
          removed += Math.max(1, line.gone);
          g++;
          continue;
        }
        if (fresh.length - f > gone.length - g) {
          rows.push({ kind: "added", right: whole(fresh[f].text), rightNo: ++j });
          added += Math.max(1, line.fresh);
          f++;
          continue;
        }
      }
      rows.push({ kind: "changed", left: line.left, right: line.right, leftNo: ++i, rightNo: ++j });
      added += line.fresh;
      removed += line.gone;
      same += line.same;
      g++;
      f++;
    }
    const count = (text: string) => Math.max(1, tokensOf(text, o).filter((t) => t.key.trim()).length);
    for (; g < gone.length; g++) (rows.push({ kind: "removed", left: whole(gone[g].text), leftNo: ++i }), (removed += count(gone[g].text)));
    for (; f < fresh.length; f++) (rows.push({ kind: "added", right: whole(fresh[f].text), rightNo: ++j }), (added += count(fresh[f].text)));
  };

  const changes = diffArrays(left, right, { comparator: (x, y) => x.key === y.key, timeout: 4000 }) ?? [{ value: left, removed: true, added: false }, { value: right, removed: false, added: true }];
  for (let c = 0; c < changes.length; c++) {
    const now = changes[c], next = changes[c + 1];
    const n = now.value.length;
    if (!now.added && !now.removed) {
      for (let k = 0; k < n; k++) {
        const l = left[i], r = right[j];
        same += l.key.length;
        rows.push({ kind: "same", left: [{ text: l.text, changed: false }], right: [{ text: r.text, changed: false }], leftNo: ++i, rightNo: ++j });
      }
    } else if ((now.removed && next?.added) || (now.added && next?.removed)) {
      const [gone, fresh] = now.removed ? [n, next.value.length] : [next.value.length, n];
      block(left.slice(i, i + gone), right.slice(j, j + fresh));
      c++;
    } else if (now.removed) block(left.slice(i, i + n), []);
    else block([], right.slice(j, j + n));
  }
  const total = size(left) + size(right);
  const equal = rows.every((r) => r.kind === "same" || (r.kind === "changed" && ![...r.left!, ...r.right!].some((p) => p.changed)));
  // 100% only when nothing differs
  const share = total ? (200 * same) / total : 100;
  return { rows, added, removed, similarity: equal ? 100 : Math.min(99, Math.floor(share)) };
}

const pack = async (bytes: Uint8Array, stream: CompressionStream | DecompressionStream) => new Uint8Array(await new Response(new Blob([bytes as BlobPart]).stream().pipeThrough(stream)).arrayBuffer());

/** Both texts inside the link itself: behind the #, so not even the server sees them. */
export async function toLink(a: string, b: string): Promise<string> {
  const bytes = await pack(new TextEncoder().encode(JSON.stringify([a, b])), new CompressionStream("deflate-raw"));
  let s = "";
  for (const x of bytes) s += String.fromCharCode(x);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
export async function fromLink(code: string): Promise<[string, string] | null> {
  try {
    const bytes = Uint8Array.from(atob(code.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
    const value = JSON.parse(new TextDecoder().decode(await pack(bytes, new DecompressionStream("deflate-raw"))));
    return Array.isArray(value) && value.length === 2 && value.every((v) => typeof v === "string") ? (value as [string, string]) : null;
  } catch {
    return null;
  }
}
