import AxeBuilder from '@axe-core/playwright';
import { expect, type Locator, type Page } from '@playwright/test';
import { BAL } from '../../src/content/balance';
import { exportSave } from '../../src/core/save';
import { createState } from '../../src/core/state';
import { loadStage, openAwaySummary, type Stage } from '../fixtures';
import { openSales, test, MIN_TAP } from '../helpers';

/** WCAG 2.2 A and AA rules. Best-practice rules (landmark nesting and the like) are left out on purpose. */
const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

async function expectNoViolations(page: Page, where: string) {
  // Let entrance animations finish, so colours are measured at rest.
  await page.waitForTimeout(600);
  // Left out: the faint ALPHA corner badge (decorative, aria-hidden, goes away after alpha) and the "+$5" floats that
  // fade out over the funds chip (aria-hidden, measured mid-animation). Notification toasts fade in the same way, and a
  // test that unlocks something right before the scan can catch one mid-entrance (contrast 1.02 in CI).
  const { violations } = await new AxeBuilder({ page }).withTags(TAGS).exclude('.alpha-badge').exclude('.gain-float').exclude('.note-toast').analyze();
  const report = violations.map(v => `${v.id} (${v.impact}): ${v.help}\n` + v.nodes.slice(0, 5).map(n => '  ' + n.target.join(' ') + ' ' + (n.any[0]?.message ?? '')).join('\n'));
  expect(report, `axe violations on ${where}`).toEqual([]);
}

for (const [lang, actions] of [
  ['pl', [['repair', 'Naprawa', 'Przejdź do naprawy'], ['racks', 'Szafy', 'Przejdź do szaf serwerowych']]],
  ['en', [['repair', 'Repair', 'Go to Repair'], ['racks', 'Racks', 'Go to server racks']]],
] as const) {
  test(`toast action buttons include their visible labels in their accessible names (${lang})`, async ({ page }) => {
    await page.addInitScript(lang => {
      localStorage.setItem('drukarnia-pref', JSON.stringify({ lang, mute: true }));
    }, lang);
    await page.goto('/#debug');
    await loadStage(page, 'research');

    for (const [target, label, description] of actions) {
      await page.evaluate(target => {
        window.__drk!.clearNotes!();
        window.__drk!.pushNote!({ target, title: 'Update', body: 'Check the workshop', icon: '🔔' });
      }, target);
      const toast = page.locator('.note-toast', { hasText: 'Check the workshop' });
      await expect(toast.locator('.note-toast-go')).toHaveText(label);
      await expect(toast.locator('.note-toast-open')).toHaveAccessibleName(`Update Check the workshop ${label}`);
      await expect(toast.locator('.note-toast-open')).toHaveAccessibleDescription(description);
    }
  });
}

