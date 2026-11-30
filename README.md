# Forever Dungeon Routes, on the web

A small website showing the dungeon routes of the [Forever Dungeon Routes](https://github.com/Checkov23/ForeverDungeonRoutes)
addon for WoW: Forever, for use on a phone or second screen. An unofficial fan page.

GitHub Actions rebuilds it daily from the addon's repository. Nothing of the addon is stored here.

## Build it yourself

    git clone https://github.com/Checkov23/ForeverDungeonRoutes ../ForeverDungeonRoutes
    ./build.sh ../ForeverDungeonRoutes

Needs `luajit` and `curl`. The new dungeons show the game's minimap pictures, which the build
downloads from [wago.tools](https://wago.tools) and keeps in `.cache/`. The site lands in `_site/`; serve that folder with any web server (opening the
file directly does not work).

## Credits and rights

- Routes and tips: Checkov23, MIT license. See the addon's
  [credits](https://github.com/Checkov23/ForeverDungeonRoutes#credits).
- Map art and minimap pictures: Blizzard Entertainment. All rights stay with Blizzard.
- Maps of the new dungeons: Santiago Reyes, [Atlas de Azeroth: Forever](https://asguevara433.wixsite.com/srmaps).
  They are **not** included, and must not be added without Santiago Reyes's permission.
