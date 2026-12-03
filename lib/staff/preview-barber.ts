export const PREVIEW_BARBER_COOKIE = "fc_staff_barber";

/** Zapis wyboru na tym urządzeniu (rok, tylko ścieżki /staff). */
export function setPreviewBarberCookie(barberId: string): void {
    try {
        document.cookie = `${PREVIEW_BARBER_COOKIE}=${encodeURIComponent(barberId)}; path=/staff; max-age=${60 * 60 * 24 * 365}; samesite=lax`;
    } catch {
    }
}
