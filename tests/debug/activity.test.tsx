// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/preact';
import { afterEach, expect, it, vi } from 'vitest';
import { ActivityLog } from '../../src/ui/components/debug/ActivityLog';
import { debugActivity } from '../../src/ui/debug/commands';
import { debugLog, recordDebugChange } from '../../src/ui/debug/qa';

afterEach(() => {
  cleanup();
  debugActivity.value = [];
  debugLog.value = [];
  vi.unstubAllGlobals();
});

it('shows existing debug entries, copies the filtered command log and clears both histories', async () => {
  const writeText = vi.fn(async () => {});
  vi.stubGlobal('navigator', { clipboard: { writeText } });
  recordDebugChange('Existing debug entry', 0);
  debugActivity.value = [{
    at: 1000, id: 'events.market', label: 'Trigger market event', status: 'success', description: 'Completed.',
  }];
  render(<ActivityLog />);

  const log = within(screen.getByRole('region', { name: 'Activity log' }));
  expect(log.getByText('Existing debug entry')).toBeTruthy();
  fireEvent.input(log.getByLabelText('Filter activity log'), { target: { value: 'market success' } });
  expect(log.queryByText('Existing debug entry')).toBeNull();
  fireEvent.click(log.getByRole('button', { name: 'Copy log' }));
  await waitFor(() => expect(writeText).toHaveBeenCalledWith(
    '00:00:01  success  events.market  Trigger market event · Completed.',
  ));
  fireEvent.click(log.getByRole('button', { name: 'Collapse' }));
  expect(log.getByRole('button', { name: 'Expand' }).getAttribute('aria-expanded')).toBe('false');
  fireEvent.click(log.getByRole('button', { name: 'Clear' }));
  expect(debugActivity.value).toEqual([]);
  expect(debugLog.value).toEqual([]);
});
