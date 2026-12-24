// node scripts/check.mjs: how complete each language is, whether its texts are sound, and which texts of the panel nobody covers.
import { readFileSync } from 'node:fs';
import { catalog, fold } from './catalog.mjs';
import { problem } from './template.mjs';

const read = (language) => JSON.parse(readFileSync(`texts/${language}.json`, 'utf8'));
const english = read('en');
const known = new Set(english.texts.map(fold));
const found = catalog();
const open = [...found.keys()].filter((text) => !known.has(fold(text)));
const gone = english.texts.filter((text) => ![...found.keys()].some((one) => fold(one) === fold(text)));
let wrong = 0;
console.log(`${found.size} texts in the panel, ${open.length} not in our list`);
for (const text of open) console.log(`  new: ${text}  (${found.get(text)[0].file}:${found.get(text)[0].line})`);
for (const text of gone) console.log(`  no longer in the panel: ${text}`);
for (const language of ['ar', 'de', 'fr', 'es', 'ru', 'zh']) {
    const { texts, activity } = read(language);
    const done = english.texts.filter((text) => texts[text]?.trim()).length;
    for (const text of english.texts) {
        const what = problem(language, text, texts[text]);
        if (what) wrong += Boolean(console.log(`  ${language}: "${text.slice(0, 60)}" ${what}`)) || 1;
    }
    for (const [key, text] of Object.entries(english.activity)) {
        const names = (one) => [...new Set(one.match(/:[a-z_]+[\w.:]*\w/g) ?? [])].sort().join();
        if (!activity[key]) (wrong++, console.log(`  ${language}: activity ${key} is missing`));
        else if (names(activity[key]) !== names(text) && !/_one$/.test(key)) (wrong++, console.log(`  ${language}: activity ${key} has other values: ${activity[key]}`));
    }
    const all = english.texts.length + Object.keys(english.activity).length;
    console.log(`${language}: ${done + Object.keys(english.activity).filter((key) => activity[key]).length} of ${all} texts, covers ${(((found.size - open.length) / found.size) * 100).toFixed(1)} % of what the scan finds`);
}
console.log(wrong ? `${wrong} to fix` : 'all sound');
process.exitCode = wrong ? 1 : 0;
