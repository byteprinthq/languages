<?php

// Every route, as administrator, as somebody else, as a stranger and with wrong input; the pages, the choice and the mails.
// docker cp tests/panel.php <panel>:/tmp/langs-test.php && docker exec <panel> php /tmp/langs-test.php
// It works on temporary copies of the tables it changes, which only its own connection sees: nobody on the panel notices it.
declare(strict_types=1);

use Illuminate\Contracts\Http\Kernel;
use Illuminate\Http\Request;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Mail;
use Languages\Dictionary;
use Pterodactyl\Models\ExtensionSetting;
use Pterodactyl\Models\Setting;
use Pterodactyl\Models\User;
use Pterodactyl\Notifications\AccountCreated;
use Pterodactyl\Notifications\AddedToServer;
use Pterodactyl\Notifications\SendPasswordReset;

// A test panel may take its settings from .env only; the panel's language is a setting of ours to change here.
$_ENV['APP_ENVIRONMENT_ONLY'] = $_SERVER['APP_ENVIRONMENT_ONLY'] = 'false';
putenv('APP_ENVIRONMENT_ONLY=false');
$_ENV['CACHE_STORE'] = $_SERVER['CACHE_STORE'] = 'array';
putenv('CACHE_STORE=array');
ini_set('memory_limit', '-1'); // Every question boots a panel of its own.
require '/app/vendor/autoload.php';

$one = null; // One connection for every panel booted here, as temporary tables belong to a connection.
foreach (['mysql' => Illuminate\Database\MySqlConnection::class, 'mariadb' => Illuminate\Database\MariaDbConnection::class] as $driver => $class) {
    Illuminate\Database\Connection::resolverFor($driver, function ($pdo, $database, $prefix, $config) use (&$one, $class) {
        return new $class($one ??= $pdo instanceof Closure ? $pdo() : $pdo, $database, $prefix, $config);
    });
}

$wrong = $asked = 0;
$is = function (string $what, mixed $want, mixed $got) use (&$wrong, &$asked): void {
    $asked++;
    if ($want !== $got) {
        $wrong++;
        echo "WRONG $what: wanted ", json_encode($want, JSON_UNESCAPED_UNICODE), ', got ', json_encode($got, JSON_UNESCAPED_UNICODE), "\n";
    }
};
/** A fresh panel for every question, like php-fpm does it. */
$ask = function (?string $who, string $method, string $path, array $body = [], array $cookies = [], array $headers = [], array $files = []) use (&$last): int {
    $app = require '/app/bootstrap/app.php';
    $kernel = $app->make(Kernel::class);
    $server = ['HTTP_ACCEPT' => str_starts_with($path, '/api') ? 'application/json' : 'text/html', ...$headers];
    $request = Request::create($path, $method, $method === 'GET' || $files ? $body : [], $cookies, $files, $server + ($files ? [] : ['CONTENT_TYPE' => 'application/json']), $method === 'GET' || $files ? null : json_encode($body));
    $app->instance('request', $request);
    $kernel->bootstrap();
    foreach ([Illuminate\Foundation\Http\Middleware\ValidateCsrfToken::class, Illuminate\Foundation\Http\Middleware\PreventRequestForgery::class] as $guard) {
        $app->bind($guard, fn () => new class { public function handle($request, $next) { return $next($request); } });
    }
    if ($who !== null) {
        $app['auth']->guard('web')->setUser(User::query()->where('username', $who)->firstOrFail());
    }
    $last = $kernel->handle($request);
    if ($last->getStatusCode() === 500) {
        echo "500 $method $path: ", substr((string) $last->getContent(), 0, 700), "\n";
    }

    return $last->getStatusCode();
};
$json = function () use (&$last): array { return (array) json_decode((string) $last->getContent(), true); };

