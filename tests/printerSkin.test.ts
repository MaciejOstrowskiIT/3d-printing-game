// @vitest-environment jsdom
import { cleanup, fireEvent, render, waitFor, within } from '@testing-library/preact';
import { h } from 'preact';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { COLORS } from '../src/content/colors';
import { PRINTER_SKIN, PRINTER_SKINS, resolvePrinterSkin } from '../src/content/printerSkins';
import { createState } from '../src/core/state';
import { ShopDialog } from '../src/ui/components/ShopDialog';
import { prefs, setPrefs } from '../src/ui/i18n';
import { platform } from '../src/ui/platform';
import { mountPrinter, PRINTER_SVG } from '../src/ui/scene/printer';
import { owned } from '../src/ui/shop';
import { dialog } from '../src/ui/store';

const BASELINE_PRINTER_SVG = `<rect x="18" y="224" width="284" height="10" rx="4" fill="#0003"/>
<rect x="40" y="20" width="16" height="204" rx="3" fill="var(--frame)"/>
<rect x="264" y="20" width="16" height="204" rx="3" fill="var(--frame)"/>
<rect x="40" y="14" width="240" height="18" rx="4" fill="var(--frame)"/>
<rect x="44" y="16" width="232" height="3" rx="1.5" fill="#ffffff22"/>
<g data-p="turbo" opacity="0"><text data-p="turbotxt" x="58" y="26.6" font-size="7" font-weight="700" letter-spacing=".4" fill="#ffd27a">TURBO</text>
<rect x="90" y="20.5" width="160" height="6" rx="3" fill="#0006"/><rect data-p="turbofill" x="90" y="20.5" width="0" height="6" rx="3" fill="#ff8a2a"/></g>
<rect x="30" y="206" width="260" height="20" rx="5" fill="var(--frame)"/>
<rect x="66" y="196" width="188" height="12" rx="3" fill="#c9b37a"/>
<rect x="66" y="196" width="188" height="3" rx="1.5" fill="#fff6"/>
<circle cx="270" cy="216" r="4" data-p="led" fill="#3cc8e4"/>
<g data-p="vase"></g>
<g data-p="stack"></g>
<g data-p="gantry">
<rect x="56" y="70" width="208" height="8" rx="3" fill="#3a3c45"/>
<rect x="56" y="70" width="208" height="2" fill="#ffffff26"/>
<g data-p="head">
<rect x="140" y="58" width="40" height="34" rx="5" fill="#2f3039"/>
<rect x="140" y="58" width="40" height="5" rx="2" fill="#ffffff2a"/>
<circle cx="160" cy="75" r="7" fill="#4a4c57"/><circle cx="160" cy="75" r="3" fill="#2f3039"/>
<path d="M154 92h12l-3 10h-6z" fill="#b8a46b"/>
<circle data-p="glow" cx="160" cy="104" r="5" fill="#ffb347" opacity="0"/>
<circle cx="160" cy="104" r="2" fill="#ff6a1f"/>
</g>
</g>
<path data-p="filpath" d="M270 32 C 300 40, 300 70, 160 58" stroke="#fff" stroke-width="2.5" fill="none" opacity=".9"/>
<circle cx="292" cy="40" r="20" fill="#f4efe9" stroke="var(--frame)" stroke-width="5"/>
<g data-p="spool"><circle cx="292" cy="40" r="6" fill="var(--frame)"/><rect x="290.5" y="22" width="3" height="10" rx="1.5" fill="var(--frame)" opacity=".55"/><rect x="290.5" y="48" width="3" height="10" rx="1.5" fill="var(--frame)" opacity=".55"/></g>`;

HTMLDialogElement.prototype.showModal = function () {
  this.setAttribute('open', '');
};
HTMLDialogElement.prototype.close = function () {
  this.removeAttribute('open');
};

beforeEach(() => {
  owned.value = [];
  dialog.value = null;
  prefs.value = { lang: 'en', mute: true, motion: true };
});

