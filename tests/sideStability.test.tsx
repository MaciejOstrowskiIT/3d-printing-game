// @vitest-environment jsdom
import { act, cleanup, render } from '@testing-library/preact';
import { afterEach, expect, it } from 'vitest';
import { createState } from '../src/core/state';
import { PrintProgress } from '../src/ui/components/side/printControls';
import { loadDebugState } from '../src/ui/store';

afterEach(cleanup);

it('keeps the same print progress row when printing becomes too fast to track', () => {
  const slow = { ...createState(), spd: 0.25 };
  loadDebugState(slow);
  const view = render(<PrintProgress />);
  const row = view.getByRole('meter');

  act(() => loadDebugState({ ...slow, auto: 50 }));

  expect(view.container.querySelector('.print-progress')).toBe(row);
  expect(view.queryByRole('meter')).toBeNull();
  expect(row.hasAttribute('hidden')).toBe(false);
  expect(row.querySelector('.meter')).not.toBeNull();

  act(() => loadDebugState(slow));

  expect(view.getByRole('meter')).toBe(row);
});
