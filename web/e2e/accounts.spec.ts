import AxeBuilder from '@axe-core/playwright';
import { expect, type Page, test } from '@playwright/test';

// These need the stand-in sign-in service, so they never run against the live site.
test.skip(!!process.env.SITE_URL, 'needs the stand-in sign-in service');

async function looksRight(page: Page) {
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();
  expect(violations).toEqual([]);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
}

// Each test counts as its own visitor, or together they reach the request limit.
test.beforeEach(({ context }) =>
  context.setExtraHTTPHeaders({ 'cf-connecting-ip': `test-${crypto.randomUUID()}` }),
);

const heading = (page: Page) => page.getByRole('heading', { level: 1 });

async function signIn(page: Page, person: string) {
  await page
    .context()
    .addCookies([{ name: 'dev-person', value: person, domain: 'localhost', path: '/' }]);
  await page.goto('/sign-in');
  await page.getByRole('link', { name: 'Continue with Google' }).click();
  await page.getByRole('button', { name: 'I have an app, continue' }).click();
  await page.getByLabel('6-number code').fill('123 456');
  await page.getByRole('button', { name: 'Check code' }).click();
}

const newPerson = () => `person-${crypto.randomUUID()}@example.com`;

test('sign in, set up two steps, create a company, sign out and back in', async ({ page }) => {
  const found: string[] = [];
  page.on('pageerror', (error) => found.push(error.message));
  const person = newPerson();
  await page
    .context()
    .addCookies([{ name: 'dev-person', value: person, domain: 'localhost', path: '/' }]);
  await page.goto('/sign-in');
  await expect(heading(page)).toHaveText('Sign in to TrustDesk');
  await looksRight(page);
  await page.getByRole('link', { name: 'Continue with Google' }).click();

  await expect(heading(page)).toHaveText('Set up two-step verification');
  await looksRight(page);
  // Leaving halfway leads back to this step, never past it.
  await page.goto('/companies');
  await expect(heading(page)).toHaveText('Set up two-step verification');
  await page.getByRole('button', { name: 'I have an app, continue' }).click();
  await expect(page.getByRole('img')).toBeVisible();
  await expect(page.getByText('ABCD EFGH')).toBeVisible();
  await looksRight(page);
  await page.getByLabel('6-number code').fill('999999');
  await page.getByRole('button', { name: 'Check code' }).click();
  await expect(page.getByText('That code didn’t work')).toBeVisible();
  await looksRight(page);
  await page.getByLabel('6-number code').fill('123456');
  await page.keyboard.press('Enter');

  await expect(heading(page)).toContainText('Welcome');
  await looksRight(page);
  await page.getByRole('button', { name: 'Create company' }).click();
  await expect(page.getByText("Enter the company's name.")).toBeVisible();
  await looksRight(page);
  await page.getByLabel('Company name').fill('Nilgiri Parcel Works');
  await page.getByRole('button', { name: 'Create company' }).click();
  await expect(heading(page)).toHaveText('Nilgiri Parcel Works');
  await expect(page.getByText('You are a privacy lead here.')).toBeVisible();
  await looksRight(page);
  const address = page.url();

  const cookies = await page.context().cookies();
  expect(cookies.find(({ name }) => name === '__Host-session')).toMatchObject({
    httpOnly: true,
    secure: true,
    sameSite: 'Lax',
  });
  expect(await page.evaluate(() => document.cookie)).not.toContain('session');

  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(heading(page)).toHaveText(/Every privacy job/);
  await page.goto(address);
  await expect(heading(page)).toHaveText('Sign in to TrustDesk');
  await page.getByRole('link', { name: 'Continue with Google' }).click();
  await expect(heading(page)).toHaveText('Enter your code');
  await looksRight(page);
  await page.getByLabel('6-number code').fill('123456');
  await page.getByRole('button', { name: 'Check code' }).click();
  // Back to the page they wanted.
  await expect(heading(page)).toHaveText('Nilgiri Parcel Works');
  expect(found).toEqual([]);
});

test('one person can’t open another’s company', async ({ page, browser }) => {
  await signIn(page, newPerson());
  await page.getByLabel('Company name').fill('Tern Hosting');
  await page.getByRole('button', { name: 'Create company' }).click();
  await expect(heading(page)).toHaveText('Tern Hosting');

  const other = await (await browser.newContext()).newPage();
  await signIn(other, newPerson());
  await expect(heading(other)).toContainText('Welcome');
  await other.goto(page.url());
  await expect(heading(other)).toHaveText('We can’t find that company.');
  await expect(other.getByText('Tern Hosting')).toHaveCount(0);
  await looksRight(other);
});

test('a sleeping server keeps what was typed, and makes one company', async ({ page }) => {
  await signIn(page, newPerson());
  await expect(heading(page)).toContainText('Welcome');
  let asleep = true;
  const keys: string[] = [];
  await page.route('**/api/v1/**', (route) => {
    if (route.request().method() === 'POST')
      keys.push(route.request().headers()['idempotency-key']);
    return asleep ? route.fulfill({ status: 503, json: { detail: 'Asleep.' } }) : route.continue();
  });
  await page.getByLabel('Company name').fill('Coir & Lane');
  await page.getByRole('button', { name: 'Create company' }).click();
  await expect(page.getByText('The server is waking up.')).toBeVisible();
  await expect(page.getByLabel('Company name')).toHaveValue('Coir & Lane');
  await looksRight(page);
  asleep = false;
  await expect(heading(page)).toHaveText('Coir & Lane');
  expect(keys).toHaveLength(2);
  expect(new Set(keys).size).toBe(1);
});

test('a cancelled or reopened sign-in explains itself', async ({ page }) => {
  await page.goto('/auth/callback?error=access_denied');
  await expect(page.getByRole('alert').first()).toContainText('You left Google before finishing');
  await looksRight(page);
  await page.goto('/auth/callback?code=used');
  await expect(page.getByRole('alert').first()).toContainText('already been used');
});

test('a change sent from another site is refused', async ({ page, baseURL }) => {
  await signIn(page, newPerson());
  await expect(heading(page)).toContainText('Welcome');
  const response = await page.request.post(`${baseURL}/api/v1/companies`, {
    headers: { origin: 'https://evil.example', 'idempotency-key': crypto.randomUUID() },
    data: { name: 'Forged' },
  });
  expect(response.status()).toBe(403);
});

test('a sign-in the API refuses offers a way out, not a loop', async ({ page }) => {
  await signIn(page, newPerson());
  await expect(heading(page)).toContainText('Welcome');
  await page.route('**/api/v1/me', (route) => route.fulfill({ status: 401, json: {} }));
  await page.goto('/companies');
  await expect(heading(page)).toHaveText('Your sign-in needs to start again.');
  await looksRight(page);
  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(heading(page)).toHaveText(/Every privacy job/);
});
