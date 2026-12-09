import type { Page, TestInfo } from '@playwright/test';
import { expect } from '../../fixtures/ecommerce-base';
import { catalogProducts, test as shopTest } from '../../fixtures/ecommerce-catalog';
import { adminProducts, test as adminTest } from '../../fixtures/ecommerce-isolated-admin';

const datasetSize = 408;
const budgets = {
  homeReadyMs: 6000,
  campaignBytes: 16 * 1024 * 1024,
  catalogReadyMs: 8000,
  catalogLoadMoreMs: 1200,
  adminReadyMs: 8500,
};

async function emulateSlowNetwork(page: Page) {
  const session = await page.context().newCDPSession(page);
  await session.send('Network.enable');
  await session.send('Network.emulateNetworkConditions', {
    offline: false,
    latency: 150,
    downloadThroughput: 200_000,
    uploadThroughput: 93_750,
  });
}

async function checkBudget(info: TestInfo, name: keyof typeof budgets, measured: number) {
  await info.attach(name, {
    body: JSON.stringify({ measured, limit: budgets[name] }),
    contentType: 'application/json',
  });
  expect.soft(measured, name).toBeLessThanOrEqual(budgets[name]);
}

shopTest(
  'TC-NFR-06-CORE initial home rendering and campaign asset weight',
  async ({ page, catalog }, info) => {
    await emulateSlowNetwork(page);
    const response = await page.goto('/', { waitUntil: 'domcontentloaded' });
    expect(response?.status()).toBe(200);
    const hero = page.getByTestId('home-hero');
    await expect(hero.getByRole('heading', { level: 1 })).toBeVisible({ timeout: 8000 });
    await expect
      .poll(
        () =>
          hero
            .locator('img')
            .evaluate((image: HTMLImageElement) => image.complete && image.naturalWidth > 0),
        { timeout: 8000 },
      )
      .toBe(true);
    await checkBudget(info, 'homeReadyMs', await page.evaluate(() => performance.now()));

    const files = new Set<string>();
    for (const name of ["Women's Collection", "Men's Collection"]) {
      await hero.getByRole('button', { name: `Show ${name}` }).click();
      const video = hero.locator('video');
      await expect(video).toHaveAttribute('src', /\.mp4$/);
      for (const attribute of ['src', 'poster']) {
        const url = new URL((await video.getAttribute(attribute)) || '', page.url());
        expect(url.origin).toBe(new URL(page.url()).origin);
        expect(url.pathname).toMatch(/\.(?:mp4|jpe?g|webp)$/);
        files.add(url.href);
      }
    }
    expect(files.size).toBe(4);
    let bytes = 0;
    for (const asset of files) {
      const assetResponse = await page.request.head(asset, { maxRedirects: 0 });
      expect(assetResponse.status()).toBe(200);
      const size = Number(assetResponse.headers()['content-length']);
      expect(size, new URL(asset).pathname).toBeGreaterThan(0);
      bytes += size;
    }
    await checkBudget(info, 'campaignBytes', bytes);
    expect(catalog.abortedReads).toEqual([]);
  },
);

shopTest(
  'TC-NFR-06-CORE large storefront collection remains paginated and responsive',
  async ({ catalog, page, storefront }, info) => {
    catalog.products = catalogProducts(datasetSize);
    await emulateSlowNetwork(page);
    await storefront.openWomenCollection();
    await expect(storefront.collectionLoading).toBeHidden({ timeout: 8000 });
    await storefront.expectCollectionCount(24, datasetSize);
    await expect(storefront.productCardNames()).toHaveCount(24);
    await checkBudget(info, 'catalogReadyMs', await page.evaluate(() => performance.now()));

    const loadMore = storefront.loadMoreProducts;
    await loadMore.evaluate((button) => {
      button.addEventListener(
        'click',
        () => {
          const started = performance.now();
          const cards = new MutationObserver(() => {
            if (document.querySelectorAll('[data-testid="product-card"]').length !== 48) return;
            performance.measure('qa-catalog-load-more', { start: started, end: performance.now() });
            cards.disconnect();
          });
          cards.observe(document.body, { childList: true, subtree: true });
        },
        { capture: true, once: true },
      );
    });
    await loadMore.click();
    await storefront.expectCollectionCount(48, datasetSize);
    await expect(storefront.productCardNames()).toHaveCount(48);
    const elapsed = await page.evaluate(
      () => performance.getEntriesByName('qa-catalog-load-more')[0]?.duration ?? null,
    );
    if (elapsed === null) throw new Error('Click-to-render performance measurement was missing');
    await checkBudget(info, 'catalogLoadMoreMs', elapsed);
  },
);

adminTest(
  'TC-NFR-06-CORE full admin catalog renders all rows from one fixture response',
  async ({ admin, page, shop, storefront }, info) => {
    const template = adminProducts()[0];
    admin.products = catalogProducts(datasetSize).map((product) => ({ ...template, ...product }));
    await emulateSlowNetwork(page);
    await storefront.openRoute('/admin/products');
    await expect(storefront.adminRows()).toHaveCount(datasetSize, { timeout: 10_000 });
    await expect(storefront.adminProductNames().last()).toHaveText(
      admin.products[datasetSize - 1].name,
    );
    await checkBudget(info, 'adminReadyMs', await page.evaluate(() => performance.now()));
    expect(admin.reads.filter(({ pathname }) => pathname === '/api/admin/products')).toHaveLength(
      1,
    );
    expect(shop.calls).toEqual([]);
  },
);
