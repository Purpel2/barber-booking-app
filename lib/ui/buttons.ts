export const BTN_BASE =
    "inline-flex items-center justify-center whitespace-nowrap transition-colors duration-150 cursor-pointer select-none disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background";

export const BTN_SIZE = {
    row: "min-h-11 sm:min-h-9 px-3 gap-1.5 text-xs",
    md: "min-h-11 px-4 gap-2 text-xs",
    lg: "min-h-11 px-4 gap-2 text-sm",
    icon: "min-h-11 min-w-11 px-3 text-xs",
} as const;
export type BtnSize = keyof typeof BTN_SIZE;

const PRIMARY_TONE =
    "bg-primary text-on-primary hover:bg-primary-hover active:scale-[0.98] transition-[background-color,transform,scale,translate] duration-150";

/** Złoty przycisk główny: rounded-xl, ciemnieje po najechaniu, lekko wciska się przy kliknięciu. */
export const btnPrimary = (size: BtnSize = "md") =>
    `${BTN_BASE.replace("transition-colors duration-150 ", "")} ${BTN_SIZE[size]} rounded-xl font-bold ${PRIMARY_TONE}`;

/** Duży złoty przycisk wezwania do działania (np. „Umów wizytę”, płatność): wielkie litery i font nagłówków. */
export const BTN_CTA = `${BTN_BASE.replace("transition-colors duration-150 ", "")} min-h-13 px-6 gap-2 rounded-xl font-headline font-black text-sm uppercase tracking-widest ${PRIMARY_TONE}`;

/** Klasy przycisku akcji nieodwracalnej i jej potwierdzenia (pełne czerwone tło). */
export const btnDanger = (size: BtnSize = "md") =>
    `${BTN_BASE} ${BTN_SIZE[size]} rounded-xl bg-danger-solid text-on-danger font-bold hover:bg-danger-deep`;

export const BTN_ROW_SECONDARY = `${BTN_BASE} ${BTN_SIZE.row} rounded-xl bg-surface-container hover:bg-surface-bright border border-surface-container-high font-semibold text-on-surface hover:text-primary`;

export const BTN_ROW_GHOST = `${BTN_BASE} ${BTN_SIZE.row} rounded-xl font-medium text-on-surface-variant hover:text-on-surface hover:bg-surface-container-high`;

export const BTN_RATE = `${BTN_BASE} ${BTN_SIZE.row} rounded-xl bg-primary/10 text-primary font-bold hover:bg-primary/20`;

export const CHIP_DONE = "inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl text-xs font-bold bg-success/24 text-success-soft";

/** Przycisk przejścia w dolnej części paska bocznego panelu (pełna szerokość, z napisem). */
export const PANEL_SIDE_BTN =
    "items-center gap-3 min-h-11 px-4 rounded-xl border text-sm font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary";
/** Ten sam przycisk w zwiniętym pasku (sama ikona). */
export const PANEL_SIDE_ICON =
    "w-11 h-11 pointer-coarse:w-14 pointer-coarse:h-14 mx-auto flex items-center justify-center rounded-xl border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary";
/** Kolory przejść panelu: tryb fotela (pomarańcz), zarządzanie salonem (błękit), opuszczenie panelu (czerwień). */
export const PANEL_TONE = {
    chair: "border-chair-border bg-chair-bg text-chair-fg hover:bg-chair-fg/20",
    admin: "border-info-border bg-info-bg text-info-fg hover:bg-info-fg/20",
    exit: "border-danger-border bg-danger-bg text-danger-fg hover:bg-danger-fg/20",
} as const;
