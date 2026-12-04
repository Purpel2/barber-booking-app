"use client";

import { useRef, useSyncExternalStore } from "react";
import Image from "next/image";
import Link from "next/link";
import { BarberInitial } from "@/lib/ui/BarberInitial";
import { motion, useScroll, useTransform, useSpring } from "motion/react";

interface BarberScrollCardsProps {
  barbers: { id: string; slug: string; name: string; role: string | null; bio: string | null; imageUrl: string | null }[];
}

const emptySubscribe = () => () => {};

/**
 * Karty barberów na stronie głównej, wsuwane z lewej i prawej strony w rytm przewijania.
 * @param props - Aktywni barberzy.
 * @returns Siatka kart barberów albo komunikat, gdy zespołu jeszcze nie ma.
 */
export default function BarberScrollCards({ barbers }: BarberScrollCardsProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mounted = useSyncExternalStore(emptySubscribe, () => true, () => false);

  const { scrollYProgress } = useScroll({
    target: containerRef,
    offset: ["start 95%", "center 55%"],
  });

  const smoothProgress = useSpring(scrollYProgress, {
    stiffness: 90,
    damping: 25,
    restDelta: 0.001,
  });

  const leftX = useTransform(smoothProgress, [0, 1], ["-45%", "0%"]);
  const rightX = useTransform(smoothProgress, [0, 1], ["45%", "0%"]);
  const cardOpacity = useTransform(smoothProgress, [0, 0.6], [0.2, 1]);

  if (!barbers || barbers.length === 0) {
    return (
      <div className="col-span-1 md:col-span-2 text-center text-on-surface-variant text-sm italic py-12">
        Zespół przedstawimy tu wkrótce.
      </div>
    );
  }

  return (
    <div ref={containerRef} className="px-8 md:px-20 grid grid-cols-1 md:grid-cols-2 gap-8">
      {barbers.map((barber, index) => {
        const isLeft = index % 2 === 0;

        return (
          <motion.div
            key={barber.id}
            style={
              mounted
                ? {
                    x: isLeft ? leftX : rightX,
                    opacity: cardOpacity,
                  }
                : undefined
            }
            className="group relative bg-surface-container overflow-hidden rounded-xl border border-outline-variant/10 will-change-transform"
          >
            <div className="relative aspect-4/3 overflow-hidden bg-surface-container-high">
              {barber.imageUrl ? (
                <Image
                  src={barber.imageUrl}
                  alt={`Barber ${barber.name}`}
                  fill
                  quality={85}
                  sizes="(max-width: 767px) calc(100vw - 4rem), calc(50vw - 6rem)"
                  className="object-cover object-top origin-top transition-transform duration-500 group-hover:scale-105"
                />
              ) : (
                <BarberInitial name={barber.name} className="text-8xl md:text-9xl" />
              )}
            </div>
            <div className="p-8">
              <div className="flex justify-between items-start mb-4">
                <div>
                  <h3 className="font-headline text-2xl font-bold">{barber.name}</h3>
                  <p className="text-primary font-label text-xs tracking-widest uppercase mt-1">{barber.role}</p>
                </div>
              </div>
              <p className="text-on-surface-variant mb-6 text-sm leading-relaxed">{barber.bio}</p>
              <Link
                href={`/portfolio?barber=${encodeURIComponent(barber.slug)}`}
                className="block w-full text-center py-3 rounded-lg border border-primary/20 text-primary font-headline font-bold text-xs tracking-widest hover:bg-primary hover:text-on-primary transition-all"
              >
                ZOBACZ PORTFOLIO
              </Link>
            </div>
          </motion.div>
        );
      })}
    </div>
  );
}
