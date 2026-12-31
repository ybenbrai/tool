import { cva, type VariantProps } from "class-variance-authority";
import type { ButtonHTMLAttributes, InputHTMLAttributes, ReactNode } from "react";
import { cn } from "@/lib/utils";

const button = cva(
  "inline-flex items-center justify-center gap-2 rounded-xl font-medium whitespace-nowrap transition outline-none focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-45 active:not-disabled:scale-[0.98] [&_svg]:size-4.5 [&_svg]:shrink-0",
  {
    variants: {
      look: {
        main: "bg-primary text-primary-foreground hover:not-disabled:brightness-110",
        plain: "border bg-card hover:not-disabled:bg-accent",
        quiet: "hover:not-disabled:bg-accent",
      },
      size: { normal: "h-11 px-4 text-sm", big: "h-12 px-6 text-base", icon: "size-11" },
    },
    defaultVariants: { look: "plain", size: "normal" },
  },
);

export function Button({ className, look, size, type = "button", ...props }: ButtonHTMLAttributes<HTMLButtonElement> & VariantProps<typeof button>) {
  return <button type={type} className={cn(button({ look, size }), className)} {...props} />;
}

export const field = "w-full rounded-xl border bg-card px-3.5 text-base outline-none transition focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/30";

export function Input({ className, ...props }: InputHTMLAttributes<HTMLInputElement>) {
  return <input className={cn(field, "h-11", className)} {...props} />;
}

export function Panel({ title, children, className }: { title?: string; children: ReactNode; className?: string }) {
  return (
    <section className={cn("rounded-2xl border bg-card p-4", className)}>
      {title ? <h2 className="mb-3 text-sm font-semibold">{title}</h2> : null}
      {children}
    </section>
  );
}

/** A row of choices of which one is on. */
export function Choice<T extends string>({ label, value, options, onChange, className }: { label: string; value: T; options: { value: T; label: ReactNode; name?: string }[]; onChange: (value: T) => void; className?: string }) {
  return (
    <div role="group" aria-label={label} className={cn("flex flex-wrap gap-1 rounded-xl bg-muted p-1", className)}>
      {options.map((o) => (
        <button key={o.value} type="button" aria-pressed={o.value === value} aria-label={o.name} onClick={() => onChange(o.value)}
          className={cn("flex min-h-9 flex-1 items-center justify-center gap-1.5 rounded-lg px-3 text-sm font-medium whitespace-nowrap outline-none transition focus-visible:ring-3 focus-visible:ring-ring/50 [&_svg]:size-4", o.value === value ? "bg-card shadow-sm" : "text-muted-foreground hover:text-foreground")}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Switch({ checked, onChange, children }: { checked: boolean; onChange: (on: boolean) => void; children: ReactNode }) {
  return (
    <label className="flex min-h-11 cursor-pointer items-center justify-between gap-3 text-sm font-medium">
      {children}
      <input type="checkbox" role="switch" checked={checked} onChange={(e) => onChange(e.target.checked)} className="peer sr-only" />
      <span aria-hidden="true" className="relative h-6 w-11 shrink-0 rounded-full bg-muted-foreground/35 transition peer-checked:bg-primary peer-focus-visible:ring-3 peer-focus-visible:ring-ring/50 after:absolute after:start-0.5 after:top-0.5 after:size-5 after:rounded-full after:bg-white after:shadow after:transition peer-checked:after:translate-x-5" />
    </label>
  );
}

export function Alert({ children }: { children: ReactNode }) {
  return <p role="alert" className="rise rounded-xl border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-pretty">{children}</p>;
}
