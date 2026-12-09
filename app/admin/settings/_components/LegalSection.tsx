"use client";

import { useRef, useState, useTransition } from "react";
import { Download, FileText, RotateCcw, ShieldCheck, Upload } from "lucide-react";
import { Card } from "@/app/admin/_kit/ui";
import { notify } from "@/lib/ui/notify";
import { BTN_ROW_GHOST, BTN_ROW_SECONDARY, btnPrimary } from "@/lib/ui/buttons";
import { LEGAL_DOCUMENTS, LEGAL_PDF_MAX_BYTES, legalDocumentHref, type LegalDocumentKind } from "@/lib/legal-documents";
import { resetLegalDocumentAction, uploadLegalDocumentAction, type LegalDocumentState } from "../legal-actions";

interface LegalSectionProps {
    documents: Record<LegalDocumentKind, LegalDocumentState>;
}

const ICONS = { terms: FileText, privacy: ShieldCheck } as const;
const DATE_FMT = new Intl.DateTimeFormat("pl-PL", { timeZone: "Europe/Warsaw", dateStyle: "long", timeStyle: "short" });

/** Sekcja ustawień „Dokumenty”: regulamin i polityka prywatności w PDF, linkowane w stopce strony. */
export function LegalSection({ documents }: LegalSectionProps) {
    return (
        <div className="space-y-6">
            {LEGAL_DOCUMENTS.map((def) => (
                <LegalDocumentCard key={def.kind} kind={def.kind} title={def.title} initial={documents[def.kind]} />
            ))}
        </div>
    );
}

function LegalDocumentCard({ kind, title, initial }: { kind: LegalDocumentKind; title: string; initial: LegalDocumentState }) {
    const [doc, setDoc] = useState(initial);
    const [confirmReset, setConfirmReset] = useState(false);
    const [isPending, startTransition] = useTransition();
    const inputRef = useRef<HTMLInputElement>(null);
    const Icon = ICONS[kind];
    const inputId = `legal-${kind}-file`;

    const handleFile = (file: File | undefined) => {
        if (!file) return;
        if (file.size > LEGAL_PDF_MAX_BYTES) {
            notify.error("Plik przekracza limit 4 MB.");
            return;
        }
        const fd = new FormData();
        fd.set("kind", kind);
        fd.set("file", file);
        startTransition(async () => {
            const res = await uploadLegalDocumentAction(fd);
            if (inputRef.current) inputRef.current.value = "";
            if (!res.success) {
                notify.error(res.error);
                return;
            }
            setDoc(res.document);
            notify.success(`${title}: wgrano nową wersję.`);
        });
    };

    const handleReset = () => {
        setConfirmReset(false);
        startTransition(async () => {
            const res = await resetLegalDocumentAction(kind);
            if (!res.success) {
                notify.error(res.error);
                return;
            }
            setDoc(res.document);
            notify.success(`${title}: przywrócono domyślny plik.`);
        });
    };

    return (
        <Card variant="default" padding="lg">
            <div className="flex items-center gap-2.5 pb-4 border-b border-surface-container-high/60 mb-5">
                <div className="p-2 rounded-xl bg-surface-container-high text-primary">
                    <Icon className="w-5 h-5" aria-hidden="true" />
                </div>
                <div className="min-w-0">
                    <h2 className="text-sm font-headline font-bold uppercase tracking-wider text-on-surface">{title}</h2>
                    <span className="text-xs text-on-surface-variant">PDF do 4 MB, dostępny w stopce strony</span>
                </div>
            </div>

            <p className="text-sm text-on-surface-variant mb-4">
                {doc.url && doc.updatedAt
                    ? `Aktualna wersja wgrana ${DATE_FMT.format(new Date(doc.updatedAt))}.`
                    : "Używany jest domyślny plik dołączony do strony."}
            </p>

            <div className="flex flex-wrap items-center gap-2">
                <a href={legalDocumentHref(kind, doc.url)} target="_blank" rel="noopener noreferrer" className={BTN_ROW_SECONDARY}>
                    <Download className="w-4 h-4" aria-hidden="true" />
                    Pobierz aktualny
                </a>

                <input
                    ref={inputRef}
                    id={inputId}
                    type="file"
                    accept="application/pdf,.pdf"
                    className="sr-only"
                    disabled={isPending}
                    onChange={(e) => handleFile(e.target.files?.[0])}
                />
                <label
                    htmlFor={inputId}
                    className={`${btnPrimary("md")} ${isPending ? "pointer-events-none opacity-50" : ""} has-focus-visible:ring-2 has-focus-visible:ring-primary`}
                    aria-disabled={isPending}
                >
                    <Upload className="w-4 h-4" aria-hidden="true" />
                    {isPending ? "Zapisywanie…" : "Wgraj nowy PDF"}
                </label>

                {doc.url &&
                    (confirmReset ? (
                        <>
                            <button type="button" onClick={handleReset} disabled={isPending} className={BTN_ROW_SECONDARY}>
                                Tak, usuń wgrany plik
                            </button>
                            <button type="button" onClick={() => setConfirmReset(false)} className={BTN_ROW_GHOST}>
                                Anuluj
                            </button>
                        </>
                    ) : (
                        <button type="button" onClick={() => setConfirmReset(true)} disabled={isPending} className={BTN_ROW_GHOST}>
                            <RotateCcw className="w-4 h-4" aria-hidden="true" />
                            Przywróć domyślny
                        </button>
                    ))}
            </div>
            <p className="text-xs text-on-surface-variant mt-3">Nowy plik zastępuje poprzedni, który jest od razu usuwany.</p>
        </Card>
    );
}
