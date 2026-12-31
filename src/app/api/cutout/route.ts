import { NextRequest } from "next/server";
import { findSubject } from "@/lib/server/cutout";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 120;

const MOST_BYTES = 4_000_000; // the page sends a small copy, never the full photo
const PER_HOUR = 300;
const visits = new Map<string, { count: number; until: number }>();

function tooMany(who: string) {
  const now = Date.now();
  if (visits.size > 5000) for (const [k, v] of visits) if (v.until < now) visits.delete(k);
  const v = visits.get(who);
  if (!v || v.until < now) {
    visits.set(who, { count: 1, until: now + 3600_000 });
    return false;
  }
  return ++v.count > PER_HOUR;
}

const problem = (status: number, error: string) => Response.json({ error }, { status, headers: { "Cache-Control": "no-store" } });

export async function POST(req: NextRequest) {
  const site = req.headers.get("sec-fetch-site");
  if (site && site !== "same-origin") return problem(403, "Only for this website.");
  if (tooMany(req.headers.get("cf-connecting-ip") ?? req.headers.get("x-forwarded-for") ?? "local")) return problem(429, "That is a lot of photos. Please try again in an hour.");
  if (Number(req.headers.get("content-length") ?? 0) > MOST_BYTES) return problem(413, "This picture is too big.");
  const image = Buffer.from(await req.arrayBuffer());
  if (!image.length || image.length > MOST_BYTES) return problem(400, "Send a picture.");
  try {
    const mask = await findSubject(image, req.nextUrl.searchParams.get("quality") === "fine" ? "fine" : "fast", () => !req.signal.aborted);
    if (!mask) return problem(499, "Cancelled.");
    return new Response(new Uint8Array(mask), { headers: { "Content-Type": "image/png", "Cache-Control": "no-store" } });
  } catch (e) {
    const message = (e as Error).message;
    if (message === "busy") return problem(503, "Many people are using this right now. Please try again in a minute.");
    if (/unsupported image|corrupt|Input buffer|pixel limit/i.test(message)) return problem(400, "This file is not a picture we can read.");
    console.error("cutout failed:", message);
    return problem(500, "Something went wrong here. Please try again.");
  }
}
