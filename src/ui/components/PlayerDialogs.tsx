import { ReportDialog } from './ReportDialog';
import { SaveDialog } from './SaveDialog';
import { SettingsDialog } from './SettingsDialog';
import { StatsDialog } from './StatsDialog';

export function PlayerDialogs() {
  return <><SaveDialog /><SettingsDialog /><StatsDialog /><ReportDialog /></>;
}
