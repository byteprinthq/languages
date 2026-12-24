<?php

declare(strict_types=1);

namespace Languages;

use Illuminate\Contracts\Translation\Loader as LoaderContract;
use Illuminate\Filesystem\Filesystem;
use Illuminate\Support\Arr;
use Illuminate\Translation\FileLoader;

/**
 * Adds our activity texts and those of extensions to the panel's own files, and finds Chinese under any of its names.
 *
 * It is a FileLoader because extensions ask for one before they add a folder of their own with addPath(). Everything is kept in
 * the loader it stands in front of, so it does not matter who starts first.
 */
final class Loader extends FileLoader
{
    public function __construct(private readonly LoaderContract $inner, private readonly Catalog $catalog)
    {
        // Folders of its own only matter when somebody else's loader is inside, which may not know addPath().
        parent::__construct(new Filesystem, []);
    }

    public function load($locale, $group, $namespace = null)
    {
        $locale = (string) $locale;
        $lines = [];
        // A folder may be called zh, zh-Hans or zh-CN, and the panel may ask for any of them.
        foreach (array_reverse(Catalog::folders($locale)) as $folder) {
            $lines = array_replace_recursive($lines, $this->inner->load($folder, $group, $namespace), parent::load($folder, $group, $namespace));
        }

        if ($group === 'activity' && ($namespace === null || $namespace === '*')) {
            $code = substr($locale, 0, 2);
            $known = $this->catalog->has($code);
            foreach ([...$this->catalog->events($locale), ...($known ? $this->catalog->activity($code) : [])] as $key => $text) {
                if (! Arr::has($lines, $key)) {
                    Arr::set($lines, $key, $text);
                }
            }
            foreach ($known ? $this->catalog->ownActivity($code) : [] as $key => $text) {
                Arr::set($lines, $key, $text);
            }
        }

        return $lines;
    }

    public function addPath($path)
    {
        $this->has('addPath') ? $this->inner->addPath($path) : parent::addPath($path);
    }

    public function paths()
    {
        return [...($this->has('paths') ? $this->inner->paths() : []), ...parent::paths()];
    }

    public function addJsonPath($path)
    {
        $this->inner->addJsonPath($path);
    }

    public function jsonPaths()
    {
        return $this->has('jsonPaths') ? $this->inner->jsonPaths() : [];
    }

    public function addNamespace($namespace, $hint)
    {
        $this->inner->addNamespace($namespace, $hint);
    }

    public function namespaces()
    {
        return $this->inner->namespaces();
    }

    /** @param array<mixed> $arguments */
    public function __call(string $method, array $arguments): mixed
    {
        return $this->inner->{$method}(...$arguments);
    }

    private function has(string $method): bool
    {
        return is_callable([$this->inner, $method]);
    }
}
