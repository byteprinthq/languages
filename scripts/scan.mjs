// PANEL_SOURCE=<folder> node scripts/scan.mjs: every English text the panel's own pages can show, one per line, with the file it stands in.
// A value inside a text is {}, an element inside it is <>. Texts of the server side (Activity, rights, errors) come from php/ below app/.
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import ts from 'typescript';

export const root = process.env.PANEL_SOURCE ?? '../../upstream/panel';
const TEXT_ATTRIBUTES = /^(title|label|description|placeholder|alt|aria-label|aria-description|text|name|confirm\w*|\w*(Label|Title|Text|Message|Description|Placeholder|Hint|Help))$/;
const NOT_TEXT = /^(className|class|id|key|to|href|src|type|variant|color|size|path|d|viewBox|fill|stroke|transform|slot|view|ns|i18nKey|permission|action|queryKey|role|style|data-[\w-]+|htmlFor|autoComplete|rel|target|as|side|align|mode|method|value|defaultValue|import|event)$/;

const files = (dir) =>
    readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
        const path = join(dir, entry.name);
        if (entry.isDirectory()) return /generated|ext-runtime|__/.test(entry.name) ? [] : files(path);
        return /\.tsx?$/.test(entry.name) && !/\.spec\.|\.test\.|\.d\.ts$|setup-tests|testing|fixtures/i.test(entry.name) ? [path] : [];
    });

/** One spelling for a text: single spaces, no icons around it. The browser part does the same (src/early/words.ts). */
export const tidy = (text) => text.replace(/[\s\u00a0]+/g, ' ').replace(/^(?:\s|<>)+|(?:\s|<>)+$/g, '').replace(/(<>\s?)+(?=<>)/g, '');

/** What JSX does with line breaks and spaces between tags. */
const jsxText = (text) =>
    text.split(/\r?\n/).map((line, index, all) => {
        let one = line.replace(/\t/g, ' ');
        if (index > 0) one = one.replace(/^ +/, '');
        if (index < all.length - 1) one = one.replace(/ +$/, '');
        return one;
    }).filter(Boolean).join(' ');
