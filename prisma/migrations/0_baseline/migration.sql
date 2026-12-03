-- CreateEnum
CREATE TYPE "Role" AS ENUM ('USER', 'STAFF', 'ADMIN');

-- CreateEnum
CREATE TYPE "Permission" AS ENUM ('VIEW_SALON_CALENDAR', 'MANAGE_APPOINTMENTS', 'MANAGE_STAFF', 'MANAGE_SCHEDULES', 'MANAGE_SERVICES', 'MANAGE_PRODUCTS', 'VIEW_CUSTOMERS', 'MANAGE_NO_SHOW', 'VIEW_FINANCES', 'ISSUE_REFUNDS', 'EXPORT_DATA', 'MANAGE_SETTINGS', 'MANAGE_COMMUNICATIONS');

-- CreateEnum
CREATE TYPE "ReservationStatus" AS ENUM ('PENDING_PAYMENT', 'CONFIRMED', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED', 'NO_SHOW');

-- CreateEnum
CREATE TYPE "PortfolioStatus" AS ENUM ('DRAFT', 'PUBLISHED');

-- CreateEnum
CREATE TYPE "ServiceCategory" AS ENUM ('HAIR', 'BEARD', 'COMBO', 'CARE');

-- CreateEnum
CREATE TYPE "PaymentMethod" AS ENUM ('ON_SITE', 'ONLINE');

-- CreateEnum
CREATE TYPE "PaymentStatus" AS ENUM ('PENDING', 'PAID', 'FAILED', 'REFUNDED');

-- CreateEnum
CREATE TYPE "NotificationType" AS ENUM ('APPOINTMENT', 'CANCELLATION', 'SUBSCRIPTION', 'PROMOTION', 'ANNOUNCEMENT');

-- CreateEnum
CREATE TYPE "StockMovementType" AS ENUM ('DELIVERY', 'SALE', 'CORRECTION', 'RETURN', 'DAMAGE', 'INTERNAL_USE');

-- CreateEnum
CREATE TYPE "PosPaymentType" AS ENUM ('CASH', 'CARD', 'BLIK');

-- CreateEnum
CREATE TYPE "TransactionType" AS ENUM ('APPOINTMENT', 'PRODUCT_SALE', 'MEMBERSHIP', 'REFUND', 'TIP');

-- CreateEnum
CREATE TYPE "DiscountType" AS ENUM ('PERCENTAGE', 'FIXED_AMOUNT');

-- CreateEnum
CREATE TYPE "PromoTarget" AS ENUM ('ALL_SERVICES', 'CATEGORY', 'SPECIFIC_SERVICE', 'ALL_PRODUCTS', 'PRODUCT_CATEGORY', 'SPECIFIC_PRODUCT', 'ITEMS', 'MEMBERSHIP');

-- CreateEnum
CREATE TYPE "PromoPricing" AS ENUM ('FIXED_PRICE', 'AMOUNT_OFF', 'PERCENT_OFF');

-- CreateEnum
CREATE TYPE "SaleDiscountSource" AS ENUM ('PROMOTION', 'VIP');

-- CreateEnum
CREATE TYPE "BlockScope" AS ENUM ('SALON', 'BARBER');

-- CreateEnum
CREATE TYPE "TimeOffStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "DiscountCodeKind" AS ENUM ('GENERAL', 'PERSONAL');

-- CreateTable
CREATE TABLE "User" (
    "id" TEXT NOT NULL,
    "email" TEXT,
    "firstName" TEXT NOT NULL,
    "lastName" TEXT NOT NULL,
    "fullName" TEXT NOT NULL,
    "phonePrefix" TEXT NOT NULL DEFAULT '+48',
    "phoneBody" TEXT NOT NULL,
    "role" "Role" NOT NULL DEFAULT 'USER',
    "staffRoleId" TEXT,
    "customPermissions" "Permission"[] DEFAULT ARRAY[]::"Permission"[],
    "avatarUrl" TEXT,
    "isGuest" BOOLEAN NOT NULL DEFAULT false,
    "favoriteBarberId" TEXT,
    "noShowCount" INTEGER NOT NULL DEFAULT 0,
    "noShowBypass" BOOLEAN NOT NULL DEFAULT false,
    "lastNoShowAt" TIMESTAMP(3),
    "lateCancelCount" INTEGER NOT NULL DEFAULT 0,
    "lastLateCancelAt" TIMESTAMP(3),
    "isBlocked" BOOLEAN NOT NULL DEFAULT false,
    "isArchived" BOOLEAN NOT NULL DEFAULT false,
    "technicalNotes" TEXT,
    "tags" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "preferences" JSONB,
    "staffSettings" JSONB,
    "lastReviewPromptAt" TIMESTAMP(3),
    "marketingEmailConsent" BOOLEAN NOT NULL DEFAULT false,
    "reviewEmailConsent" BOOLEAN NOT NULL DEFAULT false,
    "marketingConsentAt" TIMESTAMP(3),
    "marketingConsentSource" TEXT,
    "marketingOptOutAt" TIMESTAMP(3),
    "unsubscribeToken" TEXT,
    "deletedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "stripeCustomerId" TEXT,

    CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ClientCutProfile" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "sides" TEXT,
    "fade" TEXT,
    "top" TEXT,
    "beard" TEXT,
    "product" TEXT,
    "notes" TEXT,
    "updatedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ClientCutProfile_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AuditLog" (
    "id" TEXT NOT NULL,
    "userId" TEXT,
    "action" TEXT NOT NULL,
    "entity" TEXT NOT NULL,
    "entityId" TEXT,
    "oldValues" JSONB,
    "newValues" JSONB,
    "reason" TEXT,
    "ipAddress" TEXT,
    "userAgent" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AuditLog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DataGridSavedView" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "gridKey" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "isDefault" BOOLEAN NOT NULL DEFAULT false,
    "columnOrder" JSONB,
    "hiddenColumns" JSONB,
    "sortField" TEXT,
    "sortDirection" TEXT,
    "filterGroup" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DataGridSavedView_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StripeProcessedEvent" (
    "id" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StripeProcessedEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StaffRole" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "isProvider" BOOLEAN NOT NULL DEFAULT true,
    "color" TEXT NOT NULL DEFAULT '#e05252',
    "permissions" "Permission"[] DEFAULT ARRAY[]::"Permission"[],
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "StaffRole_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Barber" (
    "id" TEXT NOT NULL,
    "userId" TEXT,
    "name" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "role" TEXT,
    "bio" TEXT,
    "imageUrl" TEXT NOT NULL,
    "defaultChairId" TEXT,
    "breakStartMinute" INTEGER DEFAULT 720,
    "breakEndMinute" INTEGER DEFAULT 750,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Barber_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BarberProfile" (
    "id" TEXT NOT NULL,
    "barberId" TEXT NOT NULL,
    "bookingName" TEXT,
    "quote" TEXT,
    "fullBio" TEXT,
    "specialties" TEXT[],
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BarberProfile_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PortfolioItem" (
    "id" TEXT NOT NULL,
    "barberId" TEXT NOT NULL,
    "imageUrl" TEXT NOT NULL,
    "status" "PortfolioStatus" NOT NULL DEFAULT 'PUBLISHED',
    "uploadedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PortfolioItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Service" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "category" "ServiceCategory" NOT NULL DEFAULT 'HAIR',
    "description" TEXT NOT NULL,
    "price" DECIMAL(10,2) NOT NULL,
    "duration" INTEGER NOT NULL,
    "bufferTime" INTEGER NOT NULL DEFAULT 15,
    "imageUrl" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "isOnlineBookable" BOOLEAN NOT NULL DEFAULT true,
    "isAddon" BOOLEAN NOT NULL DEFAULT false,
    "isVipRefresh" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Service_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BarberServiceOverride" (
    "id" TEXT NOT NULL,
    "barberId" TEXT NOT NULL,
    "serviceId" TEXT NOT NULL,
    "customPrice" DECIMAL(10,2),
    "customDuration" INTEGER,
    "customBuffer" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BarberServiceOverride_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BarberSchedule" (
    "id" TEXT NOT NULL,
    "barberId" TEXT NOT NULL,
    "dayOfWeek" INTEGER NOT NULL,
    "startMinute" INTEGER NOT NULL,
    "endMinute" INTEGER NOT NULL,
    "isWorking" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BarberSchedule_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BarberBreak" (
    "id" TEXT NOT NULL,
    "scheduleId" TEXT NOT NULL,
    "startMinute" INTEGER NOT NULL,
    "endMinute" INTEGER NOT NULL,
    "name" TEXT NOT NULL DEFAULT 'Przerwa obiadowa',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BarberBreak_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BarberDayOff" (
    "id" TEXT NOT NULL,
    "barberId" TEXT NOT NULL,
    "startDate" TIMESTAMP(3) NOT NULL,
    "endDate" TIMESTAMP(3) NOT NULL,
    "isAllDay" BOOLEAN NOT NULL DEFAULT true,
    "startMinute" INTEGER,
    "endMinute" INTEGER,
    "reason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BarberDayOff_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BarberSubstitution" (
    "id" TEXT NOT NULL,
    "absentBarberId" TEXT NOT NULL,
    "substituteBarberId" TEXT NOT NULL,
    "startDate" TIMESTAMP(3) NOT NULL,
    "endDate" TIMESTAMP(3) NOT NULL,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BarberSubstitution_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BarberDayOverride" (
    "id" TEXT NOT NULL,
    "barberId" TEXT NOT NULL,
    "date" TEXT NOT NULL,
    "startMinute" INTEGER NOT NULL,
    "endMinute" INTEGER NOT NULL,
    "isWorking" BOOLEAN NOT NULL DEFAULT true,
    "breaks" JSONB,
    "templateId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BarberDayOverride_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ReservationChangeOffer" (
    "id" TEXT NOT NULL,
    "reservationId" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'OPEN',
    "snapshotStartTime" TIMESTAMP(3) NOT NULL,
    "snapshotBarberId" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdById" TEXT,
    "resolvedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ReservationChangeOffer_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ShiftTemplate" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "shortLabel" TEXT NOT NULL,
    "startMinute" INTEGER NOT NULL,
    "endMinute" INTEGER NOT NULL,
    "breaks" JSONB NOT NULL DEFAULT '[]',
    "color" TEXT NOT NULL DEFAULT '#e9c176',
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ShiftTemplate_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Reservation" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "barberId" TEXT NOT NULL,
    "chairId" TEXT,
    "startTime" TIMESTAMP(3) NOT NULL,
    "endTime" TIMESTAMP(3) NOT NULL,
    "totalPrice" DECIMAL(10,2) NOT NULL,
    "status" "ReservationStatus" NOT NULL DEFAULT 'CONFIRMED',
    "paymentMethod" "PaymentMethod" NOT NULL DEFAULT 'ON_SITE',
    "paymentStatus" "PaymentStatus" NOT NULL DEFAULT 'PENDING',
    "paymentExpiresAt" TIMESTAMP(3),
    "startedAt" TIMESTAMP(3),
    "internalNotes" TEXT,
    "cancellationReason" TEXT,
    "reviewPromptSentAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Reservation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ReservationService" (
    "id" TEXT NOT NULL,
    "reservationId" TEXT NOT NULL,
    "serviceId" TEXT NOT NULL,
    "priceAtBooking" DECIMAL(10,2) NOT NULL,
    "listPrice" DECIMAL(10,2),
    "discountAmount" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "promotionId" TEXT,
    "duration" INTEGER NOT NULL,
    "bufferTime" INTEGER NOT NULL,

    CONSTRAINT "ReservationService_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Review" (
    "id" TEXT NOT NULL,
    "rating" INTEGER NOT NULL,
    "comment" TEXT,
    "adminReply" TEXT,
    "userId" TEXT NOT NULL,
    "barberId" TEXT NOT NULL,
    "reservationId" TEXT NOT NULL,
    "isApproved" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Review_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PublicFaqItem" (
    "id" TEXT NOT NULL,
    "question" TEXT NOT NULL,
    "answer" TEXT NOT NULL,
    "category" TEXT NOT NULL DEFAULT 'OGOLNE',
    "order" INTEGER NOT NULL DEFAULT 0,
    "isPublished" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PublicFaqItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MembershipPlan" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "price" INTEGER NOT NULL,
    "interval" TEXT NOT NULL DEFAULT 'msc',
    "features" TEXT[],
    "isPopular" BOOLEAN NOT NULL DEFAULT false,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "stripePriceId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MembershipPlan_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "UserSubscription" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "planId" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "paymentMethod" TEXT NOT NULL DEFAULT 'ONLINE',
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "stripeSubscriptionId" TEXT,
    "stripeCustomerId" TEXT,
    "stripeStatus" TEXT,
    "lastInvoiceUrl" TEXT,
    "lastInvoiceAt" TIMESTAMP(3),
    "currentPeriodStart" TIMESTAMP(3),
    "cancelAtPeriodEnd" BOOLEAN NOT NULL DEFAULT false,
    "pausedAt" TIMESTAMP(3),
    "bonusVisits" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "UserSubscription_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Notification" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "type" "NotificationType" NOT NULL DEFAULT 'ANNOUNCEMENT',
    "linkUrl" TEXT,
    "isRead" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Notification_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Product" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "brand" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "description" TEXT,
    "price" DECIMAL(10,2) NOT NULL,
    "costPrice" DECIMAL(10,2),
    "stock" INTEGER NOT NULL DEFAULT 0,
    "minStockAlert" INTEGER NOT NULL DEFAULT 3,
    "supplier" TEXT,
    "imageUrl" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Product_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StockCount" (
    "id" TEXT NOT NULL,
    "userId" TEXT,
    "notes" TEXT,
    "itemsCounted" INTEGER NOT NULL,
    "totalDelta" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StockCount_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StockMovement" (
    "id" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "stockCountId" TEXT,
    "delta" INTEGER NOT NULL,
    "type" "StockMovementType" NOT NULL,
    "invoiceNumber" TEXT,
    "costPrice" DECIMAL(10,2),
    "notes" TEXT,
    "userId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StockMovement_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Transaction" (
    "id" TEXT NOT NULL,
    "number" TEXT NOT NULL,
    "userId" TEXT,
    "totalAmount" DECIMAL(10,2) NOT NULL,
    "discountAmount" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "tipAmount" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "paymentMethod" "PaymentMethod" NOT NULL,
    "paymentType" "PosPaymentType",
    "type" "TransactionType" NOT NULL,
    "reservationId" TEXT,
    "barberId" TEXT,
    "refundOfId" TEXT,
    "notes" TEXT,
    "stripePaymentIntentId" TEXT,
    "receiptUrl" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Transaction_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TransactionPayment" (
    "id" TEXT NOT NULL,
    "transactionId" TEXT NOT NULL,
    "method" "PosPaymentType" NOT NULL,
    "amount" DECIMAL(10,2) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TransactionPayment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SaleItem" (
    "id" TEXT NOT NULL,
    "transactionId" TEXT NOT NULL,
    "productId" TEXT,
    "serviceName" TEXT,
    "quantity" INTEGER NOT NULL DEFAULT 1,
    "unitPrice" DECIMAL(10,2) NOT NULL,
    "totalPrice" DECIMAL(10,2) NOT NULL,
    "listPrice" DECIMAL(10,2),
    "discountAmount" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "discountSource" "SaleDiscountSource",
    "promotionId" TEXT,

    CONSTRAINT "SaleItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PromotionItem" (
    "id" TEXT NOT NULL,
    "promotionId" TEXT NOT NULL,
    "serviceId" TEXT NOT NULL,
    "pricingMode" "PromoPricing" NOT NULL,
    "value" DECIMAL(10,2) NOT NULL,

    CONSTRAINT "PromotionItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Promotion" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "discountType" "DiscountType" NOT NULL,
    "discountValue" DECIMAL(10,2) NOT NULL,
    "targetType" "PromoTarget" NOT NULL,
    "targetId" TEXT,
    "startDate" TIMESTAMP(3) NOT NULL,
    "endDate" TIMESTAMP(3) NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "daysOfWeek" INTEGER[] DEFAULT ARRAY[]::INTEGER[],
    "startMinute" INTEGER,
    "endMinute" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Promotion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MembershipPromotionPlan" (
    "id" TEXT NOT NULL,
    "promotionId" TEXT NOT NULL,
    "planId" TEXT NOT NULL,
    "discountType" "DiscountType" NOT NULL,
    "discountValue" DECIMAL(10,2) NOT NULL,
    "stripeCouponId" TEXT,

    CONSTRAINT "MembershipPromotionPlan_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SalonSettings" (
    "id" TEXT NOT NULL DEFAULT 'default',
    "companyName" TEXT NOT NULL DEFAULT 'Fresh Cut Barbershop',
    "nip" TEXT,
    "regon" TEXT,
    "addressStreet" TEXT NOT NULL DEFAULT 'ul. Marszałkowska 10/2',
    "addressCity" TEXT NOT NULL DEFAULT 'Warszawa',
    "addressPostalCode" TEXT NOT NULL DEFAULT '00-001',
    "phoneContact" TEXT NOT NULL DEFAULT '+48 22 123 45 67',
    "emailContact" TEXT NOT NULL DEFAULT 'kontakt@freshcut.pl',
    "logoUrl" TEXT,
    "mapUrl" TEXT DEFAULT 'https://maps.google.com',
    "defaultBreakStart" TEXT NOT NULL DEFAULT '12:00',
    "defaultBreakEnd" TEXT NOT NULL DEFAULT '12:30',
    "bookingHorizonDays" INTEGER NOT NULL DEFAULT 30,
    "minBookingHoursAhead" INTEGER NOT NULL DEFAULT 1,
    "pendingPaymentTimeoutMin" INTEGER NOT NULL DEFAULT 15,
    "minCancelHours" INTEGER NOT NULL DEFAULT 1,
    "allowOnSitePayment" BOOLEAN NOT NULL DEFAULT true,
    "allowOnlinePayment" BOOLEAN NOT NULL DEFAULT true,
    "enforceOnlineOnStrikes" BOOLEAN NOT NULL DEFAULT true,
    "maxNoShowStrikes" INTEGER NOT NULL DEFAULT 3,
    "noShowExpirationDays" INTEGER NOT NULL DEFAULT 60,
    "autoUnblockOnClear" BOOLEAN NOT NULL DEFAULT true,
    "vipDiscountEnabled" BOOLEAN NOT NULL DEFAULT true,
    "noShowFeeAmount" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "lateCancelFeeAmount" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "termsOfService" TEXT,
    "privacyPolicy" TEXT,
    "cancellationPolicy" TEXT,
    "moduleInventoryEnabled" BOOLEAN NOT NULL DEFAULT true,
    "moduleVipClubEnabled" BOOLEAN NOT NULL DEFAULT true,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "googleReviewUrl" TEXT,
    "reviewPromptEnabled" BOOLEAN NOT NULL DEFAULT false,
    "reviewPromptDelayHours" INTEGER NOT NULL DEFAULT 3,

    CONSTRAINT "SalonSettings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SalonOpeningHour" (
    "dayOfWeek" INTEGER NOT NULL,
    "isOpen" BOOLEAN NOT NULL DEFAULT true,
    "openMinute" INTEGER NOT NULL DEFAULT 540,
    "closeMinute" INTEGER NOT NULL DEFAULT 1200,

    CONSTRAINT "SalonOpeningHour_pkey" PRIMARY KEY ("dayOfWeek")
);

-- CreateTable
CREATE TABLE "ContactInquiry" (
    "id" TEXT NOT NULL,
    "number" SERIAL NOT NULL,
    "userId" TEXT,
    "name" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "phone" TEXT,
    "subject" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "reply" TEXT,
    "status" TEXT NOT NULL DEFAULT 'NEW',
    "repliedAt" TIMESTAMP(3),
    "repliedById" TEXT,
    "closedAt" TIMESTAMP(3),
    "closedBy" TEXT,
    "clientLastReadAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ContactInquiry_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "InquiryMessage" (
    "id" TEXT NOT NULL,
    "inquiryId" TEXT NOT NULL,
    "authorRole" TEXT NOT NULL,
    "authorId" TEXT,
    "body" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "InquiryMessage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Chair" (
    "id" TEXT NOT NULL,
    "number" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Chair_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Segment" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "filterJson" JSONB NOT NULL,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Segment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CashShiftClose" (
    "id" TEXT NOT NULL,
    "closedByUserId" TEXT NOT NULL,
    "openingCash" DECIMAL(10,2) NOT NULL,
    "expectedCash" DECIMAL(10,2) NOT NULL,
    "actualCash" DECIMAL(10,2) NOT NULL,
    "difference" DECIMAL(10,2) NOT NULL,
    "notes" TEXT,
    "closedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CashShiftClose_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ClientBarberRestriction" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "barberId" TEXT NOT NULL,
    "reason" TEXT,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ClientBarberRestriction_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BarberCommissionRate" (
    "id" TEXT NOT NULL,
    "barberId" TEXT NOT NULL,
    "serviceCommissionPercent" DECIMAL(5,2) NOT NULL DEFAULT 40.00,
    "productCommissionPercent" DECIMAL(5,2) NOT NULL DEFAULT 10.00,
    "effectiveFrom" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BarberCommissionRate_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TimeSlotBlock" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "category" TEXT NOT NULL DEFAULT 'TECHNICAL',
    "scope" "BlockScope" NOT NULL DEFAULT 'SALON',
    "barberIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "startDate" TEXT,
    "endDate" TEXT,
    "startMinute" INTEGER NOT NULL DEFAULT 0,
    "endMinute" INTEGER NOT NULL DEFAULT 1440,
    "isAllDay" BOOLEAN NOT NULL DEFAULT false,
    "isRecurring" BOOLEAN NOT NULL DEFAULT false,
    "daysOfWeek" INTEGER[] DEFAULT ARRAY[]::INTEGER[],
    "dayOfWeek" INTEGER,
    "reason" TEXT,
    "clientMessage" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TimeSlotBlock_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SalonHoliday" (
    "id" TEXT NOT NULL,
    "date" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "isClosed" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SalonHoliday_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StaffInvitation" (
    "id" TEXT NOT NULL,
    "token" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "roleId" TEXT NOT NULL,
    "roleName" TEXT,
    "inviteLink" TEXT,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StaffInvitation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MembershipBenefitQuota" (
    "id" TEXT NOT NULL,
    "planId" TEXT NOT NULL,
    "serviceId" TEXT,
    "fullServicesCount" INTEGER NOT NULL DEFAULT 1,
    "refreshServicesCount" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MembershipBenefitQuota_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SubscriptionUsage" (
    "id" TEXT NOT NULL,
    "subscriptionId" TEXT NOT NULL,
    "quotaId" TEXT,
    "reservationId" TEXT NOT NULL,
    "benefitType" TEXT NOT NULL DEFAULT 'FULL_SERVICE',
    "usedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SubscriptionUsage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WaitlistEntry" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "userEmail" TEXT,
    "userName" TEXT,
    "userPhone" TEXT,
    "barberId" TEXT NOT NULL,
    "barberName" TEXT,
    "targetDate" TEXT,
    "timeRange" TEXT NOT NULL DEFAULT 'ALL_DAY',
    "serviceIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "serviceNames" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "status" TEXT NOT NULL DEFAULT 'WAITING',
    "offeredSlot" JSONB,
    "currentReservationId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "WaitlistEntry_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CommunicationTemplate" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "priority" TEXT NOT NULL DEFAULT 'INFO',
    "imageUrl" TEXT,
    "buttonText" TEXT,
    "buttonUrl" TEXT,
    "buttons" JSONB,
    "isSystem" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CommunicationTemplate_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "NotificationCampaign" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "imageUrl" TEXT,
    "buttons" JSONB,
    "targetFilter" JSONB,
    "channels" TEXT[] DEFAULT ARRAY['IN_APP']::TEXT[],
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "scheduledAt" TIMESTAMP(3),
    "sentAt" TIMESTAMP(3),
    "totalRecipients" INTEGER NOT NULL DEFAULT 0,
    "deliveredCount" INTEGER NOT NULL DEFAULT 0,
    "openedCount" INTEGER NOT NULL DEFAULT 0,
    "clickedCount" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "NotificationCampaign_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "NotificationDeliveryLog" (
    "id" TEXT NOT NULL,
    "campaignId" TEXT,
    "referenceId" TEXT,
    "userId" TEXT,
    "channel" TEXT NOT NULL,
    "recipient" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "error" TEXT,
    "metadata" JSONB,
    "providerMessageId" TEXT,
    "sentAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "NotificationDeliveryLog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ReminderRuleSet" (
    "id" TEXT NOT NULL DEFAULT 'default',
    "reminderHoursBefore" INTEGER NOT NULL DEFAULT 2,
    "followUpHoursAfter" INTEGER NOT NULL DEFAULT 2,
    "vipExpiryDaysBefore" INTEGER NOT NULL DEFAULT 3,
    "sendEmailConfirmations" BOOLEAN NOT NULL DEFAULT true,
    "sendInAppAlerts" BOOLEAN NOT NULL DEFAULT true,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ReminderRuleSet_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RateLimitEvent" (
    "id" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RateLimitEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TimeOffRequest" (
    "id" TEXT NOT NULL,
    "barberId" TEXT NOT NULL,
    "startDate" TEXT NOT NULL,
    "endDate" TEXT NOT NULL,
    "reason" TEXT,
    "status" "TimeOffStatus" NOT NULL DEFAULT 'PENDING',
    "reviewedById" TEXT,
    "reviewedAt" TIMESTAMP(3),
    "reviewNote" TEXT,
    "dayOffId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TimeOffRequest_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AbuseLedger" (
    "phoneHash" TEXT NOT NULL,
    "noShowCount" INTEGER NOT NULL DEFAULT 0,
    "lastNoShowAt" TIMESTAMP(3),
    "lateCancelCount" INTEGER NOT NULL DEFAULT 0,
    "isBlocked" BOOLEAN NOT NULL DEFAULT false,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AbuseLedger_pkey" PRIMARY KEY ("phoneHash")
);

-- CreateTable
CREATE TABLE "DiscountCode" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "kind" "DiscountCodeKind" NOT NULL DEFAULT 'GENERAL',
    "userId" TEXT,
    "discountType" "DiscountType" NOT NULL,
    "value" DECIMAL(10,2) NOT NULL,
    "maxUses" INTEGER,
    "perUserLimit" INTEGER NOT NULL DEFAULT 1,
    "validFrom" TIMESTAMP(3),
    "validUntil" TIMESTAMP(3),
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "description" TEXT,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DiscountCode_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DiscountCodeRedemption" (
    "id" TEXT NOT NULL,
    "codeId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "reservationId" TEXT NOT NULL,
    "amount" DECIMAL(10,2) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DiscountCodeRedemption_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "_BarberToService" (
    "A" TEXT NOT NULL,
    "B" TEXT NOT NULL,

    CONSTRAINT "_BarberToService_AB_pkey" PRIMARY KEY ("A","B")
);

-- CreateTable
CREATE TABLE "_ServiceAddons" (
    "A" TEXT NOT NULL,
    "B" TEXT NOT NULL,

    CONSTRAINT "_ServiceAddons_AB_pkey" PRIMARY KEY ("A","B")
);

-- CreateTable
CREATE TABLE "_ComboItems" (
    "A" TEXT NOT NULL,
    "B" TEXT NOT NULL,

    CONSTRAINT "_ComboItems_AB_pkey" PRIMARY KEY ("A","B")
);

-- CreateIndex
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");

-- CreateIndex
CREATE UNIQUE INDEX "User_unsubscribeToken_key" ON "User"("unsubscribeToken");

-- CreateIndex
CREATE UNIQUE INDEX "User_stripeCustomerId_key" ON "User"("stripeCustomerId");

-- CreateIndex
CREATE INDEX "User_phoneBody_idx" ON "User"("phoneBody");

-- CreateIndex
CREATE UNIQUE INDEX "ClientCutProfile_userId_key" ON "ClientCutProfile"("userId");

-- CreateIndex
CREATE INDEX "ClientCutProfile_updatedById_idx" ON "ClientCutProfile"("updatedById");

-- CreateIndex
CREATE INDEX "AuditLog_entity_entityId_idx" ON "AuditLog"("entity", "entityId");

-- CreateIndex
CREATE INDEX "AuditLog_userId_createdAt_idx" ON "AuditLog"("userId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "DataGridSavedView_userId_gridKey_name_key" ON "DataGridSavedView"("userId", "gridKey", "name");

-- CreateIndex
CREATE UNIQUE INDEX "StaffRole_name_key" ON "StaffRole"("name");

-- CreateIndex
CREATE UNIQUE INDEX "Barber_userId_key" ON "Barber"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "Barber_slug_key" ON "Barber"("slug");

-- CreateIndex
CREATE UNIQUE INDEX "BarberProfile_barberId_key" ON "BarberProfile"("barberId");

-- CreateIndex
CREATE INDEX "PortfolioItem_status_createdAt_idx" ON "PortfolioItem"("status", "createdAt");

-- CreateIndex
CREATE INDEX "BarberServiceOverride_serviceId_idx" ON "BarberServiceOverride"("serviceId");

-- CreateIndex
CREATE INDEX "BarberServiceOverride_barberId_idx" ON "BarberServiceOverride"("barberId");

-- CreateIndex
CREATE UNIQUE INDEX "BarberServiceOverride_barberId_serviceId_key" ON "BarberServiceOverride"("barberId", "serviceId");

-- CreateIndex
CREATE UNIQUE INDEX "BarberSchedule_barberId_dayOfWeek_key" ON "BarberSchedule"("barberId", "dayOfWeek");

-- CreateIndex
CREATE INDEX "BarberBreak_scheduleId_idx" ON "BarberBreak"("scheduleId");

-- CreateIndex
CREATE INDEX "BarberDayOff_barberId_startDate_endDate_idx" ON "BarberDayOff"("barberId", "startDate", "endDate");

-- CreateIndex
CREATE INDEX "BarberSubstitution_absentBarberId_startDate_endDate_idx" ON "BarberSubstitution"("absentBarberId", "startDate", "endDate");

-- CreateIndex
CREATE INDEX "BarberSubstitution_substituteBarberId_startDate_endDate_idx" ON "BarberSubstitution"("substituteBarberId", "startDate", "endDate");

-- CreateIndex
CREATE INDEX "BarberDayOverride_date_idx" ON "BarberDayOverride"("date");

-- CreateIndex
CREATE UNIQUE INDEX "BarberDayOverride_barberId_date_key" ON "BarberDayOverride"("barberId", "date");

-- CreateIndex
CREATE UNIQUE INDEX "ReservationChangeOffer_tokenHash_key" ON "ReservationChangeOffer"("tokenHash");

-- CreateIndex
CREATE INDEX "ReservationChangeOffer_reservationId_status_idx" ON "ReservationChangeOffer"("reservationId", "status");

-- CreateIndex
CREATE INDEX "Reservation_barberId_status_startTime_endTime_idx" ON "Reservation"("barberId", "status", "startTime", "endTime");

-- CreateIndex
CREATE INDEX "Reservation_chairId_startTime_endTime_idx" ON "Reservation"("chairId", "startTime", "endTime");

-- CreateIndex
CREATE INDEX "Reservation_status_paymentExpiresAt_idx" ON "Reservation"("status", "paymentExpiresAt");

-- CreateIndex
CREATE INDEX "Reservation_userId_startTime_idx" ON "Reservation"("userId", "startTime");

-- CreateIndex
CREATE INDEX "ReservationService_serviceId_idx" ON "ReservationService"("serviceId");

-- CreateIndex
CREATE INDEX "ReservationService_promotionId_idx" ON "ReservationService"("promotionId");

-- CreateIndex
CREATE UNIQUE INDEX "ReservationService_reservationId_serviceId_key" ON "ReservationService"("reservationId", "serviceId");

-- CreateIndex
CREATE UNIQUE INDEX "Review_reservationId_key" ON "Review"("reservationId");

-- CreateIndex
CREATE INDEX "Review_barberId_idx" ON "Review"("barberId");

-- CreateIndex
CREATE INDEX "Review_isApproved_idx" ON "Review"("isApproved");

-- CreateIndex
CREATE INDEX "PublicFaqItem_order_idx" ON "PublicFaqItem"("order");

-- CreateIndex
CREATE INDEX "PublicFaqItem_category_idx" ON "PublicFaqItem"("category");

-- CreateIndex
CREATE UNIQUE INDEX "MembershipPlan_name_key" ON "MembershipPlan"("name");

-- CreateIndex
CREATE UNIQUE INDEX "UserSubscription_stripeSubscriptionId_key" ON "UserSubscription"("stripeSubscriptionId");

-- CreateIndex
CREATE INDEX "UserSubscription_userId_idx" ON "UserSubscription"("userId");

-- CreateIndex
CREATE INDEX "UserSubscription_planId_idx" ON "UserSubscription"("planId");

-- CreateIndex
CREATE INDEX "Notification_userId_isRead_idx" ON "Notification"("userId", "isRead");

-- CreateIndex
CREATE INDEX "Notification_userId_createdAt_idx" ON "Notification"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "Product_isActive_category_idx" ON "Product"("isActive", "category");

-- CreateIndex
CREATE INDEX "StockCount_createdAt_idx" ON "StockCount"("createdAt");

-- CreateIndex
CREATE INDEX "StockMovement_productId_createdAt_idx" ON "StockMovement"("productId", "createdAt");

-- CreateIndex
CREATE INDEX "StockMovement_type_createdAt_idx" ON "StockMovement"("type", "createdAt");

-- CreateIndex
CREATE INDEX "StockMovement_stockCountId_idx" ON "StockMovement"("stockCountId");

-- CreateIndex
CREATE UNIQUE INDEX "Transaction_number_key" ON "Transaction"("number");

-- CreateIndex
CREATE UNIQUE INDEX "Transaction_reservationId_key" ON "Transaction"("reservationId");

-- CreateIndex
CREATE UNIQUE INDEX "Transaction_stripePaymentIntentId_key" ON "Transaction"("stripePaymentIntentId");

-- CreateIndex
CREATE INDEX "Transaction_userId_idx" ON "Transaction"("userId");

-- CreateIndex
CREATE INDEX "Transaction_createdAt_idx" ON "Transaction"("createdAt");

-- CreateIndex
CREATE INDEX "Transaction_refundOfId_idx" ON "Transaction"("refundOfId");

-- CreateIndex
CREATE INDEX "Transaction_barberId_createdAt_idx" ON "Transaction"("barberId", "createdAt");

-- CreateIndex
CREATE INDEX "TransactionPayment_transactionId_idx" ON "TransactionPayment"("transactionId");

-- CreateIndex
CREATE INDEX "TransactionPayment_method_createdAt_idx" ON "TransactionPayment"("method", "createdAt");

-- CreateIndex
CREATE INDEX "SaleItem_promotionId_idx" ON "SaleItem"("promotionId");

-- CreateIndex
CREATE INDEX "PromotionItem_serviceId_idx" ON "PromotionItem"("serviceId");

-- CreateIndex
CREATE UNIQUE INDEX "PromotionItem_promotionId_serviceId_key" ON "PromotionItem"("promotionId", "serviceId");

-- CreateIndex
CREATE INDEX "MembershipPromotionPlan_planId_idx" ON "MembershipPromotionPlan"("planId");

-- CreateIndex
CREATE UNIQUE INDEX "MembershipPromotionPlan_promotionId_planId_key" ON "MembershipPromotionPlan"("promotionId", "planId");

-- CreateIndex
CREATE UNIQUE INDEX "ContactInquiry_number_key" ON "ContactInquiry"("number");

-- CreateIndex
CREATE INDEX "ContactInquiry_userId_updatedAt_idx" ON "ContactInquiry"("userId", "updatedAt");

-- CreateIndex
CREATE INDEX "ContactInquiry_status_idx" ON "ContactInquiry"("status");

-- CreateIndex
CREATE INDEX "InquiryMessage_inquiryId_createdAt_idx" ON "InquiryMessage"("inquiryId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "Chair_number_key" ON "Chair"("number");

-- CreateIndex
CREATE UNIQUE INDEX "Segment_name_key" ON "Segment"("name");

-- CreateIndex
CREATE INDEX "CashShiftClose_closedAt_idx" ON "CashShiftClose"("closedAt");

-- CreateIndex
CREATE UNIQUE INDEX "ClientBarberRestriction_userId_barberId_key" ON "ClientBarberRestriction"("userId", "barberId");

-- CreateIndex
CREATE INDEX "BarberCommissionRate_barberId_effectiveFrom_idx" ON "BarberCommissionRate"("barberId", "effectiveFrom");

-- CreateIndex
CREATE UNIQUE INDEX "StaffInvitation_token_key" ON "StaffInvitation"("token");

-- CreateIndex
CREATE UNIQUE INDEX "MembershipBenefitQuota_planId_serviceId_key" ON "MembershipBenefitQuota"("planId", "serviceId");

-- CreateIndex
CREATE UNIQUE INDEX "SubscriptionUsage_reservationId_key" ON "SubscriptionUsage"("reservationId");

-- CreateIndex
CREATE INDEX "SubscriptionUsage_subscriptionId_idx" ON "SubscriptionUsage"("subscriptionId");

-- CreateIndex
CREATE INDEX "WaitlistEntry_barberId_status_idx" ON "WaitlistEntry"("barberId", "status");

-- CreateIndex
CREATE INDEX "WaitlistEntry_targetDate_status_idx" ON "WaitlistEntry"("targetDate", "status");

-- CreateIndex
CREATE INDEX "WaitlistEntry_userId_status_idx" ON "WaitlistEntry"("userId", "status");

-- CreateIndex
CREATE INDEX "NotificationCampaign_createdAt_idx" ON "NotificationCampaign"("createdAt");

-- CreateIndex
CREATE INDEX "NotificationCampaign_status_idx" ON "NotificationCampaign"("status");

-- CreateIndex
CREATE INDEX "NotificationDeliveryLog_sentAt_status_idx" ON "NotificationDeliveryLog"("sentAt", "status");

-- CreateIndex
CREATE INDEX "NotificationDeliveryLog_campaignId_idx" ON "NotificationDeliveryLog"("campaignId");

-- CreateIndex
CREATE INDEX "NotificationDeliveryLog_campaignId_status_idx" ON "NotificationDeliveryLog"("campaignId", "status");

-- CreateIndex
CREATE INDEX "NotificationDeliveryLog_referenceId_channel_idx" ON "NotificationDeliveryLog"("referenceId", "channel");

-- CreateIndex
CREATE INDEX "NotificationDeliveryLog_providerMessageId_idx" ON "NotificationDeliveryLog"("providerMessageId");

-- CreateIndex
CREATE INDEX "RateLimitEvent_key_createdAt_idx" ON "RateLimitEvent"("key", "createdAt");

-- CreateIndex
CREATE INDEX "TimeOffRequest_barberId_status_idx" ON "TimeOffRequest"("barberId", "status");

-- CreateIndex
CREATE INDEX "TimeOffRequest_status_startDate_idx" ON "TimeOffRequest"("status", "startDate");

-- CreateIndex
CREATE INDEX "AbuseLedger_expiresAt_idx" ON "AbuseLedger"("expiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "DiscountCode_code_key" ON "DiscountCode"("code");

-- CreateIndex
CREATE INDEX "DiscountCode_userId_idx" ON "DiscountCode"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "DiscountCodeRedemption_reservationId_key" ON "DiscountCodeRedemption"("reservationId");

-- CreateIndex
CREATE INDEX "DiscountCodeRedemption_codeId_idx" ON "DiscountCodeRedemption"("codeId");

-- CreateIndex
CREATE INDEX "DiscountCodeRedemption_userId_idx" ON "DiscountCodeRedemption"("userId");

-- CreateIndex
CREATE INDEX "_BarberToService_B_index" ON "_BarberToService"("B");

-- CreateIndex
CREATE INDEX "_ServiceAddons_B_index" ON "_ServiceAddons"("B");

-- CreateIndex
CREATE INDEX "_ComboItems_B_index" ON "_ComboItems"("B");

-- AddForeignKey
ALTER TABLE "User" ADD CONSTRAINT "User_staffRoleId_fkey" FOREIGN KEY ("staffRoleId") REFERENCES "StaffRole"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "User" ADD CONSTRAINT "User_favoriteBarberId_fkey" FOREIGN KEY ("favoriteBarberId") REFERENCES "Barber"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ClientCutProfile" ADD CONSTRAINT "ClientCutProfile_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ClientCutProfile" ADD CONSTRAINT "ClientCutProfile_updatedById_fkey" FOREIGN KEY ("updatedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AuditLog" ADD CONSTRAINT "AuditLog_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DataGridSavedView" ADD CONSTRAINT "DataGridSavedView_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Barber" ADD CONSTRAINT "Barber_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Barber" ADD CONSTRAINT "Barber_defaultChairId_fkey" FOREIGN KEY ("defaultChairId") REFERENCES "Chair"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BarberProfile" ADD CONSTRAINT "BarberProfile_barberId_fkey" FOREIGN KEY ("barberId") REFERENCES "Barber"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PortfolioItem" ADD CONSTRAINT "PortfolioItem_barberId_fkey" FOREIGN KEY ("barberId") REFERENCES "Barber"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BarberServiceOverride" ADD CONSTRAINT "BarberServiceOverride_barberId_fkey" FOREIGN KEY ("barberId") REFERENCES "Barber"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BarberServiceOverride" ADD CONSTRAINT "BarberServiceOverride_serviceId_fkey" FOREIGN KEY ("serviceId") REFERENCES "Service"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BarberSchedule" ADD CONSTRAINT "BarberSchedule_barberId_fkey" FOREIGN KEY ("barberId") REFERENCES "Barber"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BarberBreak" ADD CONSTRAINT "BarberBreak_scheduleId_fkey" FOREIGN KEY ("scheduleId") REFERENCES "BarberSchedule"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BarberDayOff" ADD CONSTRAINT "BarberDayOff_barberId_fkey" FOREIGN KEY ("barberId") REFERENCES "Barber"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BarberSubstitution" ADD CONSTRAINT "BarberSubstitution_absentBarberId_fkey" FOREIGN KEY ("absentBarberId") REFERENCES "Barber"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BarberSubstitution" ADD CONSTRAINT "BarberSubstitution_substituteBarberId_fkey" FOREIGN KEY ("substituteBarberId") REFERENCES "Barber"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BarberDayOverride" ADD CONSTRAINT "BarberDayOverride_barberId_fkey" FOREIGN KEY ("barberId") REFERENCES "Barber"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BarberDayOverride" ADD CONSTRAINT "BarberDayOverride_templateId_fkey" FOREIGN KEY ("templateId") REFERENCES "ShiftTemplate"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReservationChangeOffer" ADD CONSTRAINT "ReservationChangeOffer_reservationId_fkey" FOREIGN KEY ("reservationId") REFERENCES "Reservation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Reservation" ADD CONSTRAINT "Reservation_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Reservation" ADD CONSTRAINT "Reservation_barberId_fkey" FOREIGN KEY ("barberId") REFERENCES "Barber"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Reservation" ADD CONSTRAINT "Reservation_chairId_fkey" FOREIGN KEY ("chairId") REFERENCES "Chair"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReservationService" ADD CONSTRAINT "ReservationService_reservationId_fkey" FOREIGN KEY ("reservationId") REFERENCES "Reservation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReservationService" ADD CONSTRAINT "ReservationService_serviceId_fkey" FOREIGN KEY ("serviceId") REFERENCES "Service"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReservationService" ADD CONSTRAINT "ReservationService_promotionId_fkey" FOREIGN KEY ("promotionId") REFERENCES "Promotion"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Review" ADD CONSTRAINT "Review_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Review" ADD CONSTRAINT "Review_barberId_fkey" FOREIGN KEY ("barberId") REFERENCES "Barber"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Review" ADD CONSTRAINT "Review_reservationId_fkey" FOREIGN KEY ("reservationId") REFERENCES "Reservation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UserSubscription" ADD CONSTRAINT "UserSubscription_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UserSubscription" ADD CONSTRAINT "UserSubscription_planId_fkey" FOREIGN KEY ("planId") REFERENCES "MembershipPlan"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Notification" ADD CONSTRAINT "Notification_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StockMovement" ADD CONSTRAINT "StockMovement_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StockMovement" ADD CONSTRAINT "StockMovement_stockCountId_fkey" FOREIGN KEY ("stockCountId") REFERENCES "StockCount"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Transaction" ADD CONSTRAINT "Transaction_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Transaction" ADD CONSTRAINT "Transaction_reservationId_fkey" FOREIGN KEY ("reservationId") REFERENCES "Reservation"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Transaction" ADD CONSTRAINT "Transaction_barberId_fkey" FOREIGN KEY ("barberId") REFERENCES "Barber"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Transaction" ADD CONSTRAINT "Transaction_refundOfId_fkey" FOREIGN KEY ("refundOfId") REFERENCES "Transaction"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TransactionPayment" ADD CONSTRAINT "TransactionPayment_transactionId_fkey" FOREIGN KEY ("transactionId") REFERENCES "Transaction"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SaleItem" ADD CONSTRAINT "SaleItem_transactionId_fkey" FOREIGN KEY ("transactionId") REFERENCES "Transaction"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SaleItem" ADD CONSTRAINT "SaleItem_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SaleItem" ADD CONSTRAINT "SaleItem_promotionId_fkey" FOREIGN KEY ("promotionId") REFERENCES "Promotion"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PromotionItem" ADD CONSTRAINT "PromotionItem_promotionId_fkey" FOREIGN KEY ("promotionId") REFERENCES "Promotion"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PromotionItem" ADD CONSTRAINT "PromotionItem_serviceId_fkey" FOREIGN KEY ("serviceId") REFERENCES "Service"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MembershipPromotionPlan" ADD CONSTRAINT "MembershipPromotionPlan_promotionId_fkey" FOREIGN KEY ("promotionId") REFERENCES "Promotion"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MembershipPromotionPlan" ADD CONSTRAINT "MembershipPromotionPlan_planId_fkey" FOREIGN KEY ("planId") REFERENCES "MembershipPlan"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ContactInquiry" ADD CONSTRAINT "ContactInquiry_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InquiryMessage" ADD CONSTRAINT "InquiryMessage_inquiryId_fkey" FOREIGN KEY ("inquiryId") REFERENCES "ContactInquiry"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CashShiftClose" ADD CONSTRAINT "CashShiftClose_closedByUserId_fkey" FOREIGN KEY ("closedByUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ClientBarberRestriction" ADD CONSTRAINT "ClientBarberRestriction_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ClientBarberRestriction" ADD CONSTRAINT "ClientBarberRestriction_barberId_fkey" FOREIGN KEY ("barberId") REFERENCES "Barber"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BarberCommissionRate" ADD CONSTRAINT "BarberCommissionRate_barberId_fkey" FOREIGN KEY ("barberId") REFERENCES "Barber"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MembershipBenefitQuota" ADD CONSTRAINT "MembershipBenefitQuota_planId_fkey" FOREIGN KEY ("planId") REFERENCES "MembershipPlan"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SubscriptionUsage" ADD CONSTRAINT "SubscriptionUsage_subscriptionId_fkey" FOREIGN KEY ("subscriptionId") REFERENCES "UserSubscription"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SubscriptionUsage" ADD CONSTRAINT "SubscriptionUsage_quotaId_fkey" FOREIGN KEY ("quotaId") REFERENCES "MembershipBenefitQuota"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SubscriptionUsage" ADD CONSTRAINT "SubscriptionUsage_reservationId_fkey" FOREIGN KEY ("reservationId") REFERENCES "Reservation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "NotificationDeliveryLog" ADD CONSTRAINT "NotificationDeliveryLog_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "NotificationCampaign"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TimeOffRequest" ADD CONSTRAINT "TimeOffRequest_barberId_fkey" FOREIGN KEY ("barberId") REFERENCES "Barber"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TimeOffRequest" ADD CONSTRAINT "TimeOffRequest_reviewedById_fkey" FOREIGN KEY ("reviewedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DiscountCode" ADD CONSTRAINT "DiscountCode_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DiscountCodeRedemption" ADD CONSTRAINT "DiscountCodeRedemption_codeId_fkey" FOREIGN KEY ("codeId") REFERENCES "DiscountCode"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DiscountCodeRedemption" ADD CONSTRAINT "DiscountCodeRedemption_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DiscountCodeRedemption" ADD CONSTRAINT "DiscountCodeRedemption_reservationId_fkey" FOREIGN KEY ("reservationId") REFERENCES "Reservation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "_BarberToService" ADD CONSTRAINT "_BarberToService_A_fkey" FOREIGN KEY ("A") REFERENCES "Barber"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "_BarberToService" ADD CONSTRAINT "_BarberToService_B_fkey" FOREIGN KEY ("B") REFERENCES "Service"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "_ServiceAddons" ADD CONSTRAINT "_ServiceAddons_A_fkey" FOREIGN KEY ("A") REFERENCES "Service"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "_ServiceAddons" ADD CONSTRAINT "_ServiceAddons_B_fkey" FOREIGN KEY ("B") REFERENCES "Service"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "_ComboItems" ADD CONSTRAINT "_ComboItems_A_fkey" FOREIGN KEY ("A") REFERENCES "Service"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "_ComboItems" ADD CONSTRAINT "_ComboItems_B_fkey" FOREIGN KEY ("B") REFERENCES "Service"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Domyślne ustawienia przypomnień (jeden wiersz 'default', aplikacja tylko go aktualizuje)
INSERT INTO "ReminderRuleSet" ("id", "updatedAt") VALUES ('default', CURRENT_TIMESTAMP);

-- Godziny otwarcia: pon.–sob. 8:00–16:00, niedziela zamknięte (do zmiany w Ustawieniach salonu)
INSERT INTO "SalonOpeningHour" ("dayOfWeek", "isOpen", "openMinute", "closeMinute")
SELECT d, d <> 7, 480, 960 FROM generate_series(1, 7) AS d;

-- Szablony zmian w grafiku miesięcznym: Rano, Popołudnie, Cały dzień
INSERT INTO "ShiftTemplate" ("id", "name", "shortLabel", "startMinute", "endMinute", "breaks", "color", "sortOrder", "updatedAt") VALUES
    ('shift_morning',   'Rano',       'R', 480, 960,  '[{"startMinute":720,"endMinute":750,"name":"Przerwa"}]', '#06b6d4', 1, CURRENT_TIMESTAMP),
    ('shift_afternoon', 'Popołudnie', 'P', 720, 1200, '[{"startMinute":930,"endMinute":960,"name":"Przerwa"}]', '#8b5cf6', 2, CURRENT_TIMESTAMP),
    ('shift_full',      'Cały dzień', 'C', 540, 1140, '[{"startMinute":780,"endMinute":810,"name":"Przerwa"}]', '#e9c176', 3, CURRENT_TIMESTAMP);

-- Startowe pytania FAQ na stronie kontaktu (edytowalne w CMS)
INSERT INTO "PublicFaqItem" ("id", "question", "answer", "category", "order", "isPublished", "createdAt", "updatedAt") VALUES
    ('faq_seed_01', 'Czy muszę rezerwować wizytę z wyprzedzeniem i czy możliwa jest wizyta ''z ulicy''?', 'Najpewniej jest zarezerwować wizytę online — wtedy masz gwarancję terminu i przyjęcia bez czekania. Jeśli w danej chwili któryś barber ma wolne okno, przyjmiemy Cię także bez rezerwacji, ale nie możemy tego zagwarantować.', 'REZERWACJE', 0, true, NOW(), NOW()),
    ('faq_seed_02', 'Jakie metody płatności są akceptowane na miejscu w salonie?', 'W salonie Fresh Cut zapłacisz zbliżeniowo kartą płatniczą, BLIK-iem, telefonem lub zegarkiem, a także gotówką. Dla klientów korzystających z subskrypcji członkowskiej (Membership) rozliczenie następuje automatycznie online raz w miesiącu.', 'PLATNOSCI', 1, true, NOW(), NOW()),
    ('faq_seed_03', 'Ile czasu przed umówioną wizytą powinienem się pojawić?', 'Najlepiej pojawić się około 5–10 minut przed wyznaczoną godziną. W tym czasie możesz spokojnie odwiesić okrycie, napić się dobrej kawy lub wody i przygotować się do strzyżenia.', 'REZERWACJE', 2, true, NOW(), NOW()),
    ('faq_seed_04', 'Co zrobić, jeśli muszę odwołać lub przełożyć wizytę?', 'Możesz bezpłatnie anulować lub przenieść wizytę na inny termin bezpośrednio w panelu klienta do 1 godziny przed planowanym rozpoczęciem. W przypadku nagłych sytuacji prosimy o bezpośredni kontakt telefoniczny.', 'REZERWACJE', 3, true, NOW(), NOW()),
    ('faq_seed_05', 'Gdzie dokładnie znajduje się salon i czy w pobliżu jest dostępny parking?', 'Nasz salon mieści się przy al. Grunwaldzkiej 238A w Gdańsku (parter budynku Uniwersytetu WSB Merito, tuż obok głównej recepcji). Klienci mogą korzystać z bezpłatnych miejsc parkingowych dostępnych na terenie kampusu.', 'OGOLNE', 4, true, NOW(), NOW()),
    ('faq_seed_06', 'Czy przed strzyżeniem włosów powinienem umyć głowę w domu?', 'Nie ma takiej potrzeby – dwukrotne, relaksacyjne mycie głowy przed i po strzyżeniu wraz z aplikacją profesjonalnych kosmetyków barberskich jest wliczone w standard każdej usługi strzyżenia w naszym salonie.', 'USLUGI', 5, true, NOW(), NOW()),
    ('faq_seed_07', 'Jak przygotować brodę przed wizytą na trymowanie lub konturowanie?', 'Wystarczy, że zarost będzie czysty i wysuszony. Nie podcinaj go samodzielnie przed wizytą – barber oceni naturalny kierunek wzrostu i dobierze geometrię brody idealnie pod proporcje Twojej twarzy.', 'USLUGI', 6, true, NOW(), NOW()),
    ('faq_seed_08', 'Czym różni się subskrypcja członkowska (Membership) od tradycyjnej pojedynczej wizyty?', 'Subskrypcja to stały, wygodny miesięczny abonament, który zapewnia pakiet regularnych wizyt w zauważalnie niższej cenie oraz zniżkę na kosmetyki do stylizacji kupowane w salonie (płatność i odbiór na miejscu). Terminy rezerwuje się w tym samym kalendarzu online, a po zakończonej usłudze po prostu wstajesz z fotela bez wyciągania portfela.', 'VIP', 7, true, NOW(), NOW()),
    ('faq_seed_09', 'Czy świadczycie usługi dla dzieci i młodzieży?', 'Tak, z przyjemnością strzyżemy również młodszych dżentelmenów. W naszej ofercie znajdziesz dedykowaną usługę ''Strzyżenie Junior'', w której podchodzimy do młodych klientów z taką samą cierpliwością i najwyższą precyzją.', 'USLUGI', 8, true, NOW(), NOW()),
    ('faq_seed_10', 'Jak dobrać fryzurę, jeśli sam nie wiem, co będzie mi najlepiej pasować?', 'Każdą wizytę zaczynamy od krótkiej konsultacji. Barber analizuje strukturę Twojego włosa, kształt czaszki, rysy twarzy oraz codzienny styl życia, po czym proponuje wariant, w którym będziesz wyglądać i czuć się pewnie.', 'USLUGI', 9, true, NOW(), NOW());

-- Włącza RLS na wszystkich tabelach: brak dostępu przez publiczne API Supabase, aplikacja łączy się jako właściciel bazy
DO $$
DECLARE
    t record;
BEGIN
    FOR t IN SELECT tablename FROM pg_tables WHERE schemaname = 'public' LOOP
        EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t.tablename);
    END LOOP;
END $$;
