// The English sentences in the PHP of the panel that can reach a page: errors, rights, names of fields, mails. Same form as scan.mjs.
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';

const files = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap((entry) => (entry.isDirectory() ? (/^(Scribe|Console|Commands|Factories|Ide|Transformers)$/.test(entry.name) ? [] : files(join(dir, entry.name))) : entry.name.endsWith('.php') ? [join(dir, entry.name)] : []));
/** For the log, a developer or an API document, not for a page. */
const LINE = /#\[|sprintf\('(select|update)|Log::|->(debug|info|warning)\(|logger\(|InvalidArgument|LogicException|RuntimeException|UnexpectedValue|InvalidExtension|InvalidTheme|InvalidManifest|deprecated|\$signature|\$description|@|=> ?'[^']*example/i;

export function scanPhp(root) {
    const all = new Map();
    for (const path of files(join(root, 'app'))) {
        const file = relative(root, path).replaceAll('\\', '/');
        const source = readFileSync(path, 'utf8').replace(/\/\*[\s\S]*?\*\//g, (one) => one.replace(/[^\n]/g, '')).replace(/#\[[\s\S]*?\]\n/g, (one) => one.replace(/[^\n]/g, ''));
        source.split('\n').forEach((line, index) => {
            if (/^\s*(\/\/|\*)/.test(line) || LINE.test(line)) return;
            // 'text', "text", and 'text '.$value.' text' become one text with {} for the value.
            for (const [whole] of line.matchAll(/(?:'(?:[^'\\]|\\.)*'|"(?:[^"\\]|\\.)*")(?:\s*\.\s*(?:'(?:[^'\\]|\\.)*'|"(?:[^"\\]|\\.)*"|[$\w>()\\:[\]'?-]+))*/g)) {
                let text = '';
                for (const [, one, two, value] of whole.matchAll(/'((?:[^'\\]|\\.)*)'|"((?:[^"\\]|\\.)*)"|([$\w][$\w>()\\:[\]?-]*)/g)) text += value ? '{}' : (one ?? two).replace(/\\(['"\\])/g, '$1').replace(/\{?\$[\w>-]+\}?/g, '{}');
                text = text.replace(/%(\d\$)?[sd]/g, '{}').replace(/(^|\s|\[):[a-z_]+/g, '$1{}').replace("{}(', ')}", '{}').replace(/\{\}+(?=\{\})/g, '').replace(/\s+/g, ' ').trim();
                const words = text.replaceAll('{}', '').trim().split(' ');
                if (words.length < 2 || !/^["{]?[A-Z{]/.test(text) || !/[a-z]{3} |[a-z]{3}\.$| [a-z]{2}/i.test(text) || /^(SELECT|UPDATE|Bearer|Content)/.test(text) || /[\\/]{2}|=>|\|/.test(text)) continue;
                if (!all.has(text)) all.set(text, []);
                all.get(text).push({ file, line: index + 1, kind: 'php' });
            }
        });
    }
    return all;
}
/** The sentences of resources/lang/en the server side really uses; the rest of those files is left over from older panels. */
export function scanLang(root) {
    const all = new Map();
    const used = { validation: /./, auth: /^(failed|throttle|checkpoint_failed)$/, passwords: /./, exceptions: /./, 'admin/server': /^(no_new_default_allocation|skipping_install_script|marked_as_failed|transfer_not_viable)$/, 'admin/user': /^(delete_self|user_has_servers)$/ };
    for (const [group, keys] of Object.entries(used)) {
        const file = `resources/lang/en/${group}.php`;
        readFileSync(join(root, file), 'utf8').split('\n').forEach((line, index) => {
            const [, key, one, two] = line.match(/^\s*'([\w-]+)' => (?:'((?:[^'\\]|\\.)*)'|"((?:[^"\\]|\\.)*)"),/) ?? [];
            const text = (one ?? two)?.replace(/\\(['"\\])/g, '$1').replace(/<[^>]*>/g, '').replace(/#?:[a-z_]+/g, '{}');
            if (text && keys.test(key) && / /.test(text)) all.set(text, [...(all.get(text) ?? []), { file, line: index + 1, kind: 'lang' }]);
        });
    }
    return all;
}
if (process.argv[1]?.endsWith('scan-php.mjs')) {
    const all = scanPhp(process.env.PANEL_SOURCE ?? '../../upstream/panel');
    let last;
    for (const [text, places] of all) { if (places[0].file !== last) console.log('#' + (last = places[0].file).replace('app/', '')); console.log(text); }
}
