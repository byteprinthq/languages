import { Card } from '@pterodactyl/sdk';
import { useState } from 'react';
import { http, page, remember, say } from './api';
import Flag from './Flag';
import { useWords } from './words';

/** On the account page: one press, and the panel speaks it. */
export default function Mine() {
    const { t } = useWords();
    const { language, languages } = page();
    const [busy, setBusy] = useState<string | null>(null);
    if (languages.length < 2) return null;
    const choose = async (code: string) => {
        setBusy(code);
        try {
            await http.put('/api/client/extensions/languages/mine', { language: code });
            remember(code, false);
            location.reload();
        } catch (error) {
            setBusy(null);
            say(t('failed'), error);
        }
    };
    return (
        <Card title={t('language')} className='langs-mine'>
            <p className='langs-note'>{t('mine')}</p>
            <div className='langs-choices' role='group' aria-label={t('language')} translate='no'>
                {languages.map((one) => (
                    <button
                        key={one.code}
                        type='button'
                        lang={one.code}
                        aria-pressed={(busy ?? language) === one.code}
                        disabled={busy !== null}
                        className='langs-one'
                        onClick={() => one.code !== language && void choose(one.code)}
                    >
                        <Flag code={one.code} />
                        <bdi>{one.name}</bdi>
                    </button>
                ))}
            </div>
        </Card>
    );
}
