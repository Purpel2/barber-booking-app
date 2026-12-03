import type { PaymentStatus, ReservationStatus } from "@prisma/client";

export const RESERVATION_STATUSES: ReservationStatus[] = ["PENDING_PAYMENT", "CONFIRMED", "IN_PROGRESS", "COMPLETED", "CANCELLED", "NO_SHOW"];
export const PAYMENT_STATUSES: PaymentStatus[] = ["PENDING", "PAID", "FAILED", "REFUNDED"];
export const RESERVATIONS_MAX_RANGE_DAYS = 366;

export interface ReservationsFilter {
    status?: ReservationStatus | "ALL";
    paymentStatus?: PaymentStatus | "ALL";
    barberId?: string | "ALL";
    from?: string;
    to?: string;
    search?: string;
}

export interface ResolvedReservationsFilter {
    status: ReservationStatus | "ALL";
    paymentStatus: PaymentStatus | "ALL";
    barberId: string | "ALL";
    from: string;
    to: string;
    search: string;
}
