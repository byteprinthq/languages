import { copyFileSync } from 'node:fs';
import { defineExtensionConfig } from '@pterodactyl/sdk/vite';
import { rolldown } from 'rolldown';

const config = defineExtensionConfig({ entry: 'src/index.tsx' });

/** The part that translates has to run before the panel draws: one small classic script of its own, next to the bundle. */
const early = {
    name: 'langs-early',
    async closeBundle() {
        const bundle = await rolldown({ input: 'src/early/start.ts' });
        await bundle.write({ file: 'dist/early.js', format: 'iife', minify: true });
        copyFileSync('src/rtl.css', 'dist/rtl.css');
    },
};

export default typeof config === 'function'
    ? async (env) => { const made = await config(env); return { ...made, plugins: [...(made.plugins ?? []), early] }; }
    : { ...config, plugins: [...(config.plugins ?? []), early] };
