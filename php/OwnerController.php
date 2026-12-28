<?php

declare(strict_types=1);

namespace Languages;

use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;
use Locale;
use Pterodactyl\Models\ExtensionSetting;
use Pterodactyl\Models\Setting;
use Pterodactyl\Models\User;

/** The administrator's page: which languages there are, and every text of each. */
final class OwnerController
{
    private const int PAGE = 50;

    private const int LONGEST = 3000;

    /** The language an account had before everybody() moved it. */
    private const string WAS = 'was';

    public function __construct(private readonly Catalog $catalog) {}

    public function index(): JsonResponse
    {
        $english = $this->catalog->english();
        $hidden = array_diff($this->catalog->all(), $this->catalog->codes());

        return new JsonResponse([
            'languages' => array_map(function (string $code) use ($english, $hidden): array {
                $own = $this->catalog->own($code);
                $done = $code === 'en' ? $english : array_intersect_key([...$this->catalog->ours($code), ...$own], $english);

                return [
                    'code' => $code,
                    'name' => $this->catalog->name($code),
                    'english' => Locale::getDisplayLanguage($code, 'en'),
                    'ours' => $code === 'en' || in_array($code, Catalog::OURS, true),
                    'on' => ! in_array($code, $hidden, true),
                    'done' => count($done),
                    'changed' => count($own),
                    'people' => User::query()->where('language', $code)->count(),
                ];
            }, $this->catalog->all()),
            'total' => count($english),
            'default' => config('app.locale'),
            'visitors' => $this->catalog->visitors(),
            'fixed' => (bool) config('pterodactyl.load_environment_only', false),
            'undecided' => $this->undecided()->count(),
            'moved' => $this->moved()->count(),
        ]);
    }

    public function settings(Request $request): JsonResponse
    {
        $values = $request->validate([
            'default' => ['sometimes', 'string', Rule::in($this->catalog->codes())],
            'visitors' => ['sometimes', Rule::in(['browser', 'default'])],
            'on' => ['sometimes', 'array:code,on'],
            'on.code' => ['required_with:on', Rule::in(array_diff($this->catalog->all(), ['en']))],
            'on.on' => ['required_with:on', 'boolean'],
        ]);
        if (isset($values['default'])) {
            throw_if(config('pterodactyl.load_environment_only'), ValidationException::withMessages(['default' => __('ext-languages::ui.fixed')]));
            Setting::put('settings::app:locale', $values['default']);
            config(['app.locale' => $values['default']]);
        }
        if (isset($values['visitors'])) {
            $this->catalog->set(['visitors' => $values['visitors']]);
        }
        if (isset($values['on'])) {
            $code = $values['on']['code'];
            throw_if(! $values['on']['on'] && $code === config('app.locale'), ValidationException::withMessages(['on' => __('ext-languages::ui.isDefault')]));
            $hidden = array_values(array_diff($this->catalog->all(), $this->catalog->codes(), [$code]));
            $this->catalog->set(['hidden' => $values['on']['on'] ? $hidden : [...$hidden, $code]]);
        }

        return $this->index();
    }

    /**
     * The panel gives every new account English, or what an administrator sets. This moves those who never chose a language
     * themselves to the panel's, and keeps what they had for undo().
     */
    public function everybody(Request $request): JsonResponse
    {
        // What the owner was asked about: the panel's language may have changed in another window.
        $language = $request->validate(['language' => ['required', 'string', Rule::in([config('app.locale')])]])['language'];
        DB::transaction(function () use ($language): void {
            ExtensionSetting::query()->where('extension', 'languages')->where('key', self::WAS)->delete();
            $this->undecided()->select(['id', 'language'])->toBase()->orderBy('id')->chunkById(500, function ($users) use ($language): void {
                ExtensionSetting::query()->insert($users->map(static fn (object $user): array => [
                    'extension' => 'languages', 'scope' => 'user:'.$user->id, 'key' => self::WAS, 'user_id' => $user->id, 'is_secret' => false, 'value' => json_encode($user->language, JSON_THROW_ON_ERROR),
                ])->all());
                User::query()->whereKey($users->pluck('id')->all())->toBase()->update(['language' => $language]);
            });
        });

        return $this->index();
    }

