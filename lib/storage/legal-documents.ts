import "server-only";
import fs from "fs/promises";
import path from "path";
import { getStorageClient } from "./service-images";
import { LEGAL_PDF_MAX_BYTES, looksLikePdf, type LegalDocumentKind } from "@/lib/legal-documents";

export const DOCUMENTS_STORAGE_BUCKET = process.env.SUPABASE_DOCUMENTS_BUCKET || "documents";

const LOCAL_DIR = ["uploads", "dokumenty"] as const;
const LOCAL_PREFIX = `/${LOCAL_DIR.join("/")}/`;

export type UploadLegalDocumentResult = { success: true; url: string } | { success: false; error: string };

/**
 * Zapisuje PDF dokumentu prawnego w Supabase Storage (bucket „documents”), awaryjnie w /public/uploads/dokumenty (dev bez chmury).
 * Każda wersja dostaje unikalną nazwę, więc link w stopce zmienia się razem z plikiem i nie zostaje w cache przeglądarki.
 */
export async function uploadLegalDocument(kind: LegalDocumentKind, bytes: Uint8Array): Promise<UploadLegalDocumentResult> {
    if (bytes.byteLength === 0) return { success: false, error: "Plik jest pusty." };
    if (bytes.byteLength > LEGAL_PDF_MAX_BYTES) return { success: false, error: "Plik przekracza limit 4 MB." };
    if (!looksLikePdf(bytes)) return { success: false, error: "To nie jest plik PDF." };

    const fileName = `${kind}-${Date.now()}.pdf`;
    const supabase = getStorageClient();
    if (supabase) {
        try {
            const { error } = await supabase.storage.from(DOCUMENTS_STORAGE_BUCKET).upload(fileName, bytes, { contentType: "application/pdf", upsert: false });
            if (!error) {
                const { data } = supabase.storage.from(DOCUMENTS_STORAGE_BUCKET).getPublicUrl(fileName);
                return { success: true, url: data.publicUrl };
            }
            console.warn(`[Storage] Upload dokumentu do Supabase nieudany („${error.message}”). Zapis lokalny.`);
        } catch (err) {
            console.warn("[Storage] Wyjątek Supabase Storage (dokumenty):", err);
        }
    }

    try {
        const dir = path.join(process.cwd(), "public", ...LOCAL_DIR);
        await fs.mkdir(dir, { recursive: true });
        await fs.writeFile(path.join(dir, fileName), Buffer.from(bytes));
        return { success: true, url: `${LOCAL_PREFIX}${fileName}` };
    } catch (err) {
        console.error("[Storage] Błąd zapisu dokumentu:", err);
        return { success: false, error: "Nie udało się zapisać pliku." };
    }
}

/** Usuwa wgrany wcześniej PDF (chmura albo lokalny). Domyślne pliki z /dokumenty zostają nietknięte. */
export async function deleteLegalDocument(url: string | null | undefined): Promise<boolean> {
    if (!url) return true;
    const prefix = `/storage/v1/object/public/${DOCUMENTS_STORAGE_BUCKET}/`;
    const idx = url.indexOf(prefix);
    if (idx !== -1) {
        const supabase = getStorageClient();
        if (!supabase) return false;
        const { error } = await supabase.storage.from(DOCUMENTS_STORAGE_BUCKET).remove([decodeURIComponent(url.slice(idx + prefix.length))]);
        return !error;
    }
    if (url.startsWith(LOCAL_PREFIX)) {
        const rel = url.slice(LOCAL_PREFIX.length);
        if (rel.includes("..") || rel.includes("/")) return false;
        try {
            await fs.unlink(path.join(process.cwd(), "public", ...LOCAL_DIR, rel));
            return true;
        } catch {
            return false;
        }
    }
    return true;
}
