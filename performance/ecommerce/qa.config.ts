import { defineConfig, devices } from '@playwright/test';

const target = new URL(process.env.ECOMMERCE_BASE_URL || 'http://invalid.invalid');
if (
  target.origin !== `http://127.0.0.1:${target.port}` ||
  !target.port ||
  process.env.ECOMMERCE_ISOLATED_FIXTURES !== 'true'
) {
  throw new Error(
    'Run the Zeouf QA performance suite through the isolated runner with --performance.',
  );
}

export default defineConfig({
  testDir: '.',
  testMatch: 'qa.spec.ts',
  workers: 1,
  retries: 0,
  repeatEach: 3,
  timeout: 35_000,
  outputDir: process.env.PW_OUTPUT_DIR,
  reporter: [['list'], ['json', { outputFile: process.env.PW_JSON_REPORT_PATH }]],
  metadata: {
    websiteRevision: process.env.ECOMMERCE_BUILD_REVISION,
    budget: 'provisional QA',
    network: { latencyMs: 150, downloadBytesPerSecond: 200_000, uploadBytesPerSecond: 93_750 },
    catalogRows: 408,
  },
  projects: [{ name: 'ecommerce-chromium' }],
  use: { ...devices['Desktop Chrome'], baseURL: target.origin, serviceWorkers: 'block' },
});
