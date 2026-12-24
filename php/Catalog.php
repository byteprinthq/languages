<?php

declare(strict_types=1);

namespace Languages;

use Illuminate\Support\Arr;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Str;
use Locale;
use Pterodactyl\Models\Setting;
use Pterodactyl\Models\User;
use Pterodactyl\Services\Extensions\ExtensionManifest;
use Pterodactyl\Services\Extensions\ExtensionRepository;
use Pterodactyl\Services\Extensions\ExtensionSettings;
use Throwable;

/** All texts of all languages: ours from texts/, the owner's own from the table, and the names other extensions hand in. */
final class Catalog
{
    public const string TABLE = 'langs_texts';

    /** English stands in the panel; these come with us. */
    public const array OURS = ['ar', 'de', 'fr', 'es', 'ru', 'zh'];

    private const array NATIVE = ['zh' => '简体中文'];

    private const array RIGHT_TO_LEFT = ['ar', 'fa', 'he', 'ur', 'ps', 'sd', 'ug', 'yi', 'dv', 'ku'];

    /** @var array<string, array{activity: array<string, string>, texts: array<string, string>}> */
    private array $files = [];

    /** @var array<string, array<string, string>> */
    private array $own = [];

    public function __construct(private readonly string $folder, private readonly string $version, private readonly ExtensionSettings $settings) {}

    /** @return list<string> languages the owner added */
    public function added(): array
    {
        return array_values(array_filter((array) $this->settings->get('added', []), static fn ($code): bool => is_string($code) && preg_match('/^[a-z]{2}$/D', $code) === 1));
    }

    /** @return list<string> every language people can choose */
    public function codes(): array
    {
        try {
            return array_values(array_diff(['en', ...self::OURS, ...$this->added()], (array) $this->settings->get('hidden', [])));
        } catch (Throwable) {
            return ['en', ...self::OURS];
        }
    }

    /** @return list<string> also those switched off */
    public function all(): array
    {
        return array_values(array_unique(['en', ...self::OURS, ...$this->added()]));
    }

    public function has(string $code): bool
    {
        return in_array($code, $this->all(), true);
    }

    public function name(string $code): string
    {
        return self::NATIVE[$code] ?? Str::ucfirst(Locale::getDisplayLanguage($code, $code) ?: $code);
    }

    public function rightToLeft(string $code): bool
    {
        return in_array($code, self::RIGHT_TO_LEFT, true);
    }

    /** "browser" or "default": what somebody sees who has not chosen and is not signed in. */
    public function visitors(): string
    {
        return $this->settings->get('visitors', 'browser') === 'default' ? 'default' : 'browser';
    }

    /** @return array<string, string> English text or activity:key => English text */
    public function english(): array
    {
        $file = $this->file('en');
        $all = [];
        foreach ($file['activity'] as $key => $text) {
            $all['activity:'.$key] = $text;
        }
        foreach ($file['texts'] as $text) {
            $all[$text] = $text;
        }

        return $all;
    }

    /** @return array<string, string> our translation, same keys as english(), plus the plural forms English does not have */
    public function ours(string $code): array
    {
        if (! in_array($code, self::OURS, true)) {
            return [];
        }
        $file = $this->file($code);
        $all = $file['texts'];
        foreach ($file['activity'] as $key => $text) {
            $all['activity:'.$key] = $text;
        }

        return $all;
    }

    /** @return array<string, string> what the owner wrote */
    public function own(string $code): array
    {
        if (isset($this->own[$code])) {
            return $this->own[$code];
        }

        return $this->own[$code] = rescue(fn (): array => DB::table(self::TABLE)->where('language', $code)->pluck('text', 'source')->all(), [], report: false);
    }

    /**
     * English is in it too: the panel hands its plural rule the count as "<strong>2</strong>", which is no number, and then
     * shows "server.file.delete". Our list has a sentence for that name without a plural.
     *
     * @return array<string, string>
     */
    public function activity(string $code): array
    {
        return self::ofActivity($code === 'en' ? $this->english() : $this->ours($code));
    }

    /** @return array<string, string> what the owner wrote for the activity log */
    public function ownActivity(string $code): array
    {
        return self::ofActivity($this->own($code));
    }