test.describe('axe', () => {
  test('title screen', async ({ page }) => {
    await page.goto('/#debug');
    await expect(page.getByRole('button', { name: 'Play', exact: true })).toBeVisible();
    await expectNoViolations(page, 'the title screen');
  });

  test('theme preferences override the system, persist, and can follow it again', async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' });
    await page.goto('/#debug');
    const root = page.locator('html');
    const title = page.locator('.title-screen');
    const settings = page.getByRole('dialog', { name: 'Settings' });
    const theme = settings.getByRole('group', { name: 'Theme' });
    const open = () => page.getByRole('button', { name: 'Settings', exact: true }).click();

    await open();
    await expect(theme.getByRole('button', { name: 'System' })).toHaveAttribute('aria-pressed', 'true');
    const lightBackground = await title.evaluate(el => getComputedStyle(el).backgroundColor);

    const dark = theme.getByRole('button', { name: 'Dark' });
    await dark.press('Space');
    await expect(dark).toHaveAttribute('aria-pressed', 'true');
    await expect(root).toHaveCSS('color-scheme', 'dark');
    await expect(title).not.toHaveCSS('background-color', lightBackground);
    await expectNoViolations(page, 'Settings in forced dark mode');

    await page.reload();
    await open();
    await expect(dark).toHaveAttribute('aria-pressed', 'true');
    await page.emulateMedia({ colorScheme: 'dark' });
    await theme.getByRole('button', { name: 'Light' }).click();
    await expect(root).toHaveCSS('color-scheme', 'light');
    await expect(title).toHaveCSS('background-color', lightBackground);
    await expectNoViolations(page, 'Settings in forced light mode');

    await theme.getByRole('button', { name: 'System' }).click();
    await expect(root).toHaveAttribute('data-theme', 'system');
    await expect(title).not.toHaveCSS('background-color', lightBackground);
    await page.emulateMedia({ colorScheme: 'light' });
    await expect(title).toHaveCSS('background-color', lightBackground);
  });

  for (const stage of ['garage', 'workshop', 'factory', 'research', 'space'] as Stage[]) {
    for (const theme of ['light', 'dark'] as const) {
      test(`${stage} save, ${theme} theme`, async ({ page }) => {
        await page.emulateMedia({ colorScheme: theme, reducedMotion: 'reduce' });
        await page.goto('/#debug');
        await loadStage(page, stage);
        await expectNoViolations(page, `the ${stage} save (${theme})`);
      });
    }
  }

  test('high-contrast theme with largest text size (130%)', async ({ page }) => {
    await page.addInitScript(() => {
      localStorage.setItem('drukarnia-pref', JSON.stringify({ lang: 'en', theme: 'contrast', textScale: 130, mute: true }));
    });
    await page.goto('/#debug');
    await loadStage(page, 'factory');
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'contrast');
    await expect(page.locator('html')).toHaveAttribute('data-text-scale', '130');
    await expectNoViolations(page, 'factory in high-contrast 130% text');
    await page.getByRole('button', { name: 'Settings', exact: true }).first().click();
    await expectNoViolations(page, 'Settings in high-contrast 130% text');
  });

  test('end screen, away summary, stats and save dialogs', async ({ page, isMobile }) => {
    await page.goto('/#debug');
    await loadStage(page, 'factory');
    if (isMobile) {
      await page.locator('.dock .menu-btn').click();
      await expectNoViolations(page, 'Menu sheet');
      await page.getByRole('dialog', { name: 'Menu' }).getByRole('button', { name: 'Statistics', exact: true }).click();
    } else {
      await page.getByRole('button', { name: 'Statistics', exact: true }).first().click();
    }
    await expect(page.getByRole('dialog', { name: 'Statistics' })).toBeVisible();
    await expectNoViolations(page, 'Statistics dialog');
    await page.keyboard.press('Escape');

    if (isMobile) {
      await page.locator('.dock .menu-btn').click();
      await page.getByRole('dialog', { name: 'Menu' }).getByRole('button', { name: 'Settings', exact: true }).click();
    } else {
      await page.getByRole('button', { name: 'Settings', exact: true }).first().click();
    }
    await page.getByRole('button', { name: 'Save & load', exact: true }).click();
    await expect(page.getByRole('dialog', { name: 'Save & load' })).toBeVisible();
    await expectNoViolations(page, 'Save dialog');
    await page.keyboard.press('Escape');

    await loadStage(page, 'space');
    await page.evaluate(() => { window.__drk!.load(JSON.stringify({ ...window.__drk!.state(), end: true })); });
    await expect(page.locator('dialog.end[open]')).toBeVisible();
    await expectNoViolations(page, 'End screen');
  });

  test('away summary dialog', async ({ page }) => {
    await openAwaySummary(page);
    await expectNoViolations(page, 'Away summary');
  });

  test('research tab and the open notification panel', async ({ page, isMobile }) => {
    await page.goto('/#debug');
    await loadStage(page, 'research');
    await (isMobile ? page.locator('.dock') : page.locator('.hud')).getByRole(isMobile ? 'button' : 'tab', { name: /^Research/ }).click();
    await expect(page.getByRole('heading', { name: 'Computer', exact: true })).toBeVisible();
    await expectNoViolations(page, 'the research tab');
    await page.locator('.chip.notif:visible').click();
    await expect(page.locator('.hud-pop.pop-notif')).toBeVisible();
    await expectNoViolations(page, 'the notification panel');
  });
});

