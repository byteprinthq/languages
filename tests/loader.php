<?php

// The sentences other extensions add to the activity log with addPath(): with Languages off, first, last and where it is now.
// docker cp tests/loader.php <panel>:/tmp/langs-loader.php && docker exec <panel> php /tmp/langs-loader.php
// Uses the extensions installed on that panel and changes nothing.
declare(strict_types=1);

use Illuminate\Contracts\Console\Kernel;
use Illuminate\Contracts\Translation\Loader as LoaderContract;
use Illuminate\Support\Arr;
use Illuminate\Translation\FileLoader;
use Languages\Catalog;
use Languages\Loader;
use Pterodactyl\Services\Extensions\ExtensionRepository;

ini_set('memory_limit', '-1');
require '/app/vendor/autoload.php';
$wrong = $asked = 0;
$is = function (string $what, mixed $want, mixed $got) use (&$wrong, &$asked): void {
    $asked++;
    if ($want !== $got) {
        $wrong++;
        echo "WRONG $what: wanted ", json_encode($want, JSON_UNESCAPED_UNICODE), ', got ', json_encode($got, JSON_UNESCAPED_UNICODE), "\n";
    }
};
/** A panel that starts its extensions in the order $sort gives them. */
$panel = function (Closure $sort) {
    $app = require '/app/bootstrap/app.php';
    $app->afterResolving(ExtensionRepository::class, function (ExtensionRepository $all) use ($sort): void {
        $sorted = $sort($all->enabled());
        (function () use ($sorted): void {
            $this->enabled = $sorted;
        })->call($all);
    });
    $app->make(Kernel::class)->bootstrap();

    return $app;
};
$orders = [
    'off' => fn ($all) => $all->except('languages'),
    'as it is' => fn ($all) => $all,
    'first' => fn ($all) => $all->only('languages')->union($all),
    'last' => fn ($all) => $all->except('languages')->union($all->only('languages')),
];
foreach ($orders as $name => $sort) {
    $app = $panel($sort);
    $loader = $app->make('translator')->getLoader();
    $is("$name: a FileLoader", true, $loader instanceof FileLoader);
    $is("$name: ours", $name !== 'off', $loader instanceof Loader);
    $seen = [];
    foreach ($app->make(ExtensionRepository::class)->enabled() as $id => $manifest) {
        // Only those that add the folder themselves: that is what is tried here.
        if (! in_array($manifest->path('resources', 'activity'), $loader->paths(), true)) {
            continue;
        }
        foreach (['en' => 'en', 'ar' => 'ar', 'zh' => 'zh-Hans', 'zh-Hans' => 'zh-Hans'] as $code => $folder) {
            $file = $manifest->path('resources', 'activity', $folder, 'activity.php');
            if (! is_file($file) || ($name === 'off' && $code === 'zh' && ! is_dir($manifest->path('resources', 'activity', 'zh')))) {
                continue;
            }
            $lines = $loader->load($code, 'activity');
            foreach (Arr::dot(require $file) as $key => $text) {
                $is("$name: $id $code $key", $text, Arr::get($lines, $key));
            }
            $seen[$id][] = $code;
        }
    }
    echo "$name: ", implode(', ', array_map(fn ($id, $codes) => "$id (".implode(' ', $codes).')', array_keys($seen), $seen)), "\n";
    $is("$name: some extension was there", true, $seen !== []);
    $is("$name: the panel's own", 'Logged in', Arr::get($loader->load('en', 'activity'), 'auth.success'));
}

// A stranger's folder before and after, in front of the panel's loader and of one that only keeps the contract.
$catalog = $app->make(Catalog::class);
$folder = sys_get_temp_dir().'/langs-loader-'.getmypid();
foreach (['before', 'after'] as $when) {
    foreach (['en' => 'Did it', 'ar' => 'نفّذها', 'zh-Hans' => '做了'] as $code => $text) {
        @mkdir("$folder/$when/$code", 0700, true);
        file_put_contents("$folder/$when/$code/activity.php", '<?php return '.var_export(['server' => [$when => $text], 'auth' => ['success' => 'Theirs']], true).';');
    }
}
$files = new Illuminate\Filesystem\Filesystem;
$plain = new class implements LoaderContract
{
    public function load($locale, $group, $namespace = null) { return ['server' => ['plain' => 'Plain']]; }
    public function addNamespace($namespace, $hint) {}
    public function addJsonPath($path) {}
    public function namespaces() { return []; }
};
$inner = new FileLoader($files, [resource_path('lang')]);
$inner->addPath("$folder/before");
$loader = new Loader($inner, $catalog);
$loader->addPath("$folder/after");
$loader->addNamespace('stranger', "$folder/after");
$loader->addJsonPath("$folder/json");
$is('paths', [resource_path('lang'), "$folder/before", "$folder/after"], $loader->paths());
$is('paths of the inner one', $loader->paths(), $inner->paths());
$is('namespaces', ['stranger' => "$folder/after"], $loader->namespaces());
$is('json', ["$folder/json"], $loader->jsonPaths());
foreach (['en' => 'Did it', 'ar' => 'نفّذها', 'zh' => '做了', 'zh-Hans' => '做了'] as $code => $text) {
    foreach (['before', 'after'] as $when) {
        $is("stranger $when $code", $text, Arr::get($loader->load($code, 'activity'), "server.$when"));
    }
    $is("stranger as namespace $code", $text, Arr::get($loader->load($code, 'activity', 'stranger'), 'server.after'));
}
$loader = new Loader($plain, $catalog);
$loader->addPath("$folder/after");
$is('contract only', ['Plain', 'Did it'], [Arr::get($loader->load('en', 'activity'), 'server.plain'), Arr::get($loader->load('en', 'activity'), 'server.after')]);
$files->deleteDirectory($folder);

echo $wrong === 0 ? "all $asked right\n" : "$wrong of $asked wrong\n";
exit($wrong === 0 ? 0 : 1);
