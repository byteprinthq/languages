// Which English texts have to be translated: everything the scans find, without texts/skip.txt, with texts/more.txt.
import { existsSync, readFileSync } from 'node:fs';
import { root, scan } from './scan.mjs';
import { scanLang, scanPhp } from './scan-php.mjs';
import { resourceTexts } from './resources.mjs';

const lines = (path) => (existsSync(path) ? readFileSync(path, 'utf8').split(/\r?\n/).filter((line) => line && !line.startsWith('# ')) : []);
const skip = lines('texts/skip.txt').map((line) => new RegExp(line));

/** "Delete Host" and "Delete host" are one text; the browser part folds the same way (src/early/words.ts). */
export const fold = (text) => text.toLowerCase().replaceAll('...', '…').replaceAll('’', "'");

/** Every text and the places it stands in; "Admin · Eggs" counts as its parts, because the browser part translates titles in parts. */
export function catalog() {
    const all = new Map();
    const names = new Map();
    const put = (text, places) => {
        const name = names.get(fold(text)) ?? text;
        names.set(fold(text), name);
        all.set(name, [...(all.get(name) ?? []), ...places]);
    };
    for (const [text, places] of scanLang(root)) if (!skip.some((rule) => rule.test(text))) put(text, places);
    for (const found of [scan(), scanPhp(root)]) {
        for (const [text, places] of found) {
            const parts = /^Admin · /.test(text) ? text.split(' · ').filter((one) => one !== '{}') : [text];
            for (const one of parts) if (!skip.some((rule) => rule.test(one))) put(one, places);
        }
    }
    for (const text of [...resourceTexts, ...lines('texts/more.txt')]) put(text, [{ file: 'more', line: 0, kind: 'more' }]);
    return all;
}
if (process.argv[1]?.endsWith('catalog.mjs')) console.log([...catalog().keys()].join('\n'));
