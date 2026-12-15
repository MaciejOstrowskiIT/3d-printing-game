import { signal } from '@preact/signals';
import { matchesQuery } from './deepLink';

export type DebugView = 'overview' | 'state' | 'events' | 'simulation' | 'unlocks' | 'qa';
export type CommandStatus = 'success' | 'error' | 'blocked';

export interface DebugCommand<Args = unknown> {
  id: string;
  view: DebugView;
  category: string;
  label: string;
  keywords: string;
  risk: 'normal' | 'destructive';
  confirmation?: string;
  unavailableReason?: string;
  field?: string;
  reveal?: () => void;
  execute: (args: Args) => void | string | Promise<void | string>;
}

export interface ActivityEntry {
  at: number;
  id: string;
  label: string;
  status: CommandStatus;
  description: string;
}

export const debugActivity = signal<ActivityEntry[]>([]);

export class DebugCommandRegistry {
  private readonly commands = new Map<string, () => DebugCommand>();
  readonly revision = signal(0);

  constructor(private readonly record: (entry: ActivityEntry) => void = entry => {
    debugActivity.value = [...debugActivity.peek(), entry].slice(-200);
  }) {}

  register(id: string, read: () => DebugCommand) {
    this.commands.set(id, read);
    this.refresh();
    return () => { this.commands.delete(id); this.refresh(); };
  }

  refresh() {
    this.revision.value++;
  }

  search(query: string) {
    void this.revision.value;
    return Array.from(this.commands.values(), read => read()).filter(command =>
      matchesQuery([command.label, command.category, command.view, command.id, command.keywords].join(' '), query));
  }

  async run(id: string, confirmed = false, args?: unknown) {
    const command = this.commands.get(id)?.();
    if (!command) return 'blocked';
    const finish = (status: CommandStatus, description: string) => {
      this.record({ at: Date.now(), id, label: command.label, status, description });
      return status;
    };
    if (command.unavailableReason) return finish('blocked', command.unavailableReason);
    if (command.risk === 'destructive' && !confirmed) return 'confirm';
    try {
      const result = command.execute(args);
      const description = typeof result === 'object' ? await result : result;
      return finish('success', description || 'Completed.');
    } catch (error) {
      return finish('error', error instanceof CommandError ? error.summary : 'Action could not be completed.');
    }
  }
}

/** User input and state payloads stay out of activity entries. */
export class CommandError extends Error {
  constructor(public readonly summary: string, message = summary) {
    super(message);
  }
}
