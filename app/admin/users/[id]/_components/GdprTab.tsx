"use client";

import { Checkbox } from "@/app/admin/_kit/ui/Checkbox";
import { useState, useTransition } from "react";
import { Download, GitMerge, Printer, Search, ShieldOff, ShieldCheck } from "lucide-react";
import { Modal } from "@/lib/ui/Modal";
import { notify } from "@/lib/ui/notify";
import { ConfirmDestructive } from "@/app/admin/_kit/ConfirmDestructive";
import type { MergeCandidateUser, UserProfile360Data } from "../../actions";
import {
    anonymizeClientAccountAction,
    exportClientGdprDataAction,
    mergeUserAccountsAction,
    searchUsersForMergeAction,
    updateClientMarketingConsentAction,
} from "../../actions";
import { btn, card, field, fmtDate, fmtDateTime } from "./format";

type SetProfile = React.Dispatch<React.SetStateAction<UserProfile360Data>>;

const SOURCE_LABEL: Record<string, string> = { REGISTER: "rejestracja", PROFILE: "profil klienta", SALON: "salon", IMPORT: "import" };

/** RODO i preferencje: zgody marketingowe, eksport/druk danych, scalanie duplikatów, anonimizacja. */
export function GdprTab({ profile, setProfile }: { profile: UserProfile360Data; setProfile: SetProfile }) {
    return (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
            <ConsentCard profile={profile} setProfile={setProfile} />
            <DataRightsCard profile={profile} />
            <MergeCard profile={profile} />
        </div>
    );
}

function ConsentCard({ profile, setProfile }: { profile: UserProfile360Data; setProfile: SetProfile }) {
    const [email, setEmail] = useState(profile.marketing.email);
    const [isPending, startTransition] = useTransition();
    const dirty = email !== profile.marketing.email;
    const m = profile.marketing;

    const save = () =>
        startTransition(async () => {
            const res = await updateClientMarketingConsentAction(profile.id, { email });
            if (res.error) return void notify.error(res.error);
            notify.success("Zapisano zgody marketingowe.");
            setProfile((p) => ({
                ...p,
                marketing: { email, consentAt: res.consentAt ?? p.marketing.consentAt, source: email ? "SALON" : p.marketing.source, optOutAt: res.optOutAt ?? null },
            }));
        });

    return (
        <section className={`${card} space-y-3`} aria-labelledby="consent-h">
            <h2 id="consent-h" className="text-sm font-bold text-on-surface flex items-center gap-1.5"><ShieldCheck className="w-4 h-4 text-primary" aria-hidden />Zgody marketingowe</h2>
            <p className="text-xs text-on-surface-variant">
                {m.optOutAt
                    ? `Klient zrezygnował ${fmtDate(m.optOutAt)} — kampanie e-mail są wyłączone.`
                    : m.consentAt
                    ? `Ostatnia zgoda ${fmtDateTime(m.consentAt)}${m.source ? ` (${SOURCE_LABEL[m.source] ?? m.source})` : ""}.`
                    : "Brak zarejestrowanej zgody — klient nie dostaje kampanii ani próśb o opinię."}
            </p>
            <label className="min-h-11 flex items-center gap-2 text-xs text-on-surface cursor-pointer">
                <Checkbox bare checked={email} onChange={(e) => setEmail(e.target.checked)} /> E-mail marketingowy (promocje, prośby o opinię)
            </label>
            <p className="text-xs text-on-surface-variant">Zaznacz tylko po uzyskaniu wyraźnej zgody klienta. Zapis trafia do dziennika zmian ze źródłem „salon”.</p>
            <button type="button" onClick={save} disabled={!dirty || isPending} className={`${btn} bg-primary text-on-primary`}>
                Zapisz zgody
            </button>
        </section>
    );
}

