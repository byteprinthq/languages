// node --test tests/   The search in the browser, with our real texts.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { ELEMENT, Words } from '../src/early/words.ts';

const load = (language, rtl = false) => new Words({ language, rtl, texts: JSON.parse(readFileSync(`texts/${language}.json`, 'utf8')).texts });
const [ar, de, ru, zh] = [load('ar', true), load('de'), load('ru'), load('zh')];

test('exact texts, in any case and with either dots', () => {
    assert.equal(de.find('Servers'), 'Server');
    assert.equal(de.find('delete host'), de.find('Delete Host'));
    assert.equal(de.find('Search servers...'), de.find('Search servers…'));
    assert.equal(de.find('  Save \n'), 'Speichern');
});
test('what nobody translated stays', () => {
    for (const text of ['Tower of Doom', 'My favourite server', 'Notes by Kim', '12.5 GiB', '10.0.0.1:25565', 'Edit wars', '']) assert.equal(de.find(text), null, text);
});
test('short patterns only take numbers, unless the place is the panel\'s', () => {
    assert.equal(de.find('of 5 GiB'), 'von 5 GiB');
    assert.equal(de.find('Edit Lobby'), null);
    assert.equal(de.find('Edit Lobby', true), null);
    de.know(new Set(['Lobby', 'the end of it all']));
    assert.match(de.find('Edit Lobby', true), /Lobby/);
    assert.match(de.find('Edit the end of it all', true), /the end of it all/);
    assert.match(de.find('Edit server.properties', true), /server\.properties/);
    de.know(new Set());
});
test('a pattern never eats a sentence', () => {
    for (const text of ['Import files from elsewhere. Also needs the right to write files.', 'Delete worlds', 'Show the console', 'Select a world', 'Edit files of a server', 'Import Worlds'])
        for (const sure of [true, false]) assert.equal(ar.find(text, sure), null, text);
});
test('values keep how they are written', () => assert.match(ar.find('Survival World has been created.'), /Survival World/));
test('plural forms', () => {
    const files = (words) => [0, 1, 2, 5, 11, 100].map((count) => words.find(`${count} files`));
    assert.equal(new Set(files(ar)).size, 6);
    assert.match(files(ru)[1], /^1 файл$/);
    assert.match(files(ru)[2], /^2 файла$/);
    assert.match(files(ru)[3], /^5 файлов$/);
    assert.match(ru.find('21 files'), /^21 файл$/);
    assert.match(zh.find('5 files'), /^5 /);
});
test('elements keep their places', () => {
    const text = ar.find(`Showing ${ELEMENT} to ${ELEMENT} of ${ELEMENT} results.`);
    assert.equal(text.split(ELEMENT).length, 4);
});
test('names of fields inside an error are translated', () => {
    assert.ok(!/server name/i.test(ar.find('The server name field is required.')));
    assert.match(ar.find('The frobnicator field is required.'), /frobnicator/);
});
test('dates', () => {
    assert.match(ar.find('Jan 5, 2026'), /5 يناير 2026|٥|5/);
    assert.equal(de.find('3 hours ago'), 'vor 3 Stunden');
    assert.equal(de.find('a day ago'), 'vor 1 Tag');
    assert.match(de.find('Mon, January 5, 2026 15:04:05'), /15:04:05/);
    assert.match(de.find('Jan 5th at 3:07PM'), /15:07/);
    assert.match(de.find('Jan 5th, 2026 12:07AM'), /00:07/);
    assert.equal(de.find('May the force'), null);
});
test('what stands on the console and beside a schedule', () => {
    assert.equal(de.find('Running'), 'Läuft');
    assert.equal(ar.find('886 Bytes'), '886 بايت');
    assert.equal(ar.find('of 0 Bytes'), 'من 0 بايت');
    assert.match(de.find('Next run at:\u00a0Dec 23rd at 6:55AM'), /^Nächste Ausführung: 23\. Dez\.?,? (um )?06:55/);
    assert.match(ar.find('Next run at: n/a'), /^التنفيذ التالي: غير متاح$/);
    assert.equal(de.find('Last run at: whenever it likes. Or not'), null);
});
test('fast: a page of new texts in a few milliseconds', () => {
    const start = performance.now();
    for (let index = 0; index < 500; index++) de.find(`Something nobody knows, number ${index}`);
    assert.ok(performance.now() - start < 250, `${performance.now() - start} ms`);
});
