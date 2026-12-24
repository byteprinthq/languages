/**
 * The panel decides which menu entries fit by adding up their right edges from the left (SubNavigation.tsx). In a row that
 * runs from right to left the first entry already ends at the far edge, so everything would seem to fit and the rest would
 * stand outside the page. The entries of such a row therefore answer with their place as seen in a mirror.
 */
export const mirrored = (row: DOMRect, entry: DOMRect) => new DOMRect(row.left + row.right - entry.right, entry.top, entry.width, entry.height);

export function measureMenus() {
    const real = HTMLElement.prototype.getBoundingClientRect;
    HTMLElement.prototype.getBoundingClientRect = function () {
        const place = real.call(this);
        const row = this.parentElement;
        const inMenu = this.dataset.navItem !== undefined || row?.querySelector(':scope > [data-nav-item]');
        return row && inMenu && getComputedStyle(row).direction === 'rtl' ? mirrored(real.call(row), place) : place;
    };
}
