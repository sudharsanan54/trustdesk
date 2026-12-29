import { defineConfig, devices } from '@playwright/test';

const live = process.env.SITE_URL;

export default defineConfig({
  testDir: 'e2e',
  forbidOnly: !!process.env.CI,
  // A sleeping live server can take a minute to wake.
  timeout: live ? 180_000 : 30_000,
  reporter: 'list',
  use: {
    baseURL: live ?? 'http://localhost:4173',
    launchOptions: { executablePath: process.env.CHROMIUM_PATH },
  },
  webServer: live
    ? undefined
    : {
        command: 'npm run preview',
        url: 'http://localhost:4173',
        reuseExistingServer: !process.env.CI,
      },
  projects: [
    { name: 'desktop', use: devices['Desktop Chrome'] },
    { name: 'phone', use: devices['Pixel 7'] },
  ],
});
