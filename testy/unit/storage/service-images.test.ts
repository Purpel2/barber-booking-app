import { describe, it, expect, vi, beforeEach } from "vitest";
import { sanitizeFileName, isBase64Image, parseBase64Image, uploadServiceImage, MAX_IMAGE_SIZE_BYTES } from "@/lib/storage/service-images";
import { uploadServiceImageAction } from "@/app/admin/services/actions";
import { migrateBase64Images } from "@/prisma/scripts/migrate-base64-images";

const WEBP_BYTES = Buffer.concat([Buffer.from("RIFF"), Buffer.alloc(4), Buffer.from("WEBPVP8 ")]);
import { prisma } from "@/lib/prisma";
import * as permissions from "@/lib/auth/permissions";
import * as auditLoggerModule from "@/lib/admin/audit-logger";
import { createClient } from "@supabase/supabase-js";

vi.mock("@supabase/supabase-js", () => ({
    createClient: vi.fn(),
}));

vi.mock("@/lib/prisma", () => ({
    prisma: {
        service: {
            findMany: vi.fn(),
            update: vi.fn(),
        },
        product: {
            findMany: vi.fn(),
            update: vi.fn(),
        },
    },
}));

vi.mock("next/cache", () => ({
    revalidatePath: vi.fn(),
}));

