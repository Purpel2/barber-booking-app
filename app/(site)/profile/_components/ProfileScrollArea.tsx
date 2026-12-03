"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { usePathname } from "next/navigation";

interface ProfileScrollAreaProps {
    children: ReactNode;
    footer?: ReactNode;
}

/**
 * Obszar treści panelu klienta. Na lg+ to jedyny element, który się przewija (układ ma wysokość okna
 * pod NavBarem), więc boczny panel i nagłówek „Moje konto” nigdy nie wjeżdżają pod NavBar.
 * Layout trwa między podstronami profilu, dlatego po zmianie ścieżki przewijamy treść na górę ręcznie.
 */
export default function ProfileScrollArea({ children, footer }: ProfileScrollAreaProps) {
    const ref = useRef<HTMLDivElement>(null);
    const pathname = usePathname();

    useEffect(() => {
        ref.current?.scrollTo({ top: 0 });
    }, [pathname]);

    return (
        <div
            ref={ref}
            id="profile-content"
            tabIndex={-1}
            className="flex-1 min-w-0 w-full flex flex-col lg:h-full lg:overflow-y-auto lg:overscroll-contain custom-scrollbar focus:outline-none"
        >
            <div className="flex-1 py-8 md:py-10 px-6 sm:px-8 lg:px-12">{children}</div>
            {footer}
        </div>
    );
}
