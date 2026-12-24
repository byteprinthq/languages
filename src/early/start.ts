import { measureMenus } from './menu';
import { watch } from './mirror';
import { Page } from './page';
import { Words, type Language } from './words';

declare global {
    interface Window {
        langs?: { words?: Language; page?: Page };
    }
}

const words = window.langs?.words;
if (words && !window.langs!.page) {
    try {
        if (words.rtl) {
            document.documentElement.classList.add('langs-rtl');
            watch();
            measureMenus();
        }
        window.langs!.page = new Page(new Words(words));
        window.langs!.page.start();
    } catch (error) {
        console.error('[languages] The panel stays in English:', error);
    }
}
