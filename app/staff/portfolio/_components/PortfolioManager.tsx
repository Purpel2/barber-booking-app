"use client";

import { useRef, useState } from "react";
import Image from "next/image";
import { Camera, ImagePlus, Loader2, Trash2 } from "lucide-react";
import { notify } from "@/lib/ui/notify";
import { compressToWebp } from "@/lib/ui/compress-image";
import { StatusBadge } from "@/app/admin/_kit/ui/StatusBadge";
import { ConfirmDestructive } from "@/app/admin/_kit/ConfirmDestructive/ConfirmDestructive";
import { deleteMyPortfolioItemAction, uploadPortfolioPhotoAction, type MyPortfolioItem } from "../actions";
import { BTN_PRIMARY, BTN_SECONDARY, CARD, ICON_BTN } from "../../_lib/ui";

const MAX_DIMENSION = 1600;

/** Portfolio barbera: wgrywanie zdjęć (aparat lub plik), lista szkiców i opublikowanych, usuwanie. */
export function PortfolioManager({ initialItems }: { initialItems: MyPortfolioItem[] }) {
    const [items, setItems] = useState(initialItems);
    const [uploading, setUploading] = useState(false);
    const [toDelete, setToDelete] = useState<MyPortfolioItem | null>(null);
    const cameraRef = useRef<HTMLInputElement>(null);
    const fileRef = useRef<HTMLInputElement>(null);

    const handleFile = async (file: File | undefined) => {
        if (!file) return;
        if (!file.type.startsWith("image/")) return void notify.error("Wybierz plik graficzny.");
        if (file.size > 20 * 1024 * 1024) return void notify.error("Plik jest za duży (maks. 20 MB przed kompresją).");
        setUploading(true);
        try {
            const blob = await compressToWebp(file, MAX_DIMENSION);
            const fd = new FormData();
            fd.append("photo", new File([blob], `${file.name.replace(/\.[^/.]+$/, "") || "zdjecie"}.webp`, { type: "image/webp" }));
            const res = await uploadPortfolioPhotoAction(fd);
            if (res.error || !res.item) return void notify.error(res.error || "Nie udało się wgrać zdjęcia.");
            setItems((prev) => [res.item!, ...prev]);
            notify.success("Zdjęcie wysłane do publikacji.");
        } catch {
            notify.error("Nie udało się przetworzyć zdjęcia.");
        } finally {
            setUploading(false);
            if (cameraRef.current) cameraRef.current.value = "";
            if (fileRef.current) fileRef.current.value = "";
        }
    };

    const confirmDelete = async () => {
        const target = toDelete;
        setToDelete(null);
        if (!target) return;
        const res = await deleteMyPortfolioItemAction(target.id);
        if (res.error) return void notify.error(res.error);
        setItems((prev) => prev.filter((i) => i.id !== target.id));
        notify.success("Zdjęcie usunięte.");
    };

    const drafts = items.filter((i) => i.status === "DRAFT").length;

    return (
        <>
            <div className={`${CARD} p-4 flex flex-wrap items-center gap-3`}>
                <input ref={cameraRef} type="file" accept="image/*" capture="environment" className="sr-only" tabIndex={-1} aria-hidden="true" onChange={(e) => void handleFile(e.target.files?.[0])} />
                <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp,image/avif" className="sr-only" tabIndex={-1} aria-hidden="true" onChange={(e) => void handleFile(e.target.files?.[0])} />
                <button type="button" onClick={() => cameraRef.current?.click()} disabled={uploading} className={BTN_PRIMARY}>
                    {uploading ? <Loader2 className="w-5 h-5 animate-spin" aria-hidden /> : <Camera className="w-5 h-5" aria-hidden />}
                    {uploading ? "Wysyłanie…" : "Zrób zdjęcie"}
                </button>
                <button type="button" onClick={() => fileRef.current?.click()} disabled={uploading} className={BTN_SECONDARY}>
                    <ImagePlus className="w-5 h-5 text-primary" aria-hidden /> Wybierz z urządzenia
                </button>
                <p className="text-sm text-on-surface-variant" aria-live="polite">
                    {drafts > 0 ? `${drafts} ${drafts === 1 ? "zdjęcie czeka" : drafts < 5 ? "zdjęcia czekają" : "zdjęć czeka"} na publikację.` : "Wszystkie zdjęcia są rozpatrzone."}
                </p>
            </div>

            {items.length === 0 ? (
                <div className={`${CARD} p-8 text-center text-sm text-on-surface-variant`}>Nie masz jeszcze zdjęć w portfolio.</div>
            ) : (
                <ul className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3" aria-label="Moje zdjęcia">
                    {items.map((item) => (
                        <li key={item.id} className={`${CARD} overflow-hidden flex flex-col`} data-testid="my-portfolio-item">
                            <div className="relative aspect-3/4 bg-surface-container-low">
                                <Image src={item.imageUrl} alt="Praca w portfolio" fill sizes="(max-width: 640px) 50vw, 25vw" className="object-cover" />
                            </div>
                            <div className="p-2 flex items-center justify-between gap-2">
                                <StatusBadge tone={item.status === "PUBLISHED" ? "success" : "warning"} hideDot>
                                    {item.status === "PUBLISHED" ? "Opublikowane" : "Czeka na publikację"}
                                </StatusBadge>
                                <button type="button" onClick={() => setToDelete(item)} className={`${ICON_BTN} hover:text-danger-fg`} aria-label="Usuń zdjęcie">
                                    <Trash2 className="w-4 h-4" aria-hidden />
                                </button>
                            </div>
                        </li>
                    ))}
                </ul>
            )}

            <ConfirmDestructive
                isOpen={toDelete !== null}
                onClose={() => setToDelete(null)}
                onConfirm={confirmDelete}
                title="Usunąć zdjęcie?"
                description={toDelete?.status === "PUBLISHED" ? "Zdjęcie zniknie też ze strony /portfolio." : "Zdjęcie nie trafi do publikacji."}
                confirmButtonText="Usuń"
                isDestructive
            />
        </>
    );
}
