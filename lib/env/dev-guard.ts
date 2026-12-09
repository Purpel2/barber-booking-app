/**
 * Jedyne źródło prawdy dla narzędzi deweloperskich (generator danych, katalog UI).
 * Ścisłe porównanie: `test`, `production` oraz brak zmiennej = środowisko NIE-deweloperskie.
 */
export function isDevEnvironment(): boolean {
    return process.env.NODE_ENV === "development";
}

export class DevOnlyError extends Error {
    constructor() {
        super("Ta operacja jest dostępna wyłącznie w środowisku deweloperskim.");
        this.name = "DevOnlyError";
    }
}

/**
 * Rzuca DevOnlyError poza środowiskiem deweloperskim.
 * Wywoływać PIERWSZĄ instrukcją każdej akcji serwerowej narzędzi dev – Server Actions są
 * publicznymi endpointami POST i można je wywołać z pominięciem strony i nawigacji.
 */
export function assertDevEnvironment(): void {
    if (!isDevEnvironment()) {
        throw new DevOnlyError();
    }
}
