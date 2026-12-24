import { DropdownMenu, DropdownMenuItem, Portal } from '@pterodactyl/sdk';
import { ChevronDown } from 'lucide-react';
import { page, remember } from './api';
import Flag from './Flag';
import { useWords } from './words';

/** In the upper corner of every sign-in page, always at the same place: the language in use, and the others behind it. */
export default function Switch() {
    const { t } = useWords();
    const { language, languages } = page();
    const now = languages.find((one) => one.code === language);
    if (!now || languages.length < 2) return null;
    return (
        <Portal>
            <div className='langs-switch' translate='no'>
                <DropdownMenu
                    className='langs-menu'
                    triggerClassName='langs-open'
                    triggerContent={
                        <>
                            <Flag code={now.code} />
                            <span>{now.name}</span>
                            <span className='langs-hidden'>{t('change')}</span>
                            <ChevronDown aria-hidden='true' />
                        </>
                    }
                >
                    {languages.map((one) => (
                        <DropdownMenuItem
                            key={one.code}
                            className='langs-choice'
                            checked={one.code === language}
                            lang={one.code}
                            onClick={() => {
                                remember(one.code, true);
                                if (one.code !== language) location.reload();
                            }}
                        >
                            <span className='langs-line'>
                                <Flag code={one.code} />
                                <bdi translate='no'>{one.name}</bdi>
                            </span>
                        </DropdownMenuItem>
                    ))}
                </DropdownMenu>
            </div>
        </Portal>
    );
}
