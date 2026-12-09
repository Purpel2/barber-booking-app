-- Formułki odpowiedzi na opinie edytowane w panelu (wcześniej stała lista w kodzie) z zestawem startowym
CREATE TABLE "ReviewReplyTemplate" (
    "id" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "minRating" INTEGER NOT NULL DEFAULT 1,
    "maxRating" INTEGER NOT NULL DEFAULT 5,
    "order" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ReviewReplyTemplate_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "ReviewReplyTemplate_order_idx" ON "ReviewReplyTemplate"("order");

INSERT INTO "ReviewReplyTemplate" ("id", "label", "text", "minRating", "maxRating", "order", "updatedAt") VALUES
    (gen_random_uuid()::text, 'Podziękowanie', '{imie}, dziękujemy za tak miłe słowa! {barber} na pewno się ucieszy. Do zobaczenia przy kolejnej wizycie.', 4, 5, 0, CURRENT_TIMESTAMP),
    (gen_random_uuid()::text, 'Krótko', 'Dziękujemy, {imie}! Cieszymy się, że wizyta się udała.', 4, 5, 1, CURRENT_TIMESTAMP),
    (gen_random_uuid()::text, 'Zaproszenie na kolejną wizytę', '{imie}, dzięki za opinię! Kolejną wizytę zarezerwujesz online w minutę – do zobaczenia w Fresh Cut.', 4, 5, 2, CURRENT_TIMESTAMP),
    (gen_random_uuid()::text, 'Stały klient', '{imie}, miło nam, że znowu nas odwiedziłeś. Dziękujemy za zaufanie i do zobaczenia!', 4, 5, 3, CURRENT_TIMESTAMP),
    (gen_random_uuid()::text, 'Uwagi przyjęte', '{imie}, dziękujemy za uwagi – przekazaliśmy je zespołowi. Postaramy się, żeby następna wizyta była na piątkę.', 3, 3, 4, CURRENT_TIMESTAMP),
    (gen_random_uuid()::text, 'Prośba o szczegóły', '{imie}, dziękujemy za szczerą ocenę. Napisz do nas przez formularz kontaktowy, co możemy zrobić lepiej – każdą uwagę bierzemy na poważnie.', 1, 3, 5, CURRENT_TIMESTAMP),
    (gen_random_uuid()::text, 'Poprawka gratis', '{imie}, przepraszamy, że efekt nie spełnił oczekiwań. Zapraszamy na bezpłatną poprawkę – zadzwoń do salonu, a znajdziemy dogodny termin.', 1, 3, 6, CURRENT_TIMESTAMP),
    (gen_random_uuid()::text, 'Przeprosiny i kontakt', '{imie}, przykro nam, że wizyta nie poszła tak, jak powinna. Skontaktujemy się z Tobą, żeby wyjaśnić sytuację i to naprawić.', 1, 2, 7, CURRENT_TIMESTAMP);
