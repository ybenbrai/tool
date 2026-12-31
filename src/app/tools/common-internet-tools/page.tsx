import type { Metadata } from "next";
import { ExternalLink } from "lucide-react";
import { ToolPage } from "@/components/tool-page";

export const metadata: Metadata = { title: "Useful Websites", description: "A short list of good websites, and whether they are free." };

type Site = { name: string; text: string; url: string; account?: boolean; paid?: "partly" };
const GROUPS: { title: string; sites: Site[] }[] = [
  { title: "Pictures and design", sites: [
    { name: "Photopea", text: "Edit photos as in Photoshop, in your browser.", url: "https://www.photopea.com/" },
    { name: "Squoosh", text: "Compress one picture and compare the quality.", url: "https://squoosh.app/" },
    { name: "Canva", text: "Posters, cards and presentations from templates.", url: "https://www.canva.com/", account: true, paid: "partly" },
    { name: "Unsplash", text: "Beautiful photos you may use for free.", url: "https://unsplash.com/" },
  ] },
  { title: "Work and study", sites: [
    { name: "DeepL", text: "Very good translations of texts and documents.", url: "https://www.deepl.com/translator", paid: "partly" },
    { name: "LanguageTool", text: "Finds mistakes in many languages.", url: "https://languagetool.org/", paid: "partly" },
    { name: "Excalidraw", text: "Draw a quick plan or diagram, together.", url: "https://excalidraw.com/" },
    { name: "Claude", text: "An AI assistant for writing, questions and code.", url: "https://claude.ai/", account: true, paid: "partly" },
  ] },
  { title: "Safety", sites: [
    { name: "Bitwarden", text: "Keeps all your passwords, on every device.", url: "https://bitwarden.com/", account: true, paid: "partly" },
    { name: "Have I Been Pwned", text: "See whether your email was in a data leak.", url: "https://haveibeenpwned.com/" },
    { name: "VirusTotal", text: "Checks a file or a link for viruses.", url: "https://www.virustotal.com/" },
  ] },
  { title: "Internet", sites: [
    { name: "Fast.com", text: "How fast is your connection?", url: "https://fast.com/" },
    { name: "Wayback Machine", text: "See how a website looked years ago.", url: "https://web.archive.org/" },
    { name: "Down for Everyone or Just Me", text: "Is the website broken, or is it you?", url: "https://downforeveryoneorjustme.com/" },
  ] },
];

export default function Page() {
  return (
    <ToolPage title="Useful Websites" text="Good websites made by others, for what these tools do not do.">
      <div className="flex flex-col gap-8">
        {GROUPS.map((g) => (
          <section key={g.title}>
            <h2 className="mb-3 text-lg font-semibold">{g.title}</h2>
            <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {g.sites.map((s) => (
                <li key={s.url}>
                  <a href={s.url} target="_blank" rel="noreferrer" className="flex h-full flex-col rounded-2xl border bg-card p-4 outline-none transition hover:border-primary/50 focus-visible:ring-3 focus-visible:ring-ring/50">
                    <span className="flex items-center justify-between gap-2 font-semibold">{s.name}<ExternalLink className="size-4 text-muted-foreground" aria-label="opens in a new tab" /></span>
                    <span className="mt-1 flex-1 text-sm text-muted-foreground text-pretty">{s.text}</span>
                    <span className="mt-3 text-xs font-medium">{s.paid ? "Free, with paid extras" : "Free"}{s.account ? " · needs an account" : ""}</span>
                  </a>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </ToolPage>
  );
}
