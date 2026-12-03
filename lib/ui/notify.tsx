"use client";

import React from "react";
import toast, { type Toast } from "react-hot-toast";
import { X } from "lucide-react";

export type NotifyType = "success" | "error" | "warning" | "info" | "loading";

export interface NotifyOptions {
  id?: string;
  title?: string;
  duration?: number;
  action?: React.ReactNode;
}

export const NOTIFY_DURATIONS: Record<NotifyType | "undo", number> = {
  success: 3000,
  info: 4000,
  warning: 5000,
  error: 6000,
  undo: 6000,
  loading: 30000,
};

const DOT: Record<NotifyType, string> = {
  success: "bg-success",
  info: "bg-primary",
  warning: "bg-warning",
  error: "bg-danger",
  loading: "bg-primary animate-pulse",
};

interface ToastCardProps {
  t: Toast;
  type: NotifyType;
  title?: string;
  message: React.ReactNode;
  action?: React.ReactNode;
}

function ToastCard({ t, type, title, message, action }: ToastCardProps) {
  const assertive = type === "error" || type === "warning";
  return (
    <div
      role={assertive ? "alert" : "status"}
      aria-live={assertive ? "assertive" : "polite"}
      className={`flex items-start gap-3 w-full sm:w-96 pl-4 pr-1 py-2 rounded-2xl bg-surface-container-low border border-outline-variant/30 shadow-2xl pointer-events-auto transition-all duration-200 ease-out ${t.visible ? "opacity-100 translate-y-0" : "opacity-0 translate-y-1"
        }`}
    >
      <span aria-hidden className={`mt-[1.15rem] w-2 h-2 rounded-full shrink-0 ${DOT[type]}`} />
      <div className="flex-1 min-w-0 py-2.5">
        {title && <p className="font-headline text-sm font-bold text-on-surface leading-tight mb-0.5">{title}</p>}
        <div className="text-sm text-on-surface-variant leading-snug wrap-break-word">{message}</div>
        {action && <div className="mt-2">{action}</div>}
      </div>
      <button
        type="button"
        onClick={() => toast.dismiss(t.id)}
        className="min-h-11 min-w-11 inline-flex items-center justify-center rounded-xl text-on-surface-variant hover:text-on-surface hover:bg-surface-container-high transition-colors cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        aria-label="Zamknij powiadomienie"
      >
        <X className="w-4 h-4" aria-hidden />
      </button>
    </div>
  );
}

/** Identyczne komunikaty tekstowe są scalane (ten sam id) zamiast mnożyć się na ekranie. */
function idFor(message: React.ReactNode, opts?: NotifyOptions): string | undefined {
  return opts?.id ?? (typeof message === "string" ? message : undefined);
}

function show(type: NotifyType, message: React.ReactNode, opts?: NotifyOptions): string {
  return toast.custom((t) => <ToastCard t={t} type={type} title={opts?.title} message={message} action={opts?.action} />, {
    id: idFor(message, opts),
    duration: opts?.duration ?? NOTIFY_DURATIONS[type],
  });
}

export const notify = {
  success: (message: React.ReactNode, opts?: NotifyOptions) => show("success", message, opts),
  error: (message: React.ReactNode, opts?: NotifyOptions) => show("error", message, opts),
  warning: (message: React.ReactNode, opts?: NotifyOptions) => show("warning", message, opts),
  info: (message: React.ReactNode, opts?: NotifyOptions) => show("info", message, opts),
  /** Ładowanie — zawsze z limitem; preferuj `notify.promise`, który zamyka toast niezależnie od wyniku. */
  loading: (message: React.ReactNode, opts?: NotifyOptions) => show("loading", message, opts),

  /** loading → success / error w jednym toaście; toast nigdy nie zostaje otwarty (także przy wyjątku / przekierowaniu). */
  async promise<T>(
    promiseFn: Promise<T>,
    msgs: { loading: string; success: string | ((data: T) => string); error: string | ((err: unknown) => string) },
    opts?: NotifyOptions
  ): Promise<T> {
    const toastId = notify.loading(msgs.loading, opts);
    try {
      const data = await promiseFn;
      notify.success(typeof msgs.success === "function" ? msgs.success(data) : msgs.success, { ...opts, id: toastId, duration: undefined });
      return data;
    } catch (err: unknown) {
      const errorMsg =
        typeof msgs.error === "function" ? msgs.error(err) : err instanceof Error && err.message ? err.message : msgs.error;
      notify.error(errorMsg, { ...opts, id: toastId, duration: undefined });
      throw err;
    }
  },

  /** Toast z przyciskiem cofnięcia (6 s). */
  undo(message: string, onUndo: () => void | Promise<void>, opts?: NotifyOptions): string {
    return toast.custom(
      (t) => (
        <ToastCard
          t={t}
          type="info"
          title={opts?.title}
          message={message}
          action={
            <button
              type="button"
              onClick={async () => {
                toast.dismiss(t.id);
                await onUndo();
              }}
              className="min-h-11 px-3 text-xs font-bold rounded-xl bg-primary/10 text-primary border border-primary/30 hover:bg-primary/20 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            >
              Cofnij
            </button>
          }
        />
      ),
      { id: opts?.id ?? message, duration: opts?.duration ?? NOTIFY_DURATIONS.undo }
    );
  },

  dismiss(toastId?: string): void {
    toast.dismiss(toastId);
  },

  remove(toastId?: string): void {
    toast.remove(toastId);
  },
};

export default notify;
