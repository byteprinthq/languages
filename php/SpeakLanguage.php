<?php

declare(strict_types=1);

namespace Languages;

use Closure;
use Illuminate\Http\Request;
use Pterodactyl\Models\User;
use Pterodactyl\Services\Extensions\ExtensionAssetPublisher;
use Pterodactyl\Services\Extensions\ExtensionRepository;
use Symfony\Component\HttpFoundation\Response;

/** Runs after the panel's own language middleware, which only knows accounts: visitors get theirs here, and pages their words. */
final class SpeakLanguage
{
    public function __construct(private readonly Catalog $catalog, private readonly Choice $choice, private readonly ExtensionRepository $extensions, private readonly ExtensionAssetPublisher $assets) {}

    public function handle(Request $request, Closure $next): Response
    {
        $user = $request->user();
        if (! $user instanceof User) {
            $code = $this->choice->visitor($request);
            app()->setLocale($code);
            // The page tells its scripts this value; it is the panel's default otherwise, and lasts for this request only.
            config(['app.locale' => $code]);
        }

        $words = $request->is('locales/locale.json');
        if ($words && $request->isMethod('GET') && ($answer = Locales::answer($request, app('translator')->getLoader())) !== null) {
            return $answer;
        }

        $response = $next($request);
        // The panel's own answer says "public" although a session cookie comes with it: only the browser that asked may keep it.
        if ($words && $response->headers->hasCacheControlDirective('public')) {
            $response->setPrivate();
        }
        if ($request->isMethod('GET') && str_contains((string) $response->headers->get('Content-Type'), 'text/html')) {
            rescue(fn () => $this->speak($response, $user instanceof User));
        }

        return $response;
    }

    private function speak(Response $response, bool $signedIn): void
    {
        $html = $response->getContent();
        $manifest = $this->extensions->enabled()->get('languages');
        if (! is_string($html) || $manifest === null || ! str_contains($html, 'window.SiteConfiguration')) {
            return;
        }

        $code = app()->getLocale();
        $state = ['language' => $code, 'languages' => array_map(fn (string $one): array => ['code' => $one, 'name' => $this->catalog->name($one)], $this->catalog->codes())];
        $head = '<script>window.langs='.json_encode($state, JSON_HEX_TAG | JSON_HEX_AMP | JSON_HEX_APOS | JSON_HEX_QUOT | JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR).'</script>';
        if ($this->catalog->has($code) && $this->catalog->needed($code)) {
            $head .= sprintf('<script src="/extensions/languages/words/%s-%s.js"></script><script src="%s"></script>', $code, $this->catalog->revision($code, $signedIn), e($this->assets->assetUrl($manifest, 'early.js')));
        }
        $html = preg_replace('/<head>/', '<head>'.addcslashes($head, '\\$'), $html, 1) ?? $html;
        if ($this->catalog->rightToLeft($code)) {
            $html = preg_replace('/<html /', '<html dir="rtl" ', $html, 1) ?? $html;
            // Behind every other style sheet.
            $html = preg_replace('/<\/head>/', sprintf('<link rel="stylesheet" href="%s"></head>', e($this->assets->assetUrl($manifest, 'rtl.css'))), $html, 1) ?? $html;
        }
        $response->setContent($html);
    }
}
