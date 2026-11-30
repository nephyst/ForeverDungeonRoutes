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
rm _site/tiles.txt
