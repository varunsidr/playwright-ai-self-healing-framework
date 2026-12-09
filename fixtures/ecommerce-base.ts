import { expect, test as base, type BrowserContext } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { relative, resolve } from 'node:path';
import { EcommerceStorefrontPage } from '../pages/ecommerce-storefront-page';
import { isConfirmedEcommerceStaging } from '../utils/ecommerce-staging';
import { captureEcommerceNavigation } from '../utils/ecommerce-navigation-diagnostics';
import { isEcommerceBrowserProject } from '../utils/ecommerce-project-policy';

const repositoryRoot = resolve(__dirname, '..');
const checkManifest: {
  checks: { id: string; file: string; project: string; testTitle?: string }[];
} = JSON.parse(
  readFileSync(resolve(repositoryRoot, 'specs/ecommerce/requirements/check-links.json'), 'utf8'),
);

/** Shared storefront setup; specialized fixtures extend this test to retain guards and evidence. */
export const test = base.extend<{
  storefront: EcommerceStorefrontPage;
  caseTraceability: void;
  publicWriteGuard: void;
  navigationDiagnostics: void;
}>({
  navigationDiagnostics: [
    // An auto fixture runs for every test, without each spec requesting it explicitly.
    async ({ page }, use, testInfo) => {
      if (!isEcommerceBrowserProject(testInfo.project.name)) {
        await use();
        return;
      }
      const diagnostics = captureEcommerceNavigation(page);
      try {
        await use();
      } finally {
        diagnostics.stop();
        if (
          process.env.ECOMMERCE_NAVIGATION_DIAGNOSTICS === '1' ||
          testInfo.status !== testInfo.expectedStatus
        ) {
          await testInfo.attach('navigation-diagnostics', {
            body: JSON.stringify(diagnostics.snapshot(), null, 2),
            contentType: 'application/json',
          });
          if (!page.isClosed()) {
            try {
              await testInfo.attach('aria-snapshot', {
                body: JSON.stringify(await page.ariaSnapshotJSON({ depth: 8 })),
                contentType: 'application/json',
              });
            } catch (error) {
              // Evidence capture must preserve the original test outcome, even after a crash.
              await testInfo.attach('aria-snapshot-unavailable', {
                body: String(error),
                contentType: 'text/plain',
              });
            }
          }
        }
      }
    },
    { auto: true },
  ],
  publicWriteGuard: [
    // Block unexpected writes by default; specialized mocks must fulfill their own requests locally.
    async ({ context, baseURL }, use, testInfo) => {
      const guarded =
        isEcommerceBrowserProject(testInfo.project.name) && !isConfirmedEcommerceStaging(baseURL);
      const writes = guarded ? await blockEcommerceWrites(context) : [];
      await use();
      expect(writes, 'Read-only ecommerce tests must not attempt server writes').toEqual([]);
    },
    { auto: true },
  ],
  caseTraceability: [
    // The exact file/project/title mapping connects raw reports to requirement coverage.
    // Playwright requires fixture dependency destructuring even when there are no dependencies.
    // eslint-disable-next-line no-empty-pattern
    async ({}, use, testInfo) => {
      const file = relative(repositoryRoot, testInfo.file).replaceAll('\\', '/');
      const matches = checkManifest.checks.filter(
        (check) =>
          check.file === file &&
          check.project === testInfo.project.name &&
          check.testTitle === testInfo.title,
      );
      if (matches.length > 1)
        throw new Error(`Ambiguous check mapping: ${file}: ${testInfo.title}`);
      if (matches.length) {
        const existing = testInfo.annotations.filter((item) => item.type === 'zeouf-check');
        if (
          existing.length &&
          (existing.length !== 1 || existing[0].description !== matches[0].id)
        ) {
          throw new Error(`Conflicting check annotation: ${file}: ${testInfo.title}`);
        }
        if (!existing.length)
          testInfo.annotations.push({ type: 'zeouf-check', description: matches[0].id });
      }
      await use();
    },
    { auto: true },
  ],
  storefront: async ({ page }, use) => {
    await use(new EcommerceStorefrontPage(page));
  },
});

export { expect } from '@playwright/test';

// Several application routes change state even when opened as GET or HEAD.
const stateChangingPath =
  /^\/api\/(?:test(?:\/|$)|dev(?:\/|$)|admin\/logout(?:\/|$)|restock-notifications\/unsubscribe(?:\/|$))/i;

/** Abort writes and return the live attempt list so the caller can assert it stays empty. */
export async function blockEcommerceWrites(context: BrowserContext): Promise<string[]> {
  const attemptedWrites: string[] = [];
  await context.route('**/*', (route) => {
    const request = route.request();
    const pathname = new URL(request.url()).pathname;
    if (
      !['GET', 'HEAD', 'OPTIONS'].includes(request.method()) ||
      stateChangingPath.test(pathname)
    ) {
      attemptedWrites.push(`${request.method()} ${pathname}`);
      return route.abort();
    }
    return route.continue();
  });
  return attemptedWrites;
}
