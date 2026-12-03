import { formatPLN, type FormatPLNOptions } from "@/lib/format";

export interface MoneyProps extends FormatPLNOptions {
    amount: number | string | { toNumber?: () => number; toString?: () => string } | null | undefined;
    className?: string;
    as?: "span" | "div" | "strong" | "p";
}

/** Kwota w złotych w standardzie salonu: czcionka body z cyframi o stałej szerokości. */
export function Money({
    amount,
    className = "",
    as: Component = "span",
    hideCurrency,
    minimumFractionDigits,
    maximumFractionDigits,
    signDisplay,
}: MoneyProps) {
    const formatted = formatPLN(amount, {
        hideCurrency,
        minimumFractionDigits,
        maximumFractionDigits,
        signDisplay,
    });

    return <Component className={`tabular-nums ${className}`}>{formatted}</Component>;
}
