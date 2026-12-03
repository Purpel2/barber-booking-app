import { defineConfig, devices } from "@playwright/test";
import dotenv from "dotenv";
import path from "path";

const ROOT = path.resolve(__dirname, "..");

dotenv.config({ path: path.join(ROOT, ".env.e2e.local") });
dotenv.config({ path: path.join(ROOT, ".env.local") });
dotenv.config({ path: path.join(ROOT, ".env") });

const BASE_URL = process.env.E2E_BASE_URL ?? "http://localhost:3000";
const isHeaded = process.argv.includes("--headed");
const isUI = process.argv.includes("--ui");
const SLOWMO = Number(process.env.E2E_SLOWMO ?? (isHeaded ? 600 : isUI ? 300 : 0)) || 0;

export default defineConfig({
    testDir: "./e2e",
    outputDir: "./test-results",
    fullyParallel: false,
    workers: 1,
    forbidOnly: Boolean(process.env.CI),
    retries: process.env.CI ? 1 : 0,
    timeout: 60_000,
    expect: { timeout: 15_000 },
    reporter: process.env.CI
        ? [["list"], ["html", { open: "never", outputFolder: "./playwright-report" }]]
        : [["list"], ["html", { open: "on-failure", outputFolder: "./playwright-report" }]],
    use: {
        baseURL: BASE_URL,
        locale: "pl-PL",
        timezoneId: "Europe/Warsaw",
        trace: "on",
        screenshot: "on",
        video: "on",
        actionTimeout: 15_000,
        navigationTimeout: 30_000,
        launchOptions: { slowMo: SLOWMO },
    },
    projects: isUI
        ? [
              { name: "setup", testMatch: /global\.setup\.ts/ },
              {
                  name: "desktop",
                  dependencies: ["setup"],
                  testMatch: /.*\.spec\.ts/,
                  use: {
                      ...devices["Desktop Chrome"],
                      viewport: { width: 1440, height: 900 },
                      headless: false,
                  },
              },
          ]
        : [
              { name: "setup", testMatch: /global\.setup\.ts/ },
              {
                  name: "desktop",
                  dependencies: ["setup"],
                  testMatch: /.*\.spec\.ts/,
                  use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } },
              },
              {
                  name: "tablet-landscape",
                  dependencies: ["setup"],
                  testMatch: /.*\.spec\.ts/,
                  use: { ...devices["Desktop Chrome"], viewport: { width: 1180, height: 820 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 },
              },
              {
                  name: "tablet-portrait",
                  dependencies: ["setup"],
                  testMatch: /.*\.spec\.ts/,
                  use: { ...devices["Desktop Chrome"], viewport: { width: 820, height: 1180 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 },
              },
              {
                  name: "mobile",
                  dependencies: ["setup"],
                  testMatch: /.*\.spec\.ts/,
                  use: { ...devices["Pixel 7"], viewport: { width: 390, height: 844 } },
              },
          ],
    webServer: process.env.E2E_NO_SERVER
        ? undefined
        : {
              command: "npm run dev",
              cwd: ROOT,
              url: BASE_URL,
              reuseExistingServer: true,
              timeout: 180_000,
              stdout: "ignore",
              stderr: "pipe",
          },
});
