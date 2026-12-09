-- Regulamin i polityka prywatności jako pliki PDF wgrywane w panelu (NULL = domyślne pliki z /dokumenty)
ALTER TABLE "SalonSettings" ADD COLUMN "termsPdfUrl" TEXT;
ALTER TABLE "SalonSettings" ADD COLUMN "termsPdfUpdatedAt" TIMESTAMP(3);
ALTER TABLE "SalonSettings" ADD COLUMN "privacyPdfUrl" TEXT;
ALTER TABLE "SalonSettings" ADD COLUMN "privacyPdfUpdatedAt" TIMESTAMP(3);
