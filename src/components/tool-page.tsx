import Link from "next/link";
import type { ReactNode } from "react";
import { ThemeToggle } from "@/components/theme-toggle";
import { cn } from "@/lib/utils";

export function SiteHeader() {
  return (
    <header className="border-b bg-background/90">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4">
        <Link href="/" className="flex min-h-11 items-center gap-2.5 rounded-lg font-bold tracking-tight">
          <svg viewBox="0 0 32 32" className="size-9" aria-hidden="true"><rect width="32" height="32" rx="9" className="fill-primary" /><path d="M13 7h6v6h6v6h-6v6h-6v-6H7v-6h6z" className="fill-primary-foreground" /></svg>
          Swiss Army Tools
        </Link>
        <ThemeToggle />
      </div>
    </header>
  );
}

export function ToolPage({ title, text, children, narrow }: { title: string; text: string; children: ReactNode; narrow?: boolean }) {
  return (
    <>
      <SiteHeader />
      <main className={cn("mx-auto px-4 pt-7 pb-20", narrow ? "max-w-3xl" : "max-w-6xl")}>
        <nav aria-label="Breadcrumb" className="text-sm"><Link href="/" className="-m-2 inline-block p-2 text-muted-foreground hover:text-foreground">← All tools</Link></nav>
        <h1 className="mt-2 text-3xl font-bold tracking-tight">{title}</h1>
        <p className="mt-1 mb-6 max-w-2xl text-muted-foreground text-pretty">{text}</p>
        {children}
      </main>
    </>
  );
}
