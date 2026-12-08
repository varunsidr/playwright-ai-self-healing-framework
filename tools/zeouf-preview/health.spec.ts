import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { previewCookie } from '../../scripts/ecommerce-preview-session';

const target: {
  deployment: { origin: string; websiteRevision: string };
  database: { projectRef: string };
} = JSON.parse(
  readFileSync(resolve(__dirname, '../../config/ecommerce-staging.preview.json'), 'utf8'),
);

function identity(body: Record<string, unknown>) {
  const { status, revision, environment, catalogProject } = body;
  return { status, revision, environment, catalogProject };
}

test('API and Chromium reach the pinned protected Preview health endpoint', async ({
  context,
  page,
}) => {
  const url = new URL('/api/health', target.deployment.origin);
  const cookie = await previewCookie(process.env.VERCEL_AUTOMATION_BYPASS_SECRET);
  await context.addCookies([
    {
      ...cookie,
      domain: url.hostname,
      path: url.pathname,
      secure: true,
      httpOnly: true,
      sameSite: 'Lax',
    },
  ]);
  await context.route('**/*', async (route) => {
    if (route.request().method() !== 'GET' || route.request().url() !== url.href)
      return route.abort();
    const response = await route.fetch({ maxRedirects: 0 }).catch(() => null);
    if (!response || response.status() !== 200) return route.abort();
    await route.fulfill({ response });
  });
  const expected = {
    status: 'ok',
    revision: target.deployment.websiteRevision,
    environment: 'staging',
    catalogProject: target.database.projectRef,
  };
  const api = await context.request.get(url.href, { maxRedirects: 0 }).catch(() => {
    throw new Error('Playwright API could not reach the pinned Preview');
  });
  expect(api.status()).toBe(200);
  expect(identity(await api.json())).toEqual(expected);
  const browser = await page.goto(url.href);
  expect(browser?.status()).toBe(200);
  expect(page.url()).toBe(url.href);
  expect(identity(await browser!.json())).toEqual(expected);
});
