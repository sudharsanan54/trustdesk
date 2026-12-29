import AxeBuilder from '@axe-core/playwright';
import { expect, type Page, test } from '@playwright/test';

async function looksRight(page: Page) {
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();
  expect(violations).toEqual([]);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
}

/** Collects script errors, including anything the content policy blocks. */
function problems(page: Page) {
  const found: string[] = [];
  page.on('pageerror', (error) => found.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') found.push(message.text());
  });
  return found;
}

test('home does not wake the server', async ({ page }) => {
  const found = problems(page);
  const calls: string[] = [];
  page.on('request', (request) => {
    if (new URL(request.url()).pathname.startsWith('/api')) calls.push(request.url());
  });
  const response = await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(/Every privacy job/);
  await page.waitForLoadState('networkidle');
  await looksRight(page);
  expect(response?.headers()['content-security-policy']).toBe("frame-ancestors 'none'");
  expect(response?.headers()['x-content-type-options']).toBe('nosniff');
  expect(calls).toEqual([]);
  expect(found).toEqual([]);
});

test('status reaches the database through one address', async ({ page, baseURL }) => {
  const found = problems(page);
  const hosts = new Set<string>();
  page.on('request', (request) => hosts.add(new URL(request.url()).host));
  await page.goto('/');
  await page.getByRole('link', { name: 'Server status' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('The server is ready.', {
    timeout: 130_000,
  });
  await looksRight(page);
  expect([...hosts]).toEqual([new URL(baseURL!).host]);
  // A server that is still waking answers 503 first, and the browser reports that as an error.
  if (!process.env.SITE_URL) expect(found).toEqual([]);
});

test('status says when the server is away', async ({ page }) => {
  await page.route('**/api/v1/status', (route) => route.fulfill({ status: 503, json: {} }));
  await page.goto('/status');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('The server is waking up.');
  await looksRight(page);
});

test('an unknown page is a real 404', async ({ page }) => {
  const response = await page.goto('/no-such-page');
  expect(response?.status()).toBe(404);
  expect(response?.headers()['content-security-policy']).toBe("frame-ancestors 'none'");
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('There is no page here.');
  await looksRight(page);
  await page.getByRole('link', { name: 'Go to the home page' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(/Every privacy job/);
});

test('an unknown API address is a JSON problem', async ({ request }) => {
  test.slow();
  const response = await request.get('/api/v1/nothing', { timeout: 90_000 });
  expect(response.headers()['content-type']).toContain('application/problem+json');
  if (!process.env.SITE_URL) expect(response.status()).toBe(404);
});
