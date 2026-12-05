// healingourth.com/r/<token>: tracked short link used in WhatsApp broadcasts and
// reorder reminders. Counts the click on the backend, then redirects to the
// link's destination (a product, the cart, an offer page…).
import { NextResponse } from "next/server";

const API_BASE = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000/api/v1";

export async function GET(request: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;

  if (/^[A-Za-z0-9]{6,16}$/.test(token)) {
    try {
      const res = await fetch(`${API_BASE}/marketing/r/${token}`, {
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
