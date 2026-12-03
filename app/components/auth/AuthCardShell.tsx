import { BrandName } from "@/lib/ui/BrandMark";
import Image from "next/image";
import type { ReactNode } from "react";

/** Wspólna rama ekranów uwierzytelniania (logowanie / odzyskiwanie hasła) — ten sam układ co /login. */
export function AuthCardShell({ title, subtitle, children }: { title: string; subtitle: string; children: ReactNode }) {
    return (
        <div className="bg-background text-on-background font-body relative flex-1 flex flex-col justify-center items-center w-full overflow-hidden">
            <div className="absolute inset-0 z-0 pointer-events-none">
                <div className="absolute inset-0 bg-linear-to-b from-background/40 via-background/80 to-background z-10"></div>
                <Image alt="" src="/images/login_bg.webp" fill priority sizes="100vw" className="object-cover filter grayscale brightness-[0.3]" />
            </div>
            <div className="relative z-20 w-full flex flex-col items-center justify-center px-4 py-8">
                <div className="w-full max-w-md flex flex-col items-center">
                    <header className="mb-8 text-center">
                        <p className="font-headline text-4xl md:text-5xl font-extrabold tracking-[0.3em] mb-2"><BrandName /></p>
                        <p className="font-label text-xs md:text-xs uppercase tracking-[0.2em] text-on-surface-variant">Barbershop</p>
                    </header>
                    <div className="w-full glass-panel rounded-xl p-8 md:p-10 shadow-[0_32px_64px_-12px_rgba(0,0,0,0.6)] border border-outline-variant/10">
                        <div className="mb-8">
                            <h1 className="font-headline text-2xl font-bold text-on-surface mb-2">{title}</h1>
                            <p className="text-on-surface-variant text-sm">{subtitle}</p>
                        </div>
                        {children}
                    </div>
                </div>
            </div>
        </div>
    );
}

export const authInputClass =
    "w-full min-h-11 bg-surface-container-highest border-none rounded-lg py-4 px-4 text-on-surface placeholder:text-outline/50 focus:ring-1 focus:ring-primary focus-visible:outline-none transition-all duration-300";
export const authLabelClass = "font-label text-xs uppercase tracking-widest text-on-surface-variant ml-1";
export const authSubmitClass =
    "w-full min-h-11 bg-primary hover:bg-surface-tint disabled:opacity-60 disabled:cursor-not-allowed text-on-primary font-headline font-bold py-4 rounded-lg shadow-lg shadow-primary/10 transition-all duration-300 active:scale-[0.98] cursor-pointer flex items-center justify-center gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background";
