// @vitest-environment jsdom
import { cleanup, fireEvent, render } from '@testing-library/preact';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createState } from '../src/core/state';
import { serialize } from '../src/core/save';
import { GAME_KEY } from '../src/platform/Platform';
import { readConsent } from '../src/platform/consent';
import { analytics } from '../src/ui/analytics';
import { Title } from '../src/ui/components/Title';
import { consent } from '../src/ui/consent';
import { game, loadSavedGame } from '../src/ui/store';

beforeEach(() => {
  localStorage.clear();
  (analytics as { enabled: boolean }).enabled = false;
  consent.value = readConsent();
  game.reset();
  loadSavedGame();
});

afterEach(() => {
  cleanup();
  (analytics as { enabled: boolean }).enabled = false;
  vi.restoreAllMocks();
});

describe('Title first-launch prompts', () => {
  it('shows analytics consent before the tutorial offer so both never stack at once', () => {
    (analytics as { enabled: boolean }).enabled = true;
    const { container } = render(<Title />);

    expect(container.querySelector('.title-box')?.classList.contains('title-first')).toBe(true);
    expect(container.querySelector('.consent')).not.toBeNull();
    expect(container.querySelector('.tut-offer')).toBeNull();

    fireEvent.click(container.querySelectorAll('.consent button')[1]);
    expect(container.querySelector('.consent')).toBeNull();
    expect(container.querySelector('.tut-offer')).not.toBeNull();
  });

  it('shows the tutorial offer immediately when analytics is disabled', () => {
    const { container } = render(<Title />);

    expect(container.querySelector('.title-box')?.classList.contains('title-first')).toBe(true);
    expect(container.querySelector('.consent')).toBeNull();
    expect(container.querySelector('.tut-offer')).not.toBeNull();
  });

  it('keeps the returning-player layout without first-launch class or tutorial offer', () => {
    localStorage.setItem(GAME_KEY, serialize({ ...createState(), total: 42 }, 1));
    loadSavedGame();
    const { container } = render(<Title />);

    expect(container.querySelector('.title-box')?.classList.contains('title-first')).toBe(false);
    expect(container.querySelector('.tut-offer')).toBeNull();
  });
});
