-- Próg aktywnych subskrypcji dla etykiety „Najczęściej wybierany” (NULL = etykieta wyłączona)
ALTER TABLE "SalonSettings" ADD COLUMN "vipPopularMinSubscribers" INTEGER;