    /**
     * @param array<string, string> $texts
     * @return array<string, string>
     */
    private static function ofActivity(array $texts): array
    {
        $lines = [];
        foreach ($texts as $key => $text) {
            if (str_starts_with((string) $key, 'activity:')) {
                $lines[substr((string) $key, 9)] = $text;
            }
        }

        return $lines;
    }

    /**
     * What the browser needs. Visitors do not learn from it which extensions there are.
     *
     * @return array{language: string, rtl: bool, texts: array<string, string>}
     */
    public function words(string $code, bool $signedIn): array
    {
        $texts = [...($signedIn ? $this->extensions($code) : []), ...$this->ours($code), ...$this->own($code)];

        return [
            'language' => $code,
            'rtl' => $this->rightToLeft($code),
            'texts' => array_filter($texts, static fn (string $key): bool => ! str_starts_with($key, 'activity:'), ARRAY_FILTER_USE_KEY),
        ];
    }

    /** Changes when any text of the language can have changed, so the browser may keep the file for good. */
    public function revision(string $code, bool $signedIn): string
    {
        $parts = [$this->version, $code, (int) $signedIn, (string) $this->settings->get('revision', '0'), @filemtime($this->folder.'/'.$code.'.json')];
        if ($signedIn) {
            foreach (app(ExtensionRepository::class)->enabled() as $manifest) {
                $parts[] = $manifest->id.$manifest->version.@filemtime($this->langFile($manifest, $code, 'ui') ?? '').@filemtime($this->langFile($manifest, $code, 'panel') ?? '');
            }
        }

        return substr(hash('xxh128', implode('|', $parts)), 0, 16);
    }

    /** English with nothing changed by the owner needs no dictionary at all. */
    public function needed(string $code): bool
    {
        return $code !== 'en' || (bool) $this->settings->get('english', false);
    }

    /**
     * Names of the pages of other extensions: resources/lang/<language>/ui.php, "menu" (one text, or one per screen id)
     * and "description" (the sentence of extension.json), "title" for the extension's own name; and resources/lang/<language>/panel.php, a list of 'English text' => 'translation' for anything else.
     *
     * @return array<string, string>
     */
    private function extensions(string $code): array
    {
        $texts = $names = [];
        foreach (app(ExtensionRepository::class)->enabled() as $manifest) {
            foreach ($this->lines($manifest, $code, 'panel') as $source => $text) {
                if (is_string($text) && is_string($source)) {
                    $texts[$source] = $text;
                }
            }
            $words = $this->lines($manifest, $code, 'ui');
            if (is_string($words['description'] ?? null) && is_string($manifest->description)) {
                $texts[$manifest->description] = $words['description'];
            }
            $menu = $words['menu'] ?? null;
            $named = array_filter($manifest->screens, static fn ($screen): bool => is_string(data_get($screen, 'nav.label')));
            foreach ($named as $screen) {
                $text = is_array($menu) ? ($menu[data_get($screen, 'id')] ?? null) : (count($named) === 1 || data_get($screen, 'id') === data_get(reset($named), 'id') ? $menu : null);
                if (is_string($text) && $text !== '') {
                    $texts[(string) data_get($screen, 'nav.label')] = $text;
                }
            }
            // The name on the page of extensions. The entry of a menu may be called otherwise ("FiveM"), and a word already there wins.
            $name = $words['title'] ?? null;
            if (is_string($name) && $name !== '' && $manifest->theme === null) {
                $names[$manifest->name] ??= $name;
            }
        }

        return $texts + $names;
    }

    /** @return non-empty-list<string> the names a language can have as a folder, the best one first */
    public static function folders(string $locale): array
    {
        return match (substr($locale, 0, 2)) {
            'zh' => array_values(array_unique([$locale, 'zh-Hans', 'zh', 'zh-CN'])),
            'pt' => array_values(array_unique([$locale, 'pt', 'pt-BR'])),
            default => array_values(array_unique([$locale, substr($locale, 0, 2)])),
        };
    }

