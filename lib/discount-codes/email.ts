import { describeDiscount, type DiscountCodeType } from "@/lib/discount-codes/core";

/** Treść e-maila z kodem dedykowanym (czysta funkcja — testowalna, escapowanie robi szablon). */
export function discountCodeEmailContent(input: {
    firstName: string;
    code: string;
    discountType: DiscountCodeType;
    value: number;
    validUntil: Date | null;
    salonName: string;
}): { subject: string; heading: string; intro: string; rows: [string, string][] } {
    const value =
        input.discountType === "PERCENTAGE" ? `${input.value}% rabatu na wizytę` : `${describeDiscount(input.discountType, input.value).replace("−", "")} rabatu na wizytę`;
    const until = input.validUntil
        ? new Intl.DateTimeFormat("pl-PL", { timeZone: "Europe/Warsaw", day: "numeric", month: "long", year: "numeric" }).format(input.validUntil)
        : "bezterminowo";
    const greeting = input.firstName.trim() ? `${input.firstName.trim()}, ` : "";
    return {
        subject: `Twój kod rabatowy w ${input.salonName}`,
        heading: "Kod rabatowy dla Ciebie",
        intro: `${greeting}przygotowaliśmy dla Ciebie kod rabatowy. Wpisz go w podsumowaniu rezerwacji online.`,
        rows: [
            ["Kod", input.code],
            ["Wartość", value],
            ["Ważny do", until],
            ["Użycie", "Jednorazowo, przy rezerwacji online. Nie łączy się z promocją na tę samą usługę."],
        ],
    };
}
