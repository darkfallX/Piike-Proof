import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: "e2e",
  workers: 1,
  timeout: 60000,
  expect: { timeout: 12000 },
  use: {
    channel: "chrome",
    baseURL: process.env.TEST_URL || "http://127.0.0.1:3217",
    viewport: { width: 1440, height: 900 },
  },
});