function DataRightsCard({ profile }: { profile: UserProfile360Data }) {
    const [busy, setBusy] = useState(false);
    const [anonOpen, setAnonOpen] = useState(false);
    const [word, setWord] = useState("");
    const [isPending, startTransition] = useTransition();

    const exportData = async (mode: "json" | "print") => {
        setBusy(true);
        try {
            const res = await exportClientGdprDataAction(profile.id);
            if (res.error) return void notify.error(res.error);
            if (mode === "json" && res.dataPackage) {
                const url = URL.createObjectURL(new Blob([JSON.stringify(res.dataPackage, null, 2)], { type: "application/json;charset=utf-8" }));
                const a = document.createElement("a");
                a.href = url;
                a.download = res.fileName || `dane_rodo_${profile.id}.json`;
                a.click();
                URL.revokeObjectURL(url);
                notify.success("Pobrano paczkę danych.");
            } else if (mode === "print" && res.htmlContent) {
                const w = window.open("", "_blank");
                if (!w) return void notify.error("Zezwól na wyskakujące okna, aby wydrukować raport.");
                w.document.write(res.htmlContent);
                w.document.close();
            }
        } finally {
            setBusy(false);
        }
    };

    const anonymize = () =>
        startTransition(async () => {
            if (word.trim() !== "ANONIM") return void notify.error("Wpisz ANONIM, aby potwierdzić.");
            const res = await anonymizeClientAccountAction(profile.id, "ANONIM");
            if (res.error) return void notify.error(res.error);
            if ("warning" in res && res.warning) notify.error(res.warning);
            else notify.success("Konto zanonimizowane i usunięte z logowania (RODO art. 17).");
            window.location.reload();
        });

    return (
        <section className={`${card} space-y-3`} aria-labelledby="rights-h">
            <h2 id="rights-h" className="text-sm font-bold text-on-surface">Prawa klienta (RODO)</h2>
            <div className="flex flex-wrap gap-2">
                <button type="button" onClick={() => exportData("json")} disabled={busy} className={`${btn} bg-surface-input border border-surface-container-high text-on-surface`}>
                    <Download className="w-4 h-4 text-primary" aria-hidden /> Eksport danych (JSON)
                </button>
                <button type="button" onClick={() => exportData("print")} disabled={busy} className={`${btn} bg-surface-input border border-surface-container-high text-on-surface`}>
                    <Printer className="w-4 h-4 text-primary" aria-hidden /> Raport do druku
                </button>
                <button type="button" onClick={() => setAnonOpen(true)} disabled={profile.isArchived} className={`${btn} bg-danger-bg border border-danger-border text-danger-fg`}>
                    <ShieldOff className="w-4 h-4" aria-hidden /> Anonimizuj konto
                </button>
            </div>
            <p className="text-xs text-on-surface-variant">Anonimizacja jest nieodwracalna: dane osobowe zostają usunięte, historia finansowa pozostaje (obowiązek księgowy).</p>

            <Modal
                isOpen={anonOpen}
                onClose={() => setAnonOpen(false)}
                title="Trwała anonimizacja"
                size="sm"
                footer={
                    <div className="flex justify-end gap-2 w-full">
                        <button type="button" onClick={() => setAnonOpen(false)} className="min-h-11 px-4 rounded-xl text-xs bg-surface-input border border-surface-container-high text-on-surface-variant cursor-pointer">Anuluj</button>
                        <button type="button" onClick={anonymize} disabled={isPending || word.trim() !== "ANONIM"} className="min-h-11 px-4 rounded-xl text-xs font-bold bg-danger text-on-primary disabled:opacity-50 cursor-pointer">Anonimizuj</button>
                    </div>
                }
            >
                <label className="text-xs font-bold text-on-surface block">
                    Wpisz <span className="font-mono ui-allow-mono">ANONIM</span>, aby potwierdzić usunięcie danych {profile.fullName}
                    <input value={word} onChange={(e) => setWord(e.target.value)} className={`${field} mt-1 font-mono ui-allow-mono`} autoComplete="off" />
                </label>
            </Modal>
        </section>
    );
}