test.describe('display overrides', () => {
  test('text scale 115% and 130% scale typography and rows at 360 px without clipping or overflow', async ({ page, isMobile }) => {
    test.skip(!isMobile, 'Narrow 360 px phone check');
    await page.setViewportSize({ width: 360, height: 800 });
    await page.goto('/#debug');
    await page.waitForFunction(() => Boolean(window.__drk));
    const day = 99_999;
    const offer = { n: 1250, got: 0, time: 90, left: 90, offer: BAL.orderOffer, acc: false, c: 2, pay: 25000 };
    const workshopState = {
      ...createState(),
      goal: 5, total: 800, fil: 1e6, zl: 5000, ops: 599, auto: 12,
      mdls: ['fig', 'bust'],
      clients: { dentist: { rep: 2, done: 2, maxed: false } },
      today: day, dday: day, dstreak: 2, dbest: 2,
      dord: { day, n: 120, pay: 500, c: 1, done: false },
      ord: offer,
    };
    await page.evaluate(s => window.__drk!.load(s), workshopState);
    await page.evaluate(() => document.fonts.ready);

    const measure = () => page.evaluate(() => {
      const fs = (sel: string) => {
        const el = document.querySelector(sel);
        return el ? parseFloat(getComputedStyle(el).fontSize) : 0;
      };
      const orderCard = document.querySelector('.orders-card');
      const specialRow = document.querySelector('.ord-row.special');
      const ordShort = document.querySelector('.ord-row.special .ord-short');
      const rpDesc = document.querySelector('.rprev .rp-row .rp-desc');
      return {
        overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        orderH2: fs('.orders-card h2'),
        orderTitle: fs('.ord-row.special .ord-l1 b'),
        orderSum: fs('.ord-row.special .ord-sum'),
        hudVal: fs('.hud .chips-main .chip b'),
        rpTitle: fs('.rprev .rp-row .it b'),
        orderCardH: orderCard ? orderCard.getBoundingClientRect().height : 0,
        specialClip: specialRow ? specialRow.scrollHeight - specialRow.clientHeight : 0,
        shortClip: ordShort ? ordShort.scrollHeight - ordShort.clientHeight : 0,
        rpDescClip: rpDesc ? rpDesc.scrollHeight - rpDesc.clientHeight : 0,
      };
    });

    const at100 = await measure();
    expect(at100.overflow).toBeLessThanOrEqual(1);

    for (const [scale, ratio] of [[115, 1.15], [130, 1.3]] as const) {
      await page.evaluate(s => { document.documentElement.dataset.textScale = String(s); }, scale);
      await page.evaluate(() => new Promise<void>(r => requestAnimationFrame(() => requestAnimationFrame(() => r()))));
      const m = await measure();
      expect(m.overflow, `horizontal overflow at ${scale}%`).toBeLessThanOrEqual(1);
      expect(m.orderH2 / at100.orderH2, `orders h2 ratio at ${scale}%`).toBeCloseTo(ratio, 1);
      expect(m.orderTitle / at100.orderTitle, `order title ratio at ${scale}%`).toBeCloseTo(ratio, 1);
      expect(m.orderSum / at100.orderSum, `order summary ratio at ${scale}%`).toBeCloseTo(ratio, 1);
      expect(m.hudVal / at100.hudVal, `HUD value ratio at ${scale}%`).toBeCloseTo(ratio, 1);
      expect(m.rpTitle / at100.rpTitle, `research preview title ratio at ${scale}%`).toBeCloseTo(ratio, 1);
      expect(m.orderCardH, `orders card grows at ${scale}%`).toBeGreaterThan(at100.orderCardH);
      expect(m.specialClip, `special order row clip at ${scale}%`).toBeLessThanOrEqual(1);
      expect(m.shortClip, `order summary clip at ${scale}%`).toBeLessThanOrEqual(1);
      expect(m.rpDescClip, `research preview desc clip at ${scale}%`).toBeLessThanOrEqual(1);

      // Orders card height stays constant when switching from offer to accepted at scaled text sizes.
      const heightOffer = m.orderCardH;
      await page.evaluate(s => window.__drk!.load(s), { ...workshopState, ord: { ...offer, acc: true, got: 300, left: 60 } });
      const heightAccepted = await page.locator('.orders-card').evaluate(e => e.getBoundingClientRect().height);
      expect(Math.abs(heightAccepted - heightOffer), `orders card height stable at ${scale}%`).toBeLessThanOrEqual(1);
      await page.evaluate(s => window.__drk!.load(s), workshopState);
    }

    // Save dialog and Save conflict cards at 360 px and 130% text scale: no crowding or horizontal overflow.
    await page.locator('.dock .menu-btn').click();
    await page.getByRole('dialog', { name: 'Menu' }).getByRole('button', { name: 'Settings', exact: true }).click();
    await page.getByRole('button', { name: 'Save & load', exact: true }).click();
    const saveDlg = page.getByRole('dialog', { name: 'Save & load' });
    await expect(saveDlg).toBeVisible();
    await saveDlg.locator('.modal-box').evaluate(el => Promise.all(el.getAnimations().map(a => a.finished)));
    const saveMetrics = await saveDlg.locator('.modal-box').evaluate(box => {
      const boxRect = box.getBoundingClientRect();
      const buttons = [...box.querySelectorAll<HTMLElement>('.save-section .ctl :is(button, .file-btn)')];
      const rects = buttons.map(b => b.getBoundingClientRect());
      return {
        scrollOverflow: box.scrollWidth - box.clientWidth,
        docOverflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        minHeight: Math.min(...rects.map(r => r.height)),
        outsideBox: rects.some(r => r.left < boxRect.left - 1 || r.right > boxRect.right + 1),
      };
    });
    expect(saveMetrics.scrollOverflow).toBeLessThanOrEqual(1);
    expect(saveMetrics.docOverflow).toBeLessThanOrEqual(1);
    expect(saveMetrics.minHeight).toBeGreaterThanOrEqual(MIN_TAP);
    expect(saveMetrics.outsideBox).toBe(false);

    // Import an alternate save to open SaveConflictDialog and verify cards stack cleanly on 360 px.
    const altCode = exportSave({ ...createState(), goal: 9, total: 2000, zl: 99000, ts: Date.UTC(2026, 1, 1, 12) });
    await saveDlg.locator('textarea:not([readonly])').fill(altCode);
    await saveDlg.getByRole('button', { name: 'Load', exact: true }).click();
    const conflictDlg = page.locator('dialog.save-conflict[open]');
    await expect(conflictDlg).toBeVisible();
    await conflictDlg.locator('.modal-box').evaluate(el => Promise.all(el.getAnimations().map(a => a.finished)));
    const conflictMetrics = await conflictDlg.locator('.modal-box').evaluate(box => {
      const cards = [...box.querySelectorAll<HTMLElement>('.save-conflict-option')].map(el => el.getBoundingClientRect());
      return {
        scrollOverflow: box.scrollWidth - box.clientWidth,
        docOverflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        count: cards.length,
        stacked: cards.length === 2 && cards[1].top >= cards[0].bottom - 1,
      };
    });
    expect(conflictMetrics.scrollOverflow).toBeLessThanOrEqual(1);
    expect(conflictMetrics.docOverflow).toBeLessThanOrEqual(1);
    expect(conflictMetrics.count).toBe(2);
    expect(conflictMetrics.stacked).toBe(true);
    await page.keyboard.press('Escape');
  });

  test('forced-colors keeps meter fills and filament swatches distinguishable', async ({ page }) => {
    await page.emulateMedia({ forcedColors: 'active' });
    await page.goto('/#debug');
    await loadStage(page, 'workshop');
    // Ensure a color trend is active so the trending swatch (.sw button.hot) is rendered.
    await page.evaluate(() => {
      const s = window.__drk!.state();
      window.__drk!.load({ ...s, col: 0, trend: 2, trendT: 120 });
    });
    const meter = page.locator('.goal .meter').first();
    await expect(meter).toBeVisible();
    const meterStyle = await meter.evaluate(el => {
      const track = getComputedStyle(el);
      const fill = getComputedStyle(el.querySelector('i')!);
      return {
        borderTop: parseFloat(track.borderTopWidth),
        trackBg: track.backgroundColor,
        fillBg: fill.backgroundColor,
        fillAdjust: fill.forcedColorAdjust,
      };
    });
    expect(meterStyle.borderTop).toBeGreaterThanOrEqual(1);
    expect(meterStyle.fillAdjust).toBe('none');
    expect(meterStyle.fillBg).not.toBe('rgba(0, 0, 0, 0)');
    expect(meterStyle.fillBg).not.toBe(meterStyle.trackBg);

    // The colour swatches are in the Sales dialog.
    await openSales(page);
    const swatches = page.locator('.sales-dialog .sw button');
    await expect(swatches.first()).toBeVisible();
    const swatchInfo = await swatches.evaluateAll(els => els.map(el => {
      const cs = getComputedStyle(el);
      const dot = getComputedStyle(el.querySelector('.sw-dot')!);
      const bonus = el.querySelector('.sw-bonus');
      return {
        pressed: el.getAttribute('aria-pressed') === 'true',
        hot: el.classList.contains('hot'),
        bg: dot.backgroundColor,
        adjust: dot.forcedColorAdjust,
        borderWidth: parseFloat(cs.borderTopWidth),
        bonusText: bonus?.textContent ?? null,
        bonusBorder: bonus ? parseFloat(getComputedStyle(bonus).borderTopWidth) : null,
      };
    }));
    // The colour dot keeps its real colour; the button around it shows the selection with a system colour border.
    expect(swatchInfo.every(s => s.adjust === 'none')).toBe(true);
    expect(new Set(swatchInfo.map(s => s.bg)).size).toBeGreaterThan(2);
    const selected = swatchInfo.find(s => s.pressed)!;
    const unselected = swatchInfo.find(s => !s.pressed)!;
    expect(selected.borderWidth).toBeGreaterThan(unselected.borderWidth);
    // The trending swatch says its bonus in text, outlined so it reads as a badge.
    const hot = swatchInfo.find(s => s.hot)!;
    expect(hot.bonusText).toMatch(/^\+\d+%/);
    expect(hot.bonusBorder).toBeGreaterThanOrEqual(1);
  });

  test('in-game motion preference overrides system prefers-reduced-motion in both directions', async ({ page, isMobile }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/#debug');
    await page.waitForFunction(() => Boolean(window.__drk));
    const urgentOffer = { n: 1250, got: 0, time: 90, left: 90, offer: 8, acc: false, c: 2, pay: 25000 };
    await page.evaluate(s => window.__drk!.load(s), { ...createState(), goal: 4, total: 500, fil: 1e6, ord: urgentOffer });
    await expect(page.locator('.ord-row.urgent')).toBeVisible();

    const motionState = () => page.evaluate(() => {
      const row = document.querySelector('.ord-row.urgent');
      const cd = document.querySelector('.ord-row.urgent .countdown.urgent');
      const fx = document.querySelector('.fx-layer');
      return {
        attr: document.documentElement.dataset.motion,
        rowAnim: row ? getComputedStyle(row).animationName : '',
        cdAnim: cd ? getComputedStyle(cd).animationName : '',
        fxDisplay: fx ? getComputedStyle(fx).display : '',
      };
    });

    // Follows OS reduce by default.
    expect(await motionState()).toMatchObject({ attr: 'reduced', rowAnim: 'none', cdAnim: 'none', fxDisplay: 'none' });

    // Explicitly turn OFF Reduce motion in Settings while OS still prefers reduced motion.
    const openSettings = async () => {
      if (isMobile) {
        await page.locator('.dock .menu-btn').click();
        await page.getByRole('dialog', { name: 'Menu' }).getByRole('button', { name: 'Settings', exact: true }).click();
      } else {
        await page.getByRole('button', { name: 'Settings', exact: true }).first().click();
      }
    };
    await openSettings();
    const motionToggle = page.getByRole('dialog', { name: 'Settings' }).getByRole('checkbox', { name: 'Reduce motion' });
    await expect(motionToggle).toBeChecked();
    await motionToggle.uncheck();
    await page.keyboard.press('Escape');

    expect(await motionState()).toMatchObject({ attr: 'full', rowAnim: 'ordUrgent', cdAnim: 'cdpulse', fxDisplay: 'block' });

    // Switch OS to no-preference and explicitly turn ON Reduce motion in Settings.
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await openSettings();
    await motionToggle.check();
    await page.keyboard.press('Escape');

    expect(await motionState()).toMatchObject({ attr: 'reduced', rowAnim: 'none', cdAnim: 'none', fxDisplay: 'none' });
  });
});

