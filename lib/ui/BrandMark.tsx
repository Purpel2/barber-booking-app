import React, { useId } from "react";

const MARK_PATHS = [
    "M488.673,107.117v11.518L256,152.604l-232.673-33.97v-11.518c0-11.593,9.401-20.994,20.994-20.994 h423.358C479.272,86.123,488.673,95.523,488.673,107.117z",
    "M488.673,404.883v-11.518L256,359.396l-232.673,33.97v11.518c0,11.593,9.401,20.994,20.994,20.994 h423.358C479.272,425.877,488.673,416.477,488.673,404.883z",
    "M512,186.883v140.194h-44.846c-9.599,0-17.378,7.78-17.378,17.378 c0,9.599,7.779,17.378,17.378,17.378h21.519v32.512H23.327v-32.512h21.519c9.599,0,17.378-7.78,17.378-17.378 s-7.779-17.378-17.378-17.378H0V186.883h44.846c9.599,0,17.378-7.779,17.378-17.378c0-9.599-7.779-17.378-17.378-17.378H23.327 v-32.512h465.346v32.512h-21.519c-9.599,0-17.378,7.779-17.378,17.378c0,9.599,7.779,17.378,17.378,17.378L512,186.883L512,186.883z M450.091,280.738v-45.557c0-6.438-5.225-11.663-11.663-11.663c-6.438,0-11.663,5.225-11.663,11.663v11.115h-35.049 c-0.933,0-1.843,0.128-2.718,0.338c-4.129-8.094-12.538-13.646-22.242-13.646c-9.716,0-18.125,5.552-22.254,13.635 c-0.875-0.198-1.773-0.327-2.718-0.327h-46.712c-0.595,0-1.166,0.058-1.726,0.14c-4.922-15.956-19.781-27.549-37.346-27.549 s-32.424,11.593-37.346,27.549c-0.56-0.082-1.131-0.14-1.726,0.14h-46.712c-0.945,0-1.843,0.128-2.718,0.327 c-4.129-8.083-12.538-13.635-22.254-13.635c-9.704,0-18.113,5.552-22.242,13.635c-0.875-0.198-1.785-0.327-2.718-0.327H85.236 v-11.115c0-6.438-5.225-11.663-11.663-11.663s-11.663,5.225-11.663,11.663v45.557c0,6.438,5.225,11.663,11.663,11.663 s11.663-5.225,11.663-11.663v-11.115h35.049c0.933,0,1.843-0.128,2.718-0.327c4.129,8.083,12.538,13.635,22.242,13.635 c9.716,0,18.125-5.552,22.254-13.635c0.875,0.198,1.773,0.327,2.718,0.327h46.712c0.595,0,1.166-0.058,1.726,0.14 c4.922,15.956,19.781,27.549,37.346,27.549c17.565,0,32.424-11.593,37.346-27.549c0.56,0.082,1.131,0.14,1.726,0.14h46.712c0.945,0,1.843-0.128,2.718-0.327c4.129,8.083,12.538,13.635,22.254,13.635c9.704,0,18.113-5.552,22.242-13.646 c0.875,0.21,1.784,0.338,2.718,0.338h35.048v11.115c0,6.438,5.225,11.663,11.663,11.663 C444.865,292.401,450.091,287.176,450.091,280.738z"
];

const CHROME_STOPS: Array<[string, string]> = [
  ["0", "var(--color-chrome-dark)"],
  ["0.35", "var(--color-chrome-light)"],
  ["0.5", "var(--color-chrome-shine)"],
  ["0.65", "var(--color-chrome-mid)"],
  ["1", "var(--color-chrome-deep)"],
];

/**
 * Sam znak (ikona brzytwy). Domyślnie chrom (gradient SVG, id z useId — wiele ikon na stronie się nie gryzie);
 * `tone="mono"` = jednolity kolor z `currentColor` (np. na złotym tle).
 */
export function BrandMarkIcon({ className = "w-6 h-6", tone = "chrome" }: { className?: string; tone?: "chrome" | "mono" }) {
  const gradientId = `fc-chrome-${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;
  return (
    <svg className={className} viewBox="0 0 512 512" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" focusable="false">
      {tone === "chrome" && (
        <defs>
          <linearGradient id={gradientId} x1="0" y1="0" x2="1" y2="1">
            {CHROME_STOPS.map(([offset, color]) => (
              <stop key={offset} offset={offset} style={{ stopColor: color }} />
            ))}
          </linearGradient>
        </defs>
      )}
      <g fill={tone === "chrome" ? `url(#${gradientId})` : "currentColor"}>
        {MARK_PATHS.map((d, i) => (
          <path key={i} d={d} />
        ))}
      </g>
    </svg>
  );
}

export interface BrandMarkProps {
  variant?: "full" | "mark";
  caption?: React.ReactNode;
  className?: string;
}

/**
 * Nazwa marki w kolorach logotypu: „Fresh” biały, „Cut” złoty. Używaj zamiast tekstu „Fresh Cut” w nagłówkach
 * i logotypie (typografię — rozmiar, krój — nadaje rodzic przez `className`).
 */
export function BrandName({ className = "", shine = false }: { className?: string; shine?: boolean }) {
  return (
    <span className={`${shine ? "brand-shine " : ""}${className}`}>
      <span data-brand="fresh" className="text-brand-fresh">Fresh</span> <span data-brand="cut" className="text-brand-cut">Cut</span>
    </span>
  );
}

/** Logotyp marki, wspólny dla strony i panelu. */
export function BrandMark({ variant = "full", caption, className = "" }: BrandMarkProps) {
  if (variant === "mark") return <BrandMarkIcon className={`w-6 h-6 text-primary ${className}`} />;
  return (
    <span className={`inline-flex items-center gap-2.5 min-w-0 ${className}`}>
      <BrandMarkIcon className="w-6 h-6 text-primary shrink-0" />
      <span className="min-w-0">
        <BrandName className="block font-headline font-black tracking-tighter text-xl leading-none truncate" />
        {caption && <span className="block font-label text-xs text-on-surface-variant mt-1 truncate">{caption}</span>}
      </span>
    </span>
  );
}
