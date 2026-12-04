-- Zdjęcie barbera staje się opcjonalne; ścieżki do nieistniejącego zdjęcia domyślnego są czyszczone
ALTER TABLE "Barber" ALTER COLUMN "imageUrl" DROP NOT NULL;
UPDATE "Barber" SET "imageUrl" = NULL WHERE "imageUrl" IN ('', '/barbers/default.jpg', '/images/barbers/default.jpg');
