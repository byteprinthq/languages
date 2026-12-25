<?php

declare(strict_types=1);

namespace Languages;

use Illuminate\Auth\Events\Login;
use Illuminate\Http\Request;
use Pterodactyl\Models\User;

/** Which language a request is answered in, and what somebody chose. */
final class Choice
{
    /** What was chosen in this browser. */
    public const string COOKIE = 'langs_language';

    /** Set for an hour when it was chosen on the sign-in page, so that it can go to the account. */
    public const string FRESH = 'langs_fresh';

    public function __construct(private readonly Catalog $catalog, private readonly Request $request) {}

    public function visitor(Request $request): string
    {
        $codes = $this->catalog->codes();
        $chosen = $request->cookies->get(self::COOKIE);
        if (in_array($chosen, $codes, true)) {
            return $chosen;
        }
        if ($this->catalog->visitors() === 'browser') {
            foreach ($request->getLanguages() as $language) {
                $code = strtolower(substr($language, 0, 2));
                if (in_array($code, $codes, true)) {
                    return $code;
                }
            }
        }

        return config()->string('app.locale', 'en');
    }

    /** A language picked on the sign-in page becomes the one of the account. */
    public function signedIn(Login $event): void
    {
        $chosen = $this->request->cookies->get(self::COOKIE);
        if ($event->user instanceof User && $this->request->cookies->get(self::FRESH) === '1' && in_array($chosen, $this->catalog->codes(), true)) {
            // Whatever happens to the choice, the person is signed in.
            rescue(fn () => $this->remember($event->user, $chosen));
        }
    }

    public function remember(User $user, string $code): void
    {
        $user->forceFill(['language' => $code])->saveQuietly();
        app(\Pterodactyl\Services\Extensions\ExtensionRepository::class)->settings('languages')->forUser($user)->set('chosen', true);
    }
}
