-- Usuwa nieużywane kolumny: ręczna flaga „popularny” planu (etykietę liczy próg subskrybentów) i tekstowe dokumenty prawne (zastąpione plikami PDF)
ALTER TABLE "MembershipPlan" DROP COLUMN "isPopular";
ALTER TABLE "SalonSettings" DROP COLUMN "termsOfService";
ALTER TABLE "SalonSettings" DROP COLUMN "privacyPolicy";
ALTER TABLE "SalonSettings" DROP COLUMN "cancellationPolicy";
