import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { LEGAL_DOCUMENTS, legalDocumentHref } from "@/lib/legal-documents";

const LINK = "font-label text-xs tracking-label uppercase text-on-surface-variant hover:text-primary transition-colors";

/** Linki do dokumentów: pliki wgrane w panelu, a przy ich braku lub awarii bazy domyślne PDF-y z /dokumenty. */
async function getDocumentLinks(): Promise<{ label: string; href: string }[]> {
    const row = await prisma.salonSettings
        .findUnique({ where: { id: "default" }, select: { termsPdfUrl: true, privacyPdfUrl: true } })
        .catch(() => null);
    return LEGAL_DOCUMENTS.map((d) => ({
        label: d.footerLabel,
        href: legalDocumentHref(d.kind, d.kind === "terms" ? row?.termsPdfUrl : row?.privacyPdfUrl),
    }));
}

/** Stopka strony: prawa autorskie, dokumenty PDF i link do kontaktu. */
export default async function Footer() {
    const documents = await getDocumentLinks();
    return (
        <footer className="w-full mt-auto bg-background border-t border-primary/10">
            <div className="w-full px-8 py-6 flex flex-col md:flex-row justify-between items-center gap-6">
                <div className="font-label text-xs tracking-label uppercase text-on-surface-variant">
                    © 2026 FRESH CUT. WSZELKIE PRAWA ZASTRZEŻONE.
                </div>
                <div className="flex flex-wrap justify-center md:justify-end gap-8">
                    {documents.map((d) => (
                        <a key={d.label} className={LINK} href={d.href} target="_blank" rel="noopener noreferrer">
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
