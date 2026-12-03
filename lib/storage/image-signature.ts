export type SniffedImageMime = "image/jpeg" | "image/png" | "image/webp" | "image/avif";

const ascii = (b: Uint8Array, from: number, len: number) => String.fromCharCode(...b.subarray(from, from + len));

/** Typ obrazu rozpoznany po zawartości pliku (JPEG, PNG, WebP, AVIF) albo null. */
export function sniffImageMime(bytes: Uint8Array): SniffedImageMime | null {
    if (bytes.length < 12) return null;
    if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "image/jpeg";
    if (bytes[0] === 0x89 && ascii(bytes, 1, 3) === "PNG" && bytes[4] === 0x0d && bytes[5] === 0x0a && bytes[6] === 0x1a && bytes[7] === 0x0a) return "image/png";
    if (ascii(bytes, 0, 4) === "RIFF" && ascii(bytes, 8, 4) === "WEBP") return "image/webp";
    if (ascii(bytes, 4, 4) === "ftyp") {
        const brand = ascii(bytes, 8, 4);
        if (brand === "avif" || brand === "avis") return "image/avif";
    }
    return null;
}

export type ImageUploadCheck = { ok: true; mime: SniffedImageMime } | { ok: false; error: string };

/** Sprawdza wgrywany obraz: niepusty, w limicie rozmiaru i w obsługiwanym formacie. */
export function checkImageUpload(bytes: Uint8Array, maxBytes: number): ImageUploadCheck {
    if (bytes.byteLength === 0) return { ok: false, error: "Plik jest pusty." };
    if (bytes.byteLength > maxBytes) return { ok: false, error: `Rozmiar pliku przekracza limit ${Math.round(maxBytes / 1024 / 1024)} MB.` };
    const mime = sniffImageMime(bytes);
    if (!mime) return { ok: false, error: "Plik nie jest obrazem JPG, PNG, WebP ani AVIF." };
    return { ok: true, mime };
}
