// The form a translation is written in, shared by check.mjs and build.mjs (the browser part has its own small reader: src/early/words.ts).
//   {1} the first value of the English text, <1> the first element (a bold name, a link), {1!} the value itself is a text to translate,
//   {1|a|b|c} the form of a word that fits the number in {1}; # stands for the number itself.
export const number = (key) => { let value = 0, element = 0; return key.replace(/\{\}|<>/g, (one) => (one === '{}' ? `{${++value}}` : `<${++element}>`)); };
const PLURAL = /\{(\d+)\|([^{}]*)\}/g;
export const forms = { en: 2, ar: 6, de: 2, fr: 2, es: 2, ru: 3, zh: 1 };

/** What is wrong with one translation, or nothing. */
export function problem(language, key, text) {
    if (!text?.trim()) return 'is empty';
    const source = number(key);
    const values = new Set([...source.matchAll(/\{(\d+)\}/g)].map((one) => one[1]));
    for (const [, name, inner] of text.matchAll(PLURAL)) {
        if (!values.has(name)) return `has {${name}} that English has not`;
        if (forms[language] && inner.split('|').length !== forms[language]) return `needs ${forms[language]} forms, has ${inner.split('|').length}`;
    }
    const plain = text.replace(PLURAL, '{$1}');
    const used = new Set([...plain.matchAll(/\{(\d+)!?\}/g)].map((one) => one[1]));
    for (const name of used) if (!values.has(name)) return `has {${name}} that English has not`;
    // The word in "Showing 1 to 5 of 8 servers" may go, a number or a name may not.
    for (const name of values) if (!used.has(name) && !/^Showing /.test(key)) return `lost {${name}}`;
    if (/[{}]/.test(plain.replace(/\{\d+!?\}/g, '').replace(/\{\{\w+\}\}/g, ''))) return 'has a broken bracket';
    const pieces = (one) => one.split(/<\d+>/);
    const order = (one) => [...one.matchAll(/<(\d+)>/g)].map((found) => found[1]).join();
    if (order(source) !== order(plain)) return 'has the elements <1> <2> in another order or lost one';
    const [from, to] = [pieces(source), pieces(plain)];
    for (let index = 0; index < from.length; index++) if (from.length > 1 && !from[index].trim() && to[index].trim()) return `has words where English has none (part ${index + 1}, before or after an element)`;
    if (/[—→]/.test(text) && !/[—→]/.test(key)) return 'holds a long dash or an arrow';
    if (/(^|\s)·(\s|$)/.test(text) && !key.includes('·')) return 'joins words with a dot';
    return null;
}
