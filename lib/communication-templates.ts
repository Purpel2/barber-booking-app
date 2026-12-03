import { prisma } from "@/lib/prisma";
import type { Prisma } from "@prisma/client";
import type { CampaignButton } from "./communication-types";

export interface CustomCommunicationTemplate {
    id: string;
    name: string;
    title: string;
    message: string;
    priority: "INFO" | "IMPORTANT" | "URGENT";
    imageUrl?: string;
    buttonText?: string;
    buttonUrl?: string;
    buttons?: CampaignButton[];
}

function normalizeTemplateButtons(t: {
    buttonText?: string | null;
    buttonUrl?: string | null;
    buttons?: unknown;
}): CampaignButton[] {
    if (Array.isArray(t.buttons) && t.buttons.length > 0) {
        return t.buttons.slice(0, 3) as CampaignButton[];
    }
    if (t.buttonText && t.buttonUrl) {
        return [
            {
                id: "btn-1",
                label: t.buttonText,
                url: t.buttonUrl,
                style: "primary",
            },
        ];
    }
    return [];
}

function toTemplate(t: {
    id: string; name: string; title: string; message: string; priority: string;
    imageUrl: string | null; buttonText: string | null; buttonUrl: string | null; buttons: Prisma.JsonValue | null;
}): CustomCommunicationTemplate {
    return {
        id: t.id,
        name: t.name,
        title: t.title,
        message: t.message,
        priority: (t.priority as CustomCommunicationTemplate["priority"]) || "INFO",
        imageUrl: t.imageUrl || undefined,
        buttonText: t.buttonText || undefined,
        buttonUrl: t.buttonUrl || undefined,
        buttons: normalizeTemplateButtons(t),
    };
}

/** Własne szablony komunikatów z tabeli CommunicationTemplate. */
export async function getCustomTemplates(): Promise<CustomCommunicationTemplate[]> {
    const rows = await prisma.communicationTemplate.findMany({ orderBy: { createdAt: "desc" } });
    return rows.map(toTemplate);
}