    /** Gives them back what they had, except those who chose or were given another language since. */
    public function undo(): JsonResponse
    {
        DB::transaction(function (): void {
            $was = $this->moved()->pluck('extension_settings.value', 'users.id')->map(static fn (string $value): mixed => json_decode($value, true));
            foreach ($was->groupBy(static fn (mixed $language): mixed => $language, true) as $language => $users) {
                foreach ($users->keys()->chunk(500) as $ids) {
                    User::query()->whereKey($ids->all())->toBase()->update(['language' => in_array($language, $this->catalog->all(), true) ? $language : 'en']);
                }
            }
            ExtensionSetting::query()->where('extension', 'languages')->where('key', self::WAS)->delete();
        });

        return $this->index();
    }

    private function moved(): \Illuminate\Database\Query\Builder
    {
        return User::query()->toBase()
            ->join('extension_settings', 'extension_settings.user_id', '=', 'users.id')
            ->where('extension_settings.extension', 'languages')->where('extension_settings.key', self::WAS)
            ->where('users.language', config('app.locale'))->whereNotIn('users.id', $this->chosen());
    }

    /**
     * People with another language than the panel's who never chose one themselves.
     *
     * @return \Illuminate\Database\Eloquent\Builder<User>
     */
    private function undecided(): \Illuminate\Database\Eloquent\Builder
    {
        return User::query()->where('language', '<>', config('app.locale'))->whereNotIn('id', $this->chosen());
    }

    /** @return \Illuminate\Database\Eloquent\Builder<ExtensionSetting> only choosing in the account or at sign-in counts (Choice::remember) */
    private function chosen(): \Illuminate\Database\Eloquent\Builder
    {
        return ExtensionSetting::query()->where('extension', 'languages')->where('key', 'chosen')->whereNotNull('user_id')->select('user_id');
    }

    public function texts(Request $request, string $code): JsonResponse
    {
        $this->known($code);
        $request->validate(['search' => ['nullable', 'string', 'max:200'], 'show' => ['nullable', Rule::in(['all', 'missing', 'changed'])], 'page' => ['nullable', 'integer', 'min:1', 'max:1000']]);
        $ours = $this->catalog->ours($code);
        $own = $this->catalog->own($code);
        $needle = mb_strtolower(trim($request->string('search')->toString()));
        $show = $request->string('show')->toString();
        $rows = [];
        // Plural forms English does not have (activity:…_few) come behind the English ones.
        $english = $this->catalog->english();
        foreach ([...$english, ...array_diff_key($ours, $english)] as $key => $text) {
            $key = (string) $key;
            $row = ['key' => $key, 'english' => isset($english[$key]) ? self::numbered($text) : ($english[preg_replace('/_(zero|two|few|many)$/', '_other', $key)] ?? $key), 'ours' => $code === 'en' ? self::numbered($text) : ($ours[$key] ?? null), 'own' => $own[$key] ?? null];
            if (($show === 'missing' && ($row['ours'] ?? $row['own']) !== null) || ($show === 'changed' && $row['own'] === null)) {
                continue;
            }
            if ($needle !== '' && ! str_contains(mb_strtolower(implode("\n", [$row['english'], $row['ours'], $row['own']])), $needle)) {
                continue;
            }
            $rows[] = $row;
        }
        if ($needle !== '') {
            // The text that is just the word first, then those that begin with it.
            $far = static fn (array $row): int => min(array_map(static fn (?string $one): int => match (true) {
                mb_strtolower($one ?? '') === $needle => 0,
                str_starts_with(mb_strtolower($one ?? ''), $needle) => 1,
                default => 2,
            }, [$row['english'], $row['ours'], $row['own']]));
            usort($rows, static fn (array $a, array $b): int => $far($a) <=> $far($b));
        }
        $page = min(max(1, $request->integer('page', 1)), max(1, (int) ceil(count($rows) / self::PAGE)));

        return new JsonResponse(['rows' => array_slice($rows, ($page - 1) * self::PAGE, self::PAGE), 'total' => count($rows), 'page' => $page, 'pages' => max(1, (int) ceil(count($rows) / self::PAGE))]);
    }

    public function write(Request $request, string $code): Response
    {
        $this->known($code);
        $values = $request->validate(['key' => ['required', 'string', 'max:2000'], 'text' => ['nullable', 'string', 'max:'.self::LONGEST]]);
        $key = (string) $request->input('key');
        $text = $values['text'] ?? null;
        abort_unless(isset($this->catalog->english()[$key]) || isset($this->catalog->ours($code)[$key]) || $this->catalog->form($key), 404);
        $text = $text === null || trim($text) === '' ? null : trim($text);
        if ($text !== null && ($problem = $this->catalog->problem($key, $text)) !== null) {
            throw ValidationException::withMessages(['text' => __('ext-languages::ui.'.$problem)]);
        }
        $this->catalog->write($code, [$key => $text === ($this->catalog->ours($code)[$key] ?? ($code === 'en' ? self::numbered($key) : null)) ? null : $text]);

        return new Response('', 204);
    }

