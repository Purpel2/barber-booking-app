import { NextRequest, NextResponse } from "next/server";
import { optOutByToken } from "@/lib/marketing/audiences";

/**
 * Wypisanie jednym kliknięciem (RFC 8058), cel nagłówka `List-Unsubscribe`.
 * POST od klienta poczty (Gmail, Yahoo) wypisuje bez interakcji; GET przekierowuje na stronę /u/[token].
 */
export async function POST(_req: NextRequest, { params }: { params: Promise<{ token: string }> }) {
    const { token } = await params;
    if (!/^[A-Za-z0-9_-]{16,64}$/.test(token)) return new NextResponse(null, { status: 400 });
    await optOutByToken(token);
    return new NextResponse(null, { status: 200 });
}

/** Przekierowuje link wypisania z e-maila na stronę /u/[token]. */
export async function GET(req: NextRequest, { params }: { params: Promise<{ token: string }> }) {
    const { token } = await params;
    return NextResponse.redirect(new URL(`/u/${encodeURIComponent(token)}`, req.url));
}
