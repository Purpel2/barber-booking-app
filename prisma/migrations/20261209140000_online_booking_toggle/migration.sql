-- Wyłącznik rezerwacji online (tryb awaryjny; rezerwacje z panelu działają dalej)
ALTER TABLE "SalonSettings" ADD COLUMN "onlineBookingEnabled" BOOLEAN NOT NULL DEFAULT true;
