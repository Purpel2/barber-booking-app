-- Przełącznik kont testowych na stronie logowania, domyślnie wyłączony
ALTER TABLE "SalonSettings" ADD COLUMN "demoLoginEnabled" BOOLEAN NOT NULL DEFAULT false;
