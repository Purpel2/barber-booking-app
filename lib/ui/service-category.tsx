import { Droplets, Layers, Scissors, Sparkles, type LucideIcon } from "lucide-react";
import type { ServiceCategory } from "@prisma/client";
import { SERVICE_CATEGORY_LABEL } from "@/lib/services/category";

const ICON: Record<ServiceCategory, LucideIcon> = { HAIR: Scissors, BEARD: Sparkles, COMBO: Layers, CARE: Droplets };

/**
 * Ikona kategorii usługi w gęstych tabelach.
 * Dekoracyjna dla czytnika ekranu, gdy obok jest nazwa usługi; w przeciwnym razie podaj `labelled`.
 */
export function ServiceCategoryIcon({ category, className = "w-3.5 h-3.5", labelled = false }: { category: ServiceCategory; className?: string; labelled?: boolean }) {
    const Icon = ICON[category];
    const label = SERVICE_CATEGORY_LABEL[category];
    return labelled ? (
        <Icon className={className} role="img" aria-label={label}>
            <title>{label}</title>
        </Icon>
    ) : (
        <Icon className={className} aria-hidden />
    );
}
