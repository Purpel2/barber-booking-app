"use client";

import { useState, useTransition } from "react";
import { Star, Loader2 } from "lucide-react";
import { Modal } from "@/lib/ui/Modal";
import { submitReviewAction } from "@/app/(site)/profile/appointments/actions";

interface ReviewModalProps {
    reservationId: string;
    serviceNames: string;
    barberName: string;
    onClose: () => void;
    onSuccess: (reservationId: string) => void;
}

/**
 *  Komponent ReviewModal renderuje modalne okno umożliwiające użytkownikowi wystawienie opinii o wizycie w salonie.
 *  Użytkownik może wybrać ocenę w skali od 1 do 5 gwiazdek oraz opcjonalnie dodać komentarz.
 *  Po wysłaniu opinii, komponent wywołuje funkcję onSuccess, aby zaktualizować stan wizyty w liście rezerwacji.
 *  W przypadku błędów podczas wysyłania opinii, wyświetlany jest komunikat o błędzie.
 */
export default function ReviewModal({
    reservationId,
    serviceNames,
    barberName,
    onClose,
    onSuccess,
}: ReviewModalProps) {
    const [rating, setRating] = useState<number>(0);
    const [hoverRating, setHoverRating] = useState<number>(0);
    const [comment, setComment] = useState<string>("");
    const [errorMessage, setErrorMessage] = useState<string | null>(null);
    const [isPending, startTransition] = useTransition();

    const currentDisplayRating = hoverRating || rating;

    const handleSubmit = (e: React.FormEvent) => {
        e.preventDefault();
        if (rating === 0) {
            setErrorMessage("Wybierz ocenę od 1 do 5 gwiazdek.");
            return;
        }
        setErrorMessage(null);

        startTransition(async () => {
            const res = await submitReviewAction({
                reservationId,
                rating,
                comment,
            });

            if (res.success) {
                onSuccess(reservationId);
                onClose();
            } else {
                setErrorMessage(res.error || "Wystąpił błąd podczas zapisu opinii.");
            }
        });
    };

    const footer = (
        <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-end gap-2 w-full">
            <button
                type="button"
                onClick={onClose}
                disabled={isPending}
                className="min-h-11 px-4 rounded-xl text-xs font-bold text-on-surface-variant hover:text-on-surface hover:bg-surface-container-high transition-colors cursor-pointer disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            >
                Anuluj
            </button>
            <button
                type="submit"
                form="review-form"
                disabled={isPending}
                className="min-h-11 inline-flex items-center justify-center gap-2 px-5 rounded-xl bg-primary hover:bg-primary-hover active:scale-[0.98] text-on-primary text-sm font-bold transition-colors disabled:opacity-50 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background"
            >
                {isPending && <Loader2 className="w-4 h-4 animate-spin" aria-hidden />}
                <span>Wystaw opinię</span>
            </button>
        </div>
    );

    return (
        <Modal
            isOpen
            onClose={onClose}
            title="Jak oceniasz wizytę?"
            subtitle={
                <>
                    {serviceNames} · <span className="text-on-surface font-medium">{barberName}</span>
                </>
            }
            icon={<Star className="w-5 h-5 text-primary" aria-hidden />}
            footer={footer}
            size="sm"
            closeOnClickOutside={!isPending}
            closeOnEsc={!isPending}
        >
            <form id="review-form" onSubmit={handleSubmit} className="space-y-4">
                {errorMessage && (
                    <p role="alert" className="p-3 text-xs bg-danger-bg border border-danger-border text-danger-fg rounded-xl">
                        {errorMessage}
                    </p>
                )}

                <fieldset className="flex flex-col items-center py-2 space-y-2 select-none">
                    <legend className="sr-only">Ocena od 1 do 5 gwiazdek</legend>
                    <div className="flex items-center justify-center gap-1 sm:gap-2" onMouseLeave={() => setHoverRating(0)}>
                        {[1, 2, 3, 4, 5].map((star) => {
                            const isFilled = currentDisplayRating >= star;
                            return (
                                <button
                                    key={star}
                                    type="button"
                                    aria-label={`${star} z 5`}
                                    aria-pressed={rating === star}
                                    onMouseEnter={() => {
                                        if (hoverRating !== star) setHoverRating(star);
                                    }}
                                    onClick={() => setRating(star)}
                                    className="min-h-11 min-w-11 inline-flex items-center justify-center rounded-xl focus:outline-none focus-visible:ring-2 focus-visible:ring-primary cursor-pointer"
                                >
                                    <Star className={`w-8 h-8 transition-colors duration-150 ${isFilled ? "fill-primary text-primary" : "text-on-surface-variant/40"}`} aria-hidden />
                                </button>
                            );
                        })}
                    </div>
                    <span className="text-xs font-bold tracking-wider uppercase min-h-4 text-on-surface-variant text-center" aria-live="polite">
                        {currentDisplayRating === 5 && "Wspaniale"}
                        {currentDisplayRating === 4 && "Dobrze"}
                        {currentDisplayRating === 3 && "W porządku"}
                        {currentDisplayRating === 2 && "Mogło być lepiej"}
                        {currentDisplayRating === 1 && "Niezadowolony"}
                        {currentDisplayRating === 0 && "Dotknij gwiazdki, aby ocenić"}
                    </span>
                </fieldset>

                <div>
                    <label htmlFor="review-comment" className="block text-xs uppercase font-bold tracking-widest text-on-surface-variant mb-1.5">
                        Twój komentarz (opcjonalnie)
                    </label>
                    <textarea
                        id="review-comment"
                        value={comment}
                        onChange={(e) => setComment(e.target.value)}
                        placeholder="Napisz kilka słów o precyzji strzyżenia, atmosferze..."
                        rows={3}
                        maxLength={500}
                        className="w-full bg-surface-input border border-surface-container-high rounded-xl p-3 text-base sm:text-sm text-on-surface placeholder:text-on-surface-variant/60 focus:outline-none focus:border-primary resize-none"
                    />
                </div>
            </form>
        </Modal>
    );
}
