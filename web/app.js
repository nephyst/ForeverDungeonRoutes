"use strict";

const WIDTH = 1002, HEIGHT = 668, TILE = 256;
const $ = (id) => document.getElementById(id);
const tileCache = new Map();
let data, dungeon, floorId, selected;

// Map tiles are Blizzard's BLP2 textures with DXT1 pixels, which browsers cannot show themselves.
function decodeTile(buffer) {
	const view = new DataView(buffer);
	if (view.getUint32(0, true) !== 0x32504c42 || view.getUint8(8) !== 2 || view.getUint8(10) !== 0) {
		throw new Error("unexpected texture format");
	}
	const width = view.getUint32(12, true), height = view.getUint32(16, true);
	let offset = view.getUint32(20, true);
	const image = new ImageData(width, height);
	const rgb = (c) => [(c >> 11) * 255 / 31, ((c >> 5) & 63) * 255 / 63, (c & 31) * 255 / 31];
	const mix = (a, b, wa, wb) => a.map((v, i) => (v * wa + b[i] * wb) / (wa + wb));
	for (let by = 0; by < height; by += 4) {
		for (let bx = 0; bx < width; bx += 4, offset += 8) {
			const c0 = view.getUint16(offset, true), c1 = view.getUint16(offset + 2, true);
			const bits = view.getUint32(offset + 4, true);
			const a = rgb(c0), b = rgb(c1);
			const colors = c0 > c1 ? [a, b, mix(a, b, 2, 1), mix(a, b, 1, 2)] : [a, b, mix(a, b, 1, 1), null];
			for (let i = 0; i < 16; i++) {
				const color = colors[(bits >>> (2 * i)) & 3];
				if (color) {
					image.data.set([...color, 255], ((by + (i >> 2)) * width + bx + (i & 3)) * 4);
				}
			}
		}
	}
	const canvas = document.createElement("canvas");
	canvas.width = width;
	canvas.height = height;
	canvas.getContext("2d").putImageData(image, 0, 0);
	return canvas;
}

function loadTile(id) {
	if (!tileCache.has(id)) {
		const tile = fetch(`tiles/${id}.blp`).then((response) => {
			if (!response.ok) throw new Error(`tile ${id}: ${response.status}`);
			return response.arrayBuffer();
		}).then(decodeTile);
		tile.catch(() => tileCache.delete(id));
		tileCache.set(id, tile);
	}
	return tileCache.get(id);
}

function drawMap() {
	const floor = data.floors[floorId] || {};
	const context = $("map").getContext("2d");
	const wanted = floorId;
	context.clearRect(0, 0, WIDTH, HEIGHT);
	$("status").textContent = floor.tiles || floor.minimap ? "" : "No map for this floor yet. The route is drawn on its own.";
	const failed = (error) => { $("status").textContent = `Map failed to load (${error.message}).`; };
	(floor.tiles || []).forEach((id, i) => {
		loadTile(id).then((tile) => {
			if (floorId === wanted) context.drawImage(tile, (i % 4) * TILE, Math.floor(i / 4) * TILE);
		}).catch(failed);
	});
	// Minimap pieces overlap, so they are drawn together once all are here, lower levels first.
	const pieces = [...(floor.minimap || [])].sort((a, b) => a[13] - b[13]);
	Promise.all(pieces.map((piece) => loadTile(piece[0]))).then((textures) => {
		if (floorId === wanted) pieces.forEach((piece, i) => drawPiece(context, textures[i], piece));
	}).catch(failed);
}

// A piece fills its box with a possibly turned part of its texture: the last values are the texture
// coordinates (0..1) found at the box's upper left, lower left, upper right and lower right corners.
function drawPiece(context, texture, [, x, y, width, height, ulx, uly, llx, lly, urx, ury]) {
	// From the box (0..1 across and down) to texture pixels...
	const toTexture = new DOMMatrix([
		(urx - ulx) * texture.width, (ury - uly) * texture.height,
		(llx - ulx) * texture.width, (lly - uly) * texture.height,
		ulx * texture.width, uly * texture.height,
	]);
	// ...turned around, and then onto the box's place on the map.
	const toMap = new DOMMatrix([width, 0, 0, height, x, y]).multiply(toTexture.inverse());
	context.save();
	context.beginPath();
	context.rect(x, y, width, height);
	context.clip();
	context.setTransform(toMap);
	context.drawImage(texture, 0, 0);
	context.restore();
}

