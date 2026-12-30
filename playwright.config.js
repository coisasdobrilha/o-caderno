"use strict";

const { defineConfig } = require("@playwright/test");

const porta = Number(process.env.CADERNO_E2E_PORTA || 4173);
const baseURL = "http://127.0.0.1:" + porta;

module.exports = defineConfig({
  testDir: "./tests/e2e",
  testMatch: /.*\.spec\.js/,
  timeout: 30000,
  expect: { timeout: 6000 },
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  outputDir: "test-results/",
  use: {
    baseURL,
    locale: "pt-PT",
    timezoneId: "Europe/Lisbon",
    trace: "retain-on-failure",
    screenshot: "only-on-failure"
  },
  webServer: {
    command: "node tests/e2e/servidor.js",
    url: baseURL + "/index.html",
    reuseExistingServer: !process.env.CI,
    timeout: 15000,
    env: { CADERNO_E2E_PORTA: String(porta) }
  }
});
