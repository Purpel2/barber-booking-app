-- Pakiet zaplanowany od następnego okresu rozliczeniowego
ALTER TABLE "UserSubscription" ADD COLUMN "pendingPlanId" TEXT;
