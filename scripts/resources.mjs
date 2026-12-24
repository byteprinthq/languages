// The panel builds some sentences from a word and a verb ("Unable to create location"). Here are all of them, written out.
const actions = { create: 'created', update: 'updated', delete: 'deleted' };
export const resources = ['application API key', 'database host', 'database', 'egg', 'location', 'mount', 'node', 'server', 'tag', 'user', 'variable'];
export const lists = ['API keys', 'database hosts', 'locations', 'mounts', 'nodes', 'servers', 'tags', 'users'];
export const resourceTexts = [
    ...resources.flatMap((one) => Object.entries(actions).flatMap(([verb, past]) => [`Unable to ${verb} ${one}`, `${one[0].toUpperCase()}${one.slice(1)} ${past}`, `The ${one} has been ${past}.`])),
    ...Object.values(actions).map((past) => `{} has been ${past}.`),
    ...lists.flatMap((one) => [`No matching ${one}`, `No ${one} yet`, `No ${one} match <>.`]),
];
