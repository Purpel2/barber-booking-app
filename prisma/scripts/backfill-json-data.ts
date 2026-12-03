import fs from "node:fs/promises";
import path from "node:path";
import { prisma } from "@/lib/prisma";

interface BlockedSlotJson {
  id: string;
  dayOfWeek?: number | null;
  specificDate?: string | null;
  startMinute: number;
  endMinute: number;
  reason: string;
  isActive?: boolean;
}

interface HolidayJson {
  id: string;
  date: string;
  name: string;
  isClosed?: boolean;
}

interface SalonRulesJson {
  blockedSlots?: BlockedSlotJson[];
  holidays?: HolidayJson[];
}

interface CommTemplateJson {
  id: string;
  name: string;
  title: string;
  message: string;
  priority?: string;
  imageUrl?: string;
  buttonText?: string;
  buttonUrl?: string;
  buttons?: unknown[];
}

interface ReminderRulesJson {
  reminderHoursBefore?: number;
  followUpHoursAfter?: number;
  vipExpiryDaysBefore?: number;
  sendEmailConfirmations?: boolean;
  sendInAppAlerts?: boolean;
}

interface StaffInvitationJson {
  id: string;
  token: string;
  email: string;
  roleId: string;
  roleName?: string;
  createdAt: string;
  expiresAt: string;
  status?: string;
  inviteLink?: string;
}

interface QuotaDetailsJson {
  fullServicesCount: number;
  refreshServicesCount: number;
  productDiscountPercent: number;
}

interface WaitlistEntryJson {
  id: string;
  userId: string;
  userEmail?: string;
  userName?: string;
  userPhone?: string;
  barberId: string;
  barberName?: string;
  targetDate?: string;
  timeRange?: string;
  serviceIds?: string[];
  serviceNames?: string[];
  status?: string;
  offeredSlot?: unknown;
  createdAt?: string;
}

