import { ELEMENT, tidy, type Words } from './words';

/** Never looked into: what people type, code, and whatever asks to be left alone. */
const CLOSED = 'script,style,noscript,textarea,pre,code,kbd,samp,svg,canvas,iframe,[contenteditable],[translate="no"],.notranslate,.cm-content,.cm-gutters';
/** The panel sets these words like code where a value is missing. */
const NO_VALUE = /^\s*(Not Set|Unlimited)\s*$/;
/** Places the panel fills, so a text there is the panel's even if a server has the same name. */
const OURS = 'nav,[data-nav-item],button:not([role="combobox"],[aria-haspopup="listbox"]),th,dt,label,legend,[role="tab"],[role="menuitem"],[role="menuitemcheckbox"],[role="tooltip"]';
/** A heading is a name only where the page is about that one thing. */
const HEADING = 'h1,h2,h3,h4,h5,h6,[role="heading"]';
const ATTRIBUTES = ['placeholder', 'title', 'aria-label', 'aria-description', 'alt'];

/** A name people gave, and whether something on show is that very thing (a server's own page) or only lists it. */
export type Names = ReadonlyMap<string, boolean>;

interface Kept {
    /** What the panel wrote, and what stands there now. */
    source: string;
    shown: string;
}

/**
 * Shows the words of a language on the page. It only changes the text inside text nodes and a few attributes, never an
 * element, so React goes on working: when React writes a new text, that is the new source. The observer runs before the
 * browser paints, so nobody sees the English.
 */
export class Page {
    readonly #texts = new WeakMap<Text, Kept>();
    readonly #attributes = new WeakMap<Element, Map<string, Kept>>();
    readonly #words: Words;
    /** Names people gave to servers, files and so on; the bundle hands them over from the panel's data. */
    #names: Names = new Map();
    /** Texts nobody knew, for the owner's list of what is missing. */
    readonly missing = new Set<string>();

    constructor(words: Words) {
        this.#words = words;
    }

