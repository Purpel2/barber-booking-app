-- Dodaje datę archiwizacji barbera: profil znika z panelu i strony, historia zostaje
ALTER TABLE "Barber" ADD COLUMN "archivedAt" TIMESTAMP(3);
