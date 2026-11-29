import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';

function loadDotEnv() {
  const envPath = path.resolve(process.cwd(), '.env');
  if (!fs.existsSync(envPath)) return;
  const content = fs.readFileSync(envPath, 'utf8');
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eqIndex = line.indexOf('=');
    if (eqIndex <= 0) continue;
    const key = line.slice(0, eqIndex).trim();
    const val = line.slice(eqIndex + 1).trim().replace(/^["']|["']$/g, '');
    if (!(key in process.env)) {
      process.env[key] = val;
    }
  }
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Injects or updates a high-contrast fixed subtitle banner at the bottom center of the page.
 */
async function showSubtitle(page, text) {
  await page.evaluate((subtitleText) => {
    let banner = document.getElementById('fairtab-demo-subtitle');
    if (!banner) {
      banner = document.createElement('div');
      banner.id = 'fairtab-demo-subtitle';
      Object.assign(banner.style, {
        position: 'fixed',
        bottom: '28px',
        left: '50%',
        transform: 'translateX(-50%)',
        background: 'rgba(0, 0, 0, 0.88)',
        color: '#ffffff',
        fontFamily: 'system-ui, -apple-system, Segoe UI, Roboto, sans-serif',
        fontSize: '22px',
        fontWeight: '700',
        lineHeight: '1.35',
        padding: '14px 26px',
        borderRadius: '14px',
        zIndex: '999999',
        maxWidth: '88%',
        textAlign: 'center',
        boxShadow: '0 10px 32px rgba(0, 0, 0, 0.5)',
        border: '1px solid rgba(255, 255, 255, 0.2)',
        pointerEvents: 'none',
      });
      document.body.appendChild(banner);
    }
    banner.textContent = subtitleText;
  }, text);
}

async function highlightElement(page, selector) {
  await page.evaluate((sel) => {
    const el = document.querySelector(sel);
    if (!el) return;
    el.style.outline = '3px solid #34d399';
    el.style.outlineOffset = '4px';
    el.style.transition = 'outline 0.25s ease';
  }, selector);
}

async function launchBrowser(headed) {
  for (const channel of ['chrome', 'msedge']) {
    try {
      return await chromium.launch({ channel, headless: !headed });
    } catch {
      // Try next available system browser channel
    }
  }
  return await chromium.launch({ headless: !headed });
}

async function loginFlagsmithIfPrompted(page, email, password, headed) {
  await page.waitForTimeout(1500);
  const loginBtn = page.locator('#login-btn');
  const isLoginVisible = await loginBtn.isVisible({ timeout: 3000 }).catch(() => false);
  if (!isLoginVisible) {
    console.log('[Flagsmith] Already authenticated.');
    return;
  }

  if (email && password) {
    console.log(`[Flagsmith] Logging in as ${email}...`);
    await page.locator('#email').fill(email);
    await page.locator('#password').fill(password);
    await loginBtn.click();

    await loginBtn.waitFor({ state: 'hidden', timeout: 8000 }).catch(async () => {
      const errText = await page
        .locator('.alert, [role="alert"], .text-danger')
        .first()
        .innerText()
        .catch(() => 'Unknown login error');
      throw new Error(`Flagsmith login failed: ${errText}`);
    });
    await page.waitForLoadState('networkidle').catch(() => {});
    await sleep(1500);
    return;
  }

  if (!headed) {
    throw new Error(
      'Flagsmith login screen appeared, and FLAGSMITH_EMAIL / FLAGSMITH_PASSWORD are not set.\n' +
        'Run with credentials OR pass --headed to log in manually in the browser window.',
    );
  }

  console.log('[Flagsmith] Waiting up to 60s for manual login in browser window...');
  await loginBtn.waitFor({ state: 'hidden', timeout: 60000 });
  await page.waitForLoadState('networkidle').catch(() => {});
  await sleep(1500);
}

async function navigateToExperimentPage(page, flagsmithUrl) {
  console.log('[Flagsmith] Current URL:', page.url());

  // Click FairTab project card/link if on projects list
  const projectLink = page.locator('a:has-text("FairTab"), [data-test*="project"]:has-text("FairTab")').first();
  if (await projectLink.isVisible({ timeout: 3000 }).catch(() => false)) {
    await projectLink.click();
    await page.waitForLoadState('networkidle').catch(() => {});
    await sleep(1200);
  }

  // Click Experimentation / Experiments nav link
  const expNav = page
    .locator('a[href*="experiment"], a:has-text("Experimentation"), a:has-text("Experiments")')
    .first();
  if (await expNav.isVisible({ timeout: 4000 }).catch(() => false)) {
    await expNav.click();
    await page.waitForLoadState('networkidle').catch(() => {});
    await sleep(1200);
  } else {
    const base = flagsmithUrl.replace(/\/+$/, '');
    await page
      .goto(`${base}/project/1/environment/EMEkt9Z6ErGKUmFMuXeYj5/experiments`, {
        waitUntil: 'domcontentloaded',
      })
      .catch(() => {});
    await sleep(2000);
  }

  console.log('[Flagsmith] Experiments URL:', page.url());

  // Open the experiment details page
  const experimentRow = page
    .locator('a:has-text("Default Fair Split"), tr:has-text("Default Fair Split"), text=Default Fair Split vs Equal Split')
    .first();
  if (await experimentRow.isVisible({ timeout: 4000 }).catch(() => false)) {
    await experimentRow.click();
    await page.waitForLoadState('networkidle').catch(() => {});
    await sleep(1500);
  }

  // Trigger results calculation/refresh if button is visible
  const refreshBtn = page
    .locator('button:has-text("Refresh"), button:has-text("Calculate")')
    .first();
  if (await refreshBtn.isVisible({ timeout: 3000 }).catch(() => false)) {
    await refreshBtn.click();
    await sleep(3000);
  }
}

async function main() {
  loadDotEnv();

  const headed = process.argv.includes('--headed');
  const fairtabUrl = process.env.FAIRTAB_URL ?? 'http://localhost:5173';
  const flagsmithUrl = process.env.FLAGSMITH_URL ?? 'http://localhost:8000';
  const flagsmithEmail = (process.env.FLAGSMITH_EMAIL ?? '').trim();
  const flagsmithPassword = (process.env.FLAGSMITH_PASSWORD ?? '').trim();
  const videoDir = path.resolve(process.cwd(), 'demo-video');

  fs.mkdirSync(videoDir, { recursive: true });

  console.log(`Launching browser (headed=${headed})...`);
  const browser = await launchBrowser(headed);
  const context = await browser.newContext({
    viewport: { width: 1280, height: 720 },
    recordVideo: { dir: videoDir, size: { width: 1280, height: 720 } },
    permissions: ['clipboard-read', 'clipboard-write'],
  });

  const page = await context.newPage();
  const video = page.video();

  try {
    console.log(`[1/6] Opening FairTab at ${fairtabUrl}...`);
    await page.goto(fairtabUrl, { waitUntil: 'networkidle' });
    await page.waitForSelector('[data-testid="assigned-variant"]');
    await sleep(1000);

    await showSubtitle(
      page,
      'FairTab: Splitting a party bill when only some people drank is always awkward.',
    );
    await sleep(5000);

    await showSubtitle(
      page,
      "Hypothesis: Defaulting to 'Fair Split' (separating alcohol) increases share rate vs. Equal Split.",
    );
    await sleep(5500);

    console.log('[2/6] Adjusting bill inputs...');
    await page.getByLabel('Food & Tax Total').fill('4800');
    await sleep(500);
    await page.getByLabel('Food & Tax Total').fill('4500');
    await sleep(400);
    await page.getByLabel('Alcohol Total').fill('3200');
    await sleep(400);
    await page.getByLabel('Total People').fill('6');
    await sleep(400);
    await page.getByLabel('Number of Drinkers').fill('4');
    await highlightElement(page, '[data-testid="assigned-variant"]');

    await showSubtitle(
      page,
      'Flagsmith (Docker) splits traffic 50/50 between equal_first and fair_first.',
    );
    await sleep(5000);

    console.log('[3/6] Switching random users to demonstrate both variants...');
    const initialVariantText = await page
      .locator('[data-testid="assigned-variant"]')
      .innerText();
    const targetVariant = initialVariantText.includes('fair_first')
      ? 'equal_first'
      : 'fair_first';

    for (let attempt = 0; attempt < 15; attempt++) {
      await page.getByRole('button', { name: /New Random User/i }).click();
      await sleep(1100);
      const currentText = await page
        .locator('[data-testid="assigned-variant"]')
        .innerText();
      if (currentText.includes(targetVariant)) {
        await highlightElement(page, '[data-testid="assigned-variant"]');
        break;
      }
    }
    await sleep(4000);

    console.log('[4/6] Copying WhatsApp summary and showing telemetry...');
    await page.getByRole('button', { name: /Copy Split for WhatsApp/i }).click();
    await sleep(800);
    const eventsBtn = page.getByRole('button', { name: /Events \(/i });
    if (await eventsBtn.isVisible().catch(() => false)) {
      await eventsBtn.click();
    }

    await showSubtitle(
      page,
      'Clicking Copy fires our primary conversion metric (split_copied) to Flagsmith.',
    );
    await sleep(5000);

    console.log(`[5/6] Navigating to Flagsmith at ${flagsmithUrl}...`);
    await page.goto(flagsmithUrl, { waitUntil: 'domcontentloaded' });
    await loginFlagsmithIfPrompted(page, flagsmithEmail, flagsmithPassword, headed);
    await navigateToExperimentPage(page, flagsmithUrl);

    await showSubtitle(
      page,
      'Experiment Results: Simulated traffic shows fair_first winning with higher conversion.',
    );
    await sleep(5500);

    console.log('[6/6] Highlighting rollout controls...');
    const rolloutBtn = page
      .locator('button:has-text("Roll out"), button:has-text("Conclude"), button:has-text("Ship")')
      .first();
    if (await rolloutBtn.isVisible({ timeout: 2500 }).catch(() => false)) {
      await rolloutBtn.scrollIntoViewIfNeeded();
      await rolloutBtn.evaluate((el) => {
        el.style.outline = '3px solid #34d399';
        el.style.outlineOffset = '4px';
      });
    }

    await showSubtitle(
      page,
      'Rolling out fair_first to 100% live in Flagsmith—zero code changes or redeploys.',
    );
    await sleep(5500);
  } finally {
    await context.close();
    await browser.close();
  }

  const savedPath = await video.path();
  console.log(`\nDemo video saved to:\n${savedPath}`);
}

main().catch((err) => {
  console.error('\nDemo recording failed:', err.message || err);
  process.exit(1);
});
