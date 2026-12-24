<?php

declare(strict_types=1);

namespace Languages;

/** The same search as in the browser (src/early/words.ts), for mails. Without plural forms, which no mail needs. */
final class Dictionary
{
    /** @var array<string, string> */
    private array $exact = [];

    /** @var list<array{pattern: string, text: string, letters: int}> */
    private array $patterns = [];

    /** @param array<string, string> $texts */
    public function __construct(array $texts)
    {
        foreach ($texts as $key => $text) {
            $key = (string) $key;
            if (str_contains($key, '<>')) {
                continue;
            }
            if (! str_contains($key, '{}')) {
                $this->exact[self::fold($key)] = $text;

                continue;
            }
            $pieces = explode('{}', $key);
            $this->patterns[] = ['pattern' => '/^'.implode('(.+?)', array_map(static fn (string $one): string => preg_quote(self::written($one), '/'), $pieces)).'$/isu', 'text' => $text, 'letters' => mb_strlen(implode('', $pieces))];
        }
        usort($this->patterns, static fn (array $a, array $b): int => $b['letters'] <=> $a['letters']);
    }

    private static function fold(string $text): string
    {
        return mb_strtolower(self::written($text));
    }

    private static function written(string $text): string
    {
        return str_replace(['...', '’'], ['…', "'"], $text);
    }

    public function find(string $text): ?string
    {
        $text = trim((string) preg_replace('/\s+/u', ' ', $text));
        if ($text === '') {
            return null;
        }
        if (isset($this->exact[self::fold($text)])) {
            return $this->exact[self::fold($text)];
        }
        foreach ($this->patterns as $one) {
            // Names of people and servers stand in mails: a pattern has to say enough to be sure.
            if ($one['letters'] < 6 || ! preg_match($one['pattern'], self::written($text), $values)) {
                continue;
            }
            // A value that goes on after the end of a sentence is no value: rather all of it in English than half.
            if (preg_grep('/[.!?…]\s+\S/u', array_slice($values, 1)) !== []) {
                continue;
            }

            return (string) preg_replace_callback('/\{(\d+)(!?)\}/', fn (array $found): string => $found[2] === '!' ? ($this->find($values[(int) $found[1]] ?? '') ?? $values[(int) $found[1]] ?? '') : ($values[(int) $found[1]] ?? ''), $one['text']);
        }

        return null;
    }

    /** What is wrong with a text an owner wrote, as a word of ui.php, or null. The same rules as scripts/template.mjs. */
    public static function problem(string $key, string $text): ?string
    {
        $values = substr_count($key, '{}');
        $elements = substr_count($key, '<>');
        $plain = (string) preg_replace('/\{(\d+)\|[^{}]*\}/', '{$1}', $text);
        preg_match_all('/\{(\d+)!?\}/', $plain, $used);
        foreach ($used[1] as $number) {
            if ((int) $number < 1 || (int) $number > $values) {
                return 'wrongValue';
            }
        }
        if (! str_starts_with($key, 'Showing ')) {
            for ($number = 1; $number <= $values; $number++) {
                if (! in_array((string) $number, $used[1], true)) {
                    return 'lostValue';
                }
            }
        }
        preg_match_all('/<(\d+)>/', $plain, $order);
        if ($order[1] !== array_map('strval', $elements ? range(1, $elements) : [])) {
            return 'lostElement';
        }

        return null;
    }
}
