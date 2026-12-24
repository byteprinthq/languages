/**
 * Mirrors the style sheets of the page for a language written from right to left. The panel and most themes say "left" and
 * "right"; swapping both in the rules themselves keeps their order and strength, so it holds for every theme and extension.
 */
const PAIRS: readonly (readonly [string, string])[] = [
    ['margin-left', 'margin-right'],
    ['padding-left', 'padding-right'],
    ['left', 'right'],
    ['border-left-width', 'border-right-width'],
    ['border-left-style', 'border-right-style'],
    ['border-left-color', 'border-right-color'],
    ['border-top-left-radius', 'border-top-right-radius'],
    ['border-bottom-left-radius', 'border-bottom-right-radius'],
    ['scroll-margin-left', 'scroll-margin-right'],
    ['scroll-padding-left', 'scroll-padding-right'],
];
const SIDE: Record<string, string> = { left: 'right', right: 'left' };
const done = new WeakSet<CSSStyleSheet>();

export function mirrorRule(style: CSSStyleDeclaration): void {
    for (const [left, right] of PAIRS) {
        const [a, b] = [style.getPropertyValue(left), style.getPropertyValue(right)];
        if (a === b) continue;
        const [first, second] = [style.getPropertyPriority(left), style.getPropertyPriority(right)];
        if (b) style.setProperty(left, b, second);
        else style.removeProperty(left);
        if (a) style.setProperty(right, a, first);
        else style.removeProperty(right);
    }
    for (const name of ['text-align', 'float', 'clear']) {
        const other = SIDE[style.getPropertyValue(name)];
        if (other) style.setProperty(name, other, style.getPropertyPriority(name));
    }
    const move = style.getPropertyValue('--tw-translate-x').trim();
    if (move && !/^(0|0px|0%)$/.test(move)) style.setProperty('--tw-translate-x', `calc(-1 * (${move}))`);
    const transform = style.getPropertyValue('transform');
    if (/translateX\([^)]+\)/.test(transform)) style.setProperty('transform', transform.replace(/translateX\(([^()]+|calc\([^()]*\))\)/, 'translateX(calc(-1 * ($1)))'), style.getPropertyPriority('transform'));
}

function rules(list: Iterable<CSSRule>): void {
    for (const rule of list) {
        // Whoever thought of both directions already is left alone, and so are the editor and the console.
        if (rule instanceof CSSStyleRule && !/rtl|ltr|:dir\(|\.cm-|xterm|ghostty|\.langs-/.test(rule.selectorText)) mirrorRule(rule.style);
        const inner = (rule as Partial<CSSGroupingRule>).cssRules;
        if (inner?.length && !(rule instanceof CSSKeyframesRule)) rules(inner);
    }
}

export function mirror(): void {
    for (const sheet of document.styleSheets) {
        if (done.has(sheet)) continue;
        const owner = sheet.ownerNode as Element | null;
        if (owner instanceof HTMLLinkElement && owner.href.includes('/languages/')) continue;
        try {
            const list = sheet.cssRules;
            done.add(sheet);
            rules(list);
        } catch {
            // A sheet of another address cannot be read.
        }
    }
}

export function watch(): void {
    // Before the panel's own scripts run, and again for every sheet that arrives later.
    document.addEventListener('readystatechange', mirror);
    document.addEventListener('load', (event) => event.target instanceof HTMLLinkElement && mirror(), true);
    new MutationObserver((changes) => {
        if (changes.some((change) => change.target instanceof HTMLStyleElement || [...change.addedNodes].some((node) => node instanceof HTMLStyleElement))) mirror();
    }).observe(document, { subtree: true, childList: true });
    // A rule put into a sheet that was mirrored already.
    const insert = CSSStyleSheet.prototype.insertRule;
    CSSStyleSheet.prototype.insertRule = function (rule, index) {
        const at = insert.call(this, rule, index);
        if (done.has(this)) rules([this.cssRules[at]!]);
        return at;
    };
}
