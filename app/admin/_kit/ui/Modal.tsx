"use client";

import React, { useEffect, useId, useSyncExternalStore, useRef, useCallback, useState } from "react";
import { createPortal } from "react-dom";
import { useScrollLock } from "@/lib/ui/scroll-lock";
import { AlertTriangle, X } from "lucide-react";
import { modalCloseDecision, type ModalCloseSource } from "@/lib/ui/modal-guard";

export type ModalSize = "sm" | "md" | "lg" | "xl" | "workspace" | "full";

export interface ModalProps {
    isOpen: boolean;
    onClose: () => void;
    title?: React.ReactNode;
    subtitle?: React.ReactNode;
    description?: React.ReactNode;
    icon?: React.ReactNode;
    children: React.ReactNode;
    footer?: React.ReactNode;
    size?: ModalSize;
    variant?: "auto" | "dialog" | "sheet";
    closeOnClickOutside?: boolean;
    closeOnEsc?: boolean;
    showCloseButton?: boolean;
    className?: string;
    bodyClassName?: string;
    accentBorder?: "default" | "danger" | "warning" | "primary";
    guardUnsavedChanges?: boolean;
    isDirty?: boolean;
}

const SIZE_CLASSES: Record<ModalSize, string> = {
    sm: "md:max-w-md",
    md: "md:max-w-md 2xl:max-w-lg",
    lg: "md:max-w-lg 2xl:max-w-3xl 3xl:max-w-4xl 4xl:max-w-5xl",
    xl: "md:max-w-2xl 2xl:max-w-4xl 3xl:max-w-5xl 4xl:max-w-6xl",
    workspace: "md:max-w-4xl 2xl:max-w-5xl 3xl:max-w-6xl 4xl:max-w-7xl",
    full: "md:max-w-[min(96vw,120rem)]",
};

const BORDER_ACCENT_CLASSES = {
    default: "border-surface-container-high",
    danger: "border-danger-border",
    warning: "border-warning-border",
    primary: "border-primary/50",
};

const subscribeToClient = () => () => {};
const getClientSnapshot = () => true;
const getServerSnapshot = () => false;

/**
 * Główny, uniwersalny komponent okna modalnego / dolnego arkusza (Modal / Sheet).
 * Spełnia Universal Modal Standard:
 * - Na mobile (<md): pełna szerokość, responsywny bottom sheet z uchwytem i sticky belkami.
 * - Na desktopie (≥md): wyśrodkowany, elegancki dialog ze skalą rozmiarów sm..workspace.
 * - Kontener @container pozwalający formularzom wewnątrz na responsywność wielokolumnową.
 * - Blokada przewijania tła (scroll lock), obsługa Esc, dostępność aria-*.
 */
