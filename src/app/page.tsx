"use client";
import Link from "next/link";
import { useState } from "react";
import { Search } from "lucide-react";
import { SiteHeader } from "@/components/tool-page";
import { Input } from "@/components/ui";
import { TOOLS } from "@/lib/tools";

export default function Home() {
  const [search, setSearch] = useState("");
  const words = search.toLowerCase().split(/\s+/).filter(Boolean);
  const found = TOOLS.filter((t) => words.every((w) => `${t.name} ${t.text} ${t.words}`.toLowerCase().includes(w)));
  return (
    <>
      <SiteHeader />
      <main className="mx-auto max-w-6xl px-4 pt-12 pb-20">
        <h1 className="max-w-2xl text-4xl font-bold tracking-tight text-balance sm:text-5xl">Small tools that just work.</h1>
        <p className="mt-3 max-w-xl text-lg text-muted-foreground text-pretty">For photos, PDF and text. Free, without an account.</p>
        <div className="relative mt-7 max-w-md">
          <Search className="pointer-events-none absolute start-3.5 top-3.5 size-5 text-muted-foreground" aria-hidden="true" />
          <Input type="search" aria-label="Search the tools" placeholder="Search: pdf, photo, qr…" className="h-12 ps-11" value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        <ul className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {found.map(({ name, text, href, icon: Icon }) => (
            <li key={href}>
              <Link href={href} className="group flex h-full gap-4 rounded-2xl border bg-card p-5 outline-none transition hover:-translate-y-0.5 hover:border-primary/50 hover:shadow-lg focus-visible:ring-3 focus-visible:ring-ring/50">
                <span className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-accent text-primary transition group-hover:bg-primary group-hover:text-primary-foreground"><Icon className="size-6" aria-hidden="true" /></span>
                <span><span className="block font-semibold">{name}</span><span className="mt-1 block text-sm text-muted-foreground text-pretty">{text}</span></span>
              </Link>
            </li>
          ))}
        </ul>
        {found.length === 0 ? <p role="status" className="text-muted-foreground">No tool found for “{search}”.</p> : null}
      </main>
    </>
  );
}
