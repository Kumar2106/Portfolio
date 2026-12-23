import { defineConfig } from '@playwright/test';

// BASE_URL points the test at a published site. Without it, the local production build is served.
const baseURL = process.env.BASE_URL || 'http://127.0.0.1:4318';

export default defineConfig({
  testDir: '.',
  retries: process.env.CI ? 2 : 0,
  forbidOnly: !!process.env.CI,
  // PW_CHANNEL=chrome uses an installed Chrome instead of Playwright's own Chromium
  use: { baseURL, channel: process.env.PW_CHANNEL || undefined, serviceWorkers: 'block' },
  webServer: process.env.BASE_URL
    ? undefined
    : {
        command: 'python3 -m http.server 4318 --bind 127.0.0.1 --directory ../frontend/dist/portfolio-app/browser',
        url: baseURL,
      },
});
