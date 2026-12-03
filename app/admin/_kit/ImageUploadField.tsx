"use client";

import { useRef, useState } from "react";
import { Loader2, Upload } from "lucide-react";
import { Avatar } from "@/lib/ui/Avatar";
import { notify } from "@/lib/ui/notify";
import type { UploadImageResult } from "@/lib/storage/service-images";
import { compressToWebp } from "@/lib/ui/compress-image";

interface ImageUploadFieldProps {
    label: string;
    value: string | null;
    previewName: string;
    onChange: (url: string) => void;
    upload: (formData: FormData) => Promise<UploadImageResult>;
    maxDimension?: number;
}

/** Upload zdjęcia z pliku do Supabase Storage. */
export function ImageUploadField({ label, value, previewName, onChange, upload, maxDimension = 800 }: ImageUploadFieldProps) {
    const inputRef = useRef<HTMLInputElement>(null);
    const [isUploading, setIsUploading] = useState(false);

    const handleFile = async (file: File | undefined) => {
        if (!file) return;
        if (!file.type.startsWith("image/")) {
            notify.error("Wybierz plik graficzny (JPG, PNG, WebP).");
            return;
        }
        if (file.size > 10 * 1024 * 1024) {
            notify.error("Plik jest za duży (maks. 10 MB przed kompresją).");
            return;
        }
        setIsUploading(true);
        try {
            const blob = await compressToWebp(file, maxDimension);
            const formData = new FormData();
            formData.append("file", new File([blob], `${file.name.replace(/\.[^/.]+$/, "")}.webp`, { type: "image/webp" }));
            const res = await upload(formData);
            if (res.success && res.url) {
                onChange(res.url);
                notify.success("Zdjęcie wgrane.");
            } else {
                notify.error(res.error || "Nie udało się przesłać zdjęcia.");
            }
        } catch {
            notify.error("Nie udało się przetworzyć zdjęcia.");
        } finally {
            setIsUploading(false);
            if (inputRef.current) inputRef.current.value = "";
        }
    };

    return (
        <div>
            <span className="text-xs font-bold text-on-surface block mb-1">{label}</span>
            <div className="flex items-center gap-3">
                <Avatar src={value} name={previewName || "?"} size="lg" shape="rounded" />
                <input
                    ref={inputRef}
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    className="sr-only"
                    onChange={(e) => void handleFile(e.target.files?.[0])}
                    aria-label={label}
                />
                <button
                    type="button"
                    onClick={() => inputRef.current?.click()}
                    disabled={isUploading}
                    className="min-h-11 px-3.5 rounded-xl text-xs font-bold bg-surface-input hover:bg-surface-bright border border-surface-container-high text-on-surface flex items-center gap-2 cursor-pointer transition-colors disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                >
                    {isUploading ? (
                        <Loader2 className="w-4 h-4 animate-spin text-primary" aria-hidden />
                    ) : (
                        <Upload className="w-4 h-4 text-primary" aria-hidden />
                    )}
                    {isUploading ? "Przesyłanie…" : value ? "Zmień zdjęcie" : "Wgraj zdjęcie"}
                </button>
            </div>
        </div>
    );
}
