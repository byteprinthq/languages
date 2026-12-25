import { Alert, Button, Card, Dialog, Input, Label, PageContentBlock, PageHeading, ProgressBar, Select, Spinner, Switch, toast } from '@pterodactyl/sdk';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { useState } from 'react';
import { base, http, say, why, type Language, type Overview } from './api';
import Flag from './Flag';
import Texts from './Texts';
import { useWords } from './words';
import { useStep } from './step';

const KEY = ['ext-langs', 'overview'];

export default function Owner() {
    const { t, locale } = useWords();
    const cache = useQueryClient();
    const [open, setOpen] = useStep<string | null>(null, (code) => code ?? '', (code) => code);
    const [adding, setAdding] = useState(false);
    const [moving, setMoving] = useState(false);
    const [code, setCode] = useState('');
    const [wrong, setWrong] = useState<string | null>(null);
    const [busy, setBusy] = useState(false);
    const { data, error, refetch } = useQuery({ queryKey: KEY, queryFn: async () => (await http.get<Overview>(base)).data });

    const send = async (what: () => Promise<{ data: Overview }>, done?: string) => {
        setBusy(true);
        try {
            cache.setQueryData(KEY, (await what()).data);
            toast.success(done ?? t('savedPlain'));
            return true;
        } catch (failure) {
            say(t('failed'), failure);
            return false;
        } finally {
            setBusy(false);
        }
    };
    const set = (values: object) => send(() => http.patch<Overview>(`${base}/choices`, values));
    const add = async () => {
        setBusy(true);
        setWrong(null);
        try {
            cache.setQueryData(KEY, (await http.post<Overview>(`${base}/added`, { code: code.trim().toLowerCase() })).data);
            setAdding(false);
            setOpen(code.trim().toLowerCase());
            setCode('');
        } catch (failure) {
            setWrong(why(failure));
        } finally {
            setBusy(false);
        }
    };

    const move = async () => {
        const count = data?.undecided ?? 0;
        if (await send(() => http.post<Overview>(`${base}/everybody`, { language: data?.default }), t('moved', { count }))) setMoving(false);
    };
    // Inside a sentence a language is called as the reader calls it, not as its own speakers do.
    const target = data ? (new Intl.DisplayNames([locale], { type: 'language' }).of(data.default) ?? data.default) : '';

    const chosen = data?.languages.find((one) => one.code === open);
    if (chosen && data) return <Texts language={chosen} back={() => { setOpen(null); void refetch(); }} remove={() => send(() => http.delete<Overview>(`${base}/added/${chosen.code}`))} />;

    return (
        <PageContentBlock title={t('title')}>
            <PageHeading title={t('title')} description={t('about')} />
            {error ? (
                <div className='langs-stack'>
                    <Alert type='danger' title={t('failed')}>{why(error)}</Alert>
                    <div><Button onClick={() => void refetch()}>{t('again')}</Button></div>
                </div>
            ) : !data ? (
                <Spinner size='large' centered />
            ) : (
                <div className='langs-stack'>
                    <Card>
                        <div className='langs-settings'>
                            <div>
                                <Label htmlFor='langs-default'>{t('default')}</Label>
                                <Select id='langs-default' value={data.default} disabled={busy || data.fixed} options={data.languages.filter((one) => one.on).map(({ code, name }) => ({ value: code, label: name }))} onChange={(value) => void set({ default: value })} />
                                <p className='langs-note'>{data.fixed ? t('fixed') : t('defaultHelp')}</p>
                            </div>
                            <div>
                                <Label htmlFor='langs-visitors'>{t('visitors')}</Label>
                                <Select id='langs-visitors' value={data.visitors} disabled={busy} options={[{ value: 'browser', label: t('visitorsBrowser') }, { value: 'default', label: t('visitorsDefault') }]} onChange={(value) => void set({ visitors: value })} />
                            </div>
                        </div>
                        {data.undecided > 0 && (
                            <div className='langs-undecided'>
                                <p>{t('undecided', { count: data.undecided })}</p>
                                <Button isSecondary disabled={busy} onClick={() => setMoving(true)}>{t('everybody', { language: target })}</Button>
                            </div>
                        )}
                        {data.moved > 0 && (
                            <div className='langs-undecided'>
                                <p>{t('wasMoved', { count: data.moved })}</p>
                                <Button isSecondary disabled={busy} onClick={() => void send(() => http.delete<Overview>(`${base}/everybody`), t('undone'))}>{t('undo')}</Button>
                            </div>
                        )}
                    </Card>
                    <ul className='langs-list'>
                        {data.languages.map((one) => (
                            <Line key={one.code} one={one} total={data.total} busy={busy} open={() => setOpen(one.code)} turn={(on) => void set({ on: { code: one.code, on } })} />
                        ))}
                    </ul>
                    <div><Button isSecondary onClick={() => setAdding(true)}><Plus aria-hidden='true' className='langs-icon' />{t('add')}</Button></div>
                </div>
            )}
            <Dialog open={moving && data !== undefined} onClose={() => setMoving(false)} title={t('moveTitle', { language: target })}>
                <div className='langs-stack'>
                    <p>{t('moveCount', { count: data?.undecided ?? 0 })}</p>
                    <p className='langs-note'>{t('moveHelp')}</p>
                </div>
                <Dialog.Footer>
                    <Button type='button' isSecondary onClick={() => setMoving(false)}>{t('cancel')}</Button>
                    <Button type='button' disabled={busy} onClick={() => void move()}>{t('everybody', { language: target })}</Button>
                </Dialog.Footer>
            </Dialog>
            <Dialog open={adding} onClose={() => setAdding(false)} title={t('add')}>
                <form className='langs-stack' onSubmit={(event) => { event.preventDefault(); void add(); }}>
                    <div>
                        <Label htmlFor='langs-code'>{t('code')}</Label>
                        <Input id='langs-code' dir='ltr' value={code} maxLength={2} autoCapitalize='none' autoComplete='off' spellCheck={false} aria-invalid={wrong !== null} aria-describedby='langs-code-help' onChange={(event) => setCode(event.currentTarget.value)} />
                        {wrong && <p role='alert' className='langs-wrong'>{wrong}</p>}
                        <p id='langs-code-help' className='langs-note'>{t('codeHelp')}</p>
                    </div>
                    <Dialog.Footer>
                        <Button type='button' isSecondary onClick={() => setAdding(false)}>{t('cancel')}</Button>
                        <Button type='submit' disabled={busy || code.trim().length !== 2}>{t('add')}</Button>
                    </Dialog.Footer>
                </form>
            </Dialog>
        </PageContentBlock>
    );
}

function Line({ one, total, busy, open, turn }: { one: Language; total: number; busy: boolean; open: () => void; turn: (on: boolean) => void }) {
    const { t } = useWords();
    // 99.9 % is not all of it.
    const percent = Math.floor((one.done / total) * 100);
    return (
        <li className='langs-row' data-off={!one.on || undefined}>
            <Flag code={one.code} />
            <div className='langs-name'>
                <bdi lang={one.code} translate='no'>{one.name}</bdi>
                <span className='langs-note'>{[one.people > 0 && t('people', { count: one.people }), one.changed > 0 && t('changedCount', { count: one.changed })].filter(Boolean).join(', ')}</span>
            </div>
            <div className='langs-progress'>
                <span>{one.code === 'en' ? t('original') : t('complete', { percent })}</span>
                {one.code !== 'en' && percent < 100 && <ProgressBar tone='accent' value={percent} label={t('complete', { percent })} />}
            </div>
            <div className='langs-on'>{one.code !== 'en' && <Switch checked={one.on} disabled={busy} aria-label={`${t('offered')}: ${one.name}`} onChange={turn} />}</div>
            <Button isSecondary aria-label={t('textsOf', { language: one.name })} onClick={open}>{t('texts')}</Button>
        </li>
    );
}
