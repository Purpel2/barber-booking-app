import type { ReactNode } from "react";

export const metadata = { title: "Załóż konto" };

/** Tytuł karty dla strony klienckiej („use client” nie może eksportować metadata). */
export default function Layout({ children }: { children: ReactNode }) {
    return children;
}
