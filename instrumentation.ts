/**
 * Hook startowy Next.js, uruchamiany raz przy starcie serwera.
 * Waliduje konfigurację środowiska tylko w runtime Node.
 */
export async function register() {
    if (process.env.NEXT_RUNTIME === "nodejs") {
        const { assertEnvironment } = await import("./lib/env/required");
        assertEnvironment();
    }
}
