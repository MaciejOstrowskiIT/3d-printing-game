import { createContext, type ComponentChildren } from 'preact';
import { useContext, useId, useLayoutEffect, useRef } from 'preact/hooks';
import { DebugCommandRegistry, type DebugCommand } from '../../debug/commands';

export type ConfirmCommand = (command: DebugCommand, accept: () => void) => void;

export const CommandContext = createContext({
  registry: new DebugCommandRegistry(),
  confirm: undefined as ConfirmCommand | undefined,
});

type Action<Args = void> = Omit<DebugCommand<Args>, 'keywords' | 'risk'> & Partial<Pick<DebugCommand, 'keywords' | 'risk'>>;

export function useCommand<Args = void>(action: Action<Args>) {
  const { registry, confirm } = useContext(CommandContext);
  const current = useRef(action);
  current.current = action;
  const read = (): DebugCommand => ({
    keywords: '', risk: 'normal', ...current.current,
    execute: args => current.current.execute(args as Args),
  });
  useLayoutEffect(() => registry.register(action.id, read), [registry, action.id]);
  useLayoutEffect(() => registry.refresh(), [registry, action.label, action.unavailableReason, action.field]);

  return (args: Args) => {
    const command = read();
    if (command.risk === 'destructive' && !command.unavailableReason && confirm) {
      confirm(command, () => { void registry.run(command.id, true, args); });
    } else {
      void registry.run(command.id, false, args);
    }
  };
}

export function Command({ children, primary, pressed, ...action }: Action & {
  children?: ComponentChildren;
  primary?: boolean;
  pressed?: boolean;
}) {
  const run = useCommand(action);
  const hint = useId();
  return <span class="debug-action">
    <button type="button" class={action.risk === 'destructive' ? 'debug-danger' : primary ? 'debug-primary' : undefined}
      aria-pressed={pressed} disabled={!!action.unavailableReason} aria-describedby={action.unavailableReason ? hint : undefined}
      aria-label={children ? action.label : undefined} onClick={() => run()}>{children ?? action.label}</button>
    {action.unavailableReason && <small id={hint} class="debug-hint">{action.unavailableReason}</small>}
  </span>;
}

export function Card({ title, meta, children }: { title: string; meta?: string; children: ComponentChildren }) {
  return <section class="debug-card" aria-label={title}>
    <h3>{title}{meta && <small>{meta}</small>}</h3>
    <div class="debug-card-body">{children}</div>
  </section>;
}