describe("Zdjęcia usług w Supabase Storage", () => {
    beforeEach(() => {
        vi.clearAllMocks();
        vi.spyOn(permissions, "assertPermission").mockResolvedValue(undefined as never);
        vi.spyOn(auditLoggerModule, "recordAuditLog").mockResolvedValue(undefined as never);
    });

    describe("1. Pomocniki narzędziowe (service-images helpers)", () => {
        it("sanitizeFileName czyści nazwę pliku z niebezpiecznych znaków", () => {
            const safe = sanitizeFileName("Strzyżenie Męskie + Broda (PRO!) 2026.PNG");
            expect(safe).toContain("strzy-enie-m-skie-broda-pro-2026");
            expect(safe.endsWith(".png")).toBe(true);
        });

        it("isBase64Image poprawnie rozróżnia DataURL Base64 od URL-i CDN / HTTP", () => {
            expect(isBase64Image("data:image/webp;base64,UklGRk...")).toBe(true);
            expect(isBase64Image("data:image/png;base64,iVBORw0KGgoAAA...")).toBe(true);
            expect(isBase64Image("https://xyz.supabase.co/storage/v1/object/public/services/img.webp")).toBe(false);
            expect(isBase64Image("/uploads/services/img.webp")).toBe(false);
            expect(isBase64Image(null)).toBe(false);
            expect(isBase64Image(undefined)).toBe(false);
        });

        it("parseBase64Image prawidłowo wyodrębnia bufor, typ MIME i rozszerzenie", () => {
            const rawBase64 = "data:image/webp;base64,AQIDBA==";
            const parsed = parseBase64Image(rawBase64);

            expect(parsed).not.toBeNull();
            expect(parsed?.mimeType).toBe("image/webp");
            expect(parsed?.extension).toBe("webp");
            expect(parsed?.buffer).toEqual(Buffer.from([1, 2, 3, 4]));
        });

        it("parseBase64Image zwraca null dla niepoprawnego formatu", () => {
            expect(parseBase64Image("https://example.com/image.jpg")).toBeNull();
            expect(parseBase64Image("not-a-base64-string")).toBeNull();
        });
    });

    describe("2. Silnik uploadu (uploadServiceImage)", () => {
        it("odrzuca niedozwolone typy MIME (np. application/pdf)", async () => {
            const result = await uploadServiceImage({
                fileBuffer: Buffer.from("fake-pdf"),
                originalFileName: "document.pdf",
                contentType: "application/pdf",
            });

            expect(result.success).toBe(false);
            expect(result.error).toContain("Niedozwolony format");
        });

        it("odrzuca pliki przekraczające limit 5 MB", async () => {
            const oversizedBuffer = Buffer.alloc(MAX_IMAGE_SIZE_BYTES + 1024);

            const result = await uploadServiceImage({
                fileBuffer: oversizedBuffer,
                originalFileName: "giant.png",
                contentType: "image/png",
            });

            expect(result.success).toBe(false);
            expect(result.error).toContain("5 MB");
        });

        it("pomyślnie wysyła plik do Supabase Storage gdy klient jest skonfigurowany", async () => {
            const fakePublicUrl = "https://mock.supabase.co/storage/v1/object/public/services/services/test.webp";
            const mockUpload = vi.fn().mockResolvedValue({ data: { path: "services/test.webp" }, error: null });
            const mockGetPublicUrl = vi.fn().mockReturnValue({ data: { publicUrl: fakePublicUrl } });

            vi.mocked(createClient).mockReturnValueOnce({
                storage: {
                    from: vi.fn().mockReturnValue({
                        upload: mockUpload,
                        getPublicUrl: mockGetPublicUrl,
                    }),
                },
            } as never);

            const result = await uploadServiceImage({
                fileBuffer: WEBP_BYTES,
                originalFileName: "test.webp",
                contentType: "image/webp",
            });

            expect(result.success).toBe(true);
            expect(result.url).toBe(fakePublicUrl);
            expect(mockUpload).toHaveBeenCalled();
        });
    });

    describe("3. Akcja serwerowa (uploadServiceImageAction)", () => {
        it("wymaga uprawnienia MANAGE_SERVICES i weryfikuje obecność pliku", async () => {
            const emptyFormData = new FormData();
            const result = await uploadServiceImageAction(emptyFormData);

            expect(permissions.assertPermission).toHaveBeenCalledWith("MANAGE_SERVICES");
            expect(result.success).toBe(false);
            expect(result.error).toContain("Nie przesłano żadnego pliku");
        });

        it("wgrywa plik i rejestruje wpis w audycie", async () => {
            const fakePublicUrl = "https://mock.supabase.co/storage/v1/object/public/services/services/broda.webp";
            const mockUpload = vi.fn().mockResolvedValue({ data: { path: "services/broda.webp" }, error: null });
            const mockGetPublicUrl = vi.fn().mockReturnValue({ data: { publicUrl: fakePublicUrl } });

            vi.mocked(createClient).mockReturnValueOnce({
                storage: {
                    from: vi.fn().mockReturnValue({
                        upload: mockUpload,
                        getPublicUrl: mockGetPublicUrl,
                    }),
                },
            } as never);

            const formData = new FormData();
            const fakeFile = new File([WEBP_BYTES], "broda.webp", { type: "image/webp" });
            formData.append("file", fakeFile);

            const result = await uploadServiceImageAction(formData);

            expect(result.success).toBe(true);
            expect(result.url).toBe(fakePublicUrl);
            expect(auditLoggerModule.recordAuditLog).toHaveBeenCalledWith(
                expect.objectContaining({
                    action: "SERVICE_IMAGE_UPLOADED",
                    entity: "Service",
                    entityId: fakePublicUrl,
                })
            );
        });
    });

    describe("4. Skrypt migracji Base64 -> Supabase Storage (migrateBase64Images)", () => {
        it("wykrywa usługi z Base64, uploaduje do Storage i aktualizuje w bazie", async () => {
            const fakeBase64 = "data:image/webp;base64,UklGRgAAAABXRUJQVlA4IA==";
            const fakeCdnUrl = "https://mock.supabase.co/storage/v1/object/public/services/services/combo.webp";

            vi.mocked(prisma.service.findMany).mockResolvedValueOnce([
                { id: "srv-1", name: "Strzyżenie Combo", imageUrl: fakeBase64 },
                { id: "srv-2", name: "Golenie Brzytwą", imageUrl: "https://images.unsplash.com/photo-1" },
                { id: "srv-3", name: "Cover Siwizny", imageUrl: null },
            ] as never);

            vi.mocked(prisma.product.findMany).mockResolvedValueOnce([] as never);

            const mockUpload = vi.fn().mockResolvedValue({ data: { path: "services/combo.webp" }, error: null });
            const mockGetPublicUrl = vi.fn().mockReturnValue({ data: { publicUrl: fakeCdnUrl } });
            vi.mocked(createClient).mockReturnValue({
                storage: {
                    from: vi.fn().mockReturnValue({
                        upload: mockUpload,
                        getPublicUrl: mockGetPublicUrl,
                    }),
                },
            } as never);

            const stats = await migrateBase64Images();

            expect(stats.servicesScanned).toBe(3);
            expect(stats.servicesMigrated).toBe(1);
            expect(stats.servicesAlreadyCdn).toBe(2);
            expect(stats.servicesErrors).toBe(0);

            expect(prisma.service.update).toHaveBeenCalledWith({
                where: { id: "srv-1" },
                data: { imageUrl: fakeCdnUrl },
            });
        });
    });

});
