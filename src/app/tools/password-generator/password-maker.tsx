"use client";
import { useCallback, useEffect, useState } from "react";
import { Check, Copy, RefreshCw } from "lucide-react";
import { Button, Choice, Panel, Switch } from "@/components/ui";
import { passphrase, passphraseBits, password, passwordBits, strength, type Kinds } from "@/lib/password";

const NAMES: Record<keyof Kinds, string> = { small: "Small letters", capital: "Capital letters", digits: "Numbers", signs: "Signs" };

export function PasswordMaker() {
  const [kind, setKind] = useState<"letters" | "words">("letters");
  const [length, setLength] = useState(18);
  const [count, setCount] = useState(6);
  const [kinds, setKinds] = useState<Kinds>({ small: true, capital: true, digits: true, signs: true });
  const [value, setValue] = useState("");
  const [copied, setCopied] = useState(false);
  const renew = useCallback(() => (setValue(kind === "words" ? passphrase(count) : password(length, kinds)), setCopied(false)), [kind, count, length, kinds]);
  useEffect(renew, [renew]);
  const { label, share } = strength(kind === "words" ? passphraseBits(count) : passwordBits(length, kinds));

  return (
    <div className="flex flex-col gap-4">
      <Panel>
        <output aria-live="polite" data-testid="password" className="flex min-h-20 items-center justify-center rounded-xl bg-muted p-4 text-center font-mono text-xl break-all select-all sm:text-2xl">{value}</output>
        <div className="mt-3 flex items-center gap-3 text-sm font-medium"><div className="h-2 flex-1 overflow-hidden rounded-full bg-muted" aria-hidden="true"><div className="h-full rounded-full bg-green-600 transition-all" style={{ width: `${share * 100}%`, background: share < 0.45 ? "var(--destructive)" : share < 0.6 ? "#d97706" : undefined }} /></div>{label}</div>
        <div className="mt-4 grid grid-cols-2 gap-2">
          <Button size="big" onClick={renew}><RefreshCw />New one</Button>
          <Button look="main" size="big" onClick={() => navigator.clipboard?.writeText(value).then(() => setCopied(true), () => {})}>{copied ? <Check /> : <Copy />}{copied ? "Copied" : "Copy"}</Button>
        </div>
      </Panel>
      <Panel>
        <Choice label="Kind of password" value={kind} onChange={setKind} options={[{ value: "letters", label: "Letters and signs" }, { value: "words", label: "Easy words" }]} />
        {kind === "words" ? (
          <label className="mt-4 block text-sm font-medium">{count} words<input type="range" min={3} max={9} value={count} onChange={(e) => setCount(+e.target.value)} className="mt-2 block h-8 w-full" /></label>
        ) : (
          <>
            <label className="mt-4 block text-sm font-medium">{length} characters<input type="range" min={8} max={64} value={length} onChange={(e) => setLength(+e.target.value)} className="mt-2 block h-8 w-full" /></label>
            <div className="mt-2 divide-y">
              {(Object.keys(NAMES) as (keyof Kinds)[]).map((k) => <Switch key={k} checked={kinds[k]} onChange={(on) => { const next = { ...kinds, [k]: on }; if (Object.values(next).some(Boolean)) setKinds(next); }}>{NAMES[k]}</Switch>)}
            </div>
          </>
        )}
      </Panel>
    </div>
  );
}
