import { useExtensionTranslation } from '@pterodactyl/sdk';

/** The words of resources/lang/<language>/ui.php. Text for people never stands in the code. Nothing stands there until they are loaded. */
export function useWords() {
    const { t, locale, ready } = useExtensionTranslation('ui');
    return { t: ready ? t : () => '', locale };
}
