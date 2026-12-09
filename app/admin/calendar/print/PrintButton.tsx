"use client";

import { Printer } from "lucide-react";
import { btnPrimary } from "@/lib/ui/buttons";

/** Otwiera systemowe okno drukowania (tam też „Zapisz jako PDF”). */
export function PrintButton() {
    return (
        <button type="button" onClick={() => window.print()} className={btnPrimary("md")}>
            <Printer className="w-4 h-4" aria-hidden="true" />
            Drukuj / zapisz PDF
        </button>
    );
}
