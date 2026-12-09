/**
 * Czy wizytę w trakcie można zakończyć jednym dotknięciem: usługi opłacone online albo pokryte w całości z pakietu VIP.
 * Ostateczną kwotę do dopłaty (np. po zmianie usług) sprawdza serwer przy rozliczeniu.
 * @param a - Kwota wizyty i stan płatności.
 */
export function canQuickFinish(a: { totalPrice: number; paymentMethod: string; paymentStatus: string }): boolean {
    return a.totalPrice <= 0 || (a.paymentMethod === "ONLINE" && a.paymentStatus === "PAID");
}
