/**
 * Pomiar czasu kroków silnika rezerwacji, włączany zmienną BOOKING_PERF_LOG=1.
 * Bez niej jedynym narzutem jest odczyt zmiennej. Wynik w logu: `[perf] etykieta 123 ms`.
 */
export async function timed<T>(label: string, fn: () => Promise<T>): Promise<T> {
    if (process.env.BOOKING_PERF_LOG !== "1") return fn();
    const t0 = performance.now();
    try {
        return await fn();
    } finally {
        console.info(`[perf] ${label} ${Math.round(performance.now() - t0)} ms`);
    }
}

/** Pamięć podręczna z czasem życia (per instancja serwera) — wyłącznie dla danych prezentacyjnych. */
export function ttlCache<T>(ttlMs: number, load: () => Promise<T>): { get: () => Promise<T>; clear: () => void } {
    let value: { at: number; data: Promise<T> } | null = null;
    return {
        get: () => {
            const now = Date.now();
            if (!value || now - value.at > ttlMs) {
                const data = load();
                value = { at: now, data };
                data.catch(() => {
                    value = null;
                });
            }
            return value.data;
        },
        clear: () => {
            value = null;
        },
    };
}
