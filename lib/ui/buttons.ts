export const BTN_BASE =
    "inline-flex items-center justify-center whitespace-nowrap transition-colors duration-150 cursor-pointer select-none disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background";

export const BTN_SIZE = {
    row: "min-h-11 sm:min-h-9 px-3 gap-1.5 text-xs",
    md: "min-h-11 px-4 gap-2 text-xs",
    lg: "min-h-11 px-4 gap-2 text-sm",
    icon: "min-h-11 min-w-11 px-3 text-xs",
} as const;
export type BtnSize = keyof typeof BTN_SIZE;

/** Klasy przycisku akcji nieodwracalnej i jej potwierdzenia (pełne czerwone tło). */
export const btnDanger = (size: BtnSize = "md") =>
    `${BTN_BASE} ${BTN_SIZE[size]} rounded-xl bg-danger-solid text-on-danger font-bold hover:bg-danger-deep`;

export const BTN_ROW_SECONDARY = `${BTN_BASE} ${BTN_SIZE.row} rounded-xl bg-surface-container hover:bg-surface-bright border border-surface-container-high font-semibold text-on-surface hover:text-primary`;

export const BTN_ROW_GHOST = `${BTN_BASE} ${BTN_SIZE.row} rounded-xl font-medium text-on-surface-variant hover:text-on-surface hover:bg-surface-container-high`;

export const BTN_RATE = `${BTN_BASE} ${BTN_SIZE.row} rounded-xl bg-primary/10 text-primary font-bold hover:bg-primary/20`;

export const CHIP_DONE = "inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl text-xs font-bold bg-success/24 text-success-soft";
