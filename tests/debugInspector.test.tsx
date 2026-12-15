// @vitest-environment jsdom
import { act, cleanup, fireEvent, render } from '@testing-library/preact';
import { computeAccessibleName } from 'dom-accessibility-api';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { opsCap, printSeconds, model } from '../src/core/formulas';
import { createState } from '../src/core/state';
import { Inspector } from '../src/ui/components/debug/Inspector';
import { formatInspectorNumber } from '../src/ui/debug/inspector';
import { debugEdit, game, loadDebugState, portableSave } from '../src/ui/store';

describe('Inspector component', () => {
  beforeEach(() => {
    loadDebugState(createState());
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('gives every button and control a non-empty accessible name', () => {
    const { container } = render(<Inspector />);
    const buttons = [...container.querySelectorAll('button')];
    expect(buttons.length).toBeGreaterThan(0);
    for (const btn of buttons) {
      expect(computeAccessibleName(btn, { hidden: true }).trim()).not.toBe('');
    }
    const inputs = [...container.querySelectorAll('input, textarea')];
    expect(inputs.length).toBeGreaterThan(0);
    for (const input of inputs) {
      expect(computeAccessibleName(input, { hidden: true }).trim()).not.toBe('');
    }
  });

  it('sets exact values for money, figurines, auto printers, reputation and compute through debugEdit', () => {
    const { container } = render(<Inspector />);
    const setExact = (key: string, val: string) => {
      const input = container.querySelector<HTMLInputElement>(`#debug-exact-${key}`)!;
      fireEvent.input(input, { target: { value: val } });
      fireEvent.submit(input.closest('form')!);
    };

    setExact('zl', '750.25');
    setExact('inv', '42');
    setExact('auto', '8');
    setExact('rep', '4');
    setExact('ops', '900');

    expect(game.s.zl).toBe(750.25);
    expect(game.s.inv).toBe(42);
    expect(game.s.auto).toBe(8);
    expect(game.s.rep).toBe(4);
    expect(game.s.ops).toBe(900);
    // Changes applied via debugEdit freeze portable saves
    expect(portableSave()).toBeNull();
    expect(container.querySelector('[role="alert"]')).toBeNull();
  });

  it('preserves an exact input draft and focus through live updates until Set', () => {
    const { container } = render(<Inspector />);
    const money = container.querySelector<HTMLInputElement>('#debug-exact-zl')!;
    const compute = container.querySelector<HTMLInputElement>('#debug-exact-ops')!;
    money.focus();
    fireEvent.input(money, { target: { value: '1234.' } });
    act(() => debugEdit(s => { s.zl = 50; s.ops = 17; }));
    expect(money.value).toBe('1234.');
    expect(document.activeElement).toBe(money);
    expect(compute.value).toBe('17');
    expect(game.s.zl).toBe(50);

    fireEvent.submit(money.closest('form')!);
    expect(game.s.zl).toBe(1234);
    act(() => debugEdit(s => { s.zl = 1240; }));
    expect(money.value).toBe('1240');
  });

  it('filters fields, applies inline edits, updates derived values and refuses invalid edits', () => {
    loadDebugState({ ...createState(), rep: 5 });
    const { container } = render(<Inspector />);

    const search = container.querySelector<HTMLInputElement>('.insp-search')!;
    fireEvent.input(search, { target: { value: 'mem' } });
    const rows = [...container.querySelectorAll('.insp-fields .insp-row:not([hidden])')];
    expect(rows.map(r => r.getAttribute('data-field'))).toEqual(['mem']);

    const memInput = container.querySelector<HTMLInputElement>('#debug-field-mem')!;
    fireEvent.input(memInput, { target: { value: '4' } });
    fireEvent.submit(memInput.closest('form')!);

    expect(game.s.mem).toBe(4);
    const opsCapDd = container.querySelector('[data-derived="opsCap"] dd')!;
    expect(opsCapDd.textContent).toBe(formatInspectorNumber(opsCap(game.s)));

    // Toggle boolean field precision -> updates printSeconds derived value
    fireEvent.input(search, { target: { value: 'precision' } });
    const precisionCheck = container.querySelector<HTMLInputElement>('#debug-field-precision')!;
    expect(precisionCheck.checked).toBe(false);
    fireEvent.change(precisionCheck, { target: { checked: true } });
    expect(game.s.precision).toBe(true);
    const printSecDd = container.querySelector('[data-derived="printSeconds"] dd')!;
    expect(printSecDd.textContent).toBe(formatInspectorNumber(printSeconds(game.s, model(game.s))));

    // Refused numeric edit: auto = -3
    fireEvent.input(search, { target: { value: 'auto' } });
    const autoInput = container.querySelector<HTMLInputElement>('#debug-field-auto')!;
    fireEvent.input(autoInput, { target: { value: '-3' } });
    fireEvent.submit(autoInput.closest('form')!);
    expect(game.s.auto).toBe(0);
    expect(container.querySelector('[role="alert"]')?.textContent).toContain('Invalid saved progress');

    // Refused boolean edit: qOn = true when qLvl = 0
    fireEvent.input(search, { target: { value: 'qOn' } });
    const qOnCheck = container.querySelector<HTMLInputElement>('#debug-field-qOn')!;
    qOnCheck.checked = true;
    fireEvent.change(qOnCheck);
    expect(game.s.qOn).toBe(false);
    expect(qOnCheck.checked).toBe(false);
    expect(container.querySelector('[role="alert"]')?.textContent).toContain('Invalid saved progress');
  });

  it('renders a collapsed read-only JSON view and copies JSON to the clipboard', async () => {
    loadDebugState({ ...createState(), zl: 321 });
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.assign(navigator, { clipboard: { writeText } });

    const { container } = render(<Inspector />);
    const details = container.querySelector<HTMLDetailsElement>('details.insp-json')!;
    expect(details.open).toBe(false);

    const textarea = details.querySelector<HTMLTextAreaElement>('textarea')!;
    expect(textarea.readOnly).toBe(true);
    expect(JSON.parse(textarea.value).zl).toBe(321);

    const copyBtn = [...container.querySelectorAll('button')].find(button => button.textContent === 'Copy state JSON')!;
    fireEvent.click(copyBtn);
    await vi.waitFor(() => expect(writeText).toHaveBeenCalledWith(textarea.value));
    await vi.waitFor(() => expect(container.querySelector('[role="status"]')?.textContent).toBe('Copied.'));
  });
});
