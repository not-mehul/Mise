<p align="center"><img src="assets/icon.png" width="96" height="96" alt=""></p>

<h1 align="center">Mise</h1>

<p align="center"><em>Recipes from anywhere, cooked one step at a time.</em></p>

<p align="center">
  Android 10+&nbsp;·&nbsp;<a href="https://github.com/not-mehul/Mise/releases/latest">Latest release</a>&nbsp;·&nbsp;MIT&nbsp;·&nbsp;Created by <strong>Mehul Sen</strong>
</p>

---

Mise is a cooking companion for Android. Share a recipe to it from Instagram, TikTok, YouTube, a website, a photo of a cookbook page or plain text. Check what it read and save it. Cook it one step at a time, plan the week, and turn it all into one grocery list. Recipes stay on your phone: there are no accounts and no server.

<p align="center">
  <img src="docs/screenshots/recipes.webp" width="200" alt="Your recipes: search, What can I cook, collections, sort and the recipe cards">
  <img src="docs/screenshots/recipe.webp" width="200" alt="A recipe page: Plan it, Groceries and Collections, servings and units, and Start cooking docked at the bottom">
  <img src="docs/screenshots/cooking-mode.webp" width="200" alt="Cooking mode: one step in large type, its timer running beside it and the ingredients it needs below">
  <img src="docs/screenshots/groceries-dawn.webp" width="200" alt="The grocery list in the light Dawn theme, grouped by aisle, with ticked items in the basket">
</p>

## Features

### Save a recipe from anywhere

- **Links.** Most recipe sites publish a structured recipe, which Mise reads field by field, picture included. For pages without one, it reads the page's main text instead.
- **Social posts.** Mise reads Instagram and TikTok captions, YouTube and Shorts descriptions, and Facebook, Threads and Pinterest link previews. Lines like "520 kcal | 45g P | 50g C | 12g F" become the recipe's macros.
- **Photos of a cookbook page** are read offline by on-device text recognition. Several photos become one recipe, and two-column pages are read column by column.
- **Pasted text, or typed by hand.** Mise finds the title, servings, times, tags, ingredients and method in English, Spanish, French or German, by headings or by the shape of each line.
- **The Mise text format.** Text in this format ([Recipes_Guide.md](Recipes_Guide.md)) fills in every field exactly. Sharing a recipe and exporting as Markdown write the same format, so a recipe pastes back in unchanged.
- **Recipe files**: a Mise backup, a Paprika export, or schema.org recipe JSON from Mealie and other apps.
- **Nothing is saved unseen.** Every import ends on a review screen. Lines Mise couldn't place wait under *Unsorted* for you to sort.

### Your recipes

- **Ingredients that understand themselves.** Each line is split into amount, unit, item and note. Recipes then **scale** to any number of servings and switch between **metric and US units**, including cups of flour to grams and oven temperatures.
- **An editor made for a phone.** Ingredients and steps are rows you can drag into order. Each step's times become timers.
- **Search, collections and sorting.** *What can I cook?* starts from what's in your kitchen. Hold a collection to rename or delete it.
- **Several photos per recipe**, sections in the method, nutrition per serving, and a cook log with ratings and notes.

### Plan the week

- **Four weeks ahead.** Put recipes on days, move a meal to another day, and send everything planned to the grocery list in one go.
- **Steps to start ahead** ("soak overnight", "marinate for at least 4 hours") show on the day. A reminder comes the evening before, or hours ahead.

### Cooking mode

- **One step per screen** in large type, after a *mise en place* page that lists everything to gather. Under each step are the ingredients it names, with their amounts. A setting can also write the amounts into the step itself.
- **Hands-free.** Move between steps with a swipe, a tap on the edge, the volume keys, or by saying "next", "back", "repeat", "timer", "ingredients" or "stop" in any of the four languages.
- **Timers from the steps.** Any duration in a step can be started as a timer. Several can run at once, and they ring like an alarm even with the phone locked or Mise closed.
- **Read each step aloud** and keep the screen on. If you leave, Mise picks up at the same step within four hours. On a tablet, the whole ingredient list sits beside the step.