    /**
     * What extensions write into the activity log: resources/lang/<language>/activity.php, or "activity" in ui.php, a list of
     * 'server:trash.restore' => 'Brought back :file'. The panel looks for it with a dot in place of the colon.
     *
     * @return array<string, string>
     */
    public function events(string $locale): array
    {
        $texts = [];
        foreach (app(ExtensionRepository::class)->enabled() as $manifest) {
            $own = [...(array) ($this->lines($manifest, $locale, 'ui')['activity'] ?? []), ...$this->lines($manifest, $locale, 'activity')];
            foreach (Arr::dot($own) as $event => $text) {
                if (is_string($text)) {
                    $texts[(string) preg_replace('/:/', '.', (string) $event, 1)] = $text;
                }
            }
        }

        return $texts;
    }

    /** @return array<mixed> */
    private function lines(ExtensionManifest $manifest, string $code, string $group): array
    {
        $file = $this->langFile($manifest, $code, $group);

        return $file === null ? [] : (array) rescue(static fn () => require $file, [], report: false);
    }

    private function langFile(ExtensionManifest $manifest, string $code, string $group): ?string
    {
        foreach (self::folders($code) as $folder) {
            $file = $manifest->path('resources', 'lang', $folder, $group.'.php');
            if (is_file($file)) {
                return $file;
            }
        }

        return null;
    }

    /** A plural form of an entry of the activity log that English does not have: activity:…_few. */
    public function form(string $key): bool
    {
        return preg_match('/^(activity:.+)_(?:zero|one|two|few|many|other)$/D', $key, $found) === 1 && isset($this->english()[$found[1].'_other']);
    }

    /** What is wrong with a text an owner wrote, as a word of ui.php, or null. */
    public function problem(string $key, string $text): ?string
    {
        if (! str_starts_with($key, 'activity:')) {
            return Dictionary::problem($key, $text);
        }
        $names = static function (string $one): array {
            preg_match_all('/:[a-z_]+(?:[\w.:]*\w)?/', $one, $found);

            return array_unique($found[0]);
        };
        $english = $this->english();
        $of = $english[$key] ?? $english[(string) preg_replace('/_(zero|one|two|few|many)$/', '_other', $key)] ?? '';

        return match (true) {
            array_diff($names($text), $names($of), [':count']) !== [] => 'wrongName',
            // "Deleted one file" needs no number, nor do forms such as "two files".
            array_diff($names($of), $names($text), preg_match('/_(zero|one|two)$/', $key) ? [':count'] : []) !== [] => 'lostName',
            default => null,
        };
    }

    /** @param array<string, string|null> $texts null brings back ours */
    public function write(string $code, array $texts): void
    {
        DB::transaction(function () use ($code, $texts): void {
            foreach (array_chunk($texts, 200, true) as $part) {
                DB::table(self::TABLE)->where('language', $code)->whereIn('hash', array_map(static fn ($key): string => hash('sha256', (string) $key), array_keys($part)))->delete();
                $rows = [];
                foreach ($part as $key => $text) {
                    if ($text !== null) {
                        $rows[] = ['language' => $code, 'hash' => hash('sha256', (string) $key), 'source' => (string) $key, 'text' => $text];
                    }
                }
                DB::table(self::TABLE)->insert($rows);
            }
        });
        unset($this->own[$code]);
        $this->settings->setMany(['revision' => Str::random(8), ...($code === 'en' ? ['english' => $this->own('en') !== []] : [])]);
    }

    /** @param array<string, mixed> $values */
    public function set(array $values): void
    {
        $this->settings->setMany([...$values, 'revision' => Str::random(8)]);
    }

    /** The panel goes on in English without us: nobody keeps a language it does not know. */
    public function leave(): void
    {
        $known = array_map('basename', glob(resource_path('lang').'/*', GLOB_ONLYDIR) ?: []) ?: ['en'];
        User::query()->whereNotIn('language', $known)->toBase()->update(['language' => 'en']);
        if (! in_array((string) config('app.locale'), $known, true)) {
            Setting::put('settings::app:locale', 'en');
        }
        Schema::dropIfExists(self::TABLE);
        DB::table('migrations')->where('migration', 'like', '%_create_langs_texts_table')->delete();
    }

    /** @return array{activity: array<string, string>, texts: array<string, string>} */
    private function file(string $code): array
    {
        return $this->files[$code] ??= rescue(fn (): array => json_decode((string) file_get_contents($this->folder.'/'.$code.'.json'), true, flags: JSON_THROW_ON_ERROR), ['activity' => [], 'texts' => []]);
    }
}
