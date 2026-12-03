"use client";

import { useState, useTransition, useMemo } from "react";
import { PageHeader } from "@/app/admin/_kit/ui";
import { notify } from "@/lib/ui/notify";
import type { SalonSettingsData } from "./actions";
import { updateSalonSettings, updateSalonRulesConfig, updateOpeningHoursAction } from "./actions";
import type { OpeningHour } from "@/lib/settings/opening-hours-shared";
import type { SalonRulesConfig } from "@/lib/salon-rules";
import { type SettingsSectionKey } from "./_components/types";
import { SettingsSidebar } from "./_components/SettingsSidebar";
import { SettingsSearch } from "./_components/SettingsSearch";
import { SettingsStickyBar } from "./_components/SettingsStickyBar";
import { CompanySection } from "./_components/CompanySection";
import { BookingsSection } from "./_components/BookingsSection";
import { PaymentsSection } from "./_components/PaymentsSection";
import { BlocksSection } from "./_components/BlocksSection";
import { LegalSection } from "./_components/LegalSection";
import { ModulesSection } from "./_components/ModulesSection";

interface SettingsClientProps {
    initialSettings: SalonSettingsData;
    initialRules: SalonRulesConfig;
}

/** Ustawienia salonu: zakładki sekcji, wyszukiwarka, zapis i odrzucanie zmian dla każdej sekcji. */
export default function SettingsClient({ initialSettings, initialRules }: SettingsClientProps) {
    const [activeTab, setActiveTab] = useState<SettingsSectionKey>("company");
    const [searchQuery, setSearchQuery] = useState("");
    const [isPending, startTransition] = useTransition();

    const [companyData, setCompanyData] = useState({
        companyName: initialSettings.companyName || "Fresh Cut Barbershop",
        nip: initialSettings.nip || "",
        regon: initialSettings.regon || "",
        addressStreet: initialSettings.addressStreet || "ul. Marszałkowska 10/2",
        addressCity: initialSettings.addressCity || "Warszawa",
        addressPostalCode: initialSettings.addressPostalCode || "00-001",
        phoneContact: initialSettings.phoneContact || "+48 22 123 45 67",
        emailContact: initialSettings.emailContact || "kontakt@freshcut.pl",
        logoUrl: initialSettings.logoUrl || "",
        mapUrl: initialSettings.mapUrl || "https://maps.google.com",
    });

    const [bookingsData, setBookingsData] = useState({
        bookingHorizonDays: initialSettings.bookingHorizonDays,
        minBookingHoursAhead: initialSettings.minBookingHoursAhead || 1,
        pendingPaymentTimeoutMin: initialSettings.pendingPaymentTimeoutMin || 15,
        minCancelHours: initialSettings.minCancelHours,
        defaultBreakStart: initialSettings.defaultBreakStart || "12:00",
        defaultBreakEnd: initialSettings.defaultBreakEnd || "12:30",
    });

    const [openingHours, setOpeningHours] = useState<OpeningHour[]>(initialSettings.openingHours);

    const [paymentsData, setPaymentsData] = useState({
        allowOnSitePayment: initialSettings.allowOnSitePayment,
        allowOnlinePayment: initialSettings.allowOnlinePayment,
        enforceOnlineOnStrikes: initialSettings.enforceOnlineOnStrikes,
        maxNoShowStrikes: initialSettings.maxNoShowStrikes,
        noShowExpirationDays: initialSettings.noShowExpirationDays || 60,
        autoUnblockOnClear: initialSettings.autoUnblockOnClear,
        vipDiscountEnabled: initialSettings.vipDiscountEnabled,
        noShowFeeAmount: initialSettings.noShowFeeAmount,
        lateCancelFeeAmount: initialSettings.lateCancelFeeAmount,
    });

    const [legalData, setLegalData] = useState({
        termsOfService: initialSettings.termsOfService || "",
        privacyPolicy: initialSettings.privacyPolicy || "",
        cancellationPolicy: initialSettings.cancellationPolicy || "",
    });

    const [modulesData, setModulesData] = useState({
        moduleVipClubEnabled: initialSettings.moduleVipClubEnabled ?? true,
    });

    const [rules, setRules] = useState<SalonRulesConfig>(initialRules);

    const isCompanyDirty = useMemo(() => {
        return (
            companyData.companyName !== (initialSettings.companyName || "Fresh Cut Barbershop") ||
            companyData.nip !== (initialSettings.nip || "") ||
            companyData.regon !== (initialSettings.regon || "") ||
            companyData.addressStreet !== (initialSettings.addressStreet || "ul. Marszałkowska 10/2") ||
            companyData.addressCity !== (initialSettings.addressCity || "Warszawa") ||
            companyData.addressPostalCode !== (initialSettings.addressPostalCode || "00-001") ||
            companyData.phoneContact !== (initialSettings.phoneContact || "+48 22 123 45 67") ||
            companyData.emailContact !== (initialSettings.emailContact || "kontakt@freshcut.pl") ||
            companyData.logoUrl !== (initialSettings.logoUrl || "") ||
            companyData.mapUrl !== (initialSettings.mapUrl || "https://maps.google.com")
        );
    }, [companyData, initialSettings]);

    const isBookingsDirty = useMemo(() => {
        return (
            bookingsData.bookingHorizonDays !== initialSettings.bookingHorizonDays ||
            bookingsData.minBookingHoursAhead !== (initialSettings.minBookingHoursAhead || 1) ||
            bookingsData.pendingPaymentTimeoutMin !== (initialSettings.pendingPaymentTimeoutMin || 15) ||
            bookingsData.minCancelHours !== initialSettings.minCancelHours ||
            JSON.stringify(openingHours) !== JSON.stringify(initialSettings.openingHours) ||
            bookingsData.defaultBreakStart !== (initialSettings.defaultBreakStart || "12:00") ||
            bookingsData.defaultBreakEnd !== (initialSettings.defaultBreakEnd || "12:30")
        );
    }, [bookingsData, openingHours, initialSettings]);

    const isPaymentsDirty = useMemo(() => {
        return (
            paymentsData.allowOnSitePayment !== initialSettings.allowOnSitePayment ||
            paymentsData.allowOnlinePayment !== initialSettings.allowOnlinePayment ||
            paymentsData.enforceOnlineOnStrikes !== initialSettings.enforceOnlineOnStrikes ||
            paymentsData.maxNoShowStrikes !== initialSettings.maxNoShowStrikes ||
            paymentsData.noShowExpirationDays !== (initialSettings.noShowExpirationDays || 60) ||
            paymentsData.autoUnblockOnClear !== initialSettings.autoUnblockOnClear ||
            paymentsData.vipDiscountEnabled !== initialSettings.vipDiscountEnabled ||
            paymentsData.noShowFeeAmount !== initialSettings.noShowFeeAmount ||
            paymentsData.lateCancelFeeAmount !== initialSettings.lateCancelFeeAmount
        );
    }, [paymentsData, initialSettings]);

    const isLegalDirty = useMemo(() => {
        return (
            legalData.termsOfService !== (initialSettings.termsOfService || "") ||
            legalData.privacyPolicy !== (initialSettings.privacyPolicy || "") ||
            legalData.cancellationPolicy !== (initialSettings.cancellationPolicy || "")
        );
    }, [legalData, initialSettings]);

    const isModulesDirty = useMemo(() => {
        return (
            modulesData.moduleVipClubEnabled !== (initialSettings.moduleVipClubEnabled ?? true)
        );
    }, [modulesData, initialSettings]);

    const dirtySections: Record<SettingsSectionKey, boolean> = {
        company: isCompanyDirty,
        bookings: isBookingsDirty,
        payments: isPaymentsDirty,
        blocks: false,
        legal: isLegalDirty,
        modules: isModulesDirty,
    };

    const isCurrentSectionDirty = dirtySections[activeTab];

    const handleSaveCurrentSection = () => {
        startTransition(async () => {
            let payload: Parameters<typeof updateSalonSettings>[0] = {};

            switch (activeTab) {
                case "company":
                    payload = { ...companyData };
                    break;
                case "bookings": {
                    const hoursRes = await updateOpeningHoursAction(openingHours);
                    if (hoursRes.error) {
                        notify.error(hoursRes.error);
                        return;
                    }
                    payload = { ...bookingsData };
                    break;
                }
                case "payments":
                    if (!paymentsData.allowOnSitePayment && !paymentsData.allowOnlinePayment) {
                        notify.error("Przynajmniej jedna metoda płatności musi być włączona!");
                        return;
                    }
                    payload = { ...paymentsData };
                    break;
                case "legal":
                    payload = { ...legalData };
                    break;
                case "modules":
                    payload = { ...modulesData };
                    break;
            }

            const res = await updateSalonSettings(payload);
            if (res.error) {
                notify.error(res.error);
            } else {
                notify.success("Zmiany w sekcji zostały pomyślnie zapisane!");
            }
        });
    };

    const handleDiscardSectionChanges = () => {
        switch (activeTab) {
            case "company":
                setCompanyData({
                    companyName: initialSettings.companyName || "Fresh Cut Barbershop",
                    nip: initialSettings.nip || "",
                    regon: initialSettings.regon || "",
                    addressStreet: initialSettings.addressStreet || "ul. Marszałkowska 10/2",
                    addressCity: initialSettings.addressCity || "Warszawa",
                    addressPostalCode: initialSettings.addressPostalCode || "00-001",
                    phoneContact: initialSettings.phoneContact || "+48 22 123 45 67",
                    emailContact: initialSettings.emailContact || "kontakt@freshcut.pl",
                    logoUrl: initialSettings.logoUrl || "",
                    mapUrl: initialSettings.mapUrl || "https://maps.google.com",
                });
                break;
            case "bookings":
                setOpeningHours(initialSettings.openingHours);
                setBookingsData({
                    bookingHorizonDays: initialSettings.bookingHorizonDays,
                    minBookingHoursAhead: initialSettings.minBookingHoursAhead || 1,
                    pendingPaymentTimeoutMin: initialSettings.pendingPaymentTimeoutMin || 15,
                    minCancelHours: initialSettings.minCancelHours,
                    defaultBreakStart: initialSettings.defaultBreakStart || "12:00",
                    defaultBreakEnd: initialSettings.defaultBreakEnd || "12:30",
                });
                break;
            case "payments":
                setPaymentsData({
                    allowOnSitePayment: initialSettings.allowOnSitePayment,
                    allowOnlinePayment: initialSettings.allowOnlinePayment,
                    enforceOnlineOnStrikes: initialSettings.enforceOnlineOnStrikes,
                    maxNoShowStrikes: initialSettings.maxNoShowStrikes,
                    noShowExpirationDays: initialSettings.noShowExpirationDays || 60,
                    autoUnblockOnClear: initialSettings.autoUnblockOnClear,
                    vipDiscountEnabled: initialSettings.vipDiscountEnabled,
                    noShowFeeAmount: initialSettings.noShowFeeAmount,
                    lateCancelFeeAmount: initialSettings.lateCancelFeeAmount,
                });
                break;
            case "legal":
                setLegalData({
                    termsOfService: initialSettings.termsOfService || "",
                    privacyPolicy: initialSettings.privacyPolicy || "",
                    cancellationPolicy: initialSettings.cancellationPolicy || "",
                });
                break;
            case "modules":
                setModulesData({
                    moduleVipClubEnabled: initialSettings.moduleVipClubEnabled ?? true,
                });
                break;
        }
        notify.info("Cofnięto modyfikacje w bieżącej sekcji.");
    };

    const handleUpdateRules = async (newRules: SalonRulesConfig) => {
        setRules(newRules);
        const res = await updateSalonRulesConfig(newRules);
        if (res.error) {
            notify.error(res.error);
        }
    };

    return (
        <div className="flex flex-col gap-6 w-full pb-24">
            <PageHeader
                title="Ustawienia Salonu"
                subtitle="Godziny, rezerwacje, płatności i dni wolne"
                actions={
                    <SettingsSearch query={searchQuery} onQueryChange={setSearchQuery} />
                }
            />

            <div className="flex flex-col lg:flex-row items-start gap-6">
                <SettingsSidebar
                    activeTab={activeTab}
                    onSelectTab={setActiveTab}
                    dirtySections={dirtySections}
                />

                <div className="flex-1 w-full min-w-0">
                    {activeTab === "company" && (
                        <CompanySection
                            data={companyData}
                            onChange={(field, val) =>
                                setCompanyData((prev) => ({ ...prev, [field]: val }))
                            }
                        />
                    )}

                    {activeTab === "bookings" && (
                        <BookingsSection
                            data={{ ...bookingsData, openingHours }}
                            onOpeningHoursChange={setOpeningHours}
                            onChange={(field, val) =>
                                setBookingsData((prev) => ({ ...prev, [field]: val }))
                            }
                        />
                    )}

                    {activeTab === "payments" && (
                        <PaymentsSection
                            data={paymentsData}
                            onChange={(field, val) =>
                                setPaymentsData((prev) => ({ ...prev, [field]: val }))
                            }
                        />
                    )}

                    {activeTab === "blocks" && (
                        <BlocksSection rules={rules} onUpdateRules={handleUpdateRules} />
                    )}

                    {activeTab === "legal" && (
                        <LegalSection
                            data={legalData}
                            onChange={(field, val) =>
                                setLegalData((prev) => ({ ...prev, [field]: val }))
                            }
                        />
                    )}

                    {activeTab === "modules" && (
                        <ModulesSection
                            data={modulesData}
                            onChange={(field, val) =>
                                setModulesData((prev) => ({ ...prev, [field]: val }))
                            }
                        />
                    )}
                </div>
            </div>

            <SettingsStickyBar
                activeTab={activeTab}
                isDirty={isCurrentSectionDirty}
                isPending={isPending}
                onSaveSection={handleSaveCurrentSection}
                onDiscardChanges={handleDiscardSectionChanges}
            />
        </div>
    );
}
