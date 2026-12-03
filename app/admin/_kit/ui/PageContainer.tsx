import React from "react";

export interface PageContainerProps extends React.HTMLAttributes<HTMLDivElement> {
    width?: "narrow" | "default" | "wide" | "full";
    children: React.ReactNode;
    className?: string;
    as?: "div" | "main" | "section";
}

const widthClasses = {
    narrow: "max-w-4xl mx-auto",
    default: "max-w-6xl 3xl:max-w-7xl mx-auto",
    wide: "max-w-[100rem] 4xl:max-w-[125rem] mx-auto",
    full: "w-full mx-auto",
};

/**
 * Komponent PageContainer zarządza szerokością treści na dużych ekranach (1080p, 1440p, Ultrawide 21:9).
 * Zapobiega nadmiernemu rozciąganiu widoków i zapewnia spójne, adaptacyjne marginesy.
 */
export function PageContainer({
    width = "wide",
    children,
    className = "",
    as: Component = "div",
    ...props
}: PageContainerProps) {
    return (
        <Component
            className={`w-full ${widthClasses[width]} px-4 sm:px-6 lg:px-8 3xl:px-12 ${className}`}
            {...props}
        >
            {children}
        </Component>
    );
}
