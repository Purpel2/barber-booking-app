export interface IcsEvent {
    uid: string;
    start: Date;
    end: Date;
    title: string;
    description: string;
    location: string;
    url?: string;
}

const stamp = (d: Date) => d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
const escape = (s: string) => s.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");

/** Linie dłuższe niż 75 oktetów zawijane spacją (wymóg RFC 5545). */
function fold(line: string): string {
    const out: string[] = [];
    let rest = line;
    while (Buffer.byteLength(rest, "utf8") > 75) {
        let cut = 75;
        while (Buffer.byteLength(rest.slice(0, cut), "utf8") > 75) cut--;
        out.push(rest.slice(0, cut));
        rest = ` ${rest.slice(cut)}`;
    }
    out.push(rest);
    return out.join("\r\n");
}

/** Plik iCalendar (.ics) z wizytą. */
export function buildIcs(e: IcsEvent, now = new Date()): string {
    const lines = [
        "BEGIN:VCALENDAR",
        "VERSION:2.0",
        "PRODID:-//Fresh Cut//Rezerwacje//PL",
        "CALSCALE:GREGORIAN",
        "METHOD:PUBLISH",
        "BEGIN:VEVENT",
        `UID:${e.uid}`,
        `DTSTAMP:${stamp(now)}`,
        `DTSTART:${stamp(e.start)}`,
        `DTEND:${stamp(e.end)}`,
        `SUMMARY:${escape(e.title)}`,
        `DESCRIPTION:${escape(e.description)}`,
        `LOCATION:${escape(e.location)}`,
        ...(e.url ? [`URL:${e.url}`] : []),
        "BEGIN:VALARM",
        "TRIGGER:-PT2H",
        "ACTION:DISPLAY",
        `DESCRIPTION:${escape(e.title)}`,
        "END:VALARM",
        "END:VEVENT",
        "END:VCALENDAR",
    ];
    return lines.map(fold).join("\r\n") + "\r\n";
}

/** Link dodający wizytę do Kalendarza Google. */
export function googleCalendarUrl(e: IcsEvent): string {
    const params = new URLSearchParams({
        action: "TEMPLATE",
        text: e.title,
        dates: `${stamp(e.start)}/${stamp(e.end)}`,
        details: e.description,
        location: e.location,
    });
    return `https://calendar.google.com/calendar/render?${params.toString()}`;
}
