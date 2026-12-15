// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/preact';
import { afterEach, expect, it } from 'vitest';
import { exportSave } from '../src/core/save';
import { createState, SAVE_VERSION } from '../src/core/state';
import { SaveDialog } from '../src/ui/components/SaveDialog';
import { prefs } from '../src/ui/i18n';
import { dialog } from '../src/ui/store';

afterEach(cleanup);

it.each([
  ['en', 'Save & load', 'Import save', 'Load', { v: SAVE_VERSION + 1 },
    'This version of the game cannot load that save.'],
  ['pl', 'Zapis i wczytywanie', 'Importuj zapis', 'Wczytaj', { inv: -20 },
    'Gra nie może odczytać danych postępu z tego zapisu.'],
] as const)('explains why a save file was refused in %s', async (lang, title, label, load, fields, message) => {
  prefs.value = { lang, mute: true };
  dialog.value = 'save';
  render(<SaveDialog />);
  const modal = within(screen.getByRole('dialog', { name: title }));
  const code = exportSave({ ...createState(), ...fields });
  const file = { text: async () => code };
  fireEvent.change(modal.getByLabelText(lang === 'pl' ? 'Z pliku' : 'From file'), { target: { files: [file] } });
  await modal.findByDisplayValue(code);
  expect((modal.getByRole('textbox', { name: label }) as HTMLTextAreaElement).value).toBe(code);
  fireEvent.click(modal.getAllByRole('button', { name: load }).at(-1)!);
  expect(modal.getByRole('status').textContent).toContain(message);
});
