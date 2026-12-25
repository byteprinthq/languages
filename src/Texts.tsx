import { Alert, Button, Dialog, Empty, EmptyDescription, EmptyHeader, EmptyTitle, Input, Label, PageContentBlock, PageHeading, Select, Spinner, TextArea, toast, useDebouncedCallback } from '@pterodactyl/sdk';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { ChevronLeft } from 'lucide-react';
import { useRef, useState } from 'react';
import { base, http, say, why, type Language, type Row, type Rows } from './api';
import { useWords } from './words';

type Show = 'all' | 'missing' | 'changed';

/** Every text of one language: search, change, back to ours, out and in as a file. */
export default function Texts({ language, back, remove }: { language: Language; back: () => void; remove: () => Promise<boolean> }) {
    const { t } = useWords();
    const [search, setSearch] = useState('');
    const [show, setShow] = useState<Show>(language.ours ? 'all' : 'missing');
    const [page, setPage] = useState(1);
    const [editing, setEditing] = useState<Row | null>(null);
    const [text, setText] = useState('');
    const [wrong, setWrong] = useState<string | null>(null);
    const [busy, setBusy] = useState(false);
    const [asking, setAsking] = useState(false);
    const file = useRef<HTMLInputElement>(null);
    const address = `${base}/texts/${language.code}`;
    const { data, error, refetch, isPlaceholderData } = useQuery({
        queryKey: ['ext-langs', 'texts', language.code, search, show, page],
        queryFn: async () => (await http.get<Rows>(address, { params: { search, show, page } })).data,
        placeholderData: keepPreviousData,
    });
    const look = useDebouncedCallback((value: string) => {
        setSearch(value.trim());
        setPage(1);
    }, 250);
    const edit = (row: Row) => {
        setEditing(row);
        setText(row.own ?? row.ours ?? '');
        setWrong(null);
    };
    const save = async (value: string | null) => {
        setBusy(true);
        setWrong(null);
        try {
            await http.put(address, { key: editing!.key, text: value });
            toast.success(t('saved'));
            setEditing(null);
            void refetch();
        } catch (failure) {
            setWrong(why(failure));
        } finally {
            setBusy(false);
        }
    };
    const out = async () => {
        try {
            const { data: whole } = await http.get<object>(`${address}/file`);
            const link = document.createElement('a');
            link.href = URL.createObjectURL(new Blob([JSON.stringify(whole, null, 4)], { type: 'application/json' }));
            link.download = `languages-${language.code}.json`;
            link.click();
            setTimeout(() => URL.revokeObjectURL(link.href), 1000);
        } catch (failure) {
            say(t('failed'), failure);
        }
    };
    const take = async (chosen: File) => {
        setBusy(true);
        try {
            const form = new FormData();
            form.append('file', chosen);
            const { data: result } = await http.post<{ taken: number; refused: number }>(`${address}/file`, form, { headers: { 'Content-Type': 'multipart/form-data' } });
            toast.success(t('imported', result));
            void refetch();
        } catch (failure) {
            say(t('failed'), failure);
        } finally {
            setBusy(false);
        }
    };

    return (
        <PageContentBlock title={t('textsOf', { language: language.name })}>
            <button type='button' className='langs-back' onClick={back}><ChevronLeft aria-hidden='true' className='langs-icon langs-turn' />{t('back')}</button>
            <PageHeading title={t('textsOf', { language: language.name })} />
            <div className='langs-stack'>
                <div className='langs-tools'>
                    <Input className='langs-search' type='search' placeholder={t('search')} aria-label={t('search')} onChange={(event) => look(event.currentTarget.value)} />
                    <div className='langs-show'>
                        <Select value={show} options={[{ value: 'all', label: t('showAll') }, { value: 'missing', label: t('showMissing') }, { value: 'changed', label: t('showChanged') }]} onChange={(value) => { setShow(value as Show); setPage(1); }} />
                    </div>
                    <Button isSecondary onClick={() => void out()}>{t('export')}</Button>
                    <Button isSecondary disabled={busy} onClick={() => file.current?.click()}>{t('import')}</Button>
                    <input ref={file} type='file' accept='.json,application/json' hidden onChange={(event) => { const chosen = event.currentTarget.files?.[0]; event.currentTarget.value = ''; if (chosen) void take(chosen); }} />
                    {!language.ours && <Button color='red' isSecondary disabled={busy} onClick={() => setAsking(true)}>{t('remove')}</Button>}
                </div>
                {error ? (
                    <Alert type='danger' title={t('failed')}>{why(error)}</Alert>
                ) : !data ? (
                    <Spinner size='large' centered />
                ) : data.rows.length === 0 ? (
                    <Empty><EmptyHeader><EmptyTitle>{t('none')}</EmptyTitle><EmptyDescription>{t('noneHelp')}</EmptyDescription></EmptyHeader></Empty>
                ) : (
                    <ul className='langs-texts' translate='no' aria-busy={isPlaceholderData}>
                        {data.rows.map((row) => (
                            <li key={row.key}>
                                <button type='button' className='langs-text' data-changed={row.own !== null || undefined} onClick={() => edit(row)}>
                                    <span dir='ltr' lang='en' className='langs-english'>{row.english}</span>
                                    <span dir='auto' lang={language.code} className='langs-ours'>{row.own ?? row.ours ?? <em>{t('showMissing')}</em>}</span>
                                </button>
                            </li>
                        ))}
                    </ul>
                )}
                {data && data.pages > 1 && (
                    <nav className='langs-pages' aria-label={t('page', { page: data.page, pages: data.pages })}>
                        <Button isSecondary disabled={data.page <= 1} onClick={() => setPage(data.page - 1)}>{t('previous')}</Button>
                        <span>{t('page', { page: data.page, pages: data.pages })}</span>
                        <Button isSecondary disabled={data.page >= data.pages} onClick={() => setPage(data.page + 1)}>{t('next')}</Button>
                    </nav>
                )}
            </div>
            <Dialog open={editing !== null} onClose={() => setEditing(null)} title={t('edit')} preventExternalClose={editing !== null && text !== (editing.own ?? editing.ours ?? '')}>
                {editing && (
                    <form className='langs-stack' translate='no' onSubmit={(event) => { event.preventDefault(); void save(text); }}>
                        <div>
                            <p className='langs-caption'>{t('english')}</p>
                            <p dir='ltr' lang='en' className='langs-source'>{editing.english}</p>
                        </div>
                        <div>
                            <Label htmlFor='langs-own'>{t('yours')}</Label>
                            <TextArea id='langs-own' dir='auto' lang={language.code} rows={4} maxLength={3000} value={text} aria-invalid={wrong !== null} onChange={(event) => setText(event.currentTarget.value)} />
                            {wrong && <p role='alert' className='langs-wrong'>{wrong}</p>}
                            {/\{\d|<\d/.test(editing.english) && <p className='langs-note'>{t('signs')}</p>}
                        </div>
                        <Dialog.Footer>
                            {editing.own !== null && <Button type='button' isSecondary disabled={busy} onClick={() => void save(null)}>{t('ours')}</Button>}
                            <Button type='button' isSecondary onClick={() => setEditing(null)}>{t('cancel')}</Button>
                            <Button type='submit' disabled={busy || !text.trim()}>{t('save')}</Button>
                        </Dialog.Footer>
                    </form>
                )}
            </Dialog>
            <Dialog open={asking} onClose={() => setAsking(false)} title={t('remove')} description={t('removeHelp', { language: language.name })}>
                <Dialog.Footer>
                    <Button isSecondary onClick={() => setAsking(false)}>{t('cancel')}</Button>
                    <Button color='red' disabled={busy} onClick={async () => { if (await remove()) back(); }}>{t('remove')}</Button>
                </Dialog.Footer>
            </Dialog>
        </PageContentBlock>
    );
}
