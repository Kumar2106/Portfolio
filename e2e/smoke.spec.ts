import { expect, test } from '@playwright/test';

test('the page loads with no console errors and the contact form submits', async ({ page }) => {
  const errors: string[] = [];
  page.on('console', (message) => message.type() === 'error' && errors.push(message.text()));
  page.on('pageerror', (error) => errors.push(error.message));

  // The status check is faked too: from localhost the real API would refuse it (CORS), and a project
  // that happens to be down must not decide whether the site can be published
  const checkedAt = new Date().toISOString();
  await page.route('**/prod/status', (route) =>
    route.fulfill({
      status: 200,
      headers: { 'access-control-allow-origin': '*' },
      json: ['desi-tongue', 'rangmaati', 'portfolio'].map((id) => ({
        id,
        name: id,
        up: true,
        httpStatus: 200,
        latencyMs: 1,
        checkedAt,
      })),
    }),
  );

  // The API is faked, and no POST of any kind leaves the browser, so a run can never send an email
  const posts: string[] = [];
  await page.route('**/*', (route) => {
    const request = route.request();
    const isPost = request.method() === 'POST';
    if (!isPost) return route.fallback();
    posts.push(request.url());
    return route.fulfill({
      status: 200,
      headers: { 'access-control-allow-origin': '*' },
      json: { message: 'ok' },
    });
  });

  const response = await page.goto('/');
  expect(response?.status()).toBe(200);
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Kumar Aditya');
  await expect(page.locator('#projects .status-row[data-state="up"]')).toHaveCount(3);

  await page.locator('#name').fill('Smoke Test');
  await page.locator('#email').fill('smoke@example.com');
  await page.locator('#message').fill('Automated check; the API is faked.');
  await page.locator('#contact button[type="submit"]').click();

  await expect(page.locator('.form-success-alert')).toBeVisible();
  // The whole address, since a wrong host would break the form for visitors while the fake still replied.
  // The local build is made for production too, so it posts to the same one.
  expect(posts).toEqual(['https://f50b2igl9b.execute-api.ap-south-1.amazonaws.com/prod/contact']);
  expect(errors).toEqual([]);
});
