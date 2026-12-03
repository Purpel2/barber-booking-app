/** Numer zgłoszenia dla ludzi: #0042 (min. 4 cyfry). */
export function ticketLabel(number: number): string {
    return `#${String(number).padStart(4, "0")}`;
}

