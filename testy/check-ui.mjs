import fs from "fs";
import path from "path";

const ROOT = process.cwd();
const BASELINE_PATH = path.join(ROOT, "testy", "ui-baseline.json");
const args = new Set(process.argv.slice(2));
const filesZone = (() => {
    const i = process.argv.indexOf("--files");
    return i > -1 ? process.argv[i + 1] : null;
})();

const ZONES = [
    { id: "admin-kit", test: (p) => p.startsWith("app/admin/_kit/") || p.startsWith("lib/ui/") },
    { id: "admin-dev", test: (p) => p.startsWith("app/admin/generator/") },
    { id: "admin", test: (p) => p.startsWith("app/admin/") },
    { id: "staff", test: (p) => p.startsWith("app/staff/") },
    { id: "site", test: (p) => p.startsWith("app/") },
];

const PALETTE =
    "red|rose|pink|fuchsia|purple|violet|indigo|blue|sky|cyan|teal|emerald|green|lime|yellow|amber|orange|gray|zinc|slate|neutral|stone";
const PREFIX = "bg|text|border|ring|ring-offset|from|via|to|fill|stroke|divide|outline|shadow|decoration|accent|caret";

const RULES = {
    rawColor: new RegExp(`(?<![\\w-])(?:[a-z0-9-]+:)*(?:${PREFIX})-(?:(?:${PALETTE})-\\d{2,3}|white|black)(?:\\/\\d{1,3})?(?![\\w-])`, "g"),
    hex: /(?<![\w&])#(?:[0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{3})(?![0-9a-zA-Z])/g,
    arbitraryHex: /\[#(?:[0-9a-fA-F]{3,8})\]/g,
    smallFont: /text-\[(?:[0-9]|1[01])(?:\.\d+)?px\]/g,
    fontMono: /^(?!.*(?:ui-allow-mono|<kbd)).*\bfont-mono\b.*$/gm,
    blackBackdrop: /\bbg-black\/\d{2}\b/g,
    confirmAlert: /\b(?:window\.)?(?:confirm|alert)\s*\(/g,
    directToast: /\btoast\.(?:success|error|loading|dismiss|custom|promise)\s*\(/g,
    localeDate: /\btoLocale(?:Date|Time)String\s*\(/g,
    nativeCheckbox: /type="checkbox"/g,
    handPill: /^(?!.*StatusBadge)(?=.*\b(?:success|warning|danger)-bg\b)(?=.*\btext-xs\b)(?=.*\bpx-[12](?:\.5)?\s+py-(?:0\.5|1)\b)(?=.*\brounded-(?:xl|full|md|lg)\b).*$/gm,
    badgePulse: /^(?=.*\banimate-pulse\b)(?=.*\b(?:warning|danger)-(?:bg|fg|border)\b).*$/gm,
    copyArrow: /^(?!\s*(?:\/\/|\*|\/\*|\{\s*\/\*))(?!.*(?:skrót|key:)).*→.*$/gm,
    primaryHover: /^(?=.*(?<![\w:/-])bg-primary(?![\w/-]))(?=.*\btext-on-primary\b)(?=.*\bhover:(?:brightness-|bg-primary\/|scale-|bg-surface-tint)).*$/gm,
    primaryDarkText: /^(?=.*(?<![\w:/-])bg-primary(?![\w/-]))(?=.*(?<![\w:-])text-background\b).*$/gm,
};

const EXEMPT = {
    directToast: ["lib/ui/notify.tsx", "lib/ui/AppToaster.tsx"],
    hex: ["app/global-error.tsx", "lib/ui/color-presets.ts"],
    nativeCheckbox: ["app/admin/_kit/ui/Checkbox.tsx"],
};

/** Pliki .ts i .tsx w katalogu (rekurencyjnie), bez testów, node_modules i katalogów ukrytych. */
function walk(dir, out = []) {
    for (const name of fs.readdirSync(dir)) {
        if (name === "node_modules" || name.startsWith(".")) continue;
        const full = path.join(dir, name);
        const st = fs.statSync(full);
        if (st.isDirectory()) walk(full, out);
        else if (/\.(tsx|ts)$/.test(name) && !/\.test\.tsx?$/.test(name) && !full.includes("__tests__")) out.push(full);
    }
    return out;
}

const files = [...walk(path.join(ROOT, "app")), ...walk(path.join(ROOT, "lib", "ui"))];
const zoneStats = {};
const fileHits = {};

for (const file of files) {
    const rel = path.relative(ROOT, file).replace(/\\/g, "/");
    const zone = ZONES.find((z) => z.test(rel))?.id ?? "other";
    const src = fs.readFileSync(file, "utf8");
    const stats = (zoneStats[zone] ??= Object.fromEntries(Object.keys(RULES).map((k) => [k, 0])));
    for (const [rule, re] of Object.entries(RULES)) {
        if (EXEMPT[rule]?.includes(rel)) continue;
        const n = (src.match(re) || []).length;
        if (!n) continue;
        stats[rule] += n;
        (fileHits[zone] ??= {})[rel] = ((fileHits[zone] ?? {})[rel] ?? 0) + n;
    }
}

/** Suma naruszeń wszystkich reguł w strefie. */
const sum = (s) => Object.values(s).reduce((a, b) => a + b, 0);
const zones = Object.keys(zoneStats).sort();

if (filesZone) {
    const list = Object.entries(fileHits[filesZone] ?? {}).sort((a, b) => b[1] - a[1]);
    for (const [f, n] of list) console.log(`${String(n).padStart(5)}  ${f}`);
    process.exit(0);
}

if (args.has("--update-baseline")) {
    fs.writeFileSync(BASELINE_PATH, JSON.stringify(zoneStats, null, 2) + "\n");
    console.log(`Zapisano baseline: ${path.relative(ROOT, BASELINE_PATH)}`);
}

const baseline = fs.existsSync(BASELINE_PATH) ? JSON.parse(fs.readFileSync(BASELINE_PATH, "utf8")) : null;
const ruleNames = Object.keys(RULES);
/** Wartość wyrównana do prawej na szerokość kolumny tabeli. */
const pad = (v, n) => String(v).padStart(n);

console.log("Fresh Cut – audyt UI (tokeny, typografia, toasty)");
console.log(`Plików: ${files.length}`);
console.log(`${"strefa".padEnd(11)} ${ruleNames.map((r) => pad(r, Math.max(6, r.length))).join(" ")}  RAZEM`);
const regressions = [];
for (const z of zones) {
    const s = zoneStats[z];
    const cells = ruleNames.map((r) => {
        const base = baseline?.[z]?.[r];
        if (base !== undefined && s[r] > base) regressions.push(`${z}.${r}: ${s[r]} > baseline ${base}`);
        return pad(s[r], Math.max(6, r.length));
    });
    console.log(`${z.padEnd(11)} ${cells.join(" ")}  ${pad(sum(s), 5)}`);
}

if (args.has("--check")) {
    if (!baseline) {
        console.error("Brak testy/ui-baseline.json – uruchom --update-baseline.");
        process.exit(1);
    }
    if (regressions.length) {
        console.error("\nRegresja UI (nowe naruszenia ponad baseline):");
        for (const r of regressions) console.error(`  - ${r}`);
        console.error("Popraw naruszenia albo – po świadomym sprzątaniu – zaktualizuj baseline.");
        process.exit(1);
    }
    console.log("\nOK: brak regresji względem baseline.");
}
