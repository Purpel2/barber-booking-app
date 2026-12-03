import React from "react";

export interface SectionHeaderProps {
  title: React.ReactNode;
  eyebrow?: React.ReactNode;
  description?: React.ReactNode;
  actions?: React.ReactNode;
  as?: "h2" | "h3";
  id?: string;
  className?: string;
}

/** Nagłówek sekcji lub karty: etykieta i tytuł font-headline. */
export function SectionHeader({ title, eyebrow, description, actions, as: Tag = "h2", id, className = "" }: SectionHeaderProps) {
  return (
    <div className={`flex flex-wrap items-start justify-between gap-3 min-w-0 ${className}`}>
      <div className="min-w-0">
        {eyebrow && <p className="font-label text-xs uppercase tracking-[0.2em] text-primary mb-1">{eyebrow}</p>}
        <Tag id={id} className={`font-headline font-bold tracking-tight text-on-surface ${Tag === "h2" ? "text-lg" : "text-base"}`}>
          {title}
        </Tag>
        {description && <p className="text-xs text-on-surface-variant mt-1">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2 min-w-0">{actions}</div>}
    </div>
  );
}
