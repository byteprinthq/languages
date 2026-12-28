# Languages

Your whole Pterodactyl panel in seven languages: English, Arabic, German, French, Spanish, Russian and Simplified Chinese.

Made by [Zrzur](https://zrzur.com), part of [Bloxent](https://github.com/bloxent): extensions and a new look for Pterodactyl v2.

![A server in Arabic, read from right to left](art/page.webp)

## What you get

- **The panel itself, not just a menu.** The sign-in page, servers, account, admin area, error messages, dates, the activity log and
  the mails: about 2,300 texts per language, with the right plural forms.
- **Arabic from right to left.** The page, menus, arrows and bars are mirrored. Console, code, paths, addresses and numbers are not.
- **Everybody picks their own.** On the sign-in page and in the account. A choice made while signing in moves to the account.
- **Every text is yours.** Search any text in Admin, Languages, write your own, go back to ours with one press.
- **Files.** Export a language, give it to a translator, import it again. Only what differs from our texts is kept, so updates of ours
  still arrive.
- **More languages.** Add one with its two letters, fill it in, switch it on. You see how complete each language is.

What people wrote stays as it is: names of servers, files, schedules and notes, file contents and everything in the console.

## Every feature in pictures

### Choose what people see first

The language of the panel, what visitors see before they sign in, and which languages are offered. Accounts that never chose a language can be moved
to the one of the panel.

![The languages of the panel, each with a switch and its texts](art/page.webp)

### Add a language

Give its two letters. It starts empty: translate it here, or export the file, fill it in and import it.

![The dialog for a new language](art/add.webp)

### Read every text of a language

The English text stands beside the translation. Search, show only the missing or changed ones, export and import.

![The Arabic texts of the panel beside the English ones](art/texts.webp)

### Change a text

Press a line and write your own words.

![The dialog that changes the Arabic word for Restart](art/edit.webp)

### Choose your own language

Every account chooses its language on the account page. Mails use it too.

![The account page with the choice of language](art/mine.webp)

### Choose it before signing in

The sign-in page has a small menu for the language.

![The sign-in page with the language menu in the corner](art/signin.webp)

### The same panel in German

![The account page of an account that uses German](art/german.webp)

### In Arabic and on a phone

<img src="art/arabic.webp" width="66%" alt="The files of a server in Arabic, from right to left"> <img src="art/phone.webp" width="26%" alt="The account page in Arabic on a phone">

## Install

You need Pterodactyl v2.

**In the panel.** Download the `.pteroext` file of the [newest release](https://github.com/bloxent/languages/releases/latest). In the admin area open **Extensions**, press **Install**,
choose the file and tick **Enable after install**. For an update do the same with the newer file; the panel asks before it replaces the old one.

**With one press.** Our page [Bloxent](https://github.com/bloxent/bloxent#install) in the admin area lists all our extensions, installs and updates them, and goes back when
you do not like a version. You bring it into the panel once.

**With one line.** [blx](https://github.com/bloxent/bloxent) is our tool for the machine the panel runs on. It installs, updates and takes back:

    blx install https://github.com/bloxent/languages

Arabic turns the whole panel round, not only pages of this extension. Those styles (`src/rtl.css`, `src/early/mirror.ts`) only work in
languages written from right to left; in all others the panel looks as before.

## Settings

Admin, Languages:

| Setting | What it does |
|---|---|
| Language of the panel | For everybody who has not chosen one. If your panel reads its settings only from `.env`, set `APP_LOCALE` there. |
| Visitors who are not signed in | The language of their browser, or the language of the panel |
| Move them to … | For accounts that never chose a language themselves: they have what the panel gave them or an administrator set. It says how many and asks first, and Undo gives them back what they had. |
| Switch next to a language | Whether people can choose it |

## Rights

The admin page and all its addresses are for administrators only. Everybody can change the language of their own account, nobody that
of others.

## For authors of extensions

Your own pages: `useExtensionTranslation('ui')` and `resources/lang/<language>/ui.php`, as the panel describes it. Nothing else is needed.
What the panel shows about your extension has no place there, so Languages reads it from these files:

| What | File and key |
|---|---|
| Name in the menu | `ui.php`: `'menu' => 'Backups'`, or by screen id `'menu' => ['main' => 'Backups', 'admin' => 'Storage']` |
| Sentence in the list of extensions | `ui.php`: `'description' => 'Backups to another place.'` |
| Entries of the activity log | `resources/activity/<language>/activity.php`, nested like the panel's own file: `['server' => ['worlds' => ['copy' => 'Copied :world']]]` for the event `server:worlds.copy`. Add the folder in `boot()`: `if (($loader = $this->app->make('translator')->getLoader()) instanceof FileLoader) $loader->addPath($this->extensionPath('resources', 'activity'));`. That works without Languages too. |
| Anything else on the screen without a key | `panel.php`: `'English text' => 'translation'` |

Chinese may be called `zh-Hans`, `zh` or `zh-CN`.

## How it works

The panel has its texts in English in its own code. This extension changes no file of the panel. It puts a dictionary into the page, and
a small script replaces known texts before they are painted. It leaves inputs, editors, the console and names that people gave alone.

## Limits

- A text the list does not know stays English. New versions of the panel bring new texts; `node scripts/check.mjs` in this repository
  names them.
- A server or file whose name is exactly a word of the panel ("Files") keeps its name where it stands, while menus and buttons with that
  word are translated. The names come from the panel's data. An extension that shows a name in another way can put it into `<bdi>`, or
  mark it with `translate="no"`; otherwise it can be translated on screen. The name itself never changes.
- A sentence of another extension that only begins like one of the panel's stays whole, in English.
- Long choice lists you can type in are searched by their English words.
- Answers of the API to programs stay English, and so do messages for developers, for example why a package cannot be installed.
- Other extensions speak the languages they bring themselves. Pictures are not mirrored.
- Added languages show their two letters instead of a flag. Plural forms are written `{1|file|files}`, in the order zero, one, two, few,
  many, other, only those the language has.

## What leaves your panel

Nothing. Two cookies keep the choice in the browser: `langs_language` (a year) and `langs_fresh` (an hour, only on the sign-in page).

## Remove it

    blx remove languages

The panel speaks English again. Your own texts are deleted, so export them first. Accounts go back to English.

## Build it yourself

    blx dev

Texts are in `texts/`. `node scripts/check.mjs` checks them against the source of the panel (`PANEL_SOURCE=<folder>`), `node --test
tests/*.test.mjs` checks the search and what is changed in a page, `tests/panel.php` asks every address of a test panel and
`tests/loader.php` looks for the activity sentences of the extensions installed there.

## Made by Zrzur

This is part of [Bloxent](https://github.com/bloxent), a volunteer project by [Zrzur](https://zrzur.com), the open-source group chat for friends and communities.
Questions and wishes: the issues here, or the [Zrzur server](https://zrzur.cc/zrzur).

## Licence

[PolyForm Perimeter 1.0.0](LICENSE). Copyright (c) 2026 [Zrzur](https://zrzur.com). In plain words (the licence itself is what counts):

- You may use it for free, also on a panel you earn money with.
- You may read the code, change it for yourself, and send changes back.
- You may not sell it, sell a changed version, or offer something in its place, not even for free.
- The notice with our name stays in every copy.
- Parts that came from others keep their own licence. They are named in the file.

The source is open to read; it is not "open source" in the sense of the Open Source Initiative, because of the third point.

The line "Bloxent by Zrzur" has to stay visible. Where it is removed or hidden, the extensions of Bloxent stop until it is back. The panel, its servers and its files are not touched, and nothing is sent to us. Other changes to the code are allowed as the license says.
