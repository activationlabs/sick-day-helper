import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  reporter: [['list']],
  use: {
    baseURL: 'http://localhost:5174',
    channel: 'chrome', // system Chrome, no browser download needed
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
    trace: 'retain-on-failure',
  },
  webServer: {
    // Analytics and feedback pointed at fake hosts the tests intercept.
    command:
      'VITE_POSTHOG_KEY=phc_e2e VITE_POSTHOG_HOST=https://analytics.test VITE_FEEDBACK_URL=https://feedback.test npm run build && npx vite preview --port 5174 --strictPort',
    url: 'http://localhost:5174',
    reuseExistingServer: false,
  },
});