### Groceries

- **One list, grouped by aisle** in shop order. The same item from two recipes becomes one line, with the quantities added up.
- **Ticked items drop into the basket**, out of the way, and count as what you have in. Cooking a recipe uses them up.
- **Pantry staples** like salt and oil are left unticked when you add a recipe, so they stay off the list unless you need them. Move an item to another aisle and Mise remembers where it goes.
- **Share** what's left as plain text, or keep it on a **home-screen widget**.

### Your data

- **Backups** are a single zip holding recipes, photos, collections, groceries, the plan and settings. Restoring merges with what's on the phone, and anything deleted stays deleted.
- **Sync through a folder** you choose, kept the same across phones with Syncthing, Drive or Nextcloud.
- **Send a recipe as a file**, photos included, for another phone with Mise to open.
- **Home-screen shortcuts** go straight to the list or a new recipe. **Links from the other apps** open a recipe (`mise://open?id=<recipe>`) or import a page (`mise://import?url=<page>`).
- **Four languages** (English, Spanish, French and German) and **Dusk and Dawn themes**.
- **A little delight.** Confetti when you finish cooking a recipe or tick off the last grocery, an idle bowl of soup to stir, and four easter eggs, counted in Settings. All of it respects reduced motion.

## Private by design

Recipes stay on your phone. Photos are read by the phone's own text recognition, and Mise uses the network only to fetch a page you share with it. There is no Mise server and no account.

## Install

Download the signed APK from the [latest release](https://github.com/not-mehul/Mise/releases/latest) and open it on your phone. Mise needs Android 10 or later. Each new release installs over the last one, and your recipes stay.

## The Dusk & Dawn apps

Mise is one of five apps by Mehul Sen that share a design system, [Editorial Dusk & Dawn](https://github.com/not-mehul/dusk-dawn). They also share a link scheme, so they can hand things to each other.

| App | What it is for |
|---|---|
| [Waymark](https://github.com/not-mehul/Waymark) | Your whole trip, offline: flights, stays, plans and costs on one timeline |
| [BookShelf](https://github.com/not-mehul/BookShelf) | Books, films, shows and the lines worth keeping |
| [Ledger](https://github.com/not-mehul/Ledger) | A record of cities, scored on what matters to you |
| [Rosetta](https://github.com/not-mehul/Rosetta) | A quiet library and reader for books, papers and notes |
| [Mise](https://github.com/not-mehul/Mise) | Recipes from anywhere, cooked one step at a time |

## Build from source

Mise is written in Svelte 5 and TypeScript, built with Vite, and stores data with Dexie, inside a Capacitor 8 Android app. You need Node 22.12 or later, and JDK 21 with Android Studio to build the app.

```sh
npm install
npm run dev          # http://localhost:5173, on a pretend phone (see docs/DEVELOPMENT.md)
npm run check        # design-system checks, lint, typecheck, unit tests
npm run test:e2e     # every screen at phone size, with accessibility checks
npm run android      # build, sync and open Android Studio
```

[docs/DEVELOPMENT.md](docs/DEVELOPMENT.md) covers how recipes are read, sync, the pretend phone, the tests and the project layout. [RELEASING.md](RELEASING.md) covers signing and releases.

## Credits

Mise is designed and built by **Mehul Sen** ([@not-mehul](https://github.com/not-mehul)).

- Text recognition: Google ML Kit, bundled in the app.
- Libraries: Dexie (Apache 2.0), fflate (MIT), Capacitor (MIT) and [Lucide](https://lucide.dev) icons (ISC).
- Type and design: Fraunces (SIL Open Font License), which also draws the icon's *M*, through [dusk-dawn](https://github.com/not-mehul/dusk-dawn).

## Licence

[MIT](LICENSE) © 2026 Mehul Sen.
