/**
 * Hook startowy Next.js, uruchamiany raz przy starcie serwera.
 * Ustawia strefę czasową procesu na Europe/Warsaw i waliduje konfigurację środowiska tylko w runtime Node.
 */
export async function register() {
    if (process.env.NEXT_RUNTIME === "nodejs") {
        process.env.TZ = "Europe/Warsaw";
        const { assertEnvironment } = await import("./lib/env/required");
        assertEnvironment();
    }
}