    start(root: Node = document): void {
        this.#choices();
        this.walk(root);
        new MutationObserver((changes) => {
            const elements = new Set<Element>();
            for (const change of changes) {
                if (change.type === 'attributes') this.#attribute(change.target as Element, change.attributeName!);
                else if (change.type === 'characterData') change.target.parentElement && elements.add(change.target.parentElement);
                else {
                    if (change.target instanceof Element) elements.add(change.target);
                    for (const node of change.addedNodes) if (node instanceof Element) this.walk(node);
                }
            }
            for (const element of elements) if (element.isConnected) this.#line(element);
        }).observe(root, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTRIBUTES });
    }

    /**
     * A choice list shows what is chosen as the value of a field, which is neither text nor attribute. React and the panel go
     * on seeing the English value; only what is painted changes, and nothing while somebody types there.
     */
    #choices(): void {
        const own = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!;
        const kept = new WeakMap<HTMLInputElement, Kept>();
        const known = (source: string) => (this.#names.has(tidy(source)) ? null : this.#known(source, false));
        Object.defineProperty(HTMLInputElement.prototype, 'value', {
            ...own,
            get(this: HTMLInputElement) {
                const now = own.get!.call(this) as string;
                const before = kept.get(this);
                return before && before.shown === now ? before.source : now;
            },
            set(this: HTMLInputElement, value: string) {
                const source = String(value ?? '');
                const shown = source && this.getAttribute('role') === 'combobox' && this !== document.activeElement ? known(source) : null;
                if (shown === null) kept.delete(this);
                else kept.set(this, { source, shown });
                own.set!.call(this, shown ?? value);
            },
        });
    }

    protect(names: Names): void {
        const before = this.#names;
        // Names that went away only matter when they are words of ours as well.
        const changed = [...names].some(([name, own]) => before.get(name) !== own) || [...before.keys()].some((name) => !names.has(name) && this.#words.find(name) !== null);
        this.#names = names;
        this.#words.know(new Set(names.keys()));
        if (changed) this.walk(document.body);
    }

    /** Whether a text that is also somebody's name stands where that name would: the word is protected there, not everywhere. */
    #named(element: Element, text: string): boolean {
        if (this.#words.find(text, true) === null) return false;
        // Whoever sets a text apart like this shows what people wrote, such as a user called "admin". Values have a number.
        if (element.closest('bdi') && !/\d/.test(text) && !NO_VALUE.test(text)) return true;
        const own = this.#names.get(tidy(text));
        if (own === undefined) return this.#step(element);
        const place = element.closest(`bdi,${OURS},${HEADING}`);
        return place === null || place.tagName === 'BDI' || (place.matches(HEADING) && own && !place.matches(OURS));
    }

    /** A folder in a path: "/ home / Settings /". */
    #step(element: Element): boolean {
        if (!/^(A|SPAN)$/.test(element.tagName) || element.hasAttribute('role') || !element.parentElement) return false;
        for (const node of element.parentElement.childNodes) if (node.nodeType === Node.TEXT_NODE && this.#source(node as Text).trim() === '/') return true;
        return false;
    }

    walk(root: Node): void {
        if (root instanceof Element) this.#element(root);
        const walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT, {
            acceptNode: (node) => (this.#closed(node as Element) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT),
        });
        // A field is closed, its placeholder and its label are not.
        for (const field of root instanceof Element || root instanceof Document ? root.querySelectorAll('input,textarea,.cm-content') : []) this.#element(field);
        while (walker.nextNode()) this.#element(walker.currentNode as Element);
    }

    #closed(element: Element): boolean {
        return element.matches(CLOSED) && !(element.tagName === 'CODE' && (this.#replaced(element) || NO_VALUE.test(element.textContent ?? '')) && !element.parentElement?.closest(CLOSED));
    }

    /** Its text is already ours. */
    #replaced(element: Element): boolean {
        const node = element.firstChild;
        return node instanceof Text && element.childNodes.length === 1 && NO_VALUE.test(this.#source(node));
    }

    #element(element: Element): void {
        for (const name of ATTRIBUTES) if (element.hasAttribute(name)) this.#attribute(element, name);
        this.#line(element);
    }

    #attribute(element: Element, name: string): void {
        const now = element.getAttribute(name);
        let kept = this.#attributes.get(element);
        // The editor says "no" for what is written in it, not for its own label.
        const place = element.matches('.cm-content') ? element.parentElement : element;
        if (now === null || place?.closest('[translate="no"],.notranslate')) return void kept?.delete(name);
        const before = kept?.get(name);
        const source = before && before.shown === now ? before.source : now;
        const shown = (this.#named(element, source) ? null : this.#known(source, true)) ?? source;
        if (!before && shown === source) return;
        if (!kept) this.#attributes.set(element, (kept = new Map()));
        kept.set(name, { source, shown });
        if (shown !== now) element.setAttribute(name, shown);
    }

    #known(source: string, sure: boolean): string | null {
        const name = tidy(source);
        const found = this.#words.find(source, sure);
        if (found === null && name.length > 1 && this.missing.size < 3000 && /\p{L}{2}/u.test(name)) this.missing.add(name.replaceAll(ELEMENT, '<>'));
        return found;
    }

    /** The text nodes of one element, together: React writes "3", " of " and "5" as three of them. */
    #line(element: Element): void {
        if (element.tagName === 'TITLE') return this.#title(element);
        if (!element.firstChild || (element.closest(CLOSED) && this.#closed(element.closest(CLOSED)!))) return;
        // Text nodes that follow each other are one run; elements stand between the runs.
        const runs: Text[][] = [[]];
        for (let node = element.firstChild as ChildNode | null; node; node = node.nextSibling) {
            if (node.nodeType === Node.TEXT_NODE) runs.at(-1)!.push(node as Text);
            else if (node.nodeType === Node.ELEMENT_NODE) runs.push([]);
        }
        const full = runs.filter((run) => run.length && run.some((node) => this.#source(node).trim()));
        if (!full.length) return;
        const sources = full.map((run) => run.map((node) => this.#source(node)).join(''));
        // "14.71 MiB" with our "of 512 MiB" behind it: the box reads our way round, the value stays as it is.
        if (element.classList.contains('langs-box')) return full.forEach((run, index) => run.forEach((node, place) => this.#show(node, place ? '' : `\u2066${sources[index]}\u2069`)));
        // The steps of a path ("/home/container/") stay in their order, however they are laid out.
        if (sources.length > 1 && sources.every((one) => one.trim() === '/')) return void element.classList.add('langs-ltr', 'langs-path');
        // "0.8 GiB" with "/ 4 GiB" in a box of its own behind it: the slash stays between the two.
        const limit = this.#words.rtl && sources.length === 1 && /^\s*\/\s+(\d.*)$/s.exec(sources[0]!);
        if (limit) return full[0]!.forEach((node, place) => this.#show(node, place ? '' : `/ ${this.#words.size(limit[1]!) ?? `\u2066${limit[1]}\u2069`}`));
        if (!sources.some((one) => /\p{L}/u.test(one))) return void this.#direction(element, sources);
        const sure = element.closest(OURS) !== null;
        const known = (source: string) => (this.#named(element, source) ? null : this.#known(source, sure));
        const whole = known(sources.join(ELEMENT));
        const pieces = whole?.split(ELEMENT);
        full.forEach((run, index) => {
            const source = sources[index]!;
            const text = pieces?.length === full.length ? pieces[index]! : full.length > 1 ? known(source) : null;
            if (text === null) return void run.forEach((node) => this.#show(node, this.#source(node)));
            // Spaces at the ends hold the words apart from the elements beside them.
            const start = /^\s*/.exec(source)![0];
            const end = /\s*$/.exec(source)![0];
            run.forEach((node, place) => this.#show(node, place ? '' : `${start && !/^\s/.test(text) ? start : ''}${text}${end && !/\s$/.test(text) ? end : ''}`));
        });
        this.#direction(element, sources);
        const box = this.#words.rtl && element.parentElement?.closest('bdi:not([dir], .langs-box)');
        if (box && /[\u0590-\u08ff]/.test(element.textContent ?? '')) {
            box.classList.remove('langs-ltr');
            box.classList.add('langs-box');
            this.#line(box);
        }
    }

    #source(node: Text): string {
        const kept = this.#texts.get(node);
        return kept && kept.shown === node.data ? kept.source : node.data;
    }

    #show(node: Text, shown: string): void {
        const source = this.#source(node);
        if (shown === source && !this.#texts.has(node)) return;
        this.#texts.set(node, { source, shown });
        if (node.data !== shown) node.data = shown;
    }

    #title(element: Element): void {
        const node = element.firstChild;
        if (!(node instanceof Text)) return;
        const parts = this.#source(node).split(/( · | \| | - )/);
        // "Files | Console" is the server Files, "Admin · Files" the one whose page this is.
        const named = (index: number) => parts.length > 1 && this.#names.get(parts[index]!) === true && (parts[1] === ' | ' ? index === 0 : index > 0);
        this.#show(node, parts.map((one, index) => (index % 2 || named(index) ? one : (this.#known(one, true) ?? one))).join(''));
    }

    /** Only text, or text with links and the like in it: one line of words, not boxes beside each other. */
    #inline(element: Element): boolean {
        for (const child of element.children) if (!/^(A|SPAN|STRONG|B|EM|I|SMALL|SVG|BR)$/i.test(child.tagName)) return false;
        return element.childElementCount === 0 || !/flex|grid/.test(getComputedStyle(element).display);
    }

    /** In a right-to-left page, sizes, addresses, paths and English sentences would get their signs on the wrong side. */
    #direction(element: Element, sources: string[]): void {
        if (!this.#words.rtl) return;
        const text = element.textContent ?? '';
        // How the element is laid out comes last: to know it the browser works out the styles of the whole page again, and the words before it have just changed.
        const latin = sources.length > 0 && !/[|·]\s*$/.test(text) && !/[\u0590-\u08ff\u200f]/.test(text) && /[\d.,:;/\\%()[\]_@#!?*+-]/.test(text) && /[\dA-Za-z]/.test(text) && this.#inline(element);
        if (latin !== element.classList.contains('langs-ltr')) element.classList.toggle('langs-ltr', latin);
    }
}
