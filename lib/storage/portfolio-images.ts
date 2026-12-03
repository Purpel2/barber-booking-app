import fs from "fs/promises";
import path from "path";
import { checkImageUpload } from "./image-signature";
import { getStorageClient, sanitizeFileName, ALLOWED_IMAGE_MIME_TYPES, MAX_IMAGE_SIZE_BYTES, type UploadImageResult } from "./service-images";

export const PORTFOLIO_STORAGE_BUCKET = process.env.SUPABASE_PORTFOLIO_BUCKET || "portfolio";
const LOCAL_DIR = ["public", "uploads", "portfolio"];

/**
 * Zapis zdjęcia portfolio barbera w Supabase Storage (bucket „portfolio”, folder barbera),
 * awaryjnie w /public/uploads/portfolio (dev bez chmury). Format i rozmiar jak dla zdjęć usług.
 */
export async function uploadPortfolioImage(params: { fileBuffer: Buffer | Uint8Array; originalFileName?: string; contentType: string; barberId: string }): Promise<UploadImageResult> {
    if (!ALLOWED_IMAGE_MIME_TYPES.includes(params.contentType)) {
        return { success: false, error: "Niedozwolony format pliku. Dozwolone: JPG, PNG, WebP, AVIF." };
    }
    if (params.fileBuffer.byteLength > MAX_IMAGE_SIZE_BYTES) {
        return { success: false, error: "Rozmiar pliku przekracza limit 5 MB." };
    }
    const signature = checkImageUpload(params.fileBuffer, MAX_IMAGE_SIZE_BYTES);
    if (!signature.ok) return { success: false, error: signature.error };
    params = { ...params, contentType: signature.mime };

    const safeName = sanitizeFileName(params.originalFileName);
    const folder = `barber-${params.barberId.replace(/[^a-zA-Z0-9_-]/g, "")}`;
    const storagePath = `${folder}/${safeName}`;

    const supabase = getStorageClient();
    if (supabase) {
        try {
            const { error } = await supabase.storage.from(PORTFOLIO_STORAGE_BUCKET).upload(storagePath, params.fileBuffer, { contentType: params.contentType, upsert: false });
            if (!error) {
                const { data } = supabase.storage.from(PORTFOLIO_STORAGE_BUCKET).getPublicUrl(storagePath);
                return { success: true, url: data.publicUrl };
            }
            console.warn(`[Storage] Upload portfolio do Supabase nieudany („${error.message}”). Zapis lokalny.`);
        } catch (err) {
            console.warn("[Storage] Wyjątek Supabase Storage (portfolio):", err);
        }
    }

    try {
        const dir = path.join(process.cwd(), ...LOCAL_DIR, folder);
        await fs.mkdir(dir, { recursive: true });
        await fs.writeFile(path.join(dir, safeName), Buffer.from(params.fileBuffer));
        return { success: true, url: `/uploads/portfolio/${folder}/${safeName}` };
    } catch (err) {
        console.error("[Storage] Krytyczny błąd zapisu portfolio:", err);
        return { success: false, error: "Nie udało się zapisać zdjęcia." };
    }
}

/** Usuwa plik zdjęcia (chmura albo lokalny). Statyczne zdjęcia z /images/ zostają nietknięte. */
export async function deletePortfolioImage(imageUrl: string): Promise<boolean> {
    if (!imageUrl) return true;
    const prefix = `/storage/v1/object/public/${PORTFOLIO_STORAGE_BUCKET}/`;
    const idx = imageUrl.indexOf(prefix);
    if (idx !== -1) {
        const supabase = getStorageClient();
        if (!supabase) return false;
        const { error } = await supabase.storage.from(PORTFOLIO_STORAGE_BUCKET).remove([decodeURIComponent(imageUrl.slice(idx + prefix.length))]);
        return !error;
    }
    if (imageUrl.startsWith("/uploads/portfolio/")) {
        const rel = imageUrl.slice("/uploads/portfolio/".length);
        if (rel.includes("..")) return false;
        try {
            await fs.unlink(path.join(process.cwd(), ...LOCAL_DIR, rel));
            return true;
        } catch {
            return false;
        }
    }
    return true;
}
