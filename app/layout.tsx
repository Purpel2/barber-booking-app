import type { Metadata } from "next";
import { Inter, Epilogue } from "next/font/google";
import "./globals.css";
import { AppToaster } from "@/lib/ui/AppToaster";

const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
  display: "swap",
});

const epilogue = Epilogue({
  variable: "--font-epilogue",
  subsets: ["latin"],
  display: "swap",
});

export const metadata: Metadata = {
  title: {
    default: "Fresh Cut",
    template: "%s | Fresh Cut",
  },
  description: "Strzyżenie, broda i golenie brzytwą. Sprawdź wolne terminy i umów wizytę online.",
};

/**
 * Główny layout: dokument HTML, czcionki, style globalne i kontener powiadomień toast.
 * Strona publiczna, panel admina i stanowisko barbera mają własne layouty.
 */
export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="pl"
      suppressHydrationWarning
      className={`${inter.variable} ${epilogue.variable} h-full antialiased dark`}
    >
      <body className="min-h-full flex flex-col" suppressHydrationWarning>
        <AppToaster />
        {children}
      </body>
    </html>
  );
}
