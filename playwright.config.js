import { defineConfig, devices } from '@playwright/test'

export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  workers: process.env.CI ? 1 : 2,
  timeout: 30_000,
  expect: { timeout: 8_000 },
  reporter: [['list']],
  use: {
    baseURL: 'http://127.0.0.1:5173',
    trace: 'on-first-retry',
    viewport: { width: 1280, height: 800 },
  },
  webServer: {
    command: 'npm run dev -- --host 127.0.0.1 --port 5173',
    url: 'http://127.0.0.1:5173',
    reuseExistingServer: !process.env.CI,
    timeout: 60_000,
  },
  projects: [
    { name: 'chromium', testIgnore: /extension\.spec\.js/, use: { ...devices['Desktop Chrome'] } },
    { name: 'mobile', testIgnore: /extension\.spec\.js/, use: { ...devices['Pixel 7'] } },
    {
      name: 'extension',
      testMatch: /extension\.spec\.js/,
      timeout: 300_000,
      fullyParallel: false,
      use: { ...devices['Desktop Chrome'] },
    },
  ],
})