const entities = { '&reg;': '®', '&infin;': '∞', '&nbsp;': ' ', '&amp;': '&', '&apos;': "'", '&#39;': "'", '&quot;': '"', '&lt;': '<', '&gt;': '>', '&mdash;': '—', '&hellip;': '…', '&larr;': '←', '&rarr;': '→', '&copy;': '©', '&rsquo;': '’', '&lsquo;': '‘', '&ldquo;': '“', '&rdquo;': '”', '&times;': '×', '&middot;': '·', '&bull;': '•', '&ndash;': '–' };
const decode = (text) => text.replace(/&#?\w+;/g, (one) => entities[one] ?? one);

/** The texts an expression can become: 'a', `a ${b}`, x ? 'a' : 'b', 'a' + b. */
function variants(node) {
    if (!node) return [];
    if (ts.isParenthesizedExpression(node) || ts.isAsExpression(node) || ts.isSatisfiesExpression(node)) return variants(node.expression);
    if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) return [node.text];
    if (ts.isTemplateExpression(node)) {
        let all = [node.head.text];
        for (const span of node.templateSpans) {
            const inner = variants(span.expression);
            all = all.flatMap((start) => (inner.length ? inner : ['{}']).map((middle) => start + middle + span.literal.text));
        }
        return all.slice(0, 24);
    }
    // ['One sentence.', 'Another one.'].join(' ')
    if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression) && node.expression.name.text === 'join' && ts.isArrayLiteralExpression(node.expression.expression) && ts.isStringLiteral(node.arguments[0] ?? node)) {
        const parts = node.expression.expression.elements;
        return parts.length && parts.every((one) => ts.isStringLiteral(one)) ? [parts.map((one) => one.text).join(node.arguments[0].text)] : [];
    }
    if (ts.isConditionalExpression(node)) return [...variants(node.whenTrue).concat(variants(node.whenTrue).length ? [] : ['{}']), ...variants(node.whenFalse).concat(variants(node.whenFalse).length ? [] : ['{}'])];
    if (ts.isBinaryExpression(node)) {
        const kind = node.operatorToken.kind;
        if (kind === ts.SyntaxKind.PlusToken) {
            const left = variants(node.left), right = variants(node.right);
            if (!left.length && !right.length) return [];
            return (left.length ? left : ['{}']).flatMap((a) => (right.length ? right : ['{}']).map((b) => a + b));
        }
        if (kind === ts.SyntaxKind.QuestionQuestionToken || kind === ts.SyntaxKind.BarBarToken) return [...variants(node.right), '{}'];
        if (kind === ts.SyntaxKind.AmpersandAmpersandToken) return [...variants(node.right), ''];
    }
    return [];
}
const isElement = (node) => {
    if (ts.isParenthesizedExpression(node)) return isElement(node.expression);
    if (ts.isJsxElement(node) || ts.isJsxSelfClosingElement(node) || ts.isJsxFragment(node)) return true;
    if (ts.isConditionalExpression(node)) return isElement(node.whenTrue) || isElement(node.whenFalse);
    if (ts.isBinaryExpression(node)) return isElement(node.right);
    return ts.isCallExpression(node) && /\.map$/.test(node.expression.getText());
};
/** Class names, selectors, component names, slots, colours: texts for the machine that look like words. */
const NOISE = /\[&|data-[a-z]+|\bcm-|--|=>|::|^@\/|<svg|^(MMM|YYYY|HH)|\bcalc\(|\bvar\(|^\[?\d\d:|\{\};|: \{\}|^[A-Z][a-z]+([A-Z][a-z]+)+(\.\w+)?$|^[a-z-]+:[a-z]|(^| )(disabled|enabled|required|empty|group|focus|hover|max|min|transition|duration|leading|opacity|overflow|divide|cursor|outline|inset|size|wrap|z|top|bottom|m|left|right|line)[-:[]|^[a-z0-9_]+(\.[a-zA-Z0-9_{}]+)+$|^\S*\$\{|^(say|java|jdbc|ssh-|otpauth|jwt|Mozilla|ptlc|sftp:)|^\S+@\S+$/;
/** Error texts for developers, never shown in a page. */
const DEVELOPER = /\b(renders? (inside|once|its)|has no (fixture|implementation|fetcher)|is not defined\.|not implemented by|must be loaded after|requires? an extension|requires a server context|missing from the component tree|importer must return|below is kept|could not be resolved|hydrated|did not advance|must be a valid React|Invalid extension translation|Unknown extension screen|has no label)/;
const hasLetters = (text) => /\p{L}{2}/u.test(text.replaceAll('{}', '').replaceAll('<>', ''));
/** Words for people, not a name for the machine. */
const looksLikeText = (text) =>
    hasLetters(text) && !NOISE.test(text) && !/^[a-z0-9_.:/#@{}[\]*?=&%+,|()$^\\-]+$/.test(text) && !/^(https?:|\/|\.|#|data:|--|\(max|\(min|\(prefers|var\()/.test(text) && !/^[a-z]+[A-Z]\w*$/.test(text) && !/^[A-Z0-9_]+$/.test(text.replaceAll('{}', '')) && !/(^|\s)([a-z-]+:)?(flex|grid|text-|bg-|w-|h-|mb-|mt-|mr-|ml-|px-|py-|p-|border|rounded|absolute|relative|items-|gap-|truncate|hidden|font-)[\w/.[\]-]*(\s|$)/.test(text);

export function scanFile(path, source = readFileSync(path, 'utf8')) {
    const found = [];
    const file = ts.createSourceFile(path, source, ts.ScriptTarget.Latest, true, path.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
    const add = (text, kind, node) => {
        const clean = tidy(text);
        if (hasLetters(clean) && !DEVELOPER.test(clean) && !/^[\w.-]+(\.[\w-]+){1,}$/.test(clean) && !/^[a-z]+[A-Z]\w*$/.test(clean)) found.push({ text: clean, kind, line: file.getLineAndCharacterOfPosition(node.getStart()).line + 1 });
    };
    const used = new Set();
    const children = (node) => {
        let all = [''];
        let any = false;
        for (const child of node.children) {
            let options;
            if (ts.isJsxText(child)) options = [decode(jsxText(child.text))];
            else if (ts.isJsxExpression(child)) {
                if (!child.expression) continue;
                const found = variants(child.expression);
                if (found.length) options = found;
                else options = [isElement(child.expression) ? '<>' : '{}'];
                child.expression && found.length && mark(child.expression);
            } else options = ['<>'];
            if (options.some(hasLetters)) any = true;
            all = all.flatMap((start) => options.map((next) => start + next)).slice(0, 32);
        }
        if (any) for (const one of new Set(all)) add(one, 'jsx', node);
    };
    const mark = (node) => {
        used.add(node);
        ts.forEachChild(node, (child) => { if (!ts.isJsxElement(child) && !ts.isJsxSelfClosingElement(child) && !ts.isJsxFragment(child)) mark(child); });
    };
    const visit = (node) => {
        // Examples for tests and previews, and names of parts, are never shown.
        if (ts.isPropertyAssignment(node) && /^['"]?(fixtures?|fixtureInput|slots?|placeholderData)['"]?$/.test(node.name.getText())) return;
        if ((ts.isVariableDeclaration(node) || ts.isFunctionDeclaration(node)) && /fixture|example|sample|^test|^demo/i.test(node.name?.getText() ?? '')) return;
        if (ts.isBinaryExpression(node) && /displayName$/.test(node.left.getText())) return;
        if (ts.isThrowStatement(node) && /TypeError|RangeError/.test(node.getText())) return;
        if (ts.isImportDeclaration(node) || ts.isTypeNode(node) || ts.isExportDeclaration(node)) return;
        if (ts.isJsxElement(node) || ts.isJsxFragment(node)) children(node);
        if (ts.isJsxAttribute(node)) {
            const name = node.name.getText();
            if (NOT_TEXT.test(name)) { if (node.initializer) mark(node.initializer); return void (node.initializer && ts.forEachChild(node.initializer, visit)); }
            const inner = node.initializer && (ts.isJsxExpression(node.initializer) ? node.initializer.expression : node.initializer);
            if (inner && TEXT_ATTRIBUTES.test(name)) { for (const one of variants(inner)) add(one, 'attribute', node); if (variants(inner).length) mark(inner); }
        }
        if (ts.isCallExpression(node) && !used.has(node)) {
            const joined = variants(node).filter((one) => looksLikeText(one) && /^[A-Z].*[.!?]$/.test(one));
            if (joined.length) { for (const one of joined) add(one, 'value', node); mark(node); }
        }
        if (!used.has(node) && (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node) || ts.isTemplateExpression(node) || (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.PlusToken))) {
            const parent = node.parent;
            const named = ts.isPropertyAssignment(parent) ? parent.name.getText().replace(/['"]/g, '') : '';
            const skip = (named && NOT_TEXT.test(named) && named !== 'text') || (ts.isPropertyAssignment(parent) && parent.name === node) || ts.isElementAccessExpression(parent) || ts.isLiteralTypeNode(parent) || ts.isCaseClause(parent) || (ts.isBinaryExpression(parent) && /^(===|!==|==|!=)$/.test(parent.operatorToken.getText())) || (ts.isCallExpression(parent) && /console\.|querySelector|useTranslation|classList|\bcn$|\bclsx|cva|has$|includes$|startsWith$|endsWith$|split$|join$|matchMedia|addEventListener|createElement$|invariant/.test(parent.expression.getText())) || ts.isTaggedTemplateExpression(parent) || (ts.isNewExpression(parent) && /Error$/.test(parent.expression.getText()) && !/Zod|Human/.test(parent.expression.getText()) && false);
            if (!skip) {
                const texts = variants(node).filter((one) => looksLikeText(one) || (TEXT_ATTRIBUTES.test(named) && named !== 'name' && hasLetters(one) && /\s|^[A-Z]/.test(one)));
                for (const one of texts) add(one, named ? `value:${named}` : 'value', node);
                if (texts.length && !ts.isStringLiteral(node)) mark(node);
            }
        }
        ts.forEachChild(node, visit);
    };
    visit(file);
    return found;
}

export function scan(folder = join(root, 'resources/scripts')) {
    const all = new Map();
    for (const path of files(folder)) {
        for (const one of scanFile(path)) {
            const key = one.text;
            if (!all.has(key)) all.set(key, []);
            all.get(key).push({ file: relative(root, path).replaceAll('\\', '/'), line: one.line, kind: one.kind });
        }
    }
    return all;
}

if (process.argv[1]?.endsWith('scan.mjs')) {
    const all = scan();
    for (const [text, places] of [...all].sort((a, b) => (a[1][0].file < b[1][0].file ? -1 : 1))) console.log(`${text}\t${places[0].kind}\t${places[0].file}:${places[0].line}`);
    console.error(`${all.size} texts, ${[...all.values()].reduce((sum, one) => sum + one.length, 0)} places`);
}
