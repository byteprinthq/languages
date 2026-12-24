// node --test tests/others.test.mjs   The texts of all extensions beside this one: ours must not eat half of a sentence.
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { Words } from '../src/early/words.ts';

const files = (folder) => (existsSync(folder) ? readdirSync(folder, { recursive: true, withFileTypes: true }).filter((one) => one.isFile()).map((one) => `${one.parentPath}/${one.name}`) : []);
const found = new Map();
let extensions = 0;
for (const { name } of readdirSync('..', { withFileTypes: true }).filter((one) => one.isDirectory() && existsSync(`../${one.name}/extension.json`) && one.name !== 'languages')) {
    extensions++;
    const add = (text) => /\p{L}+ .*\p{L}/u.test(text) && found.set(text, name);
    const manifest = JSON.parse(readFileSync(`../${name}/extension.json`, 'utf8'));
    add(manifest.description ?? '');
    for (const file of [...files(`../${name}/resources/lang/en`), ...files(`../${name}/php`).filter((one) => /Provider\.php$/.test(one))])
        for (const [, , text] of readFileSync(file, 'utf8').matchAll(/(['"])((?:\\.|(?!\1)[^\\\n])*)\1/g)) add(text.replaceAll("\\'", "'"));
}

test(`${found.size} texts of ${extensions} extensions: whole or not at all`, { skip: extensions === 0 }, () => {
    const { texts } = JSON.parse(readFileSync('texts/ar.json', 'utf8'));
    const words = new Words({ language: 'ar', rtl: true, texts });
    const half = [];
    for (const [text, name] of found) {
        const shown = words.find(text, true) ?? words.find(text);
        // A value keeps its own direction, so an untranslated piece stands between these signs.
        const rest = shown?.match(/(?<=\u2068)[^\u2069]*[a-z]{2,} [^\u2069]*(?=\u2069)|(?<=\u2068)[a-z]{3,}(?=\u2069)/)?.[0];
        if (rest && !/^:\w+$/.test(rest)) half.push(`${name}: ${text} -> ${shown}`);
    }
    assert.deepEqual(half, []);
});
if (process.argv.includes('--list')) for (const [text, name] of found) console.log(name, '|', text);