export function Modal({
    isOpen,
    onClose,
    title,
    subtitle,
    description,
    icon,
    children,
    footer,
    size = "md",
    variant = "auto",
    closeOnClickOutside = true,
    closeOnEsc = true,
    showCloseButton = true,
    className = "",
    bodyClassName = "",
    accentBorder = "default",
    guardUnsavedChanges = false,
    isDirty,
}: ModalProps) {
    const isClient = useSyncExternalStore(subscribeToClient, getClientSnapshot, getServerSnapshot);
    const titleId = useId();
    const descriptionId = useId();
    const modalRef = useRef<HTMLDivElement>(null);
    const keepEditingRef = useRef<HTMLButtonElement>(null);

    const [touched, setTouched] = useState(false);
    const [confirmingDiscard, setConfirmingDiscard] = useState(false);
    const [wasOpen, setWasOpen] = useState(isOpen);
    if (wasOpen !== isOpen) {
        setWasOpen(isOpen);
        setTouched(false);
        setConfirmingDiscard(false);
    }
    const dirty = guardUnsavedChanges && (isDirty ?? touched);

    const requestClose = useCallback(
        (source: ModalCloseSource) => {
            const decision = modalCloseDecision({ source, dirty, closeOnClickOutside, closeOnEsc });
            if (decision === "close") onClose();
            else if (decision === "confirm") setConfirmingDiscard(true);
        },
        [dirty, closeOnClickOutside, closeOnEsc, onClose]
    );

    useEffect(() => {
        if (!isOpen) return;

        const handleKeyDown = (e: KeyboardEvent) => {
            if (e.key !== "Escape") return;
            e.stopPropagation();
            if (confirmingDiscard) setConfirmingDiscard(false);
            else requestClose("escape");
        };

        window.addEventListener("keydown", handleKeyDown);
        return () => window.removeEventListener("keydown", handleKeyDown);
    }, [isOpen, confirmingDiscard, requestClose]);

    useEffect(() => {
        if (confirmingDiscard) keepEditingRef.current?.focus();
    }, [confirmingDiscard]);

    useScrollLock(isOpen);

    const handleBackdropClick = useCallback(
        (e: React.MouseEvent<HTMLDivElement>) => {
            if (e.target === e.currentTarget) requestClose("backdrop");
        },
        [requestClose]
    );

    const markTouched = guardUnsavedChanges && !touched ? () => setTouched(true) : undefined;

    if (!isClient || !isOpen) return null;

    const isAuto = variant === "auto";
    const isSheet = variant === "sheet";

    const overlayPositionClasses = isSheet
        ? "items-end justify-center p-0"
        : isAuto
          ? "items-end md:items-center justify-center p-0 md:p-4"
          : "items-center justify-center p-4";

    const panelShapeClasses = isSheet
        ? "w-full max-h-[100dvh] rounded-t-3xl rounded-b-none border-t border-x-0 border-b-0"
        : isAuto
          ? "w-full max-h-[100dvh] md:max-h-[min(90dvh,70rem)] rounded-t-3xl md:rounded-2xl rounded-b-none md:rounded-b-2xl border-t md:border"
          : "w-full max-h-[min(90dvh,70rem)] rounded-2xl border";

    const effectiveBorderClass = BORDER_ACCENT_CLASSES[accentBorder] || BORDER_ACCENT_CLASSES.default;
    const effectiveSizeClass = SIZE_CLASSES[size] || SIZE_CLASSES.md;

    const modalContent = (
        <div
            className={`fixed inset-0 z-50 flex bg-modal-backdrop backdrop-blur-sm transition-opacity duration-200 animate-fadeIn ${overlayPositionClasses}`}
            onClick={handleBackdropClick}
            role="presentation"
        >
            <div
                ref={modalRef}
                role="dialog"
                aria-modal="true"
                aria-labelledby={title ? titleId : undefined}
                aria-describedby={description || subtitle ? descriptionId : undefined}
                className={`@container relative bg-surface-container shadow-2xl flex flex-col overflow-hidden text-on-surface ${effectiveBorderClass} ${panelShapeClasses} ${effectiveSizeClass} ${className}`}
                onClick={(e) => e.stopPropagation()}
                onInputCapture={markTouched}
                onChangeCapture={markTouched}
            >
                {(isSheet || isAuto) && (
                    <div className="md:hidden flex items-center justify-center pt-2.5 pb-1 shrink-0 bg-surface-container cursor-grab">
                        <div className="w-12 h-1.5 rounded-full bg-surface-container-high" />
                    </div>
                )}

                {(title || subtitle || icon || showCloseButton) && (
                    <div className="flex items-start justify-between gap-3 px-5 py-4 border-b border-surface-container-high/70 bg-surface-container shrink-0">
                        <div className="flex items-start gap-3 min-w-0">
                            {icon && (
                                <div className="p-2 rounded-xl bg-surface-container-high shrink-0 text-primary">
                                    {icon}
                                </div>
                            )}
                            <div className="min-w-0">
                                {title && (
                                    <h2
                                        id={titleId}
                                        className="text-base font-semibold text-on-surface tracking-tight truncate"
                                    >
                                        {title}
                                    </h2>
                                )}
                                {(subtitle || description) && (
                                    <p
                                        id={descriptionId}
                                        className="text-xs text-on-surface-variant mt-0.5 line-clamp-2"
                                    >
                                        {subtitle || description}
                                    </p>
                                )}
                            </div>
                        </div>

                        {showCloseButton && (
                            <button
                                type="button"
                                onClick={() => requestClose("close-button")}
                                className="min-h-11 min-w-11 inline-flex items-center justify-center rounded-xl text-on-surface-variant hover:text-on-surface hover:bg-surface-container-high transition-colors shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ml-auto"
                                aria-label="Zamknij okno dialogowe"
                            >
                                <X className="w-5 h-5" />
                            </button>
                        )}
                    </div>
                )}

                <div
                    className={`custom-scrollbar flex-1 overflow-y-auto overscroll-contain px-5 py-5 text-on-surface ${bodyClassName}`}
                >
                    {children}
                </div>

                {footer && (
                    <div className="px-5 py-4 border-t border-surface-container-high/70 bg-surface-container shrink-0 pb-[max(1rem,env(safe-area-inset-bottom))]">
                        {footer}
                    </div>
                )}

                {confirmingDiscard && (
                    <div className="absolute inset-0 z-10 flex items-center justify-center bg-modal-backdrop p-4">
                        <div
                            role="alertdialog"
                            aria-modal="true"
                            aria-labelledby={`${titleId}-discard`}
                            className="w-full max-w-sm rounded-2xl border border-warning-border bg-surface-container p-5 shadow-2xl space-y-4"
                        >
                            <p id={`${titleId}-discard`} className="flex items-start gap-2 text-sm font-bold text-on-surface">
                                <AlertTriangle className="w-5 h-5 text-warning shrink-0" aria-hidden />
                                Odrzucić niezapisane zmiany?
                            </p>
                            <p className="text-xs text-on-surface-variant">Wpisane dane zostaną utracone.</p>
                            <div className="flex flex-wrap justify-end gap-2">
                                <button
                                    ref={keepEditingRef}
                                    type="button"
                                    onClick={() => setConfirmingDiscard(false)}
                                    className="inline-flex min-h-11 px-4 rounded-xl text-xs font-bold bg-primary hover:bg-primary-hover active:scale-[0.98] text-on-primary cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-surface-container transition-colors items-center justify-center"
                                >
                                    Wróć do edycji
                                </button>
                                <button
                                    type="button"
                                    onClick={() => {
                                        setConfirmingDiscard(false);
                                        onClose();
                                    }}
                                    className="min-h-11 px-4 rounded-xl text-xs font-bold bg-surface-input border border-danger-border text-danger-fg hover:bg-danger-bg cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                                >
                                    Odrzuć zmiany
                                </button>
                            </div>
                        </div>
                    </div>
                )}
            </div>
        </div>
    );

    return createPortal(modalContent, document.body);
}