$app = require '/app/bootstrap/app.php';
$app->make(Illuminate\Contracts\Console\Kernel::class)->bootstrap();
foreach (['users', 'extension_settings', 'settings', 'langs_texts'] as $table) {
    DB::unprepared("create temporary table langs_copy like `$table`");
    DB::unprepared("insert into langs_copy select * from `$table`");
    DB::unprepared("alter table langs_copy rename to `$table`");
}
ExtensionSetting::query()->where('extension', 'languages')->delete();
Setting::query()->where('key', 'settings::app:locale')->delete();
DB::table('langs_texts')->delete();
User::query()->update(['language' => 'en']);
$admin = '/api/admin/extensions/languages';
try {
    // Rights
    foreach ([['GET', ''], ['PATCH', '/choices'], ['POST', '/everybody'], ['DELETE', '/everybody'], ['POST', '/added'], ['DELETE', '/added/it'], ['GET', '/texts/ar'], ['PUT', '/texts/ar'], ['GET', '/texts/ar/file'], ['POST', '/texts/ar/file']] as [$method, $path]) {
        $is("$method $path as a stranger", 401, $ask(null, $method, $admin.$path));
        $is("$method $path without rights", 403, $ask('friend', $method, $admin.$path));
    }
    $is('own language as a stranger', 401, $ask(null, 'PUT', '/api/client/extensions/languages/mine', ['language' => 'ar']));
    $is('own language', 200, $ask('friend', 'PUT', '/api/client/extensions/languages/mine', ['language' => 'ar']));
    $is('own language is kept', 'ar', User::query()->where('username', 'friend')->value('language'));
    $is('nobody else is changed', 'en', User::query()->where('username', 'admin')->value('language'));
    foreach (['xx', '', 'ar/../en', ['ar'], null] as $bad) {
        $is('own language '.json_encode($bad), 422, $ask('friend', 'PUT', '/api/client/extensions/languages/mine', ['language' => $bad]));
    }

    // Pages
    $page = function (?string $who, array $cookies = [], string $browser = 'en') use ($ask, &$last): string {
        $ask($who, 'GET', $who ? '/' : '/auth/login', cookies: $cookies, headers: ['HTTP_ACCEPT_LANGUAGE' => $browser]);
        preg_match('/<html ([^>]*)lang="([^"]+)"/', (string) $last->getContent(), $found);

        return ($found[2] ?? 'none').(str_contains($found[1] ?? '', 'dir="rtl"') ? ' rtl' : '').(str_contains((string) $last->getContent(), '/words/') ? ' words' : '');
    };
    $is('visitor with an Arabic browser', 'ar rtl words', $page(null, [], 'ar-SA,ar;q=0.9,en;q=0.8'));
    $is('visitor with a Chinese browser', 'zh words', $page(null, [], 'zh-Hans-CN,zh;q=0.9'));
    $is('visitor with a Polish browser, German second', 'de words', $page(null, [], 'pl,de;q=0.8,en;q=0.5'));
    $is('visitor with a Polish browser', 'en', $page(null, [], 'pl'));
    $is('what was chosen goes first', 'fr words', $page(null, ['langs_language' => 'fr'], 'ar'));
    $is('a made-up cookie', 'ar rtl words', $page(null, ['langs_language' => '../../x"><script>'], 'ar'));
    $is('an account in Arabic', 'ar rtl words', $page('friend', ['langs_language' => 'fr'], 'de'));
    $is('an account in English', 'en', $page('admin', [], 'de'));
    preg_match('~/extensions/languages/words/ar-[a-f0-9]{16}\.js~', $ask('friend', 'GET', '/') ? (string) $last->getContent() : '', $found);
    $is('dictionary', 200, $ask('friend', 'GET', $found[0] ?? '/none'));
    $is('dictionary holds Arabic', true, str_contains((string) $last->getContent(), 'الخوادم'));
    $is('dictionary of nothing', 404, $ask(null, 'GET', '/extensions/languages/words/xx-0123456789abcdef.js'));

    // The panel's own parts know our languages
    $is('languages of the panel', 200, $ask('admin', 'GET', '/api/admin/languages'));
    $is('Arabic is among them', true, str_contains((string) $last->getContent(), '"ar"'));
    $is('activity texts', 200, $ask(null, 'GET', '/locales/locale.json?locale=ar&namespace=activity'));
    $is('activity in Arabic', false, str_contains((string) $last->getContent(), 'Failed log in'));
    $is('our own words for zh', 200, $ask(null, 'GET', '/locales/locale.json?locale=zh&namespace=ext-languages::ui'));
    $is('zh finds zh-Hans', '语言', $json()['zh']['ext-languages::ui']['language'] ?? null);

    // Two languages in one request, as the page asks for them
    $_ = $ask(null, 'GET', '/locales/locale.json', ['locale' => 'ar en', 'namespace' => 'activity strings']);
    $is('ar+en for two groups', [200, ['ar', 'en'], ['activity', 'strings']], [$_, array_keys($json()), array_keys($json()['ar'] ?? [])]);
    foreach (['zh-Hans en', 'zh en', 'zh-CN en'] as $two) {
        $is("$two of an extension", 200, $ask(null, 'GET', '/locales/locale.json', ['locale' => $two, 'namespace' => 'ext-languages::ui']));
        $is("$two are both there", ['语言', 'Language'], array_column(array_column($json(), 'ext-languages::ui'), 'language'));
    }
    $is('one group with a revision may be kept', true, $ask(null, 'GET', '/locales/locale.json', ['locale' => 'ar en', 'namespace' => 'ext-languages::ui', 'revision' => str_repeat('a', 32)]) === 200 && str_contains((string) $last->headers->get('Cache-Control'), 'max-age=3600'));
    // What every page of the panel waits for. Only the activity log has the owner's texts, and these count at once.
    foreach ([['translation', 'abc', true], ['strings', 'abc', true], ['translation', '', false], ['activity', 'abc', false], ['activity translation', 'abc', false], ['translation ext-languages::ui', 'abc', false]] as [$groups, $hash, $kept]) {
        $is("kept by the browser: $groups with hash \"$hash\"", $kept, $ask(null, 'GET', '/locales/locale.json', ['locale' => 'ar en', 'namespace' => $groups, 'hash' => $hash]) === 200 && str_contains((string) $last->headers->get('Cache-Control'), 'max-age=3600'));
        // It comes with a session cookie, so nothing in front of the panel may keep it for others.
        $is("kept for nobody else: $groups with hash \"$hash\"", false, str_contains((string) $last->headers->get('Cache-Control'), 'public'));
    }
    $ask(null, 'GET', '/locales/locale.json', ['locale' => 'ar en', 'namespace' => 'ext-languages::ui']);
    $is('without one it is asked for again', false, str_contains((string) $last->headers->get('Cache-Control'), 'max-age'));
    $is('and not sent twice', 304, $ask(null, 'GET', '/locales/locale.json', ['locale' => 'ar en', 'namespace' => 'ext-languages::ui'], headers: ['HTTP_IF_NONE_MATCH' => (string) $last->headers->get('ETag')]));
    foreach ([['../en', 'activity'], ['ar en', '../../.env'], ['ar en', 'ext-x::../ui'], ['', 'activity'], [str_repeat('ar en de fr es ru ', 2), 'activity']] as [$bad, $group]) {
        $is("refused: $bad $group", 422, $ask(null, 'GET', '/locales/locale.json', ['locale' => $bad, 'namespace' => $group], headers: ['HTTP_ACCEPT' => 'application/json']));
    }

    // The owner
    $is('overview', 200, $ask('admin', 'GET', $admin));
    $all = array_column($json()['languages'], null, 'code');
    $total = $json()['total'];
    foreach (['ar', 'de', 'fr', 'es', 'ru', 'zh'] as $code) {
        $is("$code is complete", $total, $all[$code]['done']);
    }
    foreach ([['default' => 'xx'], ['visitors' => 'all'], ['on' => ['code' => 'en', 'on' => false]], ['on' => ['code' => 'ar']], ['on' => 'ar']] as $bad) {
        $is('choices '.json_encode($bad), 422, $ask('admin', 'PATCH', $admin.'/choices', $bad));
    }
    $is('visitors: default', 200, $ask('admin', 'PATCH', $admin.'/choices', ['visitors' => 'default', 'default' => 'de']));
    $is('visitors now get the default', 'de words', $page(null, [], 'ar'));
    $is('the default cannot be switched off', 422, $ask('admin', 'PATCH', $admin.'/choices', ['on' => ['code' => 'de', 'on' => false]]));
    $is('undecided', 200, $ask('admin', 'GET', $admin));
    $undecided = $json()['undecided'];
    $languages = fn (): array => User::query()->orderBy('id')->pluck('language', 'id')->all();
    User::query()->where('username', 'admin')->update(['language' => 'fr']); // As an administrator sets it: not that person's choice.
    $were = $languages();
    foreach ([[], ['language' => 'ar'], ['language' => ['de']]] as $bad) {
        $is('everybody, asked about '.json_encode($bad), 422, $ask('admin', 'POST', $admin.'/everybody', $bad));
    }
    $is('nobody moved yet', $were, $languages());
    $is('everybody', 200, $ask('admin', 'POST', $admin.'/everybody', ['language' => 'de']));
    $is('as many can go back', [0, $undecided], [$json()['undecided'], $json()['moved']]);
    $now = $languages();
    $is('undo', 200, $ask('admin', 'DELETE', $admin.'/everybody'));
    $is('everybody has what they had', $were, $languages());
    $is('nothing left to undo', [$undecided, 0], [$json()['undecided'], $json()['moved']]);
    $ask('admin', 'POST', $admin.'/everybody', ['language' => 'de']);
    $is('moved again', $now, $languages());
    $ask('admin', 'PUT', '/api/client/extensions/languages/mine', ['language' => 'ru']);
    $ask('admin', 'DELETE', $admin.'/everybody');
    $is('who chose since then keeps it', 'ru', User::query()->where('username', 'admin')->value('language'));
    $is('the others go back', array_diff_key($were, [User::query()->where('username', 'admin')->value('id') => 1]), array_diff_key($languages(), [User::query()->where('username', 'admin')->value('id') => 1]));
    ExtensionSetting::query()->where('extension', 'languages')->where('key', 'chosen')->where('user_id', User::query()->where('username', 'admin')->value('id'))->delete();
    $ask('admin', 'POST', $admin.'/everybody', ['language' => 'de']);
    $is('there was somebody', true, $undecided > 0);
    $is('who chose keeps it', 'ar', User::query()->where('username', 'friend')->value('language'));
    $is('who did not has the default', 'de', User::query()->where('username', 'admin')->value('language'));
    $ask('admin', 'PATCH', $admin.'/choices', ['visitors' => 'browser', 'default' => 'en']);
    $is('switch French off', 200, $ask('admin', 'PATCH', $admin.'/choices', ['on' => ['code' => 'fr', 'on' => false]]));
    $is('French is not offered', 'en', $page(null, ['langs_language' => 'fr'], 'fr'));
    $is('nor taken for an account', 422, $ask('friend', 'PUT', '/api/client/extensions/languages/mine', ['language' => 'fr']));
    $ask('admin', 'PATCH', $admin.'/choices', ['on' => ['code' => 'fr', 'on' => true]]);

    // Texts
    $is('texts', 200, $ask('admin', 'GET', $admin.'/texts/de', ['search' => 'dashboard']));
    $is('found some', true, $json()['total'] > 0);
    foreach ([['page' => 0], ['page' => 'x'], ['show' => 'no'], ['search' => str_repeat('a', 201)]] as $bad) {
        $is('texts '.json_encode($bad), 422, $ask('admin', 'GET', $admin.'/texts/de', $bad));
    }
    $is('texts of nothing', 404, $ask('admin', 'GET', $admin.'/texts/xx'));
    $is('write', 204, $ask('admin', 'PUT', $admin.'/texts/de', ['key' => 'Dashboard', 'text' => ' Zentrale <b>&</b> ']));
    $ask('admin', 'GET', $admin.'/texts/de', ['show' => 'changed']);
    $is('is kept', ['Zentrale <b>&</b>'], array_column($json()['rows'], 'own'));
    User::query()->where('username', 'admin')->update(['language' => 'de']);
    $ask('admin', 'GET', '/');
    preg_match('~/extensions/languages/words/de-[a-f0-9]{16}\.js~', (string) $last->getContent(), $found);
    $ask('admin', 'GET', $found[0] ?? '/none');
    $is('reaches the page, without a tag in the script', [true, false], [str_contains((string) $last->getContent(), 'Zentrale'), str_contains((string) $last->getContent(), '<b>')]);
    User::query()->where('username', 'admin')->update(['language' => 'en']);
    $is('lost value', 422, $ask('admin', 'PUT', $admin.'/texts/de', ['key' => '{} files', 'text' => 'Dateien']));
    $is('made-up value', 422, $ask('admin', 'PUT', $admin.'/texts/de', ['key' => '{} files', 'text' => '{1} {2}']));
    $is('unknown text', 404, $ask('admin', 'PUT', $admin.'/texts/de', ['key' => 'No such thing here', 'text' => 'x']));
    $is('too long', 422, $ask('admin', 'PUT', $admin.'/texts/de', ['key' => 'Dashboard', 'text' => str_repeat('x', 3001)]));
    $is('activity text', 204, $ask('admin', 'PUT', $admin.'/texts/de', ['key' => 'activity:auth.success', 'text' => 'War da']));
    foreach (['activity:auth.success' => 'War da, :name', 'activity:server.file.delete_other' => 'Weg', 'activity:server.backup.delete' => 'Backup gelöscht'] as $key => $text) {
        $is("log text with lost or made-up names: $text", 422, $ask('admin', 'PUT', $admin.'/texts/de', ['key' => $key, 'text' => $text]));
    }
    $is('log text nobody has', 404, $ask('admin', 'PUT', $admin.'/texts/de', ['key' => 'activity:no.such', 'text' => 'x']));
    $ask(null, 'GET', '/locales/locale.json?locale=de&namespace=activity');
    $is('arrives in the log', 'War da', $json()['de']['activity']['auth']['success'] ?? null);
    $is('back to ours', 204, $ask('admin', 'PUT', $admin.'/texts/de', ['key' => 'Dashboard', 'text' => null]));

    // Files
    $is('export', 200, $ask('admin', 'GET', $admin.'/texts/de/file'));
    $file = $json();
    $send = function (string $code, string $content) use ($ask, $admin): int {
        file_put_contents('/tmp/langs-import.json', $content);

        return $ask('admin', 'POST', "$admin/texts/$code/file", files: ['file' => new UploadedFile('/tmp/langs-import.json', 'languages.json', 'application/json', null, true)]);
    };
    $is('the file says whose it is', [true, false], [($file['bloxent'] ?? null) === 'languages', isset($file['byteprint'])]);
    $is('the same file changes nothing', 200, $send('de', json_encode($file)));
    $is('a file from before is taken', 200, $send('de', json_encode(['byteprint' => 'languages'] + array_diff_key($file, ['bloxent' => 0]))));
    $is('only what differs is kept', 1, DB::table('langs_texts')->where('language', 'de')->count());
    $file['texts'] = ['Dashboard' => 'Start', '{} files' => 'kaputt', 'nobody knows this' => 'x', 'Servers' => ['x']];
    $send('de', json_encode($file));
    $is('good ones taken, others counted', ['taken' => 1, 'refused' => 3], $json());
    $file['texts'] = ['activity:made.up' => 'x', 'activity:server.backup.delete' => 'ohne Namen', 'activity:server.backup.delete_few' => 'x', 'activity:server.file.delete_few' => ':count in :directory'];
    $send('de', json_encode($file));
    $is('log texts in a file', ['taken' => 1, 'refused' => 3], $json());
    foreach (['nonsense', '[]', '{"byteprint":"languages"}', '{"bloxent":"languages"}', json_encode(['bloxent' => 'languages', 'language' => 'fr', 'texts' => []])] as $bad) {
        $is('import '.substr($bad, 0, 40), 422, $send('de', $bad));
    }

    // A further language
    foreach (['IT', 'ita', 'de', 'xx', '', '../'] as $bad) {
        $is("add $bad", 422, $ask('admin', 'POST', $admin.'/added', ['code' => $bad]));
    }
    $is('add Italian', 200, $ask('admin', 'POST', $admin.'/added', ['code' => 'it']));
    $is('it is not offered yet', 'en', $page(null, [], 'it'));
    $ask('admin', 'PUT', $admin.'/texts/it', ['key' => 'Login', 'text' => 'Accedi']);
    $ask('admin', 'PATCH', $admin.'/choices', ['on' => ['code' => 'it', 'on' => true]]);
    $is('now it is', 'it words', $page(null, [], 'it'));
    $is('ours cannot be removed', 404, $ask('admin', 'DELETE', $admin.'/added/de'));
    $is('remove Italian', 200, $ask('admin', 'DELETE', $admin.'/added/it'));
    $is('and its texts', 0, DB::table('langs_texts')->where('language', 'it')->count());

    // Mails, caught before they leave
    config(['mail.default' => 'array']);
    $friend = User::query()->where('username', 'friend')->first();
    $mails = app('mail.manager')->mailer('array')->getSymfonyTransport();
    foreach ([new AccountCreated($friend, 'token'), new AddedToServer(['user' => 'Friend', 'name' => 'Visit Panel', 'uuidShort' => 'abc']), new SendPasswordReset('token')] as $mail) {
        $friend->notifyNow($mail);
    }
    foreach ($mails->messages() as $index => $sent) {
        $message = $sent->getOriginalMessage();
        $body = strip_tags((string) preg_replace('/<(style|head)[\s\S]*?<\/\1>/', '', (string) $message->getHtmlBody()));
        echo 'mail ', $index + 1, ': ', $message->getSubject(), ' | ', trim((string) preg_replace('/\s+/', ' ', $body)), "\n";
        $is('mail reads right to left', true, str_contains((string) $message->getHtmlBody(), 'dir="rtl"'));
        $is('no English sentence is left', 0, preg_match('/You are receiving|have been added|Regards|having trouble|All rights|Your Account|Visit Server|Reset Password/', $body.$message->getTextBody()));
        $is('subject is Arabic', 1, preg_match('/\p{Arabic}/u', (string) $message->getSubject()));
    }
    $is('three mails', 3, count($mails->messages()));
    $english = [];
    foreach (['en', 'de', 'fr', 'es', 'ru', 'zh', 'ar'] as $code) {
        $mails->flush();
        $friend->forceFill(['language' => $code])->saveQuietly();
        foreach ([new AccountCreated($friend, 'token'), new AddedToServer(['user' => 'Friend', 'name' => 'Visit Panel', 'uuidShort' => 'abc']), new SendPasswordReset('token')] as $mail) {
            $friend->notifyNow($mail);
        }
        foreach ($mails->messages() as $index => $sent) {
            $message = $sent->getOriginalMessage();
            $html = (string) $message->getHtmlBody();
            // The name of the server is one of our words on purpose: it stays.
            $plain = trim((string) preg_replace('/\s+/', ' ', strip_tags((string) preg_replace('/<(style|head)[\s\S]*?<\/\1>/', '', $html))));
            $english[$index] ??= [$message->getSubject(), $plain];
            $left = preg_match('/You are receiving|have been added|Regards|having trouble|All rights|Your Account|Visit Server|Reset Password/', $plain.$message->getTextBody());
            $is("mail $index in $code: English left", $code === 'en' ? 1 : 0, $left);
            $is("mail $index in $code: subject", $code === 'en', $message->getSubject() === $english[$index][0]);
            $is("mail $index in $code: direction", $code === 'ar', str_contains($html, 'dir="rtl"'));
            $is("mail $index in $code: name of the server", $index === 1, str_contains($plain, 'Visit Panel'));
            echo "mail $code ", $index + 1, ': ', $message->getSubject(), ' | ', $plain, "\n";
        }
    }
} finally {
    $one = null; // The copies go with the connection.
}
echo $wrong ? "$wrong of $asked wrong\n" : "all $asked right\n";
exit($wrong ? 1 : 0);
