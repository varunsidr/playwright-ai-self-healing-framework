import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './tools/zeouf-preview',
  workers: 1,
  retries: 0,
  use: {
    browserName: 'chromium',
    serviceWorkers: 'block',
    trace: 'off',
    video: 'off',
    screenshot: 'off',
  },
  reporter: 'list',
  outputDir: 'test-results/protected-preview-browser',
});
