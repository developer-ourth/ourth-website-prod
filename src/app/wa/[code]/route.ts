// healingourth.com/wa/<code>: tracked WhatsApp link for Instagram bios, stories and
// influencers. Counts the click on the backend, then opens WhatsApp with the
// link's pre-filled message (which carries the code, so the lead is attributed).
import { NextResponse } from "next/server";

const API_BASE = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000/api/v1";

export async function GET(request: Request, { params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;

  if (/^[A-Za-z0-9]{3,16}$/.test(code)) {
    try {
      const res = await fetch(`${API_BASE}/marketing/links/${code}/click`, {
        method: "POST",
        headers: { Accept: "application/json" },
        cache: "no-store",
      });
      const body = await res.json().catch(() => null);
      if (res.ok && body?.url) {
        return NextResponse.redirect(body.url, 302);
      }
    } catch {
      // fall through to the shop
    }
  }

  return NextResponse.redirect(new URL("/products", request.url), 302);
}
