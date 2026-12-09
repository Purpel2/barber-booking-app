"use client";

import { useState, useEffect } from "react";
import { AlertTriangle, Loader2 } from "lucide-react";
import { Modal } from "@/app/admin/_kit/ui/Modal";
import { btnDanger } from "@/lib/ui/buttons";

export interface ConfirmDestructiveProps {
  isOpen: boolean;
  onClose?: () => void;
  onCancel?: () => void;
  onConfirm: (reason?: string) => Promise<void> | void;
  title: string;
  description: string;
  confirmButtonText?: string;
  confirmLabel?: string;
  requireReason?: boolean;
  reasonPlaceholder?: string;
  isDestructive?: boolean;
}

/**
 * Okno potwierdzenia operacji nieodwracalnej z opcjonalnym albo wymaganym powodem.
 * Używane w panelu zamiast window.confirm i alert.
 */
export function ConfirmDestructive({
  isOpen,
  onClose,
  onCancel,
  onConfirm,
  title,
  description,
  confirmButtonText,
  confirmLabel,
  requireReason = false,
  reasonPlaceholder = "Krótko: dlaczego",
  isDestructive = true,
}: ConfirmDestructiveProps) {
  const [reason, setReason] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleClose = onClose ?? onCancel ?? (() => {});
  const buttonLabel = confirmLabel ?? confirmButtonText ?? "Potwierdź i usuń";

  useEffect(() => {
    if (isOpen) {
      setReason("");
      setError(null);
    }
  }, [isOpen]);

  const handleConfirmClick = async () => {
    if (requireReason && !reason.trim()) {
      setError("Podanie powodu jest wymagane dla tej operacji.");
      return;
    }

    try {
      setIsSubmitting(true);
      setError(null);
      await Promise.resolve(onConfirm(reason.trim() || undefined));
      handleClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Wystąpił błąd podczas wykonywania operacji.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const headerIcon = (
    <div
      className={`p-1.5 rounded-lg ${
        isDestructive
          ? "bg-danger-bg text-danger-fg border border-danger-border"
          : "bg-warning-bg text-warning-fg border border-warning-border"
      }`}
    >
      <AlertTriangle className="w-5 h-5" />
    </div>
  );

  const footerActions = (
    <div className="flex items-center justify-end gap-2.5 w-full">
      <button
        type="button"
        onClick={handleClose}
        disabled={isSubmitting}
        className="min-h-11 px-4 text-xs font-medium text-on-surface-variant hover:text-on-surface bg-surface-input hover:bg-surface-bright border border-surface-container-high rounded-lg transition-colors cursor-pointer"
      >
        Anuluj
      </button>

      <button
        type="button"
        onClick={handleConfirmClick}
        disabled={isSubmitting}
        className={
          isDestructive
            ? btnDanger()
            : "min-h-11 flex items-center gap-1.5 px-4 text-xs font-semibold rounded-xl transition-colors disabled:opacity-50 cursor-pointer bg-primary hover:bg-primary-hover active:scale-[0.98] text-on-primary"
        }
      >
        {isSubmitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
        <span>{buttonLabel}</span>
      </button>
    </div>
  );

  return (
    <Modal
      isOpen={isOpen}
      onClose={handleClose}
      title={title}
      icon={headerIcon}
      footer={footerActions}
      size="sm"
      accentBorder={isDestructive ? "danger" : "warning"}
      closeOnClickOutside={!isSubmitting}
      closeOnEsc={!isSubmitting}
    >
      <div className="space-y-4 text-sm">
        <p className="text-on-surface-variant leading-relaxed">{description}</p>

        {error && (
          <div className="p-3 bg-danger-bg border border-danger-border rounded-lg text-danger-fg">
            {error}
          </div>
        )}

        {requireReason && (
          <div>
            <label htmlFor="confirm-reason" className="block text-on-surface-variant font-medium mb-1">
              Powód <span className="text-danger">*</span>
            </label>
            <textarea
              id="confirm-reason"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder={reasonPlaceholder}
              rows={3}
              className="w-full bg-surface-input border border-surface-container-high rounded-xl px-3 py-2 text-sm text-on-surface placeholder:text-on-surface-variant/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-danger transition-colors resize-none"
            />
          </div>
        )}
      </div>
    </Modal>
  );
}
