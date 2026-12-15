import { describe, expect, it, vi } from 'vitest';
import { CommandError, DebugCommandRegistry, debugActivity, type DebugCommand } from '../../src/ui/debug/commands';

const command = (overrides: Partial<DebugCommand> = {}): DebugCommand => ({
  id: 'state.test', view: 'state', category: 'Exact resources', label: 'Set balance', keywords: 'money zł',
  risk: 'normal', execute: vi.fn(), ...overrides,
});

describe('DevTools registry', () => {
  it('finds commands by group and keywords and checks availability again at execution', async () => {
    const record = vi.fn();
    const registry = new DebugCommandRegistry(record);
    const action = command();
    registry.register(action.id, () => action);
    expect(registry.search('resources zl')).toEqual([action]);
    expect(record).not.toHaveBeenCalled();
    action.unavailableReason = 'Requires an active game.';
    expect(await registry.run(action.id)).toBe('blocked');
    expect(action.execute).not.toHaveBeenCalled();
    expect(record).toHaveBeenCalledWith(expect.objectContaining({
      id: action.id, status: 'blocked', description: 'Requires an active game.',
    }));
  });

  it('requires confirmation and leaves a cancelled action out of the log', async () => {
    const record = vi.fn();
    const registry = new DebugCommandRegistry(record);
    const action = command({ risk: 'destructive' });
    registry.register(action.id, () => action);
    expect(await registry.run(action.id)).toBe('confirm');
    expect(action.execute).not.toHaveBeenCalled();
    expect(record).not.toHaveBeenCalled();
    expect(await registry.run(action.id, true)).toBe('success');
    expect(action.execute).toHaveBeenCalledTimes(1);
    expect(record).toHaveBeenCalledTimes(1);
  });

  it('records an asynchronous command only after it finishes', async () => {
    const record = vi.fn();
    const registry = new DebugCommandRegistry(record);
    let resolve!: (value: string) => void;
    const action = command({ execute: () => new Promise(done => { resolve = done; }) });
    registry.register(action.id, () => action);
    const pending = registry.run(action.id);
    expect(record).not.toHaveBeenCalled();
    resolve('Preset loaded.');
    expect(await pending).toBe('success');
    expect(record).toHaveBeenCalledWith(expect.objectContaining({ status: 'success', description: 'Preset loaded.' }));
  });

  it('keeps state data and input out of errors and bounds the history', async () => {
    debugActivity.value = [];
    try {
      const registry = new DebugCommandRegistry();
      const action = command({ execute: () => { throw new CommandError('Save validation failed.', 'private input'); } });
      registry.register(action.id, () => action);
      expect(await registry.run(action.id)).toBe('error');
      expect(debugActivity.value[0].description).toBe('Save validation failed.');
      for (let i = 0; i < 201; i++) await registry.run(action.id);
      expect(debugActivity.value).toHaveLength(200);
    } finally {
      debugActivity.value = [];
    }
  });
});
