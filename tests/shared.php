<?php

// What an extension lets a shared cache keep ("Cache-Control: public") must never bring a cookie along: the next person would get it too.
// docker cp tests/shared.php <panel>:/tmp/langs-shared.php && docker exec -u nginx <panel> php /tmp/langs-shared.php
// It looks through the code of every extension installed there for answers that say "public", asks for each of them, and asks for every address
// without a name in it as a visitor. An answer found in the code that is not in the list below is wrong until it is added. Everything is rolled back.
declare(strict_types=1);

use Illuminate\Contracts\Http\Kernel;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Route;
use Symfony\Component\HttpFoundation\Response;

$_ENV['CACHE_STORE'] = $_SERVER['CACHE_STORE'] = 'array';
putenv('CACHE_STORE=array');
ini_set('memory_limit', '1G');
require '/app/vendor/autoload.php';
$app = require '/app/bootstrap/app.php';
$kernel = $app->make(Kernel::class);
$kernel->bootstrap();

$asked = $wrong = $open = 0;
$is = function (string $what, mixed $want, mixed $got) use (&$asked, &$wrong): void {
    $asked++;
    if ($want !== $got) {
        $wrong++;
        echo "WRONG $what: wanted ", json_encode($want), ', got ', json_encode($got), "\n";
    }
};
$ask = fn (string $address): Response => $kernel->handle(Request::create($address, 'GET', server: ['HTTP_ACCEPT' => 'application/json', 'REMOTE_ADDR' => '203.0.113.'.random_int(1, 250)]));
$public = fn (Response $one): bool => $one->headers->hasCacheControlDirective('public');
$cookie = fn (Response $one): bool => $one->headers->getCookies() !== [] || $one->headers->has('Set-Cookie');
$installed = fn (string $id): bool => is_dir("/app/extensions/$id/php");

if (config('cache.default') !== 'array') {
    exit("WRONG the cache of the panel would be used, nothing was tried\n");
}
DB::beginTransaction();
try {
    // Without this one the test could not tell a cookie from none.
    $is('a page of the panel does bring a cookie', true, $cookie($ask('/auth/login')));

    $dot = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
    $name = str_repeat('0', 40);
    // file of the extension => what makes it answer, and its addresses
    $known = [
        'news/php/StatusController.php' => [fn () => News\Options::save(['page' => true] + News\Options::defaults()), ['/status', '/status/status.json', '/status/feed.atom', '/status/sign-in.json', '/status/words/ar']],
        'shop/php/PictureController.php' => [fn () => DB::table('shop_pictures')->insertOrIgnore(['id' => $name, 'data' => $dot]), ["/shop-files/$name"]],
        'templates/php/PictureController.php' => [fn () => DB::table('tplx_pictures')->insertOrIgnore(['id' => $name, 'data' => $dot]), ["/template-pictures/$name"]],
        'signin/php/GuestController.php' => [fn () => DB::table('signin_providers')->insert(['slug' => 'shared-test', 'kind' => 'oidc', 'label' => 'Test', 'client_id' => 'x', 'addresses' => '{}', 'fields' => '{}', 'rules' => '{}', 'mark' => "data:image/png;base64,$dot"]), ['/extensions/signin/mark/shared-test']],
    ];
    $files = new RecursiveCallbackFilterIterator(new RecursiveDirectoryIterator('/app/extensions', FilesystemIterator::SKIP_DOTS | FilesystemIterator::FOLLOW_SYMLINKS), fn (SplFileInfo $one): bool => ! in_array($one->getFilename(), ['node_modules', 'vendor', 'tests', 'dist', '.dev'], true));
    foreach (new RecursiveIteratorIterator($files) as $file) {
        if ($file->getExtension() === 'php' && preg_match('/[\'"]public,|setPublic\(|[\'"]public[\'"]\s*=>\s*true|cache\.headers:[^\'"]*public/', (string) file_get_contents($file->getPathname())) === 1) {
            $is('in the list: '.($short = substr($file->getPathname(), strlen('/app/extensions/'))), true, isset($known[$short]));
        }
    }
    foreach ($known as $file => [$make, $addresses]) {
        if (! $installed(strtok($file, '/'))) {
            echo "not installed here: $file\n";

            continue;
        }
        $make();
        foreach ($addresses as $address) {
            $answer = $ask($address);
            $is("$address answers", 200, $answer->getStatusCode());
            $is("$address: public and with a cookie", false, $public($answer) && $cookie($answer));
        }
    }

    // The words, in the forms the panel's page asks for them.
    foreach (['locale=ar&namespace=strings&hash=abc', 'locale=en&namespace=strings&hash=abc', 'locale=ar+en&namespace=translation&hash=abc', 'locale=ar&namespace=ext-languages::ui&revision='.md5('x'), 'locale=en&namespace=strings', 'locale=ar&namespace=activity&hash=abc'] as $words) {
        $answer = $ask("/locales/locale.json?$words");
        $is("words $words answer", 200, $answer->getStatusCode());
        $is("words $words: not public", false, $public($answer));
    }

    foreach (Route::getRoutes()->getRoutesByMethod()['GET'] ?? [] as $route) {
        $does = $route->getAction('uses');
        $from = rescue(fn () => $does instanceof Closure ? (new ReflectionFunction($does))->getFileName() : (new ReflectionClass(strtok((string) $does, '@')))->getFileName(), null, false);
        if (! is_string($from) || ! str_starts_with((string) realpath($from), (string) realpath('/app/extensions').'/') || str_contains($route->uri(), '{')) {
            continue;
        }
        $answer = $ask('/'.ltrim($route->uri(), '/'));
        $open++;
        $is('/'.$route->uri().': public and with a cookie', false, $public($answer) && $cookie($answer));
    }
    $is('addresses of extensions were found', true, $open > 0);
} finally {
    while (DB::transactionLevel() > 0) {
        DB::rollBack();
    }
}
echo "$open addresses without a name asked as a visitor\n", $wrong === 0 ? "all $asked right\n" : "$wrong of $asked wrong\n";
exit($wrong === 0 ? 0 : 1);
