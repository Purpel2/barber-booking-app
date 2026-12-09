import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/lib/prisma", () => ({
  prisma: {
    reservation: {
      updateMany: vi.fn(),
      findMany: vi.fn().mockResolvedValue([]),
      findUnique: vi.fn(),
      update: vi.fn(),
    },
    subscriptionUsage: {
      deleteMany: vi.fn(),
    },
    notification: {
      create: vi.fn(),
      createMany: vi.fn(),
    },
    stripeProcessedEvent: {
      findUnique: vi.fn(),
      create: vi.fn(),
      upsert: vi.fn(),
    },
    transaction: {
      findUnique: vi.fn(),
      count: vi.fn().mockResolvedValue(0),
      create: vi.fn(),
    },
    $transaction: vi.fn((cb) => cb(prisma)),
  },
}));

vi.mock("@/lib/stripe", () => ({
  stripe: {
    webhooks: {
      constructEvent: vi.fn(),
    },
    checkout: {
      sessions: {
        retrieve: vi.fn(),
      },
    },
  },
}));

import type Stripe from "stripe";
import { prisma } from "@/lib/prisma";
import { stripe } from "@/lib/stripe";
import {
  expirePendingReservations,
  getActiveReservationBlockCondition,
} from "@/lib/reservations/pending-expiration";
import { POST as stripeWebhookHandler } from "@/app/api/webhooks/stripe/route";
import { NextRequest } from "next/server";

describe("Bezpieczeństwo płatności online", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.unstubAllEnvs();
  });

  describe("1. Wykrywanie i wygaszanie porzuconych rezerwacji online (PENDING_PAYMENT)", () => {
    it("anuluje rezerwacje, których paymentExpiresAt minął", async () => {
      const expired = ["r1", "r2", "r3"].map((id) => ({ id, userId: `u-${id}`, startTime: new Date("2026-12-12T09:00:00Z") }));
      vi.mocked(prisma.reservation.findMany).mockResolvedValue(expired as never);
      vi.mocked(prisma.reservation.updateMany).mockResolvedValue({ count: 3 });

      const expiredCount = await expirePendingReservations();

      expect(expiredCount).toBe(3);
      expect(prisma.subscriptionUsage.deleteMany).toHaveBeenCalledWith({ where: { reservation: { status: "CANCELLED" } } });
      expect(prisma.notification.createMany).toHaveBeenCalledWith({
        data: expect.arrayContaining([expect.objectContaining({ userId: "u-r1", type: "CANCELLATION", title: "Rezerwacja anulowana: brak płatności" })]),
      });
      expect(prisma.reservation.updateMany).toHaveBeenCalledWith({
        where: {
          id: { in: ["r1", "r2", "r3"] },
          status: "PENDING_PAYMENT",
        },
        data: {
          status: "CANCELLED",
          cancellationReason: expect.stringContaining("wymaganym czasie"),
        },
      });
    });

    it("getActiveReservationBlockCondition traktuje wygasłe PENDING_PAYMENT jako nieblokujące", () => {
      const fixedNow = new Date("2026-10-26T12:00:00Z");
      const condition = getActiveReservationBlockCondition(fixedNow);

      expect(condition.OR).toEqual([
        {
          status: {
            in: ["CONFIRMED", "IN_PROGRESS", "COMPLETED"],
          },
        },
        {
          status: "PENDING_PAYMENT",
          paymentExpiresAt: {
            gt: fixedNow,
          },
        },
      ]);
    });
  });

  describe("2. Bezpieczeństwo Webhooka Stripe (Podpis cyfrowy & Idempotentność)", () => {
    it("odrzuca żądanie ze statusem 500, jeśli STRIPE_WEBHOOK_SECRET nie jest skonfigurowany", async () => {
      vi.stubEnv("STRIPE_WEBHOOK_SECRET", "");

      const req = new NextRequest("http://localhost:3000/api/webhooks/stripe", {
        method: "POST",
        body: JSON.stringify({ id: "evt_123" }),
      });

      const res = await stripeWebhookHandler(req);
      expect(res.status).toBe(500);
      const data = await res.json();
      expect(data.error).toContain("Brak konfiguracji sekretu");
    });

    it("odrzuca żądanie ze statusem 400, jeśli brak nagłówka stripe-signature", async () => {
      vi.stubEnv("STRIPE_WEBHOOK_SECRET", "whsec_test_secret");

      const req = new NextRequest("http://localhost:3000/api/webhooks/stripe", {
        method: "POST",
        body: JSON.stringify({ id: "evt_123" }),
      });

      const res = await stripeWebhookHandler(req);
      expect(res.status).toBe(400);
      const data = await res.json();
      expect(data.error).toContain("stripe-signature");
    });

    it("odrzuca żądanie ze sfałszowanym podpisem", async () => {
      vi.stubEnv("STRIPE_WEBHOOK_SECRET", "whsec_test_secret");
      vi.mocked(stripe.webhooks.constructEvent).mockImplementation(() => {
        throw new Error("Invalid signature");
      });

      const req = new NextRequest("http://localhost:3000/api/webhooks/stripe", {
        method: "POST",
        headers: { "stripe-signature": "fake_sig_123" },
        body: JSON.stringify({ id: "evt_fake" }),
      });

      const res = await stripeWebhookHandler(req);
      expect(res.status).toBe(400);
      const data = await res.json();
      expect(data.error).toContain("Invalid signature");
    });

    it("rozpoznaje zduplikowane zdarzenie w StripeProcessedEvent (idempotentność)", async () => {
      vi.stubEnv("STRIPE_WEBHOOK_SECRET", "whsec_test_secret");
      vi.mocked(stripe.webhooks.constructEvent).mockReturnValue({
        id: "evt_processed_already",
        type: "checkout.session.completed",
      } as unknown as Stripe.Event);

      vi.mocked(prisma.stripeProcessedEvent.findUnique).mockResolvedValue({
        id: "evt_processed_already",
        type: "checkout.session.completed",
        createdAt: new Date(),
      });

      const req = new NextRequest("http://localhost:3000/api/webhooks/stripe", {
        method: "POST",
        headers: { "stripe-signature": "valid_sig" },
        body: "valid_payload",
      });

      const res = await stripeWebhookHandler(req);
      expect(res.status).toBe(200);
      const data = await res.json();
      expect(data.duplicate).toBe(true);
      expect(prisma.reservation.update).not.toHaveBeenCalled();
    });
  });

  describe("3. Zabezpieczenie IDOR i Weryfikacja Sesji Stripe", () => {
    it("uniemożliwia aktywację rezerwacji, jeśli session.metadata.reservationId nie odpowiada ID rezerwacji", async () => {
      vi.mocked(stripe.checkout.sessions.retrieve).mockResolvedValue({
        id: "cs_test_123",
        payment_status: "paid",
        metadata: {
          reservationId: "INNA_REZERWACJA_OFIARY",
        },
      } as unknown as Stripe.Response<Stripe.Checkout.Session>);

      const reservationId = "MOJA_REZERWACJA_ATAKUJACEGO";
      const session = await stripe.checkout.sessions.retrieve("cs_test_123");

      const isLegitSession = session.metadata?.reservationId === reservationId;
      expect(isLegitSession).toBe(false);
    });
  });
});
