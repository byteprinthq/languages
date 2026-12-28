<?php

declare(strict_types=1);

namespace Languages;

use Illuminate\Auth\Events\Login;
use Illuminate\Cookie\Middleware\EncryptCookies;
use Illuminate\Mail\Events\MessageSending;
use Illuminate\Routing\Router;
use Illuminate\Support\Facades\Event;
use Illuminate\Support\Facades\File;
use Pterodactyl\Events\Extensions\ExtensionRemoving;
use Pterodactyl\Extensions\ExtensionProvider;

final class LanguagesProvider extends ExtensionProvider
{
    public function register(): void
    {
        $this->app->singleton(Catalog::class, fn ($app): Catalog => new Catalog($this->extensionPath('texts'), $this->extension->version, $this->settings()));
        $this->app->singleton(Choice::class);
    }

    public function boot(Router $router): void
    {
        Named::orStop($this->id(), $this->extensionPath());
        $this->loadExtensionTranslations();
        $this->loadExtensionMigrations();
        // Only for our own addresses: routes nobody asks for make every page of the panel slower.
        if (OwnRoutes::needed($this->id())) {
            $this->registerApiRoutes();
            $this->registerWebRoutes($this->extensionPath('routes', 'web.php'));
        }

        // The panel lists the folders of resources/lang as its languages; ours join them there.
        $this->app->extend('files', fn ($files): LanguageFolders => new LanguageFolders(fn (): array => $this->app->make(Catalog::class)->codes()));
        File::clearResolvedInstance('files');

        $this->app->extend('translator', function ($translator) {
            $loader = new Loader($translator->getLoader(), $this->app->make(Catalog::class));
            // The translator has no way to hand it another loader.
            (function () use ($loader): void {
                $this->loader = $loader;
            })->call($translator);

            return $translator;
        });

        // The browser writes them, so they are not encrypted.
        EncryptCookies::except([Choice::COOKIE, Choice::FRESH]);
        $router->pushMiddlewareToGroup('web', SpeakLanguage::class);
        Event::listen(Login::class, [Choice::class, 'signedIn']);
        Event::listen(MessageSending::class, [Mails::class, 'sending']);
        Event::listen(ExtensionRemoving::class, function (ExtensionRemoving $event): void {
            if ($event->manifest->id === $this->id()) {
                $this->app->make(Catalog::class)->leave();
            }
        });
    }
}