function MergeCard({ profile }: { profile: UserProfile360Data }) {
    const [query, setQuery] = useState("");
    const [results, setResults] = useState<MergeCandidateUser[]>([]);
    const [picked, setPicked] = useState<MergeCandidateUser | null>(null);
    const [confirmOpen, setConfirmOpen] = useState(false);
    const [searching, startSearch] = useTransition();

    const search = (q: string) => {
        setQuery(q);
        if (q.trim().length < 2) return setResults([]);
        startSearch(async () => setResults(await searchUsersForMergeAction(q, profile.id)));
    };

    const merge = async () => {
        if (!picked) return;
        const res = await mergeUserAccountsAction({ sourceUserId: picked.id, targetUserId: profile.id });
        setConfirmOpen(false);
        if (res.error) return void notify.error(res.error);
        notify.success(`Scalono: ${res.reservationsMoved} wizyt, ${res.transactionsMoved} transakcji.`);
        window.location.reload();
    };

    return (
        <section className={`${card} space-y-3 xl:col-span-2`} aria-labelledby="merge-h">
            <h2 id="merge-h" className="text-sm font-bold text-on-surface flex items-center gap-1.5"><GitMerge className="w-4 h-4 text-primary" aria-hidden />Scal duplikat konta</h2>
            <label className="block relative">
                <span className="sr-only">Szukaj duplikatu</span>
                <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-on-surface-variant" aria-hidden />
                <input value={query} onChange={(e) => search(e.target.value)} placeholder="Imię, e-mail lub telefon duplikatu" className={`${field} pl-9`} />
            </label>
            {searching && <p className="text-xs text-on-surface-variant">Szukam…</p>}
            {results.length > 0 && (
                <ul className="rounded-xl border border-surface-container-high divide-y divide-surface-container-high">
                    {results.map((c) => (
                        <li key={c.id}>
                            <button
                                type="button"
                                aria-pressed={picked?.id === c.id}
                                onClick={() => setPicked(c)}
                                className={`w-full min-h-11 px-3 py-2 text-left text-xs cursor-pointer ${picked?.id === c.id ? "bg-primary/10 text-primary" : "text-on-surface hover:bg-surface-input"}`}
                            >
                                <span className="font-bold">{c.fullName}</span>
                                <span className="text-on-surface-variant"> · {c.email ?? c.phone} · {c.visitsCount} wizyt{c.isGuest ? " · gość" : ""}</span>
                            </button>
                        </li>
                    ))}
                </ul>
            )}
            {picked && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                    <div className="rounded-xl border border-danger-border bg-danger-bg p-3">
                        <p className="font-bold text-danger-fg">Zostanie zarchiwizowane</p>
                        <p className="text-on-surface">{picked.fullName}</p>
                        <p className="text-on-surface-variant">{picked.visitsCount} wizyt do przeniesienia</p>
                    </div>
                    <div className="rounded-xl border border-success-border bg-success-bg p-3">
                        <p className="font-bold text-success-fg">Pozostaje (to konto)</p>
                        <p className="text-on-surface">{profile.fullName}</p>
                        <p className="text-on-surface-variant">{profile.reservations.length} wizyt</p>
                    </div>
                </div>
            )}
            <button type="button" onClick={() => setConfirmOpen(true)} disabled={!picked} className={`${btn} bg-primary text-on-primary`}>
                <GitMerge className="w-4 h-4" aria-hidden /> Scal konta
            </button>
            <ConfirmDestructive
                isOpen={confirmOpen}
                onClose={() => setConfirmOpen(false)}
                onConfirm={merge}
                title="Scalić konta?"
                description={`Wizyty, transakcje, opinie, subskrypcje i tagi z konta „${picked?.fullName ?? ""}” przejdą do „${profile.fullName}”. Operacji nie można cofnąć.`}
                confirmButtonText="Scal"
                isDestructive
            />
        </section>
    );
}
