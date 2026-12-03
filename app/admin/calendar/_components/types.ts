import type { ReservationStatus } from "@prisma/client";
import type {
    CalendarSalonData,
    CalendarAppointmentItem,
    CalendarBlockItem,
} from "../actions";

export type {
    CalendarSalonData,
    CalendarAppointmentItem,
    CalendarBlockItem,
    ReservationStatus,
};

export type CalendarView = "day" | "week" | "month";
export type ColorMode = "status" | "barber";

export interface ServiceOption {
    id: string;
    name: string;
    price: number;
    duration: number;
    bufferTime: number;
    category: string;
    imageUrl?: string | null;
    isAddon?: boolean;
    barbers: { id: string }[];
}

export interface CustomerSearchResult {
    id: string;
    fullName: string;
    email: string | null;
    phonePrefix: string;
    phoneBody: string;
    avatarUrl?: string | null;
    noShowCount: number;
    isBlocked: boolean;
}

export const SLOT_HEIGHT = 44;

/** Godziny do wyboru w formularzach (06:00–22:45 co 15 min) — siatka nie ogranicza zapisu. */
export const TIME_OPTIONS: string[] = Array.from({ length: (23 - 6) * 4 }, (_, i) => {
    const minute = 6 * 60 + i * 15;
    return `${String(Math.floor(minute / 60)).padStart(2, "0")}:${String(minute % 60).padStart(2, "0")}`;
});

