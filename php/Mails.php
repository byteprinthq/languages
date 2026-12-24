<?php

declare(strict_types=1);

namespace Languages;

use DOMDocument;
use DOMXPath;
use Illuminate\Mail\Events\MessageSending;
use Pterodactyl\Models\User;

/** The panel writes its mails in English. Before one leaves, its known sentences are put into the language of who gets it. */
final class Mails
{
    public function __construct(private readonly Catalog $catalog) {}

    public function sending(MessageSending $event): void
    {
        rescue(function () use ($event): void {
            $message = $event->message;
            $to = $message->getTo();
            if (count($to) !== 1) {
                return;
            }
            $code = (string) (User::query()->where('email', (string) reset($to)->getAddress())->value('language') ?? config('app.locale'));
            if (! $this->catalog->has($code) || ! $this->catalog->needed($code)) {
                return;
            }
            $dictionary = new Dictionary($this->catalog->words($code, false)['texts']);
            $message->subject($dictionary->find((string) $message->getSubject()) ?? (string) $message->getSubject());
            if (is_string($message->getHtmlBody())) {
                $message->html($this->html($message->getHtmlBody(), $dictionary, $this->catalog->rightToLeft($code), $code));
            }
            // The panel sends the page itself as the plain part of some mails.
            if (is_string($message->getTextBody()) && str_starts_with(ltrim($message->getTextBody()), '<')) {
                $message->text($this->html($message->getTextBody(), $dictionary, $this->catalog->rightToLeft($code), $code));
            } elseif (is_string($message->getTextBody())) {
                $lines = preg_split('/(\R)/', $message->getTextBody(), -1, PREG_SPLIT_DELIM_CAPTURE) ?: [];
                $message->text(implode('', array_map(static fn (string $line): string => self::line($line, $dictionary), $lines)));
            }
        });
    }

    /** "# Hello alex!" and "Reset Password: https://…" are the ways the plain text marks a line. */
    private static function line(string $line, Dictionary $dictionary): string
    {
        if (preg_match('/^(\W*)(.*?)(: https?:\/\/\S+)?$/u', $line, $parts) && trim($parts[2]) !== '') {
            $found = $dictionary->find($parts[2]);

            return $found === null ? ($dictionary->find($line) ?? $line) : $parts[1].$found.($parts[3] ?? '');
        }

        return $line;
    }

    private function html(string $html, Dictionary $dictionary, bool $rightToLeft, string $code): string
    {
        $page = new DOMDocument;
        $before = libxml_use_internal_errors(true);
        $read = $page->loadHTML('<?xml encoding="UTF-8">'.$html, LIBXML_NONET);
        libxml_clear_errors();
        libxml_use_internal_errors($before);
        if (! $read) {
            return $html;
        }
        foreach (iterator_to_array($page->childNodes) as $node) {
            if ($node->nodeType === XML_PI_NODE) {
                $page->removeChild($node);
            }
        }
        $path = new DOMXPath($page);
        foreach ($path->query('//text()[not(ancestor::style or ancestor::script)]') ?: [] as $node) {
            // The footer goes on after a link: ". All rights reserved."
            $found = $dictionary->find(ltrim((string) $node->nodeValue, " \n\r\t."));
            if ($found !== null) {
                $start = preg_match('/^[\s.]+/u', (string) $node->nodeValue, $space) ? $space[0] : '';
                $end = preg_match('/\s+$/u', (string) $node->nodeValue, $space) ? $space[0] : '';
                $node->nodeValue = $start.$found.$end;
            }
        }
        $root = $page->documentElement;
        $root?->setAttribute('lang', $code);
        if ($rightToLeft) {
            $root?->setAttribute('dir', 'rtl');
            foreach ($path->query('//*[@style]') ?: [] as $element) {
                $element->setAttribute('style', (string) preg_replace('/text-align:\s*left/', 'text-align: right', $element->getAttribute('style')));
            }
        }

        return (string) $page->saveHTML();
    }
}
