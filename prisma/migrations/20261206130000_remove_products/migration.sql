-- Usuwa sprzedaż kosmetyków: model Product, pozycje produktowe na rachunkach, typ transakcji PRODUCT_SALE,
-- promocje na kosmetyki, uprawnienie MANAGE_PRODUCTS i stawkę prowizji od kosmetyków.

-- Nazwa produktu zostaje na pozycji rachunku jako tekst
UPDATE "SaleItem" AS si
SET "serviceName" = COALESCE(si."serviceName", p."brand" || ' - ' || p."name")
FROM "Product" AS p
WHERE si."productId" = p."id";

-- Dawne transakcje PRODUCT_SALE: sam napiwek bez pozycji staje się TIP, pozostałe APPOINTMENT
UPDATE "Transaction" AS t
SET "type" = 'TIP'
WHERE t."type" = 'PRODUCT_SALE'
  AND t."tipAmount" > 0
  AND ABS(t."totalAmount" - t."tipAmount") < 0.005
  AND NOT EXISTS (SELECT 1 FROM "SaleItem" si WHERE si."transactionId" = t."id");

UPDATE "Transaction" SET "type" = 'APPOINTMENT' WHERE "type" = 'PRODUCT_SALE';

-- Promocje na kosmetyki: odpięcie od pozycji i rezerwacji, potem usunięcie
UPDATE "SaleItem" SET "promotionId" = NULL
WHERE "promotionId" IN (SELECT "id" FROM "Promotion" WHERE "targetType" IN ('ALL_PRODUCTS', 'PRODUCT_CATEGORY', 'SPECIFIC_PRODUCT'));

UPDATE "ReservationService" SET "promotionId" = NULL
WHERE "promotionId" IN (SELECT "id" FROM "Promotion" WHERE "targetType" IN ('ALL_PRODUCTS', 'PRODUCT_CATEGORY', 'SPECIFIC_PRODUCT'));

DELETE FROM "Promotion" WHERE "targetType" IN ('ALL_PRODUCTS', 'PRODUCT_CATEGORY', 'SPECIFIC_PRODUCT');

-- Uprawnienie MANAGE_PRODUCTS znika z ról i uprawnień indywidualnych
UPDATE "StaffRole" SET "permissions" = array_remove("permissions", 'MANAGE_PRODUCTS'::"Permission")
WHERE 'MANAGE_PRODUCTS'::"Permission" = ANY("permissions");

UPDATE "User" SET "customPermissions" = array_remove("customPermissions", 'MANAGE_PRODUCTS'::"Permission")
WHERE 'MANAGE_PRODUCTS'::"Permission" = ANY("customPermissions");

-- Kolumny i tabela produktów
ALTER TABLE "SaleItem" DROP CONSTRAINT "SaleItem_productId_fkey";
ALTER TABLE "SaleItem" DROP COLUMN "productId";
ALTER TABLE "BarberCommissionRate" DROP COLUMN "productCommissionPercent";
DROP TABLE "Product";

-- Enum Permission bez MANAGE_PRODUCTS
CREATE TYPE "Permission_new" AS ENUM ('VIEW_SALON_CALENDAR', 'MANAGE_APPOINTMENTS', 'MANAGE_STAFF', 'MANAGE_SCHEDULES', 'MANAGE_SERVICES', 'VIEW_CUSTOMERS', 'MANAGE_NO_SHOW', 'VIEW_FINANCES', 'ISSUE_REFUNDS', 'EXPORT_DATA', 'MANAGE_SETTINGS', 'MANAGE_COMMUNICATIONS');
ALTER TABLE "StaffRole" ALTER COLUMN "permissions" DROP DEFAULT;
ALTER TABLE "User" ALTER COLUMN "customPermissions" DROP DEFAULT;
ALTER TABLE "StaffRole" ALTER COLUMN "permissions" TYPE "Permission_new"[] USING ("permissions"::text[]::"Permission_new"[]);
ALTER TABLE "User" ALTER COLUMN "customPermissions" TYPE "Permission_new"[] USING ("customPermissions"::text[]::"Permission_new"[]);
ALTER TYPE "Permission" RENAME TO "Permission_old";
ALTER TYPE "Permission_new" RENAME TO "Permission";
DROP TYPE "Permission_old";
ALTER TABLE "StaffRole" ALTER COLUMN "permissions" SET DEFAULT ARRAY[]::"Permission"[];
ALTER TABLE "User" ALTER COLUMN "customPermissions" SET DEFAULT ARRAY[]::"Permission"[];

-- Enum TransactionType bez PRODUCT_SALE
CREATE TYPE "TransactionType_new" AS ENUM ('APPOINTMENT', 'MEMBERSHIP', 'REFUND', 'TIP');
ALTER TABLE "Transaction" ALTER COLUMN "type" TYPE "TransactionType_new" USING ("type"::text::"TransactionType_new");
ALTER TYPE "TransactionType" RENAME TO "TransactionType_old";
ALTER TYPE "TransactionType_new" RENAME TO "TransactionType";
DROP TYPE "TransactionType_old";

-- Enum PromoTarget bez celów produktowych
CREATE TYPE "PromoTarget_new" AS ENUM ('ALL_SERVICES', 'CATEGORY', 'SPECIFIC_SERVICE', 'ITEMS', 'MEMBERSHIP');
ALTER TABLE "Promotion" ALTER COLUMN "targetType" TYPE "PromoTarget_new" USING ("targetType"::text::"PromoTarget_new");
ALTER TYPE "PromoTarget" RENAME TO "PromoTarget_old";
ALTER TYPE "PromoTarget_new" RENAME TO "PromoTarget";
DROP TYPE "PromoTarget_old";
