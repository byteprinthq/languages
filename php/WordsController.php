<?php

declare(strict_types=1);

namespace Languages;

use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Validation\Rule;
use Pterodactyl\Models\User;

final class WordsController
{
    public function __construct(private readonly Catalog $catalog, private readonly Choice $choice) {}

    /** The dictionary of a language, as a script the page loads before it draws anything. */
    public function words(Request $request, string $code): Response
    {
        abort_unless($this->catalog->has($code), 404);
        $words = json_encode($this->catalog->words($code, $request->user() instanceof User), JSON_HEX_TAG | JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_THROW_ON_ERROR);

        return new Response('(window.langs=window.langs||{}).words='.$words.';', 200, [
            'Content-Type' => 'application/javascript; charset=utf-8',
            // The address changes with the texts. "private": visitors and accounts get different files.
            'Cache-Control' => 'private, max-age=31536000, immutable',
        ]);
    }

    /** Somebody changes the language of the own account. */
    public function choose(Request $request): JsonResponse
    {
        $values = $request->validate(['language' => ['required', 'string', Rule::in($this->catalog->codes())]]);
        $this->choice->remember($request->user(), $values['language']);

        return new JsonResponse(['language' => $values['language']]);
    }
}
