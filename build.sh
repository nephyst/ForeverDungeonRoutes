#!/usr/bin/env bash
# Builds the site into _site/ from a checkout of github.com/Checkov23/ForeverDungeonRoutes.
# Usage: ./build.sh <path to that checkout>
set -euo pipefail

upstream=$(cd "$1" && pwd)
cd "$(dirname "$0")"

rm -rf _site
mkdir -p _site/tiles
cp web/* _site/
cp "$upstream/LICENSE" _site/UPSTREAM-LICENSE.txt
luajit build.lua "$upstream/ForeverDungeonRoutes" _site

while read -r id; do
	cp "$upstream/ForeverDungeonRoutes/tiles/$id.blp" _site/tiles/
done < _site/tiles.txt

# The minimap pictures are not part of the addon: fetch them by file id from wago.tools, once.
mkdir -p .cache/minimaps
while read -r id; do
	file=.cache/minimaps/$id.blp
	if [ ! -f "$file" ]; then
		curl -fsS --retry 3 --max-time 60 -A map-fetch -o "$file.part" "https://wago.tools/api/casc/$id"
		# Only a texture goes into the cache, never an error page.
		[ "$(head -c 4 "$file.part")" = BLP2 ] || { echo "minimap $id: not a texture" >&2; exit 1; }
		mv "$file.part" "$file"
	fi
	cp "$file" _site/tiles/
done < _site/minimaps.txt
rm _site/tiles.txt _site/minimaps.txt
