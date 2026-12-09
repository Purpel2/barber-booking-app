import { applyDiscountCodeToQuote, type BookingQuote, type CodeQuoteResult } from "@/lib/pricing/booking-quote";
import { describeDiscount, type DiscountCodeType } from "@/lib/discount-codes/core";

export const PROMOTIONS_BETTER = "Promocje nie łączą się – obecna promocja jest korzystniejsza niż ten kod.";
export const CODE_NO_EFFECT = "Kod nie obniża ceny tej wizyty.";

export interface CodePreviewFields {
    codeDiscount: number;
    codeSavings: number;
    appliedCode: string | null;
    appliedCodeLabel: string | null;
    replacedPromotionNames: string[];
    codeError: string | null;
}

export interface CheckedCode {
    code: string;
    discountType: DiscountCodeType;
    value: number;
}

/** Wspólny podgląd kodu dla rezerwacji online i „Nowej wizyty” w panelu. */
export function previewWithCode(
    base: BookingQuote,
    code: CheckedCode | null,
    codeError: string | null
): { quote: BookingQuote | CodeQuoteResult; fields: CodePreviewFields } {
    if (!code) {
        return {
            quote: base,
            fields: { codeDiscount: 0, codeSavings: 0, appliedCode: null, appliedCodeLabel: null, replacedPromotionNames: [], codeError },
        };
    }
    const applied = applyDiscountCodeToQuote(base, code);
    const effective = applied.codeDiscount > 0;
    return {
        quote: effective ? applied : base,
        fields: {
            codeDiscount: applied.codeDiscount,
            codeSavings: effective ? Math.round((base.totalPrice - applied.totalPrice) * 100) / 100 : 0,
            appliedCode: effective ? code.code : null,
            appliedCodeLabel: effective ? describeDiscount(code.discountType, code.value) : null,
            replacedPromotionNames: applied.replacedPromotionNames,
            codeError: effective ? null : applied.promotionsBetter ? PROMOTIONS_BETTER : CODE_NO_EFFECT,
        },
    };
}
