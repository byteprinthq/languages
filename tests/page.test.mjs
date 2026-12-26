// npm install --no-save jsdom, then node --test tests/page.test.mjs   What the page part translates, and what it must leave alone.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { test } from 'node:test';
import { JSDOM } from 'jsdom';

// The source leaves out ".ts", as Vite allows.
registerHooks({ resolve: (name, context, next) => next(/^\.\/\w+$/.test(name) && context.parentURL?.includes('/src/') ? `${name}.ts` : name, context) });

const { window } = new JSDOM('<!DOCTYPE html><body></body>');
for (const name of ['document', 'Element', 'HTMLElement', 'Document', 'Node', 'NodeFilter', 'Text', 'MutationObserver', 'HTMLInputElement', 'getComputedStyle']) globalThis[name] = window[name];
globalThis.DOMRect = class { constructor(x, y, width, height) { Object.assign(this, { left: x, top: y, width, height, right: x + width }); } };
const { Page } = await import('../src/early/page.ts');
const { Words } = await import('../src/early/words.ts');
const { mirrored } = await import('../src/early/menu.ts');

const page = new Page(new Words({ language: 'ar', rtl: true, texts: JSON.parse(readFileSync('texts/ar.json', 'utf8')).texts }));
page.start();
const settle = () => new Promise((done) => setTimeout(done));
const show = async (html) => { document.body.innerHTML = html; await settle(); return document.body.firstElementChild; };
const plain = (text) => text.replace(/[\u2066-\u2069]/g, '');

test('texts, placeholders and labels are translated', async () => {
    assert.equal((await show('<h1>Servers</h1>')).textContent, 'الخوادم');
    assert.match((await show('<input placeholder="Search servers...">')).getAttribute('placeholder'), /البحث/);
});
test('the editor says what it is, and what is written in it stays', async () => {
    const editor = await show('<div class="cm-content" translate="no" aria-label="File editor"><div>Settings</div></div>');
    assert.deepEqual([editor.getAttribute('aria-label'), editor.textContent], ['محرر الملفات', 'Settings']);
});
test('code, the console, what people type and what asks for it stay', async () => {
    for (const html of ['<pre>Servers</pre>', '<code>Servers</code>', '<textarea>Servers</textarea>', '<div contenteditable>Servers</div>', '<p translate="no">Servers</p>', '<div class="cm-content"><div>Servers</div></div>'])
        assert.equal((await show(html)).textContent, 'Servers', html);
    assert.equal((await show('<input value="Servers">')).value, 'Servers');
});
test('"Not Set" is a word, although the panel writes it as code', async () => assert.equal((await show('<code>Not Set</code>')).textContent, 'غير محدد'));
test('a server or folder called like a word keeps its name where it stands, and the panel keeps its words', async () => {
    const [own, listed] = [new Map([['Files', true], ['Settings', true]]), new Map([['Delete', false], ['Backups', false], ['Nodes', false]])];
    page.protect(new Map([...own, ...listed]));
    // Names: the page of a server, rows of a list, an address made of folders.
    for (const [html, name] of [['<h1>Files</h1>', 'Files'], ['<p>Settings</p>', 'Settings'], ['<table><td>Backups</td></table>', 'Backups'], ['<a href="/x"><span>Delete</span></a>', 'Delete'], ['<button><bdi>Delete</bdi></button>', 'Delete'], ['<h3>Nodes</h3>', null]])
        name ? assert.equal((await show(html)).textContent, name, html) : assert.notEqual((await show(html)).textContent, 'Nodes', html);
    // The menu of the panel is no nav element. More entries stand in a menu that opens.
    for (const html of ['<nav><a>Backups</a></nav>', '<div><a data-nav-item="files">Files</a></div>', '<div role="menuitem">Settings</div>', '<button>Delete</button>', '<table><th>Files</th></table>', '<label>Backups</label>'])
        assert.match((await show(html)).textContent, /^[\u0600-\u06ff ]+$/, html);
    page.protect(new Map());
    const path = await show('<div>/<span>home</span>/<a href="/x">Settings</a>/<span>Backups</span></div>');
    assert.equal(path.textContent, '/home/Settings/Backups');
    // The box in that row is no folder.
    const box = await show('<div>/<span role="checkbox" aria-label="Select all files"></span><a href="/x">Settings</a>/</div>');
    assert.equal(box.querySelector('[role]').getAttribute('aria-label'), 'تحديد كل الملفات');
});
test('labels: a name stays, a button speaks', async () => {
    page.protect(new Map([['Delete', false]]));
    const label = async (html) => (await show(html)).getAttribute('aria-label') ?? document.body.firstElementChild.getAttribute('title');
    assert.equal(await label('<a href="/x" aria-label="Delete"></a>'), 'Delete');
    assert.equal(await label('<span title="Delete">Delete</span>'), 'Delete');
    assert.equal(await label('<button aria-label="Delete"></button>'), 'حذف');
    assert.match(plain(await label('<button aria-label="Select Delete"></button>')), /[\u0600-\u06ff].*Delete/);
    page.protect(new Map());
});
test('the title of the page: the server first, then the part', async () => {
    page.protect(new Map([['Files', true]]));
    document.head.innerHTML = '<title>Files | Files</title>';
    await settle();
    assert.match(document.title, /^Files \| [\u0600-\u06ff]+$/);
    page.protect(new Map());
});
test('a new text from React is translated again, and nothing goes round in circles', async () => {
    const box = await show('<p>Servers</p>');
    const node = box.firstChild;
    node.data = 'Users';
    await settle();
    assert.equal(box.textContent, 'المستخدمون');
    assert.equal(box.firstChild, node);
    let changes = 0;
    new window.MutationObserver((all) => (changes += all.length)).observe(box, { subtree: true, childList: true, characterData: true, attributes: true });
    await new Promise((done) => setTimeout(done, 50));
    assert.equal(changes, 0);
});
test('what people wrote and an extension sets apart keeps its words, also when nobody handed the name over', async () => {
    for (const word of ['Admin', 'Settings', 'Files']) assert.equal((await show(`<p><bdi>${word}</bdi></p>`)).textContent, word);
    assert.equal((await show('<button><bdi class="x">Settings</bdi></button>')).textContent, 'Settings');
    assert.notEqual((await show('<p>Settings</p>')).textContent, 'Settings');
    assert.equal((await show('<bdi>Unlimited</bdi>')).textContent, 'غير محدود');
});
test('a value and its limit stand in the reader\'s order', async () => {
    assert.equal((await show('<p>/ 512 MiB</p>')).textContent, '/ \u2066512 MiB\u2069');
    const box = (await show('<p><bdi>14.71 MiB<span> of 512 MiB</span></bdi></p>')).firstElementChild;
    assert.ok(box.classList.contains('langs-box'));
    assert.equal(plain(box.textContent), '14.71 MiB من 512 MiB');
    box.firstChild.data = '15 MiB';
    await settle();
    assert.equal(box.firstChild.data, '\u206615 MiB\u2069');
});
test('the entries of a menu are measured from its beginning', () => {
    const row = new DOMRect(100, 0, 500, 40);
    assert.equal(mirrored(row, new DOMRect(520, 0, 80, 40)).right, 180);
    assert.ok(mirrored(row, new DOMRect(-60, 0, 80, 40)).right > row.right);
});
test('the styles of the page are only asked for where the answer decides something', async () => {
    // Each question after a change of words makes the browser work out the whole page again: with many extensions that was a second.
    const real = window.getComputedStyle;
    let asked = 0;
    globalThis.getComputedStyle = window.getComputedStyle = (...all) => (asked++, real.apply(window, all));
    const line = '<p>Servers</p><p><span>x</span> Settings <b>y</b></p><div>14 Dateien</div>';
    await show(`<section>${line.repeat(50)}</section>`);
    assert.equal(asked, 0);
    // Only a line of Latin letters and signs with more elements in it needs to know whether these stand beside each other.
    const [words, boxes] = [await show('<p>10.0.0.1:25565 <b>tcp</b></p>'), await show('<p style="display:flex">10.0.0.1:25565 <b>tcp</b></p>')];
    assert.ok(asked > 0);
    assert.deepEqual([words.classList.contains('langs-ltr'), boxes.classList.contains('langs-ltr')], [true, false]);
    globalThis.getComputedStyle = window.getComputedStyle = real;
});
// Written by the browser itself, as the extensions of the panel do it.
const day = new Date(2026, 11, 24, 14, 5);
const written = (locale, options, to) => { const form = new Intl.DateTimeFormat(locale, options); return to ? form.formatRange(day, to) : form.format(day); };
const turned = async (text) => (await show(`<h3>${text}</h3>`)).classList.contains('langs-ltr');

