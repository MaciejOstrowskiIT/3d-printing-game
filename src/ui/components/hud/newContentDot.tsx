import { t } from '../../i18n';

export const NewContentText = () => <span class="sr-only">{t('tabNewContent')}</span>;

export const NewContentDot = () => <><span class="new-content-dot" aria-hidden="true" /><NewContentText /></>;
