const FOCUS = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background";

const BTN = `inline-flex items-center justify-center gap-2 rounded-xl px-4 text-sm font-semibold transition-colors cursor-pointer select-none min-h-11 pointer-coarse:min-h-14 pointer-coarse:min-w-14 disabled:opacity-50 disabled:cursor-not-allowed ${FOCUS}`;

export const BTN_PRIMARY = `${BTN} bg-primary text-on-primary hover:bg-primary-hover active:scale-[0.98] shadow-md shadow-primary/20`;
export const BTN_SECONDARY = `${BTN} bg-surface-container-high text-on-surface border border-outline-variant/30 hover:bg-surface-container-highest`;
export const BTN_GHOST = `${BTN} text-on-surface-variant hover:text-on-surface hover:bg-surface-container`;
export const BTN_DANGER_OUTLINE = `${BTN} border border-danger-border text-danger-fg hover:bg-danger/10`;
export const ICON_BTN = `inline-flex items-center justify-center rounded-xl min-h-11 min-w-11 pointer-coarse:min-h-14 pointer-coarse:min-w-14 text-on-surface-variant hover:text-on-surface hover:bg-surface-container transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${FOCUS}`;
export const ROW = `min-h-14 pointer-fine:min-h-12 pointer-coarse:min-h-16`;
export const PANE = "rounded-2xl border border-outline-variant/30 bg-surface-container-low";
export const CARD = "rounded-2xl border border-outline-variant/30 bg-surface-container";
export const SECTION_LABEL = "font-label text-xs font-bold uppercase tracking-label text-on-surface-variant/70";
export const FOCUS_RING = FOCUS;