test('dates and amounts written for Arabic keep the direction of the page', async () => {
    const later = new Date(2026, 11, 28, 9, 30);
    for (const locale of ['ar', 'ar-u-nu-arab', 'ar-EG', 'ar-SA-u-ca-gregory', 'ar-MA'])
        for (const text of [
            written(locale, { dateStyle: 'short' }), written(locale, { dateStyle: 'medium' }), written(locale, { dateStyle: 'long' }),
            written(locale, { dateStyle: 'medium', timeStyle: 'short' }), written(locale, { dateStyle: 'short', timeStyle: 'medium', hourCycle: 'h23' }),
            written(locale, { day: 'numeric', month: 'numeric' }), written(locale, { dateStyle: 'medium' }, later),
        ]) assert.ok(!(await turned(text)), `${locale} ${JSON.stringify(text)}`);
});
test('what must stay left to right still does', async () => {
    for (const text of [
        'play.example.test:25565', '192.168.1.10:8080', 'https://example.test/a?b=1', 'admin@example.test', '2001:db8::1',
        '1.21.4', 'v26.3.6-beta.2', 'Paper 1.21 (build 130)',
        '/home/container/logs', 'logs/latest.log', 'plugins\\config.yml', '/op Steve', 'say Hello, world!', 'java -Xmx2G -jar server.jar',
        'crash-2026-12-21_19.42.10-server.txt', '2026-12-23-1.log.gz', 'server.properties',
        '4.11 MiB', '1.95 GB', '512 MB / 2 GB', '90%', '-5', '-12.5 °C', '+43 660 000',
        '24/12/2026', '2026-12-24 14:05', '14:05', '[14:49:01] [Server thread/INFO]: Done (1.0s)!',
    ]) assert.ok(await turned(text), text);
});