/** Wczytuje dane konfiguracyjne z plików JSON do bazy (idempotentnie) i zwraca liczbę rekordów na tabelę oraz listę błędów. */
export async function runBackfill() {
  console.log("==================================================");
  console.log("ROZPOCZĘCIE BACKFILLU DANYCH Z PLIKÓW JSON DO BAZY");
  console.log("==================================================");

  const report = {
    holidays: 0,
    blockedSlots: 0,
    commTemplates: 0,
    staffInvitations: 0,
    membershipQuotas: 0,
    waitlistEntries: 0,
    reminderRules: 0,
    errors: [] as string[],
  };

  const dataDir = path.join(process.cwd(), "prisma", "backfill-data");

  const salonRulesPath = path.join(dataDir, "salon-rules.json");
  try {
    const raw = await fs.readFile(salonRulesPath, "utf-8");
    const data: SalonRulesJson = JSON.parse(raw);

    if (Array.isArray(data.holidays)) {
      for (const h of data.holidays) {
        await prisma.salonHoliday.upsert({
          where: { id: h.id },
          create: {
            id: h.id,
            date: h.date,
            name: h.name,
            isClosed: h.isClosed ?? true,
          },
          update: {
            date: h.date,
            name: h.name,
            isClosed: h.isClosed ?? true,
          },
        });
        report.holidays++;
      }
    }

    if (Array.isArray(data.blockedSlots)) {
      for (const b of data.blockedSlots) {
        await prisma.timeSlotBlock.upsert({
          where: { id: b.id },
          create: {
            id: b.id,
            title: b.reason || "Przerwa techniczna",
            category: "TECHNICAL",
            scope: "SALON",
            dayOfWeek: b.dayOfWeek ?? null,
            startDate: b.specificDate ?? null,
            endDate: b.specificDate ?? null,
            startMinute: b.startMinute,
            endMinute: b.endMinute,
            isRecurring: !b.specificDate,
            reason: b.reason,
            isActive: b.isActive ?? true,
          },
          update: {
            title: b.reason || "Przerwa techniczna",
            category: "TECHNICAL",
            scope: "SALON",
            dayOfWeek: b.dayOfWeek ?? null,
            startDate: b.specificDate ?? null,
            endDate: b.specificDate ?? null,
            startMinute: b.startMinute,
            endMinute: b.endMinute,
            isRecurring: !b.specificDate,
            reason: b.reason,
            isActive: b.isActive ?? true,
          },
        });
        report.blockedSlots++;
      }
    }
    console.log(`[OK] SalonRules: ${report.holidays} dni wolnych, ${report.blockedSlots} blokad terminów.`);
  } catch (err) {
    const msg = `Błąd przetwarzania salon-rules.json: ${err instanceof Error ? err.message : String(err)}`;
    report.errors.push(msg);
    console.error(`[BLAD] ${msg}`);
  }

  const commTemplatesPath = path.join(dataDir, "communication-templates.json");
  try {
    const raw = await fs.readFile(commTemplatesPath, "utf-8");
    const templates: CommTemplateJson[] = JSON.parse(raw);

    if (Array.isArray(templates)) {
      for (const t of templates) {
        await prisma.communicationTemplate.upsert({
          where: { id: t.id },
          create: {
            id: t.id,
            name: t.name,
            title: t.title,
            message: t.message,
            priority: t.priority || "INFO",
            imageUrl: t.imageUrl || null,
            buttonText: t.buttonText || null,
            buttonUrl: t.buttonUrl || null,
            ...(Array.isArray(t.buttons) ? { buttons: t.buttons as object[] } : {}),
            isSystem: false,
          },
          update: {
            name: t.name,
            title: t.title,
            message: t.message,
            priority: t.priority || "INFO",
            imageUrl: t.imageUrl || null,
            buttonText: t.buttonText || null,
            buttonUrl: t.buttonUrl || null,
          },
        });
        report.commTemplates++;
      }
    }
    console.log(`[OK] CommunicationTemplates: ${report.commTemplates} szablonów.`);
  } catch (err) {
    const msg = `Błąd przetwarzania communication-templates.json: ${err instanceof Error ? err.message : String(err)}`;
    report.errors.push(msg);
    console.error(`[BLAD] ${msg}`);
  }

  const staffInvPath = path.join(dataDir, "staff-invitations.json");
  try {
    const raw = await fs.readFile(staffInvPath, "utf-8");
    const invites: StaffInvitationJson[] = JSON.parse(raw);

    if (Array.isArray(invites)) {
      for (const inv of invites) {
        await prisma.staffInvitation.upsert({
          where: { token: inv.token },
          create: {
            id: inv.id,
            token: inv.token,
            email: inv.email,
            roleId: inv.roleId,
            roleName: inv.roleName || null,
            inviteLink: inv.inviteLink || null,
            expiresAt: new Date(inv.expiresAt),
            status: inv.status || "PENDING",
            createdAt: new Date(inv.createdAt),
          },
          update: {
            email: inv.email,
            roleId: inv.roleId,
            roleName: inv.roleName || null,
            inviteLink: inv.inviteLink || null,
            expiresAt: new Date(inv.expiresAt),
            status: inv.status || "PENDING",
          },
        });
        report.staffInvitations++;
      }
    }
    console.log(`[OK] StaffInvitations: ${report.staffInvitations} zaproszeń personelu.`);
  } catch (err) {
    const msg = `Błąd przetwarzania staff-invitations.json: ${err instanceof Error ? err.message : String(err)}`;
    report.errors.push(msg);
    console.error(`[BLAD] ${msg}`);
  }

  const quotasPath = path.join(dataDir, "membership-quotas.json");
  try {
    const raw = await fs.readFile(quotasPath, "utf-8");
    const quotas: Record<string, QuotaDetailsJson> = JSON.parse(raw);

    const plans = await prisma.membershipPlan.findMany();
    const planMap = new Map(plans.map((p) => [p.name.toLowerCase(), p.id]));

    for (const [planName, quota] of Object.entries(quotas)) {
      const planId = planMap.get(planName.toLowerCase());
      if (!planId) {
        console.warn(`[WARN] Nie znaleziono planu w bazie dla klucza "${planName}". Pomijam.`);
        continue;
      }

      await prisma.membershipBenefitQuota.upsert({
        where: {
          planId_serviceId: {
            planId,
            serviceId: "",
          },
        },
        create: {
          planId,
          serviceId: "",
          fullServicesCount: quota.fullServicesCount,
          refreshServicesCount: quota.refreshServicesCount,
        },
        update: {
          fullServicesCount: quota.fullServicesCount,
          refreshServicesCount: quota.refreshServicesCount,
        },
      });
      report.membershipQuotas++;
    }
    console.log(`[OK] MembershipQuotas: ${report.membershipQuotas} limitów korzyści pakietów.`);
  } catch (err) {
    const msg = `Błąd przetwarzania membership-quotas.json: ${err instanceof Error ? err.message : String(err)}`;
    report.errors.push(msg);
    console.error(`[BLAD] ${msg}`);
  }

  const waitlistPath = path.join(dataDir, "waitlist.json");
  try {
    const raw = await fs.readFile(waitlistPath, "utf-8");
    const waitlist: WaitlistEntryJson[] = JSON.parse(raw);

    if (Array.isArray(waitlist)) {
      for (const w of waitlist) {
        await prisma.waitlistEntry.upsert({
          where: { id: w.id },
          create: {
            id: w.id,
            userId: w.userId,
            userEmail: w.userEmail || null,
            userName: w.userName || null,
            userPhone: w.userPhone || null,
            barberId: w.barberId,
            barberName: w.barberName || null,
            targetDate: w.targetDate || null,
            timeRange: w.timeRange || "ALL_DAY",
            serviceIds: w.serviceIds || [],
            serviceNames: w.serviceNames || [],
            status: w.status || "WAITING",
            offeredSlot: (w.offeredSlot as object) || null,
            createdAt: w.createdAt ? new Date(w.createdAt) : new Date(),
          },
          update: {
            status: w.status || "WAITING",
            offeredSlot: (w.offeredSlot as object) || null,
          },
        });
        report.waitlistEntries++;
      }
    }
    console.log(`[OK] WaitlistEntries: ${report.waitlistEntries} wpisów w kolejce.`);
  } catch (err) {
    const msg = `Błąd przetwarzania waitlist.json: ${err instanceof Error ? err.message : String(err)}`;
    report.errors.push(msg);
    console.error(`[BLAD] ${msg}`);
  }

  const reminderPath = path.join(dataDir, "notification-rules.json");
  try {
    const raw = await fs.readFile(reminderPath, "utf-8").catch(() => null);
    if (raw) {
      const r: ReminderRulesJson = JSON.parse(raw);
      const data = {
        ...(r.reminderHoursBefore !== undefined ? { reminderHoursBefore: Number(r.reminderHoursBefore) } : {}),
        ...(r.followUpHoursAfter !== undefined ? { followUpHoursAfter: Number(r.followUpHoursAfter) } : {}),
        ...(r.vipExpiryDaysBefore !== undefined ? { vipExpiryDaysBefore: Number(r.vipExpiryDaysBefore) } : {}),
        ...(r.sendEmailConfirmations !== undefined ? { sendEmailConfirmations: Boolean(r.sendEmailConfirmations) } : {}),
        ...(r.sendInAppAlerts !== undefined ? { sendInAppAlerts: Boolean(r.sendInAppAlerts) } : {}),
      };
      await prisma.reminderRuleSet.upsert({ where: { id: "default" }, update: data, create: { id: "default", ...data } });
      report.reminderRules = 1;
    }
    console.log(`[OK] ReminderRuleSet: ${report.reminderRules ? "zaimportowano plik" : "brak pliku — wartości domyślne"}.`);
  } catch (err) {
    const msg = `Błąd przetwarzania notification-rules.json: ${err instanceof Error ? err.message : String(err)}`;
    report.errors.push(msg);
    console.error(`[BLAD] ${msg}`);
  }

  console.log("==================================================");
  console.log("PODSUMOWANIE BACKFILLU DANYCH:");
  console.log(`- Święta i dni wolne (SalonHoliday):       ${report.holidays}`);
  console.log(`- Blokady terminów (TimeSlotBlock):        ${report.blockedSlots}`);
  console.log(`- Szablony komunikacji (CommTemplate):     ${report.commTemplates}`);
  console.log(`- Zaproszenia personelu (StaffInvitation): ${report.staffInvitations}`);
  console.log(`- Limity korzyści VIP (BenefitQuota):      ${report.membershipQuotas}`);
  console.log(`- Kolejka oczekujących (WaitlistEntry):    ${report.waitlistEntries}`);
  console.log(`- Błędy wykonania:                         ${report.errors.length}`);
  console.log(`- Reguły przypomnień (ReminderRuleSet):    ${report.reminderRules}`);
  console.log("Pliki w prisma/backfill-data/ pozostały nienaruszone (aplikacja ich nie czyta).");
  console.log("==================================================");

  return report;
}

if (process.argv[1] && process.argv[1].includes("backfill-json-data")) {
  runBackfill()
    .then((rep) => {
      if (rep.errors.length > 0) {
        process.exit(1);
      }
      process.exit(0);
    })
    .catch((e) => {
      console.error("Krytyczny błąd skryptu backfillu:", e);
      process.exit(1);
    });
}
