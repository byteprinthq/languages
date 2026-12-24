/** The dictionary: finds the text of a language for an English text of the panel. No browser in here, so tests can use it. */

/** Stands for an element inside a line, such as a bold name. */
export const ELEMENT = '\u0001';

export interface Language {
    language: string;
    rtl: boolean;
    texts: Record<string, string>;
}

type Token = string | { value: number; inner: boolean } | { value: number; forms: Token[][] };
interface Pattern {
    test: RegExp;
    /** The longest fixed piece, folded: most texts are ruled out by looking for it. */
    needle: string;
    letters: number;
    text: string;
    key: string;
}

export const fold = (text: string): string => text.toLowerCase().replaceAll('...', '…').replaceAll('’', "'");
export const tidy = (text: string): string =>
    text.replace(/[\s\u00a0]+/g, ' ').replace(/^(?:\s|\u0001)+|(?:\s|\u0001)+$/g, '').replace(/(?:\u0001\s?)+(?=\u0001)/g, '');

/** 12, 1.5 GiB, 40 %, 1,234, 10:30, 12 / 20 */
const NUMBER = /^[\d.,:\s/%+\-x]*\d[\d.,:\s/%+\-x]*(?:(?:[KMGT]i?B|Bytes|ms|s)\b)?$/;
/** A path, a version, an address, a key: no words of a sentence. */
const CODE = /^(?=\S*[\d./\\_@:#])\S*[^\s.!?,;:]$/;
/** Where one sentence ends and the next begins, or the end of one. */
const SENTENCE = /[.!?…;:]\s+\S|[.!?;:]$|\n/;
/** Small words that hold a sentence together. Names have them too, but those are known (`names`). */
const GLUE = /(^|\s)(the|an?|of|from|to|into|with|without|and|or|for|is|are|be|been|has|have|was|were|will|your|this|that|these|those|when|if|not|can|cannot|must|needs?|also|by|on|in|at|as|it|its|they|their|you|all|any|every|each|only|no)(\s|$)|^(This|These|Those|Your|You|It|There|We|Every|All|No) /;
const ORDER = ['zero', 'one', 'two', 'few', 'many', 'other'];
const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function read(text: string): Token[] {
    const tokens: Token[] = [];
    let rest = 0;
    for (const found of text.matchAll(/\{(\d+)(!?)\}|\{(\d+)\|([^{}]*)\}|<\d+>/g)) {
        if (found.index > rest) tokens.push(text.slice(rest, found.index));
        rest = found.index + found[0].length;
        if (found[1]) tokens.push({ value: Number(found[1]) - 1, inner: found[2] === '!' });
        else if (found[3]) tokens.push({ value: Number(found[3]) - 1, forms: found[4]!.split('|').map((one) => one.split('#').flatMap((piece, index): Token[] => (index ? ['\u0002', piece] : [piece]))) });
        else tokens.push(ELEMENT);
    }
    tokens.push(text.slice(rest));
    return tokens;
}

export class Words {
    readonly #exact = new Map<string, string>();
    readonly #patterns: Pattern[] = [];
    readonly #seen = new Map<string, string | null>();
    readonly #plural: Intl.PluralRules;
    readonly #forms: string[];
    readonly #date: string;
    readonly rtl: boolean;
    /** Names people gave to things on this page. */
    #names: ReadonlySet<string> = new Set();

    constructor({ language, rtl, texts }: Language) {
        this.rtl = rtl;
        // Western digits and the usual calendar, also in Arabic: they stand next to sizes, ports and addresses.
        this.#date = `${language}-u-nu-latn-ca-gregory`;
        this.#plural = new Intl.PluralRules(language);
        const known = new Set<string>(this.#plural.resolvedOptions().pluralCategories);
        // French and Spanish know a form for millions; nobody writes it down.
        this.#forms = ORDER.filter((one) => known.has(one));
        if (['fr', 'es', 'it', 'pt', 'ca'].includes(language)) this.#forms = ['one', 'other'];
        if (['ru', 'uk', 'be', 'pl'].includes(language)) this.#forms = ['one', 'few', 'many'];
        for (const [key, text] of Object.entries(texts)) {
            if (!/\{\}|<>/.test(key)) {
                this.#exact.set(fold(tidy(key)), text);
                continue;
            }
            const pieces = key.split(/\{\}|<>/).map(fold);
            const source = fold(key).split(/(\{\}|<>)/).map((one) => (one === '{}' ? '([^\u0001]+?)' : one === '<>' ? ELEMENT : escape(one))).join('');
            this.#patterns.push({ test: new RegExp(`^${source}$`, 'isu'), needle: pieces.reduce((a, b) => (b.length > a.length ? b : a), ''), letters: pieces.join('').replace(/[^\p{L}]/gu, '').length + 3 * key.split('<>').length - 3, text, key });
        }
        this.#patterns.sort((a, b) => b.letters - a.letters);
    }

    /**
     * The text in this language, or null when the dictionary does not know it. `sure` is false where people's own words
     * may stand: short patterns such as "of {}" then only take numbers, or "Tower of Doom" would become something else.
     */
    find(text: string, sure = false): string | null {
        const key = tidy(text);
        if (!key || key.length > 1200 || !/\p{L}/u.test(key)) return null;
        const name = (sure ? '1' : '0') + key;
        const seen = this.#seen.get(name);
        if (seen !== undefined) return seen;
        const found = this.#exact.get(fold(key)) ?? this.#match(key, sure) ?? this.date(key);
        if (this.#seen.size > 6000) this.#seen.clear();
        this.#seen.set(name, found);
        return found;
    }

    /** The names on the page changed, and with them which values are names. */
    know(names: ReadonlySet<string>): void {
        this.#names = names;
        this.#seen.clear();
    }

    /**
     * Whether the free part of a pattern can be a value. "Import {}" also fits "Import files from elsewhere. Also needs …",
     * and half a translated sentence is worse than an English one. Behind few words ("Edit {}") only what is certainly a value counts.
     */
    #value(value: string, short: boolean): boolean {
        if (NUMBER.test(value) || this.#names.has(value) || CODE.test(value) || value.includes(ELEMENT)) return true;
        return !short && value.length <= 80 && !SENTENCE.test(value) && !GLUE.test(value);
    }

    /** A word or date of the panel in the free part, which is translated as well. */
    #own(value: string, pattern: Pattern, index: number): boolean {
        return this.date(value) !== null || (pattern.text.includes(`{${index + 1}!}`) && this.#exact.has(fold(value)));
    }

    #match(key: string, sure: boolean): string | null {
        const folded = fold(key);
        // Folding keeps the length except for "...", so values are taken from the text as it was written.
        const written = key.replaceAll('...', '…').replaceAll('’', "'");
        for (const pattern of this.#patterns) {
            if (!folded.includes(pattern.needle)) continue;
            const found = pattern.test.exec(written);
            if (!found) continue;
            const values = found.slice(1).map((one) => one.trim());
            if (pattern.letters < 10 && !sure && !pattern.key.includes(' · ') && !values.every((one, index) => NUMBER.test(one) || this.#own(one, pattern, index))) continue;
            const quoted = /["“«]\{\}/.test(pattern.key);
            if (!values.every((one, index) => (quoted && !/["“”»]/.test(one)) || this.#own(one, pattern, index) || this.#value(one, pattern.letters < 10))) continue;
            return this.#write(pattern.text, values);
        }
        return null;
    }

    /** "1.95 GiB", a path or a name keeps its own direction inside an Arabic sentence. */
    #isolate(value: string): string {
        return this.rtl && !/^[\d.,]*$/.test(value) && !value.includes(ELEMENT) ? `\u2068${value}\u2069` : value;
    }

    /** "0 Bytes": the one size with a word in it. */
    size(value: string): string | null {
        return / Bytes$/.test(value) && NUMBER.test(value) ? this.find(value) : null;
    }

    #write(text: string, values: string[]): string {
        const put = (tokens: Token[], count = ''): string =>
            tokens.map((token) => {
                if (typeof token === 'string') return token === '\u0002' ? this.#isolate(count) : token;
                const value = values[token.value] ?? '';
                if ('forms' in token) {
                    const number = Number(value.replace(/[^\d.-]/g, ''));
                    const form = this.#forms.indexOf(this.#plural.select(Number.isFinite(number) ? number : 0));
                    return put(token.forms[form < 0 ? token.forms.length - 1 : Math.min(form, token.forms.length - 1)]!, value);
                }
                return (token.inner ? this.find(value, true) : (this.size(value) ?? this.date(value))) ?? this.#isolate(value);
            }).join('');
        return put(read(text));
    }

    /** "Jan 5th at 3:00PM", "Mon, January 5, 2026 15:00:00", "3 hours ago": the panel writes dates in English only. */
    date(text: string): string | null {
        const ago = /^(in )?(an?|\d+) (few seconds|second|minute|hour|day|month|year)s?( ago)?$/.exec(text);
        if (ago && Boolean(ago[1]) !== Boolean(ago[4])) {
            const few = ago[3] === 'few seconds';
            const count = few ? 0 : /^a/.test(ago[2]!) ? 1 : Number(ago[2]);
            return new Intl.RelativeTimeFormat(this.#date, { numeric: few ? 'auto' : 'always' }).format(ago[1] ? count : -count, few ? 'second' : (ago[3] as 'hour'));
        }
        const at = /^(?:(Sun|Mon|Tue|Wed|Thu|Fri|Sat)[a-z]*, )?(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]* (\d{1,2})(?:st|nd|rd|th)?(?:, (\d{4}))?(?:(?: at)? (\d{1,2}):(\d\d)(?::(\d\d))?(AM|PM)?)?$/.exec(text);
        if (!at) return null;
        const hour = at[5] === undefined ? 0 : (Number(at[5]) % (at[8] ? 12 : 24)) + (at[8] === 'PM' ? 12 : 0);
        const date = new Date(Number(at[4] ?? 2024), 'JanFebMarAprMayJunJulAugSepOctNovDec'.indexOf(at[2]!) / 3, Number(at[3]), hour, Number(at[6] ?? 0), Number(at[7] ?? 0));
        return new Intl.DateTimeFormat(this.#date, {
            day: 'numeric',
            month: at[1] ? 'long' : 'short',
            ...(at[1] && { weekday: 'short' as const }),
            ...(at[4] && { year: 'numeric' as const }),
            ...(at[5] && { hour: '2-digit' as const, minute: '2-digit' as const, hourCycle: 'h23' as const }),
            ...(at[7] && { second: '2-digit' as const }),
        }).format(date);
    }
}
