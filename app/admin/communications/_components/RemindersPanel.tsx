"use client";

import { Checkbox } from "@/app/admin/_kit/ui/Checkbox";
import { useState, useTransition } from "react";
import { Sparkles, Clock } from "lucide-react";
import { notify } from "@/lib/ui/notify";
import { triggerRemindersCronAction, updateNotificationRules, type AutomatedReminderRules } from "../actions";

const APP_URL = (process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000").replace(/\/+$/, "");

/** Harmonogram automatycznych przypomnień. */
export function RemindersPanel({ initialRules }: { initialRules: AutomatedReminderRules }) {
    const [reminderRules, setReminderRules] = useState<AutomatedReminderRules>(initialRules);
    const [isPending, startTransition] = useTransition();

    function handleSaveReminderRules(e: React.FormEvent) {
        e.preventDefault();
        startTransition(async () => {
            const res = await updateNotificationRules(reminderRules);
            if (res.error) {
                notify.error(res.error);
            } else {
                notify.success("Harmonogram i reguły automatycznych powiadomień zostały zapisane!");
            }
        });
    }

    function handleTriggerCron(forceAll = false) {
        startTransition(async () => {
            const res = await triggerRemindersCronAction({ forceAll });
            if (res.error) {
                notify.error(res.error);
            } else if (res.result) {
                const { processedCount, reminders24hCount, reminders2hCount, skippedCount } = res.result;
                notify.success(
                    `Cron wykonany! Przetworzono: ${processedCount} (24h: ${reminders24hCount}, 2h: ${reminders2hCount}, pominięto: ${skippedCount}).`
                );
            }
        });
    }

    return (
                <div className="bg-surface-container border border-surface-container-high rounded-2xl p-6 shadow-xl space-y-6 max-w-3xl">
                    <div>
                        <div className="flex items-center gap-2 text-primary mb-1">
                            <Clock className="w-5 h-5 text-primary" />
                            <h2 className="text-sm font-bold uppercase tracking-wider text-on-surface">
                                Konfiguracja Automatycznych Przypomnień Wizyt
                            </h2>
                        </div>
                        <p className="text-xs text-on-surface-variant">
                            Zarządzaj czasem wysyłki przypomnień przed wizytą, prośbami o opinię po wizycie oraz alertami wygasania karnetów.
                        </p>
                    </div>

                    <form onSubmit={handleSaveReminderRules} className="space-y-5">
                        <div className="p-4 bg-surface-container-lowest border border-surface-container-high rounded-xl space-y-3">
                            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                                <div>
                                    <span className="text-xs font-bold text-on-surface block">
                                        Przypomnienie przed planowaną wizytą
                                    </span>
                                    <span className="text-xs text-on-surface-variant">
                                        Powiadomienie przypominające o dacie, godzinie i wybranym barberze.
                                    </span>
                                </div>
                                <div className="flex items-center gap-2">
                                    <select
                                        value={reminderRules.reminderHoursBefore}
                                        onChange={(e) =>
                                            setReminderRules((prev) => ({
                                                ...prev,
                                                reminderHoursBefore: Number(e.target.value),
                                            }))
                                        }
                                        className="bg-surface-container border border-surface-container-high text-on-surface text-xs font-bold rounded-xl px-3 py-2 outline-none"
                                    >
                                        <option value={1}>1 godzina przed</option>
                                        <option value={2}>2 godziny przed</option>
                                        <option value={4}>4 godziny przed</option>
                                        <option value={24}>24 godziny przed (1 dzień)</option>
                                        <option value={48}>48 godzin przed (2 dni)</option>
                                    </select>
                                </div>
                            </div>
                        </div>

                        <div className="p-4 bg-surface-container-lowest border border-surface-container-high rounded-xl space-y-3">
                            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                                <div>
                                    <span className="text-xs font-bold text-on-surface block">
                                        Prośba o ocenę / podziękowanie po wizycie
                                    </span>
                                    <span className="text-xs text-on-surface-variant">
                                        Wysyłka zaproszenia do wystawienia gwiazdek i recenzji barbera.
                                    </span>
                                </div>
                                <div className="flex items-center gap-2">
                                    <select
                                        value={reminderRules.followUpHoursAfter}
                                        onChange={(e) =>
                                            setReminderRules((prev) => ({
                                                ...prev,
                                                followUpHoursAfter: Number(e.target.value),
                                            }))
                                        }
                                        className="bg-surface-container border border-surface-container-high text-on-surface text-xs font-bold rounded-xl px-3 py-2 outline-none"
                                    >
                                        <option value={1}>1 godzina po wizycie</option>
                                        <option value={2}>2 godziny po wizycie</option>
                                        <option value={4}>4 godziny po wizycie</option>
                                        <option value={24}>24 godziny po wizycie</option>
                                    </select>
                                </div>
                            </div>
                        </div>

                        <div className="p-4 bg-surface-container-lowest border border-surface-container-high rounded-xl space-y-3">
                            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                                <div>
                                    <span className="text-xs font-bold text-on-surface block">
                                        Alert wygasania subskrypcji Klubu VIP
                                    </span>
                                    <span className="text-xs text-on-surface-variant">
                                        Przypomnienie o odnowieniu karnetu klubowego.
                                    </span>
                                </div>
                                <div className="flex items-center gap-2">
                                    <select
                                        value={reminderRules.vipExpiryDaysBefore}
                                        onChange={(e) =>
                                            setReminderRules((prev) => ({
                                                ...prev,
                                                vipExpiryDaysBefore: Number(e.target.value),
                                            }))
                                        }
                                        className="bg-surface-container border border-surface-container-high text-on-surface text-xs font-bold rounded-xl px-3 py-2 outline-none"
                                    >
                                        <option value={1}>1 dzień przed wygaśnięciem</option>
                                        <option value={2}>2 dni przed wygaśnięciem</option>
                                        <option value={3}>3 dni przed wygaśnięciem</option>
                                        <option value={7}>7 dni przed wygaśnięciem</option>
                                    </select>
                                </div>
                            </div>
                        </div>

                        <div className="p-4 bg-surface-container-lowest border border-surface-container-high rounded-xl space-y-3">
                            <span className="text-xs font-bold text-on-surface block uppercase tracking-wider">
                                Włączone Kanały Powiadomień
                            </span>
                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
                                <label className="flex items-center gap-2.5 cursor-pointer">
                                    <Checkbox bare
                                        checked={reminderRules.sendInAppAlerts}
                                        onChange={(e) =>
                                            setReminderRules((prev) => ({
                                                ...prev,
                                                sendInAppAlerts: e.target.checked,
                                            }))
                                        }
                                    />
                                    <span className="text-xs text-on-surface font-semibold">Dzwonek w aplikacji</span>
                                </label>

                                <label className="flex items-center gap-2.5 cursor-pointer">
                                    <Checkbox bare
                                        checked={reminderRules.sendEmailConfirmations}
                                        onChange={(e) =>
                                            setReminderRules((prev) => ({
                                                ...prev,
                                                sendEmailConfirmations: e.target.checked,
                                            }))
                                        }
                                    />
                                    <span className="text-xs text-on-surface font-semibold">Wiadomości E-mail</span>
                                </label>

                            </div>
                        </div>

                        <div className="flex items-center justify-end pt-2">
                            <button
                                type="submit"
                                disabled={isPending}
                                className="inline-flex px-6 py-2.5 rounded-xl bg-primary hover:bg-primary-hover active:scale-[0.98] text-on-primary text-xs font-black uppercase tracking-wider shadow-lg shadow-primary/20 cursor-pointer min-h-11 transition-colors items-center justify-center"
                            >
                                {isPending ? "Zapisywanie..." : "Zapisz Reguły Przypomnień"}
                            </button>
                        </div>
                    </form>

                    <div className="p-4 bg-surface-container-lowest border border-surface-container-high rounded-xl space-y-4">
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                            <div>
                                <span className="text-xs font-bold text-on-surface block uppercase tracking-wider flex items-center gap-1.5">
                                    <Clock className="w-3.5 h-3.5 text-primary" />
                                    <span>Automatyczne przypomnienia (harmonogram)</span>
                                </span>
                                <p className="text-xs text-on-surface-variant mt-0.5">
                                    „Cron” to budzik na serwerze: co 15 minut sprawdza wizyty i wysyła przypomnienia e-mailem i w aplikacji 24 h oraz 2 h przed terminem. Przycisk obok uruchamia to sprawdzenie od razu.
                                </p>
                                <p className="text-xs text-on-surface-variant/70 mt-0.5">
                                    Technicznie: <code>/api/cron/reminders</code>, zabezpieczone zmienną <code>CRON_SECRET</code>.
                                </p>
                            </div>

                            <div className="flex items-center gap-2">
                                <button
                                    type="button"
                                    onClick={() => handleTriggerCron(false)}
                                    disabled={isPending}
                                    className="min-h-11 px-3.5 py-2 rounded-xl bg-surface-container hover:bg-surface-container-high border border-surface-container-high text-xs font-bold text-primary transition-colors cursor-pointer disabled:opacity-50 flex items-center gap-1.5"
                                    title="Uruchamia natychmiastowe sprawdzenie rezerwacji w oknach 24h i 2h"
                                >
                                    <Sparkles className="w-3.5 h-3.5" />
                                    <span>Uruchom Cron Teraz</span>
                                </button>
                            </div>
                        </div>

                        <div className="p-3 rounded-lg bg-surface-container text-xs tabular-nums text-on-surface-variant break-all">
                            curl -X POST {APP_URL}/api/cron/reminders \<br />
                            &nbsp;&nbsp;-H &quot;Authorization: Bearer &lt;CRON_SECRET&gt;&quot;
                        </div>
                    </div>
                </div>
            
    );
}
