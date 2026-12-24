<?php

declare(strict_types=1);

namespace Languages;

use Closure;
use Illuminate\Filesystem\Filesystem;

/** The panel's file helper, which also names our languages when it is asked for the folders of resources/lang. */
final class LanguageFolders extends Filesystem
{
    /** @param Closure(): list<string> $codes */
    public function __construct(private readonly Closure $codes) {}

    public function directories($directory, array|string|int $depth = 0)
    {
        $found = parent::directories($directory, $depth);
        if ($depth !== 0 || $directory !== resource_path('lang')) {
            return $found;
        }

        return array_values(array_unique([...$found, ...array_map(static fn (string $code): string => $directory.DIRECTORY_SEPARATOR.$code, ($this->codes)())]));
    }
}
