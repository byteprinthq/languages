<?php

declare(strict_types=1);

namespace Languages;

use Illuminate\Contracts\Translation\Loader as LoaderContract;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/**
 * Answers /locales/locale.json in place of the panel. In every language but English the panel's page asks for two at once
 * (locale=ar+en), which its own route refuses, and then people read the names of the words. Same rules for the names, same
 * form of the answer, but any number of languages, several groups, and codes such as zh-Hans.
 */
final class Locales
{
    private const string LANGUAGE = '/^[a-z]{2}(?:-[A-Za-z]{2,4})?$/D';

    private const string GROUP = '/^(?:[a-z]{1,191}|ext-[a-z][a-z0-9-]{0,47}::[a-z][a-z0-9_-]{0,63})$/D';

    /** Null when the question makes no sense: the panel then refuses it in its own way. */
    public static function answer(Request $request, LoaderContract $loader): ?JsonResponse
    {
        $languages = self::names($request->query('locale'), self::LANGUAGE, 5);
        $groups = self::names($request->query('namespace'), self::GROUP, 200);
        if ($languages === null || $groups === null) {
            return null;
        }

        $all = [];
        foreach ($languages as $language) {
            foreach ($groups as $name) {
                [$namespace, $group] = str_contains($name, '::') ? explode('::', $name, 2) : [null, $name];
                $all[$language][$name] = (object) self::forPage($loader->load($language, $group, $namespace));
            }
        }

        $json = new JsonResponse($all, 200, [
            'Cache-Control' => self::kept($groups, $request) ? 'private, max-age=3600, stale-while-revalidate=86400' : 'no-cache',
        ], JSON_UNESCAPED_UNICODE);
        $json->setEtag(hash('sha256', (string) $json->getContent()));
        $json->isNotModified($request);

        return $json;
    }

    /**
     * The panel's own rule: its words change with its build, whose number is in the address, and those of an extension with their
     * revision there. Only the activity log also has the owner's texts, which count at once: that one the browser asks for again
     * and mostly hears "not changed". Every page of the panel waits for "translation", so that one must not start the panel each time.
     *
     * @param  list<string>  $groups
     */
    private static function kept(array $groups, Request $request): bool
    {
        $extensions = array_filter($groups, static fn (string $one): bool => str_contains($one, '::'));

        return ! in_array('activity', $groups, true) && match (count($extensions)) {
            0 => $request->string('hash')->toString() !== '',
            default => count($groups) === 1 && preg_match('/^[a-f0-9]{32}$/D', $request->string('revision')->toString()) === 1,
        };
    }

    /** @return non-empty-list<string>|null "ar+en": the plus arrives as a space */
    private static function names(mixed $given, string $rule, int $most): ?array
    {
        $names = is_string($given) ? array_values(array_unique(preg_split('/[+ ]/', $given) ?: [])) : [];

        return $names === [] || count($names) > $most || array_filter($names, static fn (string $one): bool => preg_match($rule, $one) !== 1) !== [] ? null : $names;
    }

    /**
     * ":name" is "{{name}}" on the page.
     *
     * @param  array<mixed>  $lines
     * @return array<mixed>
     */
    private static function forPage(array $lines): array
    {
        return array_map(static fn (mixed $line): mixed => is_array($line) ? self::forPage($line) : preg_replace('/:([\w.-]+\w)([^\w:]?|$)/m', '{{$1}}$2', (string) $line), $lines);
    }
}
