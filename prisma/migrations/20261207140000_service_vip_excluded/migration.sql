-- Usługa wyłączona z pakietu Klubu VIP
ALTER TABLE "Service" ADD COLUMN "vipExcluded" BOOLEAN NOT NULL DEFAULT false;