afterEach(() => {
  cleanup();
  owned.value = [];
  dialog.value = null;
  prefs.value = { lang: 'en', mute: true };
  vi.restoreAllMocks();
});

describe('printer skins', () => {
  it('keeps PRINTER_SVG markup identical to the default baseline', () => {
    expect(PRINTER_SVG).toBe(BASELINE_PRINTER_SVG);
    expect(PRINTER_SKINS.some(s => s.id === 'skin-copper')).toBe(true);
  });

  it('resolves a chosen skin only when owned and falls back to default otherwise', () => {
    expect(resolvePrinterSkin(undefined, ['skin-copper'])).toBeUndefined();
    expect(resolvePrinterSkin('skin-copper', [])).toBeUndefined();
    expect(resolvePrinterSkin('unknown-skin', ['unknown-skin'])).toBeUndefined();
    expect(resolvePrinterSkin('skin-copper', ['skin-copper'])).toEqual(PRINTER_SKIN['skin-copper']);
  });

  it('recolours only the printer frame when owned and active, leaving filament colours untouched', () => {
    const state = { ...createState(), col: 2, trend: 1 };
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    const mounted = mountPrinter(svg, () => state);

    try {
      // Default: no skin applied.
      expect(svg.style.getPropertyValue('--frame')).toBe('');

      // Chosen but not owned: falls back to default.
      prefs.value = { ...prefs.value, printerSkin: 'skin-copper' };
      expect(svg.style.getPropertyValue('--frame')).toBe('');

      // Owned and chosen: frame variable is updated to copper.
      owned.value = ['skin-copper'];
      expect(svg.style.getPropertyValue('--frame')).toBe(PRINTER_SKIN['skin-copper'].frame);

      // Filament colour on spool and path still comes from COLORS[s.col].
      const filpath = svg.querySelector('[data-p="filpath"]');
      expect(filpath?.getAttribute('stroke')).toBe(COLORS[2].c);
      expect(state.col).toBe(2);
      expect(state.trend).toBe(1);

      // Switching off restores default look.
      prefs.value = { ...prefs.value, printerSkin: undefined };
      expect(svg.style.getPropertyValue('--frame')).toBe('');
    } finally {
      mounted.destroy();
    }
  });

  it('lets the player toggle an owned copper skin on and off in ShopDialog and stores it in Prefs', async () => {
    const savePrefsSpy = vi.spyOn(platform, 'savePrefs');
    owned.value = ['skin-copper'];
    dialog.value = 'shop';

    const { container } = render(h(ShopDialog, { opener: null }));
    const copperRow = container.querySelector<HTMLElement>('[data-shop-item="skin-copper"]')!;
    expect(copperRow).not.toBeNull();

    const equipBtn = within(copperRow).getByRole('button', { name: 'Equip' });
    expect(equipBtn.getAttribute('aria-pressed')).toBe('false');

    fireEvent.click(equipBtn);
    await waitFor(() => {
      const unequipBtn = within(copperRow).getByRole('button', { name: 'Unequip' });
      expect(unequipBtn.getAttribute('aria-pressed')).toBe('true');
    });
    expect(prefs.value.printerSkin).toBe('skin-copper');
    expect(savePrefsSpy).toHaveBeenCalled();
    expect(JSON.parse(savePrefsSpy.mock.calls.at(-1)![0]).printerSkin).toBe('skin-copper');

    // Polish labels work too.
    setPrefs({ lang: 'pl' });
    await waitFor(() => {
      expect(within(copperRow).getByRole('button', { name: 'Zdejmij' })).toBeTruthy();
    });

    // Unequipping clears the pref.
    fireEvent.click(within(copperRow).getByRole('button', { name: 'Zdejmij' }));
    await waitFor(() => {
      const btn = within(copperRow).getByRole('button', { name: 'Załóż' });
      expect(btn.getAttribute('aria-pressed')).toBe('false');
    });
    expect(prefs.value.printerSkin).toBeUndefined();
  });
});
