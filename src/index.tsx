import './styles.css';
import { definePterodactylExtension } from '@pterodactyl/sdk';
import type { Page } from './early/page';
import Mine from './Mine';
import { watchNames } from './names';
import Switch from './Switch';
import { named } from './named';

export default definePterodactylExtension({
    setup({ screens, slots }) {
        const page = (window as { langs?: { page?: Page } }).langs?.page;
        if (page) watchNames((names) => page.protect(names));
        slots.register('auth.login.after', Switch);
        slots.register('auth.checkpoint.after', Switch);
        slots.register('auth.password.after', Switch);
        slots.register('auth.passwordReset.after', Switch);
        slots.register('account.overview.after', Mine);
        screens.register('main', named(() => import('./Owner')));
    },
});