const onFloor = (item, id) => item.floor === id || (item.alt || []).includes(id);

// Stops with their numbers: only the required bosses are numbered, in route order.
function numberedStops() {
	let boss = 0;
	return (dungeon.route?.stops || []).map((stop) => {
		const label = stop.kind === "boss" ? String(++boss) : stop.kind === "rare" ? "R" : "O";
		return { ...stop, label, title: stop.name || stop.kind, text: stop.note };
	});
}

function svg(name, attributes, parent) {
	const element = document.createElementNS("http://www.w3.org/2000/svg", name);
	for (const [key, value] of Object.entries(attributes)) element.setAttribute(key, value);
	parent.append(element);
	return element;
}

function addMarker(item, kind, label, title, onClick) {
	const group = svg("g", { class: `marker ${kind}`, transform: `translate(${item.x * WIDTH} ${item.y * HEIGHT})` }, $("overlay"));
	svg("circle", { r: 12 }, group);
	svg("text", {}, group).textContent = label;
	svg("title", {}, group).textContent = title;
	group.addEventListener("click", onClick);
	return group;
}

function drawOverlay() {
	const route = dungeon.route || { paths: [], notes: [], links: [] };
	$("overlay").replaceChildren();
	for (const path of route.paths.filter((p) => p.floor === floorId)) {
		const points = [];
		for (let i = 0; i + 1 < path.pts.length; i += 2) points.push(`${path.pts[i] * WIDTH},${path.pts[i + 1] * HEIGHT}`);
		for (const style of ["casing", path.kind === "main" ? "main" : "side"]) {
			svg("polyline", { class: style, points: points.join(" ") }, $("overlay"));
		}
	}
	for (const link of route.links.filter((l) => l.floor === floorId)) {
		// The addon labels a change "^" (up), "v" (down), "P" (portal) or with a letter that pairs its two ends.
		const [icon, way] = { "^": ["↑", "Up"], v: ["↓", "Down"], P: ["P", "Portal"] }[link.label] || [link.label || "»", "Way"];
		const title = `${way} to ${data.floors[link.to]?.name || "another floor"}`;
		addMarker(link, link.label === "^" || link.label === "v" ? "link arrow" : "link", icon, title, () => showFloor(link.to));
	}
	route.notes.forEach((note, i) => {
		if (onFloor(note, floorId)) addMarker(note, selected === `note${i}` ? "note selected" : "note", "!", note.text, () => select(`note${i}`));
	});
	numberedStops().forEach((stop, i) => {
		if (!onFloor(stop, floorId)) return;
		const kind = selected === `stop${i}` ? `${stop.kind} selected` : stop.kind;
		addMarker(stop, kind, stop.label, stop.title, () => select(`stop${i}`));
	});
}

function listItem(list, key, item, heading, text) {
	const button = document.createElement("button");
	button.dataset.key = key;
	button.append(heading);
	if (text) {
		const small = document.createElement("small");
		small.textContent = text;
		button.append(small);
	}
	button.addEventListener("click", () => {
		if (!onFloor(item, floorId)) showFloor(item.floor);
		select(key);
	});
	const li = document.createElement("li");
	li.append(button);
	list.append(li);
}

function select(key) {
	selected = key;
	drawOverlay();
	for (const button of document.querySelectorAll("aside button")) {
		const on = button.dataset.key === key;
		button.classList.toggle("selected", on);
		if (on) button.scrollIntoView({ block: "nearest" });
	}
}

function showFloor(id) {
	if (!dungeon.floors.includes(id)) return;
	floorId = id;
	for (const button of $("floors").children) button.setAttribute("aria-pressed", String(Number(button.dataset.floor) === id));
	resetZoom();
	drawMap();
	drawOverlay();
}

