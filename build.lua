-- Turns the addon's data files into data.json, and lists the map tiles the site needs.
-- Usage: luajit build.lua <ForeverDungeonRoutes addon folder> <output folder>
local src, out = arg[1], arg[2]
assert(src and out, "usage: luajit build.lua <addon folder> <output folder>")

-- The data files are code from another repository: run them as text only, with nothing but pairs
-- and ipairs in reach.
local DR = { Rooms = {}, Floors = {} }
for _, name in ipairs({ "Dungeons", "Floors", "Pictures", "DefaultRoutes" }) do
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
local tiles = {}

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
			-- get no map here, and nothing from the addon's maps folder is ever copied.
			if floor.image then
				info.credit = floor.credit
			elseif floor.tiles then
				info.tiles = floor.tiles
				for _, tile in ipairs(floor.tiles) do
					assert(type(tile) == "number", "tile ids must be numbers")
					tiles[tile] = true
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

local ids = {}
for id in pairs(tiles) do
	ids[#ids + 1] = id
end
table.sort(ids)

assert(#data.dungeons > 0, "no dungeons found")
write("data.json", json(data))
write("tiles.txt", table.concat(ids, "\n") .. "\n")
print(#data.dungeons .. " dungeons, " .. #ids .. " map tiles")
