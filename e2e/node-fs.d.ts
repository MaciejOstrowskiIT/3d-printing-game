// The project has no @types/node; the iPhone SE walkthrough only needs these two calls.
declare module 'node:fs' {
  export function mkdirSync(path: string, options?: { recursive?: boolean }): void;
  export function writeFileSync(path: string, data: string): void;
}
