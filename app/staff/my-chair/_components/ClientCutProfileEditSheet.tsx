"use client";

import { useState } from "react";
import { Check, Save } from "lucide-react";
import { fieldClass } from "@/lib/ui/field-styles";
import { Spinner } from "@/lib/ui/Spinner";
import { Modal } from "@/app/admin/_kit/ui/Modal";
import {
    CUT_FORMULA_FIELDS,
    CUT_FORMULA_LABELS,
    CUT_FORMULA_MAX_LENGTH,
    CUT_FORMULA_PRESETS,
    hasCutFormulaToken,
    toggleCutFormulaToken,
    type CutFormulaField,
    type ClientCutProfileView,
} from "@/lib/clients/cut-profile";
import { BTN_GHOST, BTN_PRIMARY, FOCUS_RING, SECTION_LABEL } from "../../_lib/ui";

export type CutFormulaDraft = Record<CutFormulaField, string>;

const PLACEHOLDERS: Record<CutFormulaField, string> = {
    sides: "Np. 1.5 mm, kark 0.5 mm",
    fade: "Np. Mid fade",
    top: "Np. 5–6 cm, nożyczki",
    beard: "Np. trymer 6 mm, kontur nisko",
    product: "Np. glinka matowa",
    notes: "Np. wir z tyłu po lewej, nie skracać grzywki",
};

/** Szkic edytora z zapisanej formuły (puste pola jako ""). */
export function draftFromProfile(profile: ClientCutProfileView | null | undefined): CutFormulaDraft {
    const d = {} as CutFormulaDraft;
    for (const f of CUT_FORMULA_FIELDS) d[f] = profile?.[f] ?? "";
    return d;
}

interface ClientCutProfileEditSheetProps {
    isOpen: boolean;
    clientName: string;
    profile: ClientCutProfileView | null;
    retryDraft?: CutFormulaDraft | null;
    onClose: () => void;
    onSave: (draft: CutFormulaDraft) => Promise<boolean>;
}

/**
 * Edycja formuły strzyżenia przy fotelu: gotowe wartości jako duże chipy (fade – jeden wybór),
 * pod nimi pole tekstowe do doprecyzowania. Dolny arkusz na telefonie, okno na tablecie / desktopie.
 */
export function ClientCutProfileEditSheet({ isOpen, clientName, profile, retryDraft, onClose, onSave }: ClientCutProfileEditSheetProps) {
    return (
        <Modal guardUnsavedChanges isOpen={isOpen} onClose={onClose} title="Formuła strzyżenia" subtitle={clientName} size="lg" bodyClassName="p-0">
            {isOpen && <EditorBody initial={retryDraft ?? draftFromProfile(profile)} onClose={onClose} onSave={onSave} />}
        </Modal>
    );
}

function EditorBody({ initial, onClose, onSave }: { initial: CutFormulaDraft; onClose: () => void; onSave: (draft: CutFormulaDraft) => Promise<boolean> }) {
    const [draft, setDraft] = useState<CutFormulaDraft>(initial);
    const [saving, setSaving] = useState(false);
    const set = (f: CutFormulaField, v: string) => setDraft((d) => ({ ...d, [f]: v.slice(0, CUT_FORMULA_MAX_LENGTH[f]) }));

    const save = () => {
        if (saving) return;
        setSaving(true);
        void onSave(draft);
    };

    return (
        <form
            className="flex flex-col max-h-[min(80dvh,760px)]"
            onSubmit={(e) => {
                e.preventDefault();
                save();
            }}
        >
            <div className="custom-scrollbar flex-1 min-h-0 overflow-y-auto p-4 md:p-6 space-y-6">
                {(Object.keys(CUT_FORMULA_PRESETS) as Exclude<CutFormulaField, "notes">[]).map((f) => {
                    const preset = CUT_FORMULA_PRESETS[f];
                    const inputId = `cut-${f}`;
                    return (
                        <fieldset key={f} className="space-y-2">
                            <legend className={SECTION_LABEL}>
                                {CUT_FORMULA_LABELS[f]}
                                {preset.single && <span className="sr-only"> (jeden wybór)</span>}
                            </legend>
                            <div className="flex flex-wrap gap-2">
                                {preset.options.map((opt) => {
                                    const on = hasCutFormulaToken(draft[f], opt);
                                    return (
                                        <button
                                            key={opt}
                                            type="button"
                                            aria-pressed={on}
                                            onClick={() => set(f, toggleCutFormulaToken(draft[f], opt, preset.single))}
                                            className={`min-h-11 pointer-coarse:min-h-12 px-3.5 rounded-xl text-sm font-medium inline-flex items-center gap-1.5 transition-colors ${FOCUS_RING} ${
                                                on
                                                    ? "bg-primary text-on-primary"
                                                    : "bg-surface-container-high text-on-surface border border-outline-variant/30 hover:bg-surface-container-highest"
                                            }`}
                                        >
                                            {on && <Check className="w-4 h-4" aria-hidden />}
                                            {opt}
                                        </button>
                                    );
                                })}
                            </div>
                            <label htmlFor={inputId} className="sr-only">
                                {CUT_FORMULA_LABELS[f]} – własny opis
                            </label>
                            <input
                                id={inputId}
                                value={draft[f]}
                                onChange={(e) => set(f, e.target.value)}
                                placeholder={PLACEHOLDERS[f]}
                                maxLength={CUT_FORMULA_MAX_LENGTH[f]}
                                autoComplete="off"
                                className={fieldClass({ className: "text-base" })}
                            />
                        </fieldset>
                    );
                })}

                <div className="space-y-2">
                    <label htmlFor="cut-notes" className={SECTION_LABEL}>
                        {CUT_FORMULA_LABELS.notes}
                    </label>
                    <textarea
                        id="cut-notes"
                        rows={3}
                        value={draft.notes}
                        onChange={(e) => set("notes", e.target.value)}
                        placeholder={PLACEHOLDERS.notes}
                        maxLength={CUT_FORMULA_MAX_LENGTH.notes}
                        className={fieldClass({ className: "py-3 resize-y text-base" })}
                    />
                </div>
            </div>

            <footer className="p-4 md:p-6 border-t border-outline-variant/30 flex flex-wrap justify-end gap-2">
                <button type="button" onClick={onClose} className={BTN_GHOST}>
                    Anuluj
                </button>
                <button type="submit" disabled={saving} className={`${BTN_PRIMARY} flex-1 sm:flex-none`}>
                    {saving ? <Spinner size="sm" /> : <Save className="w-5 h-5" aria-hidden />}
                    Zapisz formułę
                </button>
            </footer>
        </form>
    );
}
