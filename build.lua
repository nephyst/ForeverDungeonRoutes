-- Turns the addon's data files into data.json, and lists the textures the site needs: the map tiles
-- (tiles.txt, shipped with the addon) and the game's minimap pictures (minimaps.txt, not shipped).
-- Usage: luajit build.lua <ForeverDungeonRoutes addon folder> <output folder>
local src, out = arg[1], arg[2]
assert(src and out, "usage: luajit build.lua <addon folder> <output folder>")

-- The data files are code from another repository: run them as text only, with nothing but pairs
-- and ipairs in reach.
local DR = { Rooms = {}, Floors = {} }
for _, name in ipairs({ "Dungeons", "Floors", "Pictures", "DefaultRoutes", "Minimaps" }) do
	local file = assert(io.open(src .. "/Data/" .. name .. ".lua", "rb"))
	local code = file:read("*a")
	file:close()
	assert(code:byte(1) ~= 27, name .. ".lua is bytecode")
	local chunk = assert(loadstring(code, "@" .. name .. ".lua"))
	setfenv(chunk, { pairs = pairs, ipairs = ipairs })
	chunk("ForeverDungeonRoutes", DR)
end

local function pick(from, keys)
	local to = {}
	for _, key in ipairs(keys) do
		to[key] = from[key]
	end
	return to
end

local function map(list, fn)
	local result = {}
	for i, value in ipairs(list or {}) do
		result[i] = fn(value)
	end
	return result
end

local function picker(keys)
	return function(value) return pick(value, keys) end
end

local data = { dungeons = {}, floors = {} }
local tiles, minimaps = {}, {}

local function want(set, id)
	assert(type(id) == "number" and id > 0 and id % 1 == 0, "texture ids must be whole numbers")
	set[id] = true
end

for _, dungeon in ipairs(DR.Dungeons) do
	local route = DR.DefaultRoutes[dungeon.key]
	local entry = pick(dungeon, { "key", "name", "raid", "levels", "floors" })
	if route then
		entry.route = {
			source = route.source,
			paths = map(route.paths, picker({ "kind", "floor", "pts", "title" })),
			stops = map(route.stops, picker({ "kind", "floor", "alt", "x", "y", "name", "note" })),
			notes = map(route.notes, picker({ "floor", "alt", "x", "y", "text" })),
			links = map(route.links, picker({ "floor", "x", "y", "to", "label" })),
		}
	end
	data.dungeons[#data.dungeons + 1] = entry

	for _, id in ipairs(dungeon.floors) do
		local floor = DR.Floors[id]
		if floor then
			local info = { name = floor.name }
			-- Floors with an image are Santiago Reyes's maps, which are not ours to publish: they
			-- show the game's minimap pictures instead (where the game has any), and nothing from the
			-- addon's maps folder is ever copied.
			if floor.tiles and not floor.image then
				info.tiles = floor.tiles
				for _, tile in ipairs(floor.tiles) do
					want(tiles, tile)
				end
			elseif DR.MinimapArt[id] then
				-- { file, x, y, width, height, 8 texture coordinates, draw level }
				info.minimap = DR.MinimapArt[id]
				for _, piece in ipairs(info.minimap) do
					assert(#piece == 14, "unexpected minimap piece")
					want(minimaps, piece[1])
				end
			end
			data.floors[tostring(id)] = info
		end
	end
end

local escapes = { ['"'] = '\\"', ["\\"] = "\\\\", ["\n"] = "\\n", ["\r"] = "\\r", ["\t"] = "\\t" }

-- Tables with a first element, and empty ones, are lists; the rest are objects.
local function json(value)
	local kind = type(value)
	if kind == "string" then
		return '"' .. value:gsub('[%c"\\]', function(c)
			return escapes[c] or string.format("\\u%04x", c:byte())
		end) .. '"'
	elseif kind == "number" or kind == "boolean" then
		return tostring(value)
	end
	assert(kind == "table", "cannot write a " .. kind)
	local parts = {}
	if value[1] ~= nil or next(value) == nil then
		for i, item in ipairs(value) do
			parts[i] = json(item)
		end
		return "[" .. table.concat(parts, ",") .. "]"
	end
	local keys = {}
	for key in pairs(value) do
		keys[#keys + 1] = key
	end
	table.sort(keys)
	for i, key in ipairs(keys) do
		parts[i] = json(tostring(key)) .. ":" .. json(value[key])
	end
	return "{" .. table.concat(parts, ",") .. "}"
end

local function write(name, text)
	local file = assert(io.open(out .. "/" .. name, "wb"))
	file:write(text)
	file:close()
end

local function writeIds(name, set)
	local ids = {}
	for id in pairs(set) do
		ids[#ids + 1] = id
	end
	table.sort(ids)
	-- binary mode, so the lines end in \n on Windows too
	write(name, table.concat(ids, "\n") .. "\n")
	return #ids
end

assert(#data.dungeons > 0, "no dungeons found")
write("data.json", json(data))
print(#data.dungeons .. " dungeons, " .. writeIds("tiles.txt", tiles) .. " map tiles, "
	.. writeIds("minimaps.txt", minimaps) .. " minimap pictures")
