import type { PublicSalonProfile } from "@/lib/settings/public-settings";

/** Zamienia znaki specjalne HTML na encje. */
export function escapeHtml(s: string): string {
    return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

/** Termin w strefie salonu — serwer (Vercel) działa w UTC, więc strefa musi być jawna. */
export function formatWarsawDateTime(d: Date): string {
    return new Intl.DateTimeFormat("pl-PL", {
        timeZone: "Europe/Warsaw",
        weekday: "long",
        day: "numeric",
        month: "long",
        hour: "2-digit",
        minute: "2-digit",
    }).format(d);
}

/**
 * Szablon e-maila transakcyjnego; wszystkie wartości są escapowane.
 * Dane salonu z SalonSettings (`getPublicSalonProfile`).
 */
export function transactionalEmailHtml(params: {
    heading: string;
    intro: string;
    rows: [label: string, value: string][];
    cta?: { label: string; url: string };
    salon: PublicSalonProfile | null;
}): string {
    const rows = params.rows
        .map(
            ([label, value]) =>
                `<tr><td style="color:#9e9a98;width:35%;padding:6px 0">${escapeHtml(label)}</td><td style="font-weight:bold;color:#ffffff;padding:6px 0">${escapeHtml(value)}</td></tr>`
        )
        .join("");
    const salon = params.salon;
    const footer = salon
        ? `${escapeHtml(salon.name)} · ${escapeHtml(`${salon.addressStreet}, ${salon.addressPostalCode} ${salon.addressCity}`)} · ${escapeHtml(salon.phone)}`
        : "Fresh Cut Barbershop";
    const cta = params.cta
        ? `<div style="text-align:center;margin-top:24px"><a href="${escapeHtml(params.cta.url)}" style="display:inline-block;background:#d4af37;color:#0d0c0c;font-weight:bold;text-decoration:none;padding:12px 24px;border-radius:12px">${escapeHtml(params.cta.label)}</a></div>`
        : "";
    return `<!DOCTYPE html><html lang="pl"><head><meta charset="utf-8"><title>${escapeHtml(params.heading)}</title></head>
<body style="margin:0;padding:24px;background:#0d0c0c;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#e4e2e2">
<table width="100%" cellpadding="0" cellspacing="0" style="max-width:580px;margin:0 auto;background:#161515;border-radius:16px;border:1px solid #2d2a2a">
<tr><td style="padding:28px;text-align:center;border-bottom:1px solid #2d2a2a">${brandWordmarkHtml()}
<h1 style="margin:12px 0 0;font-size:20px;color:#ffffff">${escapeHtml(params.heading)}</h1></td></tr>
<tr><td style="padding:28px"><p style="font-size:14px;line-height:1.6;margin:0 0 20px;color:#c4c0be">${escapeHtml(params.intro)}</p>
<table width="100%" cellpadding="0" cellspacing="0" style="font-size:13px;background:#1f1d1d;border:1px solid #332f2e;border-radius:12px;padding:16px 20px">${rows}</table>${cta}</td></tr>
<tr><td style="padding:16px 28px;border-top:1px solid #2d2a2a;font-size:11px;color:#9e9a98;text-align:center">${footer}<br>Wiadomość transakcyjna dotycząca Twojej rezerwacji.</td></tr>
</table></body></html>`;
}

/**
 * Wiadomość od salonu do klienta (komunikacja jednokierunkowa).
 * Stopka informuje, że odpowiedź e-mailem trafi na adres salonu (Reply-To).
 */
export function directMessageEmailHtml(params: { heading: string; body: string; salon: PublicSalonProfile | null; quote?: string | null; threadUrl?: string | null }): string {
    const salon = params.salon;
    const replyNote = params.threadUrl
        ? `Odpowiedz lub zamknij sprawę w aplikacji: <a href="${escapeHtml(params.threadUrl)}" style="color:#e9c176">Moje zgłoszenia</a>.`
        : salon?.email
        ? `Masz pytanie? Odpowiedz na tę wiadomość — trafi bezpośrednio do salonu (${escapeHtml(salon.email)})${salon.phone ? ` albo zadzwoń: ${escapeHtml(salon.phone)}` : ""}.`
        : "Masz pytanie? Odpowiedz na tę wiadomość albo zadzwoń do salonu.";
    const quote = params.quote
        ? `<blockquote style="margin:20px 0 0;color:#9e9a98;border-left:2px solid #332f2e;padding-left:12px;font-size:13px">${escapeHtml(params.quote).replace(/\n/g, "<br>")}</blockquote>`
        : "";
    return `<!DOCTYPE html><html lang="pl"><head><meta charset="utf-8"><title>${escapeHtml(params.heading)}</title></head>
<body style="margin:0;padding:24px;background:#0d0c0c;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#e4e2e2">
<table width="100%" cellpadding="0" cellspacing="0" style="max-width:580px;margin:0 auto;background:#161515;border-radius:16px;border:1px solid #2d2a2a">
<tr><td style="padding:24px 28px;border-bottom:1px solid #2d2a2a">${brandWordmarkHtml(salon?.name ?? "Fresh Cut Barbershop")}
<h1 style="margin:10px 0 0;font-size:18px;color:#ffffff">${escapeHtml(params.heading)}</h1></td></tr>
<tr><td style="padding:24px 28px;font-size:14px;line-height:1.6;color:#e4e2e2">${escapeHtml(params.body).replace(/\n/g, "<br>")}${quote}</td></tr>
<tr><td style="padding:16px 28px;border-top:1px solid #2d2a2a;font-size:12px;color:#9e9a98">${replyNote}</td></tr>
</table></body></html>`;
}

/** Prośba o opinię Google po wizycie (marketing, tylko za zgodą e-mail) — z linkiem rezygnacji w stopce. */
export function reviewPromptEmailHtml(params: { firstName: string; barberName: string; reviewUrl: string; unsubscribeUrl: string; salon: PublicSalonProfile | null }): string {
    const greeting = params.firstName ? `${escapeHtml(params.firstName)}, dziękujemy` : "Dziękujemy";
    return `<!DOCTYPE html><html lang="pl"><head><meta charset="utf-8"><title>Jak było w Fresh Cut?</title></head>
<body style="margin:0;padding:24px;background:#0d0c0c;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#e4e2e2">
<table width="100%" cellpadding="0" cellspacing="0" style="max-width:580px;margin:0 auto;background:#161515;border-radius:16px;border:1px solid #2d2a2a">
<tr><td style="padding:28px;text-align:center;border-bottom:1px solid #2d2a2a">${brandWordmarkHtml(params.salon?.name ?? "Fresh Cut Barbershop")}
<h1 style="margin:12px 0 0;font-size:20px;color:#ffffff">Jak było?</h1></td></tr>
<tr><td style="padding:28px;font-size:14px;line-height:1.6;color:#c4c0be">${greeting} za wizytę u ${escapeHtml(params.barberName)}. Twoja opinia w Google pomaga innym znaleźć dobrego barbera, a nam robić to jeszcze lepiej.
<div style="text-align:center;margin-top:24px"><a href="${escapeHtml(params.reviewUrl)}" style="display:inline-block;background:#d4af37;color:#0d0c0c;font-weight:bold;text-decoration:none;padding:12px 24px;border-radius:12px">Wystaw opinię</a></div></td></tr>
<tr><td style="padding:16px 28px;border-top:1px solid #2d2a2a;font-size:11px;color:#9e9a98;text-align:center">Otrzymujesz tę wiadomość, bo wyraziłeś zgodę na e-maile marketingowe. <a href="${escapeHtml(params.unsubscribeUrl)}" style="color:#9e9a98">Zrezygnuj</a></td></tr>
</table></body></html>`;
}

/** Nazwa salonu w nagłówku e-maila: „Fresh” biały, „Cut” złoty (jak logotyp w aplikacji); inna nazwa — złota. */
export function brandWordmarkHtml(name: string = "Fresh Cut Barbershop"): string {
    const base = "font-size:11px;letter-spacing:2px;text-transform:uppercase;font-weight:bold";
    const m = /^fresh\s+cut(.*)$/i.exec(name.trim());
    if (!m) return `<span style="${base};color:#e9c176">${escapeHtml(name)}</span>`;
    return `<span style="${base}"><span style="color:#ffffff">Fresh</span> <span style="color:#e9c176">Cut</span>${m[1] ? `<span style="color:#e9c176">${escapeHtml(m[1])}</span>` : ""}</span>`;
}
