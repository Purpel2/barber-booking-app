"use client";

import React, { useEffect } from "react";
import toast, { useToaster } from "react-hot-toast";

export const MAX_VISIBLE_TOASTS = 3;

const TOASTER_POSITION = [
  "fixed z-[9999] pointer-events-none flex gap-2",
  "inset-x-4 bottom-[calc(5.5rem+env(safe-area-inset-bottom))] flex-col-reverse items-center",
  "sm:inset-x-auto sm:bottom-auto sm:right-[max(1.25rem,env(safe-area-inset-right))] sm:top-[max(5.5rem,env(safe-area-inset-top))] sm:flex-col sm:items-end",
].join(" ");

/** Kontener powiadomień toast aplikacji z limitem jednocześnie widocznych. */
export function AppToaster() {
  const { toasts, handlers } = useToaster();
  const { startPause, endPause } = handlers;
  const visible = toasts.filter((t) => t.visible);

  useEffect(() => {
    if (visible.length <= MAX_VISIBLE_TOASTS) return;
    for (const t of visible.slice(MAX_VISIBLE_TOASTS)) toast.dismiss(t.id);
  }, [visible]);

  const onPointerEnter = (e: React.PointerEvent) => {
    if (e.pointerType === "mouse") startPause();
  };
  const onPointerLeave = (e: React.PointerEvent) => {
    if (e.pointerType === "mouse") endPause();
  };

  return (
    <div
      role="region"
      aria-label="Powiadomienia"
      className={TOASTER_POSITION}
      onPointerEnter={onPointerEnter}
      onPointerLeave={onPointerLeave}
    >
      {toasts.map((t) => (
        <div key={t.id} className="w-full sm:w-auto flex justify-center sm:justify-end">
          {typeof t.message === "function" ? t.message(t) : t.message}
        </div>
      ))}
    </div>
  );
}

export default AppToaster;
