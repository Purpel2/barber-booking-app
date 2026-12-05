import Link from "next/link";

const DOCUMENTS = [
    { label: "PRYWATNOŚĆ", href: "/dokumenty/polityka-prywatnosci.pdf" },
    { label: "REGULAMIN", href: "/dokumenty/regulamin.pdf" },
] as const;

const LINK = "font-label text-xs tracking-label uppercase text-on-surface-variant hover:text-primary transition-colors";

/** Stopka strony: prawa autorskie, dokumenty PDF i link do kontaktu. */
export default function Footer() {
    return (
        <footer className="w-full mt-auto bg-background border-t border-primary/10">
            <div className="w-full px-8 py-6 flex flex-col md:flex-row justify-between items-center gap-6">
                <div className="font-label text-xs tracking-label uppercase text-on-surface-variant">
                    © 2026 FRESH CUT. WSZELKIE PRAWA ZASTRZEŻONE.
                </div>
                <div className="flex flex-wrap justify-center md:justify-end gap-8">
                    {DOCUMENTS.map((d) => (
                        <a key={d.href} className={LINK} href={d.href} target="_blank" rel="noopener noreferrer">
                            {d.label}
                        </a>
                    ))}
                    <Link className={LINK} href="/contact">
                        KONTAKT I DOJAZD
                    </Link>
                </div>
            </div>
        </footer>
    );
}
