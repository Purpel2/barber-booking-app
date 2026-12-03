import { prisma } from "../../lib/prisma";
import { uploadServiceImage, parseBase64Image, isBase64Image } from "../../lib/storage/service-images";

/**
 * Przenosi zdjęcia usług zapisane w bazie jako Base64 do Supabase Storage i podmienia je na adresy plików.
 * Uruchomienie: npx tsx prisma/scripts/migrate-base64-images.ts
 */
export async function migrateBase64Images() {
    console.log("==================================================");
    console.log("START MIGRACJI ZDJĘĆ BASE64 -> SUPABASE STORAGE");
    console.log("==================================================");

    const stats = {
        servicesScanned: 0,
        servicesMigrated: 0,
        servicesAlreadyCdn: 0,
        servicesErrors: 0,
        productsScanned: 0,
        productsMigrated: 0,
    };

    const services = await prisma.service.findMany({
        select: { id: true, name: true, imageUrl: true },
    });
    stats.servicesScanned = services.length;

    for (const s of services) {
        if (!s.imageUrl) {
            stats.servicesAlreadyCdn++;
            continue;
        }

        if (!isBase64Image(s.imageUrl)) {
            stats.servicesAlreadyCdn++;
            continue;
        }

        const parsed = parseBase64Image(s.imageUrl);
        if (!parsed) {
            console.warn(`[WARN] Niepoprawny format Base64 dla usługi "${s.name}" (id: ${s.id})`);
            stats.servicesErrors++;
            continue;
        }

        const fileName = `${s.name.toLowerCase().replace(/[^a-z0-9]/g, "-")}.${parsed.extension}`;
        const uploadRes = await uploadServiceImage({
            fileBuffer: parsed.buffer,
            originalFileName: fileName,
            contentType: parsed.mimeType,
        });

        if (uploadRes.success && uploadRes.url) {
            await prisma.service.update({
                where: { id: s.id },
                data: { imageUrl: uploadRes.url },
            });
            stats.servicesMigrated++;
            console.log(
                `[OK] Usługa "${s.name}": Zmigrowano (${parsed.buffer.byteLength} B) -> ${uploadRes.url}`
            );
        } else {
            console.error(`[ERROR] Błąd uploadu dla "${s.name}":`, uploadRes.error);
            stats.servicesErrors++;
        }
    }

    const products = await prisma.product.findMany({
        select: { id: true, name: true, imageUrl: true },
    });
    stats.productsScanned = products.length;

    for (const p of products) {
        if (!p.imageUrl || !isBase64Image(p.imageUrl)) continue;

        const parsed = parseBase64Image(p.imageUrl);
        if (!parsed) continue;

        const fileName = `${p.name.toLowerCase().replace(/[^a-z0-9]/g, "-")}.${parsed.extension}`;
        const uploadRes = await uploadServiceImage({
            fileBuffer: parsed.buffer,
            originalFileName: fileName,
            contentType: parsed.mimeType,
        });

        if (uploadRes.success && uploadRes.url) {
            await prisma.product.update({
                where: { id: p.id },
                data: { imageUrl: uploadRes.url },
            });
            stats.productsMigrated++;
            console.log(
                `[OK] Produkt "${p.name}": Zmigrowano (${parsed.buffer.byteLength} B) -> ${uploadRes.url}`
            );
        }
    }

    console.log("==================================================");
    console.log("PODSUMOWANIE MIGRACJI STORAGE:");
    console.log(`- Przeskanowane usługi:   ${stats.servicesScanned}`);
    console.log(`- Zmigrowane z Base64:    ${stats.servicesMigrated}`);
    console.log(`- Pozostałe / Już CDN:    ${stats.servicesAlreadyCdn}`);
    console.log(`- Zmigrowane produkty:    ${stats.productsMigrated}`);
    console.log(`- Błędy wykonania:        ${stats.servicesErrors}`);
    console.log("==================================================");

    return stats;
}

if (process.env.NODE_ENV !== "test" && require.main === module) {
    migrateBase64Images()
        .then(() => process.exit(0))
        .catch((err) => {
            console.error("Krytyczny błąd skryptu migracji:", err);
            process.exit(1);
        });
}