function showDungeon(key) {
	dungeon = data.dungeons.find((d) => d.key === key) || data.dungeons[0];
	selected = null;
	$("dungeon").value = dungeon.key;
	$("floors").replaceChildren(...dungeon.floors.map((id) => {
		const button = document.createElement("button");
		button.dataset.floor = id;
		button.textContent = data.floors[id]?.name || `Floor ${id}`;
		button.addEventListener("click", () => showFloor(id));
		return button;
	}));
	$("stops").replaceChildren();
	$("notes").replaceChildren();
	numberedStops().forEach((stop, i) => {
		const kind = stop.kind === "boss" ? `${stop.label}. ` : stop.kind === "rare" ? "Rare: " : "Optional: ";
		listItem($("stops"), `stop${i}`, stop, kind + stop.title, stop.text);
	});
	(dungeon.route?.notes || []).forEach((note, i) => listItem($("notes"), `note${i}`, note, "Note", note.text));
	$("source").textContent = dungeon.route?.source ? `Route source: ${dungeon.route.source}` : "No route yet.";
	// Start on the floor where the route starts.
	const start = dungeon.route?.paths.find((p) => p.kind === "main")?.floor;
	showFloor(dungeon.floors.includes(start) ? start : dungeon.floors[0]);
}

// Zoom and pan: wheel or two fingers to zoom, drag to move, double click to reset.
let zoom = 1, panX = 0, panY = 0, moved = 0;
const pointers = new Map();

function applyZoom() {
	const { clientWidth: w, clientHeight: h } = $("view");
	panX = Math.min(0, Math.max(w - w * zoom, panX));
	panY = Math.min(0, Math.max(h - h * zoom, panY));
	$("stage").style.transform = `translate(${panX}px, ${panY}px) scale(${zoom})`;
}

function resetZoom() {
	zoom = 1;
	panX = panY = 0;
	applyZoom();
}

function zoomAt(clientX, clientY, factor) {
	const box = $("view").getBoundingClientRect();
	const x = clientX - box.left, y = clientY - box.top;
	const next = Math.min(6, Math.max(1, zoom * factor));
	panX = x - (x - panX) * next / zoom;
	panY = y - (y - panY) * next / zoom;
	zoom = next;
	applyZoom();
}

const view = $("view");
view.addEventListener("wheel", (event) => {
	event.preventDefault();
	zoomAt(event.clientX, event.clientY, event.deltaY < 0 ? 1.2 : 1 / 1.2);
}, { passive: false });
view.addEventListener("pointerdown", (event) => {
	if (pointers.size === 0) moved = 0;
	pointers.set(event.pointerId, event);
});
window.addEventListener("pointermove", (event) => {
	const last = pointers.get(event.pointerId);
	if (!last) return;
	const other = [...pointers.values()].find((p) => p.pointerId !== event.pointerId);
	const dx = event.clientX - last.clientX, dy = event.clientY - last.clientY;
	moved += Math.abs(dx) + Math.abs(dy);
	pointers.set(event.pointerId, event);
	if (other) {
		const before = Math.hypot(last.clientX - other.clientX, last.clientY - other.clientY);
		const after = Math.hypot(event.clientX - other.clientX, event.clientY - other.clientY);
		if (before > 0) zoomAt((event.clientX + other.clientX) / 2, (event.clientY + other.clientY) / 2, after / before);
	} else {
		panX += dx;
		panY += dy;
		applyZoom();
	}
});
for (const type of ["pointerup", "pointercancel"]) {
	window.addEventListener(type, (event) => pointers.delete(event.pointerId));
}
// A drag that ends on a marker is not a click on it.
view.addEventListener("click", (event) => { if (moved > 6) event.stopPropagation(); }, true);
view.addEventListener("dblclick", resetZoom);
window.addEventListener("resize", applyZoom);

// The address keeps the dungeon, so a link can be sent to a friend.
$("dungeon").addEventListener("change", () => { location.hash = $("dungeon").value; });
window.addEventListener("hashchange", () => showDungeon(location.hash.slice(1)));

fetch("data.json").then((response) => {
	if (!response.ok) throw new Error(String(response.status));
	return response.json();
}).then((loaded) => {
	data = loaded;
	for (const [label, raid] of [["Dungeons", false], ["Raids", true]]) {
		const group = document.createElement("optgroup");
		group.label = label;
		for (const d of data.dungeons.filter((d) => Boolean(d.raid) === raid)) {
			const levels = d.levels ? ` (${d.levels.join("–")})` : "";
			group.append(new Option(d.name + levels, d.key));
		}
		$("dungeon").append(group);
	}
	showDungeon(location.hash.slice(1));
}).catch((error) => { $("status").textContent = `Could not load the routes (${error.message}).`; });
