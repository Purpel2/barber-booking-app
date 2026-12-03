import { getStorageClient, sanitizeFileName, ALLOWED_IMAGE_MIME_TYPES } from "./service-images";
import fs from "fs/promises";
import path from "path";
import { checkImageUpload } from "./image-signature";

export const AVATARS_STORAGE_BUCKET = process.env.SUPABASE_AVATARS_BUCKET || "avatars";
export const MAX_AVATAR_SIZE_BYTES = 5 * 1024 * 1024;

export interface UploadAvatarParams {
    fileBuffer: Buffer | Uint8Array;
    originalFileName?: string;
    contentType: string;
    userId: string;
}

export interface UploadAvatarResult {
    success: boolean;
    url?: string;
    error?: string;
}

/**
 * Wgrywa zdjęcie profilowe użytkownika do Supabase Storage w dedykowanym buckecie "avatars"
 * z bezpiecznym fallbackiem lokalnym dla środowisk testowych i deweloperskich.
 */
export async function uploadAvatarImage({
    fileBuffer,
    originalFileName,
    contentType,
    userId,
}: UploadAvatarParams): Promise<UploadAvatarResult> {
    if (!ALLOWED_IMAGE_MIME_TYPES.includes(contentType)) {
        return {
            success: false,
            error: `Niedozwolony format pliku: ${contentType}. Dozwolone formaty: JPG, PNG, WebP, AVIF.`,
        };
    }

    if (fileBuffer.byteLength > MAX_AVATAR_SIZE_BYTES) {
        return {
            success: false,
            error: `Rozmiar pliku przekracza dopuszczalny limit 5 MB.`,
        };
    }

    const signature = checkImageUpload(fileBuffer, MAX_AVATAR_SIZE_BYTES);
    if (!signature.ok) return { success: false, error: signature.error };
    contentType = signature.mime;

    const safeName = sanitizeFileName(originalFileName, "webp");
    const cleanUserId = userId.replace(/[^a-zA-Z0-9_-]/g, "");
    const storagePath = `user-${cleanUserId}/${safeName}`;

    const supabase = getStorageClient();
    if (supabase) {
        try {
            const { error: uploadError } = await supabase.storage
                .from(AVATARS_STORAGE_BUCKET)
                .upload(storagePath, fileBuffer, {
                    contentType,
                    upsert: true,
                });

            if (!uploadError) {
                const {
                    data: { publicUrl },
                } = supabase.storage.from(AVATARS_STORAGE_BUCKET).getPublicUrl(storagePath);

                return {
                    success: true,
                    url: publicUrl,
                };
            }

            console.warn(
                `[Storage] Błąd uploadu awatara do Supabase Storage ("${uploadError.message}"). Używam magazynu lokalnego.`
            );
        } catch (err) {
            console.warn("[Storage] Wyjątek podczas komunikacji z Supabase Storage:", err);
        }
    }

    try {
        const uploadDir = path.join(process.cwd(), "public", "uploads", "avatars", `user-${cleanUserId}`);
        await fs.mkdir(uploadDir, { recursive: true });
        const filePath = path.join(uploadDir, safeName);
        await fs.writeFile(filePath, Buffer.from(fileBuffer));

        const publicUrl = `/uploads/avatars/user-${cleanUserId}/${safeName}`;
        return {
            success: true,
            url: publicUrl,
        };
    } catch (fsErr) {
        console.error("[Storage] Krytyczny błąd lokalnego zapisu awatara:", fsErr);
        return {
            success: false,
            error: "Nie udało się zapisać zdjęcia profilowego ani w chmurze, ani lokalnie.",
        };
    }
}

/**
 * Usuwa awatar z magazynu danych (Supabase Storage lub fallback lokalny).
 */
export async function deleteAvatarImage(imageUrl: string): Promise<boolean> {
    if (!imageUrl) return true;

    if (imageUrl.includes("supabase.co/storage")) {
        const supabase = getStorageClient();
        if (!supabase) return false;

        const prefix = `/storage/v1/object/public/${AVATARS_STORAGE_BUCKET}/`;
        const idx = imageUrl.indexOf(prefix);
        if (idx !== -1) {
            const relativePath = decodeURIComponent(imageUrl.slice(idx + prefix.length));
            const { error } = await supabase.storage
                .from(AVATARS_STORAGE_BUCKET)
                .remove([relativePath]);
            return !error;
        }
    }

    if (imageUrl.startsWith("/uploads/avatars/")) {
        try {
            const relativePath = imageUrl.replace("/uploads/avatars/", "");
            const fullPath = path.join(process.cwd(), "public", "uploads", "avatars", relativePath);
            await fs.unlink(fullPath);
            return true;
        } catch {
            return false;
        }
    }

    return true;
}
