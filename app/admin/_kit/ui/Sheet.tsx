"use client";

import React, { useEffect, useId, useSyncExternalStore, useRef, useCallback } from "react";
import { createPortal } from "react-dom";
import { useScrollLock } from "@/lib/ui/scroll-lock";
import { X } from "lucide-react";

export type SheetSide = "right" | "bottom" | "left";
export type SheetSize = "sm" | "md" | "lg" | "xl" | "workspace" | "full";

export interface SheetProps {
    isOpen: boolean;
    onClose: () => void;
    side?: SheetSide;
    size?: SheetSize;
    title?: React.ReactNode;
    subtitle?: React.ReactNode;
    description?: React.ReactNode;
    icon?: React.ReactNode;
    children: React.ReactNode;
    footer?: React.ReactNode;
    closeOnClickOutside?: boolean;
    closeOnEsc?: boolean;
    showCloseButton?: boolean;
    className?: string;
    bodyClassName?: string;
}

const SIDE_CLASSES: Record<SheetSide, { container: string; panel: string }> = {
    right: {
        container: "items-stretch justify-end",
        panel: "h-full max-h-screen border-l border-surface-container-high rounded-l-2xl rounded-r-none animate-slideInRight",
    },
    left: {
        container: "items-stretch justify-start",
        panel: "h-full max-h-screen border-r border-surface-container-high rounded-r-2xl rounded-l-none animate-slideInLeft",
    },
    bottom: {
        container: "items-end justify-center",
        panel: "w-full max-h-[100dvh] border-t border-surface-container-high rounded-t-3xl rounded-b-none animate-slideInUp",
    },
};

const SIZE_CLASSES_SIDE: Record<SheetSize, string> = {
    sm: "w-full max-w-sm",
    md: "w-full max-w-md",
    lg: "w-full max-w-lg 2xl:max-w-xl 3xl:max-w-2xl",
    xl: "w-full max-w-xl 2xl:max-w-2xl 3xl:max-w-3xl 4xl:max-w-4xl",
    workspace: "w-full max-w-2xl 2xl:max-w-3xl 3xl:max-w-4xl 4xl:max-w-5xl",
    full: "w-full max-w-[min(96vw,100rem)]",
};

const subscribeToClient = () => () => {};
const getClientSnapshot = () => true;
const getServerSnapshot = () => false;

/**
 * Komponent bocznej szuflady lub dolnego panelu (Sheet / Drawer).
 * Używany w DetailDrawer, menu "Więcej" na mobile oraz zaawansowanych formularzach bocznych.
 */
export function Sheet({
    isOpen,
    onClose,
    side = "right",
    size = "xl",
    title,
    subtitle,
    description,
    icon,
    children,
    footer,
    closeOnClickOutside = true,
    closeOnEsc = true,
    showCloseButton = true,
    className = "",
    bodyClassName = "",
}: SheetProps) {
    const isClient = useSyncExternalStore(subscribeToClient, getClientSnapshot, getServerSnapshot);
    const titleId = useId();
    const descriptionId = useId();
    const sheetRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        if (!isOpen || !closeOnEsc) return;

        const handleKeyDown = (e: KeyboardEvent) => {
            if (e.key === "Escape") {
                e.stopPropagation();
                onClose();
            }
        };

        window.addEventListener("keydown", handleKeyDown);
        return () => window.removeEventListener("keydown", handleKeyDown);
    }, [isOpen, closeOnEsc, onClose]);

    useScrollLock(isOpen);

    const handleBackdropClick = useCallback(
        (e: React.MouseEvent<HTMLDivElement>) => {
            if (!closeOnClickOutside) return;
            if (e.target === e.currentTarget) {
                onClose();
            }
        },
        [closeOnClickOutside, onClose]
    );

    if (!isClient || !isOpen) return null;

    const sideConfig = SIDE_CLASSES[side];
    const sizeClass = side === "bottom" ? "w-full max-w-none" : SIZE_CLASSES_SIDE[size];

    const sheetContent = (
        <div
            className={`fixed inset-0 z-50 flex bg-modal-backdrop backdrop-blur-sm transition-opacity duration-200 animate-fadeIn ${sideConfig.container}`}
            onClick={handleBackdropClick}
            role="presentation"
        >
            <div
                ref={sheetRef}
                role="dialog"
                aria-modal="true"
                aria-labelledby={title ? titleId : undefined}
                aria-describedby={description || subtitle ? descriptionId : undefined}
                className={`@container bg-surface-container shadow-2xl flex flex-col text-on-surface overflow-hidden ${sideConfig.panel} ${sizeClass} ${className}`}
                onClick={(e) => e.stopPropagation()}
            >
                {side === "bottom" && (
                    <div className="flex items-center justify-center pt-2.5 pb-1 shrink-0 bg-surface-container cursor-grab">
                        <div className="w-12 h-1.5 rounded-full bg-surface-container-high" />
                    </div>
                )}

                {(title || subtitle || icon || showCloseButton) && (
                    <div className="flex items-start justify-between gap-3 px-6 py-4 border-b border-surface-container-high/70 bg-surface-container-low shrink-0">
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
                                        className="text-base font-bold text-on-surface tracking-tight truncate"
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
                                onClick={onClose}
                                className="min-h-11 min-w-11 inline-flex items-center justify-center rounded-xl text-on-surface-variant hover:text-on-surface hover:bg-surface-container-high transition-colors shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ml-auto"
                                aria-label="Zamknij panel"
                            >
                                <X className="w-5 h-5" />
                            </button>
                        )}
                    </div>
                )}

                <div
                    className={`custom-scrollbar flex-1 overflow-y-auto overscroll-contain px-6 py-5 text-on-surface ${bodyClassName}`}
                >
                    {children}
                </div>

                {footer && (
                    <div className="px-6 py-4 border-t border-surface-container-high/70 bg-surface-container-low shrink-0 pb-[max(1rem,env(safe-area-inset-bottom))]">
                        {footer}
                    </div>
                )}
            </div>
        </div>
    );

    return createPortal(sheetContent, document.body);
}

