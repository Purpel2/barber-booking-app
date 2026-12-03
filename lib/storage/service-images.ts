import { createClient } from "@supabase/supabase-js";
import fs from "fs/promises";
import path from "path";
import { checkImageUpload } from "./image-signature";

export const ALLOWED_IMAGE_MIME_TYPES = [
    "image/jpeg",
    "image/png",
    "image/webp",
    "image/avif",
];

export const MAX_IMAGE_SIZE_BYTES = 5 * 1024 * 1024;
export const SERVICES_STORAGE_BUCKET = process.env.SUPABASE_SERVICES_BUCKET || "services";

/**
 * Zwraca instancję klienta Supabase do zarządzania zasobami Storage.
 */
export function getStorageClient() {
    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const supabaseKey =
        process.env.SUPABASE_SERVICE_ROLE_KEY ||
        process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_DEFAULT_KEY;

    if (!supabaseUrl || !supabaseKey) {
        return null;
    }

    return createClient(supabaseUrl, supabaseKey, {
        auth: {
            persistSession: false,
            autoRefreshToken: false,
        },
    });
}

export interface UploadImageParams {
    fileBuffer: Buffer | Uint8Array;
    originalFileName?: string;
    contentType: string;
}

export interface UploadImageResult {
    success: boolean;
    url?: string;
    error?: string;
}

/**
 * Czyści i przygotowuje bezpieczną nazwę pliku dla magazynu.
 */
export function sanitizeFileName(name?: string, fallbackExt: string = "webp"): string {
    if (!name) {
        return `img-${Date.now()}.${fallbackExt}`;
    }

    const ext = path.extname(name) || `.${fallbackExt}`;
    const base = path.basename(name, ext);
    const cleanBase = base
        .toLowerCase()
        .replace(/[^a-z0-9_-]/g, "-")
        .replace(/-+/g, "-")
        .slice(0, 50);

    return `${cleanBase}-${Date.now()}${ext.toLowerCase()}`;
}

/**
 * Sprawdza, czy podany adres URL reprezentuje ciąg Base64 zapisany w bazie danych.
 */
export function isBase64Image(url: string | null | undefined): boolean {
    return Boolean(url && url.startsWith("data:image/"));
}

/**
 * Parsuje DataURL Base64 do bufora binarnego i typu MIME.
 */
export function parseBase64Image(base64Str: string): {
    buffer: Buffer;
    mimeType: string;
    extension: string;
} | null {
    const match = base64Str.match(/^data:([a-zA-Z0-9]+\/[a-zA-Z0-9-.+]+);base64,(.+)$/);
    if (!match) return null;

    const mimeType = match[1];
    const data = match[2];
    const buffer = Buffer.from(data, "base64");

    let extension = "webp";
    if (mimeType.includes("jpeg") || mimeType.includes("jpg")) extension = "jpg";
    else if (mimeType.includes("png")) extension = "png";
    else if (mimeType.includes("avif")) extension = "avif";

    return { buffer, mimeType, extension };
}

/**
 * Wgrywa zdjęcie usługi do Supabase Storage z bezpiecznym fallbackiem lokalnym dla środowisk testowych.
 */
export async function uploadServiceImage({
    fileBuffer,
    originalFileName,
    contentType,
}: UploadImageParams): Promise<UploadImageResult> {
    if (!ALLOWED_IMAGE_MIME_TYPES.includes(contentType)) {
        return {
            success: false,
            error: `Niedozwolony format pliku: ${contentType}. Dozwolone formaty: JPG, PNG, WebP, AVIF.`,
        };
    }

    if (fileBuffer.byteLength > MAX_IMAGE_SIZE_BYTES) {
        return {
            success: false,
            error: `Rozmiar pliku przekracza dopuszczalny limit 5 MB.`,
        };
    }

    const signature = checkImageUpload(fileBuffer, MAX_IMAGE_SIZE_BYTES);
    if (!signature.ok) return { success: false, error: signature.error };
    contentType = signature.mime;

    const safeName = sanitizeFileName(originalFileName);
    const storagePath = `services/${safeName}`;

    const supabase = getStorageClient();
    if (supabase) {
        try {
            const { error: uploadError } = await supabase.storage
                .from(SERVICES_STORAGE_BUCKET)
                .upload(storagePath, fileBuffer, {
                    contentType,
                    upsert: true,
                });

            if (!uploadError) {
                const {
                    data: { publicUrl },
                } = supabase.storage.from(SERVICES_STORAGE_BUCKET).getPublicUrl(storagePath);

                return {
                    success: true,
                    url: publicUrl,
                };
            }

            console.warn(
                `[Storage] Błąd uploadu do Supabase Storage ("${uploadError.message}"). Używam magazynu awaryjnego.`
            );
        } catch (err) {
            console.warn("[Storage] Wyjątek podczas komunikacji z Supabase Storage:", err);
        }
    }

    try {
        const uploadDir = path.join(process.cwd(), "public", "uploads", "services");
        await fs.mkdir(uploadDir, { recursive: true });
        const filePath = path.join(uploadDir, safeName);
        await fs.writeFile(filePath, Buffer.from(fileBuffer));

        const publicUrl = `/uploads/services/${safeName}`;
        return {
            success: true,
            url: publicUrl,
        };
    } catch (fsErr) {
        console.error("[Storage] Krytyczny błąd zapisu awaryjnego:", fsErr);
        return {
            success: false,
            error: "Nie udało się zapisać pliku graficznego ani w chmurze, ani w pamięci lokalnej.",
        };
    }
}

