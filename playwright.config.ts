import { existsSync } from "node:fs";
import { defineConfig, devices } from "@playwright/test";

// Test helpers read Supabase keys from the environment; load .env.local when present.
if (existsSync(".env.local")) process.loadEnvFile(".env.local");

const chrome = { launchOptions: { executablePath: process.env.CHROME_PATH ?? "/usr/bin/google-chrome" } };

export default defineConfig({
  testDir: "./e2e",
  timeout: 90_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  workers: 1,
  reporter: [["list"], ["json", { outputFile: "test-results/e2e-results.json" }]],
  use: {
    baseURL: "http://127.0.0.1:3000",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  webServer: {
    command: "npm run start -- -H 127.0.0.1 -p 3000",
    url: "http://127.0.0.1:3000",
    reuseExistingServer: true,
    timeout: 60_000,
  },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 }, ...chrome } },
    { name: "laptop", testMatch: /responsive|phase10/, use: { ...devices["Desktop Chrome"], viewport: { width: 1280, height: 720 }, ...chrome } },
    { name: "tablet", testMatch: /responsive|phase10/, use: { ...devices["Galaxy Tab S9"], ...chrome } },
    { name: "android-phone", testMatch: /responsive|phase10/, use: { ...devices["Pixel 7"], ...chrome } },
    // iPhone-sized viewport rendered by Chromium (WebKit is not available in this environment).
    { name: "iphone-viewport", testMatch: /responsive|phase10/, use: { ...devices["Pixel 7"], viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, userAgent: devices["iPhone 15"].userAgent, ...chrome } },
  ],
});
