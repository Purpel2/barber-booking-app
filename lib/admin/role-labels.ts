export const ROLE_LABEL: Record<string, string> = {
    ADMIN: "Administrator",
    STAFF: "Pracownik",
    USER: "Klient",
};

/** Nazwa roli po polsku. */
export const roleLabel = (role: string | null | undefined): string => (role ? ROLE_LABEL[role] ?? role : "");
