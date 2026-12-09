"use client";

import { useState, useTransition } from "react";
import { AlertTriangle, Send, Search } from "lucide-react";
import { Avatar } from "@/lib/ui/Avatar";
import { formatTime } from "@/lib/format";
import { notify } from "@/lib/ui/notify";
import { findAffectedAppointments, sendEmergencyAbsenceAlert, type AffectedAppointment, type CommunicationsData } from "../actions";

/** Awaryjna nieobecność barbera – powiadomienie klientów. */
export function EmergencyPanel({ data }: { data: Pick<CommunicationsData, "barbers"> }) {
    const [emergencyBarberId, setEmergencyBarberId] = useState(data.barbers[0]?.id || "");
    const [emergencyDate, setEmergencyDate] = useState(() => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Warsaw" }).format(new Date()));
    const [affectedAppointments, setAffectedAppointments] = useState<AffectedAppointment[]>([]);
    const [hasCheckedAppointments, setHasCheckedAppointments] = useState(false);
    const [emergencyNotice, setEmergencyNotice] = useState("");
    const [isPending, startTransition] = useTransition();

    function handleCheckAffected() {
        startTransition(async () => {
            const results = await findAffectedAppointments(emergencyBarberId, emergencyDate);
            setAffectedAppointments(results);
            setHasCheckedAppointments(true);
            if (results.length === 0) {
                notify.success("Brak rezerwacji dla tego barbera w wybranym dniu – nie ma poszkodowanych klientów!");
            }
        });
    }

    function handleSendEmergencyAlert() {
        if (!emergencyBarberId || !emergencyDate) return;

        startTransition(async () => {
            const res = await sendEmergencyAbsenceAlert(
                emergencyBarberId,
                emergencyDate,
                emergencyNotice.trim() || undefined
            );

            if (res.error) {
                notify.error(res.error);
            } else {
                notify.success(
                    `Powiadomiono ${res.notifiedCount} klientów! Grafik został zablokowany, a klienci otrzymali zawiadomienie z opcją zmiany terminu lub zwrotu.`
                );
                setAffectedAppointments([]);
                setHasCheckedAppointments(false);
                setEmergencyNotice("");
            }
        });
    }

    return (
                <div className="bg-surface-container border border-surface-container-high rounded-2xl p-6 shadow-xl space-y-6">
                    <div>
                        <div className="flex items-center gap-2 text-primary mb-1">
                            <AlertTriangle className="w-5 h-5 text-primary" />
                            <h2 className="text-sm font-bold uppercase tracking-wider text-on-surface">
                                Odwołania Wizyt i Zmiany w Grafiku Personelu
                            </h2>
                        </div>
                        <p className="text-xs text-on-surface-variant">
                            W przypadku nagłej nieobecności pracownika lub awarii salonu, narzędzie pozwala zweryfikować zaplanowane wizyty,
                            zablokować grafik i wysłać do klientów komunikat z możliwością przełożenia terminu (24h) lub zwrotu środków.
                        </p>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 p-4 rounded-2xl bg-surface-container-high/40 border border-surface-container-high">
                        <div>
                            <label className="text-xs font-bold text-on-surface uppercase tracking-wider block mb-1.5">
                                Barber *
                            </label>
                            <select
                                value={emergencyBarberId}
                                onChange={(e) => {
                                    setEmergencyBarberId(e.target.value);
                                    setHasCheckedAppointments(false);
                                }}
                                className="w-full bg-surface-container-lowest border border-surface-container-high text-on-surface text-xs rounded-xl p-2.5 outline-none font-medium"
                            >
                                {data.barbers.map((b) => (
                                    <option key={b.id} value={b.id}>
                                        {b.name} ({b.role})
                                    </option>
                                ))}
                            </select>
                        </div>

                        <div>
                            <label className="text-xs font-bold text-on-surface uppercase tracking-wider block mb-1.5">
                                Dzień *
                            </label>
                            <input
                                type="date"
                                value={emergencyDate}
                                onChange={(e) => {
                                    setEmergencyDate(e.target.value);
                                    setHasCheckedAppointments(false);
                                }}
                                className="w-full bg-surface-container-lowest border border-surface-container-high text-on-surface text-xs rounded-xl p-2 outline-none font-medium"
                            />
                        </div>

                        <div className="flex items-end">
                            <button
                                type="button"
                                onClick={handleCheckAffected}
                                disabled={isPending}
                                className="w-full p-2.5 rounded-xl bg-surface-container-high hover:bg-surface-container-highest border border-surface-container-high text-xs font-bold text-on-surface transition-colors cursor-pointer shadow-xs flex items-center justify-center gap-2"
                            >
                                <Search className="w-4 h-4 text-primary" />
                                <span>{isPending ? "Sprawdzam..." : "Sprawdź zaplanowane wizyty"}</span>
                            </button>
                        </div>
                    </div>

                    {hasCheckedAppointments && (
                        <div className="space-y-4 pt-2">
                            <div className="flex items-center justify-between">
                                <span className="text-xs font-bold text-on-surface uppercase tracking-wider">
                                    Znalezione rezerwacje ({affectedAppointments.length}):
                                </span>
                            </div>

                            {affectedAppointments.length === 0 ? (
                                <div className="p-6 text-center text-xs text-on-surface-variant bg-surface-container-lowest rounded-2xl border border-surface-container-high/60">
                                    Brak rezerwacji w tym dniu dla wybranego pracownika.
                                </div>
                            ) : (
                                <div className="space-y-4">
                                    <div className="border border-surface-container-high rounded-2xl overflow-hidden bg-surface-container-lowest shadow-sm">
                                        <table className="w-full text-left border-collapse text-xs">
                                            <thead>
                                                <tr className="border-b border-surface-container-high/60 text-xs font-bold uppercase tracking-wider text-on-surface-variant bg-surface-container-high/30">
                                                    <th className="py-2.5 px-3">Godzina</th>
                                                    <th className="py-2.5 px-3">Klient</th>
                                                    <th className="py-2.5 px-3">Telefon / Email</th>
                                                    <th className="py-2.5 px-3">Usługi</th>
                                                    <th className="py-2.5 px-3 text-right">Kwota & Płatność</th>
                                                </tr>
                                            </thead>
                                            <tbody className="divide-y divide-surface-container-high/40">
                                                {affectedAppointments.map((apt) => (
                                                    <tr key={apt.id} className="hover:bg-surface-container-high/20">
                                                        <td className="py-2.5 px-3 tabular-nums font-bold text-primary">
                                                            {formatTime(apt.startTime)}
                                                        </td>
                                                        <td className="py-2.5 px-3">
                                                            <div className="flex items-center gap-2">
                                                                <Avatar
                                                                    src={apt.customerAvatarUrl}
                                                                    name={apt.customerName}
                                                                    size="xs"
                                                                />
                                                                <span className="font-bold text-on-surface">{apt.customerName}</span>
                                                            </div>
                                                        </td>
                                                        <td className="py-2.5 px-3 text-on-surface-variant tabular-nums text-xs">
                                                            {apt.customerPhone} • {apt.customerEmail}
                                                        </td>
                                                        <td className="py-2.5 px-3 text-on-surface-variant">{apt.serviceNames}</td>
                                                        <td className="py-2.5 px-3 text-right font-bold text-on-surface tabular-nums">
                                                            {apt.totalPrice.toFixed(2)} zł ({apt.paymentMethod === "ONLINE" ? "Online" : "W salonie"})
                                                        </td>
                                                    </tr>
                                                ))}
                                            </tbody>
                                        </table>
                                    </div>

                                    <div className="p-4 rounded-2xl bg-surface-container-lowest border border-surface-container-high space-y-3">
                                        <div className="text-xs font-bold text-on-surface">
                                            Treść zawiadomienia wysyłanego do klientów ({affectedAppointments.length}):
                                        </div>
                                        <textarea
                                            value={emergencyNotice}
                                            onChange={(e) => setEmergencyNotice(e.target.value)}
                                            placeholder="Pozostaw puste, aby użyć domyślnej formuły: 'Pilna informacja: Z przyczyn losowych wizyta nie będzie mogła się odbyć. Klient ma 24h na wybranie innego terminu lub natychmiastowy zwrot środków...'"
                                            rows={3}
                                            className="w-full bg-surface-container border border-surface-container-high text-on-surface text-xs rounded-xl p-2.5 outline-none focus:border-primary"
                                        />
                                        <div className="flex items-center justify-end">
                                            <button
                                                type="button"
                                                onClick={handleSendEmergencyAlert}
                                                disabled={isPending}
                                                className="px-5 py-2.5 rounded-xl bg-primary hover:bg-primary-hover active:scale-[0.98] text-on-primary text-xs font-black uppercase tracking-wider shadow-lg shadow-primary/20 cursor-pointer flex items-center gap-2 min-h-11 transition-colors"
                                            >
                                                <Send className="w-4 h-4" />
                                                <span>{isPending ? "Rozsyłanie..." : "Wyślij zawiadomienie i zablokuj grafik"}</span>
                                            </button>
                                        </div>
                                    </div>
                                </div>
                            )}
                        </div>
                    )}
                </div>
            
    );
}