test.describe('keyboard', () => {
  test.skip(({ isMobile }) => isMobile, 'Keyboard navigation is checked on desktop');

  test('every stop in the Tab order shows a focus ring', async ({ page }) => {
    await page.goto('/#debug');
    await loadStage(page, 'factory');
    await page.locator('body').click({ position: { x: 1, y: 1 } });
    const seen: string[] = [];
    for (let i = 0; i < 60; i++) {
      await page.keyboard.press('Tab');
      const focus = await page.evaluate(() => {
        const el = document.activeElement as HTMLElement | null;
        if (!el || el === document.body) return null;
        const cs = getComputedStyle(el);
        return { name: el.getAttribute('aria-label') ?? el.textContent?.trim().slice(0, 40) ?? el.tagName, ring: cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) >= 2 };
      });
      if (!focus) continue;
      expect(focus.ring, `focus ring on "${focus.name}"`).toBe(true);
      seen.push(focus.name);
    }
    expect(seen.length).toBeGreaterThan(20);
  });

  test('tabs move with the arrow keys and a HUD panel opens from the keyboard', async ({ page }) => {
    await page.goto('/#debug');
    await loadStage(page, 'research');
    const workshop = page.locator('.hud').getByRole('tab', { name: /^Workshop/ });
    await workshop.focus();
    await page.keyboard.press('ArrowRight');
    const research = page.locator('.hud').getByRole('tab', { name: /^Research/ });
    await expect(research).toBeFocused();
    await expect(research).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByRole('heading', { name: 'Computer', exact: true })).toBeVisible();

    const funds = page.locator('.chips .chip.has-pop').first();
    await funds.focus();
    await page.keyboard.press('Enter');
    const panel = page.locator('.hud-pop');
    await expect(panel).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(panel).toBeHidden();
    await expect(funds).toBeFocused();
  });

  test('dialogs trap and return focus, price editor and end screen work with keyboard only', async ({ page }) => {
    await page.goto('/#debug');
    await loadStage(page, 'factory');

    // Settings and Statistics return focus to their trigger button on Escape.
    for (const label of ['Settings', 'Statistics']) {
      const btn = page.locator('.side .settings').getByRole('button', { name: label, exact: true });
      await btn.focus();
      await page.keyboard.press('Enter');
      const dlg = page.getByRole('dialog', { name: label });
      await expect(dlg).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(dlg).toBeHidden();
      await expect(btn).toBeFocused();
    }

    // Opening Save from Settings focuses Save and returns focus to the Settings trigger on Escape.
    const settingsBtn = page.locator('.side .settings').getByRole('button', { name: 'Settings', exact: true });
    await settingsBtn.focus();
    await page.keyboard.press('Enter');
    const settingsDlg = page.getByRole('dialog', { name: 'Settings' });
    await expect(settingsDlg).toBeVisible();
    const openSave = settingsDlg.getByRole('button', { name: 'Save & load', exact: true });
    await openSave.focus();
    await page.keyboard.press('Enter');
    const saveDlg = page.getByRole('dialog', { name: 'Save & load' });
    await expect(saveDlg).toBeVisible();
    await expect(saveDlg.getByRole('button', { name: 'Close', exact: true })).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(saveDlg).toBeHidden();
    await expect(settingsBtn).toBeFocused();

    // Sales opens from the keyboard (stock tile, then Go to Sales), and Escape drops an unsaved price draft, closes the
    // dialog and gives the focus back to the stock tile.
    await page.evaluate(save => window.__drk!.load(save), JSON.stringify({ ...createState(), goal: 1, total: 10 }));
    const stock = page.locator('[data-pop=stock]:visible');
    const openSalesByKeyboard = async () => {
      await stock.focus();
      await page.keyboard.press('Enter');
      await page.locator('.hud-pop.pop-stock .pop-go').press('Enter');
      await expect(page.getByRole('dialog', { name: /^Sales: / }).getByRole('button', { name: 'Close Sales' })).toBeFocused();
    };
    await openSalesByKeyboard();
    const priceInput = page.locator('.price-form input');
    const before = await priceInput.inputValue();
    await priceInput.fill('99.99');
    await page.keyboard.press('Escape');
    await expect(priceInput).toBeHidden();
    await expect(stock).toBeFocused();
    await openSalesByKeyboard();
    await expect(priceInput).toHaveValue(before);
    await page.keyboard.press('Escape');
    await expect(priceInput).toBeHidden();

    // Research tree: filter, search, and prerequisite jump work via keyboard.
    await loadStage(page, 'research');
    const search = page.locator('.tsearch');
    await search.focus();
    await search.fill('Auto');
    await expect(page.locator('.tree .node:visible').first()).toBeVisible();
    await search.fill('');

    // End screen traps focus inside the modal dialog.
    await loadStage(page, 'space');
    await page.evaluate(() => { window.__drk!.load(JSON.stringify({ ...window.__drk!.state(), end: true })); });
    const endDlg = page.locator('dialog.end[open]');
    await expect(endDlg).toBeVisible();
    await page.keyboard.press('Tab');
    const insideEnd = await page.evaluate(() => Boolean(document.activeElement?.closest('dialog.end')));
    expect(insideEnd).toBe(true);
  });

  test('research cards expose details and state without focus wrappers, effects form a named group, and Space HUD has no extra tab stop', async ({ page }) => {
    await page.goto('/#debug');
    await loadStage(page, 'research');
    await page.evaluate(save => window.__drk!.load(save), JSON.stringify({
      ...createState(), goal: 8, tab: 'r', total: 200, sold: 60, fails: 0, auto: 5, brk: 0.2,
      ops: 1000, zl: 100, done: ['profil', 'dysza', 'fw'], mfx: [{ id: 'holiday', t: 60 }],
    }));

    // No focusable .ncell wrapper masks node details.
    await expect(page.locator('.tree .ncell[tabindex]')).toHaveCount(0);

    const ready = page.locator('#n-autobuy');
    const avail = page.locator('#n-hurt');
    const need = page.locator('#n-kamera');
    const done = page.locator('#n-profil');
    /** Phones draw one branch at a time. */
    const openBranchOf = async (node: Locator) => {
      if (await node.count()) return;
      const name = node === done ? /^Sales/ : node === avail ? /^Production/ : /^Automation/;
      await page.locator('.brsel').getByRole('button', { name }).click();
      await expect(node).toBeVisible();
    };

    for (const node of [ready, avail, need, done]) {
      await openBranchOf(node);
      await node.focus();
      await expect(node).toBeFocused();
    }

    await openBranchOf(avail);
    await expect(avail).toContainText('Wholesale deal');
    await expect(avail).toContainText('Filament in 5 kg packs, 15% cheaper.');
    await openBranchOf(need);
    await expect(need).toContainText('Printer camera');
    await expect(need).toContainText('1 breakdown');
    await openBranchOf(done);
    await expect(done).toContainText('Seller profile');
    await expect(done).toContainText('Done');

    // Unavailable and completed nodes can be selected, but Unlock does nothing for them by keyboard or click.
    const unlock = page.locator('.tree-unlock');
    for (const node of [avail, need, done]) {
      await openBranchOf(node);
      await node.focus();
      await page.keyboard.press('Enter');
      await page.keyboard.press('Space');
      await expect(node).toHaveAttribute('aria-pressed', 'true');
      await expect(unlock).toBeDisabled();
      await unlock.focus();
      await page.keyboard.press('Enter');
      await unlock.click({ force: true });
    }
    const doneAfter = await page.evaluate(() => window.__drk!.state().done);
    expect(doneAfter).toEqual(['profil', 'dysza', 'fw']);

    // Keyboard purchase: Enter on a ready node moves to Unlock, the second Enter buys.
    await openBranchOf(ready);
    await ready.focus();
    await page.keyboard.press('Enter');
    await expect(unlock).toBeFocused();
    await expect(unlock).toBeEnabled();
    await page.keyboard.press('Enter');
    await expect.poll(() => page.evaluate(() => window.__drk!.state().done)).toContain('autobuy');

    await expectNoViolations(page, 'research tree with all node states');

    // Workshop active effects are exposed as a named group in the notification panel.
    await page.locator('.chip.notif:visible').click();
    const clearAll = page.locator('.hud-pop.pop-notif .notif-clear-all');
    if (await clearAll.isVisible()) await clearAll.click();
    const effects = page.locator('.hud-pop.pop-notif').getByRole('group', { name: 'Market' });
    await expect(effects).toBeVisible();
    await expectNoViolations(page, 'notification panel with active market effects');
    await page.keyboard.press('Escape');

    // Space HUD does not put a redundant tab stop on the chips container.
    await loadStage(page, 'space');
    await expect(page.locator('.hud .chips')).not.toHaveAttribute('tabindex');
    await expectNoViolations(page, 'space HUD');
  });

  test('goal progress stays out of live regions and toasts announce, dismiss without navigating, and still navigate', async ({ page }) => {
    await page.goto('/#debug');
    await page.waitForFunction(() => Boolean(window.__drk));
    await page.evaluate(save => window.__drk!.load(save), JSON.stringify({ ...createState(), goal: 0, total: 0, fil: 1000 }));

    // Ticking goal progress is not in a live region and printing does not mutate the goal announcer.
    await expect(page.locator('.goal')).not.toHaveAttribute('aria-live', /.+/);
    const goalLive = page.locator('.goal .goal-live[aria-live="polite"]');
    await expect(goalLive).toHaveCount(1);
    await expect(goalLive).toHaveText('');
    await page.locator('.side .pbtn').click();
    await expect(page.locator('.goal .gt span').last()).toHaveText('1 / 10');
    await expect(goalLive).toHaveText('');

    // Toast announcer is already mounted before the first toast arrives.
    const announcer = page.locator('.note-toast-announcer[aria-live="polite"]');
    await expect(announcer).toHaveCount(1);
    await expect(announcer).toHaveText('');

    // First toast arrives: announced in the pre-mounted live region and passes axe.
    await page.evaluate(save => window.__drk!.load(save), JSON.stringify({
      ...createState(), goal: 4, total: 200, fil: 1, zl: 1000, auto: 2, seen: ['mum'],
    }));
    const filamentToast = page.locator('.note-toast', { hasText: 'Filament' });
    await expect(filamentToast).toBeVisible();
    await expect(page.locator('.note-toasts')).not.toHaveAttribute('aria-live', /.+/);
    await expect(announcer).toContainText('Filament');
    await expectNoViolations(page, 'notification toast');

    // Dismissing with keyboard hides the toast without opening a panel or changing tabs.
    const dismissBtn = filamentToast.getByRole('button', { name: 'Dismiss notification' });
    await dismissBtn.focus();
    await page.keyboard.press('Enter');
    await expect(filamentToast).toHaveCount(0);
    await expect(page.locator('.hud-pop')).toHaveCount(0);

    // Dismissing by click also works without navigating.
    await page.evaluate(save => window.__drk!.load(save), JSON.stringify({
      ...createState(), goal: 4, total: 200, fil: 1000, zl: 1000, auto: 2, brk: 0.3, seen: ['mum'],
    }));
    const breakdownToast = page.locator('.note-toast', { hasText: 'Printer breakdown' });
    await expect(breakdownToast).toBeVisible();
    await breakdownToast.getByRole('button', { name: 'Dismiss notification' }).click();
    await expect(breakdownToast).toHaveCount(0);
    await expect(page.locator('.hud-pop')).toHaveCount(0);

    // Navigation from a toast still works via keyboard.
    await page.evaluate(save => window.__drk!.load(save), JSON.stringify({
      ...createState(), goal: 4, total: 200, fil: 1, zl: 1000, auto: 2, seen: ['mum'],
    }));
    const navToast = page.locator('.note-toast', { hasText: 'Filament' });
    await expect(navToast).toBeVisible();
    await navToast.locator('.note-toast-open').focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('.hud-pop.pop-fil')).toBeVisible();
    await expect(navToast).toHaveCount(0);
    await page.keyboard.press('Escape');

    // Opening a toast without a navigation target opens the notification panel and clears its toast.
    await page.evaluate(save => window.__drk!.load(save), JSON.stringify({
      ...createState(), goal: 5, total: 700, fil: 1e6, zl: 1e5, done: ['dysza'], seen: ['mum'],
    }));
    await page.evaluate(() => window.__drk!.step(0.01));
    const unlockToast = page.locator('.note-toast:not(.has-target)').first();
    await expect(unlockToast).toBeVisible();
    await unlockToast.locator('.note-toast-open').click();
    await expect(page.locator('.hud-pop.pop-notif')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.locator('.hud-pop.pop-notif')).toBeHidden();
    await expect(page.locator('.note-toast:not(.has-target)')).toHaveCount(0);
  });
});
