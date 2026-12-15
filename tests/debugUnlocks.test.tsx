// @vitest-environment jsdom
import { cleanup, fireEvent, render } from '@testing-library/preact';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createState } from '../src/core/state';
import { Unlocks } from '../src/ui/components/debug/Unlocks';
import { game, loadDebugState } from '../src/ui/store';

const button = (root: HTMLElement, name: string) =>
  [...root.querySelectorAll('button')].find(b => b.textContent === name) as HTMLButtonElement;

describe('Unlocks component', () => {
  beforeEach(() => loadDebugState(createState()));
  afterEach(cleanup);

  it('labels every control', () => {
    const { container } = render(<Unlocks />);
    for (const el of container.querySelectorAll('select, input')) expect(el.getAttribute('aria-label')).toBeTruthy();
    for (const b of container.querySelectorAll('button')) expect(b.textContent?.trim()).toBeTruthy();
  });

  it('unlocks the picked research node, then offers to lock it again', () => {
    const { container } = render(<Unlocks />);
    const select = container.querySelector<HTMLSelectElement>('select[aria-label="Research node"]')!;
    const id = select.value;
    fireEvent.click(button(container, 'Unlock'));
    expect(game.s.done).toContain(id);
    fireEvent.click(button(container, 'Lock'));
    expect(game.s.done).not.toContain(id);
  });

  it('goes to space and keeps a new production line disabled without patents', () => {
    const { container } = render(<Unlocks />);
    expect(button(container, 'New production line').disabled).toBe(true);
    fireEvent.click(button(container, 'Go to space'));
    expect(game.s.ph).toBe(2);
    expect(button(container, 'Go to space').disabled).toBe(true);
  });

  it('shows the refusal for a locked material', () => {
    const { container } = render(<Unlocks />);
    const select = container.querySelector<HTMLSelectElement>('select[aria-label="Material"]')!;
    fireEvent.change(select, { target: { value: select.options[select.options.length - 1].value } });
    const action = button(container, 'Make active');
    expect(action.disabled).toBe(true);
    expect(document.getElementById(action.getAttribute('aria-describedby')!)?.textContent).toMatch(/unlocks at/);
  });
});