    /** The whole language as a file: ours with the owner's changes in it. */
    public function export(string $code): JsonResponse
    {
        $this->known($code);
        $done = [...$this->catalog->ours($code), ...$this->catalog->own($code)];
        $texts = [];
        foreach ([...$this->catalog->english(), ...$done] as $key => $text) {
            $texts[$key] = $done[$key] ?? ($code === 'en' ? self::numbered((string) $key) : '');
        }

        return new JsonResponse(['bloxent' => 'languages', 'language' => $code, 'texts' => $texts], 200, ['Content-Disposition' => 'attachment; filename="languages-'.$code.'.json"'], JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    }

    /** Only what differs from ours is kept, so later versions of our texts still arrive. */
    public function import(Request $request, string $code): JsonResponse
    {
        $this->known($code);
        $request->validate(['file' => ['required', 'file', 'max:2048']]);
        $file = json_decode((string) $request->file('file')->get(), true);
        // Files from before 1.0.5 say byteprint.
        if (! is_array($file) || ($file['bloxent'] ?? $file['byteprint'] ?? null) !== 'languages' || ! is_array($file['texts'] ?? null)) {
            throw ValidationException::withMessages(['file' => __('ext-languages::ui.notOurFile')]);
        }
        if (($file['language'] ?? null) !== $code) {
            throw ValidationException::withMessages(['file' => __('ext-languages::ui.otherLanguage', ['language' => is_string($file['language'] ?? null) ? mb_substr($file['language'], 0, 10) : '?'])]);
        }
        $ours = $this->catalog->ours($code);
        $english = $this->catalog->english();
        $take = [];
        $refused = 0;
        foreach ($file['texts'] as $key => $text) {
            $key = (string) $key;
            if ((! isset($english[$key]) && ! isset($ours[$key]) && ! $this->catalog->form($key)) || ! is_string($text) || mb_strlen($text) > self::LONGEST) {
                $refused++;

                continue;
            }
            $text = trim($text);
            if ($text === '') {
                continue;
            }
            if ($this->catalog->problem($key, $text) !== null) {
                $refused++;

                continue;
            }
            $take[$key] = $text === ($ours[$key] ?? ($code === 'en' ? self::numbered($key) : null)) ? null : $text;
        }
        $this->catalog->write($code, $take);

        return new JsonResponse(['taken' => count($take), 'refused' => $refused]);
    }

    public function add(Request $request): JsonResponse
    {
        $values = $request->validate(['code' => ['required', 'string', 'regex:/^[a-z]{2}$/D', Rule::notIn($this->catalog->all())]]);
        // An unknown code gives its own letters back.
        throw_if(strtolower(Locale::getDisplayLanguage($values['code'], 'en')) === $values['code'], ValidationException::withMessages(['code' => __('ext-languages::ui.noSuchLanguage')]));
        // Nobody can choose it before it has texts: the owner switches it on.
        $this->catalog->set(['added' => [...$this->catalog->added(), $values['code']], 'hidden' => array_values(array_unique([...array_diff($this->catalog->all(), $this->catalog->codes()), $values['code']]))]);

        return $this->index();
    }

    public function remove(string $code): JsonResponse
    {
        abort_unless(in_array($code, $this->catalog->added(), true), 404);
        throw_if($code === config('app.locale'), ValidationException::withMessages(['code' => __('ext-languages::ui.isDefault')]));
        $hidden = array_values(array_diff($this->catalog->all(), $this->catalog->codes(), [$code]));
        $this->catalog->write($code, array_map(static fn (): null => null, $this->catalog->own($code)));
        $this->catalog->set(['added' => array_values(array_diff($this->catalog->added(), [$code])), 'hidden' => $hidden]);
        User::query()->where('language', $code)->toBase()->update(['language' => config('app.locale')]);

        return $this->index();
    }

    private function known(string $code): void
    {
        abort_unless($this->catalog->has($code), 404);
    }

    private static function numbered(string $key): string
    {
        $value = 0;
        $element = 0;

        return (string) preg_replace_callback('/\{\}|<>/', static function (array $found) use (&$value, &$element): string {
            return $found[0] === '{}' ? '{'.(++$value).'}' : '<'.(++$element).'>';
        }, $key);
    }
}
