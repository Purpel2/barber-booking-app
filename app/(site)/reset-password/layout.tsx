import type { ReactNode } from "react";

export const metadata = { title: "Nowe hasło" };

/** Tytuł karty dla strony klienckiej („use client” nie może eksportować metadata). */
export default function Layout({ children }: { children: ReactNode }) {
    return children;
}
