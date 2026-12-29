// Talks to Replicate for the background remover, so that the key stays on the server.
import { NextRequest, NextResponse } from "next/server";

const API = "https://api.replicate.com/v1/predictions";
const MODEL_VERSION =
  "3e134907032b4e848eec7aa1e1f27cfa79231b44e033a623c3f638be1cead26d";

async function callReplicate(url: string, init?: RequestInit) {
  const token = process.env.REPLICATE_API_TOKEN;
  if (!token) {
    return NextResponse.json({ error: "REPLICATE_API_TOKEN is not set" }, { status: 503 });
  }
  const res = await fetch(url, {
    ...init,
    headers: { Authorization: `Token ${token}`, "Content-Type": "application/json" },
    cache: "no-store",
  });
  return NextResponse.json(await res.json(), { status: res.status });
}

export async function POST(req: NextRequest) {
  const { image } = await req.json();
  return callReplicate(API, {
    method: "POST",
    body: JSON.stringify({ version: MODEL_VERSION, input: { image } }),
  });
}

export async function GET(req: NextRequest) {
  const id = req.nextUrl.searchParams.get("id") ?? "";
  if (!/^[a-z0-9]+$/i.test(id)) {
    return NextResponse.json({ error: "Invalid id" }, { status: 400 });
  }
  return callReplicate(`${API}/${id}`);
}
