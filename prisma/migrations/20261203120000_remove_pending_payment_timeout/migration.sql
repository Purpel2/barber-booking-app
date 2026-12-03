-- Usuwa nieużywane ustawienie czasu na płatność online; termin jest trzymany na czas ważności sesji Stripe
ALTER TABLE "SalonSettings" DROP COLUMN "pendingPaymentTimeoutMin";
