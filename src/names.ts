import { queryClient } from '@pterodactyl/sdk';
import type { Names } from './early/page';

/** Fields of the panel's data that hold what people wrote. */
const FIELDS = /^(name|description|username|email|alias|ip_alias|notes?|short|long|first_name|last_name|memo|identifier|slug|value|server_value|default_value|payload|command)$/;

/**
 * Names people gave to servers, files, schedules and so on, of what is on show now. A server called "Backups" keeps its
 * name: the part that translates asks this list, and looks at the place.
 */
export function watchNames(tell: (names: Names) => void): void {
    // The admin page of the extensions shows their ids: "trash" there is no word.
    const ids = ((window as { SiteConfiguration?: { extensions?: { id: string }[] } }).SiteConfiguration?.extensions ?? []).map(({ id }): [string, boolean] => [id, false]);
    const found = new Map<string, { names: Map<string, boolean>; seen: WeakSet<object> }>();
    const cache = queryClient.getQueryCache();
    let soon = false;
    let later = false;

    const collect = (value: unknown, into: { names: Map<string, boolean>; seen: WeakSet<object> }, own: boolean, depth = 0): void => {
        if (!value || typeof value !== 'object' || depth > 8 || into.seen.has(value)) return;
        into.seen.add(value);
        for (const [key, inner] of Object.entries(value)) {
            if (typeof inner === 'string') {
                const name = inner.trim();
                if (FIELDS.test(key) && name.length > 1 && name.length < 60 && /\p{L}/u.test(name)) into.names.set(name, own || into.names.get(name) === true);
            } else collect(inner, into, own && !Array.isArray(inner) && key !== 'relationships', depth + 1);
        }
    };
    const look = (query: { queryHash: string; queryKey: readonly unknown[]; state: { data: unknown } }) => {
        // The panel's own words: rights, its languages, and which extensions there are.
        if (query.state.data === undefined || /permission|language|extension|theme/i.test(JSON.stringify(query.queryKey))) return;
        const into = found.get(query.queryHash) ?? { names: new Map(), seen: new WeakSet() };
        found.set(query.queryHash, into);
        collect(query.state.data, into, !Array.isArray(query.state.data));
    };
    const send = () => {
        soon = later = false;
        const all = new Map(ids);
        for (const query of cache.getAll()) if (query.isActive()) for (const [name, own] of found.get(query.queryHash)?.names ?? []) all.set(name, own || all.get(name) === true);
        tell(all);
    };
    for (const query of cache.getAll()) look(query);
    send();
    cache.subscribe((event) => {
        if (event.type === 'updated' && event.action.type === 'success') look(event.query);
        else if (event.type === 'removed') found.delete(event.query.queryHash);
        else if (event.type !== 'observerAdded' && event.type !== 'observerRemoved') return;
        else if (event.type === 'observerAdded' && !found.has(event.query.queryHash)) look(event.query);
        // What comes is known before it is painted. What leaves is gone from the page before its names are.
        if (event.type === 'observerRemoved') later ||= Boolean(setTimeout(() => later && send()));
        else if (!soon) soon = (queueMicrotask(send), true);
    });
}
