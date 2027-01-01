/* Increment when changes to puzzle generation alter the meaning of a seed. */
var puzzleGeneratorVersion = 1;

/* Increment when the difficulty formula, route policy/count, or cutoffs change. */
var puzzleDifficultyVersion = 1;
var extremeDifficultyVersion = 6;

const difficultyLevels = ["easy", "medium", "hard"];
const pantheonLevels = ["all", ...difficultyLevels];

/* Handle ordinary link activation in-page, leaving browser gestures alone. */
function handleLinkClick(event, action) {
	if (event.defaultPrevented || event.button !== 0 || event.ctrlKey ||
	    event.metaKey || event.shiftKey || event.altKey)
		return;
	event.preventDefault();
	action();
}

/* Row identities belong to the artwork, not to puzzle row/value indices. */
const symbolRows = {
	numbers: { group: "Classic", name: "Numbers", symbols: ["1", "2", "3", "4", "5", "6"] },
	letters: { group: "Classic", name: "Letters", symbols: ["A", "B", "C", "D", "E", "F"] },
	roman: { group: "Classic", name: "Roman numerals", symbols: ["I", "II", "III", "IV", "V", "VI"] },
	dice: { group: "Classic", name: "Dice", symbols: ["⚀", "⚁", "⚂", "⚃", "⚄", "⚅"] },
	shapes: { group: "Classic", name: "Shapes", symbols: ["△", "▽", "□", "◇", "⬠", "○"] },
	math: { group: "Classic", name: "Mathematics", symbols: ["+", "−", "÷", "x", "=", "√"] },
	greek: { group: "More symbols", name: "Greek letters", symbols: ["α", "δ", "θ", "λ", "π", "ψ"] },
	lowercase: { group: "More symbols", name: "Lowercase letters", symbols: ["k", "n", "r", "s", "t", "z"] },
	arrows: { group: "More symbols", name: "Arrows", symbols: ["↖", "↑", "↗", "↙", "↓", "↘"] },
	chess: { group: "More symbols", name: "Chess pieces", symbols: ["♟", "♞", "♝", "♜", "♛", "♚"] },
	sky: { group: "More symbols", name: "Sky", symbols: ["☀", "☽", "☁", "⚡", "❄", "🌬"] },
	egyptian: { group: "More symbols", name: "Hieroglyphs", symbols: ["𓋹", "𓂀", "𓆣", "𓅓", "𓆗", "𓀠"] },
	halloween: {
		group: "Seasonal",
		name: "Halloween",
		symbols: [
			["ghost", "Ghost"],
			["bat", "Bat"],
			["witch", "Witch"],
			["candy", "Candy corn"],
			["skull", "Skull"],
			["pumpkin", "Jack-o’-lantern"],
		].map(([name, label]) => ({
			label: label, src: "images/tiles/halloween/" + name + ".svg",
		})),
	},
	thanksgiving: {
		group: "Seasonal",
		name: "Thanksgiving",
		symbols: [
			["turkey", "Turkey"],
			["cornucopia", "Cornucopia"],
			["hat", "Pilgrim hat"],
			["cranberry", "Cranberry sauce"],
			["leaf", "Maple leaf"],
			["pie", "Pumpkin pie"],
		].map(([name, label]) => ({
			label: label, src: "images/tiles/thanksgiving/" + name + ".svg",
		})),
	},
	christmasWinter: {
		group: "Seasonal",
		name: "Winter Approaches",
		symbols: [
			["snowman", "Snowman"],
			["holly", "Holly"],
			["snowflake", "Snowflake"],
			["wreath", "Wreath"],
			["snowglobe", "Snow globe"],
			["nutcracker", "Nutcracker"],
		].map(([name, label]) => ({
			label: label, src: "images/tiles/christmas/" + name + ".svg",
		})),
	},
	christmasTree: {
		group: "Seasonal",
		name: "Trimming the tree",
		symbols: [
			["tree", "Christmas tree"],
			["lights", "Christmas lights"],
			["ornament", "Ornament"],
			["candle", "Candle"],
			["bell", "Bell"],
			["angel", "Angel"],
		].map(([name, label]) => ({
			label: label, src: "images/tiles/christmas/" + name + ".svg",
		})),
	},
	christmasTreats: {
		group: "Seasonal",
		name: "Christmas treats",
		hidden: true,
		symbols: [
			["cookie", "Sugar cookie"],
			["gingerbread", "Gingerbread person"],
			["milk", "Milk"],
			["candy-cane", "Candy cane"],
			["gift", "Gift"],
			["stocking", "Stocking"],
		].map(([name, label]) => ({
			label: label, src: "images/tiles/christmas/" + name + ".svg",
		})),
	},
	christmasSanta: {
		group: "Seasonal",
		name: "Santa’s visit",
		hidden: true,
		symbols: [
			["elf", "Elf shoes"],
			["reindeer", "Reindeer"],
			["sleigh", "Sleigh"],
			["santa", "Santa"],
			["chimney", "Chimney"],
			["mogwai", "Mogwai"],
		].map(([name, label]) => ({
			label: label, src: "images/tiles/christmas/" + name + ".svg",
		})),
	},
};

var defaultSymbols = ["numbers", "letters", "roman", "dice", "shapes", "math"]
	.map(row => symbolRows[row].symbols);

var tileSets = {
	automatic: {
		name: "Automatic",
		description: "Classic symbols, plus seasonal inspiration.",
		seasonal: true,
		tiles: defaultSymbols,
	},
	classic: {
		name: "Classic",
		description: "Play as the ancients once did.",
		seasonal: false,
		tiles: defaultSymbols,
	},
};

/* Null entries leave the user's symbols alone, regardless of their artwork. */
const seasonalMasks = {
	halloween: [null, null, null, symbolRows.halloween.symbols, null, null]
		.map(row => row || Array(6).fill(null)),
	thanksgiving: [null, null, null, symbolRows.thanksgiving.symbols, null, null]
		.map(row => row || Array(6).fill(null)),
	christmasWinter: [null, null, null, symbolRows.christmasWinter.symbols, null, null]
		.map(row => row || Array(6).fill(null)),
	christmasTree: [null, null, null, symbolRows.christmasTree.symbols, null, null]
		.map(row => row || Array(6).fill(null)),
	christmasTreats: [null, null, null, symbolRows.christmasTreats.symbols, null, null]
		.map(row => row || Array(6).fill(null)),
	christmasSanta: [null, null, null, symbolRows.christmasSanta.symbols, null, null]
		.map(row => row || Array(6).fill(null)),
};

/* Christmas Day keeps the final row, with one overnight transformation. */
const christmasDayMask = seasonalMasks.christmasSanta.map((row, family) =>
	row.map((symbol, value) => family == 3 && value == 5 ? {
		label: "Gremlin", src: "images/tiles/christmas/gremlin.svg",
	} : symbol));

function applySymbolMask(base, mask) {
	if (!mask)
		return base;
	return base.map((row, family) => {
		const replacements = mask[family];
		if (!replacements?.some(symbol => symbol != null))
			return row;
		return row.map((symbol, value) => replacements[value] ?? symbol);
	});
}

const symbolColors = [
	"#8eb9d8", "#91c39a", "#bea4d1", "#d8bb76", "#d69aa1", "#86c3bb",
];

function defaultSymbolConfig(preset = "classic") {
	return {
		version: 1,
		seasonal: !!tileSets[preset].seasonal,
		rows: tileSets[preset].tiles.map((tiles, row) => ({
			set: Object.keys(symbolRows).find(set => symbolRows[set].symbols === tiles),
			color: symbolColors[row],
		})),
	};
}

/* Stored configurations are data, never markup or arbitrary image URLs. */
function validateSymbolConfig(config) {
	if (!config || config.version !== 1 || !Array.isArray(config.rows) || config.rows.length != 6)
		return null;
	if (config.seasonal !== undefined && typeof config.seasonal != "boolean")
		return null;
	const rows = [];
	for (const row of config.rows) {
		/* Accept the single color from the earlier two-picker draft, too. */
		const color = row?.color ?? row?.text;
		if (!row || typeof row.set != "string" || !Object.hasOwn(symbolRows, row.set) ||
		    typeof color != "string" || !/^#[0-9a-f]{6}$/i.test(color))
			return null;
		rows.push({ set: row.set, color: color.toLowerCase() });
	}
	return { version: 1, seasonal: config.seasonal ?? false, rows };
}

function readSymbolSets() {
	const sets = Object.create(null);
	try {
		const saved = JSON.parse(localStorage.getItem("customSymbols"));
		if (saved?.version === 2 && Array.isArray(saved.sets)) {
			for (const entry of saved.sets) {
				const config = validateSymbolConfig(entry?.config);
				if (typeof entry?.name == "string" && entry.name.trim() && config)
					sets[entry.name.trim()] = config;
			}
		} else {
			const config = validateSymbolConfig(saved);
			if (config)
				sets.Custom = config;
		}
	} catch (e) {
		/* A broken preference must not prevent starting a game. */
	}
	return sets;
}

/* Reveal one non-null entry per calendar day, finishing on the holiday. */
function seasonalMaskForHoliday(date, month, day, holiday) {
	let changes = 0;
	for (const row of holiday)
		for (const symbol of row)
			if (symbol != null)
				changes++;

	/* Compare local calendar dates without counting daylight-saving hours. */
	const today = Date.UTC(date.getFullYear(), date.getMonth(), date.getDate());
	const end = Date.UTC(date.getFullYear(), month - 1, day);
	let revealed = changes - (end - today) / 86400000;
	if (end < today || revealed <= 0)
		return null;

	return holiday.map(row => row.map(symbol =>
		symbol != null && revealed-- > 0 ? symbol : null));
}

function seasonalMaskForDate(date = new Date()) {
	if (date.getMonth() == 11 && date.getDate() == 25)
		return christmasDayMask;

	/* The fourth Thursday is the first Thursday on or after November 22. */
	const november22 = new Date(date.getFullYear(), 10, 22);
	const thanksgiving = 22 + (4 - november22.getDay() + 7) % 7;
	return seasonalMaskForHoliday(date, 10, 31, seasonalMasks.halloween) ||
		seasonalMaskForHoliday(date, 11, thanksgiving, seasonalMasks.thanksgiving) ||
		/* Start the same row fresh for each six-day December reveal. */
		seasonalMaskForHoliday(date, 12, 6, seasonalMasks.christmasWinter) ||
		seasonalMaskForHoliday(date, 12, 12, seasonalMasks.christmasTree) ||
		seasonalMaskForHoliday(date, 12, 18, seasonalMasks.christmasTreats) ||
		seasonalMaskForHoliday(date, 12, 24, seasonalMasks.christmasSanta);
}

function symbolsForDate(date = new Date(), base = defaultSymbols) {
	return applySymbolMask(base, seasonalMaskForDate(date));
}

function tileSymbolLabel(symbol) {
	return typeof symbol == "string" ? symbol : symbol.label;
}

function renderTileSymbol(elem, symbol) {
	if (typeof symbol == "string") {
		elem.textContent = symbol;
		return;
	}
	var image = document.createElement("img");
	image.className = "tile-image";
	image.src = symbol.src;
	image.alt = symbol.label;
	image.draggable = false;
	elem.replaceChildren(image);
}

var clueArrow = '<span aria-hidden="true">↔</span>';

var extremeStartMessage = "The clues grow scarce. Steel your mind.";

var startMessages = [
	"The ancient puzzle awaits. Let reason be your guide.",
	"The signs are set. The search for truth begins.",
	"The pattern lies hidden. Reveal that which is concealed.",
	"The oracle is silent. Only reason may uncover the truth.",
	"The pieces are before you. Their true order remains veiled.",
	"The mystery is set. Uncover the hidden order.",
	"The veil is drawn. Let the work of deduction begin.",
	"The pattern is broken. Restore the order that lies beneath.",
	"Truth is hidden among the signs. Seek it well.",
];

var falsePlacementMessages = [
	"You have mistaken falsehood for truth. The wisdom of the ancients eludes you.",
	"You have crowned a false answer as truth. The ancients turn away.",
	"You have embraced an illusion as truth. The oracle falls silent.",
	"Your judgment has fixed upon the false. The ancients are unconvinced.",
	"You have chosen the path of error. Wisdom recedes from your grasp.",
	"You have drawn certainty from deceiving signs. The lesson is lost.",
	"Your conclusion does not follow. The philosophers dismiss your proof.",
];

var falseEliminationMessages = [
	"You have cast aside a truth not yet understood. The wisdom of the ancients eludes you.",
	"You have banished a truth from consideration. The ancients turn away.",
	"You have rejected a truth before its hour. The oracle falls silent.",
	"Your judgment has condemned the possible. The ancients are unconvinced.",
	"You have closed a path that led to truth. Wisdom recedes from your grasp.",
	"You have severed a thread that belonged in the pattern. The Fates turn away.",
	"You have excluded what reason still permits. The philosophers dismiss your proof.",
];

function practiceMistakeMessage(discard, clues) {
	if (clues && clues.length)
		return discard ?
			"Removing that possibility contradicts a clue." :
			"That placement contradicts a clue.";
	return discard ?
		"That possibility cannot be discarded." :
		"That placement leads to a contradiction.";
}

var winMessages = [
	"The pattern is revealed. The wisdom of the ancients is yours.",
	"Every sign has found its place. The secrets of the ancients stand revealed.",
	"You have restored the hidden order. The ancients acknowledge your wisdom.",
	"The veil is lifted. What was concealed is now understood.",
	"The final truth falls into place. The oracle speaks your name.",
	"You have mastered the logic of the ancients. The mystery is no more.",
	"The design is complete. Knowledge emerges from the shadows.",
	"All false paths are closed. The one true order remains.",
];

// Each stage has the same number of messages; matching indices form a sequence.
var milestoneMessages = [
	[
		"The first signs align. A hidden order begins to emerge.",
		"The scattered signs begin to speak.",
		"The first seal is broken. The mystery stirs.",
		"The seeds of wisdom take root in hard and stony soil.",
		"The ancients begin to whisper of your deeds.",
		"You have left the shadows, but the light lies still far ahead.",
	],
	[
		"The pattern takes shape. The wisdom of the ancients draws near.",
		"Half of the ancient design stands revealed.",
		"Order rises from uncertainty. The path grows clearer.",
		"The tree of wisdom grows greater.",
		"The whispers of the ancients swell as your journey continues.",
		"Your journey is half done; alea iacta est.",
	],
	[
		"The veil grows thin. Only the final secrets remain.",
		"The final veil trembles. Truth lies close at hand.",
		"Nearly every sign has found its place. The answer awaits.",
		"The branches of the great tree whisper softly in the wind.",
		"The whispers reach a crescendo as you begin the final ascent.",
		"Your journey draws towards its close. Make haste.",
	],
];

var milestoneThresholds = [9, 18, 27];

var puzzleRandom = Math.random;

function randomSeed() {
	if (typeof crypto != "undefined" && crypto.getRandomValues) {
		var value = new Uint32Array(1);
		crypto.getRandomValues(value);
		return value[0];
	}
	return Math.floor(Math.random() * 0x100000000);
}

function seedRandom(seed) {
	var state = seed >>> 0;
	return function() {
		state = (Math.imul(1664525, state) + 1013904223) >>> 0;
		return state / 0x100000000;
	};
}

function formatSeed(seed) {
	return seed.toString(16).padStart(8, "0");
}

function dailyDate(date = new Date()) {
	return String(date.getFullYear()).padStart(4, "0") +
		String(date.getMonth() + 1).padStart(2, "0") +
		String(date.getDate()).padStart(2, "0");
}

function validDailyDate(date) {
	if (typeof date != "string" || !/^[0-9]{8}$/.test(date) ||
	    date < "20260801" || date > dailyDate())
		return false;
	var parsed = new Date(Number(date.slice(0, 4)),
		Number(date.slice(4, 6)) - 1, Number(date.slice(6)));
	return dailyDate(parsed) === date;
}

function dailyDateLabel(date) {
	return date.slice(0, 4) + "-" + date.slice(4, 6) + "-" + date.slice(6);
}

function renderDailyTitle(heading, date, selectDate, direction = 0) {
	var day = Number(date.slice(6));
	var suffix = day >= 11 && day <= 13 ? "th" :
		({ 1: "st", 2: "nd", 3: "rd" }[day % 10] || "th");
	var month = new Date(Number(date.slice(0, 4)),
		Number(date.slice(4, 6)) - 1, day).toLocaleString("en-US", { month: "long" });
	var label = document.createElement("span");
	label.className = "daily-date";
	var text = document.createElement("button");
	text.type = "button";
	text.className = "daily-date-link";
	text.title = "Choose another day's puzzle";
	text.textContent = month + " " + day + suffix + ", " + date.slice(0, 4);
	label.appendChild(text);
	var input = document.createElement("input");
	input.type = "date";
	input.value = dailyDateLabel(date);
	input.min = "2026-08-01";
	input.max = dailyDateLabel(dailyDate());
	input.setAttribute("aria-label", "Choose a daily puzzle date");
	input.title = "Choose another day's puzzle";
	input.onchange = function() {
		if (input.validity.valid && input.value)
			return selectDate(input.value.replaceAll("-", ""));
	};
	if (typeof input.showPicker == "function") {
		input.tabIndex = -1;
		input.setAttribute("aria-hidden", "true");
		text.onclick = () => input.showPicker();
	} else {
		label.classList.add("daily-date-fallback");
	}
	label.appendChild(input);
	for (var step of [-1, 1]) {
		var adjacent = dailyDate(new Date(Number(date.slice(0, 4)),
			Number(date.slice(4, 6)) - 1, day + step, 12));
		var arrow = document.createElement("button");
		arrow.type = "button";
		arrow.className = "daily-date-arrow " + (step < 0 ? "daily-previous" : "daily-next");
		arrow.setAttribute("aria-label", step < 0 ? "Previous day's puzzle" : "Next day's puzzle");
		arrow.title = step < 0 ? "Previous day" : "Next day";
		arrow.disabled = !validDailyDate(adjacent);
		arrow.innerHTML = '<svg viewBox="0 0 12 20" aria-hidden="true" focusable="false">' +
			'<path d="M9 3L3 10l6 7"/></svg>';
		arrow.onclick = ((value, movement) => () => selectDate(value, movement))(adjacent, step);
		if (step < 0)
			label.insertBefore(arrow, text);
		else
			label.appendChild(arrow);
	}
	heading.textContent = "";
	heading.appendChild(label);
	if (direction && typeof text.animate == "function" &&
	    !(typeof matchMedia == "function" && matchMedia("(prefers-reduced-motion: reduce)").matches))
		text.animate([
			{ transform: "translateX(" + direction * 0.7 + "em)", opacity: 0 },
			{ transform: "translateX(0)", opacity: 1 },
		], { duration: 240, easing: "ease-out" });
}

/* Undocumented debugging override: #today=YYYY-MM-DD. */
var debugDateActive = false;
function loadURLDate(url) {
	const today = new URLSearchParams(new URL(url).hash.slice(1)).get("today");
	if (!today || !/^\d{4}-\d{2}-\d{2}$/.test(today))
		return;
	const NativeDate = window.Date;
	const start = new NativeDate();
	const shifted = new NativeDate(start.getTime());
	const [year, month, day] = today.split("-").map(Number);
	shifted.setFullYear(year, month - 1, day);
	if (shifted.getFullYear() !== year || shifted.getMonth() !== month - 1 ||
	    shifted.getDate() !== day)
		return;
	const offset = shifted.getTime() - start.getTime();
	/* Keep elapsed time ticking, and leave explicitly supplied dates alone. */
	function DebugDate(...args) {
		if (!new.target)
			return new NativeDate(DebugDate.now()).toString();
		return Reflect.construct(NativeDate,
			args.length ? args : [DebugDate.now()], new.target);
	}
	Object.setPrototypeOf(DebugDate, NativeDate);
	DebugDate.prototype = NativeDate.prototype;
	DebugDate.now = () => NativeDate.now() + offset;
	window.Date = DebugDate;
	debugDateActive = true;
}

function parseSeed(seed) {
	if (typeof seed == "number")
		return Number.isInteger(seed) && seed >= 0 && seed <= 0xffffffff ?
			seed : null;
	if (typeof seed != "string" || !/^[0-9a-f]{1,8}$/i.test(seed))
		return null;
	return parseInt(seed, 16);
}

function withPuzzleRandom(seed, callback) {
	var oldRandom = puzzleRandom;
	puzzleRandom = seedRandom(seed);
	try {
		return callback();
	} finally {
		puzzleRandom = oldRandom;
	}
}

document.addEventListener('contextmenu', function(ev) {
	if (ev.target && ev.target.closest &&
	    ev.target.closest(".modal, input, textarea, [contenteditable=true]"))
		return;
	ev.preventDefault();
});

/* Track programmatic scrolling without selecting pages passed on the way.
 * Rendering and page selection remain the responsibility of each view.
 */
function NativeScroll(viewport) {
	this.target = null;
	this.cancel = function() {
		this.target = null;
	};
	this.canAnimate = function() {
		return !!viewport.scrollTo && !matchMedia("(prefers-reduced-motion: reduce)").matches;
	};
	this.to = function(left) {
		if (this.canAnimate()) {
			this.target = Math.abs(viewport.scrollLeft - left) > 2 ? left : null;
			viewport.scrollTo({ left: left, behavior: "smooth" });
		} else {
			this.cancel();
			viewport.scrollLeft = left;
		}
	};
	this.settled = function() {
		/* clientWidth rounds fractional page widths to whole pixels. */
		if (this.target != null && Math.abs(viewport.scrollLeft - this.target) > 2)
			return false;
		this.cancel();
		return true;
	};
	/* Direct manipulation takes over from a pending button-driven scroll. */
	for (var event of ["pointerdown", "wheel"])
		viewport.addEventListener(event, () => this.cancel(), { passive: true });
}

function initializeHistoryTable(table) {
	var columns = document.createElement("colgroup");
	var heading = document.createElement("thead");
	heading.className = "history-column-labels";
	var row = document.createElement("tr");
	for (var label of ["Date", "Result", "Time", "Seed", "Difficulty"]) {
		columns.appendChild(document.createElement("col"));
		var cell = document.createElement("th");
		cell.setAttribute("scope", "col");
		cell.textContent = label;
		row.appendChild(cell);
	}
	heading.appendChild(row);
	table.appendChild(columns);
	table.appendChild(heading);
	table.appendChild(document.createElement("tbody"));
}

/* Read a preference, using the fallback's type. */
function readOption(name, fallback) {
	try {
		var stored = localStorage.getItem(name);
		if (stored !== null)
			return typeof fallback == "boolean" ?
				stored == "true" : typeof fallback == "string" ? stored : Number(stored);
	} catch (e) {
		/* Storage may be unavailable for local files. */
	}
	return fallback;
}

function setDialogOpen(dialog, open) {
	dialog.hidden = !open;
	if (open && !dialog.open)
		dialog.showModal();
	else if (!open)
		dialog.close();
}

function initializeDialog(dialog, close) {
	dialog.addEventListener("cancel", function(event) {
		/* Cancelling a file picker also bubbles up to its dialog. */
		if (event.target !== dialog)
			return;
		/* Keep timer and navigation cleanup on the application's close path. */
		event.preventDefault();
		close();
	});
	dialog.addEventListener("click", function(event) {
		if (event.target != dialog)
			return;
		var rect = dialog.getBoundingClientRect();
		if (event.clientX < rect.left || event.clientX >= rect.right ||
		    event.clientY < rect.top || event.clientY >= rect.bottom)
			close();
	});
}

/* Fit portrait clues into the space left by the board and controls. */
function initializePortraitClueLayout() {
	if (typeof ResizeObserver == "undefined")
		return;
	var body = document.body;
	var footer = document.querySelector("#application-footer");
	var board = document.querySelector("#board-container");
	var portrait = window.matchMedia("(orientation: portrait)");
	function fit() {
		if (portrait.matches)
			body.style.setProperty("--portrait-board-width", board.getBoundingClientRect().width + "px");
		else
			body.style.removeProperty("--portrait-board-width");
		if (!portrait.matches || !body.matches(".game-started")) {
			body.style.removeProperty("--portrait-clue-scale");
			return;
		}
		var style = getComputedStyle(body);
		var scale = parseFloat(style.getPropertyValue("--portrait-clue-scale"));
		var tracks = style.gridTemplateRows.split(" ").map(parseFloat);
		var clueHeight = (tracks[3] + tracks[4]) / scale;
		var bottom = Math.min(body.getBoundingClientRect().bottom,
			document.documentElement.clientHeight) - parseFloat(style.paddingBottom);
		var spare = bottom - footer.getBoundingClientRect().bottom;
		/* Recover the unscaled height without briefly expanding the clues.
		 * Leave a pixel for grid-track rounding when space is tight. */
		var next = Math.max(0.01, Math.min(1, scale + (spare - 1) / clueHeight));
		if (Math.abs(next - scale) > 0.00001)
			body.style.setProperty("--portrait-clue-scale", next);
	}
	/* Observe only sizes that do not depend on the clue scale, so fitting
	 * the clue tracks does not feed back into the observer. */
	var resize = new ResizeObserver(fit);
	for (var element of document.querySelectorAll(
		"body, #message, #board-container, #game-tools, " +
		"#game-panel, #application-footer"))
		resize.observe(element);
	new MutationObserver(fit).observe(body, { attributes: true, attributeFilter: ["class"] });
	window.addEventListener("resize", fit);
	fit();
}

/* The tentative board has no DOM or timers. Both solo play and the
 * multiplayer host use this model; the host can maintain branches it is
 * not itself viewing. */
class SupposeModel {
	constructor(puzzle, state = null) {
		this.rows = puzzle.rows;
		this.clues = puzzle.clues;
		this.autoDismissClues = puzzle.autoDismissClues;
		this.suppose = state;
		this.sound = null;
	}

	serialize() {
		return JSON.parse(JSON.stringify(this.suppose, (key, value) =>
			["displayed", "pending"].includes(key) ? undefined : value));
	}

	positionInfo() {
		const state = this.suppose;
		const preceding = state.position ? state.history[state.position - 1] : state.parent;
		return {
			label: state.history[state.position].label,
			previousConflicts: preceding?.sharedConflictMessages || {},
			nested: !!state.parent,
		};
	}

	snapshot() {
		const state = this.suppose;
		const fields = ["base", "domains", "assumption", "sharedConflicts",
			"sharedConflictMessages", "conflictDomains", "conflictTiles", "dismissed",
			"message", "prefix", "position"];
		return JSON.parse(JSON.stringify({
			...Object.fromEntries(fields.map(key => [key, state[key]])),
			...this.positionInfo(),
		}));
	}

	enter() {
		var parent = this.suppose;
		var base = parent ? parent.base : domainsFromSlots(this);
		this.suppose = { base, parent,
			prefix: parent ? parent.history[parent.position].label + "." : "",
			domains: copyDomains(parent ? parent.domains : base), assumption: null,
			sharedConflicts: parent ? parent.sharedConflicts.slice() : [],
			sharedConflictMessages: { ...parent?.sharedConflictMessages },
			conflictDomains: [],
			conflictTiles: parent ? copyDomains(parent.conflictTiles) : base.map(row => row.map(() => 0)),
			displayed: parent?.displayed,
			dismissed: parent ? parent.dismissed.slice() : [],
			history: [], position: -1, message: null };
		this.saveSupposeStep();
	}

	applySupposeAction(slot, symbol, action) {
		var row = this.rows.indexOf(slot.row), column = slot.row.slots.indexOf(slot);
		var domains = this.suppose.domains, bit = 1 << column;
		if (!(domains[row][symbol] & bit) || domains[row][symbol] === bit)
			return;
		var discard = action == "remove";
		var first = !this.suppose.assumption;
		if (first)
			this.suppose.assumption = { row, column, symbol, discard };
		this.suppose.message = this.supposeMoveMessage({ row, column, symbol, discard }, first);
		var before = domains[row].slice();
		applyPencilMark(domains[row], { slot, value: symbol, discard });
		propagatePencilRow(domains[row]);
		var placed = domains[row].some((bits, v) => bits && !(bits & (bits - 1)) &&
			bits != before[v]);
		this.sound = placed ? "place" : "discard";
		this.dismissSupposeClues();
		this.saveSupposeStep({ row, column, symbol, discard });
	}

	toggleSupposeClue(clue) {
		var index = this.clues.indexOf(clue), dismissed = this.suppose.dismissed;
		if (dismissed.includes(index))
			this.suppose.dismissed = dismissed.filter(i => i !== index);
		else {
			dismissed.push(index);
			this.sound = "clue";
		}
		/* Clue bookkeeping belongs to this position, not a new proof step. */
		this.suppose.history[this.suppose.position].dismissed = this.suppose.dismissed.slice();
	}

	moveSuppose(offset) {
		var state = this.suppose;
		var position = Math.max(0, Math.min(state.history.length - 1, state.position + offset));
		if (position == state.position)
			return;
		var step = state.history[position];
		Object.assign(state, { position, domains: copyDomains(step.domains),
			sharedConflicts: step.sharedConflicts.slice(),
			sharedConflictMessages: { ...step.sharedConflictMessages },
			conflictDomains: step.conflictDomains.map(row => row?.slice()),
			conflictTiles: copyDomains(step.conflictTiles),
			assumption: step.assumption, dismissed: step.dismissed.slice(), message: step.message });
	}

	keep() {
		var state = this.suppose;
		var steps = state.history.slice(1, state.position + 1);
		var parent = state.parent;
		parent.history.length = parent.position + 1;
		for (var step of steps)
			parent.history.push({ ...step, assumption: parent.assumption,
				label: parent.prefix + parent.history.length,
				message: this.supposeMoveMessage(step.move) });
		parent.position = parent.history.length - 1;
		parent.domains = copyDomains(state.domains);
		parent.sharedConflicts = state.sharedConflicts.slice();
		parent.sharedConflictMessages = { ...state.sharedConflictMessages };
		parent.conflictDomains = state.conflictDomains.map(row => row?.slice());
		parent.conflictTiles = copyDomains(state.conflictTiles);
		parent.dismissed = state.dismissed.slice();
		parent.message = parent.history[parent.position].message;
		parent.history[parent.position].dismissed = parent.dismissed.slice();
		this.suppose = parent;
		this.sound = "clue";
	}

	rewindStep() {
		var target = this.supposeRewindTarget();
		if (!target) return false;
		while (this.suppose !== target.state && !this.suppose.position)
			this.suppose = this.suppose.parent;
		if (this.suppose !== target.state || this.suppose.position > target.position)
			this.moveSuppose(-1);
		this.suppose.history.length = this.suppose.position + 1;
		return this.suppose !== target.state || this.suppose.position > target.position;
	}

	reconcile() {
		var base = domainsFromSlots(this);
		var merge = position => {
			position.domains = position.domains.map((row, r) => {
				var merged = row.map((bits, v) => bits & base[r][v]);
				var conflict = propagatePencilRow(merged);
				if (!position.conflictDomains[r]) {
					if (!conflict || propagatePencilRow(row.slice()))
						return merged;
					/* Keep the tentative row as evidence. The displayed
					 * domains continue following the shared board, but
					 * must not erase guesses contradicted by later moves. */
					position.conflictDomains[r] = row.slice();
					position.sharedConflicts[r] = true;
				}
				var tentativeRow = position.conflictDomains[r];
				var combined = tentativeRow.map((bits, v) => bits & base[r][v]);
				propagatePencilRow(combined);
				var mark = (v, bits, action, explanation, placementMessage = null) => {
					position.conflictTiles[r][v] |= bits;
					for (var c = 0; c < row.length; c++) {
						if (!(bits & (1 << c)))
							continue;
						var key = r + ":" + v + ":" + c;
						if (placementMessage)
							position.sharedConflictMessages[key] = placementMessage;
						else
							position.sharedConflictMessages[key] ||=
								"Another player " + action + " " + proofSymbolReference(this, r, v) +
								(action == "placed" ? " in" : " from") + " column " + (c + 1) +
								"; " + explanation;
					}
				};
				for (var v = 0; v < row.length; v++) {
					var tentative = tentativeRow[v], shared = base[r][v];
					if (tentative && !(tentative & (tentative - 1)) &&
					    shared && !(shared & (shared - 1)) && tentative != shared) {
						var message = "You placed " + proofSymbolReference(this, r, v) +
							" in column " + (Math.log2(tentative) + 1) +
							"; another player placed it in column " + (Math.log2(shared) + 1) + ".";
						mark(v, tentative | shared, null, null, message);
						continue;
					}
					if (tentative && !(tentative & (tentative - 1)) && !(tentative & shared))
						mark(v, tentative, "discarded", "you had placed it there.");
					if (shared && !(shared & (shared - 1)) && !(tentative & shared))
						mark(v, shared, "placed", "you had discarded it there.");
				}
				/* Exhausting a domain does not mean each former candidate
				 * was a supposed placement. Only outline the definite
				 * placement/discard contradictions above. */
				if (!position.conflictTiles[r].some(Boolean)) {
					var symbol = combined.findIndex(bits => !bits);
					position.sharedConflictMessages[r + ":row"] ||= symbol >= 0 ?
						"Another player's moves leave no place for " +
						proofSymbolReference(this, r, symbol) + " in your supposition." :
						"Another player's moves conflict with this row's supposed possibilities.";
				}
				return merged;
			});
		};
		for (var state = this.suppose; state; state = state.parent) {
			state.base = base;
			merge(state);
			for (var step of state.history)
				merge(step);
			/* Shared actions may have repainted hypothetical tiles. */
			state.displayed = null;
		}
	}

	saveSupposeStep(move = null) {
		var state = this.suppose;
		state.history.length = state.position + 1;
		var label = state.prefix + (state.position + 1);
		state.history.push({ label, domains: copyDomains(state.domains),
			sharedConflicts: state.sharedConflicts.slice(),
			sharedConflictMessages: { ...state.sharedConflictMessages },
			conflictDomains: state.conflictDomains.map(row => row?.slice()),
			conflictTiles: copyDomains(state.conflictTiles),
			assumption: state.assumption, dismissed: state.dismissed.slice(),
			message: state.message, move });
		state.position++;
	}

	supposeMoveMessage({ row, column, symbol, discard }, first = false) {
		return (first ? "Suppose " : discard ? "Discard " : "Place ") +
			proofSymbolReference(this, row, symbol) +
			(first ? (discard ? " is not in column " : " is in column ") :
			 discard ? " from column " : " in column ") + (column + 1) + ".";
	}

	supposeClueSatisfied(clue) {
		var domains = this.suppose.domains;
		var variables = clueSlots(clue).map(slot => ({
			row: this.rows.indexOf(slot.row), symbol: slot.value,
		}));
		if (!variables.length || !variables.every(({ row, symbol }) => {
			var bits = domains[row][symbol];
			return bits && !(bits & (bits - 1));
		}))
			return null;
		var trial = copyDomains(domains);
		clue.constrain(trial, (1 << trial[0].length) - 1);
		return variables.every(({ row, symbol }) => trial[row][symbol] != 0);
	}

	dismissSupposeClues() {
		if (!this.autoDismissClues)
			return;
		var state = this.suppose;
		for (var [index, clue] of this.clues.entries()) {
			if (!clue.display || !clue.active || state.dismissed.includes(index))
				continue;
			if (this.supposeClueSatisfied(clue) === true)
				state.dismissed.push(index);
		}
	}

	supposeRewindTarget() {
		if (!this.suppose?.sharedConflicts.some(Boolean))
			return null;
		for (var state = this.suppose; state; state = state.parent)
			for (var position = state.position; position >= 0; position--)
				if (!state.history[position].domains.some(row => propagatePencilRow(row.slice())))
					return { state, position };
		return null;
	}
}

function Puzzle(board, hClues, vClues, messages, timer,
		options, optionsButton, help, helpButton, scores, scoresButton,
		about, logoButton, seasonalSource = seasonalMaskForDate) {
	const symbols = defaultSymbols;
	this.symbols = symbols;

	this.messages = messages;
	this.timer = timer;
	this.timerText = timer.firstElementChild || timer;
	this.hClues = hClues;
	this.vClues = vClues;
	this.options = options;
	this.symbolConfigDialog = document.querySelector("#symbol-config");
	this.optionsButton = optionsButton;
	this.newGameButton = document.querySelector("#new-game-button");
	this.invitation = document.querySelector("#invitation-menu");
	this.help = help;
	this.helpButton = helpButton;
	this.scores = scores;
	this.scoresButton = scoresButton;
	this.about = about;
	this.logoButton = logoButton;
	this.slotTray = document.querySelector("#slot-tray");
	this.slotTrayOptions = document.querySelector("#slot-tray-options");
	this.slotTrayAction = document.querySelector("#slot-tray-action");
	this.slotTrayActionSample = this.slotTrayAction.querySelector(
		".slot-tray-action-sample");
	this.slotTrayOptions.replaceChildren();
	this.slotTrayTiles = [];
	for (var i = 0; i < symbols[0].length; i++) {
		var tile = document.createElement("button");
		tile.type = "button";
		bindTileActions(this, tile, null, i);
		this.slotTrayTiles.push(tile);
		var recess = document.createElement("div");
		recess.className = "tile-recess";
		recess.appendChild(tile);
		this.slotTrayOptions.appendChild(recess);
	}
	this.boardActions = document.querySelector("#board-actions");
	this.discardMode = false;
	this.expandedSlot = null;
	this.coarsePointer = typeof matchMedia != "undefined" &&
		matchMedia("(pointer: coarse)").matches;
	this.expandTileChoices = this.coarsePointer &&
		typeof innerWidth != "undefined" &&
		Math.min(innerWidth * 0.0208, innerHeight * 0.0345) < 20;
	this.showActionSelector = this.coarsePointer;
	this.controlHeld = false;
	this.shiftHeld = false;
	this.timerTimeout = null;
	this.timerStarted = null;
	this.timerElapsed = 0;
	this.messageTimeout = null;
	this.soundSamples = {
		place: new Audio("sound/place.opus"),
		discard: new Audio("sound/discard.opus"),
		clue: new Audio("sound/clue.opus"),
		mistake: new Audio("sound/mistake.opus"),
	};
	this.soundVolumes = {
		place: 1,
		discard: 0.55,
		clue: 1,
		mistake: 1,
	};
	this.soundVariations = {
		place: 0.045,
		discard: 0.1,
		clue: 0.055,
		mistake: 0,
	};
	/* Normalized offsets, scaled by each sound's variation above. */
	this.soundSequence = [0, 0.833, -0.5, 0.333, -1, -0.167, 0.667,
		-0.667, 0.167, 1, -0.333, 0.5, -0.833];
	this.soundSequencePositions = {};
	this.soundBuffers = {};
	this.soundBufferPromises = {};
	for (var name in this.soundSamples) {
		this.soundSamples[name].preload = "auto";
		this.soundSamples[name].preservesPitch = false;
	}
	this.gameOver = true;
	this.practiceModePreference = false;
	this.practiceMode = this.practiceModePreference;
	this.continueAfterLoss = true;
	this.scoreEligible = true;
	this.revealedClues = [];
	this.originalClues = [];
	this.practiceMistake = null;
	this.paused = false;
	this.manualPaused = false;
	this.resumeAfterModal = false;
	this.pageHidden = false;
	this.resumeAfterPageHidden = false;
	this.pausedBeforePageHidden = false;
	this.nextMilestone = 0;
	this.milestoneMessageIndex = null;
	this.pantheonViewport = this.scores.querySelector(".pantheon-tablets");
	this.pantheonScroll = new NativeScroll(this.pantheonViewport);
	this.pantheonModeTablets = [{}, {}];
	for (var [mode, tablets] of this.pantheonModeTablets.entries()) {
		for (var level of pantheonLevels) {
			var tablet = document.createElement("div");
			tablet.className = "pantheon-tablet";
			tablet.style.gridColumn = pantheonLevels.indexOf(level) + 1;
			tablet.style.visibility = mode ? "hidden" : "";
			tablet.setAttribute("aria-label", level == "all" ? "All victories" : level + " victories");
			var status = document.createElement("p");
			status.className = "scores-status";
			status.setAttribute("role", "status");
			status.textContent = "Loading victories…";
			tablet.appendChild(status);
			var empty = document.createElement("p");
			empty.className = "scores-empty";
			empty.hidden = true;
			tablet.appendChild(empty);
			tablet.appendChild(document.createElement("ol"));
			tablets[level] = tablet;
			this.pantheonViewport.appendChild(tablet);
		}
	}
	this.pantheonTablets = this.pantheonModeTablets[0];
	this.historyViewport = this.scores.querySelector(".history-pages");
	this.historyScroll = new NativeScroll(this.historyViewport);
	/* Recycling leaves requires knowing that the native gesture has ended.
	 * Older browsers can still use the page buttons and arrow keys.
	 */
	if (!("onscrollend" in this.historyViewport))
		this.historyViewport.style.overflowX = "hidden";
	this.historyTable = this.scores.querySelector(".history-current");
	initializeHistoryTable(this.historyTable);
	this.historyBody = this.historyTable.querySelector("tbody");
	this.helpPage = 0;
	this.helpViewport = this.help.querySelector(".help-pages");
	this.helpScroll = new NativeScroll(this.helpViewport);
	this.helpPages = Array.from(this.help.querySelectorAll(".help-page"));
	this.helpFolios = this.helpPages.map((page, index) => {
		var folio = document.createElement("nav");
		folio.className = "help-folio";
		folio.setAttribute("aria-label", "Help pages");
		var turn = direction => {
			var neighbor = this.helpPages[index + direction];
			var button = document.createElement("button");
			button.type = "button";
			button.className = "help-page-turn " +
				(direction < 0 ? "help-page-previous" : "help-page-next");
			if (neighbor) {
				var title = neighbor.querySelector("h3").textContent;
				button.textContent = direction < 0 ? "‹ " + title : title + " ›";
				button.onclick = () => this.turnHelpPage(direction);
			} else {
				button.textContent = direction < 0 ? "Incipit" : "Explicit";
				button.lang = "la";
				button.title = direction < 0 ? "Beginning" : "End";
				button.setAttribute("aria-label", button.title);
				button.disabled = true;
			}
			return button;
		};
		var number = document.createElement("span");
		number.className = "help-page-number";
		number.textContent = "Leaf " + romanNumeral(index + 1) +
			" of " + romanNumeral(this.helpPages.length);
		folio.appendChild(turn(-1));
		folio.appendChild(number);
		folio.appendChild(turn(1));
		this.help.querySelector(".help-navigation").appendChild(folio);
		folio.hidden = index != this.helpPage;
		return folio;
	});
	this.showMilestones = true;
	this.actionController = null;
	this.effectsSuppressed = false;
	this.proof = null;
	this.suppose = null;
	this.supposeReplay = null;
	this.supposeRewindTimer = null;
	this.supposeButton = document.querySelector("#suppose-button");
	this.supposeControls = document.querySelector("#suppose-controls");
	var watcherPeek = this.supposeControls.querySelector(".suppose-watchers button");
	var hideWatchers = () => watcherPeek.setAttribute("aria-expanded", "false");
	watcherPeek.addEventListener("pointerenter", function(ev) {
		this.setAttribute("data-hover", String(ev.pointerType == "mouse"));
	});
	watcherPeek.addEventListener("pointerleave", function() {
		this.setAttribute("data-hover", "false");
	});
	watcherPeek.addEventListener("pointerdown", function(ev) {
		if (ev.button != 0 || !ev.isPrimary) return;
		this.setPointerCapture(ev.pointerId);
		this.setAttribute("aria-expanded", "true");
	});
	for (var event of ["pointerup", "pointercancel", "lostpointercapture", "blur"])
		watcherPeek.addEventListener(event, hideWatchers);
	watcherPeek.addEventListener("keydown", function(ev) {
		if (ev.key == "Escape") hideWatchers();
		if (ev.key != " " && ev.key != "Enter") return;
		ev.preventDefault();
		this.setAttribute("aria-expanded", "true");
	});
	watcherPeek.addEventListener("keyup", function(ev) {
		if (ev.key != " " && ev.key != "Enter") return;
		ev.preventDefault();
		hideWatchers();
	});
	watcherPeek.addEventListener("contextmenu", ev => ev.preventDefault());
	this.pendingProof = null;
	this.explainButton = document.querySelector("#explain-button");
	this.explainButton.disabled = true;
	this.gameTools = document.querySelector("#game-tools");
	this.rosterButton = document.querySelector("#multiplayer-tool");
	this.rosterPeek = false;
	this.proofControls = document.querySelector("#proof-controls");
	this.analysis = document.querySelector("#analysis-menu");
	setDialogOpen(this.analysis, false);
	this.highlightsMenu = document.querySelector("#highlights-menu");
	setDialogOpen(this.highlightsMenu, false);
	this.recapSummary = document.querySelector("#recap-summary");
	this.recapDifficulty = this.recapSummary.querySelector(".summary-title");
	this.highlightsButton = document.querySelector("#highlights-button");
	this.movesButton = document.querySelector("#moves-button");
	this.postGameRecaps = false;
	this.analysisClicks = 0;
	this.analysisUnlocked = false;
	try {
		this.analysisUnlocked = localStorage.getItem("analysisUnlocked") == "true";
		this.postGameRecaps = localStorage.getItem("postGameRecaps") === "true";
	} catch (e) {
		/* Unlocking can still last for this page without storage. */
	}
	/* Multiplayer uses this to restore the loss-colored timer when joining. */
	this.continuedFromLoss = false;
	this.hintNotice = document.querySelector("#hint-notice");
	this.hintNotice.hidden = true;
	this.hintAcknowledged = false;
	try {
		this.hintAcknowledged = localStorage.getItem("hintAcknowledged") == "true";
	} catch (e) {
		/* The notice can still be acknowledged for this page. */
	}
	this.rows = [];
	this.clues = [];
	this.hClueSlots = [];
	this.vClueSlots = [];
	for (var i = 0; i < symbols.length; i++)
		this.rows[i] = new Row(this, symbols[i], board.insertRow(), i);
	for (var i = 0; i < 6; i++) {
		var row = hClues.insertRow();
		for (var j = 0; j < 3; j++) {
			var cell = row.insertCell();
			cell.className = "clue";
			this.hClueSlots.push(cell);
		}
	}
	{
		var row = vClues.insertRow();
		for (var i = 0; i < 8; i++) {
			var cell = row.insertCell();
			cell.className = "clue";
			this.vClueSlots.push(cell);
		}
	}

	/* Changing artwork must preserve slots, bindings, and row/value identities. */
	this.setSymbols = function(next) {
		if (next.every((row, family) => row.every((symbol, value) =>
		    symbol === this.symbols[family][value])))
			return;
		this.symbols = next;
		for (var [family, row] of this.rows.entries()) {
			for (var slot of row.slots) {
				slot.symbols = next[family];
				for (var value = 0; value < slot.symbols.length; value++)
					renderTileSymbol(slot.possibilityElems[value].querySelector(
						".possibility-symbol"), slot.symbols[value]);
				if (slot.value !== undefined)
					renderTileSymbol(slot.singleElem, slot.symbol());
			}
		}
		for (var clue of this.clues) {
			clue.rendered = false;
			if (clue.display)
				checkClueDisplay(clue);
		}
	}

	this.refreshSymbols = function() {
		const config = this.tileSet.startsWith("custom:") ? this.symbolSets[this.tileSet.slice(7)] : null;
		for (let row = 0; row < 6; row++) {
			const color = config ? config.rows[row].color : symbolColors[row];
			document.body.style.setProperty("--symbol-row-" + row + "-text", color);
		}
		const preset = tileSets[this.tileSet];
		const base = config ? config.rows.map(row => symbolRows[row.set].symbols) : preset.tiles;
		this.setSymbols((config || preset).seasonal ? applySymbolMask(base, seasonalSource()) : base);
	}

	this.clear = function() {
		this.clearRecap();
		this.cancelSupposeReplay();
		this.leaveSuppose();
		this.extreme = false;
		this.originalClues = [];
		this.revealedClues = [];
		this.dailyReturn = null;
		this.invitationDeclined = false;
		this.daily = null;
		this.setInvitationResult(false);
		this.continuedFromLoss = false;
		this.clearHint();
		this.clearInvitationTransition();
		this.manualPaused = false;
		this.gameOver = true;
		this.proof = null;
		this.pendingProof = null;
		this.practiceMistake = null;
		this.explainButton.disabled = true;
		this.explainButton.classList.remove("active");
		this.explainButton.setAttribute("aria-pressed", "false");
		this.proofControls.hidden = true;
		document.body.classList.remove("proof-active");
		this.nextMilestone = 0;
		this.milestoneMessageIndex = null;
		this.closeSlotTray();
		this.hClues.classList.remove("solution");
		this.vClues.classList.remove("solution");
		this.stopTimer();
		this.timerElapsed = 0;
		this.clearOutcome();
		this.updateTimer(0);
		for (var i = 0; i < this.rows.length; i++)
			this.rows[i].clear();
		this.say("");
		this.updateActionControls();
	}

	this.showMultiplayerLobby = function() {
		this.gameIdentity = {};
		this.seed = this.pendingSeed = undefined;
		this.paused = this.resumeAfterModal = false;
		this.clear();
		this.scoreEligible = false;
		this.clues = [];
		for (var slot of [...this.hClueSlots, ...this.vClueSlots])
			clearClueSlot(slot);
		this.options.querySelector("#game-seed").value = "";
		this.updateSeedControls();
		this.updateSeedDifficulty();
		this.say("Gather kindred minds. Anyone may begin.");
	}

	/* One suspended solo game belongs to the whole daily browsing visit,
	 * not to any particular date. Transient explanations are dismissed.
	 */
	this.saveDailyReturn = function() {
		this.leaveSuppose();
		if (this.dailyReturn || this.actionController || this.gameOver ||
		    this.pendingSeed !== undefined || this.seed === undefined)
			return;
		this.closeProof();
		this.clearPracticeMistake();
		this.clearHint();
		this.stopTimer();
		this.dailyReturn = {
			extreme: this.extreme,
			revealedClues: this.revealedClues.slice(),
			seed: this.seed,
			symbols: this.symbols,
			session: {
				moveRecording: this.moveRecording,
				moveRecordingStarted: this.moveRecordingStarted,
				daily: this.daily,
				practiceMode: this.practiceMode,
				continuedFromLoss: this.continuedFromLoss,
				scoreEligible: this.scoreEligible,
				manualPaused: this.manualPaused,
				timerElapsed: this.timerElapsed,
				nextMilestone: this.nextMilestone,
				milestoneMessageIndex: this.milestoneMessageIndex,
			},
			rows: this.rows.map(row => row.slots.map(slot => ({
				single: slot.single, possible: slot.possible.slice(),
			}))),
			clues: this.clues.map(clue => clue.active),
		};
	}

	this.restoreDailyReturn = function() {
		var saved = this.dailyReturn;
		if (!saved)
			return false;
		/* Regenerate clues, but never replay moves or reuse the old async
		 * identity. Slot objects themselves remain stable across games.
		 */
		this.newGame(saved.seed, true, false, saved.extreme);
		for (var index of saved.revealedClues || [])
			this.revealExtremeClue(index, false);
		this.setSymbols(saved.symbols);
		Object.assign(this, saved.session);
		for (var [row, slots] of saved.rows.entries())
			for (var [column, state] of slots.entries()) {
				var slot = this.rows[row].slots[column];
				slot.possible = state.possible;
				slot.single = state.single;
			}
		for (var [index, active] of saved.clues.entries()) {
			this.clues[index].active = active;
			if (this.clues[index].display)
				checkClueDisplay(this.clues[index]);
		}
		this.restorePlayDisplay();
		this.pendingSeed = undefined;
		this.paused = this.manualPaused || this.pageHidden;
		this.resumeAfterPageHidden = this.pageHidden && !this.manualPaused && !this.practiceMode;
		this.pausedBeforePageHidden = this.manualPaused;
		if (this.continuedFromLoss)
			this.timer.classList.add("lost");
		this.updateTimer(this.timerElapsed);
		this.updateActionControls();
		if (!this.paused && !this.practiceMode)
			this.startTimer();
		return true;
	}

	this.closeInvitation = function() {
		if (this.dailyResultOpen)
			return this.closeDailyResult();
		if (this.invitationAnimation)
			return;
		this.fadeInvitation(() => {
			if (this.restoreDailyReturn())
				return;
			this.invitationDeclined = true;
			this.updateActionControls();
			this.say("Let this mystery remain.");
			this.newGameButton.focus();
		}, 350);
	}

	this.startGame = function() {
		if (this.pendingSeed === undefined)
			return false;
		if (this.daily)
			return this.startDailyGame();
		return this.startInvitedGame();
	}

	this.startDailyGame = async function() {
		/* Another tab may have finished this date since the invitation opened. */
		var gameIdentity = this.gameIdentity;
		var declined = this.invitationDeclined;
		var result = await this.getDailyResult(this.daily);
		if (this.gameIdentity !== gameIdentity || this.pendingSeed === undefined ||
		    this.invitationDeclined !== declined)
			return false;
		if (result === null) {
			this.say("The Chronicle could not be loaded.");
			return false;
		}
		if (result) {
			this.pendingSeed = undefined;
			this.gameOver = true;
			this.updateActionControls();
			this.showDailyResult(result);
			return false;
		}
		return this.startInvitedGame();
	}

	this.startInvitedGame = function() {
		if (this.invitationAnimation)
			return false;
		this.refreshSymbols();
		var finish = () => {
			this.dailyReturn = null;
			this.pendingSeed = undefined;
			setDialogOpen(this.invitation, false);
			var modalOpen = document.querySelectorAll(".modal:not([hidden])").length > 0;
			this.paused = this.pageHidden || modalOpen;
			this.pausedBeforePageHidden = modalOpen;
			this.resumeAfterPageHidden = this.pageHidden && !this.practiceMode;
			this.invitation.classList.remove("revealing");
			this.updateSeedControls();
			this.updateSeedDifficulty();
			this.updateActionControls();
			if (!this.paused && !this.practiceMode)
				this.startTimer();
			this.say(this.extreme ? extremeStartMessage : randomChoice(startMessages));
		};
		return this.fadeInvitation(finish, 800, true);
	}

	this.fadeInvitation = function(finish, duration, reveal = false) {
		if (this.invitation.hidden || typeof this.invitation.animate != "function" ||
		    typeof matchMedia != "undefined" &&
		    matchMedia("(prefers-reduced-motion: reduce)").matches) {
			finish();
			return true;
		}
		if (reveal)
			this.invitation.classList.add("revealing");
		this.invitation.classList.add("invitation-exiting");
		var timing = { duration: duration, easing: "ease-in-out", fill: "forwards" };
		try {
			this.invitationBackdropAnimation = this.invitation.animate(
				[{ backgroundColor: "rgb(20 25 25 / 45%)" },
				 { backgroundColor: "rgb(20 25 25 / 0%)" }],
				{ ...timing, pseudoElement: "::backdrop" });
		} catch (error) {
			/* Older Firefox can animate the dialog but rejects ::backdrop. */
			if (error.name !== "SyntaxError")
				throw error;
		}
		var animation = this.invitationAnimation = this.invitation.animate(
			[{ opacity: 1 }, { opacity: 0 }], timing);
		animation.finished.then(() => {
			if (this.invitationAnimation !== animation)
				return;
			this.invitationAnimation = null;
			finish();
			this.clearInvitationTransition();
			animation.cancel();
		}, function() {});
		return true;
	}

	this.clearInvitationTransition = function() {
		this.invitation.classList.remove("invitation-exiting");
		this.invitationBackdropAnimation?.cancel();
		this.invitationBackdropAnimation = null;
		if (this.invitationAnimation) {
			this.invitationAnimation.cancel();
			this.invitationAnimation = null;
		}
		this.invitation.classList.remove("revealing");
	}

	this.randomPuzzleSeed = function(extreme = this.extremeMode) {
		if (extreme) {
			for (var attempt = 0; attempt < 100; attempt++) {
				var seed = randomSeed();
				if (extremeClueIndices(puzzleFromSeed(seed)))
					return seed;
			}
			var message = "No extreme puzzle found in 100 attempts. Try again.";
			this.showSeedStatus("No Extreme puzzle found. Try again.", message);
			this.say(message);
			return null;
		}
		if (!this.randomDifficulties.length) {
			this.gameIdentity = {};
			this.seed = this.pendingSeed = undefined;
			this.paused = this.resumeAfterModal = false;
			this.clear();
			this.clues = [];
			for (var slot of [...this.hClueSlots, ...this.vClueSlots])
				slot.replaceChildren();
			this.options.querySelector("#game-seed").value = "";
			this.updateSeedControls();
			this.updateSeedDifficulty();
			this.timer.classList.add("contemplating");
			this.timer.title = "Contemplation has no time limit";
			this.timer.setAttribute("aria-label", this.timer.title);
			this.messages.classList.add("won");
			this.say("You have chosen the path of contemplation.");
			return null;
		}
		for (;;) {
			var seed = randomSeed();
			if (this.randomDifficulties.length == 3)
				return seed;
			var difficulty = puzzleDifficulty(puzzleFromSeed(seed));
			if (this.randomDifficulties.includes(difficulty.level)) {
				this.seedDifficultyCache = { seed: seed, difficulty: difficulty };
				return seed;
			}
		}
	}

	this.newGame = function(seed, awaitStart = false, dailyPreview = false, extreme = false) {
		if (typeof extreme !== "boolean")
			return false;
		if (!arguments.length)
			extreme = this.extremeMode;
		seed = arguments.length ? parseSeed(seed) : this.randomPuzzleSeed(extreme);
		/* Reject seeds which do not produce an extreme puzzle before touching
		 * the current game. Peers reconstruct this same deterministic pruning. */
		var indices = extreme && seed !== null ? extremeClueIndices(puzzleFromSeed(seed)) : null;
		if (extreme && !indices)
			return false;
		this.cancelSupposeReplay();
		this.leaveSuppose();
		this.clearHint();
		if (seed !== null || !arguments.length)
			this.beforeNewGame?.();
		if (seed === null)
			return false;
		if (!dailyPreview)
			this.dailyReturn = null;
		this.daily = null;
		this.setInvitationResult(false);
		this.invitation.querySelector("#invitation-title").textContent = "A puzzle awaits";
		this.invitation.classList.remove("daily-panel");
		this.invitation.querySelector(".invitation-heading").textContent = "Logos";
		this.clearInvitationTransition();
		this.invitationDeclined = false;
		this.clearRecap();
		this.pendingSeed = awaitStart ? seed : undefined;
		this.gameIdentity = {};
		this.continuedFromLoss = false;
		this.seed = seed;
		this.extreme = extreme;
		this.options.querySelector("#game-seed").value = formatSeed(seed);
		this.updateSeedControls();
		this.gameOver = true;
		this.practiceMode = this.practiceModePreference;
		this.proof = null;
		this.pendingProof = null;
		this.practiceMistake = null;
		this.scoreEligible = !this.practiceMode;
		this.explainButton.disabled = true;
		this.explainButton.classList.remove("active");
		this.explainButton.setAttribute("aria-pressed", "false");
		this.proofControls.hidden = true;
		document.body.classList.remove("proof-active");
		/* A seed may be started from the paused Options modal. */
		this.manualPaused = false;
		this.paused = false;
		this.resumeAfterModal = false;
		this.nextMilestone = 0;
		this.milestoneMessageIndex = randInt(0, milestoneMessages[0].length);
		this.closeSlotTray();
		this.stopTimer();
		this.timerElapsed = 0;
		this.clearOutcome();
		this.updateTimer(0);
		var puzzle = this;
		this.refreshSymbols();
		withPuzzleRandom(seed, function() {
			for (var i = 0; i < puzzle.rows.length; i++)
				puzzle.rows[i].newGame();
			puzzle.gameOver = false;
			puzzle.generateClues(indices);
		});
		this.explainButton.disabled = false;
		this.paused = awaitStart;
		if (!this.practiceMode && !awaitStart)
			this.startTimer();
		this.say(awaitStart ? "" : this.extreme ? extremeStartMessage : randomChoice(startMessages));
		this.updateSeedDifficulty();
		this.updateActionControls();
		this.startMoveRecording();
		return true;
	}

	this.loadURLSeed = function(url) {
		var link = new URL(url);
		var params = new URLSearchParams(link.hash.slice(1));
		if (link.protocol === "file:" && params.has("moves") && !params.has("room"))
			return this.loadURLMoves(params.get("moves"));
		if (params.has("daily") && !params.has("room"))
			return this.openDaily(params.get("daily") || dailyDate());
		var seed = parseSeed(params.get("seed"));
		if (seed === null)
			return false;
		this.invitation.querySelector(".invitation-seed").textContent =
			formatSeed(seed);
		return this.newGame(seed, true, false, params.has("extreme"));
	}

	this.dailyResultFromRun = function(run, scores = [], level = "all") {
		var result = { date: run.daily, outcome: run.outcome,
			elapsed: run.elapsed, assisted: run.elapsed === undefined, runId: run.id };
		if (hasRunDifficulty(run))
			result.difficulty = run.difficulty.level;
		var place = scores.findIndex(score => run.id !== undefined && score.id === run.id);
		if (place >= 0) {
			result.pantheonPlace = place + 1;
			result.pantheonLevel = level;
		}
		return result;
	}

	this.getDailyResult = async function(date) {
		var history = await accessRunHistory(null, true);
		if (!history)
			return null;
		/* The store cursor returns records in insertion order. A later
		 * completion must not replace the original loss.
		 */
		var run = history.runs.find(run => run.daily === date && !run.multiplayer);
		if (!run)
			return undefined;
		var completion = run.outcome === "lost" ? history.runs.slice(history.runs.indexOf(run) + 1)
			.find(later => later.daily === date && !later.multiplayer &&
				later.outcome === "won") : undefined;
		var level = run.difficulty?.level || "all";
		if (level != "all")
			history = await accessRunHistory(null, false, level);
		var result = this.dailyResultFromRun(run, history?.highScores, level);
		if (completion)
			result.completionRunId = completion.id;
		return result;
	}

	this.updateDailyButton = function() {
		var button = this.options.querySelector("#daily-button");
		button.setAttribute("aria-disabled", String(!!this.actionController));
		button.tabIndex = this.actionController ? -1 : 0;
		button.title = this.actionController ? "Daily attempts are played solo." : "";
	}

	this.openDaily = async function(date = dailyDate(), direction = 0) {
		if (!validDailyDate(date) || this.actionController)
			return false;
		if (!this.options.hidden)
			this.toggleOptions();
		var gameIdentity = this.gameIdentity;
		var request = this.dailyRequest = {};
		var result = await this.getDailyResult(date);
		if (this.gameIdentity !== gameIdentity || this.dailyRequest !== request || this.actionController)
			return false;
		if (result === null) {
			this.say("The Chronicle could not be loaded.");
			return false;
		}
		if (result) {
			/* Completed dates get the same unsolved preview as fresh ones. */
			if (this.daily !== date || this.pendingSeed === undefined) {
				this.saveDailyReturn();
				this.newGame(date, true, true);
				this.daily = date;
			}
			this.gameOver = true;
			this.updateActionControls();
			this.showDailyResult(result, direction);
			return true;
		}
		this.clearDailyCopyFeedback();
		this.setInvitationResult(false);
		/* Reopening Options must not restart an ongoing daily attempt. */
		if (this.daily === date) {
			this.invitationDeclined = false;
			this.updateActionControls();
		} else {
			this.saveDailyReturn();
			this.newGame(date, true, true);
			this.daily = date;
		}
		this.invitation.classList.add("daily-panel");
		this.invitation.querySelector(".invitation-heading").textContent = "LOGOS Daily";
		renderDailyTitle(this.invitation.querySelector("#invitation-title"), date,
			(value, movement) => this.openDaily(value, movement), direction);
		this.invitation.querySelector(".invitation-seed").textContent = date;
		this.focusDailyAccept();
		return true;
	}

	this.focusDailyAccept = function() {
		var accept = this.invitation.querySelector(".invitation-accept");
		accept.classList.add("invitation-initial-focus");
		accept.focus({ preventScroll: true });
	}

	this.dailyResultText = function(result) {
		return "Logos daily · " + dailyDateLabel(result.date) + "\n" +
			(result.outcome == "won" ? "Solved" : "Lost") +
			(result.assisted ? " · Assisted / Zen (untimed)" :
				" · " + formatTime(result.elapsed)) +
			(result.completionRunId !== undefined ? "\nLater solved ∞" : "");
	}

	this.setInvitationResult = function(show) {
		this.dailyResultOpen = show;
		var prompt = this.invitation.querySelector(".invitation-prompt");
		var result = document.querySelector("#daily-menu");
		prompt.hidden = prompt.inert = show;
		result.hidden = result.inert = !show;
	}

	this.showDailyResult = function(result, direction = 0) {
		this.clearDailyCopyFeedback();
		this.displayedDailyResult = result;
		var modal = document.querySelector("#daily-menu");
		modal.querySelector(".daily-copy").href = "#daily=" + result.date;
		this.setInvitationResult(true);
		this.invitationDeclined = true;
		this.invitation.classList.add("daily-panel");
		this.invitation.querySelector(".invitation-heading").textContent = "LOGOS Daily";
		this.invitation.querySelector(".invitation-seed").textContent = result.date;
		renderDailyTitle(this.invitation.querySelector("#invitation-title"), result.date,
			(value, movement) => this.openDaily(value, movement), direction);
		var link = modal.querySelector(".daily-result-link");
		link.textContent = this.dailyResultText(result).split("\n")[1];
		link.disabled = result.runId === undefined;
		link.title = link.disabled ? "" : "View this attempt in the Chronicle";
		modal.querySelector(".daily-difficulty").textContent =
			difficultyLevels.includes(result.difficulty) ?
				result.difficulty[0].toUpperCase() + result.difficulty.slice(1) + " difficulty" : "";
		var pantheon = modal.querySelector(".daily-pantheon-link");
		pantheon.hidden = !(Number.isInteger(result.pantheonPlace) &&
			result.pantheonPlace >= 1 && result.pantheonPlace <= 10 &&
			pantheonLevels.includes(result.pantheonLevel));
		var completion = modal.querySelector(".daily-completion");
		completion.hidden = result.completionRunId === undefined;
		modal.querySelector(".daily-recognition").hidden = pantheon.hidden && completion.hidden;
		modal.querySelector(".daily-history-error").hidden = !result.historyUnsaved;
		if (this.invitation.hidden)
			this.toggleModal(this.invitation, this.options.querySelector("#daily-button"), "Close");
		var close = modal.querySelector(".modal-close");
		close.classList.add("invitation-initial-focus");
		close.focus();
	}

	this.openDailyChronicle = async function() {
		var result = this.displayedDailyResult;
		if (!result || result.runId === undefined || document.querySelector("#daily-menu").hidden)
			return;
		this.closeDailyResult(true);
		this.scoresDailyReturn = { result, gameIdentity: this.gameIdentity };
		if (this.scores.hidden)
			this.toggleModal(this.scores, this.scoresButton, "Rejoin the mortal realm");
		await this.showRunHistory(result.runId);
	}

	this.openDailyPantheon = async function() {
		var result = this.displayedDailyResult;
		var modal = document.querySelector("#daily-menu");
		if (!result || modal.hidden ||
		    !pantheonLevels.includes(result.pantheonLevel))
			return;
		var gameIdentity = this.gameIdentity;
		var loading = this.loadHistory(undefined, result.pantheonLevel, false);
		var request = this.pantheonRequest;
		await loading;
		if (this.gameIdentity !== gameIdentity || this.pantheonRequest !== request ||
		    this.displayedDailyResult !== result || modal.hidden)
			return;
		this.highlightedScore = this.highScores.find(score => result.runId !== undefined ?
			score.id === result.runId : score.daily === result.date) || null;
		this.closeDailyResult(true);
		this.scoresDailyReturn = { result, gameIdentity };
		if (this.scores.hidden)
			this.toggleModal(this.scores, this.scoresButton, "Rejoin the mortal realm");
		this.showPantheon();
		this.renderHighScores();
	}

	this.closeDailyResult = function(detour = false) {
		this.clearDailyCopyFeedback();
		if (!this.dailyResultOpen)
			return;
		this.setInvitationResult(false);
		this.invitationDeclined = true;
		if (!this.invitation.hidden)
			this.toggleModal(this.invitation, this.options.querySelector("#daily-button"), "Close");
		if (!detour)
			this.restoreDailyReturn();
	}

	this.clearDailyCopyFeedback = function() {
		clearTimeout(this.dailyCopyTimeout);
		this.dailyCopyRequest = null;
		document.querySelector("#invitation-menu .daily-copy-status").textContent = "";
	}

	this.copyDailyResult = async function() {
		this.clearDailyCopyFeedback();
		var request = this.dailyCopyRequest = {};
		var result = this.displayedDailyResult;
		var url = new URL(window.location.href);
		url.hash = "daily=" + result.date;
		var text = this.dailyResultText(result) + "\n" + url.href;
		try {
			await navigator.clipboard.writeText(text);
			if (this.dailyCopyRequest === request) {
				document.querySelector("#invitation-menu .daily-copy-status").textContent = "Copied to clipboard";
				this.dailyCopyTimeout = setTimeout(() => this.clearDailyCopyFeedback(), 3000);
			}
		} catch (e) {
			window.prompt("Copy this result and puzzle link:", text);
		}
	}

	this.updateSeedControls = function() {
		var value = this.options.querySelector("#game-seed").value.trim();
		var seed = parseSeed(value);
		var start = this.options.querySelector("#start-game-button");
		start.disabled = !value;
		start.value =
			seed === this.seed && !!this.extreme === this.extremeMode &&
			this.pendingSeed === undefined ? "Restart" : "Start";
		var copy = this.options.querySelector("#copy-seed-link");
		copy.disabled = seed === null;
		copy.value = "Copy link";
	}

	this.extremeDifficulty = function() {
		if (!this.extremeDifficultyCache || this.extremeDifficultyCache.seed !== this.seed) {
			var puzzle = puzzleFromSeed(this.seed);
			puzzle.clues = extremeClueIndices(puzzle).map(index => puzzle.clues[index]);
			this.extremeDifficultyCache = {
				seed: this.seed,
				rating: measureExtremeDifficulty(puzzle),
			};
		}
		return this.extremeDifficultyCache.rating;
	}

	this.showSeedStatus = function(message, explanation) {
		var display = this.options.querySelector("#seed-difficulty");
		display.textContent = message;
		display.title = explanation;
		display.disabled = true;
	}

	this.canOpenEmptyAnalysis = function() {
		return this.analysisUnlocked && this.seed === undefined && !this.actionController &&
			!this.options.hidden && !this.options.querySelector("#game-seed").value.trim();
	}

	this.updateSeedDifficulty = function() {
		var display = this.options.querySelector("#seed-difficulty");
		display.textContent = "";
		display.title = "";
		display.disabled = true;
		if (this.canOpenEmptyAnalysis()) {
			display.textContent = "Puzzle analysis…";
			display.disabled = false;
			return;
		}
		var value = this.options.querySelector("#game-seed").value.trim();
		var seed = parseSeed(value);
		if (this.options.hidden || seed === null || seed !== this.seed ||
		    this.pendingSeed !== undefined)
			return;
		if (this.extreme) {
			var rating = this.extremeDifficulty();
			display.innerHTML = "Extreme " + extremeSkulls(rating);
			display.disabled = false;
			display.title = rating.stalled ? "Beyond single-choice deductions" :
				rating.estimated ? "Estimated difficulty from a budget-limited search" :
				rating.complete ? (rating.bottlenecks == 0 ?
					"Solvable with two-clue deductions; no assumptions needed" : "") :
					"Extreme rating unavailable";
			return;
		}
		display.textContent = "Difficulty: " + this.difficultyLabel();
		display.disabled = false;
	}

	this.normalDifficulty = function() {
		if (!this.seedDifficultyCache || this.seedDifficultyCache.seed !== this.seed)
			this.seedDifficultyCache = { seed: this.seed, difficulty: puzzleDifficulty(this) };
		return this.seedDifficultyCache.difficulty;
	}

	this.difficultyLabel = function() {
		if (this.extreme)
			return "Extreme";
		const level = this.normalDifficulty().level;
		return level[0].toUpperCase() + level.slice(1);
	}

	this.positionSnapshot = function() {
		return {
			seed: formatSeed(this.seed),
			extreme: !!this.extreme,
			revealedClues: this.revealedClues.slice(),
			generatorVersion: puzzleGeneratorVersion,
			// Indexed by row, then symbol; bits identify possible columns.
			domains: domainsFromSlots(this),
			placements: proofPlacementsFromSlots(this),
		};
	}

	/* Keep full snapshots for live recaps and diagnostic exports. Only
	 * compact the transcript when saving it to the Chronicle. */
	this.startMoveRecording = function() {
		const initial = this.positionSnapshot();
		this.moveRecordingStarted = Date.now();
		initial.timerElapsed = this.recordedTime(this.moveRecordingStarted);
		this.moveRecording = { version: 1, initial, events: [] };
	}

	// Unlike elapsed wall time, the game clock skips pauses and may
	// freeze at a loss. A null time denotes the Zen infinity display.
	this.recordedTime = function(now) {
		if (this.practiceMode && !this.timer.classList.contains("lost"))
			return null;
		return this.timerTimeout === null ? this.timerElapsed : now - this.timerStarted;
	}

	this.recordMoveEvent = function(type, details = {}) {
		if (!this.moveRecording)
			return;
		var depth = 0;
		for (var state = this.suppose; state; state = state.parent)
			depth++;
		const now = Date.now();
		this.moveRecording.events.push({ type, ...details,
			elapsed: now - this.moveRecordingStarted, timerElapsed: this.recordedTime(now), depth,
			...(this.suppose ? { position: this.suppose.position,
				domains: copyDomains(this.suppose.domains) } : {
				domains: domainsFromSlots(this), placements: proofPlacementsFromSlots(this),
			}),
		});
	}

	this.moveHistorySnapshot = function() {
		return JSON.parse(JSON.stringify({ ...this.moveRecording,
			final: this.positionSnapshot() }));
	}

	this.copyMoveHistory = async function() {
		var text = JSON.stringify(this.moveHistorySnapshot(), null, 2);
		try {
			await navigator.clipboard.writeText(text);
			this.analysis.querySelector(".analysis-copy-moves").textContent = "Copied";
		} catch (e) {
			window.prompt("Copy this move history:", text);
		}
	}

	// A local launcher can read an export that fetch() cannot reach from
	// file://. Compress it to fit in a single command-line argument.
	this.loadURLMoves = async function(encoded) {
		const identity = this.gameIdentity;
		try {
			const bytes = Uint8Array.fromBase64(encoded, { alphabet: "base64url" });
			const json = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"));
			const history = await new Response(json).json();
			if (!globalThis.LogosRecap || !globalThis.LogosSynthesis)
				await this.loadRecapScripts();
			if (identity !== this.gameIdentity || this.actionController)
				return false;
			this.restoreMoveHistory(history);
			return true;
		} catch (e) {
			if (identity === this.gameIdentity && !this.actionController)
				this.say("Could not open move history.");
			console.error("Could not open move history", e);
			return false;
		}
	}

	this.restoreMoveHistory = function(history) {
		globalThis.LogosRecap.restore(this, history, { parseSeed, puzzleFromSeed, puzzleGeneratorVersion });
		if (this.postGameRecaps) {
			this.analysis.querySelector(".analysis-error").hidden = true;
			this.closeAnalysis();
			this.prepareRecap();
		} else {
			this.showAnalysis();
		}
	}

	this.loadMoveHistory = async function(input) {
		const file = input.files[0];
		if (!file)
			return;
		input.value = "";
		const identity = this.gameIdentity;
		try {
			const history = JSON.parse(await file.text());
			if (this.analysis.hidden || this.gameIdentity !== identity || this.actionController)
				return;
			this.restoreMoveHistory(history);
		} catch (e) {
			const error = this.analysis.querySelector(".analysis-error");
			error.textContent = "Could not open move history. " + e.message;
			error.hidden = false;
		}
	}

	this.recapMoveSucceeded = function(move) {
		return (this.rows[move.row].slots[move.column].value === move.symbol) === (move.action === "place");
	}

	this.setPostGameRecaps = function(enabled) {
		this.postGameRecaps = enabled;
		try {
			localStorage.setItem("postGameRecaps", String(enabled));
		} catch {
			// Keep the preference for this page.
		}
		if (enabled)
			return this.prepareRecap();
		if (this.proof?.recap)
			this.closeProof();
		this.clearRecap();
		this.updateGameTools();
	}

	this.clearRecap = function() {
		if (!this.recap)
			return;
		this.recap = null;
		this.recapObserver?.disconnect();
		this.recapSummary.querySelector(".summary-rows").replaceChildren();
		this.highlightsMenu.querySelector(".recap-moments").replaceChildren();
	}

	this.prepareRecap = async function() {
		if (!this.postGameRecaps || this.recap || !this.gameOver || this.actionController ||
		    this.seed === undefined || this.pendingSeed !== undefined || !this.moveRecording)
			return;
		const identity = this.gameIdentity;
		const current = () => identity === this.gameIdentity && this.postGameRecaps &&
			!this.actionController && !this.recap;
		try {
			// Once the scripts are loaded the whole recap runs synchronously.
			// Let the final tiles settle first, including automatic placements.
			const tiles = board.getAnimations?.({ subtree: true }).filter(a =>
				a.playState === "running" &&
				(a.animationName === "tile-skid" || a.animationName === "tile-sink"));
			if (tiles?.length) {
				await Promise.allSettled(tiles.map(a => a.finished));
				// The promises settle before animationend and the final paint.
				await new Promise(resolve => setTimeout(resolve, 0));
				if (!current())
					return;
			}
			if (!globalThis.LogosRecap || !globalThis.LogosSynthesis)
				await this.loadRecapScripts();
			if (current())
				this.renderRecap();
		} catch (e) {
			// A failed experiment must not interfere with finishing a game.
			if (identity !== this.gameIdentity)
				return;
			this.clearRecap();
			this.updateGameTools();
			if (!this.analysis.hidden) {
				const error = this.analysis.querySelector(".analysis-error");
				error.textContent = "Could not build the recap.";
				error.hidden = false;
			}
			console.error("Could not build recap", e);
		}
	}

	this.renderRecap = function() {
		// A loss reveals the solution without changing the recorded
		// board. Keep the failed move out of the deduction analysis.
		const history = this.moveHistorySnapshot();
		const last = history.events.at(-1);
		const loss = last?.type === "move" && !this.recapMoveSucceeded(last) ? last : null;
		if (!loss && !this.rows.every(row => row.isComplete()))
			return;
		const events = history.events.filter(e => e.type !== "move" || this.recapMoveSucceeded(e));
		const engine = globalThis.LogosRecap({ defaultSymbols, difficultyOpportunities,
			positionContradiction, mapProofSymbols,
			copyDomains, propagatePencilRow, applyMove, difficultyPlacements, clueSlots, cluePairTuples });
		const tile = m => proofSymbolReference(this, m.row, m.symbol);
		let report, moments = [];
		if (!history.events.some(e => e.type === "reveal-clue")) {
			report = engine.recap({ ...history, events }, this);
			moments = engine.moments(report, tile, 6);
		}
		const steps = this.recapSteps(history, report, moments);
		if (loss) {
			// Apply and Reject already show the failed action.
			let step = steps.at(-1);
			if (step?.failure !== loss) {
				const tile = proofSymbolReference(this, loss.row, loss.symbol);
				const action = loss.action === "place" ? "Placed " + tile + " in" : "Discarded " + tile + " from";
				const number = events.filter(e => e.type === "move").length + 1;
				step = { event: loss, failure: loss, heading: "Move " + number,
					domains: loss.domains, placements: loss.placements, clues: [],
					message: action + " column " + (loss.column + 1) + "." };
				steps.push(step);
			}
			step.category = "Mistake";
		}
		if (!steps.length)
			return;
		const rows = this.recapSummary.querySelector(".summary-rows");
		const list = this.highlightsMenu.querySelector(".recap-moments");
		const level = this.difficultyLabel();
		const skulls = this.extreme ? " " + extremeSkulls(this.extremeDifficulty()) : "";
		this.recapDifficulty.innerHTML = "<span>" + level + "</span>" + skulls;
		this.highlightsMenu.querySelector(".recap-details").innerHTML = level + skulls + " · " + formatSeed(this.seed);
		this.clearSupposeResult();
		this.recap = { initial: history.initial, steps, loss, hasHighlights: !!moments.length };
		rows.replaceChildren();
		list.replaceChildren();
		if (typeof ResizeObserver !== "undefined")
			this.recapObserver ??= new ResizeObserver(() => {
				for (const elem of rows.querySelectorAll(".subject"))
					elem.classList.toggle("overflow", elem.scrollWidth > elem.clientWidth);
			});
		const groups = new Map();
		for (const moment of moments) {
			if (moment.category === "Missed opportunity")
				moment.category = "Missed chance";
			const target = this.addRecapMoment(history.initial, steps, moment);
			const jump = () => {
				const i = steps.indexOf(target);
				let path = steps;
				if (moment.collision) {
					// Only this entry point shows the hypothetical steps.
					const trial = this.recapCollision(moment.before, target, moment.collision);
					path = [...steps.slice(0, i), ...trial, ...steps.slice(i)];
				}
				this.openRecap(history.initial, path, i + 1, loss);
			};
			// Group the full list by first appearance. Keep the overview
			// and the moves within each group in chronological order.
			let group = groups.get(moment.category);
			if (!group) {
				const section = document.createElement("section");
				const heading = document.createElement("h3");
				heading.className = "kind";
				heading.id = "highlight-group-" + moment.rank;
				heading.textContent = moment.category;
				section.setAttribute("aria-labelledby", heading.id);
				section.appendChild(heading);
				list.appendChild(section);
				group = { section, heading };
				groups.set(moment.category, group);
			} else
				group.heading.textContent = moment.category + (moment.category === "Alternative approach" ? "es" : "s");
			const detail = document.createElement("button");
			detail.type = "button";
			detail.className = "detail";
			renderProofMessage(this, detail, moment.text);
			detail.onclick = jump;
			group.section.appendChild(detail);

			if (moment.rank > 3)
				continue;
			const button = document.createElement("button");
			button.type = "button";
			button.className = "summary-row";
			const category = document.createElement("span");
			category.className = "kind";
			category.textContent = moment.category;
			const caption = document.createElement("span");
			caption.className = "subject";
			const message = renderProofMessage(this, caption, engine.summaryLabel(moment, tile));
			button.append(category, caption);
			button.onclick = jump;
			rows.appendChild(button);
			button.title = proofMessageText(this, moment.text);
			this.recapObserver?.observe(caption);
			this.recapObserver?.observe(message);
		}
		this.recap.first = steps.findIndex(step => step.event) + 1;
		this.updateGameTools();
	}

	this.showHighlights = function() {
		if (!this.recap)
			return;
		if (this.proof && !this.proofControls.hidden) {
			if (this.proof.recap) {
				// Keep the current move on the board behind the overview.
				this.proofControls.hidden = true;
				this.updateGameTools();
			} else
				this.closeProof();
			(this.highlightsButton.disabled ? this.movesButton : this.highlightsButton).focus();
		} else if (this.recap.hasHighlights) {
			this.toggleModal(this.highlightsMenu, this.highlightsButton, "Close");
		}
	}

	this.closeHighlights = function() {
		if (!this.highlightsMenu.hidden) {
			this.toggleModal(this.highlightsMenu, this.highlightsButton, "Close");
			this.highlightsButton.focus();
		}
	}

	this.showMoves = function() {
		if (!this.recap)
			return;
		const resumeMoves = this.proof?.recap && this.proof.steps[this.proof.position - 1]?.resume;
		if (this.proof?.recap && (this.proofControls.hidden || resumeMoves)) {
			this.proofControls.hidden = false;
			if (resumeMoves)
				Object.assign(this.proof, resumeMoves);
			this.showProofPosition();
			this.movesButton.focus();
			return;
		}
		const { initial, steps, first, bookmark, loss } = this.recap;
		const resume = !this.proof?.recap && bookmark;
		this.openRecap(initial, resume ? bookmark.steps : steps, resume ? bookmark.position : first, loss);
	}

	// Insert notes only after folding Apply moves and numbering the
	// recorded steps. A note shares the preceding board and clock, but
	// has its own clue highlights and no move event.
	this.addRecapMoment = function(initial, steps, moment) {
		const entry = moment.entry || moment.moves[0];
		const index = steps.findIndex(s => s.event === entry);
		const move = steps[index];
		const explanation = moment.combined || moment.explain;
		if (moment.onMove) {
			move.category = moment.category;
			move.message += " " + moment.onMove;
			move.earlier = moment.earlier;
			return move;
		}
		if (moment.category === "Clever move") {
			// Each discard in a run can have its own explanation.
			move.category = moment.category;
			move.hint = moment.hint;
			if (explanation) {
				for (const [i, event] of moment.moves.entries()) {
					const step = steps.find(s => s.event === event);
					step.category = moment.category;
					step.clues = explanation.clues;
					if (moment.reasons)
						step.message = moment.reasons[i];
					else
						step.message += " " + moment.text;
				}
			}
			return move;
		}

		const at = moment.beforeMove ? index : index + 1;
		const board = steps[at - 1] || initial;
		const note = {
			category: moment.category, heading: move.heading,
			domains: board.domains, placements: board.placements,
			clock: board.clock || board.event || initial,
			clues: explanation?.clues || move.clues,
			conflictRow: explanation?.conflictRow, hint: moment.hint,
			message: moment.reasons?.[0] || moment.text,
		};
		if (moment.opening?.finish)
			note.message += " No further discards were needed.";
		if (moment.available) {
			note.hint = { deductions: moment.available };
			const ref = m => proofSymbolReference(this, m.row, m.symbol);
			const column = m => "column " + (m.column + 1);
			const location = m => ref(m) + " in " + column(m);
			if (moment.followup) {
				const [first] = moment.available;
				note.hint = { deductions: [first, moment.followup], followup: true };
				note.message = "Placing " + location(first) + " would force " + ref(entry) +
					" into " + column(moment.followup) + ".";
				note.clues = [first.clue, moment.followup.clue];
			} else {
				const placements = moment.available.map(location);
				note.message = placements.length === 1 ?
					"One clue was enough to place " + placements[0] + "." :
					"You could place " + placements.join(" and ") + " with one clue each.";
				note.clues = moment.available.map(m => m.clue);
			}
		}
		steps.splice(at, 0, note);
		return note;
	}

	// Each hypothetical branch starts with a clean copy of the board.
	this.recapChalkBranch = function(before, heading, propagate = false) {
		const domains = copyDomains(before.domains);
		const selections = [];
		return (move, message, clue) => {
			const { row, symbol, column } = move;
			const prior = domains[row][symbol];
			applyMove(domains, this.rows[row].slots[column], symbol, false, this.rows);
			if (propagate && !clue)
				propagatePencilRow(domains[row]);
			selections.push({ row, symbol, column, explicit: !clue });
			const step = { row, symbol, column, placement: true, message, clue,
				heading, hypothetical: true, clock: before, clues: clue ? [clue] : [],
				chalkBase: before.domains, chalkBasePlacements: before.placements,
				chalkSelections: selections.slice(), domains: copyDomains(domains) };
			step.message ??= proofDeductionMessage(this, step, prior, 1 << column, domains);
			return step;
		};
	}

	// Show a proof by contradiction in pencil, separate from the player's
	// own Suppose history. The next step is the actual discard.
	this.recapCollision = function(before, step, collision) {
		const { other, pivot, clues } = collision;
		const { row, symbol, column } = step.event;
		const trial = { row, symbol, column };
		const ref = m => proofSymbolReference(this, m.row, m.symbol);
		const at = m => ref(m) + " in column " + (m.column + 1);
		const mark = this.recapChalkBranch(before, step.heading);
		return [
			mark(trial, "Suppose we put " + at(trial) + "."),
			mark(pivot, "That forces " + at(pivot) + ".", clues[0]),
			mark({ ...other, column }, "Now " + ref(other) + " needs the same slot as " +
				ref(trial) + " in column " + (column + 1) + ".", clues[1]),
		];
	}

	this.recapEitherWay = function(before, note) {
		const { row, column, symbols, clues, placement, pivot, forced } = note.hint.cases;
		const ref = m => proofSymbolReference(this, m.row, m.symbol);
		const result = placement || note.event;
		const where = "column " + (result.column + 1);
		const steps = [];
		for (const [i, symbol] of symbols.entries()) {
			// Match the detector. Only the placement case uses automatic
			// row deductions after trying each of the two candidates.
			const mark = this.recapChalkBranch(before, note.heading, !!placement);
			const choice = { row, symbol, column };
			const start = (i ? "Instead, suppose " : "Suppose ") + ref(choice) +
				" is in column " + (column + 1) + ".";
			if (!placement && !i) {
				steps.push(mark(choice, start + " It cannot also be in " + where + "."));
				continue;
			}
			steps.push(mark(choice, start));
			const consequences = placement ? [placement] : pivot ? [pivot, forced] : [forced];
			for (const [j, tile] of consequences.entries())
				steps.push(mark({ ...tile, column: result.column }, null, clues[j]));
		}
		// Drop both assumptions. Only their common conclusion survives.
		const bit = 1 << result.column;
		steps.push(materializeHintStep(this, {
			row: result.row, symbol: result.symbol, column: result.column, placement: !!placement,
			removed: placement ? before.domains[result.row][result.symbol] & ~bit : bit,
			clues: [], message: "Either way, " + ref(result) +
				(placement ? " must be in " : " cannot be in ") + where + ".",
		}, before.domains, before.placements));
		return steps;
	}

	this.recapPlacements = function(domains) {
		return domains.map(row => row.reduce((mask, bits, symbol) =>
			countBits(bits) === 1 ? mask | (1 << symbol) : mask, 0));
	}

	this.recapDiscardResult = function({ row, column, symbol, domains }) {
		// Either the tile or the slot may have only one choice left.
		// Prefer the tile, since its new position is farther from the
		// highlighted discard. Leave any further placements to the board.
		const placed = singleBitIndex(domains[row][symbol]);
		if (placed !== null)
			return "it in column " + (placed + 1);
		const other = domains[row].indexOf(1 << column);
		if (other >= 0)
			return proofSymbolReference(this, row, other);
	}

	this.recapSteps = function(history, report, moments = []) {
		const events = globalThis.LogosRecap.replayEvents(history.events, moments);
		const explained = new Set(moments.filter(m => m.onMove || m.category === "Clever move")
			.flatMap(m => m.moves));
		const steps = [], bases = [];
		let number = 0;
		let rejection;
		// Each nested entry records its parent's position. Anchor the
		// outermost supposition at the upcoming main-board move.
		const trialHeading = position => "Move " +
			[number + 1, ...bases.slice(1).map(base => base.position), position].join(".");
		for (const [index, event] of events.entries()) {
			if (event.type === "move") {
				const success = this.recapMoveSucceeded(event);
				const apply = steps.at(-1);
				if (event.replay && apply?.event.type === "suppose-keep") {
					// These decisions already appeared in the supposition.
					// Keep the actual board and clock, even if applying the
					// moves stopped partway through the branch.
					apply.domains = event.domains;
					apply.placements = event.placements;
					apply.clock = event;
					if (success) {
						number++;
						apply.count++;
					}
					const applied = "Applied " + apply.count + (apply.count === 1 ? " move" : " moves");
					if (success) {
						apply.message = applied + " to the main board.";
					} else {
						apply.failure = event;
						const tile = proofSymbolReference(this, event.row, event.symbol);
						const action = event.action === "place" ?
							"placing " + tile + " in" : "discarding " + tile + " from";
						apply.message = (apply.count ? applied + ", but " + action :
							action[0].toUpperCase() + action.slice(1)) +
							" column " + (event.column + 1) + " was a mistake.";
					}
					continue;
				}
				if (!success)
					continue;
			}
			const step = { event, domains: event.domains, placements: event.placements, clues: [] };
			if (event.type === "move" || event.type === "suppose-move") {
				const trial = event.type === "suppose-move";
				const discard = trial ? event.discard : event.action === "remove";
				step.heading = trial ? trialHeading(event.position) : "Move " + (++number);
				const assumption = trial && event.position === 1;
				step.message = this.supposeMoveMessage({ ...event, discard }, assumption);
				if (discard && !assumption && !explained.has(event)) {
					const result = this.recapDiscardResult(event);
					if (result)
						step.message = step.message.slice(0, -1) + ", placing " + result + ".";
				}
				if (event === rejection)
					step.message = "Reject assumption. " + step.message;
				step.row = event.row;
				step.symbol = event.symbol;
				step.placement = !discard;
				step.removed = 1 << event.column;
				step.clues = report?.highlights.get(event) || [];
			} else if (event.type === "suppose-enter") {
				bases.push(event);
				continue;
			} else if (event.type === "suppose-leave") {
				const base = event.all ? bases[0] : bases.at(-1);
				bases.length = event.all ? 0 : bases.length - 1;
				const previous = events[index - 1].type;
				if (previous === "suppose-keep") {
					// A nested Apply folds into the parent without testing
					// any moves. Only the outermost Apply returns to the board.
					if (!bases.length) {
						const apply = steps.at(-1);
						apply.count = 0;
						apply.domains = base.domains;
						apply.placements = base.placements;
						apply.message = "No moves applied.";
					} else if (events[index + 1]?.type === "suppose-keep") {
						// Applying again immediately. Show only the
						// final destination of these moves.
						steps.pop();
					}
					continue;
				}
				step.domains = base.domains;
				step.placements = base.placements;
				step.heading = bases.length ? "Suppose" : "Main board";
				step.message = bases.length ? "Back out to the outer supposition." : "Back out to the main board.";
				if (previous === "suppose-reject") {
					// Reject records the opposite move in the parent. Let
					// that move show the return and highlight the result.
					rejection = events[index + 1];
					if (rejection?.type === "suppose-move" ||
					    rejection?.type === "move" && this.recapMoveSucceeded(rejection))
						continue;
					if (rejection?.type === "move") {
						step.failure = step.clock = rejection;
						step.message = "Rejecting the assumption was a mistake.";
					}
				}
			} else if (event.type === "suppose-keep") {
				step.heading = "Apply moves";
				step.message = "Applied moves to the outer supposition.";
			} else if (event.type === "suppose-rewind") {
				step.heading = trialHeading(event.position);
				step.message = "Return to this position.";
			} else if (event.type === "reveal-clue") {
				step.heading = "Hint";
				step.message = "Reveal a clue.";
				step.clues = [this.originalClues[event.index]];
			} else {
				continue;
			}
			/* A tentative board records only domains. */
			if (!step.placements)
				step.placements = this.recapPlacements(step.domains);
			steps.push(step);
		}
		return steps;
	}

	this.openRecap = function(initial, steps, position, loss) {
		this.closeHighlights();
		if (this.proof)
			this.closeProof();
		this.proof = { recap: true, steps, position, loss, base: initial.domains,
			basePlacements: initial.placements, initial,
			savedTimer: { text: this.timerText.textContent, title: this.timer.title,
				zen: this.timer.classList.contains("zen") } };
		this.openProofDisplay();
		this.movesButton.focus();
	}

	// Only change the display. Stepping through a recap never runs the timer.
	this.showRecapTime = function(record) {
		const legacy = record.timerElapsed === undefined;
		const time = legacy ? record.elapsed ?? 0 : record.timerElapsed;
		this.timer.classList[time === null ? "add" : "remove"]("zen");
		this.timerText.textContent = Number.isFinite(time) ? formatTime(time) : "—";
		this.timer.title = legacy ? "Time since recording started, including pauses" :
			time === null ? "Zen mode" : "Recorded game time";
		this.timer.setAttribute("aria-label", this.timer.title +
			(time === null ? "" : " " + this.timerText.textContent));
	}

	this.openAnalysis = function() {
		if (this.canOpenEmptyAnalysis()) {
			this.showAnalysis();
			return;
		}
		var input = this.options.querySelector("#game-seed");
		if (this.options.hidden || this.seed === undefined ||
		    parseSeed(input.value.trim()) !== this.seed || this.pendingSeed !== undefined)
			return;
		if (!this.analysisUnlocked) {
			if (++this.analysisClicks < 3)
				return;
			this.analysisUnlocked = true;
			try {
				localStorage.setItem("analysisUnlocked", "true");
			} catch (e) {
				/* The unlock still applies for this page. */
			}
		}
		this.showAnalysis();
	}

	this.renderPuzzleAnalysis = function() {
		var snapshot = this.positionSnapshot();
		var metrics = this.extreme ? null : measureDifficulty(this);
		var rating = metrics ? difficultyRating(metrics) : null;
		var extremeRating = this.extreme ? this.extremeDifficulty() : null;
		this.analysisSnapshot = JSON.stringify(snapshot);
		this.analysis.querySelector(".analysis-summary").textContent =
			"Seed: " + snapshot.seed + "\n" +
			(this.extreme ? "Extreme\n" +
			(extremeRating.stalled ? "Skulls: ∞" :
			 (extremeRating.complete || extremeRating.estimated) ? "Skulls: " + extremeRating.skulls + "\nScore: " + extremeRating.score.toFixed(2) +
				" = excess discards + 5 × scarcity\nSkulls: one per 50 effort, rounded up" +
				"\nMean bottlenecks: " + extremeRating.bottlenecks.toFixed(1) +
				"\nMean two-clue deductions: " + extremeRating.pairDeductions.toFixed(1) +
				"\nMaximum assumption depth: " + extremeRating.maxDepth +
				(extremeRating.estimated ? "\nEstimated rating (" + extremeRating.completedRoutes + "/" + extremeRating.routes + " routes completed)" : "") :
				"Extreme rating unavailable") :
			"Difficulty: " + rating.level + "\n" +
			"Score: " + rating.score.toFixed(2) + " = excess discards + 5 × scarcity\n" +
			"Cutoffs: Easy < 47; Medium < 70; otherwise Hard\n\n" +
			"Ten-route averages (placement-first):\n" +
			"Total scarcity: " + metrics.scarcity.toFixed(2) + "\n" +
			"Excess discards (3 free per stretch): " + metrics.excessDiscards.toFixed(2));
		var removed = this.analysis.querySelector(".analysis-removed");
		removed.hidden = !this.extreme;
		var list = removed.querySelector("ul");
		list.replaceChildren();
		if (this.extreme) {
			for (var [index, clue] of this.originalClues.entries()) {
				var revealed = this.revealedClues.includes(index);
				if (this.clues.includes(clue) && !revealed)
					continue;
				var item = document.createElement("li");
				renderProofMessage(this, item, clueDescription(this, clue) +
					(revealed ? " (revealed)" : ""));
				list.appendChild(item);
			}
			removed.querySelector("h3").textContent = "Removed clues (" + list.children.length + ")";
		}
		this.analysis.querySelector(".analysis-copy").textContent = "Copy position";
		this.analysis.querySelector(".analysis-copy-moves").textContent = "Copy move history";
	}

	this.showAnalysis = function(opener) {
		const empty = this.seed === undefined;
		this.analysis.querySelector(".analysis-summary").hidden = empty;
		this.analysis.querySelector(".analysis-copy").hidden = empty;
		this.analysis.querySelector(".analysis-copy-moves").hidden = empty;
		if (empty) {
			this.analysisSnapshot = null;
			this.analysis.querySelector(".analysis-removed").hidden = true;
		} else {
			this.renderPuzzleAnalysis();
		}
		this.analysisOpener = opener || this.optionsButton;
		if (opener)
			this.toggleModal(this.analysis, opener, "Close");
		else {
			setDialogOpen(this.options, false);
			setDialogOpen(this.analysis, true);
		}
		this.analysis.querySelector(".modal-close").focus();
		this.analysis.querySelector("#post-game-recaps").checked = this.postGameRecaps;
		this.prepareHistoryLoad();
	}

	/* Share the lazy load between history imports and post-game recaps.
	 * Classic scripts also work when opening index.html directly. */
	this.loadRecapScripts = function() {
		return this.recapScripts ??= Promise.all(["synthesis.js", "recap.js"].map(src =>
			new Promise((resolve, reject) => {
				const script = document.createElement("script");
				script.src = src;
				script.onload = resolve;
				script.onerror = reject;
				document.head.appendChild(script);
			}))).catch(error => {
				this.recapScripts = null;
				throw error;
			});
	}

	this.prepareHistoryLoad = async function() {
		const load = this.analysis.querySelector(".analysis-load");
		const error = this.analysis.querySelector(".analysis-error");
		load.hidden = error.hidden = true;
		if (this.actionController)
			return;
		try {
			if (!globalThis.LogosRecap || !globalThis.LogosSynthesis)
				await this.loadRecapScripts();
			if (!this.analysis.hidden && !this.actionController)
				load.hidden = false;
		} catch {
			error.textContent = "Could not load the recap tools.";
			error.hidden = false;
		}
	}

	this.closeAnalysis = function() {
		if (this.analysis.hidden)
			return;
		this.toggleModal(this.analysis, this.analysisOpener, "Close");
		(this.recapSummary.hidden ? this.optionsButton : this.analysisOpener).focus();
	}

	this.copyAnalysisPosition = async function() {
		var snapshot = this.analysisSnapshot;
		try {
			await navigator.clipboard.writeText(snapshot);
			if (!this.analysis.hidden && snapshot === this.analysisSnapshot)
				this.analysis.querySelector(".analysis-copy").textContent = "Copied";
		} catch (e) {
			window.prompt("Copy this position:", snapshot);
		}
	}

	this.copySeedLink = async function() {
		var input = this.options.querySelector("#game-seed");
		var seed = parseSeed(input.value.trim());
		if (seed === null)
			return;
		var extreme = seed === this.seed ? this.extreme : this.extremeMode;
		var url = new URL(window.location.href);
		url.hash = "seed=" + formatSeed(seed) +
			(extreme ? "&extreme" : "");
		try {
			await navigator.clipboard.writeText(url.href);
			if (parseSeed(input.value.trim()) === seed)
				this.options.querySelector("#copy-seed-link").value = "Copied";
		} catch (e) {
			window.prompt("Copy this puzzle link:", url.href);
		}
	}

	this.playSeed = function(random = false) {
		this.updateSeedDifficulty();
		var input = this.options.querySelector("#game-seed");
		var value = random ? "" : input.value.trim();
		if (!random && !value)
			return;
		var seed = value ? parseSeed(value) : undefined;
		if (value && seed === null) {
			input.setCustomValidity("Enter up to eight hexadecimal digits.");
			input.reportValidity();
			return;
		}
		if (value && this.extremeMode && !extremeClueIndices(puzzleFromSeed(seed))) {
			this.showSeedStatus("No Extreme variant for this seed.",
				"This seed can’t be made Extreme. Turn off Extreme to play it.");
			return;
		}
		if (this.actionController) {
			input.setCustomValidity("");
			if (this.actionController.requestNewGame(seed, this.extremeMode))
				this.toggleOptions();
			return;
		}
		/* Options starts daily seeds as ordinary replays, even when a saved
		 * result would prevent accepting the daily invitation. */
		if (!this.daily && this.pendingSeed !== undefined && seed === this.pendingSeed &&
		    !!this.extreme === this.extremeMode) {
			this.startGame();
			input.setCustomValidity("");
			this.toggleOptions();
			return;
		}
		var started = value ? this.newGame(value, false, false,
			this.extremeMode) : this.newGame();
		if (!started) {
			if (!value) {
				if (this.extremeMode)
					return;
				input.setCustomValidity("");
				this.toggleOptions();
				return;
			}
			input.setCustomValidity("Enter up to eight hexadecimal digits.");
			input.reportValidity();
			return;
		}
		input.setCustomValidity("");
		this.toggleOptions();
	}

	this.checkWin = function() {
		if (this.gameOver)
			return;
		this.checkMilestones();
		for (var i = 0; i < this.rows.length; i++)
			if (!this.rows[i].isComplete())
				return;
		this.gameOver = true;
		this.explainButton.disabled = true;
		this.updateActionControls();
		this.playSound("win");
		this.stopTimer();
		this.timer.classList.add("won");
		this.messages.classList.add("won");
		this.say(randomChoice(winMessages));
		return this.finishRun("won");
	}

	this.checkMilestones = function() {
		var complete = 0;
		for (var i = 0; i < this.rows.length; i++)
			for (var j = 0; j < this.rows[i].slots.length; j++)
				if (this.rows[i].slots[j].single)
					complete++;

		while (this.nextMilestone < milestoneThresholds.length &&
		       complete >= milestoneThresholds[this.nextMilestone]) {
			if (this.showMilestones)
				this.say(milestoneMessages[this.nextMilestone]
					[this.milestoneMessageIndex]);
			this.nextMilestone++;
		}
	}

	this.lose = function(msg, clues, failedSlot, failedValue) {
		if (this.gameOver)
			return;
		if (this.practiceMode) {
			this.playSound("practice-mistake");
		} else {
			if (this.continueAfterLoss) {
				this.continuedFromLoss = true;
			} else {
				this.gameOver = true;
				this.explainButton.disabled = true;
				this.updateActionControls();
				this.revealSolution();
			}
			this.playSound("mistake");
			this.stopTimer();
			this.finishRun("lost");
			this.timer.classList.add("lost");
			if (this.continueAfterLoss) {
				/* These must come after finishRun() so that we score the game
				 * correctly in its original mode. */
				this.scoreEligible = false;
				this.practiceMode = true;
				this.updatePauseControl();
			}
		}
		/* This includes Zen games, but also continue-after-loss from above. */
		if (this.practiceMode) {
			this.clearPracticeMistake();
			this.practiceMistake = {
				clueStates: (clues || []).map(clue => ({ clue, active: clue.active })),
				failedSlot: failedSlot,
				failedValue: failedValue,
			};
		}
		this.messages.classList.add("lost");
		this.closeSlotTray();
		if (clues && clues.length) {
			this.hClues.classList.add("solution");
			this.vClues.classList.add("solution");
			for (var i = 0; i < clues.length; i++) {
				clues[i].active = true;
				clues[i].display.classList.remove("clue-hidden");
				clues[i].display.classList.add("contradiction");
			}
		}
		if (failedSlot) {
			this.pendingProof = {
				continueGame: this.practiceMode,
				failedSlot: failedSlot,
				failedValue: failedValue,
			};
			this.explainButton.disabled = false;
			failedSlot.possibilityElems[failedValue].classList.add(
				"failed-action");
		}
		this.say(msg);
		this.updateGameTools();
	}

	this.renderProofDomains = function(domains, placements, change) {
		if (this.proof?.recap) {
			/* Dismissals aren't recorded. Dim clues exhausted at this
			 * step instead of inheriting the completed board's state. */
			for (const clue of this.clues) {
				if (!clue.display)
					continue;
				var exhausted = this.autoDismissClues && clueSlots(clue).every(slot =>
					placements[this.rows.indexOf(slot.row)] & (1 << slot.value));
				clue.display.classList[exhausted ? "add" : "remove"]("clue-hidden");
			}
		}
		for (var row = 0; row < this.rows.length; row++) {
			this.rows[row].elem.classList.remove("pencil-conflict");
			for (var col = 0; col < this.rows[row].slots.length; col++) {
				var slot = this.rows[row].slots[col];
				if (slot.single && !this.proof?.recap)
					continue;
				slot.displayProof(domains[row], col, placements[row],
					change && change.row == row ? change : null);
			}
		}
	}

	this.renderChalkProof = function(step) {
		this.renderProofDomains(step.chalkBase, step.chalkBasePlacements);
		for (var row = 0; row < this.rows.length; row++) {
			var domains = step.domains[row];
			var conflict = domains.some(bits => !bits) ||
				this.rows[row].slots.some((slot, col) =>
					!domains.some(bits => bits & (1 << col)));
			if (conflict && step.lemmaStage == "contradiction")
				this.rows[row].elem.classList.add("pencil-conflict");
			for (var col = 0; col < this.rows[row].slots.length; col++) {
				var slot = this.rows[row].slots[col];
				if (slot.possibleElem.hidden)
					continue;
				for (var symbol = 0; symbol < domains.length; symbol++) {
					if (!(step.chalkBase[row][symbol] & (1 << col)))
						continue;
					var elem = slot.possibilityElems[symbol];
					var selected = step.chalkSelections.find(mark =>
						mark.row == row && mark.symbol == symbol && mark.column == col);
					var removed = !(domains[symbol] & (1 << col));
					if (selected) {
						elem.className += " pencil-selected " +
							(selected.explicit ? "pencil-explicit" : "pencil-derived");
						if (removed)
							elem.className += " pencil-contradiction";
					} else if (removed) {
						elem.className += " pencil-removed pencil-derived";
					}
					if (step.row == row && step.symbol == symbol &&
					    (step.placement ? step.column == col || step.domain == (1 << col) :
					     step.removed & (1 << col)))
						elem.className += " proof-change";
				}
			}
		}
	}

	/* Reveal assistance in stages without applying moves to the board. */
	this.hint = function(stage = 3, committed = false) {
		this.savedExplanation = null;
		this.recordMoveEvent("hint", { stage });
		if (this.supposeReplay || this.actionController?.replay ||
		    this.suppose?.pending)
			return;
		if (this.gameOver || this.pendingSeed !== undefined || this.paused) {
			console.log("Start or resume a game before requesting a hint.");
			return;
		}
		if (!this.practiceMode && !this.hintAcknowledged) {
			this.pendingHint = { stage, gameIdentity: this.gameIdentity };
			this.closeSlotTray();
			this.toggleModal(this.hintNotice, this.explainButton, "Keep solving");
			this.hintNotice.querySelector(".modal-close").focus();
			return;
		}
		if (this.restoredClueHighlight)
			this.clearHint();
		if (this.actionController && !committed)
			return this.actionController.requestAction({ type: "hint", stage });
		if (this.hintRequest) {
			if (this.hintRequest.unexplainedContradiction)
				return;
			if (this.hintRequest.stalled && stage < 3 && this.hintRequest.exploration) {
				var exploration = this.hintRequest.exploration;
				this.hintRequest.stage = 2;
				this.setHintHighlights([this.rows[exploration.row].slots[exploration.column]
					.possibilityElems[exploration.symbol]]);
				this.showHintExplanation("Suppose " +
					proofSymbolReference(this, exploration.row, exploration.symbol) +
					" is in column " + (exploration.column + 1) + ".");
			} else {
				this.showHint(this.hintRequest.stalled ? 3 : stage);
			}
			return;
		}
		/* Even checking a tentative position is assistance. Enter Zen before
		 * looking at the answer, and never expose this check in button state. */
		if (this.suppose)
			this.prepareHint();
		var base = this.suppose ? copyDomains(this.suppose.domains) : domainsFromSlots(this);
		var basePlacements = this.suppose ? base.map(row =>
			row.reduce((bits, domain, symbol) => bits |
				(countBits(domain) == 1 ? 1 << symbol : 0), 0)) :
			proofPlacementsFromSlots(this);
		var supposeSnapshot = this.suppose ? JSON.stringify(this.supposeSnapshot()) : null;

		if (this.suppose && !this.supposeMatchesSolution()) {
			var steps = buildContradictionSteps(this, base, basePlacements);
			this.hintRequest = { base, basePlacements, supposeSnapshot, stage: 0,
				step: steps[0], contradictionSteps: steps,
				unexplainedContradiction: !steps.length };
			if (!steps.length) {
				this.showHintExplanation("This position excludes the solution, but I couldn't find a contradiction to explain.");
				return;
			}
			var first = steps[0];
			if (!first.clues.length && !first.contradictionChoices && !first.lemmaTrial) {
				var slots = this.rows[first.conflictRow ?? first.row ?? first.lemmaTrial?.row].slots;
				if (first.conflictSymbol !== undefined)
					this.setHintHighlights(slots.filter(slot => !slot.single && !slot.possibleElem.hidden)
						.map(slot => slot.possibilityElems[first.conflictSymbol]));
				else if (first.conflictSymbols)
					this.setHintHighlights(first.conflictSymbols.flatMap(symbol =>
						slots.flatMap((slot, column) => !slot.possibleElem.hidden &&
							(base[first.conflictRow][symbol] & (1 << column)) ?
							[slot.possibilityElems[symbol]] : [])));
				else
					this.setHintHighlights(first.conflictColumn !== undefined ?
						[slots[first.conflictColumn].elem] : slots.map(slot => slot.elem));
			}
			this.say("Your supposition contains a contradiction.");
			this.showHint(stage);
			return;
		}

		var step = nextHintStep(this, base, basePlacements);
		if (!step) {
			if (this.extreme) {
				this.prepareHint();
				var lemma = bestChalkLemma(this, base, basePlacements);
				var exploration = lemma.find(step => step.lemmaStage == "assumption");
				this.hintRequest = { stalled: true, stage: 1, exploration, lemma, supposeSnapshot,
					base, basePlacements, step: null };
				var message = "No deduction available. Press Hint again for a walkthrough.";
				if (exploration) {
					var { row, symbol, column } = exploration;
					var positions = countBits(base[row][symbol]);
					var symbols = base[row].filter(bits => bits & (1 << column)).length;
					if (symbols < positions) {
						var slot = this.rows[row].slots[column];
						this.setHintHighlights([slot.elem]);
						var choices = base[row].flatMap((bits, candidate) =>
							bits & (1 << column) ? [proofSymbolReference(this, row, candidate)] : []);
						message = "Explore the choice of " +
							new Intl.ListFormat("en", { type: "disjunction" }).format(choices) + ".";
					} else {
						this.setHintHighlights(this.rows[row].slots.flatMap((slot, c) =>
							base[row][symbol] & (1 << c) ? [slot.possibilityElems[symbol]] : []));
						message = "Explore the possible positions of " +
							proofSymbolReference(this, row, symbol) + ".";
					}
				}
				this.showHintExplanation(message);
				this.fadeMessage();
			} else {
				console.log("No further deduction is available.");
			}
			return;
		}
		this.prepareHint();
		this.hintRequest = { base, basePlacements, step, stage: 0, supposeSnapshot };
		this.say("A little enlightenment. Consider the highlighted clue.");
		this.showHint(stage);
	}

	this.prepareHint = function() {
		if (this.proof)
			this.closeProof();
		this.clearPracticeMistake();
		this.closeSlotTray();
		this.practiceMode = true;
		this.scoreEligible = false;
		this.stopTimer();
		this.updatePauseControl();
	}

	this.showHintExplanation = function(message) {
		this.rosterPeek = false;
		this.hintExplanation = message;
		this.updateRevealClueControl(true);
		this.proofControls.classList.add("hint-explanation");
		this.proofControls.hidden = false;
		this.proofControls.querySelector(".proof-previous").disabled = true;
		this.proofControls.querySelector(".proof-next").disabled = true;
		this.proofControls.querySelector(".proof-position").textContent = this.suppose ? "Suppose hint" : "Hint";
		this.updateSupposeControls();
		renderProofMessage(this,
			this.proofControls.querySelector(".proof-deduction"), message, false);
	}

	this.updateRevealClueControl = function(available) {
		this.proofControls.querySelector(".proof-reveal").hidden =
			!available || !!this.suppose || !this.extreme || !this.hintRequest?.stalled ||
			!this.originalClues.some(clue => !this.clues.includes(clue));
	}

	this.requestExtremeClue = function() {
		if (!this.extreme || this.gameOver || this.paused || this.suppose ||
		    !this.hintRequest?.stalled)
			return;
		var domains = domainsFromSlots(this);
		var placements = proofPlacementsFromSlots(this);
		var removed = this.originalClues.filter(clue => !this.clues.includes(clue));
		var step = nextHintStep(this, domains, placements, removed);
		var clue = step?.clues?.[0] || removed.find(clue =>
			clue.constrain(copyDomains(domains), (1 << this.rows[0].slots.length) - 1)) || removed[0];
		if (!clue)
			return;
		var index = this.originalClues.indexOf(clue);
		if (this.actionController)
			return this.actionController.requestAction({ type: "reveal-clue", clue: index });
		this.revealExtremeClue(index);
	}

	this.revealExtremeClue = function(index, assist = true) {
		var clue = this.originalClues?.[index];
		if (!this.extreme || !clue || this.clues.includes(clue))
			return false;
		this.recordMoveEvent("reveal-clue", { index });
		this.clearHint();
		this.clues.push(clue);
		this.revealedClues.push(index);
		if (clue.displayType) {
			clue.display = clue.displayType == "horizontal" ?
				this.getHClueSlot() : this.getVClueSlot();
			clue.active = true;
			checkClueDisplay(clue);
		}
		if (assist) {
			if (this.proof)
				this.closeProof();
			this.clearPracticeMistake();
			this.closeSlotTray();
			this.practiceMode = true;
			this.scoreEligible = false;
			this.stopTimer();
			this.updatePauseControl();
			if (clue.applyInitialState)
				clue.applyInitialState();
			if (clue.display) {
				clue.display.classList.add("hint-current");
				this.restoredClueHighlight = clue;
			}
			this.say(clue.display ? "A removed clue has been revealed and highlighted." :
				"A removed starting tile has been revealed.");
		}
		return true;
	}

	this.finishHintNotice = function(accept) {
		var request = this.pendingHint;
		if (!request)
			return;
		this.pendingHint = null;
		this.toggleModal(this.hintNotice, this.explainButton, "Keep solving");
		this.explainButton.focus();
		if (!accept || request.gameIdentity !== this.gameIdentity || this.gameOver)
			return;
		this.hintAcknowledged = true;
		try {
			localStorage.setItem("hintAcknowledged", "true");
		} catch (e) {
			/* Keep the acknowledgement for this page if storage is unavailable. */
		}
		this.hint(request.stage);
	}

	this.setHintHighlights = function(elements) {
		for (var elem of this.hintRequest.highlights || [])
			elem.classList.remove("hint-current");
		this.hintRequest.highlights = elements;
		for (var elem of elements)
			elem.classList.add("hint-current");
	}

	this.clearHint = function() {
		this.savedExplanation = null;
		if (this.restoredClueHighlight) {
			this.restoredClueHighlight.display?.classList.remove("hint-current");
			this.restoredClueHighlight = null;
		}
		if (this.pendingHint)
			this.finishHintNotice(false);
		if (!this.hintRequest)
			return;
		this.setHintHighlights([]);
		this.hintRequest = null;
		this.proofControls.hidden = true;
		this.proofControls.classList.remove("hint-explanation");
		this.updateSupposeControls();
		for (var clue of this.clues)
			if (clue.display)
				clue.display.classList.remove("hint-current");
		this.fadeMessage();
	}

	this.showHint = function(stage) {
		var request = this.hintRequest;
		request.stage = stage;
		var step = request.step;
		if (stage < 3 && step.contradictionChoices) {
			var choices = step.contradictionChoices;
			var trial = step.lemmaTrial;
			var highlighted = stage == 1 ? choices.alternatives : [trial];
			this.setHintHighlights(highlighted.map(({ row, column, symbol }) =>
				this.rows[row].slots[column].possibilityElems[symbol]));
			var message;
			if (stage == 2) {
				message = "Placing " + proofSymbolReference(this, trial.row, trial.symbol) +
					" in column " + (trial.column + 1) + " leads to a contradiction.";
			} else if (choices.column !== undefined) {
				var symbols = choices.alternatives.map(trial =>
					proofSymbolReference(this, trial.row, trial.symbol));
				message = symbols.length == 2 ?
					"Neither " + symbols[0] + " nor " + symbols[1] + " can occupy column " + (choices.column + 1) + "." :
					"No remaining tile can occupy column " + (choices.column + 1) + ".";
			} else {
				message = "Every remaining position for " + proofSymbolReference(this, choices.row, choices.symbol) +
					" leads to a contradiction.";
			}
			this.showHintExplanation(message);
			return;
		}
		if (stage < 3 && request.contradictionSteps && step.lemmaTrial) {
			var { row, symbol, column } = step.lemmaTrial;
			var slots = this.rows[row].slots;
			this.setHintHighlights(stage == 1 ? slots.flatMap((slot, c) =>
				request.base[row][symbol] & (1 << c) ? [slot.possibilityElems[symbol]] : []) :
				[slots[column].possibilityElems[symbol]]);
			this.showHintExplanation(stage == 1 ?
				"To see why your supposition conflicts, explore the positions of " +
					proofSymbolReference(this, row, symbol) + "." :
				"Placing " + proofSymbolReference(this, row, symbol) +
					" in column " + (column + 1) + " leads to a contradiction.");
			return;
		}
		if (stage < 3) {
			for (var clue of step.clues)
				clue.display.classList.add("hint-current");
			if (stage == 2)
				this.showHintExplanation(step.message);
			return;
		}
		var steps = request.contradictionSteps ||
			buildHintSteps(this, step, request.base, request.basePlacements, request.lemma);
		if (!steps.length)
			return;
		steps[steps.length - 1].conclusion = true;
		this.clearHint();
		this.proof = {
			hint: true,
			supposeSnapshot: request.supposeSnapshot,
			steps: steps,
			base: request.base,
			basePlacements: request.basePlacements,
			position: 1,
			continueGame: true,
		};
		this.openProofDisplay();
	}

	this.startProof = function(failedSlot, failedValue, continueGame) {
		var base = domainsFromSlots(this);
		var basePlacements = proofPlacementsFromSlots(this);
		var steps = buildProofSteps(this, base, basePlacements,
			failedSlot, failedValue);
		if (!steps.length)
			return;
		this.proof = {
			steps: steps,
			base: base,
			basePlacements: basePlacements,
			position: 1,
			failedSlot: failedSlot,
			failedValue: failedValue,
			continueGame: !!continueGame,
		};
		this.openProofDisplay();
	}

	this.openProofDisplay = function() {
		this.rosterPeek = false;
		if (!this.proof.supposeSnapshot)
			this.leaveSuppose();
		else {
			document.body.classList.remove("suppose-active");
			for (var row of this.rows)
				for (var slot of row.slots)
					slot.elem.classList.remove("suppose-placed");
		}
		this.proofControls.hidden = false;
		this.updateSupposeControls();
		this.updateRevealClueControl(false);
		document.body.classList.add("proof-active");
		if (!this.proof.recap)
			this.explainButton.disabled = false;
		this.showProofPosition();
	}

	this.explainLoss = function() {
		if (this.proof) {
			this.closeProof();
			return;
		}
		if (!this.pendingProof) {
			this.hint(this.hintRequest ? this.hintRequest.stage + 1 : 1);
			return;
		}
		var request = this.pendingProof;
		this.pendingProof = null;
		this.startProof(request.failedSlot, request.failedValue,
			request.continueGame);
	}

	this.closeProof = function() {
		if (!this.proof)
			return;
		var proof = this.proof;
		if (proof.recap && this.recap)
			this.recap.bookmark = proof.steps[proof.position - 1]?.resume ||
				{ steps: proof.steps, position: proof.position };
		for (var i = 0; i < this.clues.length; i++)
			if (this.clues[i].display)
				this.clues[i].display.classList.remove("proof-current");
		this.pendingProof = proof.hint || proof.recap ? null : {
			continueGame: proof.continueGame,
			failedSlot: proof.failedSlot,
			failedValue: proof.failedValue,
		};
		if (proof.loss) {
			const { row, column, symbol } = proof.loss;
			this.pendingProof = { failedSlot: this.rows[row].slots[column],
				failedValue: symbol, continueGame: false };
		}
		this.proof = null;
		if (proof.supposeSnapshot && this.suppose) {
			this.suppose.displayed = null;
			document.body.classList.add("suppose-active");
		}
		this.updateSupposeControls();
		this.proofControls.hidden = true;
		document.body.classList.remove("proof-active");
		this.explainButton.classList.remove("active");
		this.explainButton.setAttribute("aria-pressed", "false");
		if (proof.recap) {
			this.timerText.textContent = proof.savedTimer.text;
			this.timer.classList[proof.savedTimer.zen ? "add" : "remove"]("zen");
			this.timer.title = proof.savedTimer.title;
			this.timer.setAttribute("aria-label", this.timer.title);
			for (const clue of this.clues)
				if (clue.display)
					checkClueDisplay(clue);
			for (const row of this.rows) {
				row.elem.classList.remove("pencil-conflict");
				for (const slot of row.slots) {
					renderTileSymbol(slot.singleElem, slot.symbol());
					if (slot.single)
						slot.displaySingle();
					else {
						slot.displayPossible();
						slot.reveal();
					}
				}
			}
			if (this.pendingProof) {
				const { failedSlot, failedValue } = this.pendingProof;
				failedSlot.possibilityElems[failedValue].classList.add("failed-action");
			}
			this.explainButton.disabled = !proof.loss;
			return;
		}
		if (proof.continueGame)
			this.restorePlayDisplay();
		else
			this.revealSolution();
		if (proof.hint)
			this.explainButton.disabled = false;
		else
			proof.failedSlot.possibilityElems[proof.failedValue].classList.add(
				"failed-action");
	}

	this.restorePlayDisplay = function() {
		for (var i = 0; i < this.rows.length; i++) {
			for (var j = 0; j < this.rows[i].slots.length; j++) {
				var slot = this.rows[i].slots[j];
				if (slot.single)
					slot.displaySingle();
				else
					slot.displayPossible();
			}
			this.rows[i].clearPencilDisplay();
		}
		if (this.suppose)
			this.renderSuppose();
	}

	this.clearPracticeMistake = function() {
		if (!this.practiceMistake)
			return;
		for (var i = 0; i < this.practiceMistake.clueStates.length; i++) {
			var state = this.practiceMistake.clueStates[i];
			state.clue.active = state.active;
			state.clue.display.classList.remove("contradiction",
				"proof-current");
			checkClueDisplay(state.clue);
		}
		this.hClues.classList.remove("solution");
		this.vClues.classList.remove("solution");
		for (var row = 0; row < this.rows.length; row++)
			for (var col = 0; col < this.rows[row].slots.length; col++) {
				var slot = this.rows[row].slots[col];
				slot.singleElem.classList.remove("failed-action");
				for (var value = 0; value < slot.possibilityElems.length;
				     value++)
					slot.possibilityElems[value].classList.remove(
						"failed-action");
			}
		this.pendingProof = null;
		this.practiceMistake = null;
		this.explainButton.disabled = this.gameOver;
		this.messages.classList.remove("lost");
		this.say("");
	}

	// Work from the recorded board and stop at the specific placement
	// named in the note. Keep this detour out of the recorded moves.
	this.explainRecapPlacement = function(note) {
		const { steps, position } = this.proof;
		const resume = { steps, position };
		const path = steps.slice(0, position);
		let board = note.hint.base || note.event || note;
		const clock = note.clock || board;
		if (!board.placements)
			board = { ...board, placements: this.recapPlacements(board.domains) };
		const append = step => {
			board = materializeHintStep(this, step, board.domains, board.placements);
			path.push(board);
		};
		if (note.hint.cases)
			path.push(...this.recapEitherWay(board, note));
		const { deductions = [], target, discard, followup, restrictions, placement } = note.hint;
		// Show just the candidates removed by each link in the argument.
		// For an intersection the clues narrow the same tile. A parity
		// chain carries the restriction from one neighbor to the next.
		if (restrictions) {
			for (const premise of note.hint.premises || [])
				path.push({ ...premise, domains: board.domains, placements: board.placements });
			for (const { row, symbol, clue, clues = [clue], mask, message } of restrictions)
				append({ row, symbol, clue, clues, rule: "clue", placement: false,
					removed: board.domains[row][symbol] & ~mask, message });
			append({ ...placement, rule: "only-position", placement: true, clues: [], removed: 0 });
		}
		const reached = () => target && (discard ?
			!(board.domains[target.row][target.symbol] & (1 << target.column)) :
			board.placements[target.row] & (1 << target.symbol));
		// A clue may force the named move through another tile. Follow
		// just that row, stopping as soon as the named move is settled.
		const drain = row => {
			while (!reached()) {
				const step = nextForcedProofStep([board.domains[row]], [board.placements[row]]);
				if (!step)
					break;
				append({ ...step, row });
			}
		};
		for (const [i, { row, symbol, clue, mask }] of deductions.entries()) {
			if (board.placements[row] & (1 << symbol))
				continue;
			// An observation can remove several positions that the hint
			// system explains one at a time.
			do {
				const step = clueProofSteps(this, clue, board.domains).find(s =>
					s.row === row && s.symbol === symbol);
				if (!step)
					break;
				for (const part of recapClueSteps(this, step, board.domains)) {
					append(part);
					if (reached())
						break;
				}
			} while (!reached() && mask && (board.domains[row][symbol] & ~mask));
			if (reached())
				break;
			const column = singleBitIndex(board.domains[row][symbol]);
			if (column !== null && !(board.placements[row] & (1 << symbol)))
				append({ row, symbol, column, placement: true, rule: "only-position", clues: [], removed: 0 });
			if (followup && !i)
				drain(row);
		}
		if (target)
			drain(target.row);
		if (path.length === position)
			return;
		for (let i = position; i < path.length; i++) {
			path[i].clock = clock;
			path[i].resume = resume;
			path[i].category = "Hint · " + (i - position + 1) + " of " + (path.length - position);
		}
		this.proof.steps = path;
		this.proof.position++;
	}

	// Link the two recorded boards in both directions. Resolve positions
	// in the current path, which may include extra notes or trial steps.
	this.renderRecapMessage = function(elem, step) {
		const proof = this.proof;
		const event = s => s.event?.type === "suppose-keep" ? s.clock : s.event;
		const current = step ? event(step) : proof.initial;
		const earlier = step?.earlier;
		const message = step ? step.message : "Starting position.";
		const wrapper = renderProofMessage(this, elem, earlier ?
			message.slice(0, message.lastIndexOf(earlier.label)) : message);
		const link = (label, to) => {
			const button = document.createElement("button");
			button.type = "button";
			button.className = "recap-jump";
			button.textContent = label;
			button.onclick = () => {
				proof.position = to;
				this.showProofPosition();
				elem.querySelector(".recap-jump").focus();
			};
			wrapper.append(button, document.createTextNode("."));
		};
		if (earlier) {
			const to = earlier.event === proof.initial ? 0 :
				proof.steps.findIndex(s => event(s) === earlier.event) + 1;
			// An intermediate move inside a folded Apply has no step.
			if (to || earlier.event === proof.initial)
				link(earlier.label, to);
			else
				wrapper.appendChild(document.createTextNode(earlier.label + "."));
		}
		if (!current)
			return;
		for (const [i, later] of proof.steps.entries()) {
			if (later.earlier?.event !== current)
				continue;
			later.earlier.clue.display?.classList.add("proof-current");
			appendProofSymbols(this, wrapper, " " + later.earlier.message);
			link(later.heading.toLowerCase(), i + 1);
		}
	}

	this.showProofPosition = function() {
		if (!this.proof)
			return;
		for (var i = 0; i < this.clues.length; i++)
			if (this.clues[i].display)
				this.clues[i].display.classList.remove("proof-current");

		var position = this.proof.position;
		if (this.proof.recap) {
			const current = this.proof.steps[position - 1];
			this.showRecapTime(current ? current.clock || current.event : this.proof.initial);
			this.updateGameTools();
		}
		var positionElem = this.proofControls.querySelector(
			".proof-position");
		var deductionElem = this.proofControls.querySelector(
			".proof-deduction");
		positionElem.title = "";
		if (position == 0) {
			this.renderProofDomains(this.proof.base,
				this.proof.basePlacements);
			positionElem.textContent = this.proof.recap ? "Recap · Start" : "Before the proof";
			if (this.proof.recap)
				this.renderRecapMessage(deductionElem);
			else
				deductionElem.textContent = this.proof.hint ?
					(this.proof.supposeSnapshot ? "The Suppose board as it stood." : "The board as it stood.") :
					"The board as it stood before the mistake.";
		} else {
			var step = this.proof.steps[position - 1];
			if (step.chalkBase)
				this.renderChalkProof(step);
			else
				this.renderProofDomains(step.domains, step.placements, step);
			if (step.conflictRow !== undefined)
				this.rows[step.conflictRow].elem.classList.add("pencil-conflict");
			if (this.proof.recap) {
				if (step.failure) {
					const { row, column, symbol } = step.failure;
					this.rows[row].slots[column].possibilityElems[symbol].classList.add("failed-action");
				}
				// A standalone observation sits between moves and has no number.
				positionElem.textContent = step.category && !step.event ? step.category :
					(step.hypothetical ? "What if?" : step.category || "Recap") + " · " + step.heading;
				if (step.category && step.event) {
					positionElem.title = positionElem.textContent;
					positionElem.textContent = step.category + " · " + step.heading.replace(/^Move /, "");
				}
			} else if (step.conclusion) {
				positionElem.textContent = step.contradiction ? "Contradiction" : "Conclusion";
			} else if (step.walkthroughNumber) {
				positionElem.textContent = "Step " + step.walkthroughNumber +
					(step.lemmaStage == "start" ? " — Lemma" :
					 step.lemmaStage == "end" ? " — Lemma proved" : "");
			} else {
				positionElem.textContent = "Step " + position + " of " +
					this.proof.steps.length;
			}
			if (this.proof.recap)
				this.renderRecapMessage(deductionElem, step);
			else
				renderProofMessage(this, deductionElem, step.message,
					step.conclusion && !step.stalled, step.contradicts);
			for (var i = 0; i < step.clues.length; i++)
				step.clues[i].display?.classList.add("proof-current");
		}
		if (this.proof.supposeSnapshot)
			positionElem.textContent = "Suppose hint · " + positionElem.textContent;
		this.proofControls.querySelector(".proof-previous").disabled =
			position == 0;
		this.proofControls.querySelector(".proof-next").disabled =
			position == this.proof.steps.length;
	}

	this.moveProof = function(direction) {
		if (!this.proof || this.proofControls.hidden)
			return;
		var position = this.proof.position + direction;
		if (position < 0 || position > this.proof.steps.length)
			return;
		const resume = this.proof.steps[this.proof.position - 1]?.resume;
		if (resume && position === resume.position)
			this.proof.steps = resume.steps;
		this.proof.position = position;
		this.playSound("clue");
		this.showProofPosition();
	}

	this.supposeModel = function(state = this.suppose) {
		return new SupposeModel(this, state);
	}

	/* Nested explorations. All hypothetical moves stay in
	 * domains; Slot.value and the committed board are never modified. */
	this.hasSupposeConflict = function() {
		return !!this.suppose?.sharedConflicts.some(Boolean);
	}

	/* Choose between deduction and contradiction hints only after the
	 * player has accepted assistance. This check is not an explanation. */
	this.supposeMatchesSolution = function() {
		return this.rows.every((row, r) => row.slots.every((slot, c) =>
				this.suppose.domains[r][slot.value] & (1 << c)));
	}

	/* Metadata for the displayed step, shared by rendering and snapshots. */
	this.supposePositionInfo = function() {
		return this.supposeModel().positionInfo();
	}

	this.supposeSnapshot = function() {
		return this.supposeModel().snapshot();
	}

	this.enterSuppose = function(button, move) {
		if (this.actionController?.joinRequest) return;
		if (this.supposeReplay || this.gameOver || this.paused ||
		    this.proof || this.pendingSeed !== undefined)
			return;
		if (this.suppose && (!this.suppose.assumption || this.suppose.pending || this.hasSupposeConflict()))
			return;
		this.rosterPeek = false;
		if (this.suppose && this.actionController)
			return this.actionController.requestBranchAction({ type: "nest", ...(move ? { move } : {}) });
		this.clearSupposeResult();
		var parent = this.suppose;
		this.recordMoveEvent("suppose-enter");
		this.supposeLauncher = button || this.supposeButton;
		this.clearHint();
		this.clearPracticeMistake();
		this.closeSlotTray();
		var model = this.supposeModel();
		model.enter();
		this.suppose = model.suppose;
		document.body.classList.add("suppose-active");
		this.actionController?.requestHover(null);
		if (!parent)
			this.actionController?.startBranch();
		this.updateSupposeControls();
		this.updateActionCursor();
		this.renderSuppose();
		if (move)
			this.applySupposeAction(this.rows[move.row].slots[move.column], move.value, move.type);
	}

	this.updateSupposeControls = function() {
		if (this.paused)
			this.cancelSupposeRewind();
		this.supposeControls.hidden = !!this.proof ||
			!!this.hintRequest?.supposeSnapshot && !this.proofControls.hidden ||
			!this.suppose && !this.supposeResult;
		if (this.suppose)
			this.explainButton.disabled = !this.proof &&
				(this.paused || !!this.actionController?.replay || !!this.suppose.pending);
		this.updateGameTools();
	}

	this.saveSupposeStep = function(move = null) {
		return this.supposeModel().saveSupposeStep(move);
	}

	this.supposeMoveMessage = function({ row, column, symbol, discard }, first = false) {
		return this.supposeModel().supposeMoveMessage({ row, column, symbol, discard }, first);
	}

	this.applySupposeAction = function(slot, symbol, action) {
		if (this.actionController?.joinRequest) return;
		if (!this.suppose || this.proof || this.suppose.pending || this.hasSupposeConflict() || this.paused || this.gameOver || slot.single)
			return;
		if (this.actionController)
			return this.actionController.requestBranchAction({ type: action == "remove" ? "remove" : "place",
				row: this.rows.indexOf(slot.row), column: slot.row.slots.indexOf(slot), value: symbol });
		var row = this.rows.indexOf(slot.row), column = slot.row.slots.indexOf(slot);
		var discard = action == "remove";
		var model = this.supposeModel();
		model.applySupposeAction(slot, symbol, action);
		if (!model.sound) return;
		this.playSound(model.sound);
		this.recordMoveEvent("suppose-move", { row, column, symbol, discard });
		this.renderSuppose();
	}

	this.toggleSupposeClue = function(clue) {
		if (this.actionController?.joinRequest) return;
		if (this.paused || this.proof || !this.suppose || this.suppose.pending || this.hasSupposeConflict() || !clue.active)
			return;
		if (this.actionController) {
			var index = this.clues.indexOf(clue);
			return this.actionController.requestBranchAction({ type: "clue", clue: index,
				dismissed: !this.suppose.dismissed.includes(index) });
		}
		var model = this.supposeModel();
		model.toggleSupposeClue(clue);
		if (model.sound) this.playSound(model.sound);
		this.renderSuppose();
	}

	/* Only judge a clue once all of its symbols have been placed. */
	this.supposeClueSatisfied = function(clue) {
		return this.supposeModel().supposeClueSatisfied(clue);
	}

	this.dismissSupposeClues = function() {
		return this.supposeModel().dismissSupposeClues();
	}

	this.moveSuppose = function(offset) {
		if (this.actionController?.joinRequest) return;
		this.cancelSupposeRewind();
		if (!this.suppose || this.suppose.pending || this.paused)
			return;
		if (this.actionController) {
			var position = Math.max(0, Math.min(this.suppose.history.length - 1, this.suppose.position + offset));
			if (position === this.suppose.position) return;
			return this.actionController.requestBranchAction({ type: "navigate", position });
		}
		var state = this.suppose;
		var position = Math.max(0, Math.min(state.history.length - 1, state.position + offset));
		if (position == state.position)
			return;
		this.closeSlotTray();
		this.supposeModel().moveSuppose(offset);
		this.recordMoveEvent("suppose-rewind");
		this.renderSuppose();
	}

	this.supposeRewindTarget = function() {
		return this.supposeModel().supposeRewindTarget();
	}

	this.cancelSupposeRewind = function() {
		clearTimeout(this.supposeRewindTimer);
		this.supposeRewindTimer = null;
	}

	this.rewindSupposeConflict = function() {
		if (this.actionController?.joinRequest) return;
		this.cancelSupposeRewind();
		if (!this.suppose || this.suppose.pending || this.paused)
			return;
		if (this.actionController)
			return this.actionController.requestBranchAction({ type: "rewind" });
		var target = this.supposeRewindTarget();
		if (!target)
			return;
		/* A branch's initial position is its parent's current position.
		 * Cross that boundary without spending another beat on the same board. */
		while (this.suppose !== target.state && !this.suppose.position)
			this.backOutSuppose();
		if (this.suppose !== target.state || this.suppose.position > target.position)
			this.moveSuppose(-1);
		this.suppose.history.length = this.suppose.position + 1;
		this.renderSuppose();
		/* Recompute the destination each time: shared moves may have exposed
		 * an earlier conflict while we were stepping backwards. */
		if (this.suppose !== target.state || this.suppose.position > target.position)
			this.supposeRewindTimer = setTimeout(() => this.rewindSupposeConflict(), 300);
		else
			this.supposeControls.querySelector(".suppose-back-out").focus();
	}

	this.restoreSuppose = function(state) {
		this.clearSupposeResult();
		this.suppose = state;
		document.body.classList.add("suppose-active");
		this.updateActionCursor();
		this.reconcileSuppose();
	}

	/* Intersect every saved position so rewinding cannot resurrect a
	 * possibility removed from the shared board. Keep empty domains: they
	 * explain where the private exploration now contradicts real moves. */
	this.reconcileSuppose = function() {
		if (!this.suppose)
			return;
		var oldConflicts = Object.keys(this.suppose.sharedConflictMessages).length;
		this.supposeModel().reconcile();
		if (Object.keys(this.suppose.sharedConflictMessages).length > oldConflicts)
			this.playSound("practice-mistake");
		this.renderSuppose();
	}

	this.markSupposeConflict = function(tile, conflict, message = "", discarded = false) {
		if (conflict) {
			tile.classList.add("suppose-conflict");
			tile.classList[discarded ? "add" : "remove"]("suppose-conflict-discarded");
			tile.title = message;
		} else if (tile.classList.contains("suppose-conflict")) {
			tile.classList.remove("suppose-conflict", "suppose-conflict-discarded");
			tile.title = "";
		}
	}

	this.renderSuppose = function() {
		var snapshot = this.proof?.supposeSnapshot || this.hintRequest ?
			JSON.stringify(this.supposeSnapshot()) : null;
		if (this.proof?.supposeSnapshot) {
			if (this.proof.supposeSnapshot === snapshot) {
				document.body.classList.remove("suppose-active");
				this.showProofPosition();
				this.updateSupposeControls();
				return;
			}
			this.closeProof();
			return;
		}
		if (this.hintRequest && this.hintRequest.supposeSnapshot !== snapshot)
			this.clearHint();
		var state = this.suppose;
		var previous = state.displayed;
		state.displayed = copyDomains(state.domains);
		for (var r = 0; r < this.rows.length; r++) {
			var row = this.rows[r];
			row.elem.classList.remove("pencil-conflict");
			if (state.sharedConflicts[r])
				row.elem.classList.add("pencil-conflict");
			for (var c = 0; c < row.slots.length; c++) {
				var slot = row.slots[c];
				for (var tile of [slot.singleElem, ...slot.possibilityElems])
					this.markSupposeConflict(tile, false);
				if (slot.single) {
					slot.elem.classList.remove("suppose-placed");
					continue;
				}
				var placed = state.domains[r].findIndex(bits => bits == (1 << c));
				slot.elem.classList.remove("suppose-placed");
				if (placed >= 0) {
					slot.elem.classList.add("suppose-placed");
					if (!previous || previous[r][placed] != (1 << c)) {
						renderTileSymbol(slot.singleElem, slot.symbols[placed]);
						slot.displaySingle(previous ? slot.possibilityElems[placed] : null, true);
					}
				} else {
					slot.singleElem.hidden = true;
					slot.possibleElem.hidden = false;
				}
				slot.possibleElem.className = "";
				for (var v = 0; v < slot.possibilityElems.length; v++) {
					var tile = slot.possibilityElems[v];
					tile.className = "possibility";
					tile.classList.remove("suppose-removed");
					if (!(state.base[r][v] & (1 << c)))
						tile.className += " dead-possibility";
					else if (!(state.domains[r][v] & (1 << c)))
						tile.classList.add("suppose-removed");
				}
			}
		}
		for (var [r, row] of this.rows.entries())
			for (var [c, slot] of row.slots.entries())
				for (var v = 0; v < slot.possibilityElems.length; v++) {
					if (!(state.conflictTiles[r][v] & (1 << c)))
						continue;
					/* Once shared play places a symbol, show its conflict
					 * there, not at superseded tentative placements. */
					var shared = state.base[r][v];
					if (shared && !(shared & (shared - 1)) && shared != (1 << c))
						continue;
					var message = shared & (1 << c) ?
						"Another player placed this tile; you had discarded it." :
						"Another player discarded this tile; your supposition needed it.";
					this.markSupposeConflict(slot.possibilityElems[v], true, message,
						!(state.base[r][v] & (1 << c)));
					if (slot.single && slot.value == v)
						this.markSupposeConflict(slot.singleElem, true, message);
				}
		for (var [index, clue] of this.clues.entries()) {
			if (!clue.display)
				continue;
			clue.display.classList.remove("suppose-dismissed");
			if (state.dismissed.includes(index))
				clue.display.classList.add("suppose-dismissed");
		}
		var branch = this.actionController?.branchForPlayer();
		var shared = branch?.participants.length > 1;
		var message = state.pending ? "Waiting for the host to apply these moves." : state.message ||
			"Choose or discard a tile to begin your supposition.";
		var sharedConflict = this.hasSupposeConflict();
		/* Later deductions inherit the conflict, but retain their own
		 * descriptions. Explain it at the step which introduced it. */
		var info = this.supposePositionInfo();
		var stepConflict = Object.entries(state.sharedConflictMessages).find(([tile]) =>
			!info.previousConflicts[tile]);
		if (!state.pending && stepConflict)
			message = stepConflict[1];
		renderProofMessage(this, this.supposeControls.querySelector(".suppose-assumption"), message, false);
		var position = this.supposeControls.querySelector(".proof-position");
		position.textContent = (state.position ? "· Step " + info.label :
			info.nested ? "· Nested" : "") + (sharedConflict ? " · Conflict" : "");
		position.hidden = !position.textContent;
		position.title = position.textContent;
		this.renderSupposeReminder(state.assumption);
		var watchers = branch?.participants.filter(id => id != this.actionController.playerId) || [];
		var names = watchers.map(id => this.actionController.players.find(player => player.id == id)?.name || "Player");
		var presence = this.supposeControls.querySelector(".suppose-watchers");
		presence.hidden = !watchers.length;
		var leave = this.supposeControls.querySelector(".suppose-leave");
		leave.hidden = !shared;
		leave.disabled = !!state.pending;
		var eye = presence.querySelector("button");
		if (!watchers.length) eye.setAttribute("aria-expanded", "false");
		eye.setAttribute("aria-label", "Participating: " + names.join(", "));
		var roster = presence.querySelector(".suppose-watcher-names");
		roster.replaceChildren(...watchers.map((id, index) => {
			var entry = document.createElement("span");
			entry.className = "suppose-participant";
			var color = document.createElement("span");
			color.className = "suppose-participant-color";
			color.setAttribute("aria-hidden", "true");
			color.style.setProperty("background-color", this.actionController.colorForPlayer(id));
			var name = document.createElement("span");
			name.className = "suppose-participant-name";
			name.textContent = names[index];
			entry.append(color, name);
			return entry;
		}));
		this.updateSupposeControls();
		this.supposeControls.querySelector(".proof-previous").disabled = !!state.pending || !state.position;
		this.supposeControls.querySelector(".proof-next").disabled = !!state.pending || state.position == state.history.length - 1;
		var target = this.supposeRewindTarget();
		var rewind = this.supposeControls.querySelector(".suppose-rewind");
		rewind.hidden = !target;
		rewind.disabled = !!state.pending;
		if (target)
			rewind.title = "Discard conflicting steps and return to " + (target.position ?
				"step " + target.state.history[target.position].label :
				"the start of the supposition");
		var accept = this.supposeControls.querySelector(".suppose-accept");
		accept.hidden = this.hasSupposeConflict();
		accept.textContent = state.parent ? "Keep moves" : "Apply moves";
		accept.title = state.parent ? "Keep these moves in the enclosing supposition" :
			"Apply the moves through this step to the real board";
		accept.disabled = !!state.pending || !state.parent && !!this.actionController?.replay || !state.position && !state.dismissed.length;
		this.supposeControls.querySelector(".suppose-reject").hidden = this.hasSupposeConflict();
		this.supposeControls.querySelector(".suppose-reject").disabled = !!state.pending || !state.parent && !!this.actionController?.replay || !state.assumption;
		var backOut = this.supposeControls.querySelector(".suppose-back-out");
		backOut.title = !shared ? "" : state.parent ? "Return everyone to the enclosing supposition" :
			"Return everyone to the real board with no changes";
		backOut.disabled = !!state.pending;
		if (this.expandedSlot)
			this.renderSlotTray();
		for (var elem of this.hintRequest?.highlights || [])
			elem.classList.add("hint-current");
	}

	/* Once an exploration becomes real, use the usual move checking and
	 * propagation. Stop at the first mistake, including in practice mode. */
	this.cancelSupposeReplay = function() {
		var replay = this.supposeReplay;
		if (!replay)
			return;
		this.supposeReplay = null;
		clearTimeout(replay.timer);
		replay.wake?.();
		this.updatePauseControl();
		this.updateSupposeControls();
		this.explainButton.disabled = this.gameOver && !this.pendingProof;
	}

	this.acceptSuppose = async function() {
		if (this.actionController?.joinRequest) return;
		if (!this.suppose || this.suppose.pending || this.hasSupposeConflict() || this.paused ||
		    !this.suppose.parent && this.actionController?.replay)
			return;
		if (this.actionController)
			return this.actionController.requestBranchAction({ type: "apply" });
		var state = this.suppose;
		this.recordMoveEvent("suppose-keep");
		var steps = state.history.slice(1, state.position + 1);
		if (state.parent) {
			this.supposeModel().keep();
			this.backOutSuppose();
			this.playSound("clue");
			return;
		}
		this.leaveSuppose();
		var replay = this.supposeReplay = {};
		this.updatePauseControl();
		this.updateSupposeControls();
		this.explainButton.disabled = true;
		var wait = () => new Promise(resolve => {
			replay.wake = resolve;
			replay.timer = setTimeout(resolve, 300);
		});
		try {
			for (var i = 0; i < steps.length; i++) {
				if (i)
					await wait();
				while (this.supposeReplay === replay && this.paused)
					await wait();
				if (this.supposeReplay !== replay || this.gameOver)
					return;
				var move = steps[i].move;
				var slot = this.rows[move.row].slots[move.column];
				if (slot.single || !slot.possible[move.symbol])
					continue;
				this.applyTileAction(slot, move.symbol, move.discard ? "remove" : "place");
				/* Practice mode reports mistakes without ending the game. */
				if ((slot.value == move.symbol) == move.discard || this.gameOver)
					return;
			}
			this.withEffectsSuppressed(() => {
				for (var index of state.dismissed)
					this.applyClueAction(this.clues[index], false);
			});
		} finally {
			if (this.supposeReplay === replay)
				this.cancelSupposeReplay();
		}
	}

	this.rejectSuppose = function() {
		if (this.actionController?.joinRequest) return;
		if (!this.suppose?.assumption || this.suppose.pending || this.hasSupposeConflict() || this.paused ||
		    !this.suppose.parent && this.actionController?.replay)
			return;
		if (this.actionController)
			return this.actionController.requestBranchAction({ type: "reject" });
		var assumption = this.suppose.assumption;
		var nested = !!this.suppose.parent;
		this.recordMoveEvent("suppose-reject", { ...assumption });
		this.backOutSuppose();
		this.requestTileAction(this.rows[assumption.row].slots[assumption.column],
			assumption.symbol, assumption.discard ? "place" : "remove");
		if (!nested && !this.recap)
			this.showSupposeResult({ ...assumption, discard: !assumption.discard });
	}

	this.renderSupposeReminder = function(assumption) {
		var reminder = this.supposeControls.querySelector(".suppose-reminder");
		reminder.hidden = !assumption;
		if (assumption) {
			var { row, symbol, discard } = assumption;
			var tile = document.createElement("span");
			tile.className = "proof-tile " + this.rows[row].familyClass;
			tile.setAttribute("data-discard", String(discard));
			renderTileSymbol(tile, this.rows[row].slots[0].symbols[symbol]);
			reminder.replaceChildren(tile);
			var assumptionText = proofMessageText(this, this.supposeMoveMessage(assumption, true));
			reminder.title = assumptionText;
			reminder.setAttribute("aria-label", assumptionText);
		}
	}

	/* A completed rejection is a receipt, not an active supposition. */
	this.showSupposeResult = function(move) {
		if (this.suppose || this.proof)
			return;
		this.supposeResult = move;
		document.body.classList.add("suppose-result");
		this.supposeControls.classList.add("suppose-result");
		this.supposeControls.querySelector(".proof-previous").disabled = true;
		this.supposeControls.querySelector(".proof-next").disabled = true;
		this.renderSupposeReminder({ ...move, discard: !move.discard });
		this.supposeControls.querySelector(".suppose-label").textContent = "Rejected:";
		this.supposeControls.querySelector(".proof-position").hidden = true;
		var tile = proofSymbolReference(this, move.row, move.symbol);
		var message = "Therefore " + tile + (move.discard ? " cannot" : " must") +
			" be in column " + (move.column + 1) + ".";
		renderProofMessage(this, this.supposeControls.querySelector(".suppose-assumption"),
			message, false);
		this.updateSupposeControls();
	}

	this.clearSupposeResult = function() {
		if (!this.supposeResult)
			return;
		this.supposeResult = null;
		document.body.classList.remove("suppose-result");
		this.supposeControls.classList.remove("suppose-result");
		this.supposeControls.querySelector(".suppose-label").textContent = "Suppose";
		this.updateSupposeControls();
	}

	var dismissSupposeExplanation = () => {
		if (this.proof?.supposeSnapshot)
			this.closeProof();
		this.clearHint();
		this.clearSupposeResult();
	}

	/* Discard one level for everyone in the supposition. */
	this.backOutSuppose = function() {
		if (this.actionController?.pendingSolo) return;
		dismissSupposeExplanation();
		if (this.actionController?.ready && this.suppose) {
			/* At the top of a private branch we can leave without
			 * waiting for the host to acknowledge our last move. */
			var shared = this.actionController.branchForPlayer()?.participants.length > 1;
			if (!this.suppose.parent && !shared)
				return this.leaveSuppose();
			return this.actionController.requestBranchAction({ type: "back-out" });
		}
		this.cancelSupposeRewind();
		if (!this.suppose || this.suppose.pending) return;
		this.recordMoveEvent("suppose-leave", { all: false });
		if (!this.suppose.parent)
			return restoreRealBoard();
		this.closeSlotTray();
		var displayed = this.suppose.displayed;
		this.suppose = this.suppose.parent;
		this.suppose.displayed = displayed;
		this.renderSuppose();
	}

	/* Leave the group at any depth without moving the other players. */
	this.leaveSuppose = function() {
		if (this.actionController?.ready && this.suppose)
			return this.actionController.requestBranchAction({ type: "leave" });
		this.clearSuppose();
	}

	/* The controller can close our view without sending another request. */
	this.clearSuppose = function() {
		dismissSupposeExplanation();
		this.cancelSupposeRewind();
		if (!this.suppose) return;
		this.recordMoveEvent("suppose-leave", { all: true });
		restoreRealBoard();
	}

	var restoreRealBoard = () => {
		this.closeSlotTray();
		this.suppose = null;
		this.supposeControls.querySelector(".suppose-watchers button").setAttribute("aria-expanded", "false");
		document.body.classList.remove("suppose-active");
		for (var row of this.rows)
			for (var slot of row.slots) {
				slot.elem.classList.remove("suppose-placed");
				for (var tile of [slot.singleElem, ...slot.possibilityElems])
					this.markSupposeConflict(tile, false);
				if (!slot.single)
					renderTileSymbol(slot.singleElem, slot.symbols[slot.value]);
				for (var tile of slot.possibilityElems)
					tile.classList.remove("suppose-removed");
			}
		for (var clue of this.clues)
			clue.display?.classList.remove("suppose-dismissed");
		this.restorePlayDisplay();
		this.explainButton.disabled = this.gameOver && !this.pendingProof;
		this.updateSupposeControls();
		this.updateActionCursor();
		(this.supposeLauncher || this.supposeButton).focus();
	}

	this.openSlotTray = function(slot) {
		if (this.gameOver || this.paused || this.proof || slot.single)
			return;
		this.closeSlotTray();
		this.expandedSlot = slot;
		this.animateSlotTray = true;
		slot.elem.classList.add("expanded");
		setDialogOpen(this.slotTray, true);
		this.renderSlotTray();
		this.slotTrayTiles.find(tile => !tile.disabled)?.focus({ preventScroll: true });
	}

	this.closeSlotTray = function() {
		if (this.expandedSlot)
			this.expandedSlot.elem.classList.remove("expanded");
		this.expandedSlot = null;
		setDialogOpen(this.slotTray, false);
		this.slotTray.classList.remove(
			"opening");
	}

	this.positionSlotTray = function() {
		var animate = this.animateSlotTray;
		this.animateSlotTray = false;
		if (!this.expandedSlot || typeof innerWidth == "undefined")
			return;
		var target = this.expandedSlot.elem;
		var panel = this.slotTray;
		if (!target.getBoundingClientRect || !panel.getBoundingClientRect)
			return;
		var targetRect = target.getBoundingClientRect();
		var panelRect = panel.getBoundingClientRect();
		var margin = 8;
		var left = targetRect.left + targetRect.width / 2 -
			panelRect.width / 2;
		var top = targetRect.top + targetRect.height / 2 -
			panelRect.height / 2;
		left = Math.max(margin,
			Math.min(left, innerWidth - panelRect.width - margin));
		top = Math.max(margin,
			Math.min(top, innerHeight - panelRect.height - margin));
		panel.style.left = left + "px";
		panel.style.top = top + "px";
		if (animate && panel.style.setProperty) {
			panel.style.setProperty("--tray-start-x",
				(targetRect.left - left) + "px");
			panel.style.setProperty("--tray-start-y",
				(targetRect.top - top) + "px");
			panel.style.setProperty("--tray-start-scale-x",
				targetRect.width / panelRect.width);
			panel.style.setProperty("--tray-start-scale-y",
				targetRect.height / panelRect.height);
			panel.classList.add("opening");
		}
	}

	this.setActionController = function(controller, pendingSolo = false) {
		this.cancelSupposeReplay();
		/* A guest keeps the solo game until the host accepts its offer. */
		if (pendingSolo) {
			this.actionController = controller;
			return;
		}
		this.leaveSuppose();
		if (controller) {
			this.dailyReturn = null;
			this.daily = null;
			this.setInvitationResult(false);
		}
		this.actionController = controller;
	}

	/*
	 * Keep requests made by a player separate from actions which have
	 * already been accepted. A multiplayer controller can send the former
	 * to its host and call applyTileAction() when the host commits them.
	 */
	this.requestTileAction = function(slot, value, action) {
		if (this.supposeReplay)
			return;
		if (this.suppose)
			return this.applySupposeAction(slot, value, action);
		if (this.actionController)
			return this.actionController.requestTileAction(
				slot, value, action);
		return this.applyTileAction(slot, value, action);
	}

	this.requestClueAction = function(clue, active) {
		if (this.supposeReplay)
			return;
		if (this.suppose)
			return this.toggleSupposeClue(clue);
		if (this.proof)
			return false;
		if (this.actionController)
			return this.actionController.requestClueAction(clue, active);
		return this.applyClueAction(clue, active);
	}

	this.applyClueAction = function(clue, active) {
		if (clue.active && !active)
			this.playSound("clue");
		/* A temporary contradiction reveal must not undo this choice. */
		if (this.practiceMistake)
			for (var state of this.practiceMistake.clueStates)
				if (state.clue == clue)
					state.active = active;
		clue.active = active;
		checkClueDisplay(clue, true);
	}

	this.withEffectsSuppressed = function(callback) {
		var old = this.effectsSuppressed;
		this.effectsSuppressed = true;
		try {
			return callback();
		} finally {
			this.effectsSuppressed = old;
		}
	}

	this.applyTileAction = function(slot, value, action, options) {
		this.clearSupposeResult();
		options = options || {};
		var playerAction = options.playerAction !== false;
		if (action == "place")
			slot.choose(value, playerAction);
		else if (action == "remove")
			slot.discard(value, playerAction);
		else
			return;
		if ((action == "place" || action == "remove") &&
		    !options.deferClueDismissal)
			this.dismissExhaustedClues();
		this.recordMoveEvent("move", { row: this.rows.indexOf(slot.row),
			column: slot.row.slots.indexOf(slot), symbol: value, action,
			replay: !!this.supposeReplay, playerAction });
		// checkWin() and lose() run before the final move is recorded.
		if (this.gameOver && this.postGameRecaps && !this.actionController)
			this.prepareRecap();
	}

	/* Keep the shortcut local to pointer input; replayed moves must not fork. */
	this.requestPointerTileAction = function(slot, value, ev, contextMenu, selectedAction) {
		var action = this.tileActionForPointer(ev, contextMenu, selectedAction);
		if (!ev.shiftKey)
			return this.requestTileAction(slot, value, action);
		if (this.gameOver || this.paused || this.proof || this.supposeReplay ||
		    this.pendingSeed !== undefined || this.actionController?.joinRequest ||
		    slot.single || !slot.possible[value] ||
		    this.suppose && (this.suppose.pending || this.hasSupposeConflict()))
			return;
		var row = this.rows.indexOf(slot.row), column = slot.row.slots.indexOf(slot);
		if (this.suppose) {
			var bits = this.suppose.domains[row][value];
			if (!(bits & (1 << column)) || bits === (1 << column))
				return;
		}
		/* An empty branch already has room for its first assumption. */
		if (this.suppose && !this.suppose.assumption)
			return this.applySupposeAction(slot, value, action);
		return this.enterSuppose(this.supposeButton, { type: action, row, column, value });
	}

	this.applySlotTrayAction = function(value, ev, contextMenu) {
		var slot = this.expandedSlot;
		if (!slot || !slot.possible[value])
			return;
		var selectedAction = this.getTileAction();
		this.closeSlotTray();
		this.requestPointerTileAction(slot, value, ev || {}, contextMenu, selectedAction);
	}

	this.tileActionForPointer = function(ev, contextMenu, action) {
		if (action === undefined)
			action = this.getTileAction();
		return contextMenu || ev.ctrlKey || action == "remove" ? "remove" : "place";
	}

	this.pressTile = function(cell, ev, slot, value) {
		if (ev.pointerType == "touch" || this.coarsePointer ||
		    (this.expandTileChoices && ev.button == 0 && !ev.shiftKey) ||
		    (ev.button != 0 && ev.button != 2))
			return;
		this.suppressTileClick = null;
		this.suppressTileContextMenu = null;
		var contextMenu = ev.button == 2 ||
			(ev.button == 0 && ev.ctrlKey);
		this.requestPointerTileAction(slot, value, ev, contextMenu);
		if (ev.button == 0)
			this.suppressTileClick = cell;
		if (contextMenu)
			this.suppressTileContextMenu = cell;
	}

	this.getTileAction = function() {
		return this.discardMode ? "remove" : "place";
	}

	this.updateActionCursor = function() {
		this.boardActions.setAttribute("aria-pressed", String(this.discardMode));
		this.boardActions.title = this.discardMode ?
			"Taps discard tiles. Turn off to choose." : "Taps choose tiles. Turn on to discard.";

		var action = this.tileActionForPointer({}, this.controlHeld);
		if (action == "remove")
			document.body.dataset.discardCursor = "true";
		else
			delete document.body.dataset.discardCursor;
		if (this.shiftHeld)
			document.body.dataset.supposeCursor = "true";
		else
			delete document.body.dataset.supposeCursor;
	}

	this.toggleTileAction = function() {
		this.discardMode = !this.discardMode;
		this.updateActionCursor();
	}

	this.renderSlotTray = function() {
		var slot = this.expandedSlot;
		if (!slot)
			return;
		var action = this.getTileAction();
		this.slotTrayAction.className = "slot-tray-action-" + action +
			" " + slot.row.familyClass;
		this.slotTrayActionSample.className = "slot-tray-action-sample";
		this.slotTray.classList.remove(
			"pencil-conflict");
		if (slot.row.elem.classList.contains("pencil-conflict"))
			this.slotTray.classList.add(
				"pencil-conflict");

		for (var value = 0; value < this.slotTrayTiles.length; value++) {
			var tile = this.slotTrayTiles[value];
			tile.className = "slot-tray-symbol " + slot.row.familyClass;
			if (!slot.possible[value] || this.suppose &&
			    !(this.suppose.domains[this.rows.indexOf(slot.row)][value] & (1 << slot.row.slots.indexOf(slot)))) {
				tile.className += " eliminated";
				tile.disabled = true;
				tile.textContent = "";
				tile.setAttribute("aria-label", "");
				continue;
			}
			tile.disabled = false;

			var boardClasses = slot.possibilityElems[value].className.split(" ");
			for (var i = 0; i < boardClasses.length; i++)
				if (boardClasses[i].indexOf("pencil-") == 0)
					tile.className += " " + boardClasses[i];
			renderTileSymbol(tile, slot.symbols[value]);
			var label;
			if (action == "place")
				label = "Choose ";
			else
				label = "Discard ";
			tile.setAttribute("aria-label", label + tileSymbolLabel(slot.symbols[value]));
		}
		this.positionSlotTray();
	}

	this.dismissExhaustedClues = function() {
		if (!this.autoDismissClues)
			return;
		for (var i = 0; i < this.clues.length; i++) {
			var clue = this.clues[i];
			if (!clue.display || !clue.active)
				continue;
			if (!isClueExhausted(clue))
				continue;
			clue.active = false;
			checkClueDisplay(clue, true);
		}
	}

	this.findContradictingClues = function(slot, value, discard) {
		var domains = domainsFromSlots(this);
		applyMove(domains, slot, value, discard, this.rows);

		if (!cluesAllow(this, [], domains))
			return [];
		for (var i = 0; i < this.clues.length; i++) {
			var clue = this.clues[i];
			if (clue.display && !cluesAllow(this, [clue],
						       copyDomains(domains)))
				return [clue];
		}
		return [];
	}

	this.revealSolution = function() {
		for (var i = 0; i < this.rows.length; i++)
			for (var j = 0; j < this.rows[i].slots.length; j++)
				this.rows[i].slots[j].reveal();
	}

	this.say = function(msg) {
		if (this.effectsSuppressed)
			return;
		if (this.messageTimeout !== null) {
			clearTimeout(this.messageTimeout);
			this.messageTimeout = null;
		}
		this.messages.classList.remove("fading");
		this.messages.innerHTML = msg;
		if (msg) {
			this.messages.classList.add("appearing");
			this.messages.offsetWidth;
			this.messages.classList.remove("appearing");
		}
		if (msg && this.timerTimeout !== null) {
			var puzzle = this;
			this.messageTimeout = setTimeout(function() {
				puzzle.fadeMessage();
			}, 9000);
		}
	}

	this.fadeMessage = function() {
		if (this.effectsSuppressed)
			return;
		if (this.messageTimeout !== null)
			clearTimeout(this.messageTimeout);
		this.messages.classList.add("fading");
		this.messageTimeout = setTimeout(() => {
			this.messages.innerHTML = "";
			this.messages.classList.remove("fading");
			this.messageTimeout = null;
		}, 1000);
	}

	this.restartMessage = function() {
		if (!this.messages.innerHTML)
			return;
		this.messages.classList.add("marquee-restarting");
		this.messages.offsetWidth;
		this.messages.classList.remove("marquee-restarting");
	}

	this.updateTimer = function(elapsed) {
		var unstarted = this.seed === undefined || this.pendingSeed !== undefined;
		var untimed = !unstarted && this.practiceMode && !this.timer.classList.contains("lost");
		this.timer.classList[unstarted ? "add" : "remove"]("unstarted");
		this.timer.classList[untimed ? "add" : "remove"]("zen");
		this.timerText.textContent = unstarted ? "—" : this.manualPaused ? "Paused" : formatTime(elapsed);
	}

	this.updatePauseControl = function() {
		this.updateSupposeControls();
		var paused = this.manualPaused;
		document.body.classList[paused ? "add" : "remove"]("game-paused");
		for (var element of [board, this.hClues, this.vClues, this.boardActions, this.proofControls])
			element.inert = paused || !!this.supposeReplay || this.pendingSeed !== undefined;
		this.timer.disabled = this.gameOver || this.practiceMode || this.pendingSeed !== undefined;
		this.timer.title = this.invitationDeclined && this.pendingSeed !== undefined ?
			"Invitation declined" : this.seed === undefined || this.pendingSeed !== undefined ?
			"Puzzle not started" : this.practiceMode ?
			(this.timer.classList.contains("lost") ? "Zen mode: time at loss" :
			 "Zen mode: no time limit") : paused ? "Resume game" : "Pause game";
		this.timer.setAttribute("aria-label", this.timer.title);
		this.updateTimer(this.timerTimeout === null ? this.timerElapsed : Date.now() - this.timerStarted);
	}

	this.togglePause = function() {
		if (this.gameOver || this.practiceMode ||
		    this.pageHidden && !this.actionController ||
		    this.paused && !this.manualPaused)
			return;
		if (this.actionController?.role == "guest")
			return this.actionController.requestPause(!this.manualPaused);
		this.manualPaused = !this.manualPaused;
		this.paused = this.manualPaused;
		if (this.manualPaused) {
			this.closeSlotTray();
			this.stopTimer();
		} else {
			this.startTimer();
		}
		this.updatePauseControl();
	}

	this.loadHistory = async function(run, level = "all", multiplayer = false) {
		var request = this.pantheonRequest = {};
		var gameIdentity = this.gameIdentity;
		var current = () => this.pantheonRequest === request &&
			this.gameIdentity === gameIdentity;
		var history = await accessRunHistory(run, false, level, multiplayer);
		if (history && run)
			this.gameStats = history.gameStats;
		if (history && level != "all") {
			for (var candidate of history.unratedRuns || []) {
				var last = history.highScores[9];
				if (last && (candidate.elapsed > last.elapsed ||
				    candidate.elapsed == last.elapsed && candidate.id > last.id))
					break;
				await new Promise(resolve => setTimeout(resolve, 0));
				if (!current())
					return !!history;
				try {
					candidate.difficulty = puzzleDifficulty(puzzleFromSeed(candidate.seed));
					await saveRunDifficulty(candidate.id, candidate.difficulty);
					if (candidate.difficulty.level == level) {
						history.highScores.push(candidate);
						history.highScores.sort((a, b) => a.elapsed - b.elapsed || a.id - b.id);
						history.highScores = history.highScores.slice(0, 10);
					}
				} catch (e) {
					/* An unrateable legacy run cannot enter a specific ranking. */
				}
			}
		}
		if (!current())
			return !!history;
		this.pantheonLevel = level;
		this.pantheonMultiplayer = !!multiplayer;
		this.pantheonLoading = false;
		this.historyError = history ? "" : run ?
			"Your result could not be saved." : "The Chronicle could not be loaded.";
		if (history) {
			this.hasMultiplayerHistory = history.hasMultiplayer;
			this.highScores = history.highScores;
			this.gameStats = history.gameStats;
			/* A different ranking may omit the new score. Remember it so
			 * returning to its ranking restores the highlight.
			 */
			var highlighted = this.highlightedScore;
			this.highlightedScore = highlighted ?
				this.highScores.find(function(score) {
					return score.id === highlighted.id;
				}) || highlighted : null;
		}
		return !!history;
	}

	this.finishRun = function(outcome) {
		this.updateGameTools();
		if (this.effectsSuppressed)
			return null;
		if (this.actionController)
			return this.actionController.finishRun(outcome);
		return this.recordOutcome(outcome);
	}

	this.runRecord = function(outcome) {
		/* Capture the finished game before the asynchronous save.
		 * date is the finish time in Unix milliseconds; elapsed is
		 * active play time in milliseconds, excluding pauses. Untimed
		 * completions omit elapsed and so do not enter the Pantheon index.
		 */
		var run = {
			date: Date.now(),
			seed: this.seed,
			outcome: outcome,
			rows: this.rows.length,
			columns: this.rows[0].slots.length,
			generatorVersion: puzzleGeneratorVersion,
		};
		if (this.scoreEligible)
			run.elapsed = this.timerElapsed;
		/* Daily identity belongs to the completed puzzle, regardless of how
		 * it was opened. Save it now so history never reclassifies old runs. */
		var date = formatSeed(this.seed);
		if (!this.extreme && !this.actionController && validDailyDate(date))
			run.daily = date;
		if (this.extreme) {
			run.extreme = true;
			run.extremeDifficulty = storedExtremeDifficulty(this.extremeDifficulty());
		} else
			run.difficulty = this.normalDifficulty();
		return run;
	}

	this.recordOutcome = async function(outcome, sharedRun) {
		/* Experiments with the calendar must not consume daily attempts or
		 * add fictional dates to the Chronicle (and hence the Pantheon).
		 */
		if (debugDateActive)
			return false;
		var gameIdentity = this.gameIdentity;
		var run = sharedRun || this.runRecord(outcome);
		// The triggering move is appended when applyTileAction returns
		// from checkWin or lose. Keep its index and the recording itself:
		// a continuation or a new game may start before the score commits.
		const recording = !sharedRun && !this.actionController && this.moveRecording;
		const end = recording && recording.events.length + 1;
		var saving = this.loadHistory(run,
			outcome == "won" && run.difficulty ? run.difficulty.level : "all", !!run.multiplayer);
		var request = this.pantheonRequest;
		var saved = await saving;
		if (saved && recording && run.id !== undefined && recording.events.length &&
		    typeof CompressionStream !== "undefined") {
			try {
				const data = await encodeRunMoves({ initial: recording.initial,
					events: recording.events.slice(0, end) });
				await accessRunMoves(run.id, data);
			} catch (e) {
				console.warn("Could not save Chronicle moves", e);
			}
		}
		var dailyResult;
		if (run.daily) {
			if (saved) {
				dailyResult = await this.getDailyResult(run.daily);
				if (dailyResult?.runId !== run.id && dailyResult?.completionRunId !== run.id)
					dailyResult = null;
			} else {
				dailyResult = this.dailyResultFromRun(run);
				dailyResult.historyUnsaved = true;
			}
		}
		if (saved && dailyResult)
			this.dailyScoreSaved?.();
		if (this.pantheonRequest !== request)
			return saved;
		var highScore = this.highScores.find(function(score) {
			return run.id !== undefined && score.id === run.id;
		});
		/* A completed save must not interrupt a newer game. */
		if (highScore && !run.daily && this.gameIdentity === gameIdentity) {
			this.highlightedScore = highScore;
			if (this.scores.hidden)
				this.toggleModal(this.scores, this.scoresButton,
					"Rejoin the mortal realm");
			/* Position the selected tablet only once the viewport has a width. */
			this.showPantheon();
		}
		if (!saved && this.gameIdentity === gameIdentity)
			this.say("Your result could not be saved.");
		if (!this.scores.hidden)
			this.renderHighScores();
		if (dailyResult && this.gameIdentity === gameIdentity &&
		    !(outcome === "lost" && this.continuedFromLoss && !this.gameOver))
			this.showDailyResult(dailyResult);
		return saved;
	}

	this.renderHighScores = function() {
		if (!this.scores.querySelector(".pantheon-view").hidden)
			this.renderPantheonTitle();
		this.pantheonTablets = this.pantheonModeTablets[this.pantheonMultiplayer ? 1 : 0];
		var tablet = this.pantheonTablets[this.pantheonLevel];
		for (var [mode, tablets] of this.pantheonModeTablets.entries()) {
			for (var level of pantheonLevels) {
				var inactive = !!mode != this.pantheonMultiplayer || level != this.pantheonLevel;
				tablets[level].inert = inactive;
				tablets[level].setAttribute("aria-hidden", inactive);
				tablets[level].style.visibility = !!mode != this.pantheonMultiplayer ? "hidden" : "";
			}
		}
		var status = tablet.querySelector(".scores-status");
		tablet.setAttribute(
			"aria-busy", String(!!this.pantheonLoading));
		for (var level of pantheonLevels)
			this.scores.querySelector(".pantheon-" + level).setAttribute(
				"aria-pressed", String(level == this.pantheonLevel));
		/* Keep the current tablet in place until its replacement is ready. */
		if (this.pantheonLoading)
			return;
		status.hidden = !this.historyError;
		status.textContent = this.historyError || "";
		var list = tablet.querySelector("ol");
		var empty = tablet.querySelector(".scores-empty");
		this.scores.querySelector(".game-stats").hidden = !!this.historyError;
		list.hidden = !!this.historyError;
		if (this.historyError) {
			empty.hidden = true;
			return;
		}
		var gamesSought = this.gameStats.won + this.gameStats.lost;
		this.scores.querySelector(".games-subject").textContent =
			this.pantheonMultiplayer ? "Together, you" : "You";
		this.scores.querySelector(".games-sought").textContent = gamesSought;
		this.scores.querySelector(".games-sought-unit").textContent =
			gamesSought == 1 ? "time" : "times";
		this.scores.querySelector(".games-won").textContent =
			this.gameStats.won;
		list.innerHTML = "";
		empty.hidden = this.highScores.length != 0;
		empty.textContent = this.pantheonLevel == "all" ?
			"No victors have been enshrined." :
			"No " + this.pantheonLevel + " victories have been enshrined.";
		for (var i = 0; i < this.highScores.length; i++) {
			var item = document.createElement("li");
			if (this.highScores[i] == this.highlightedScore) {
				item.className = "score-new";
				item.setAttribute("aria-current", "true");
			}
			var entry = document.createElement("button");
			entry.className = "score-entry";
			entry.type = "button";
			if (this.pantheonMultiplayer && this.highScores[i].players?.length)
				entry.title = "Multiplayer with " + this.highScores[i].players.join(", ");
			entry.addEventListener("click", function(id) {
				return function() { return puzzle.showRunHistory(id); };
			}(this.highScores[i].id));
			var date = document.createElement("span");
			date.className = "score-date";
			var modern = document.createElement("span");
			modern.className = "score-modern-date";
			modern.textContent = formatScoreDate(this.highScores[i].date);
			date.appendChild(modern);
			if (this.highScores[i].date !== null) {
				var attic = document.createElement("span");
				attic.className = "score-attic-date";
				attic.textContent = greekNumeralDay(
					this.highScores[i].date) + " " +
					atticMonth(this.highScores[i].date) + " · " +
					formatOlympiad(this.highScores[i].date);
				date.appendChild(attic);
			}
			entry.appendChild(date);
			var time = document.createElement("span");
			time.className = "score-time";
			time.textContent = formatTime(this.highScores[i].elapsed);
			entry.appendChild(time);
			item.appendChild(entry);
			list.appendChild(item);
		}
	}

	this.selectPantheon = async function(level, fromScroll = false, multiplayer = this.pantheonMultiplayer) {
		if (!pantheonLevels.includes(level))
			return;
		if (!fromScroll) {
			var left = pantheonLevels.indexOf(level) * this.pantheonViewport.clientWidth;
			this.pantheonScroll.to(left);
		}
		if (level == this.pantheonLevel && multiplayer == this.pantheonMultiplayer && !this.historyError)
			return;
		this.pantheonLevel = level;
		this.pantheonMultiplayer = !!multiplayer;
		this.pantheonLoading = true;
		this.historyError = "";
		this.renderHighScores();
		var gameIdentity = this.gameIdentity;
		var loading = this.loadHistory(undefined, level, multiplayer);
		var request = this.pantheonRequest;
		await loading;
		if (this.pantheonRequest !== request || this.gameIdentity !== gameIdentity ||
		    this.scores.hidden || this.scores.querySelector(".pantheon-view").hidden)
			return;
		this.renderHighScores();
	}

	this.togglePantheonMode = function() {
		if (!this.pantheonMultiplayer && !this.hasMultiplayerHistory)
			return;
		return this.selectPantheon(this.pantheonLevel, false, !this.pantheonMultiplayer);
	}

	this.renderPantheonTitle = function() {
		this.scores.querySelector("#scores-title").textContent = this.pantheonMultiplayer ?
			"The Circle of the Wise" : "The Pantheon of the Wise";
		var button = this.scores.querySelector(".pantheon-friends");
		button.hidden = false;
		this.scores.querySelector(".pantheon-mode").hidden =
			!this.pantheonMultiplayer && !this.hasMultiplayerHistory;
		button.setAttribute("aria-pressed", String(this.pantheonMultiplayer));
		button.title = this.pantheonMultiplayer ? "Show the solo Pantheon" : "Show the Circle of the Wise (multiplayer)";
		button.setAttribute("aria-label", button.title);
	}

	this.showPantheon = function() {
		this.pantheonScroll.cancel();
		this.scores.querySelector(".pantheon-view").hidden = false;
		this.scores.querySelector(".history-view").hidden = true;
		this.renderPantheonTitle();
		var close = this.scores.querySelector(".modal-close");
		close.classList.remove("help-page-turn");
		close.classList.add("modal-done");
		close.value = this.resumeAfterModal ? "Resume game" : "Rejoin the mortal realm";
		close.title = close.value;
		close.setAttribute("aria-label", close.value);
		this.scores.querySelector(".scores-actions").appendChild(close);
		this.pantheonViewport.scrollLeft = pantheonLevels.indexOf(
			this.pantheonLevel) * this.pantheonViewport.clientWidth;
		this.pantheonViewport.focus({ preventScroll: true });
	}

	this.showRunHistory = async function(id) {
		this.pantheonScroll.cancel();
		this.pantheonRequest = {};
		var gameIdentity = this.gameIdentity;
		var history = await accessRunHistory(null, true);
		if (this.scores.hidden || this.gameIdentity !== gameIdentity)
			return;
		this.runHistory = history ? history.runs : null;
		this.historyDifficultyFailures = new WeakSet();
		this.selectedRun = id;
		this.historySort = "newest";
		this.scores.querySelector(".history-wins").checked = true;
		this.scores.querySelector(".history-losses").checked = true;
		for (var level of [...difficultyLevels, "extreme"])
			this.scores.querySelector(".history-" + level).checked = true;
		this.scores.querySelector(".pantheon-view").hidden = true;
		this.scores.querySelector(".history-view").hidden = false;
		this.scores.querySelector("#scores-title").textContent = "Chronicle of Trials";
		this.scores.querySelector(".pantheon-friends").hidden = true;
		var close = this.scores.querySelector(".modal-close");
		close.classList.remove("modal-done");
		close.classList.add("help-page-turn");
		close.value = "Claude librum";
		close.title = "Close the Chronicle";
		close.setAttribute("aria-label", "Close the Chronicle");
		this.scores.querySelector(".history-folio").appendChild(close);
		this.renderRunHistory();
		var selected = this.historyTable.querySelector(".history-selected");
		if (id !== undefined && selected) {
			selected.focus({ preventScroll: true });
		} else {
			this.historyViewport.focus({ preventScroll: true });
		}
	}

	this.sortRunHistory = function(column) {
		if (column == "date")
			this.historySort = this.historySort == "newest" ? "oldest" : "newest";
		else
			this.historySort = this.historySort == "fastest" ? "slowest" : "fastest";
		this.renderRunHistory();
	}

	this.selectHistoryPage = function(page) {
		this.historyPage = Math.max(0, Math.min(page, this.historyPageCount - 1));
		this.scores.querySelector(".history-folio .help-page-number").textContent =
			"Leaf " + romanNumeral(this.historyPage + 1) + " of " + romanNumeral(this.historyPageCount);
		for (var direction of [-1, 1]) {
			var previous = direction < 0;
			var button = this.scores.querySelector(".history-folio .help-page-" +
				(previous ? "previous" : "next"));
			button.disabled = previous ? this.historyPage == 0 :
				this.historyPage == this.historyPageCount - 1;
			button.querySelector("span").textContent = button.disabled ?
				(previous ? "Incipit" : "Explicit") : (previous ? "‹ Retr" : "Prox ›");
			button.title = button.disabled ? (previous ? "Beginning" : "End") :
				(previous ? "Previous leaf" : "Next leaf");
			button.setAttribute("aria-label", button.title);
		}
	}

	this.turnHistoryPage = function(direction) {
		var page = this.historyPage + direction;
		if (page < 0 || page >= this.historyPageCount)
			return;
		if (!("onscrollend" in this.historyViewport) || !this.historyScroll.canAnimate()) {
			this.renderRunHistory(page);
			return;
		}
		/* Extend the strip without replacing the leaves already in motion. */
		while (page < this.historyWindowStart) {
			var left = this.historyViewport.scrollLeft;
			this.historyWindowStart--;
			this.historyViewport.insertBefore(this.makeHistoryLeaf(this.historyWindowStart),
				this.historyViewport.children[0]);
			/* Prepending shifts the coordinate system, not the visible content. */
			this.historyViewport.scrollLeft = left + this.historyViewport.clientWidth;
			this.historyWindowExpanded = true;
		}
		while (page >= this.historyWindowStart + this.historyViewport.children.length) {
			this.historyViewport.appendChild(this.makeHistoryLeaf(
				this.historyWindowStart + this.historyViewport.children.length));
			this.historyWindowExpanded = true;
		}
		this.selectHistoryPage(page);
		this.historyScroll.to((page - this.historyWindowStart) * this.historyViewport.clientWidth);
	}

	this.renderRunHistory = function(page) {
		this.historyScroll.cancel();
		this.historyWindowExpanded = false;
		var request = this.historyDifficultyRequest = {};
		var wins = this.scores.querySelector(".history-wins").checked;
		var losses = this.scores.querySelector(".history-losses").checked;
		var levels = difficultyLevels.filter(level =>
			this.scores.querySelector(".history-" + level).checked);
		var showExtreme = this.scores.querySelector(".history-extreme").checked;
		var filteringDifficulty = levels.length > 0 && levels.length < 3;
		var pendingDifficulty = [];
		var sort = this.historySort;
		this.scores.querySelector(".history-date-sort").setAttribute("aria-sort",
			sort == "newest" ? "descending" : sort == "oldest" ? "ascending" : "none");
		this.scores.querySelector(".history-time-sort").setAttribute("aria-sort",
			sort == "fastest" ? "ascending" : sort == "slowest" ? "descending" : "none");
		var runs = (this.runHistory || []).filter(function(run) {
			return (wins && run.outcome == "won") || (losses && run.outcome == "lost");
		}).filter(run => {
			if (run.extreme)
				return showExtreme;
			if (filteringDifficulty && !hasRunDifficulty(run) && canRateRun(run) &&
			    !this.historyDifficultyFailures.has(run))
				pendingDifficulty.push({ run: run });
			/* Unknown difficulties remain visible when all levels are selected. */
			return levels.length == 3 || hasRunDifficulty(run) &&
				levels.includes(run.difficulty.level);
		}).sort(function(a, b) {
			if (sort == "fastest" || sort == "slowest") {
				/* Untimed completions follow timed runs in either direction. */
				if (a.elapsed === undefined || b.elapsed === undefined)
					return (a.elapsed === undefined) - (b.elapsed === undefined) || a.id - b.id;
				return (sort == "fastest" ? a.elapsed - b.elapsed : b.elapsed - a.elapsed) || a.id - b.id;
			}
			/* Imported runs with unknown dates always go last. */
			if (a.date === null || b.date === null)
				return (a.date === null) - (b.date === null) || a.id - b.id;
			return (sort == "oldest" ? a.date - b.date : b.date - a.date) || a.id - b.id;
		});
		var status = this.scores.querySelector(".history-status");
		status.hidden = this.runHistory !== null && runs.length > 0;
		status.textContent = this.runHistory === null ? "The Chronicle could not be loaded." :
			this.runHistory.length ? "No runs match this filter." : "No runs recorded yet.";
		if (pendingDifficulty.length) {
			status.hidden = false;
			status.textContent = "Checking difficulty…";
		}
		this.scores.querySelector(".history-heading").hidden = !runs.length;
		this.historyTable.hidden = !runs.length;
		var body = this.historyBody;
		body.replaceChildren();
		var selectedRun = this.selectedRun;
		var difficultyEntries = [];
		function makeRow(run, rate = true) {
			var row = document.createElement("tr");
			if (run.id === selectedRun) {
				row.className = "history-selected";
				row.tabIndex = -1;
				row.setAttribute("aria-current", "true");
			}
			var values = [formatScoreDate(run.date, true),
				run.outcome == "won" ? "Win" : "Loss",
				run.elapsed === undefined ? "" : formatTime(run.elapsed),
				run.seed === undefined ? "—" : formatSeed(run.seed)];
			for (var value of values) {
				var cell = document.createElement("td");
				cell.textContent = value;
				row.appendChild(cell);
			}
			if (run.elapsed === undefined) {
				var time = row.children[2];
				time.textContent = "";
				time.title = "Untimed completion";
				time.innerHTML = '<svg class="history-infinity" viewBox="0 0 40 20" ' +
					'role="img" aria-label="Untimed completion" focusable="false">' +
					'<use href="#infinity-shape"/></svg>';
			}
			if (run.multiplayer) {
				var friends = document.createElement("span");
				friends.className = "history-friends";
				friends.setAttribute("role", "img");
				friends.title = "Multiplayer" + (run.players?.length ? " with " + run.players.join(", ") : "");
				friends.setAttribute("aria-label", friends.title);
				friends.innerHTML = '<svg viewBox="0 0 24 18" aria-hidden="true" focusable="false">' +
					'<g fill="none" stroke="currentColor" stroke-width="1.6">' +
					'<circle cx="8" cy="5" r="3"/><path d="M1 17v-2a7 7 0 0 1 14 0v2 M16 2a3 3 0 0 1 0 6 M17 10a6 6 0 0 1 6 6v1"/>' +
					'</g></svg>';
				row.children[1].append(friends);
			}
			if (run.seed !== undefined) {
				var link = document.createElement("a");
				link.textContent = formatSeed(run.seed);
				link.href = "#seed=" + formatSeed(run.seed) + (run.extreme ? "&extreme" : "");
				link.title = "Open this puzzle";
				link.onclick = event => {
					/* A solo invitation must not replace a live shared game. */
					if (puzzle.actionController) {
						link.target = "_blank";
						link.rel = "noopener";
						return;
					}
					handleLinkClick(event, () => {
						puzzle.scoresDailyReturn = null;
						puzzle.scoresReturn = null;
						puzzle.toggleScores();
						puzzle.loadURLSeed(link.href);
					});
				};
				row.children[3].replaceChildren(link);
			}
			var difficulty = document.createElement("td");
			difficulty.className = "history-difficulty";
			showRunDifficulty(difficulty, run);
			row.appendChild(difficulty);
			if (rate)
				difficultyEntries.push({ run: run, element: difficulty });
			if (run.date !== null)
				row.children[0].title = new Date(run.date).toLocaleString(undefined, {
					dateStyle: "full", timeStyle: "long", hourCycle: "h23",
				});
			return row;
		}
		/* Measure one row to fit a leaf to the available panel height. */
		var pageSize = 8;
		if (runs.length) {
			var sample = makeRow(runs[0]);
			body.appendChild(sample);
			var available = this.scores.querySelector(".history-page-content").clientHeight;
			var heading = this.scores.querySelector(".history-heading").offsetHeight;
			if (sample.offsetHeight)
				pageSize = Math.max(1, Math.floor((available - heading - 1) / sample.offsetHeight));
			body.replaceChildren();
		}
		difficultyEntries = [];
		var pages = Math.max(1, Math.ceil(runs.length / pageSize));
		/* Explicit page turns take precedence; otherwise follow the highlight. */
		if (page === undefined) {
			var index = runs.findIndex(function(run) { return run.id === selectedRun; });
			page = index < 0 ? 0 : Math.floor(index / pageSize);
		}
		this.historyPageCount = pages;
		this.selectHistoryPage(page);
		this.historyRenderedPage = this.historyPage;
		var start = this.historyPage * pageSize;
		for (var run of runs.slice(start, start + pageSize))
			body.appendChild(makeRow(run));
		/* Retain just the current leaf and its neighbors once scrolling settles.
		 * Button-driven scrolling can extend this strip while it is moving.
		 */
		this.historyWindowStart = Math.max(0, this.historyPage - 1);
		this.makeHistoryLeaf = function(leaf) {
			var table = document.createElement("table");
			table.className = "history-table";
			initializeHistoryTable(table);
			for (var run of runs.slice(leaf * pageSize, (leaf + 1) * pageSize))
				table.querySelector("tbody").appendChild(makeRow(run, false));
			table.inert = true;
			table.setAttribute("aria-hidden", "true");
			table.setAttribute("aria-label", "Chronicle leaf " + (leaf + 1));
			return table;
		};
		var leaves = [];
		for (var leaf = this.historyWindowStart; leaf <= Math.min(pages - 1, this.historyPage + 1); leaf++) {
			var table = this.historyTable;
			if (leaf != this.historyPage)
				table = this.makeHistoryLeaf(leaf);
			table.setAttribute("aria-label", "Chronicle leaf " + (leaf + 1));
			leaves.push(table);
		}
		this.historyViewport.replaceChildren(...leaves);
		this.historyViewport.scrollLeft = (this.historyPage - this.historyWindowStart) *
			this.historyViewport.clientWidth;
		this.historyDifficultyTask = this.fillRunDifficulties(
			filteringDifficulty ? pendingDifficulty.concat(difficultyEntries.filter(entry =>
				entry.run.extreme && !hasRunDifficulty(entry.run) &&
				!this.historyDifficultyFailures.has(entry.run))) :
				difficultyEntries, request,
			filteringDifficulty ? { page: page } : null);
	}

	this.fillRunDifficulties = async function(entries, request, refresh) {
		for (var entry of entries) {
			var run = entry.run;
			if (hasRunDifficulty(run) || !canRateRun(run))
				continue;
			/* Let the page paint and handle input between expensive ratings. */
			await new Promise(resolve => setTimeout(resolve, 0));
			if (this.historyDifficultyRequest !== request || this.scores.hidden ||
			    this.scores.querySelector(".history-view").hidden)
				return;
			try {
				var difficulty;
				if (run.extreme) {
					var puzzle = puzzleFromSeed(run.seed);
					var indices = extremeClueIndices(puzzle);
					if (!indices)
						throw new Error("seed has no extreme variant");
					puzzle.clues = indices.map(index => puzzle.clues[index]);
					difficulty = run.extremeDifficulty = storedExtremeDifficulty(measureExtremeDifficulty(puzzle));
				} else {
					difficulty = run.difficulty = puzzleDifficulty(puzzleFromSeed(run.seed));
				}
				if (entry.element)
					showRunDifficulty(entry.element, run);
				await saveRunDifficulty(run.id, difficulty);
			} catch (e) {
				this.historyDifficultyFailures.add(run);
				if (entry.element) {
					entry.element.textContent = "—";
					entry.element.title = "Difficulty unavailable";
					entry.element.setAttribute("aria-label", entry.element.title);
				}
			}
		}
		if (entries.length && refresh &&
		    this.historyDifficultyRequest === request && !this.scores.hidden &&
		    !this.scores.querySelector(".history-view").hidden)
			this.renderRunHistory(refresh.page);
	}

	this.clearOutcome = function() {
		this.timer.classList.remove("won", "lost", "contemplating");
		this.messages.classList.remove("won", "lost");
	}

	this.startTimer = function() {
		if (this.actionController?.restoreHostTimer())
			return;
		clearTimeout(this.timerTimeout);
		this.timerStarted = Date.now() - this.timerElapsed;
		this.scheduleTimerUpdate();
		this.actionController?.timerChanged();
	}

	this.scheduleTimerUpdate = function() {
		var puzzle = this;
		var elapsed = Date.now() - this.timerStarted;
		var delay = 1000 - elapsed % 1000;
		this.timerTimeout = setTimeout(function() {
			puzzle.updateTimer(Date.now() - puzzle.timerStarted);
			puzzle.actionController?.timerTick();
			puzzle.scheduleTimerUpdate();
		}, delay);
	}

	this.stopTimer = function() {
		if (this.actionController?.restoreHostTimer())
			return;
		if (this.timerTimeout === null)
			return;
		this.timerElapsed = Date.now() - this.timerStarted;
		this.updateTimer(this.timerElapsed);
		clearTimeout(this.timerTimeout);
		this.timerTimeout = null;
		this.timerStarted = null;
		this.actionController?.timerChanged();
	}

	this.generateClues = function(indices = null) {
		this.hClues.classList.remove("solution");
		this.vClues.classList.remove("solution");
		generatePuzzleClues(this, this.hClueSlots.length, this.vClueSlots.length);
		this.originalClues = this.clues.slice();
		this.revealedClues = [];
		if (indices)
			this.clues = indices.map(index => this.clues[index]);

		for (var slot of [...this.hClueSlots, ...this.vClueSlots])
			clearClueSlot(slot);

		this.numHClues = 0;
		this.numVClues = 0;
		for (var i = 0; i < this.clues.length; i++) {
			var clue = this.clues[i];
			if (clue.applyInitialState) {
				clue.applyInitialState();
				continue;
			} else if (clue.displayType == "horizontal")
				clue.display = this.getHClueSlot();
			else if (clue.displayType == "vertical")
				clue.display = this.getVClueSlot();
			checkClueDisplay(clue);
		}
	}

	this.getHClueSlot = function() { return this.hClueSlots[this.numHClues++]; }
	this.getVClueSlot = function() { return this.vClueSlots[this.numVClues++]; }

	this.toggleModal = function(modal, button, closeText) {
		if (modal.hidden) {
			this.resumeAfterModal = !this.actionController && !this.gameOver &&
				this.timerTimeout !== null;
			var done = modal.querySelector(".modal-close");
			if (done)
				done.value = this.resumeAfterModal ?
					"Resume game" : closeText;
			if (!this.actionController)
				this.paused = true;
			if (this.resumeAfterModal)
				this.stopTimer();
			setDialogOpen(modal, true);
		} else {
			if (modal === this.scores && this.pantheonLoading) {
				this.pantheonRequest = {};
				this.pantheonLoading = false;
			}
			setDialogOpen(modal, false);
			this.paused = this.manualPaused ||
				(this.pageHidden && !this.actionController) || this.pendingSeed !== undefined;
			if (!this.gameOver && !this.practiceMode && !this.paused &&
			    this.timerTimeout === null)
				this.startTimer();
			this.resumeAfterModal = false;
		}
		this.actionController?.restoreHostTimer();
		this.updateSupposeControls();
		button.setAttribute("aria-expanded", !modal.hidden);
	}

	this.toggleOptions = function() {
		this.updateDailyButton();
		this.analysisClicks = 0;
		if (this.options.hidden && this.seed !== undefined)
			this.options.querySelector("#game-seed").value =
				formatSeed(this.seed);
		this.updateSeedControls();
		this.toggleModal(this.options, this.optionsButton, "Close");
		this.updateSeedDifficulty();
	}

	this.toggleHelp = function() {
		this.toggleModal(this.help, this.helpButton, "Close");
		if (!this.help.hidden)
			this.showHelpPage(0);
	}

	this.selectHelpPage = function(page) {
		this.helpPage = Math.max(0,
			Math.min(this.helpPages.length - 1, page));
		for (var i = 0; i < this.helpPages.length; i++) {
			this.helpPages[i].inert = this.helpPage != i;
			this.helpPages[i].setAttribute("aria-hidden", this.helpPage != i);
			this.helpFolios[i].hidden = this.helpPage != i;
		}
	}

	this.showHelpPage = function(page) {
		this.helpScroll.cancel();
		this.selectHelpPage(page);
		this.helpViewport.scrollLeft = this.helpPage * this.helpViewport.clientWidth;
	}

	this.turnHelpPage = function(direction, fromKeyboard = false) {
		if (this.helpPage + direction < 0 ||
		    this.helpPage + direction >= this.helpPages.length)
			return;
		var page = this.helpPage + direction;
		this.selectHelpPage(page);
		this.helpScroll.to(page * this.helpViewport.clientWidth);
		if (fromKeyboard)
			return;
		var selector = direction > 0 ?
			".help-page-previous" : ".help-page-next";
		this.helpFolios[this.helpPage].querySelector(selector).focus({ preventScroll: true });
	}

	this.toggleScores = async function() {
		if (!this.scores.hidden) {
			var dailyReturn = this.scoresDailyReturn;
			this.scoresDailyReturn = null;
			var scoresReturn = this.scoresReturn;
			this.scoresReturn = null;
			this.pantheonRequest = {};
			this.toggleModal(this.scores, this.scoresButton,
				"Rejoin the mortal realm");
			this.highlightedScore = null;
			if (dailyReturn && dailyReturn.gameIdentity === this.gameIdentity)
				this.showDailyResult(dailyReturn.result);
			if (scoresReturn && scoresReturn.gameIdentity === this.gameIdentity)
				await scoresReturn.show();
			return;
		}
		var gameIdentity = this.gameIdentity;
		await this.loadHistory();
		if (this.gameIdentity !== gameIdentity)
			return;
		this.renderHighScores();
		if (this.scores.hidden)
			this.toggleModal(this.scores, this.scoresButton,
				"Rejoin the mortal realm");
		this.showPantheon();
	}

	this.toggleAbout = function() {
		this.toggleModal(this.about, this.logoButton, "Close");
	}

	this.setPageHidden = function(hidden) {
		if (hidden == this.pageHidden)
			return;
		this.pageHidden = hidden;
		if (this.actionController) {
			/* A local visibility change must not pause the shared game. */
			if (hidden) {
				this.closeSlotTray();
			} else {
				this.actionController.restoreHostTimer();
			}
			return;
		}
		if (hidden) {
			this.resumeAfterPageHidden = !this.gameOver &&
				this.timerTimeout !== null;
			this.pausedBeforePageHidden = this.paused;
			if (this.resumeAfterPageHidden)
				this.stopTimer();
			this.paused = true;
			this.closeSlotTray();
		} else {
			this.paused = this.pausedBeforePageHidden;
			if (this.resumeAfterPageHidden && !this.gameOver &&
			    !this.paused && this.timerTimeout === null)
				this.startTimer();
			this.resumeAfterPageHidden = false;
			this.pausedBeforePageHidden = false;
		}
		this.updateSupposeControls();
	}

	var puzzle = this;
	for (var [dialog, close] of [
		[this.analysis, () => this.closeAnalysis()],
		[this.highlightsMenu, () => this.closeHighlights()],
		[this.options, () => this.toggleOptions()],
		[this.symbolConfigDialog, () => this.closeSymbolConfig()],
		[this.hintNotice, () => this.finishHintNotice(false)],
		[this.help, () => this.toggleHelp()],
		[this.invitation, () => this.closeInvitation()],
		[this.scores, () => this.toggleScores()],
		[this.about, () => this.toggleAbout()],
		[this.slotTray, () => this.closeSlotTray()],
	])
		initializeDialog(dialog, close);
	this.options.querySelector("#game-seed").addEventListener("paste", function(ev) {
		if (!ev.clipboardData)
			return;
		ev.preventDefault();
		this.value = ev.clipboardData.getData("text/plain").trim();
		puzzle.updateSeedControls();
		puzzle.updateSeedDifficulty();
	});
	this.options.querySelector("#game-seed").addEventListener("input", function() {
		puzzle.updateSeedControls();
		puzzle.updateSeedDifficulty();
	});
	this.pantheonViewport.addEventListener("scroll", function() {
		if (puzzle.scores.hidden || puzzle.scores.querySelector(".pantheon-view").hidden ||
		    !puzzle.pantheonViewport.clientWidth)
			return;
		if (!puzzle.pantheonScroll.settled())
			return;
		var index = Math.round(puzzle.pantheonViewport.scrollLeft /
			puzzle.pantheonViewport.clientWidth);
		var level = pantheonLevels[index];
		if (level && level != puzzle.pantheonLevel)
			return puzzle.selectPantheon(level, true);
	});
	var syncHistoryScroll = function() {
		if (puzzle.scores.hidden || puzzle.scores.querySelector(".history-view").hidden ||
		    !puzzle.historyViewport.clientWidth)
			return false;
		if (!puzzle.historyScroll.settled())
			return false;
		var page = puzzle.historyWindowStart + Math.round(
			puzzle.historyViewport.scrollLeft / puzzle.historyViewport.clientWidth);
		if (page != puzzle.historyPage)
			puzzle.selectHistoryPage(page);
		return true;
	};
	this.historyViewport.addEventListener("scroll", syncHistoryScroll);
	this.historyViewport.addEventListener("scrollend", function() {
		if (syncHistoryScroll() && (puzzle.historyPage != puzzle.historyRenderedPage ||
		    puzzle.historyWindowExpanded))
			puzzle.renderRunHistory(puzzle.historyPage);
	});
	this.helpViewport.addEventListener("scroll", function() {
		if (puzzle.help.hidden || !puzzle.helpViewport.clientWidth)
			return;
		if (!puzzle.helpScroll.settled())
			return;
		puzzle.selectHelpPage(Math.round(puzzle.helpViewport.scrollLeft /
			puzzle.helpViewport.clientWidth));
	});
	this.invitation.querySelector(".invitation-accept").addEventListener("blur", function() {
		this.classList.remove("invitation-initial-focus");
	});
	document.querySelector("#daily-menu .modal-close").addEventListener("blur", function() {
		this.classList.remove("invitation-initial-focus");
	});
	document.addEventListener("fullscreenchange", function() {
		puzzle.updateFullscreenButton();
	});
	function updateCursorModifier(key, held) {
		if (key == "Control")
			puzzle.controlHeld = held;
		else if (key == "Shift")
			puzzle.shiftHeld = held;
		else
			return;
		puzzle.updateActionCursor();
	}

	document.addEventListener("keydown", function(ev) {
		if (ev.key != "ArrowLeft" && ev.key != "ArrowRight") {
			puzzle.invitation.querySelector(".invitation-accept").classList.remove("invitation-initial-focus");
			document.querySelector("#daily-menu .modal-close").classList.remove("invitation-initial-focus");
		}
		updateCursorModifier(ev.key, true);
		if (ev.altKey || ev.ctrlKey || ev.metaKey || ev.shiftKey)
			return;
		var direction;
		if (ev.key == "ArrowLeft")
			direction = -1;
		else if (ev.key == "ArrowRight")
			direction = 1;
		else
			return;
		var modals = document.querySelectorAll(".modal:not([hidden])");
		if (modals.length) {
			var target = ev.target;
			if (target && (target.isContentEditable ||
			    target.tagName == "SELECT" || target.tagName == "TEXTAREA" ||
			    (target.tagName == "INPUT" &&
			     !["button", "submit", "reset", "checkbox"].includes(target.type))))
				return;
			var modal = modals[modals.length - 1];
			if (modal == puzzle.invitation && (puzzle.daily || puzzle.dailyResultOpen)) {
				ev.preventDefault();
				var arrow = modal.querySelector(direction < 0 ? ".daily-previous" : ".daily-next");
				if (arrow && !arrow.disabled) {
					arrow.click();
				}
			} else if (modal == puzzle.help) {
				ev.preventDefault();
				puzzle.helpViewport.focus({ preventScroll: true });
				var page = puzzle.helpPage + direction;
				if (page >= 0 && page < puzzle.helpPages.length)
					puzzle.turnHelpPage(direction, true);
			} else if (modal == puzzle.scores &&
			           !puzzle.scores.querySelector(".history-view").hidden) {
				ev.preventDefault();
				puzzle.historyViewport.focus({ preventScroll: true });
				puzzle.turnHistoryPage(direction);
			} else if (modal == puzzle.scores &&
			           !puzzle.scores.querySelector(".pantheon-view").hidden) {
				ev.preventDefault();
				puzzle.pantheonViewport.focus({ preventScroll: true });
				var level = pantheonLevels[pantheonLevels.indexOf(puzzle.pantheonLevel) + direction];
				if (level)
					puzzle.selectPantheon(level);
			}
			return;
		}
		if ((!puzzle.proof && !puzzle.suppose) || puzzle.paused)
			return;
		ev.preventDefault();
		if (puzzle.proof)
			puzzle.moveProof(direction);
		else
			puzzle.moveSuppose(direction);
	});
	document.addEventListener("keyup", function(ev) {
		updateCursorModifier(ev.key, false);
	});
	document.addEventListener("visibilitychange", function() {
		puzzle.setPageHidden(document.hidden);
	});
	if (typeof window != "undefined") {
		window.addEventListener("resize", function() {
			puzzle.positionSlotTray();
			if (!puzzle.help.hidden)
				puzzle.showHelpPage(puzzle.helpPage);
			if (!puzzle.scores.hidden && !puzzle.scores.querySelector(".pantheon-view").hidden) {
				puzzle.pantheonScroll.cancel();
				puzzle.pantheonViewport.scrollLeft = pantheonLevels.indexOf(
					puzzle.pantheonLevel) * puzzle.pantheonViewport.clientWidth;
			}
			if (!puzzle.scores.hidden && !puzzle.scores.querySelector(".history-view").hidden)
				puzzle.renderRunHistory(puzzle.historyPage);
		});
		window.addEventListener("blur", function() {
			puzzle.controlHeld = false;
			puzzle.shiftHeld = false;
			puzzle.updateActionCursor();
		});
	}

	this.saveOption = function(name, value) {
		if (this.loadingOptions)
			return;
		try {
			localStorage.setItem(name, value);
		} catch (e) {
			/* The choice still applies for the current page. */
		}
	}

	this.setCustomCursor = function(enabled) {
		document.body.dataset.customCursor = enabled;
		this.options.querySelector("#custom-cursor").checked = enabled;
		this.saveOption("customCursor", enabled);
	}

	this.setTileSet = function(name) {
		if (name == "custom" && this.symbolSets.Custom)
			name = "custom:Custom";
		this.tileSet = Object.hasOwn(tileSets, name) ||
			name.startsWith("custom:") && Object.hasOwn(this.symbolSets, name.slice(7)) ? name : "automatic";
		this.options.querySelector("#tile-set").value = this.tileSet;
		this.symbolConfigDialog.querySelector("#symbol-manager-set").value = this.tileSet;
		this.saveOption("tileSet", this.tileSet);
		if (this.loadingOptions)
			return;
		this.closeSlotTray();
		this.refreshSymbols();
		if (this.dailyReturn)
			this.dailyReturn.symbols = this.symbols;
		if (this.suppose)
			this.suppose.displayed = null;
		if (this.proof)
			this.showProofPosition();
		else if (this.suppose)
			this.renderSuppose();
		else if (this.seed === undefined || this.seed === null)
			for (var row of this.rows)
				for (var [value, slot] of row.slots.entries())
					renderTileSymbol(slot.singleElem, slot.symbols[value]);
		if (this.supposeResult)
			this.showSupposeResult(this.supposeResult);
		this.actionController?.onPlayersChanged(this.actionController.players);
	}

	this.renderSymbolSets = function() {
		for (const select of [this.options.querySelector("#tile-set"),
			this.symbolConfigDialog.querySelector("#symbol-manager-set")]) {
			select.replaceChildren();
			for (const [value, name] of [
				...Object.entries(tileSets).filter(([, preset]) => !preset.hidden)
					.map(([id, preset]) => [id, preset.name]),
				...Object.keys(this.symbolSets).map(name => ["custom:" + name, name]),
			]) {
				const option = document.createElement("option");
				option.value = value;
				option.textContent = name;
				select.append(option);
			}
			select.value = this.tileSet;
		}
	}

	this.saveSymbolSets = function() {
		this.saveOption("customSymbols", JSON.stringify({ version: 2,
			sets: Object.entries(this.symbolSets).map(([name, config]) => ({ name, config })),
		}));
		this.renderSymbolSets();
	}

	this.updateSymbolName = function() {
		const name = this.symbolConfigDialog.querySelector("#symbol-name").value.trim();
		this.symbolConfigDialog.querySelector(".symbol-config-delete").disabled = !Object.hasOwn(this.symbolSets, name);
	}

	this.saveSymbolDraft = function() {
		if (!this.symbolDraft || this.symbolDraftName == null)
			return;
		const config = validateSymbolConfig(this.symbolDraft);
		if (!config)
			return;
		this.symbolSets[this.symbolDraftName] = config;
		this.saveSymbolSets();
		this.setTileSet("custom:" + this.symbolDraftName);
		this.updateSymbolName();
	}

	this.commitSymbolName = function() {
		if (!this.symbolDraft || this.symbolDraftName == null)
			return;
		const input = this.symbolConfigDialog.querySelector("#symbol-name");
		const name = input.value.trim() || this.symbolDraftName;
		input.value = name;
		if (name != this.symbolDraftName) {
			delete this.symbolSets[this.symbolDraftName];
			this.symbolDraftName = name;
			this.saveSymbolDraft();
		}
		this.updateSymbolName();
	}

	this.deleteSymbolSet = function() {
		const name = this.symbolConfigDialog.querySelector("#symbol-name").value.trim();
		if (!Object.hasOwn(this.symbolSets, name))
			return;
		delete this.symbolSets[name];
		this.saveSymbolSets();
		if (this.tileSet == "custom:" + name)
			this.setTileSet("automatic");
		this.loadSymbolManager();
		this.symbolConfigDialog.querySelector("#symbol-manager-set").focus();
	}

	this.unusedSymbolName = function() {
		let name = "Custom";
		for (let n = 1; Object.hasOwn(this.symbolSets, name); n++)
			name = "Custom " + n;
		return name;
	}

	this.selectSymbolSet = function(name) {
		this.commitSymbolName();
		this.setTileSet(name);
		this.loadSymbolManager();
	}

	this.loadSymbolManager = function() {
		const config = this.tileSet.startsWith("custom:") ? this.symbolSets[this.tileSet.slice(7)] : null;
		this.symbolDraft = config ? validateSymbolConfig(config) : defaultSymbolConfig(this.tileSet);
		this.symbolDraftName = config ? this.tileSet.slice(7) : null;
		const input = this.symbolConfigDialog.querySelector("#symbol-name");
		input.value = this.symbolDraftName || "";
		this.symbolConfigDialog.querySelector(".symbol-name-row").style.visibility = config ? "visible" : "hidden";
		const description = this.symbolConfigDialog.querySelector(".symbol-preset-description");
		description.style.visibility = config ? "hidden" : "visible";
		if (!config)
			description.textContent = tileSets[this.tileSet].description;
		input.disabled = !config;
		this.updateSymbolName();
		this.renderSymbolConfig();
	}

	this.duplicateSymbolSet = function() {
		this.commitSymbolName();
		this.symbolDraftName = this.unusedSymbolName();
		const input = this.symbolConfigDialog.querySelector("#symbol-name");
		input.value = this.symbolDraftName;
		input.disabled = false;
		this.symbolConfigDialog.querySelector(".symbol-name-row").style.visibility = "visible";
		this.symbolConfigDialog.querySelector(".symbol-preset-description").style.visibility = "hidden";
		this.saveSymbolDraft();
		this.renderSymbolConfig();
		input.focus();
		input.select();
	}

	this.openSymbolConfig = function() {
		if (this.options.hidden)
			return;
		this.loadSymbolManager();
		setDialogOpen(this.options, false);
		setDialogOpen(this.symbolConfigDialog, true);
		this.symbolConfigDialog.querySelector("#symbol-manager-set").focus();
	}

	this.renderSymbolConfig = function() {
		this.symbolConfigDialog.querySelector(".symbol-config-duplicate").textContent =
			this.symbolDraftName == null ? "Customize" : "Duplicate";
		const list = this.symbolConfigDialog.querySelector(".symbol-config-rows");
		list.replaceChildren();
		const draft = this.symbolDraft;
		const seasonal = this.symbolConfigDialog.querySelector("#symbol-seasonal");
		seasonal.checked = draft.seasonal;
		this.symbolConfigDialog.querySelector(".symbol-seasonal-row").style.visibility =
			this.symbolDraftName == null ? "hidden" : "visible";
		for (const [index, row] of draft.rows.entries()) {
			const item = document.createElement("li");
			item.className = "symbol-config-row";
			const select = document.createElement("select");
			select.id = "symbol-row-" + index;
			select.setAttribute("aria-label", "Row " + (index + 1) + " symbols");
			select.className = "symbol-row-select";
			select.disabled = this.symbolDraftName == null;
			let group;
			for (const [id, family] of Object.entries(symbolRows)) {
				/* Keep existing custom selections usable while hiding new artwork. */
				if (family.hidden && id != row.set)
					continue;
				if (!group || group.label != family.group) {
					group = document.createElement("optgroup");
					group.label = family.group;
					select.append(group);
				}
				const option = document.createElement("option");
				option.value = id;
				option.textContent = family.name;
				group.append(option);
			}
			select.value = row.set;
			select.addEventListener("change", () => {
				row.set = select.value;
				this.saveSymbolDraft();
				this.renderSymbolConfig();
				this.symbolConfigDialog.querySelectorAll(".symbol-row-select")[index].focus();
			});
			const preview = document.createElement("div");
			preview.className = "symbol-row-preview family-" + index;
			preview.style.setProperty("--tile-fg", row.color);
			preview.setAttribute("aria-label", "Row " + (index + 1) + " preview");
			const symbols = this.symbols[index];
			for (const symbol of symbols) {
				const tile = document.createElement("span");
				tile.className = "proof-tile";
				renderTileSymbol(tile, symbol);
				preview.append(tile);
			}
			const color = document.createElement("input");
			color.type = "color";
			color.disabled = this.symbolDraftName == null;
			color.className = "symbol-row-color";
			color.value = row.color;
			color.setAttribute("aria-label", "Row " + (index + 1) + " color");
			color.title = "Color";
			color.addEventListener("input", () => {
				row.color = color.value;
				preview.style.setProperty("--tile-fg", row.color);
				this.saveSymbolDraft();
			});
			item.append(select, preview, color);
			list.append(item);
		}
	}

	this.changeSymbolSeasonal = function(enabled) {
		if (!this.symbolDraft || this.symbolDraftName == null)
			return;
		this.symbolDraft.seasonal = enabled;
		this.saveSymbolDraft();
		this.renderSymbolConfig();
	}

	this.closeSymbolConfig = function() {
		if (this.symbolConfigDialog.hidden)
			return;
		this.commitSymbolName();
		this.symbolDraft = null;
		setDialogOpen(this.symbolConfigDialog, false);
		setDialogOpen(this.options, true);
		this.options.querySelector("#configure-symbols").focus();
	}

	this.setMilestones = function(show) {
		this.showMilestones = show;
		this.options.querySelector("#show-milestones").checked = show;
		this.saveOption("showMilestones", show);
	}

	this.setAutoDismissClues = function(enabled) {
		this.autoDismissClues = enabled;
		this.options.querySelector("#auto-dismiss-clues").checked = enabled;
		if (enabled)
			this.dismissExhaustedClues();
		this.saveOption("autoDismissClues", enabled);
	}

	this.setExtremeMode = function(enabled) {
		this.extremeMode = enabled;
		this.options.querySelector("#extreme-mode").checked = enabled;
		for (var level of difficultyLevels)
			this.options.querySelector("#random-" + level).disabled = enabled;
		this.options.querySelector(".random-difficulties").setAttribute("aria-disabled", String(enabled));
		this.updateSeedControls();
		this.updateSeedDifficulty();
		this.saveOption("extremeMode", enabled);
	}

	this.setRandomDifficulties = function(levels) {
		this.randomDifficulties = difficultyLevels.filter(level => levels.includes(level));
		for (var level of difficultyLevels)
			this.options.querySelector("#random-" + level).checked = this.randomDifficulties.includes(level);
		this.saveOption("randomDifficulties", JSON.stringify(this.randomDifficulties));
	}

	this.changeRandomDifficulties = function() {
		this.setRandomDifficulties(difficultyLevels.filter(level =>
			this.options.querySelector("#random-" + level).checked));
	}

	this.applyPracticePreference = function(enabled) {
		this.practiceModePreference = enabled;
		this.options.querySelector("#practice-mode").checked = enabled;
	}

	this.setPracticeMode = function(enabled) {
		if (this.actionController?.role == "guest") return false;
		this.applyPracticePreference(enabled);
		this.saveOption("practiceMode", enabled);
		const changed = this.applyPracticeMode(enabled);
		this.actionController?.rulesChanged();
		return changed;
	}

	this.applyPracticeMode = function(enabled) {
		/* Keep a finished room's timer and outcome intact. */
		if (this.actionController && this.gameOver) return true;
		if (!enabled && this.practiceMode && !this.gameOver) {
			this.say("Accepting enlightenment is a one-way door. " +
				"Your next journey will not be so calm.");
			return false;
		}
		this.practiceMode = enabled;
		if (enabled) {
			if (this.actionController) this.paused = false;
			this.manualPaused = false;
			if (!this.gameOver)
				this.scoreEligible = false;
			this.stopTimer();
		} else if (!this.gameOver && !this.paused &&
			   this.timerTimeout === null) {
			this.startTimer();
		}
		this.updatePauseControl();
		return true;
	}

	this.applyContinueAfterLoss = function(enabled) {
		this.continueAfterLoss = enabled;
		this.options.querySelector("#continue-after-loss").checked = enabled;
	}

	this.setContinueAfterLoss = function(enabled) {
		if (this.actionController?.role == "guest") return;
		this.applyContinueAfterLoss(enabled);
		this.saveOption("continueAfterLoss", enabled);
		this.actionController?.rulesChanged();
	}

	this.setSoundEffects = function(enabled) {
		this.soundEffects = enabled;
		this.options.querySelector("#sound-effects").checked = enabled;
		this.options.querySelector("#sound-volume").disabled = !enabled;
		if (this.soundGain)
			this.soundGain.gain.value = enabled ? this.soundVolume : 0;
		for (var name in this.soundSamples)
			this.soundSamples[name].muted = !enabled;
		this.saveOption("soundEffects", enabled);
	}

	this.setSoundVolume = function(volume) {
		this.soundVolume = Number.isFinite(volume) ?
			Math.max(0, Math.min(1, volume)) : 1;
		var input = this.options.querySelector("#sound-volume");
		input.value = Math.round(this.soundVolume * 100);
		input.setAttribute("aria-valuetext", input.value + "%");
		input.title = "Volume: " + input.value + "%";
		if (this.soundGain)
			this.soundGain.gain.value = this.soundEffects ? this.soundVolume : 0;
		for (var name in this.soundSamples)
			this.soundSamples[name].volume = this.soundVolumes[name] * this.soundVolume;
		this.saveOption("soundVolume", this.soundVolume);
	}

	this.setExpandTileChoices = function(enabled) {
		this.expandTileChoices = enabled;
		this.options.querySelector("#expand-tile-choices").checked = enabled;
		if (!enabled)
			this.closeSlotTray();
		this.saveOption("expandTileChoices", enabled);
	}

	this.setShowActionSelector = function(enabled) {
		this.showActionSelector = enabled;
		this.options.querySelector("#show-action-selector").checked = enabled;
		if (!enabled)
			this.discardMode = false;
		this.updateActionCursor();
		this.updateActionControls();
		this.saveOption("showActionSelector", enabled);
	}

	this.showRoster = function() {
		if (this.rosterButton.disabled)
			return;
		this.rosterPeek = true;
		this.updateGameTools();
	}

	this.explanationPosition = function() {
		return JSON.stringify([this.positionSnapshot(), this.suppose ? this.supposeSnapshot() : null]);
	}

	this.showSupposeView = function(button) {
		if (this.supposeButton.disabled)
			return;
		var nesting = this.suppose && !this.supposeControls.hidden && !this.rosterPeek;
		this.rosterPeek = false;
		if (this.suppose && (this.proof || this.hintRequest)) {
			var saved = { proof: this.proof, request: this.hintRequest,
				message: this.hintExplanation, highlights: [...(this.hintRequest?.highlights || [])],
				panelVisible: !this.proofControls.hidden, identity: this.gameIdentity };
			if (this.proof) this.closeProof();
			else this.clearHint();
			saved.position = this.explanationPosition();
			this.savedExplanation = saved;
		}
		if (!this.suppose || nesting) {
			if (this.proof) this.closeProof();
			this.enterSuppose(button);
		}
		this.updateSupposeControls();
	}

	this.recapHintStep = function() {
		if (!this.proof?.recap || this.proofControls.hidden)
			return;
		const { steps, position, initial } = this.proof;
		const step = steps[position - 1];
		if (step?.hint || step?.resume)
			return step;
		if (step?.earlier)
			return step.earlier;
		const event = step ? (step.event?.type === "suppose-keep" ? step.clock : step.event) : initial;
		if (event)
			return steps.find(s => s.earlier?.event === event)?.earlier;
	}

	this.showHintView = function() {
		if (this.proof?.recap) {
			const step = this.recapHintStep();
			if (step) {
				if (step.resume)
					Object.assign(this.proof, step.resume);
				else
					this.explainRecapPlacement(step);
				this.showProofPosition();
				return;
			}
			if (!this.proof.loss)
				return;
			this.closeProof();
		}
		var returning = this.rosterPeek && (this.proof || this.hintRequest && !this.proofControls.hidden);
		this.rosterPeek = false;
		var saved = this.savedExplanation;
		this.savedExplanation = null;
		if (saved && saved.identity === this.gameIdentity && saved.position === this.explanationPosition()) {
			if (saved.proof) {
				this.proof = saved.proof;
				this.openProofDisplay();
			} else {
				this.hintRequest = saved.request;
				this.setHintHighlights(saved.highlights);
				for (var clue of saved.request.step?.clues || [])
					clue.display?.classList.add("hint-current");
				if (saved.panelVisible) this.showHintExplanation(saved.message);
				else this.updateSupposeControls();
			}
		} else if (!returning) {
			this.explainLoss();
		}
		this.updateGameTools();
	}

	this.updateGameTools = function() {
		if (this.savedExplanation && (this.savedExplanation.identity !== this.gameIdentity ||
		    this.savedExplanation.position !== this.explanationPosition()))
			this.savedExplanation = null;
		var started = this.seed !== undefined && this.pendingSeed === undefined;
		this.gameTools.disabled = !started;
		const viewing = !!this.proof?.recap;
		const recapHint = this.recapHintStep();
		this.proofControls.classList[viewing ? "add" : "remove"]("recap-active");
		const enabled = !!this.recap && !this.actionController;
		this.highlightsButton.hidden = this.movesButton.hidden = !enabled;
		const overview = !this.proof || (viewing && this.proofControls.hidden);
		this.recapSummary.hidden = !enabled || !overview;
		if (enabled) {
			this.recapDifficulty.disabled = !this.analysisUnlocked;
			const has = this.recap.hasHighlights;
			const highlights = this.highlightsButton, moves = this.movesButton;
			highlights.disabled = !has && overview;
			highlights.title = !overview ? (has ? "Show highlights" : "Return to overview") :
				(has ? "Expand highlights" : "No highlights");
			highlights.setAttribute("aria-label", highlights.title);
			highlights.setAttribute("aria-haspopup", overview && has ? "dialog" : "false");
			highlights.setAttribute("aria-pressed", String(overview && has));
			const viewingMoves = viewing && !overview && !recapHint?.resume;
			moves.title = viewingMoves ? "Go to first move" :
				viewing || this.recap.bookmark ? "Resume viewing moves" : "View moves from start";
			moves.setAttribute("aria-label", moves.title);
			moves.setAttribute("aria-pressed", String(viewingMoves));
			this.explainButton.disabled = !this.recap.loss && !recapHint;
		}
		var hintLabel = recapHint ? (recapHint.resume ? "Back to recap" :
			recapHint.hint.discard ? "Explain discard" : "Explain placement") :
			viewing ? (this.proof.loss ? "Explain mistake" : "Hint") :
			this.savedExplanation || this.rosterPeek && (this.proof || this.hintRequest) ?
			"Show explanation" : this.proof ? "Close proof" : this.pendingProof ? "Explain mistake" : "Hint";
		this.explainButton.title = hintLabel;
		this.explainButton.setAttribute("aria-label", hintLabel);
		var multiplayer = document.body.classList.contains("multiplayer");
		var reasoning = !!(this.proof || this.suppose || this.supposeResult ||
			this.hintRequest && !this.proofControls.hidden);
		this.rosterButton.disabled = !multiplayer;
		if (!multiplayer || !reasoning)
			this.rosterPeek = false;
		document.body.classList[this.rosterPeek ? "add" : "remove"]("roster-peek");
		this.rosterButton.setAttribute("aria-pressed", String(multiplayer && (!reasoning || this.rosterPeek)));
		this.rosterButton.title = "Show players";
		this.rosterButton.setAttribute("aria-label", "Show players");
		var explanation = viewing ? !!recapHint?.resume : !!(this.proof || this.hintRequest && !this.proofControls.hidden);
		this.explainButton.setAttribute("aria-pressed", String(explanation && !this.rosterPeek));
		this.explainButton.classList[explanation && !this.rosterPeek ? "add" : "remove"]("active");
		var supposeVisible = !!(this.suppose || this.supposeResult) && !explanation && !this.rosterPeek;
		var nesting = !!this.suppose && supposeVisible;
		var supposeLabel = nesting ? "Start a nested supposition" :
			this.suppose ? "Show supposition" : "Enter suppose mode";
		this.supposeButton.title = supposeLabel;
		this.supposeButton.setAttribute("aria-label", supposeLabel);
		this.supposeButton.disabled = (!this.suppose || nesting) &&
			!!(this.actionController?.joinRequest || this.gameOver || this.paused ||
			   this.supposeReplay || this.pendingSeed !== undefined ||
			   nesting && (!this.suppose.assumption || this.suppose.pending || this.hasSupposeConflict()));
		this.supposeButton.setAttribute("aria-pressed", String(nesting));
		this.supposeButton.setAttribute("aria-expanded", String(supposeVisible));
	}

	this.updateActionControls = function() {
		this.updatePauseControl();
		if (this.seed === undefined)
			document.body.classList.remove("game-started");
		else
			document.body.classList.add("game-started");
		this.boardActions.disabled = this.gameOver;
		this.boardActions.hidden = !this.showActionSelector;
		this.slotTrayAction.hidden = !this.showActionSelector;
		var showInvitation = this.dailyResultOpen ||
			(this.pendingSeed !== undefined && !this.invitationDeclined);
		var openingInvitation = this.invitation.hidden && showInvitation;
		setDialogOpen(this.invitation, showInvitation);
		if (openingInvitation && !this.dailyResultOpen) {
			var accept = this.invitation.querySelector(".invitation-accept");
			accept.classList.add("invitation-initial-focus");
			accept.focus();
		}
		this.updateGameTools();
	}

	this.updateFullscreenButton = function() {
		var button = this.options.querySelector("#fullscreen-button");
		button.hidden = !document.fullscreenEnabled;
		button.value = document.fullscreenElement ?
			"Exit full screen" : "Enter full screen";
	}

	this.toggleFullscreen = function() {
		var action = document.fullscreenElement ?
			document.exitFullscreen() :
			document.documentElement.requestFullscreen({
				navigationUI: "hide",
			});
		action.catch(function() {
			/* The browser may decline a fullscreen request. */
		});
	}

	this.getAudioContext = function() {
		if (this.audioContext)
			return this.audioContext;
		if (typeof window == "undefined")
			return null;
		var AudioContext = window.AudioContext || window.webkitAudioContext;
		if (!AudioContext)
			return null;
		try {
			this.audioContext = new AudioContext();
		} catch (e) {
			return null;
		}
		return this.audioContext;
	}

	this.getSoundOutput = function(context) {
		if (!this.soundGain) {
			this.soundGain = context.createGain();
			this.soundGain.gain.value = this.soundEffects ? this.soundVolume : 0;
			this.soundGain.connect(context.destination);
		}
		return this.soundGain;
	}

	this.loadSampleSound = function(name) {
		var context = this.getAudioContext();
		if (!context ||
		    this.soundBuffers[name] || this.soundBufferPromises[name])
			return;
		var puzzle = this;
		if (typeof fetch == "undefined")
			return;
		this.soundBufferPromises[name] = fetch(this.soundSamples[name].src)
			.then(function(response) {
				return response.arrayBuffer();
			})
			.then(function(data) {
				return context.decodeAudioData(data);
			})
			.then(function(buffer) {
				puzzle.soundBuffers[name] = buffer;
			})
			.catch(function(error) {
				if (typeof console != "undefined")
					console.warn("falling back to media playback for " +
						name + " sound", error);
				/* The media element remains available as a fallback. */
			});
	}

	this.playMediaSampleSound = function(name, rate) {
		var audio = new Audio(this.soundSamples[name].src);
		audio.preservesPitch = false;
		audio.muted = !this.soundEffects;
		audio.volume = this.soundVolumes[name] * this.soundVolume;
		audio.playbackRate = rate;
		var playback = audio.play();
		if (playback)
			playback.catch(function() {});
	}

	this.playSampleSound = function(name) {
		var audio = this.soundSamples[name];
		if (!audio)
			return;
		var variation = this.soundVariations[name];
		var position = this.soundSequencePositions[name] || 0;
		var rate = 1 + variation * this.soundSequence[position];
		this.soundSequencePositions[name] =
			(position + 1) % this.soundSequence.length;

		var context = this.getAudioContext();
		var buffer = this.soundBuffers[name];
		if (!context || !buffer) {
			this.loadSampleSound(name);
			this.playMediaSampleSound(name, rate);
			return;
		}
		if (context.state == "suspended")
			context.resume();
		var source = context.createBufferSource();
		var gain = context.createGain();
		source.buffer = buffer;
		source.playbackRate.value = rate;
		gain.gain.value = this.soundVolumes[name];
		source.connect(gain).connect(this.getSoundOutput(context));
		source.start();
	}

	this.playSound = function(type) {
		if (this.effectsSuppressed || !this.soundEffects)
			return;
		if (this.soundSamples[type]) {
			this.playSampleSound(type);
			return;
		}
		var context = this.getAudioContext();
		if (!context)
			return;
		if (context.state == "suspended")
			context.resume();
		var output = this.getSoundOutput(context);
		var variation = 0.94 + Math.random() * 0.12;
		if (type == "win") {
			var notes = [587.33, 783.99, 659.25, 880,
				     783.99, 1046.5, 880, 1174.66,
				     1046.5, 1318.51, 1174.66, 1567.98];
			var delays = [0, 0.09, 0.17, 0.26, 0.34, 0.43,
				      0.52, 0.62, 0.73, 0.85, 0.98, 1.12];
			for (var i = 0; i < notes.length; i++)
				playChime(context, notes[i] * variation, delays[i],
					i == notes.length - 1 ? 0.07 : 0.05, output);
		} else if (type == "practice-mistake") {
			playChime(context, 523.25 * variation, 0, 0.018, output);
			playChime(context, 440 * variation, 0.13, 0.014, output);
		}
	}

	for (var name in this.soundSamples)
		this.loadSampleSound(name);

	var randomDifficulties = difficultyLevels;
	try {
		var storedDifficulties = JSON.parse(localStorage.getItem("randomDifficulties"));
		if (Array.isArray(storedDifficulties) &&
		    storedDifficulties.every(level => randomDifficulties.includes(level)))
			randomDifficulties = storedDifficulties;
	} catch (e) {
		/* Missing or invalid preferences use all difficulties. */
	}
	this.highScores = [];
	this.pantheonLevel = "all";
	this.pantheonMultiplayer = false;
	this.hasMultiplayerHistory = false;
	this.pantheonLoading = false;
	this.gameStats = { won: 0, lost: 0 };
	/* Applying saved preferences must not write a stale snapshot back. */
	this.loadingOptions = true;
	this.symbolSets = readSymbolSets();
	this.renderSymbolSets();
	this.setTileSet(readOption("tileSet", "automatic"));
	this.setRandomDifficulties(randomDifficulties);
	this.setExtremeMode(readOption("extremeMode", false));
	this.setCustomCursor(readOption("customCursor", true));
	this.setMilestones(readOption(
		"showMilestones", this.showMilestones));
	this.setAutoDismissClues(readOption("autoDismissClues", true));
	this.setPracticeMode(readOption(
		"practiceMode", this.practiceModePreference));
	this.setContinueAfterLoss(readOption(
		"continueAfterLoss", this.continueAfterLoss));
	this.setSoundEffects(readOption("soundEffects", true));
	this.setSoundVolume(readOption("soundVolume", 1));
	this.setExpandTileChoices(readOption(
		"expandTileChoices", this.expandTileChoices));
	this.setShowActionSelector(readOption(
		"showActionSelector", this.showActionSelector));
	this.loadingOptions = false;
	initializePortraitClueLayout();
	this.updateFullscreenButton();

	this.refreshSymbols();
	this.clear();
}

function formatTime(elapsed) {
	var totalSeconds = Math.floor(elapsed / 1000);
	var minutes = Math.floor(totalSeconds / 60);
	var seconds = totalSeconds % 60;
	return minutes + ":" + (seconds < 10 ? "0" : "") + seconds;
}

function romanNumeral(number) {
	var result = "";
	for (var [value, symbol] of [
		[1000, "M"], [900, "CM"], [500, "D"], [400, "CD"],
		[100, "C"], [90, "XC"], [50, "L"], [40, "XL"],
		[10, "X"], [9, "IX"], [5, "V"], [4, "IV"], [1, "I"],
	]) {
		while (number >= value) {
			result += symbol;
			number -= value;
		}
	}
	return result;
}

function formatScoreDate(timestamp, compact) {
	if (timestamp === null)
		return "Earlier";
	var date = new Date(timestamp);
	var month = date.toLocaleDateString(undefined, { month: compact ? "short" : "long" });
	return date.getDate() + " " + month + " " +
		date.getFullYear() + (compact ? "" : " CE");
}

function atticMonth(timestamp) {
	/* Decorative correspondence only; the Attic calendar was lunar. */
	var months = [
		"Gamelion", "Anthesterion", "Elaphebolion", "Mounichion",
		"Thargelion", "Skirophorion", "Hekatombaion", "Metageitnion",
		"Boedromion", "Pyanopsion", "Maimakterion", "Poseideon",
	];
	return months[new Date(timestamp).getMonth()];
}

function greekNumeralDay(timestamp) {
	var day = new Date(timestamp).getDate();
	var tens = ["", "ι", "κ", "λ"];
	var units = ["", "α", "β", "γ", "δ", "ε", "ϛ", "ζ", "η", "θ"];
	return tens[Math.floor(day / 10)] + units[day % 10] + "\u0374";
}

function formatOlympiad(timestamp) {
	var date = new Date(timestamp);
	var olympiadYear = date.getFullYear();
	/* Use July 1 as a decorative approximation of the summer boundary. */
	if (date.getMonth() < 6)
		olympiadYear--;
	var yearsSinceFirst = olympiadYear + 775;
	var olympiad = Math.floor(yearsSinceFirst / 4) + 1;
	var year = yearsSinceFirst % 4 + 1;
	return "Olympiad " + olympiad + "." + year;
}

/* Chronicle recordings are versioned independently of diagnostic exports.
 * Store only the initial board and the actions needed to rebuild it. The
 * game clock can stop, or switch to infinity (null) and back. */
async function encodeRunMoves({ initial, events }) {
	let time = initial.timerElapsed ?? 0;
	const moves = events.map(({ domains, placements, depth, playerAction, position,
		replay, elapsed, timerElapsed = elapsed, ...move }) => {
		if (replay)
			move.replay = true;
		if (move.type === "suppose-rewind")
			move.position = position;
		move.dt = timerElapsed === null ? null : timerElapsed - time;
		if (timerElapsed !== null)
			time = timerElapsed;
		return move;
	});
	const json = JSON.stringify({ version: 1, initial, moves });
	const stream = new Blob([json]).stream().pipeThrough(new CompressionStream("gzip"));
	return new Response(stream).arrayBuffer();
}

async function decodeRunMoves(data) {
	const stream = new Blob([data]).stream().pipeThrough(new DecompressionStream("gzip"));
	const { version, initial, moves } = await new Response(stream).json();
	const seed = parseSeed(initial.seed);
	if (version !== 1 || initial.generatorVersion !== puzzleGeneratorVersion || seed === null)
		throw new Error("Unsupported Chronicle recording");
	const puzzle = puzzleFromSeed(seed);
	const revealedClues = initial.revealedClues.slice();
	let time = initial.timerElapsed ?? 0;
	let main = initial.domains;
	const branches = [];
	const placements = domains => domains.map(row => row.reduce((mask, bits, symbol) =>
		bits && !(bits & (bits - 1)) ? mask | (1 << symbol) : mask, 0));

	// Share unchanged boards across steps. Only the affected row can
	// change, including any automatic placements triggered by the move.
	function apply(before, row, column, symbol, discard) {
		const after = before.slice();
		after[row] = before[row].slice();
		applyMove(after, puzzle.rows[row].slots[column], symbol, discard, puzzle.rows);
		propagatePencilRow(after[row]);
		return after;
	}

	const events = moves.map(({ dt, ...event }) => {
		const branch = branches.at(-1);
		event.depth = branches.length;
		event.timerElapsed = dt === null ? null : (time += dt);
		const { row, column, symbol } = event;
		if (event.type === "move") {
			event.playerAction = true;
			event.replay = !!event.replay;
			const discard = event.action === "remove";
			// Failed attempts leave the main board alone.
			if ((puzzle.rows[row].slots[column].value === symbol) !== discard)
				main = apply(main, row, column, symbol, discard);
		} else if (event.type === "suppose-move") {
			const next = apply(branch.steps[branch.position], row, column, symbol, event.discard);
			branch.position++;
			branch.steps.splice(branch.position, Infinity, next);
		} else if (event.type === "suppose-rewind") {
			branch.position = event.position;
		}

		// Enter, leave, and clue reveals are recorded before the change.
		if (branch) {
			event.position = branch.position;
			event.domains = branch.steps[branch.position];
		} else {
			event.domains = main;
			event.placements = placements(main);
		}
		switch (event.type) {
		case "suppose-enter":
			branches.push({ steps: [event.domains], position: 0 });
			break;
		case "suppose-keep": {
			// Nested Apply splices the steps into the parent. On the
			// main board Apply and Reject record ordinary moves.
			const parent = branches.at(-2);
			if (parent) {
				parent.steps.length = parent.position + 1;
				parent.steps.push(...branch.steps.slice(1, branch.position + 1));
				parent.position += branch.position;
			}
			break;
		}
		case "suppose-leave":
			branches.length = event.all ? 0 : branches.length - 1;
			break;
		case "reveal-clue": {
			revealedClues.push(event.index);
			const clue = puzzle.clues[event.index];
			if (clue.applyInitialState)
				main = apply(main, puzzle.rows.indexOf(clue.row), clue.row.slots.indexOf(clue.slot),
					clue.slot.value, false);
			break;
		}
		}
		return event;
	});
	const final = { seed: initial.seed, extreme: initial.extreme, revealedClues,
		generatorVersion: initial.generatorVersion, domains: main, placements: placements(main) };
	return { version: 1, initial, events, final };
}

/* Move data is local to the Chronicle. Never read it during score queries
 * or make a score depend on the success of a much larger write. */
function accessRunMoves(id, data) {
	return new Promise((resolve, reject) => {
		const request = openRunDatabase();
		request.onerror = () => reject(request.error);
		request.onsuccess = () => {
			const db = request.result;
			try {
				const tx = db.transaction("moves", data ? "readwrite" : "readonly");
				const store = tx.objectStore("moves");
				const op = data ? store.put(data, id) : store.get(id);
				tx.oncomplete = () => resolve(op.result);
				tx.onabort = () => reject(tx.error);
			} catch (e) {
				reject(e);
			} finally {
				db.close();
			}
		};
	});
}

async function loadRunMoves(id) {
	const data = await accessRunMoves(id);
	return data ? decodeRunMoves(data) : null;
}

/* Numeric multiplayer flags are valid IndexedDB keys; booleans are not. */
function openRunDatabase() {
	var request = indexedDB.open("logos", 4);
	request.onupgradeneeded = function(event) {
		var store = event.oldVersion < 1 ?
			request.result.createObjectStore("runs", { autoIncrement: true }) :
			request.transaction.objectStore("runs");
		if (event.oldVersion < 4)
			request.result.createObjectStore("moves");
		if (event.oldVersion < 3) {
			if (store.indexNames.contains("outcomeElapsed"))
				store.deleteIndex("outcomeElapsed");
			store.createIndex("multiplayerOutcomeElapsed", ["multiplayer", "outcome", "elapsed"]);
			store.createIndex("multiplayerId", "multiplayerId", { unique: true });
			store.openCursor().onsuccess = function(event) {
				var cursor = event.target.result;
				if (!cursor)
					return;
				var run = cursor.value;
				/* Histories predating multiplayer contain only solo runs. */
				run.multiplayer = 0;
				cursor.update(run);
				cursor.continue();
			};
		}
	};
	return request;
}

/* Import legacy scores and optionally append a run, then return a committed
 * Pantheon summary. Record keys are exposed as id, but remain out-of-line.
 */
function accessRunHistory(run, includeRuns, level = "all", multiplayer = false) {
	return new Promise(function(resolve) {
		if (typeof indexedDB == "undefined") {
			resolve(null);
			return;
		}
		var request = openRunDatabase();
		request.onerror = function() { resolve(null); };
		request.onsuccess = function() {
			var db = request.result;
			db.onversionchange = function() { db.close(); };
			var legacy = null;
			try {
				legacy = localStorage.getItem("highScores");
			} catch (e) {
				/* IndexedDB may still be usable when localStorage is not. */
			}
			try {
				var scores = parseLegacyScores(legacy);
				var transaction = db.transaction("runs",
					run || legacy !== null ? "readwrite" : "readonly");
				var store = transaction.objectStore("runs");
				var summary = { highScores: [], gameStats: { won: 0, lost: 0 } };
				if (level != "all")
					summary.unratedRuns = [];
				var added = [];
				transaction.oncomplete = function() {
					db.close();
					for (var i = 0; i < added.length; i++)
						added[i].entry.id = added[i].id;
					/* Leave legacy data intact until its import commits. */
					try {
						if (legacy !== null)
							localStorage.removeItem("highScores");
						localStorage.removeItem("gameStats");
					} catch (e) {
						/* A later access can retry the cleanup. */
					}
					resolve(summary);
				};
				transaction.onabort = function() {
					db.close();
					resolve(null);
				};
				function add(entry) {
					entry.multiplayer = entry.multiplayer ? 1 : 0;
					store.add(entry).onsuccess = function(event) {
						added.push({ entry: entry, id: event.target.result });
					};
				}
				function readSummary() {
					/* Read/write transactions serialize tabs sharing this database. */
					if (run?.multiplayer && run.multiplayerId) {
						var shared = run;
						run = null;
						store.index("multiplayerId").getKey(shared.multiplayerId).onsuccess = function(event) {
							var id = event.target.result;
							if (id === undefined)
								add(shared);
							else
								added.push({ entry: shared, id: id });
							readSummary();
						};
						return;
					}
					if (run)
						add(run);
					if (includeRuns) {
						summary.runs = [];
						store.openCursor().onsuccess = function(event) {
							var cursor = event.target.result;
							if (!cursor)
								return;
							summary.runs.push(Object.assign({}, cursor.value,
								{ id: cursor.primaryKey }));
							cursor.continue();
						};
					}
					var index = store.index("multiplayerOutcomeElapsed");
					/* Return only the first matching key, without reading a run. */
					index.getKey(IDBKeyRange.bound([1], [2], false, true)).onsuccess = function(event) {
						summary.hasMultiplayer = event.target.result !== undefined;
					};
					var mode = multiplayer ? 1 : 0;
					var wins = IDBKeyRange.bound([mode, "won", 0], [mode, "won", Number.MAX_VALUE]);
					var losses = IDBKeyRange.bound([mode, "lost", 0], [mode, "lost", Number.MAX_VALUE]);
					index.count(wins).onsuccess = function(event) {
						summary.gameStats.won = event.target.result;
					};
					index.count(losses).onsuccess = function(event) {
						summary.gameStats.lost = event.target.result;
					};
					index.openCursor(wins).onsuccess = function(event) {
						var cursor = event.target.result;
						if (!cursor)
							return;
						var entry = Object.assign({}, cursor.value, { id: cursor.primaryKey });
						/* Preserve Extreme times in history without ranking them. */
						if (entry.extreme) {
							cursor.continue();
							return;
						}
						if (level == "all" || hasRunDifficulty(entry) &&
						    entry.difficulty.level == level)
							summary.highScores.push(entry);
						else if (!hasRunDifficulty(entry) && canRateRun(entry))
							summary.unratedRuns.push(entry);
						if (summary.highScores.length < 10)
							cursor.continue();
					};
				}
				if (!scores.length) {
					readSummary();
				} else {
					/* Only legacy import needs to inspect the full history. */
					store.getAll().onsuccess = function(event) {
						var known = new Set(event.target.result.filter(function(entry) {
							return entry.outcome == "won" && !entry.multiplayer;
						}).map(legacyScoreKey));
						for (var i = 0; i < scores.length; i++) {
							var key = legacyScoreKey(scores[i]);
							if (known.has(key))
								continue;
							known.add(key);
							add(Object.assign({}, scores[i], {
								outcome: "won", generatorVersion: 1,
								rows: 6, columns: 6,
							}));
						}
						readSummary();
					};
				}
			} catch (e) {
				db.close();
				resolve(null);
			}
		};
	}).catch(function() {
		/* Storage failures must not prevent finishing the game. */
		return null;
	});
}

/* Patch only difficulty, preserving the stored run and its out-of-line key.
 * A failed cache write is harmless: a future visit can calculate it again.
 */
function saveRunDifficulty(id, difficulty) {
	return new Promise(function(resolve) {
		if (typeof indexedDB == "undefined" || id === undefined) {
			resolve(false);
			return;
		}
		var request = openRunDatabase();
		request.onerror = function() { resolve(false); };
		request.onsuccess = function() {
			var db = request.result;
			db.onversionchange = function() { db.close(); };
			try {
				var transaction = db.transaction("runs", "readwrite");
				transaction.oncomplete = function() { db.close(); resolve(true); };
				transaction.onabort = function() { db.close(); resolve(false); };
				var store = transaction.objectStore("runs");
				store.get(id).onsuccess = function(event) {
					var run = event.target.result;
					if (run) {
						run[run.extreme ? "extremeDifficulty" : "difficulty"] = difficulty;
						store.put(run, id);
					}
				};
			} catch (e) {
				db.close();
				resolve(false);
			}
		};
	}).catch(function() { return false; });
}

function legacyScoreKey(score) {
	return JSON.stringify([score.date, score.seed, score.elapsed]);
}

function parseLegacyScores(raw) {
	var scores = JSON.parse(raw || "[]");
	if (!Array.isArray(scores))
		throw new Error("Invalid legacy high scores");
	return scores.map(function(score) {
		/* Early versions stored only elapsed times, then added dates and seeds. */
		if (Number.isFinite(score) && score >= 0)
			return { elapsed: score, date: null };
		if (!score || !Number.isFinite(score.elapsed) || score.elapsed < 0)
			throw new Error("Invalid legacy high score");
		var entry = { elapsed: score.elapsed, date: null };
		if (Number.isFinite(score.date) && score.date >= 0)
			entry.date = score.date;
		if (Number.isInteger(score.seed) && score.seed >= 0 && score.seed <= 0xffffffff)
			entry.seed = score.seed;
		return entry;
	});
}

function playChime(context, frequency, delay, volume, output) {
	var partials = [1, 2.76, 5.4, 8.93];
	var strengths = [0.7, 1, 0.32, 0.12];
	var durations = [1.5, 1.15, 0.65, 0.38];
	var start = context.currentTime + delay;
	for (var i = 0; i < partials.length; i++) {
		var oscillator = context.createOscillator();
		var gain = context.createGain();
		oscillator.type = "sine";
		oscillator.frequency.value = frequency * partials[i];
		gain.gain.setValueAtTime(0.0001, start);
		gain.gain.exponentialRampToValueAtTime(volume * strengths[i],
			start + 0.002);
		gain.gain.exponentialRampToValueAtTime(0.0001,
			start + durations[i]);
		oscillator.connect(gain).connect(output);
		oscillator.start(start);
		oscillator.stop(start + durations[i]);
	}
}

/* Shared by gameplay and reconstruction of stored version-1 seeds. */
function generatePuzzleClues(puzzle, horizontalLimit, verticalLimit) {
	puzzle.clues = [];
	var types = [ExactClue, OrderClue, Adjacent2Clue,
		     Adjacent3Clue, ColumnClue];
	do {
		// Adding a clue can only narrow the candidates. Start over
		// when pruning or display limits have removed clues.
		var domains = initialDomains(puzzle);
		while (!cluesSolve(puzzle, puzzle.clues, domains)) {
			var type = weightedChoice(types);
			var clue = new type(puzzle);
			puzzle.clues.push(clue);
			if (clue.displayType)
				clue.active = true;
		}

		for (var i = puzzle.clues.length - 1; i >= 0; i--) {
			var without = puzzle.clues.slice();
			without.splice(i, 1);
			if (cluesSolve(puzzle, without))
				puzzle.clues = without;
		}

		puzzle.clues = limitDisplayedClues(puzzle.clues,
			"horizontal", horizontalLimit);
		puzzle.clues = limitDisplayedClues(puzzle.clues,
			"vertical", verticalLimit);
	} while (!cluesSolve(puzzle, puzzle.clues));
}

/* Deterministically prune a normal puzzle with the full solver. Return the
 * retained clue indices, or null if deduction still solves the result. */
function extremeClueIndices(puzzle) {
	var indices = puzzle.clues.map((clue, index) => index);
	for (var i = indices.length - 1; i >= 0; i--) {
		var without = indices.filter((index, position) => position !== i);
		if (countSolutions(puzzle, without.map(index => puzzle.clues[index])) === 1)
			indices = without;
	}
	return cluesSolve(puzzle, indices.map(index => puzzle.clues[index])) ? null : indices;
}

/* Enumerate the joint support of two clues, including row uniqueness.
 * This stronger deduction is for rating only: seed reconstruction must keep
 * using the original ordinary solver. */
function cluePairTuples(puzzle, clue) {
	var size = puzzle.rows[0].slots.length;
	var slots = clueSlots(clue);
	var variables = slots.map(s => puzzle.rows.indexOf(s.row) * size + s.value);
	var tuples = [];
	function enumerate(cols) {
		if (cols.length < slots.length) {
			for (var col = 0; col < size; col++) enumerate([...cols, col]);
			return;
		}
		var valid;
		switch (clue.constructor.name) {
		case 'ExactClue': valid = cols[0] === clue.row.slots.indexOf(clue.slot); break;
		case 'ColumnClue': valid = cols[0] === cols[1]; break;
		case 'OrderClue': valid = cols[0] < cols[1]; break;
		case 'Adjacent2Clue': valid = Math.abs(cols[0] - cols[1]) === 1; break;
		case 'Adjacent3Clue': valid = Math.abs(cols[0] - cols[1]) === 1 &&
			cols[0] + cols[2] === 2 * cols[1]; break;
		default: throw new Error('unknown clue');
		}
		if (valid) tuples.push(variables.map((v, i) => [v, cols[i]]));
	}
	enumerate([]);
	return tuples;
}

function compileCluePairs(puzzle) {
	var size = puzzle.rows[0].slots.length;
	var clues = puzzle.clues.map(c => cluePairTuples(puzzle, c));
	var pairs = [];
	for (var i = 0; i < clues.length; i++) {
		for (var j = i + 1; j < clues.length; j++) {
			var variables = [...new Set([...clues[i][0], ...clues[j][0]].map(([v]) => v))];
			// Disjoint rows cannot interact through equality or row uniqueness.
			if (!clues[i][0].some(([a]) => clues[j][0].some(([b]) => (a / size | 0) === (b / size | 0))))
				continue;
			var tuples = [];
			for (var a of clues[i]) for (var b of clues[j]) {
				var merged = new Map();
				var valid = true;
				for (var [v, col] of [...a, ...b]) {
					if (merged.has(v) && merged.get(v) !== col) { valid = false; break; }
					for (var [w, other] of merged) {
						if (v !== w && (v / size | 0) === (w / size | 0) && col === other)
							valid = false;
					}
					merged.set(v, col);
				}
				if (valid) tuples.push(variables.map(v => 1 << merged.get(v)));
			}
			if (!tuples.length) throw new Error('inconsistent clue pair');
			pairs.push({ variables, tuples });
		}
	}
	return pairs;
}

function applyCluePairDeduction(pairs, domains) {
	var size = domains[0].length;
	for (var { variables, tuples } of pairs) {
		var current = variables.map(v => domains[v / size | 0][v % size]);
		var supported = variables.map(() => 0);
		for (var tuple of tuples) {
			if (tuple.every((bit, i) => bit & current[i]))
				tuple.forEach((bit, i) => supported[i] |= bit);
		}
		if (supported.some(bits => !bits)) throw new Error('pair has no support');
		if (supported.some((bits, i) => bits !== current[i])) {
			variables.forEach((v, i) => domains[v / size | 0][v % size] = supported[i]);
			return true;
		}
	}
	return false;
}

function difficultyCandidates(domains) {
	var total = 0;
	for (var row of domains)
		for (var bits of row)
			total += countBits(bits);
	return total;
}

/* Count interruptions after ordinary and two-clue deductions along a route.
 * At each stall, reject the trial that unlocks the most candidate removals.
 * This is a reproducible estimate, not the minimum over all solving routes.
 * Fall back to bounded nested contradictions when single trials fail. */
function traceExtremeDifficulty(puzzle, maxTrials = 20000, options = {}) {
	var size = puzzle.rows[0].slots.length;
	var domains = puzzle.rows.map(() => Array(size).fill((1 << size) - 1));
	var result = { bottlenecks: 0, complete: false, maxDepth: 0, pairDeductions: 0 };
	var budget = { remaining: maxTrials };
	var trialCache = [];
	if (options.measureCost)
		result.costs = [];
	var route = options.route || 0;
	var clues = clueRouteOrder(puzzle.clues, route);
	var pairs = options.twoClueDeductions === false ? [] :
		clueRouteOrder(options.cluePairs || compileCluePairs(puzzle), route);
	function trialSize(trial, cacheIndex) {
		var cached = trialCache[cacheIndex];
		/* The real board only loses candidates. A failed assumption
		 * stays false; a consistent trial retains all its deductions.
		 * Resume propagation only if the parent has narrowed it further.
		 * Measure the chosen proof afresh below so costs and clue-order
		 * effects are independent of this search cache. */
		if (cached !== false) {
			var assumed, changed = false;
			if (cached) {
				assumed = cached.map((row, r) => row.map((bits, s) => {
					var value = bits & domains[r][s];
					if (value != bits)
						changed = true;
					return value;
				}));
				if (!changed)
					return Infinity;
			} else {
				assumed = copyDomains(domains);
				assumed[trial.row][trial.symbol] = trial.bit;
			}
			if (cluesAllow(puzzle, clues, assumed)) {
				trialCache[cacheIndex] = assumed;
				return Infinity;
			}
			trialCache[cacheIndex] = false;
		}
		var after = copyDomains(domains);
		after[trial.row][trial.symbol] &= ~trial.bit;
		if (!cluesAllow(puzzle, clues, after))
			return null;
		return difficultyCandidates(after);
	}
	if (!cluesAllow(puzzle, clues, domains))
		return result;
	while (difficultyCandidates(domains) > puzzle.rows.length * size) {
		if (applyCluePairDeduction(pairs, domains)) {
			result.pairDeductions++;
			if (!cluesAllow(puzzle, clues, domains))
				return result;
			continue;
		}
		// Routes often reach the same stall. Propagation to a fixed
		// point is independent of clue order, but ties and the trial
		// budget depend on route order. Cache each trial's resulting
		// size and still visit the trials in the original order.
		var key = options.stalls && JSON.stringify(domains);
		var stall = options.stalls?.get(key);
		if (!stall) {
			stall = { sizes: [] };
			options.stalls?.set(key, stall);
		}
		var chosen = null;
		var initialSize = difficultyCandidates(domains);
		var bestSize = initialSize;
		var trials = [];
		for (var row = 0; row < domains.length; row++) {
			for (var symbol = 0; symbol < size; symbol++) {
				var choices = domains[row][symbol];
				if ((choices & (choices - 1)) == 0)
					continue;
				for (var bits = choices; bits; bits &= bits - 1)
					trials.push({ row, symbol, bit: bits & -bits });
			}
		}
		for (var trial of clueRouteOrder(trials, route)) {
			if (--budget.remaining < 0) {
				if (chosen)
					break;
				return result;
			}
			var cacheIndex = (trial.row * size + trial.symbol) * size + Math.log2(trial.bit);
			var remaining = stall.sizes[cacheIndex];
			if (remaining === undefined) {
				remaining = trialSize(trial, cacheIndex);
				if (remaining === null)
					return result;
				stall.sizes[cacheIndex] = remaining;
			}
			if (remaining < bestSize) {
				bestSize = remaining;
				chosen = trial;
			}
		}
		var best = copyDomains(domains);
		var nested = null;
		if (chosen) {
			best[chosen.row][chosen.symbol] &= ~chosen.bit;
			cluesAllow(puzzle, clues, best);
		} else {
			// Nested search has a fixed trial order. Its proof is reusable,
			// but the legacy elimination counts depend on clue order.
			if (stall.lemma && budget.remaining >= stall.trials) {
				nested = stall.lemma;
				budget.remaining -= stall.trials;
			} else {
				var initial = budget.remaining;
				nested = findContradictionLemma(puzzle, domains, clues,
					options.depthLimit ?? 2, budget);
				if (!nested)
					return budget.exhausted ? result : { ...result, stalled: true };
				if (!options.compareLegacy) {
					stall.lemma = nested;
					stall.trials = initial - budget.remaining;
				}
			}
			best[nested.row][nested.symbol] &= ~(1 << nested.column);
			if (!cluesAllow(puzzle, clues, best))
				return result;
			bestSize = difficultyCandidates(best);
		}
		result.maxDepth = Math.max(result.maxDepth, nested?.maxDepth || 1);
		if (options.measureCost && nested) {
			result.costs.push({ ...nested, progress: initialSize - bestSize });
		} else if (options.measureCost) {
			/* Measure only the selected contradiction, excluding the act of
			 * assuming a placement and the progress after rejecting it. */
			var assumed = copyDomains(domains);
			assumed[chosen.row][chosen.symbol] = chosen.bit;
			var before = difficultyCandidates(assumed);
			var work = { passes: 0 };
			cluesAllow(puzzle, clues, assumed, work);
			result.costs.push({
				row: chosen.row, symbol: chosen.symbol, column: Math.log2(chosen.bit),
				eliminations: before - difficultyCandidates(assumed), passes: work.passes,
				progress: initialSize - bestSize,
			});
		}
		domains = best;
		result.bottlenecks++;
	}
	result.complete = true;
	return result;
}

/* Prefer completed routes, but retain partial work if none finish within
 * the budget. These estimates can understate difficulty; a bounded search
 * that actually stalls still rates as infinite. */
function measureExtremeDifficulty(puzzle, maxTrials = 20000, routes = 10, options = {}) {
	if (!Number.isInteger(routes) || routes < 1)
		throw new Error("difficulty analysis needs a positive route count");
	var runs = [], maxDepth = 0, stalls = new Map();
	var cluePairs = options.twoClueDeductions === false ? [] : compileCluePairs(puzzle);
	for (var route = 0; route < routes; route++) {
		var run = traceExtremeDifficulty(puzzle, maxTrials,
			{ ...options, cluePairs, route, measureCost: true, stalls });
		maxDepth = Math.max(maxDepth, run.maxDepth);
		if (run.stalled)
			return { complete: false, stalled: true, skulls: Infinity, maxDepth };
		run.effort = replayExtremeEffort(puzzle, run, { ...options, cluePairs, route });
		runs.push(run);
	}
	var completed = runs.filter(run => run.complete);
	var selected = completed.length ? completed : runs;
	var mean = fn => selected.reduce((sum, run) => sum + fn(run), 0) / selected.length;
	var score = mean(run => run.effort.score);
	var rating = { complete: completed.length > 0, score, skulls: Math.ceil(score / 50),
		bottlenecks: mean(run => run.bottlenecks), maxDepth,
		pairDeductions: mean(run => run.pairDeductions) };
	rating.effort = {
		score: mean(run => run.effort.score),
		scarcity: mean(run => run.effort.scarcity),
		excessDiscards: mean(run => run.effort.excessDiscards),
		realScore: mean(run => run.effort.real.score),
		hypotheticalScore: mean(run => run.effort.hypothetical.score),
		suppositions: mean(run => run.effort.suppositions),
	};
	// Keep the old formula available for analysis, without changing selection.
	if (options.compareLegacy) {
		rating.legacyScore = mean(run => run.costs.reduce(
			(sum, cost) => sum + contradictionLemmaScore(cost), 0));
		rating.legacySkulls = Math.ceil(rating.legacyScore / 1500);
	}
	if (completed.length < routes) {
		rating.estimated = true;
		rating.completedRoutes = completed.length;
		rating.routes = routes;
	}
	return rating;
}

/* Replay only the selected certificates with the ordinary placement-first
 * effort model. Search trials never enter these totals. Assumptions carry no
 * separate penalty; their deductions remain counted after rollback. */
function replayExtremeEffort(puzzle, run, options = {}) {
	var route = options.route || 0;
	var random = seedRandom(Math.imul(route + 1, 0x9e3779b9));
	var pairs = options.twoClueDeductions === false ? [] :
		clueRouteOrder(options.cluePairs || compileCluePairs(puzzle), route);
	var empty = () => ({ scarcity: 0, excessDiscards: 0 });
	var real = empty(), hypothetical = empty();
	var proofs = [], suppositions = 0;
	var add = (a, b) => {
		a.scarcity += b.scarcity;
		a.excessDiscards += b.excessDiscards;
	};
	var score = m => m.excessDiscards + 5 * m.scarcity;
	function contradicted(domains) {
		return domains.some(row => {
			var singles = 0, union = 0;
			for (var bits of row) {
				if (!bits) return true;
				union |= bits;
				if (countBits(bits) == 1) {
					if (singles & bits) return true;
					singles |= bits;
				}
			}
			return union != (1 << row.length) - 1;
		});
	}
	function state(domains) {
		return { domains, placements: domains.map(() => 0), gap: 0 };
	}
	function drain(s) {
		drainForcedProofSteps(s.domains, s.placements, null,
			() => contradicted(s.domains));
	}
	function move(s, m, metrics) {
		var before = difficultyPlacements(s.domains);
		s.domains[m.row][m.symbol] = m.after;
		drain(s);
		if (!m.placement && ++s.gap > 3)
			metrics.excessDiscards++;
		if (difficultyPlacements(s.domains) > before)
			s.gap = 0;
	}
	function propagate(s, metrics, usePairs) {
		drain(s);
		while (!contradicted(s.domains)) {
			var available = difficultyOpportunities(puzzle, s.domains, true);
			if (!available.length) {
				var before = difficultyPlacements(s.domains);
				if (!usePairs || !applyCluePairDeduction(pairs, s.domains))
					return true;
				drain(s);
				if (difficultyPlacements(s.domains) > before) s.gap = 0;
				continue;
			}
			metrics.scarcity += 1 / available.length;
			// A visible contradiction ends the branch immediately. Otherwise
			// use exactly the normal scorer's placement-cascade preference.
			var choices = available.filter(m => !m.after);
			if (!choices.length)
				choices = placementDifficultyChoices(s.domains, s.placements, available);
			move(s, choices[Math.floor(random() * choices.length)], metrics);
		}
		return false;
	}
	function reject(s, lemma, metrics) {
		var after = s.domains[lemma.row][lemma.symbol] & ~(1 << lemma.column);
		// The proof paid for finding this reduction; do not invent a
		// scarcity observation at a board with no ordinary opportunities.
		move(s, { row: lemma.row, symbol: lemma.symbol, after,
			placement: countBits(after) == 1 }, metrics);
	}
	function proof(base, lemma) {
		suppositions++;
		var s = state(copyDomains(base)), metrics = empty(), children = [];
		s.domains[lemma.row][lemma.symbol] = 1 << lemma.column;
		var valid = propagate(s, metrics, false);
		for (var child of lemma.children || []) {
			if (!valid) throw new Error("effort replay contradicted before child proof");
			children.push(proof(s.domains, child));
			reject(s, child, metrics);
			valid = propagate(s, metrics, false);
		}
		if (valid) throw new Error("effort replay did not prove contradiction");
		add(hypothetical, metrics);
		return { ...metrics, score: score(metrics), children };
	}
	var size = puzzle.rows[0].slots.length;
	var s = state(puzzle.rows.map(() => Array(size).fill((1 << size) - 1)));
	for (var clue of puzzle.clues)
		if (clue.applyInitialState) clue.constrain(s.domains, (1 << size) - 1);
	if (!propagate(s, real, true)) throw new Error("inconsistent puzzle");
	for (var lemma of run.costs) {
		proofs.push(proof(s.domains, lemma));
		reject(s, lemma, real);
		if (!propagate(s, real, true)) throw new Error("inconsistent certificate");
	}
	var complete = difficultyPlacements(s.domains) == s.domains.flat().length;
	if (complete != run.complete) throw new Error("effort replay completion differs");
	var total = empty();
	add(total, real);
	add(total, hypothetical);
	return { ...total, score: score(total), complete, suppositions,
		real: { ...real, score: score(real) },
		hypothetical: { ...hypothetical, score: score(hypothetical) }, proofs };
}

function contradictionLemmaScore(lemma) {
	return lemma.eliminations ** 1.5 + (lemma.children || []).reduce(
		(sum, child) => sum + contradictionLemmaScore(child), 0);
}

/* Return a certificate for one failed assumption, never a guessed solution.
 * Inner searches prefer narrow symbol/slot choices. If no single trial fails,
 * rank all distinct boards, preferring placements then candidate reduction.
 * The same trial budget is shared across all branches and recursion levels.
 * A null result means unresolved, not a contradiction. */
function findContradictionLemma(puzzle, base, clues = puzzle.clues,
				depthLimit = 2, budget = { remaining: 10000 }) {
	if (depthLimit < 1 || budget.exhausted)
		return null;
	var trials = [];
	for (var row = 0; row < base.length; row++) {
		for (var symbol = 0; symbol < base[row].length; symbol++) {
			var positions = countBits(base[row][symbol]);
			if (positions <= 1)
				continue;
			for (var bits = base[row][symbol]; bits; bits &= bits - 1) {
				var bit = bits & -bits;
				trials.push({ row, symbol, column: Math.log2(bit),
					choices: Math.min(positions, base[row].filter(value => value & bit).length) });
			}
		}
	}
	trials.sort((a, b) => a.choices - b.choices);
	var branches = [];
	for (var trial of trials) {
		if (--budget.remaining < 0) {
			budget.exhausted = true;
			return null;
		}
		var domains = copyDomains(base);
		domains[trial.row][trial.symbol] = 1 << trial.column;
		var before = difficultyCandidates(domains), work = { passes: 0 };
		var valid = cluesAllow(puzzle, clues, domains, work);
		var lemma = { row: trial.row, symbol: trial.symbol, column: trial.column,
			eliminations: before - difficultyCandidates(domains), passes: work.passes,
			children: [], maxDepth: 1 };
		if (!valid)
			return lemma;
		if (depthLimit == 1)
			continue;
		var placed = difficultyPlacements(domains);
		if (placed == domains.length * domains[0].length)
			continue;
		var key = JSON.stringify(domains);
		if (branches.some(branch => branch.key == key))
			continue;
		branches.push({ domains, key, placed, remaining: difficultyCandidates(domains), lemma });
	}
	branches.sort((a, b) => b.placed - a.placed || a.remaining - b.remaining);
	for (var branch of branches) {
		while (true) {
			var child = findContradictionLemma(puzzle, branch.domains, clues, depthLimit - 1, budget);
			if (!child)
				break;
			branch.lemma.children.push(child);
			branch.lemma.maxDepth = Math.max(branch.lemma.maxDepth, child.maxDepth + 1);
			var before = difficultyCandidates(branch.domains), work = { passes: 0 };
			branch.domains[child.row][child.symbol] &= ~(1 << child.column);
			var valid = cluesAllow(puzzle, clues, branch.domains, work);
			/* Count the proved inner discard once in its parent. The work
			 * inside the child is scored separately; assumptions are free. */
			branch.lemma.eliminations += before - difficultyCandidates(branch.domains);
			branch.lemma.passes += work.passes;
			if (!valid)
				return branch.lemma;
			if (difficultyPlacements(branch.domains) == base.length * base[0].length)
				break;
		}
		if (budget.exhausted)
			return null;
	}
	return null;
}

function extremeSkulls(rating) {
	if (!rating.complete && !rating.estimated && !rating.stalled)
		return "(?)";
	var skull = '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">' +
		'<use href="#extreme-skull-icon"/></svg>';
	if (rating.stalled)
		return '<span class="extreme-skulls" role="img" aria-label="Infinite skulls">' +
			skull + ' × ∞</span>';
	return '<span class="extreme-skulls" role="img" aria-label="' +
		rating.skulls + (rating.skulls == 1 ? ' skull' : ' skulls') + '">' +
		(rating.skulls == 0 || rating.skulls > 5 ? skull + " × " + rating.skulls :
			skull.repeat(rating.skulls)) + '</span>';
}

/* Enumerate single-placement contradictions and the progress unlocked by
 * rejecting each assumption and resuming ordinary propagation. */
function* extremeExplorationTrials(puzzle, domains) {
	var before = difficultyPlacements(domains);
	var candidates = data => data.reduce((sum, row) =>
		sum + row.reduce((count, bits) => count + countBits(bits), 0), 0);
	var beforeCandidates = candidates(domains);
	for (var row = 0; row < domains.length; row++) {
		for (var symbol = 0; symbol < domains[row].length; symbol++) {
			var choices = domains[row][symbol];
			if ((choices & (choices - 1)) == 0)
				continue;
			for (var bits = choices; bits; bits &= bits - 1) {
				var bit = bits & -bits;
				var trial = copyDomains(domains);
				trial[row][symbol] = bit;
				var work = { passes: 0 };
				if (cluesAllow(puzzle, puzzle.clues, trial, work))
					continue;
				var after = copyDomains(domains);
				after[row][symbol] &= ~bit;
				if (!cluesAllow(puzzle, puzzle.clues, after))
					continue;
				var gain = difficultyPlacements(after) - before;
				var reduction = beforeCandidates - candidates(after);
				yield { row, symbol, column: Math.log2(bit), gain, reduction, passes: work.passes };
			}
		}
	}
}

/* Count up to two solutions, branching on the smallest remaining domain.
 * A search budget keeps experimental generation bounded; null means that
 * uniqueness is unproven, so the caller must retain the clue. */
function countSolutions(puzzle, clues, maxNodes = 10000) {
	var size = puzzle.rows[0].slots.length;
	var domains = puzzle.rows.map(() => Array(size).fill((1 << size) - 1));
	var count = 0;
	var exhausted = false;
	function search(domains) {
		if (count >= 2 || exhausted)
			return;
		if (--maxNodes < 0) {
			exhausted = true;
			return;
		}
		if (!cluesAllow(puzzle, clues, domains))
			return;
		var bestRow = -1, bestSymbol, bestSize = size + 1;
		for (var row = 0; row < domains.length; row++) {
			for (var symbol = 0; symbol < size; symbol++) {
				var bits = domains[row][symbol];
				var n = 0;
				for (; bits; bits &= bits - 1)
					n++;
				if (n > 1 && n < bestSize) {
					bestRow = row;
					bestSymbol = symbol;
					bestSize = n;
				}
			}
		}
		if (bestRow < 0) {
			count++;
			return;
		}
		var choices = domains[bestRow][bestSymbol];
		for (var bits = choices; bits; bits &= bits - 1) {
			var branch = copyDomains(domains);
			branch[bestRow][bestSymbol] = bits & -bits;
			search(branch);
		}
	}
	search(domains);
	return exhausted ? null : count;
}

function puzzleFromSeed(seed) {
	return withPuzzleRandom(seed, function() {
		var puzzle = { rows: [], clues: [] };
		for (var r = 0; r < 6; r++) {
			var row = { puzzle: puzzle, slots: [] };
			var values = shuffle([0, 1, 2, 3, 4, 5]);
			for (var value of values)
				row.slots.push({ row: row, value: value });
			puzzle.rows.push(row);
		}
		generatePuzzleClues(puzzle, 18, 8);
		return puzzle;
	});
}

function canRateRun(run) {
	return Number.isInteger(run.seed) && run.seed >= 0 && run.seed <= 0xffffffff &&
		run.generatorVersion == puzzleGeneratorVersion &&
		run.rows == 6 && run.columns == 6;
}

/* Store infinity as an explicit stalled flag so shared JSON results retain it. */
function storedExtremeDifficulty(rating) {
	var { skulls, ...details } = rating;
	return { ...details, version: extremeDifficultyVersion,
		level: rating.stalled ? null : skulls };
}

function hasRunDifficulty(run) {
	if (run.extreme)
		return run.extremeDifficulty?.version === extremeDifficultyVersion;
	return run.difficulty && run.difficulty.version === puzzleDifficultyVersion &&
		difficultyLevels.includes(run.difficulty.level);
}

function showRunDifficulty(element, run) {
	if (run.extreme) {
		element.textContent = "Extreme";
		element.title = "Difficulty: Extreme";
	} else if (hasRunDifficulty(run)) {
		var level = run.difficulty.level;
		element.textContent = level[0].toUpperCase() + level.slice(1);
		element.title = "Difficulty: " + element.textContent;
	} else {
		element.textContent = canRateRun(run) ? "…" : "—";
		element.title = "Difficulty unavailable";
	}
	element.setAttribute("aria-label", element.title);
}

function limitDisplayedClues(clues, displayType, limit) {
	var count = 0;
	return clues.filter(function(clue) {
		if (clue.displayType != displayType)
			return true;
		return count++ < limit;
	});
}

// Generate a random integer in the interval [lo, hi).
function randInt(lo, hi) {
	return lo + Math.floor(puzzleRandom() * (hi - lo));
}

function randomChoice(choices) {
	return choices[randInt(0, choices.length)];
}

function weightedChoice(choices) {
	var total = 0;
	for (var i = 0; i < choices.length; i++)
		total += choices[i].weight;

	var value = puzzleRandom() * total;
	for (var i = 0; i < choices.length; i++) {
		value -= choices[i].weight;
		if (value < 0)
			return choices[i];
	}
}

function shuffle(array) {
	for (var i = array.length - 1; i >= 0; i--) {
		var r = Math.floor(puzzleRandom() * (i+1));
		var tmp = array[i];
		array[i] = array[r];
		array[r] = tmp;
	}
	return array;
}

function copyDomains(domains) {
	return domains.map(function(row) { return row.slice(); });
}

function domainsFromSlots(puzzle) {
	var domains = [];
	for (var row = 0; row < puzzle.rows.length; row++)
		domains[row] = domainsFromRow(puzzle.rows[row]);
	return domains;
}

function proofPlacementsFromSlots(puzzle) {
	var placements = Array(puzzle.rows.length).fill(0);
	for (var row = 0; row < puzzle.rows.length; row++)
		for (var col = 0; col < puzzle.rows[row].slots.length; col++) {
			var slot = puzzle.rows[row].slots[col];
			if (slot.single)
				placements[row] |= 1 << slot.value;
		}
	return placements;
}

function domainsFromRow(row) {
	var rowSize = row.slots.length;
	var domains = Array(rowSize).fill(0);
	for (var col = 0; col < rowSize; col++) {
		var slot = row.slots[col];
		var bit = 1 << col;
		if (slot.single)
			domains[slot.value] |= bit;
		else
			for (var symbol = 0; symbol < rowSize; symbol++)
				if (slot.possible[symbol])
					domains[symbol] |= bit;
	}
	return domains;
}

function applyMove(domains, slot, value, discard, rows) {
	var row = rows.indexOf(slot.row);
	var col = slot.row.slots.indexOf(slot);
	var bit = 1 << col;
	if (discard) {
		domains[row][value] &= ~bit;
	} else {
		for (var symbol = 0; symbol < domains[row].length; symbol++)
			domains[row][symbol] &= ~bit;
		domains[row][value] = bit;
	}
}

function applyPencilMark(domains, mark) {
	var col = mark.slot.row.slots.indexOf(mark.slot);
	var bit = 1 << col;
	if (mark.discard) {
		domains[mark.value] &= ~bit;
	} else {
		domains[mark.value] &= bit;
		for (var symbol = 0; symbol < domains.length; symbol++)
			if (symbol != mark.value)
				domains[symbol] &= ~bit;
	}
}

function propagatePencilRow(domains) {
	var changed;
	do {
		changed = false;
		var singles = 0;
		for (var symbol = 0; symbol < domains.length; symbol++) {
			var domain = domains[symbol];
			if (domain && (domain & (domain - 1)) == 0)
				singles |= domain;
		}
		for (var symbol = 0; symbol < domains.length; symbol++) {
			var domain = domains[symbol];
			if (domain && (domain & (domain - 1)) != 0) {
				var reduced = domain & ~singles;
				if (reduced != domain) {
					domains[symbol] = reduced;
					changed = true;
				}
			}
		}

		for (var col = 0; col < domains.length; col++) {
			var bit = 1 << col;
			var candidate = -1;
			for (var symbol = 0; symbol < domains.length; symbol++) {
				if (domains[symbol] & bit) {
					if (candidate >= 0) {
						candidate = -2;
						break;
					}
					candidate = symbol;
				}
			}
			if (candidate >= 0 && domains[candidate] != bit) {
				domains[candidate] = bit;
				changed = true;
			}
		}
	} while (changed);

	var singles = 0;
	for (var symbol = 0; symbol < domains.length; symbol++) {
		var domain = domains[symbol];
		if (!domain)
			return true;
		if ((domain & (domain - 1)) == 0) {
			if (singles & domain)
				return true;
			singles |= domain;
		}
	}
	for (var col = 0; col < domains.length; col++) {
		var bit = 1 << col;
		var found = false;
		for (var symbol = 0; symbol < domains.length; symbol++)
			if (domains[symbol] & bit)
				found = true;
		if (!found)
			return true;
	}
	return false;
}

function cluesAllow(puzzle, clues, domains, work = null) {
	var numRows = puzzle.rows.length;
	var rowSize = puzzle.rows[0].slots.length;
	var fullDomain = (1 << rowSize) - 1;

	var changed;
	do {
		if (work)
			work.passes++;
		changed = false;

		/* Each column contains exactly one symbol from each row. */
		for (var row = 0; row < numRows; row++) {
			var rowDomains = domains[row];
			var singles = 0;
			for (var symbol = 0; symbol < rowSize; symbol++) {
				var domain = rowDomains[symbol];
				if (!domain)
					return false;
				if ((domain & (domain - 1)) == 0) {
					if (singles & domain)
						return false;
					singles |= domain;
				}
			}
			for (var symbol = 0; symbol < rowSize; symbol++) {
				var domain = rowDomains[symbol];
				if ((domain & (domain - 1)) != 0) {
					var reduced = domain & ~singles;
					if (reduced != domain) {
						rowDomains[symbol] = reduced;
						changed = true;
					}
				}
			}

			/* A column which has only one candidate fixes that symbol. */
			for (var col = 0; col < rowSize; col++) {
				var bit = 1 << col;
				var candidate = -1;
				for (var symbol = 0; symbol < rowSize; symbol++) {
					if (rowDomains[symbol] & bit) {
						if (candidate >= 0) {
							candidate = -2;
							break;
						}
						candidate = symbol;
					}
				}
				if (candidate == -1)
					return false;
				if (candidate >= 0 && rowDomains[candidate] != bit) {
					rowDomains[candidate] = bit;
					changed = true;
				}
			}
		}

		for (var i = 0; i < clues.length; i++) {
			if (clues[i].constrain(domains, fullDomain))
				changed = true;
		}
	} while (changed);
	return true;
}

function countBits(bits) {
	var count = 0;
	for (; bits; bits &= bits - 1)
		count++;
	return count;
}

/* Return the zero-based index of a single set bit, or null otherwise. */
function singleBitIndex(bits) {
	if (!bits || (bits & (bits - 1)))
		return null;
	var index = 0;
	while (!(bits & (1 << index)))
		index++;
	return index;
}

function proofSymbolReference(puzzle, row, symbol) {
	return "\ue000" + row + ":" + symbol + "\ue001";
}

function mapProofSymbols(message, render) {
	return message.replace(/\ue000(\d+):(\d+)\ue001/g, (match, row, symbol) =>
		render({ row: Number(row), symbol: Number(symbol) }));
}

function proofMessageText(puzzle, message) {
	return mapProofSymbols(message, m => tileSymbolLabel(puzzle.rows[m.row].slots[0].symbols[m.symbol]));
}

function renderProofMessage(puzzle, elem, message, qed, contradicts) {
	if (contradicts) {
		var placement = /^(\ue000\d+:\d+\ue001)( must be\b)/;
		if (!placement.test(message))
			throw new Error("contradicting proof is not a placement");
		message = message.replace(placement,
			"$1, not " + contradicts + ",$2");
	}
	var suffix = qed ? " Q.E.D." : "";
	elem.textContent = proofMessageText(puzzle, message) + suffix;
	var wrapper = document.createElement("span");
	wrapper.className = "proof-message";
	appendProofSymbols(puzzle, wrapper, message + suffix);
	elem.replaceChildren(wrapper);
	return wrapper;
}

function appendProofSymbols(puzzle, wrapper, message) {
	// Browsers can break a line between an inline tile and a comma.
	// Keep trailing punctuation and dash-linked tiles in the same word.
	var pattern = /\ue000(\d+):(\d+)\ue001([.,;:!?)]|–(?=\ue000))?/g;
	var offset = 0;
	var word = wrapper;
	var match;
	while ((match = pattern.exec(message))) {
		if (offset < match.index)
			wrapper.appendChild(document.createTextNode(message.slice(offset, match.index)));
		var row = Number(match[1]);
		var symbol = Number(match[2]);
		var punctuation = match[3];
		if (punctuation && word === wrapper) {
			word = document.createElement("span");
			word.className = "proof-word";
			wrapper.appendChild(word);
		}
		var tile = document.createElement("span");
		tile.className = "proof-tile " + puzzle.rows[row].familyClass;
		renderTileSymbol(tile, puzzle.rows[row].slots[0].symbols[symbol]);
		word.appendChild(tile);
		if (punctuation)
			word.appendChild(document.createTextNode(punctuation));
		if (punctuation !== "–")
			word = wrapper;
		offset = pattern.lastIndex;
	}
	wrapper.appendChild(document.createTextNode(message.slice(offset)));
}

/*
 * Keep deduction identifiers stable when changing their messages. Besides
 * making the proof logic easier to discuss, they let related presentation
 * steps be recognized without comparing their rendered text.
 */
var proofDeductionCatalog = [
	{ id: "adjacent2.placement",
	  message: "{subject} must be in the {position} column because that is the only remaining position adjacent to {other}." },
	{ id: "adjacent2.not-adjacent",
	  message: "{subject} cannot be in {positions} because {other} is not adjacent." },
	{ id: "adjacent3.middle.outer-not-adjacent",
	  message: "{subject} cannot be in {positions} because {outer} must be adjacent." },
	{ id: "adjacent3.middle.placement-between",
	  message: "{subject} must be in the {position} column because it must be between {left} and {right}." },
	{ id: "adjacent3.middle.placement",
	  message: "{subject} must be in the {position} column because that is the only place where {left} and {right} can fit on opposite sides of it." },
	{ id: "adjacent3.middle.no-neighbor",
	  message: "{subject} cannot be in the {position} column because neither {left} nor {right} can be in the {neighbor} column." },
	{ id: "adjacent3.middle.opposite-sides",
	  message: "{subject} cannot be in the {position} column because {left} and {right} must fit on opposite sides of it." },
	{ id: "adjacent3.middle.remove-edges",
	  message: "{subject} cannot be on either edge because it is between two symbols." },
	{ id: "adjacent3.placement.inward-from-edge",
	  message: "{subject} must be in the {position} column because the sequence containing {outer} can only extend toward the center." },
	{ id: "adjacent3.outer.middle-not-adjacent",
	  message: "{subject} cannot be in {positions} because {middle} must be adjacent." },
	{ id: "adjacent3.outer.placement",
	  message: "{subject} must be in the {position} column to complete the sequence with {middle} and {other}." },
	{ id: "adjacent3.outer.only-position",
	  message: "{subject} must be in the {position} column because that is the only place where {middle} can be between it and {other}." },
	{ id: "adjacent3.outer.no-orientation",
	  message: "{subject} cannot be in the {position} column because {middle} and {other} cannot fit beside it in either orientation." },
	{ id: "adjacent3.outer.other-not-two-away",
	  message: "{subject} cannot be in {positions} because {other} must be two positions away." },
	{ id: "clue.placement",
	  message: "{subject} must be in the {position} column." },
	{ id: "clue.remove-position",
	  message: "{subject} cannot be in {positions}." },
	{ id: "column.placement",
	  message: "{subject} must be in the {position} column with {other}." },
	{ id: "column.other-not-position",
	  message: "{subject} cannot be in {positions} because {other} is not." },
	{ id: "conclusion.placement",
	  message: "{subject} must be in the {position} column because it is the only remaining option." },
	{ id: "conclusion.remove-position",
	  message: "{subject} cannot be in the {position} column." },
	{ id: "order.placement",
	  message: "{subject} must be in the {position} column because it must be to the {direction} of {other}." },
	{ id: "order.other-not-beyond",
	  message: "{subject} cannot be in {positions} because {other} must be to its {otherDirection}." },
	{ id: "row.only-candidate",
	  message: "{subject} must be in the {position} column because it is the only remaining option." },
	{ id: "row.only-position",
	  message: "{subject} must be in the {position} column because it has been eliminated everywhere else." },
];

var proofDeductionIds = proofDeductionCatalog.map(function(entry) {
	return entry.id;
});
if (new Set(proofDeductionIds).size != proofDeductionIds.length)
	throw new Error("duplicate proof deduction identifier");

function identifiedDeduction(step, id, values) {
	var entry = proofDeductionCatalog.find(function(candidate) {
		return candidate.id == id;
	});
	if (!entry)
		throw new Error("missing proof deduction: " + id);
	step.deduction = id;
	step.deductionValues = values;
	return entry.message.replace(/\{([A-Za-z]+)\}/g,
		function(match, name) {
			if (!Object.hasOwn(values, name))
				throw new Error("missing value " + name + " for " + id);
			return values[name];
		});
}

function deductionMessage(puzzle, step, before, after) {
	var name = proofSymbolReference(puzzle, step.row, step.symbol);
	var col = singleBitIndex(after);
	if (step.placement && col !== null) {
		return identifiedDeduction(step, "clue.placement", {
			subject: name,
			position: ordinalName(col),
		});
	}
	return identifiedDeduction(step, "clue.remove-position", {
		subject: name,
		positions: positionList(before & ~after),
	});
}

function adjacent3InwardPosition(outerDomain, rowSize, distance) {
	var col = singleBitIndex(outerDomain);
	if (col === null)
		return 0;
	if (col < 2)
		return 1 << (col + distance);
	if (col >= rowSize - 2)
		return 1 << (col - distance);
	return 0;
}

function adjacent3DeductionMessage(puzzle, step, before, after, domains) {
	var clue = step.clue;
	var row = step.row;
	var symbol = step.symbol;
	var removed = before & ~after;
	var placedCol = singleBitIndex(after);
	var removedCol = singleBitIndex(removed);
	var rowSize = domains[row].length;
	var middleRow = puzzle.rows.indexOf(clue.mRow);
	var middleSymbol = clue.mRow.slots[clue.mCol].value;
	var leftRow = puzzle.rows.indexOf(clue.lRow);
	var leftSymbol = clue.lRow.slots[clue.lCol].value;
	var rightRow = puzzle.rows.indexOf(clue.rRow);
	var rightSymbol = clue.rRow.slots[clue.rCol].value;
	var name = proofSymbolReference(puzzle, row, symbol);
	var middleName = proofSymbolReference(puzzle, middleRow, middleSymbol);
	var leftName = proofSymbolReference(puzzle, leftRow, leftSymbol);
	var rightName = proofSymbolReference(puzzle, rightRow, rightSymbol);
	var edges = 1 | (1 << (rowSize - 1));
	if (row == middleRow && symbol == middleSymbol) {
		if (step.placement && placedCol !== null) {
			if (countBits(domains[leftRow][leftSymbol]) == 1 &&
			    countBits(domains[rightRow][rightSymbol]) == 1)
				return identifiedDeduction(step,
					"adjacent3.middle.placement-between", {
						subject: name,
						position: ordinalName(placedCol),
						left: leftName,
						right: rightName,
					});
			if (adjacent3InwardPosition(
			    domains[leftRow][leftSymbol], rowSize, 1) == after)
				return identifiedDeduction(step,
					"adjacent3.placement.inward-from-edge", {
						subject: name,
						position: ordinalName(placedCol),
						outer: leftName,
					});
			if (adjacent3InwardPosition(
			    domains[rightRow][rightSymbol], rowSize, 1) == after)
				return identifiedDeduction(step,
					"adjacent3.placement.inward-from-edge", {
						subject: name,
						position: ordinalName(placedCol),
						outer: rightName,
					});
			return identifiedDeduction(step,
				"adjacent3.middle.placement", {
					subject: name,
					position: ordinalName(placedCol),
					left: leftName,
					right: rightName,
				});
		}
		if (removed == edges)
			return identifiedDeduction(step,
				"adjacent3.middle.remove-edges", { subject: name });
		if (removedCol !== null) {
			var col = removedCol;
			if (col == 0 || col == rowSize - 1)
				return identifiedDeduction(step,
					"adjacent3.middle.remove-edges", {
						subject: name,
					});
			var low = col > 0 ? 1 << (col - 1) : 0;
			var high = col + 1 < rowSize ? 1 << (col + 1) : 0;
			var leftDomain = domains[leftRow][leftSymbol];
			var rightDomain = domains[rightRow][rightSymbol];
			var adjacent = low | high;
			if (!(leftDomain & adjacent))
				return identifiedDeduction(step,
					"adjacent3.middle.outer-not-adjacent", {
						subject: name,
						positions: positionList(removed),
						outer: leftName,
					});
			if (!(rightDomain & adjacent))
				return identifiedDeduction(step,
					"adjacent3.middle.outer-not-adjacent", {
						subject: name,
						positions: positionList(removed),
						outer: rightName,
					});
			if (!(leftDomain & low) && !(rightDomain & low))
				return identifiedDeduction(step,
					"adjacent3.middle.no-neighbor", {
						subject: name,
						position: ordinalName(col),
						left: leftName,
						right: rightName,
						neighbor: ordinalName(col - 1),
					});
			if (!(leftDomain & high) && !(rightDomain & high))
				return identifiedDeduction(step,
					"adjacent3.middle.no-neighbor", {
						subject: name,
						position: ordinalName(col),
						left: leftName,
						right: rightName,
						neighbor: ordinalName(col + 1),
					});
			return identifiedDeduction(step,
				"adjacent3.middle.opposite-sides", {
					subject: name,
					position: ordinalName(col),
					left: leftName,
					right: rightName,
				});
		}
		var leftDomain = domains[leftRow][leftSymbol];
		var rightDomain = domains[rightRow][rightSymbol];
		if (positionsLackAdjacent(removed, leftDomain, rowSize))
			return identifiedDeduction(step,
				"adjacent3.middle.outer-not-adjacent", {
					subject: name,
					positions: positionList(removed),
					outer: leftName,
				});
		if (positionsLackAdjacent(removed, rightDomain, rowSize))
			return identifiedDeduction(step,
				"adjacent3.middle.outer-not-adjacent", {
					subject: name,
					positions: positionList(removed),
					outer: rightName,
				});
		return deductionMessage(puzzle, step, before, after);
	}

	var otherRow = row == leftRow && symbol == leftSymbol ?
		rightRow : leftRow;
	var otherSymbol = row == leftRow && symbol == leftSymbol ?
		rightSymbol : leftSymbol;
	var otherName = proofSymbolReference(puzzle, otherRow, otherSymbol);
	if (step.placement && placedCol !== null &&
	    adjacent3InwardPosition(domains[otherRow][otherSymbol],
		rowSize, 2) == after) {
		return identifiedDeduction(step,
			"adjacent3.placement.inward-from-edge", {
				subject: name,
				position: ordinalName(placedCol),
				outer: otherName,
			});
	}
	if (step.placement && placedCol !== null &&
	    countBits(domains[middleRow][middleSymbol]) == 1 &&
	    countBits(domains[otherRow][otherSymbol]) == 1) {
		return identifiedDeduction(step, "adjacent3.outer.placement", {
			subject: name,
			position: ordinalName(placedCol),
			middle: middleName,
			other: otherName,
		});
	}
	if (step.placement && placedCol !== null) {
		return identifiedDeduction(step, "adjacent3.outer.only-position", {
			subject: name,
			position: ordinalName(placedCol),
			middle: middleName,
			other: otherName,
		});
	}
	if (removed && removedCol === null) {
		var cause = adjacent3OuterCommonCause(removed, rowSize,
			domains[middleRow][middleSymbol], domains[otherRow][otherSymbol]);
		if (cause.otherCannotFit)
			return identifiedDeduction(step,
				"adjacent3.outer.other-not-two-away", {
					subject: name,
					positions: positionList(removed),
					other: otherName,
				});
		if (cause.middleCannotFit)
			return identifiedDeduction(step,
				"adjacent3.outer.middle-not-adjacent", {
					subject: name,
					positions: positionList(removed),
					middle: middleName,
				});
	}

	if (removedCol !== null) {
		var col = removedCol;
		var adjacent = 0;
		var twoAway = 0;
		if (col > 0)
			adjacent |= 1 << (col - 1);
		if (col + 1 < rowSize)
			adjacent |= 1 << (col + 1);
		if (col > 1)
			twoAway |= 1 << (col - 2);
		if (col + 2 < rowSize)
			twoAway |= 1 << (col + 2);
		if (!(domains[middleRow][middleSymbol] & adjacent))
			return identifiedDeduction(step,
				"adjacent3.outer.middle-not-adjacent", {
					subject: name,
					positions: positionList(removed),
					middle: middleName,
				});
		if (!(domains[otherRow][otherSymbol] & twoAway))
			return identifiedDeduction(step,
				"adjacent3.outer.other-not-two-away", {
					subject: name,
					positions: positionList(removed),
					other: otherName,
				});
		return identifiedDeduction(step,
			"adjacent3.outer.no-orientation", {
				subject: name,
				position: ordinalName(col),
				middle: middleName,
				other: otherName,
			});
	}
	return deductionMessage(puzzle, step, before, after);
}

function adjacent2DeductionMessage(puzzle, step, before, after) {
	var clue = step.clue;
	var removed = before & ~after;
	var leftRow = puzzle.rows.indexOf(clue.lRow);
	var leftSymbol = clue.lRow.slots[clue.lCol].value;
	var rightRow = puzzle.rows.indexOf(clue.rRow);
	var rightSymbol = clue.rRow.slots[clue.rCol].value;
	var otherRow = step.row == leftRow && step.symbol == leftSymbol ?
		rightRow : leftRow;
	var otherSymbol = step.row == leftRow && step.symbol == leftSymbol ?
		rightSymbol : leftSymbol;
	if (step.placement && countBits(after) == 1)
		return identifiedDeduction(step, "adjacent2.placement", {
			subject: proofSymbolReference(puzzle, step.row, step.symbol),
			position: ordinalName(Math.log2(after)),
			other: proofSymbolReference(puzzle, otherRow, otherSymbol),
		});
	return identifiedDeduction(step, "adjacent2.not-adjacent", {
		subject: proofSymbolReference(puzzle, step.row, step.symbol),
		positions: positionList(removed),
		other: proofSymbolReference(puzzle, otherRow, otherSymbol),
	});
}

function orderDeductionMessage(puzzle, step, before, after) {
	var removed = before & ~after;
	var leftRow = puzzle.rows.indexOf(step.clue.lRow);
	var leftSymbol = step.clue.lRow.slots[step.clue.lCol].value;
	var isLeft = step.row == leftRow && step.symbol == leftSymbol;
	var subject = proofSymbolReference(puzzle, step.row, step.symbol);
	var otherRow = isLeft ? puzzle.rows.indexOf(step.clue.rRow) : leftRow;
	var otherSymbol = isLeft ? step.clue.rRow.slots[step.clue.rCol].value :
		leftSymbol;
	if (step.placement && countBits(after) == 1)
		return identifiedDeduction(step, "order.placement", {
			subject: subject,
			position: ordinalName(singleBitIndex(after)),
			other: proofSymbolReference(puzzle, otherRow, otherSymbol),
			direction: isLeft ? "left" : "right",
		});
	return identifiedDeduction(step, "order.other-not-beyond", {
		subject: subject,
		positions: positionList(removed),
		other: proofSymbolReference(puzzle, otherRow, otherSymbol),
		otherDirection: isLeft ? "right" : "left",
	});
}

function columnDeductionMessage(puzzle, step, before, after) {
	var removed = before & ~after;
	var clue = step.clue;
	var topRow = puzzle.rows.indexOf(clue.tRow);
	var topSymbol = clue.tRow.slots[clue.col].value;
	var otherRow = step.row == topRow && step.symbol == topSymbol ?
		puzzle.rows.indexOf(clue.bRow) : topRow;
	var otherSymbol = step.row == topRow && step.symbol == topSymbol ?
		clue.bRow.slots[clue.col].value : topSymbol;
	var col = singleBitIndex(after);
	if (step.placement && col !== null) {
		return identifiedDeduction(step, "column.placement", {
			subject: proofSymbolReference(puzzle, step.row, step.symbol),
			position: ordinalName(col),
			other: proofSymbolReference(puzzle, otherRow, otherSymbol),
		});
	}
	return identifiedDeduction(step, "column.other-not-position", {
		subject: proofSymbolReference(puzzle, step.row, step.symbol),
		positions: positionList(removed),
		other: proofSymbolReference(puzzle, otherRow, otherSymbol),
	});
}

function proofDeductionMessage(puzzle, step, before, after, domains) {
	if (step.clue && step.clue.mRow)
		return adjacent3DeductionMessage(puzzle, step, before, after,
			domains);
	if (step.clue && step.clue.constructor == Adjacent2Clue)
		return adjacent2DeductionMessage(puzzle, step, before, after);
	if (step.clue && step.clue.constructor == OrderClue)
		return orderDeductionMessage(puzzle, step, before, after);
	if (step.clue && step.clue.constructor == ColumnClue)
		return columnDeductionMessage(puzzle, step, before, after);
	return deductionMessage(puzzle, step, before, after);
}

function forcedProofMessage(puzzle, step) {
	var name = proofSymbolReference(puzzle, step.row, step.symbol);
	if (step.rule == "only-position")
		return identifiedDeduction(step, "row.only-position", {
			subject: name,
			position: ordinalName(step.column),
		});
	return identifiedDeduction(step, "row.only-candidate", {
		subject: name,
		position: ordinalName(step.column),
	});
}

function ordinalName(col) {
	var names = ["first", "second", "third", "fourth", "fifth", "sixth"];
	return names[col] || String(col + 1);
}

function positionsLackAdjacent(positions, domain, rowSize) {
	for (var col = 0; col < rowSize; col++) {
		if (!(positions & (1 << col)))
			continue;
		var adjacent = 0;
		if (col > 0)
			adjacent |= 1 << (col - 1);
		if (col + 1 < rowSize)
			adjacent |= 1 << (col + 1);
		if (domain & adjacent)
			return false;
	}
	return true;
}

function positionList(bits) {
	var positions = [];
	for (var col = 0; bits; col++, bits >>= 1)
		if (bits & 1)
			positions.push(ordinalName(col));
	if (positions.length == 1)
		return "the " + positions[0] + " column";
	if (positions.length == 2)
		return "the " + positions[0] + " and " + positions[1] +
			" columns";
	return "the " + positions.slice(0, -1).join(", ") + ", and " +
		positions[positions.length - 1] + " columns";
}

/* Which neighbor rules out every removed position of an outer symbol? */
function adjacent3OuterCommonCause(removed, rowSize, middleDomain, otherDomain) {
	var middleCannotFit = true;
	var otherCannotFit = true;
	for (var col = 0; col < rowSize; col++) {
		if (!(removed & (1 << col)))
			continue;
		var adjacent = 0;
		var twoAway = 0;
		if (col > 0)
			adjacent |= 1 << (col - 1);
		if (col + 1 < rowSize)
			adjacent |= 1 << (col + 1);
		if (col > 1)
			twoAway |= 1 << (col - 2);
		if (col + 2 < rowSize)
			twoAway |= 1 << (col + 2);
		if (middleDomain & adjacent)
			middleCannotFit = false;
		if (otherDomain & twoAway)
			otherCannotFit = false;
	}
	return { middleCannotFit, otherCannotFit };
}

function adjacent3OuterHasCommonCause(puzzle, step, removed, domains) {
	var clue = step.clue;
	var middleRow = puzzle.rows.indexOf(clue.mRow);
	var middleSymbol = clue.mRow.slots[clue.mCol].value;
	if (step.row == middleRow && step.symbol == middleSymbol)
		return false;
	var leftRow = puzzle.rows.indexOf(clue.lRow);
	var leftSymbol = clue.lRow.slots[clue.lCol].value;
	var rightRow = puzzle.rows.indexOf(clue.rRow);
	var rightSymbol = clue.rRow.slots[clue.rCol].value;
	var otherRow = step.row == leftRow && step.symbol == leftSymbol ?
		rightRow : leftRow;
	var otherSymbol = step.row == leftRow && step.symbol == leftSymbol ?
		rightSymbol : leftSymbol;
	var cause = adjacent3OuterCommonCause(removed, domains[step.row].length,
		domains[middleRow][middleSymbol], domains[otherRow][otherSymbol]);
	return cause.middleCannotFit || cause.otherCannotFit;
}

function adjacent3OuterCommonCauseGroup(puzzle, step, removed, domains) {
	var group = 0;
	for (var bits = removed; bits; bits &= bits - 1) {
		var bit = bits & -bits;
		if (!group || adjacent3OuterHasCommonCause(puzzle, step,
		    group | bit, domains))
			group |= bit;
	}
	return group;
}

function proofConcluded(puzzle, domains, failedSlot, failedValue) {
	var row = puzzle.rows.indexOf(failedSlot.row);
	var col = failedSlot.row.slots.indexOf(failedSlot);
	var bit = 1 << col;
	if (failedSlot.value == failedValue) {
		if (!(domains[row][failedValue] & bit))
			return false;
		for (var symbol = 0; symbol < domains[row].length; symbol++)
			if (symbol != failedValue && domains[row][symbol] & bit)
				return false;
		return true;
	}
	return !(domains[row][failedValue] & bit);
}

function proofConclusionPresented(puzzle, domains, placements,
				  failedSlot, failedValue) {
	if (!proofConcluded(puzzle, domains, failedSlot, failedValue))
		return false;
	if (failedSlot.value != failedValue)
		return true;
	var row = puzzle.rows.indexOf(failedSlot.row);
	return !!(placements[row] & (1 << failedValue));
}

function proofStepDomain(before, after, rowSize, groupEdges) {
	var removed = before & ~after;
	var edges = 1 | (1 << (rowSize - 1));
	if (countBits(after) == 1 || groupEdges && removed == edges ||
	    countBits(removed) <= 1)
		return after;
	return before & ~(removed & -removed);
}

function nextForcedProofStep(domains, placements) {
	for (var row = 0; row < domains.length; row++) {
		for (var symbol = 0; symbol < domains[row].length; symbol++) {
			var col = singleBitIndex(domains[row][symbol]);
			if (col !== null &&
			    !(placements[row] & (1 << symbol))) {
				return {
					clues: [],
					rule: "only-position",
					placement: true,
					column: col,
					row: row,
					symbol: symbol,
					removed: 0,
				};
			}
		}

		for (var col = 0; col < domains[row].length; col++) {
			var bit = 1 << col;
			var candidate = -1;
			for (var symbol = 0; symbol < domains[row].length; symbol++) {
				if (!(domains[row][symbol] & bit))
					continue;
				if (candidate >= 0) {
					candidate = -2;
					break;
				}
				candidate = symbol;
			}
			if (candidate >= 0 &&
			    !(placements[row] & (1 << candidate))) {
				var removed = domains[row][candidate] & ~bit;
				return {
					clues: [],
					rule: "only-candidate",
					placement: true,
					column: col,
					row: row,
					symbol: candidate,
					removed: removed,
				};
			}
		}
	}
	return null;
}

function clueDirectlyPlaces(clue, domains, row, symbol, fullDomain) {
	/* Adjacency placements can use the target's remaining candidates. */
	if (clue.constructor == Adjacent2Clue || clue.constructor == Adjacent3Clue)
		return true;
	var expanded = copyDomains(domains);
	expanded[row][symbol] = fullDomain;
	clue.constrain(expanded, fullDomain);
	return countBits(expanded[row][symbol]) == 1;
}

function* clueProofSteps(puzzle, clue, domains) {
	var fullDomain = (1 << domains[0].length) - 1;
	var trial = copyDomains(domains);
	clue.constrain(trial, fullDomain);
	var variables = [];
	if (clue.mRow) {
		variables.push({
			row: puzzle.rows.indexOf(clue.mRow),
			symbol: clue.mRow.slots[clue.mCol].value,
		});
	}
	var slots = clueSlots(clue);
	for (var i = 0; i < slots.length; i++) {
		var variable = {
			row: puzzle.rows.indexOf(slots[i].row),
			symbol: slots[i].value,
		};
		if (!variables.some(function(existing) {
			return existing.row == variable.row &&
				existing.symbol == variable.symbol;
		}))
			variables.push(variable);
	}
	for (var i = 0; i < variables.length; i++) {
		var row = variables[i].row;
		var symbol = variables[i].symbol;
		var before = domains[row][symbol];
		var after = before & trial[row][symbol];
		if (after == domains[row][symbol])
			continue;
		var middleRow = clue.mRow ? puzzle.rows.indexOf(clue.mRow) : -1;
		var middleSymbol = clue.mRow ?
			clue.mRow.slots[clue.mCol].value : -1;
		var edges = 1 | (1 << (domains[row].length - 1));
		var removedEdges = domains[row][symbol] & ~after & edges;
		/* Keep direct placements intact before splitting edge discards. */
		if (countBits(after) != 1 &&
		    row == middleRow && symbol == middleSymbol &&
		    removedEdges == edges)
			after = domains[row][symbol] & ~removedEdges;
		else
			after = proofStepDomain(before, after,
				domains[row].length);
		yield {
			clues: clue.display ? [clue] : [],
			clue: clue,
			rule: "clue",
			/* A split discard may leave one candidate even when the clue
			 * rejects all of them. Do not describe that as a clue placement. */
			placement: countBits(after) == 1 && countBits(before & trial[row][symbol]) == 1 &&
				clueDirectlyPlaces(clue, domains, row, symbol,
					fullDomain),
			row: row,
			symbol: symbol,
			removed: domains[row][symbol] & ~after,
		};
	}
}

// In the recap the player already knows the placement. Show why
// the alternatives fail, grouping positions ruled out by the same end.
function* recapClueSteps(puzzle, step, domains) {
	const { clue, row, symbol, removed } = step;
	const middle = clue.mRow === puzzle.rows[row] && clue.mRow.slots[clue.mCol].value === symbol;
	if (!step.placement || (!middle && clue.constructor !== Adjacent2Clue)) {
		yield step;
		return;
	}
	const cut = bits => ({ ...step, placement: false, removed: bits });
	if (!middle) {
		// A fixed tile on an edge has only one neighbor. The ordinary
		// placement explanation already says everything we need.
		const other = clueSlots(clue).find(s => s.row !== puzzle.rows[row] || s.value !== symbol);
		const bits = domains[puzzle.rows.indexOf(other.row)][other.value];
		const fixedOnEdge = bits === 1 || bits === (1 << (domains.length - 1));
		yield fixedOnEdge ? step : cut(removed);
		return;
	}
	const edges = 1 | (1 << (domains.length - 1));
	let rest = removed & ~edges;
	for (const slot of [clue.lRow.slots[clue.lCol], clue.rRow.slots[clue.rCol]]) {
		const end = domains[puzzle.rows.indexOf(slot.row)][slot.value];
		const excluded = rest & ~((end << 1) | (end >> 1));
		if (excluded)
			yield cut(excluded);
		rest &= ~excluded;
	}
	// The endpoints may compete for the same neighbor on one side.
	for (; rest; rest &= rest - 1)
		yield cut(rest & -rest);
	if (removed & edges)
		yield cut(removed & edges);
}

/* Mistake proofs retain their first-deduction ordering. */
function clueProofStep(puzzle, clue, domains) {
	return clueProofSteps(puzzle, clue, domains).next().value || null;
}

/* Prefer the explainable step which opens the largest automatic row cascade.
 * Break ties with the original anchored/placement priorities, then clue and
 * symbol order. Show only the chosen step: row consequences will be explained
 * on subsequent calls, not silently applied.
 */
function nextHintStep(puzzle, base, basePlacements, clues = puzzle.clues) {
	var step = nextForcedProofStep(base, basePlacements);
	if (!step) {
		var before = difficultyPlacements(base);
		var best = -1, bestPriority = Infinity;
		var full = (1 << base[0].length) - 1;
		var anchored = base.map(row => row.map(bits =>
			countBits(bits) == 1 ? bits : full));
		for (var clue of clues) {
			if (clue.applyInitialState)
				continue;
			var simple = copyDomains(anchored);
			clue.constrain(simple, full);
			for (var candidate of clueProofSteps(puzzle, clue, base)) {
				var trial = copyDomains(base);
				var trialPlacements = basePlacements.slice();
				applyProofStep(trial, trialPlacements, candidate);
				drainForcedProofSteps(trial, trialPlacements);
				var gain = difficultyPlacements(trial) - before;
				var anchoredStep = !(candidate.removed &
					simple[candidate.row][candidate.symbol]);
				var priority = (anchoredStep ? 0 : 2) +
					(candidate.placement ? 0 : 1);
				if (gain > best || gain == best && priority < bestPriority) {
					best = gain;
					bestPriority = priority;
					step = candidate;
				}
			}
		}
		if (!step)
			return null;
	}
	return materializeHintStep(puzzle, step, base, basePlacements);
}

function materializeHintStep(puzzle, step, base, basePlacements) {
	var domains = copyDomains(base);
	var placements = basePlacements.slice();
	var before = domains[step.row][step.symbol];
	applyProofStep(domains, placements, step);
	step.domain = domains[step.row][step.symbol];
	step.domains = domains;
	step.placements = placements;
	step.message ??= step.rule == "clue" ?
		proofDeductionMessage(puzzle, step, before, step.domain, domains) :
		forcedProofMessage(puzzle, step);
	return step;
}

/* Search only when expanding the hint, and keep the step already shown.
 * A caller starting at a stall can pass null and the current board instead. */
function buildHintSteps(puzzle, first, base, basePlacements, firstLemma) {
	var full = (1 << puzzle.rows[0].slots.length) - 1;
	var best = [];
	var partial;
	for (var route = 0; route < 10; route++) {
		var clues = clueRouteOrder(puzzle.clues, route);
		var steps = first ? [first] : [];
		var next = first || { domains: base, placements: basePlacements };
		while ((next = nextHintStep(puzzle, next.domains,
				next.placements, clues)))
			steps.push(next);
		if (!partial)
			partial = steps;
		if (steps.length && steps[steps.length - 1].placements.every(bits => bits == full) &&
		    (!best.length || steps.length < best.length))
			best = steps;
		if (best.length == 1)
			break;
	}
	if (!best.length) {
		best = partial;
		extendHintWithLemmas(puzzle, best, base, basePlacements, !best.length && firstLemma);
		var last = best[best.length - 1] || { domains: base, placements: basePlacements };
		if (!last.placements.every(bits => bits == full))
			best.push({
				domains: last.domains, placements: last.placements, clues: [],
				conclusion: true, stalled: true,
				message: "No further ordinary deductions. Explore in Suppose mode to make more progress.",
			});
	}
	return best;
}

/* Describe an inconsistent position without assigning blame to any one
 * assumption. Check rows before clues: a clue cannot explain a domain which
 * was already empty when it was given the position. */
function positionContradiction(puzzle, domains, clues = puzzle.clues, { replay = false } = {}) {
	for (var row = 0; row < domains.length; row++) {
		var values = domains[row], size = values.length;
		var conflict = message => ({ clues: [], conflictRow: row,
			contradiction: true, message: "Contradiction: " + message });
		var missing = symbol => ({
			...conflict(proofSymbolReference(puzzle, row, symbol) + " has no possible column."),
			conflictSymbol: symbol,
		});
		for (var symbol = 0; symbol < size; symbol++)
			if (!values[symbol])
				return missing(symbol);
		/* Suppose displays the first singleton in each slot (or its
		 * committed tile). Describe a second singleton as the missing
		 * tile, matching the placement the player already sees. Keep the
		 * conflicting domains intact for history and proof replay. */
		for (var symbol = 0; symbol < size; symbol++) {
			var col = singleBitIndex(values[symbol]);
			if (col === null) continue;
			var slot = puzzle.rows[row].slots[col];
			/* During a recap the slots hold the completed solution. */
			var displayed = !replay && slot.single ? slot.value : values.findIndex(bits => bits == (1 << col));
			if (displayed != symbol)
				return missing(symbol);
		}
		for (var col = 0; col < size; col++)
			if (!values.some(bits => bits & (1 << col)))
				return { ...conflict("None of the symbols in this row can occupy column " + (col + 1) + "."),
					conflictColumn: col };
		/* Groups can compete for too few columns even without an empty
		 * domain or a forced placement. */
		for (var count = 2; count <= size; count++) {
			for (var subset = 1; subset < (1 << size); subset++) {
				if (countBits(subset) != count) continue;
				var columns = 0, symbols = [];
				for (var symbol = 0; symbol < size; symbol++) {
					if (!(subset & (1 << symbol))) continue;
					columns |= values[symbol];
					symbols.push(proofSymbolReference(puzzle, row, symbol));
				}
				if (countBits(columns) < count) {
					var names = ["one", "two", "three", "four", "five", "six"]
						.filter((name, column) => columns & (1 << column));
					return { clues: [], conflictRow: row, contradiction: true,
						conflictSymbols: values.flatMap((bits, symbol) => subset & (1 << symbol) ? [symbol] : []),
						message: "There isn't room for all of " + new Intl.ListFormat("en").format(symbols) +
							" in columns " + new Intl.ListFormat("en").format(names) + "." };
				}
			}
		}
	}
	var conflict = chalkClueContradiction(puzzle, domains, clues);
	return conflict ? { ...conflict, contradiction: true } : null;
}

/* Prefer a complete small choice to an unrelated failed trial. Proving
 * every alternative impossible explains why the enclosing position fails;
 * one rejected placement alone would be normal progress on a valid board. */
function buildContradictionChoices(puzzle, base, basePlacements, options = {}) {
	var maxSteps = options.maxSteps ?? 2000;
	var depthLimit = options.depthLimit ?? 2;
	var budget = { remaining: options.maxTrials ?? 10000 };
	if (depthLimit < 1) return [];
	var groups = [];
	for (var row = 0; row < base.length; row++) {
		for (var symbol = 0; symbol < base[row].length; symbol++) {
			var alternatives = [];
			for (var bits = base[row][symbol]; bits; bits &= bits - 1)
				alternatives.push({ row, symbol, column: singleBitIndex(bits & -bits) });
			if (alternatives.length > 1) groups.push({ row, symbol, alternatives });
		}
		for (var column = 0; column < base[row].length; column++) {
			var alternatives = base[row].flatMap((bits, symbol) =>
				bits & (1 << column) ? [{ row, symbol, column }] : []);
			if (alternatives.length > 1) groups.push({ row, column, alternatives });
		}
	}
	groups.sort((a, b) => a.alternatives.length - b.alternatives.length);
	function prove(domains, alternative) {
		if (--budget.remaining < 0 || budget.exhausted) return null;
		var { row, symbol, column } = alternative;
		var trial = { row, symbol, column, children: [] };
		domains = copyDomains(domains);
		domains[row][symbol] = 1 << column;
		while (cluesAllow(puzzle, puzzle.clues, domains)) {
			var child = findContradictionLemma(puzzle, domains, puzzle.clues, depthLimit - 1, budget);
			if (!child) return null;
			trial.children.push(child);
			domains[child.row][child.symbol] &= ~(1 << child.column);
		}
		return trial;
	}
	var best = null;
	for (var group of groups) {
		if (budget.remaining <= 0 || budget.exhausted ||
		    best && group.alternatives.length > best.group.alternatives.length)
			break;
		/* Try both orders; prefer a short first trial when totals tie. */
		for (var alternatives of [group.alternatives, group.alternatives.slice().reverse()]) {
			var domains = copyDomains(base), placements = basePlacements.slice();
			var lemmas = [], length = 1;
			for (var alternative of alternatives) {
				var trial = prove(domains, alternative);
				if (!trial) break;
				var steps = buildChalkLemma(puzzle, domains, placements, trial,
					puzzle.clues, Math.min(maxSteps, best?.length ?? maxSteps) - length);
				if (!steps.length) break;
				lemmas.push({ trial, steps });
				length += steps.length;
				domains = copyDomains(steps.at(-1).domains);
				placements = steps.at(-1).placements.slice();
			}
			if (lemmas.length != alternatives.length) continue;
			if (!best || length < best.length || length == best.length &&
			    lemmas[0].steps.length < best.lemmas[0].steps.length)
				best = { group, lemmas, length };
		}
	}
	if (!best) return [];
	/* Simplify only the selected explanations. Each lemma still ends
	 * with the same discard, so the next one's starting position survives. */
	var steps = [], domains = copyDomains(base), placements = basePlacements.slice();
	for (var lemma of best.lemmas) {
		var clues = puzzle.clues.slice(), proof = lemma.steps;
		for (var clue of puzzle.clues) {
			var reduced = clues.filter(candidate => candidate !== clue);
			var shorter = buildChalkLemma(puzzle, domains, placements, lemma.trial, reduced, proof.length);
			if (shorter.length) {
				clues = reduced;
				proof = shorter;
			}
		}
		steps.push(...proof);
		domains = copyDomains(proof.at(-1).domains);
		placements = proof.at(-1).placements.slice();
	}
	var conflict = positionContradiction(puzzle, domains);
	if (!conflict) return [];
	steps.push({ ...conflict, domains, placements, conclusion: true });
	steps[0].contradictionChoices = best.group;
	return steps;
}

/* Use the mistake explainer's deductions, but stop at any contradiction
 * rather than proving the opposite of a particular move. A failed search
 * returns no explanation; it says nothing about the position's validity. */
function buildContradictionSteps(puzzle, base, basePlacements, options = {}) {
	var maxSteps = options.maxSteps ?? 2000;
	function route(clues, useLemmas = false) {
		var domains = copyDomains(base), placements = basePlacements.slice();
		var steps = [], budget = { remaining: options.maxTrials ?? 10000 };
		var choicesTried = false;
		while (steps.length < maxSteps) {
			var conflict = positionContradiction(puzzle, domains, clues);
			if (conflict) {
				steps.push({ ...conflict, domains: copyDomains(domains),
					placements: placements.slice(), conclusion: true });
				return steps;
			}
			var step = nextForcedProofStep(domains, placements) ||
				nextClueProofStep(puzzle, clues, domains);
			if (!step) {
				if (!useLemmas) return [];
				if (!choicesTried) {
					choicesTried = true;
					var choices = buildContradictionChoices(puzzle, domains, placements,
						{ ...options, maxSteps: maxSteps - steps.length });
					if (choices.length) return steps.concat(choices);
				}
				var trial = findContradictionLemma(puzzle, domains, clues,
					options.depthLimit ?? 2, budget);
				if (!trial) return [];
				var lemma = buildChalkLemma(puzzle, domains, placements, trial,
					clues, maxSteps - steps.length - 1);
				if (!lemma.length) return [];
				steps.push(...lemma);
				domains = copyDomains(lemma.at(-1).domains);
				placements = lemma.at(-1).placements.slice();
				continue;
			}
			var before = domains[step.row][step.symbol];
			applyProofStep(domains, placements, step);
			step.domain = domains[step.row][step.symbol];
			step.message = step.rule == "clue" ?
				proofDeductionMessage(puzzle, step, before, step.domain, domains) :
				forcedProofMessage(puzzle, step);
			steps.push({ ...step, domains: copyDomains(domains), placements: placements.slice() });
		}
		return [];
	}
	var best = [], chosen = puzzle.clues;
	for (var order = 0; order < 5; order++) {
		var clues = clueRouteOrder(puzzle.clues, order), steps = route(clues);
		if (steps.length && (!best.length || steps.length < best.length)) {
			best = steps;
			chosen = clues;
		}
		if (best.length == 1) return best;
	}
	if (!best.length) {
		best = route(puzzle.clues, true);
	} else {
		/* Removing unrelated clues often removes whole detours. Keep a
		 * removal only when it still explains a contradiction as briefly. */
		for (var clue of chosen.slice()) {
			var reduced = chosen.filter(candidate => candidate !== clue);
			var steps = route(reduced);
			if (steps.length && steps.length <= best.length) {
				chosen = reduced;
				best = steps;
			}
		}
	}
	numberWalkthroughSteps(best);
	return best;
}

/* Explain contradictions without consulting the generated solution. */
function chalkContradiction(puzzle, domains) {
	for (var row = 0; row < domains.length; row++) {
		for (var symbol = 0; symbol < domains[row].length; symbol++)
			if (!domains[row][symbol])
				return "Contradiction: " + proofSymbolReference(puzzle, row, symbol) +
					" has no possible column.";
		for (var column = 0; column < domains[row].length; column++)
			if (!domains[row].some(bits => bits & (1 << column)))
				return "Contradiction: none of the symbols in the row containing " +
					proofSymbolReference(puzzle, row, 0) + " can occupy column " +
					(column + 1) + ".";
	}
	return null;
}

function chalkClueContradiction(puzzle, domains, clues = puzzle.clues) {
	var full = (1 << domains[0].length) - 1;
	for (var clue of clues) {
		if (!clue.displayType)
			continue;
		var trial = copyDomains(domains);
		clue.constrain(trial, full);
		if (!trial.some(row => row.some(bits => !bits)))
			continue;
		var symbols = clueSlots(clue).map(slot =>
			proofSymbolReference(puzzle, puzzle.rows.indexOf(slot.row), slot.value));
		var reason;
		if (clue.constructor == Adjacent3Clue)
			reason = symbols[1] + " cannot fit between " + symbols[0] + " and " +
				symbols[2] + " in three consecutive columns.";
		else if (clue.constructor == Adjacent2Clue)
			reason = symbols[0] + " and " + symbols[1] + " cannot be adjacent.";
		else if (clue.constructor == ColumnClue)
			reason = symbols[0] + " and " + symbols[1] + " cannot share a column.";
		else if (clue.constructor == OrderClue)
			reason = symbols[0] + " cannot be to the left of " + symbols[1] + ".";
		else
			continue;
		return { clue, clues: clue.display ? [clue] : [],
			lemmaStage: "contradiction", message: "Contradiction: " + reason };
	}
	return null;
}

/* A lemma has its own hypothetical snapshots. Only its final discard belongs
 * to the main route; none of the assumption's other consequences survive. */
function buildChalkLemma(puzzle, base, basePlacements, trial,
			 clues = puzzle.clues, maxSteps = Infinity) {
	var { row, symbol, column } = trial;
	var bit = 1 << column;
	var subject = proofSymbolReference(puzzle, row, symbol);
	var claim = subject + " cannot be in column " + (column + 1) + ".";
	var steps = [{
		domains: copyDomains(base), placements: basePlacements.slice(), clues: [],
		lemmaStage: "start", lemmaTrial: trial, lemmaDepth: 1, message: claim,
	}];
	var domains = copyDomains(base), placements = basePlacements.slice();
	var selections = [];
	var children = (trial.children || []).slice();
	function record(step) {
		step.lemmaDepth = 1;
		step.domain = domains[step.row]?.[step.symbol];
		step.domains = copyDomains(domains);
		step.placements = placements.slice();
		if (step.lemmaStage != "end") {
			if (step.placement)
				selections.push({ row: step.row, symbol: step.symbol,
					column: singleBitIndex(step.domain),
					explicit: step.lemmaStage == "assumption" });
			step.chalkBase = base;
			step.chalkBasePlacements = basePlacements;
			step.chalkSelections = selections.slice();
		}
		steps.push(step);
	}
	var assumption = {
		row, symbol, column, placement: true, removed: base[row][symbol] & ~bit,
		clues: [], lemmaStage: "assumption",
		message: "Suppose " + subject + " is in column " + (column + 1) + ".",
	};
	applyProofStep(domains, placements, assumption);
	record(assumption);
	while (true) {
		/* A finished lemma still needs its contradiction and final discard. */
		if (steps.length + 2 > maxSteps)
			return [];
		var contradiction = chalkContradiction(puzzle, domains);
		if (contradiction) {
			record({ clues: [], lemmaStage: "contradiction", message: contradiction });
			break;
		}
		var clueContradiction = chalkClueContradiction(puzzle, domains, clues);
		if (clueContradiction) {
			record(clueContradiction);
			break;
		}
		var step = nextForcedProofStep(domains, placements) ||
			nextClueProofStep(puzzle, clues, domains);
		if (!step) {
			var child = children.shift();
			if (!child)
				return [];
			var inner = buildChalkLemma(puzzle, domains, placements, child,
				clues, maxSteps - steps.length - 2);
			if (!inner.length)
				return [];
			for (var innerStep of inner) {
				innerStep.lemmaDepth++;
				/* Keep the real board fixed beneath all hypothetical levels.
				 * A child conclusion restores the enclosing chalk, not reality. */
				innerStep.chalkBase = base;
				innerStep.chalkBasePlacements = basePlacements;
				innerStep.chalkSelections = selections.concat(innerStep.chalkSelections || []);
				steps.push(innerStep);
			}
			domains = copyDomains(inner.at(-1).domains);
			placements = inner.at(-1).placements.slice();
			continue;
		}
		var before = domains[step.row][step.symbol];
		applyProofStep(domains, placements, step);
		step.message = step.rule == "clue" ?
			proofDeductionMessage(puzzle, step, before, domains[step.row][step.symbol], domains) :
			forcedProofMessage(puzzle, step);
		step.lemmaStage = "deduction";
		record(step);
	}
	domains = copyDomains(base);
	placements = basePlacements.slice();
	domains[row][symbol] &= ~bit;
	record({ row, symbol, removed: bit, placement: false, clues: [],
		lemmaStage: "end", message: "Therefore " + claim,
	});
	return steps;
}

/* Balance progress up to the next stall against the cost of explaining it.
 * Count substeps (assumption through conclusion), excluding the lemma title.
 * Simplify the selected proof afterward to avoid pruning every candidate. */
function bestChalkLemma(puzzle, domains, placements, options = {}) {
	var trials = Array.from(extremeExplorationTrials(puzzle, domains));
	trials.sort((a, b) => b.reduction - a.reduction);
	var best = [], chosen;
	for (var trial of trials) {
		var limit = chosen ?
			Math.floor(trial.reduction * (best.length - 1) / chosen.reduction) + 1 : Infinity;
		var lemma = buildChalkLemma(puzzle, domains, placements, trial,
			puzzle.clues, limit);
		if (lemma.length && (!chosen ||
		    trial.reduction * (best.length - 1) > chosen.reduction * (lemma.length - 1))) {
			best = lemma;
			chosen = trial;
		}
	}
	if (!chosen) {
		var nested = findContradictionLemma(puzzle, domains, puzzle.clues,
			options.depthLimit ?? 2, options.budget);
		return nested ? buildChalkLemma(puzzle, domains, placements, nested) : [];
	}
	/* Fewer clues can expose a different, longer route. Accept a removal
	 * only if its rebuilt explanation is no longer than the current best. */
	var clues = puzzle.clues.slice();
	for (var clue of puzzle.clues) {
		var reduced = clues.filter(candidate => candidate !== clue);
		var lemma = buildChalkLemma(puzzle, domains, placements, chosen,
			reduced, best.length);
		if (lemma.length) {
			clues = reduced;
			best = lemma;
		}
	}
	return best;
}

function extendHintWithLemmas(puzzle, steps, base, basePlacements, firstLemma) {
	var budget = { remaining: 10000 };
	while (true) {
		var last = steps[steps.length - 1] || { domains: base, placements: basePlacements };
		var lemma = firstLemma || bestChalkLemma(puzzle, last.domains, last.placements, { budget });
		firstLemma = null;
		if (!lemma.length)
			break;
		steps.push(...lemma);
		last = steps[steps.length - 1];
		var next;
		while ((next = nextHintStep(puzzle, last.domains, last.placements))) {
			steps.push(next);
			last = next;
		}
	}
	numberWalkthroughSteps(steps);
}

function numberWalkthroughSteps(steps) {
	var numbers = [0];
	for (var step of steps) {
		numbers[numbers.length - 1]++;
		step.walkthroughNumber = numbers.join(".");
		if (step.lemmaStage == "start")
			numbers.push(0);
		else if (step.lemmaStage == "end")
			numbers.pop();
	}
}

function nextClueProofStep(puzzle, clues, domains) {
	for (var i = 0; i < clues.length; i++) {
		var step = clueProofStep(puzzle, clues[i], domains);
		if (step)
			return step;
	}
	return null;
}

function proofStepSupported(puzzle, step, domains, placements) {
	var row = step.row;
	var symbol = step.symbol;
	if (step.rule == "only-position") {
		var bit = 1 << step.column;
		return !(placements[row] & (1 << symbol)) &&
			domains[row][symbol] == bit;
	}
	if (step.rule == "only-candidate") {
		var bit = 1 << step.column;
		if (placements[row] & (1 << symbol) ||
		    !(domains[row][symbol] & bit))
			return false;
		for (var other = 0; other < domains[row].length; other++)
			if (other != symbol && domains[row][other] & bit)
				return false;
		return true;
	}
	var fullDomain = (1 << domains[row].length) - 1;
	var trial = copyDomains(domains);
	step.clue.constrain(trial, fullDomain);
	if (step.clue.mRow) {
		var middleRow = puzzle.rows.indexOf(step.clue.mRow);
		var middleSymbol = step.clue.mRow.slots[step.clue.mCol].value;
		if (step.placement &&
		    (row != middleRow || symbol != middleSymbol) &&
		    trial[middleRow][middleSymbol] !=
		    domains[middleRow][middleSymbol]) {
			if (step.clue.constructor != Adjacent3Clue)
				return false;
			var leftRow = puzzle.rows.indexOf(step.clue.lRow);
			var leftSymbol = step.clue.lRow.slots[step.clue.lCol].value;
			var otherRow = row == leftRow && symbol == leftSymbol ?
				puzzle.rows.indexOf(step.clue.rRow) : leftRow;
			var otherSymbol = row == leftRow && symbol == leftSymbol ?
				step.clue.rRow.slots[step.clue.rCol].value : leftSymbol;
			var after = domains[row][symbol] & trial[row][symbol];
			if (adjacent3InwardPosition(domains[otherRow][otherSymbol],
				domains[row].length, 2) != after)
				return false;
		}
	}
	return trial[row][symbol] != domains[row][symbol];
}

function refreshProofStep(puzzle, step, domains) {
	if (!step.clue)
		return step;
	var fullDomain = (1 << domains[step.row].length) - 1;
	var trial = copyDomains(domains);
	step.clue.constrain(trial, fullDomain);
	var before = domains[step.row][step.symbol];
	var after = before & trial[step.row][step.symbol];
	if (after == before)
		return null;
	var directlyPlaced = countBits(after) == 1 &&
		clueDirectlyPlaces(step.clue, domains, step.row, step.symbol,
			fullDomain);
	/* A stronger deduction may need an explanation the original removal
	 * did not. Do not promote it to a placement that replay would reject.
	 */
	if (directlyPlaced && !step.placement && !proofStepSupported(puzzle,
	    Object.assign({}, step, { placement: true }), domains, []))
		directlyPlaced = false;
	var anchored = before & ~after & step.removed;
	if (step.clue.constructor == Adjacent3Clue && countBits(anchored) > 1) {
		var edges = 1 | (1 << (domains[step.row].length - 1));
		var middleEdges = anchored == edges &&
			step.row == puzzle.rows.indexOf(step.clue.mRow) &&
			step.symbol == step.clue.mRow.slots[step.clue.mCol].value;
		/* Only the middle has an unconditional reason to exclude both
		 * edges. An outer symbol still needs a shared cause.
		 */
		if (!middleEdges && !adjacent3OuterHasCommonCause(puzzle,
			    step, anchored, domains))
			anchored &= -anchored;
	}
	if (!directlyPlaced && anchored)
		after = before & ~anchored;
	else {
		var middleRow = step.clue && step.clue.mRow ?
			puzzle.rows.indexOf(step.clue.mRow) : -1;
		var middleSymbol = step.clue && step.clue.mRow ?
			step.clue.mRow.slots[step.clue.mCol].value : -1;
		var groupEdges = step.row == middleRow &&
			step.symbol == middleSymbol;
		after = proofStepDomain(before, after,
			domains[step.row].length, groupEdges);
	}
	var refreshed = Object.assign({}, step);
	refreshed.removed = before & ~after;
	refreshed.placement = countBits(after) == 1 && directlyPlaced;
	return refreshed;
}

function applyProofStep(domains, placements, step) {
	var row = step.row;
	var symbol = step.symbol;
	domains[row][symbol] &= ~step.removed;
	if (!step.placement)
		return;
	var placed = domains[row][symbol];
	placements[row] |= 1 << symbol;
	for (var other = 0; other < domains[row].length; other++)
		if (other != symbol)
			domains[row][other] &= ~placed;
}

function drainForcedProofSteps(domains, placements, output, stop) {
	var step;
	while ((!stop || !stop()) &&
	       (step = nextForcedProofStep(domains, placements))) {
		var before = domains[step.row][step.symbol];
		applyProofStep(domains, placements, step);
		if (output)
			output(step, before);
	}
}

function replayProofSteps(puzzle, base, basePlacements, steps,
			  failedSlot, failedValue) {
	var current = copyDomains(base);
	var placements = basePlacements.slice();
	for (var i = 0; i < steps.length; i++) {
		var step = refreshProofStep(puzzle, steps[i], current);
		/* A forced step may already have made this deduction redundant. */
		if (!step)
			continue;
		if (!proofStepSupported(puzzle, step, current, placements))
			return null;
		applyProofStep(current, placements, step);
		drainForcedProofSteps(current, placements);
	}
	return proofConcluded(puzzle, current, failedSlot, failedValue) ?
		current : null;
}

function pruneProofSteps(puzzle, base, basePlacements, steps,
			 failedSlot, failedValue, measure) {
	/* Ordinary proofs count clue deductions. Lemma proofs supply a replay
	 * which counts the expanded explanation, including forced steps. */
	measure = measure || function(trial) {
		return replayProofSteps(puzzle, base, basePlacements, trial,
			failedSlot, failedValue) ? trial.length : null;
	};
	var orders = [steps.slice(), steps.slice().reverse()];
	var best = steps;
	var initialCost = measure(best) ?? Infinity;
	var bestCost = initialCost;
	for (var pass = 0; pass < orders.length; pass++) {
		var kept = steps.slice();
		var keptCost = initialCost;
		for (var i = 0; i < orders[pass].length; i++) {
			var candidate = orders[pass][i];
			var trial = kept.filter(function(step) {
				return step != candidate;
			});
			var cost = measure(trial);
			if (cost !== null && cost <= keptCost) {
				kept = trial;
				keptCost = cost;
			}
		}
		if (keptCost < bestCost || keptCost == bestCost && kept.length < best.length) {
			best = kept;
			bestCost = keptCost;
		}
	}

	/*
	 * Removing one step at a time can leave an unused chain at a local
	 * minimum: each later step is anchored to the domain left by the earlier
	 * one, even though the whole chain is irrelevant. Try each subject's
	 * deductions as a group, and let replayProofSteps verify that removing the
	 * group preserves both the proof and its conclusion.
	 */
	var changed = true;
	while (changed) {
		changed = false;
		var subjects = [];
		for (var i = 0; i < best.length; i++) {
			var subject = best[i].row + ":" + best[i].symbol;
			if (subjects.indexOf(subject) < 0)
				subjects.push(subject);
		}
		for (var i = 0; i < subjects.length; i++) {
			var subject = subjects[i];
			var trial = best.filter(function(step) {
				return step.row + ":" + step.symbol != subject;
			});
			var cost = measure(trial);
			if (cost !== null && cost <= bestCost) {
				best = trial;
				bestCost = cost;
				changed = true;
				break;
			}
		}
	}
	return best;
}

function proofStepSubjects(puzzle, step) {
	var subjects = [step.row + ":" + step.symbol];
	if (!step.clue)
		return subjects;
	var slots = clueSlots(step.clue);
	for (var i = 0; i < slots.length; i++) {
		var subject = puzzle.rows.indexOf(slots[i].row) + ":" +
			slots[i].value;
		if (subjects.indexOf(subject) < 0)
			subjects.push(subject);
	}
	return subjects;
}

/* Collapse each hypothetical branch to its proved discard. Forced row steps
 * are regenerated during replay, just as they are in ordinary mistake proofs. */
function lemmaProofDeductions(puzzle, walkthrough) {
	var deductions = [], lemmaClues, lemmaTrial, depth = 0;
	for (var step of walkthrough) {
		if (step.lemmaStage == "start" && depth++ == 0) {
			lemmaClues = new Set();
			lemmaTrial = step.lemmaTrial;
		}
		if (step.lemmaStage) {
			for (var clue of step.clues)
				lemmaClues.add(clue);
			if (step.lemmaStage == "end" && --depth == 0)
				deductions.push({
					...lemmaTrial,
					rule: "lemma", row: step.row, symbol: step.symbol,
					column: singleBitIndex(step.removed),
					lemmaClues: puzzle.clues.filter(clue => lemmaClues.has(clue)),
				});
		} else if (step.rule == "clue") {
			deductions.push(step);
		}
	}
	return deductions;
}

function replayLemmaProof(puzzle, base, basePlacements, deductions,
			  failedSlot, failedValue, maxSteps = Infinity) {
	var current = copyDomains(base), placements = basePlacements.slice();
	var steps = [];
	function concluded() {
		return proofConclusionPresented(puzzle, current, placements,
			failedSlot, failedValue);
	}
	function record(step, before) {
		step = Object.assign({}, step, {
			domain: current[step.row][step.symbol],
			domains: copyDomains(current), placements: placements.slice(),
			conclusion: false,
		});
		step.message = step.rule == "clue" ?
			proofDeductionMessage(puzzle, step, before, step.domain, current) :
			forcedProofMessage(puzzle, step);
		steps.push(step);
	}
	drainForcedProofSteps(current, placements, record, concluded);
	for (var deduction of deductions) {
		if (concluded())
			break;
		if (deduction.rule == "lemma") {
			if (!(current[deduction.row][deduction.symbol] & (1 << deduction.column)))
				continue;
			/* Rebuild from this board, not the old hypothetical snapshots.
			 * Any contradiction proves the same discard. Try the original
			 * lemma's clues first to retain its internal simplification. */
			var lemma = buildChalkLemma(puzzle, current, placements, deduction,
				deduction.lemmaClues, maxSteps - steps.length);
			var alternative = buildChalkLemma(puzzle, current, placements, deduction,
				puzzle.clues, lemma.length || maxSteps - steps.length);
			if (alternative.length && (!lemma.length || alternative.length < lemma.length))
				lemma = alternative;
			if (!lemma.length)
				return null;
			steps.push(...lemma);
			current = copyDomains(lemma[lemma.length - 1].domains);
			placements = lemma[lemma.length - 1].placements.slice();
		} else {
			var step = refreshProofStep(puzzle, deduction, current);
			if (!step)
				continue;
			if (!proofStepSupported(puzzle, step, current, placements))
				return null;
			var before = current[step.row][step.symbol];
			applyProofStep(current, placements, step);
			record(step, before);
		}
		drainForcedProofSteps(current, placements, record, concluded);
		if (steps.length > maxSteps)
			return null;
	}
	return steps.length && steps.length <= maxSteps && concluded() ? steps : null;
}

function pruneLemmaProof(puzzle, base, basePlacements, walkthrough,
			failedSlot, failedValue) {
	var deductions = lemmaProofDeductions(puzzle, walkthrough);
	var best = walkthrough;
	function measure(trial) {
		var replay = replayLemmaProof(puzzle, base, basePlacements, trial,
			failedSlot, failedValue, walkthrough.length);
		if (!replay)
			return null;
		if (replay.length <= best.length)
			best = replay;
		return replay.length;
	}
	pruneProofSteps(puzzle, base, basePlacements, deductions,
		failedSlot, failedValue, measure);
	numberWalkthroughSteps(best);
	best[best.length - 1].conclusion = true;
	return best;
}

function orderProofSteps(puzzle, base, basePlacements, steps,
			 failedSlot, failedValue) {
	var current = copyDomains(base);
	var placements = basePlacements.slice();
	var remaining = steps.slice();
	var ordered = [];
	var previousSubjects = [];
	while (remaining.length) {
		var best = null;
		var bestStep = null;
		var bestScore = -1;
		/* Drop deductions superseded by the forced steps drained below. */
		for (var i = remaining.length - 1; i >= 0; i--) {
			var step = refreshProofStep(puzzle, remaining[i], current);
			if (!step)
				remaining.splice(i, 1);
		}
		for (var i = 0; i < remaining.length; i++) {
			var step = refreshProofStep(puzzle, remaining[i], current);
			if (!proofStepSupported(puzzle, step, current, placements))
				continue;
			var subjects = proofStepSubjects(puzzle, step);
			var score = 0;
			for (var j = 0; j < subjects.length; j++)
				if (previousSubjects.indexOf(subjects[j]) >= 0)
					score++;
			if (ordered.length && step.row == ordered[ordered.length - 1].row &&
			    step.symbol == ordered[ordered.length - 1].symbol)
				score += 10;
			if (score > bestScore) {
				best = i;
				bestStep = step;
				bestScore = score;
			}
		}
		if (!remaining.length)
			break;
		if (best === null)
			return steps;
		remaining.splice(best, 1);
		var step = bestStep;
		applyProofStep(current, placements, step);
		drainForcedProofSteps(current, placements);
		ordered.push(step);
		previousSubjects = proofStepSubjects(puzzle, step);
	}
	return proofConcluded(puzzle, current, failedSlot, failedValue) ?
		ordered : steps;
}

function proofConclusionMessage(puzzle, failedSlot, failedValue) {
	var row = puzzle.rows.indexOf(failedSlot.row);
	var col = failedSlot.row.slots.indexOf(failedSlot);
	var name = proofSymbolReference(puzzle, row, failedValue);
	if (failedSlot.value == failedValue)
		return name + " must be in the " + ordinalName(col) +
			" column.";
	return name + " cannot be in the " + ordinalName(col) +
		" column.";
}

function directFailedProofStep(puzzle, domains, failedSlot, failedValue, clues) {
	var row = puzzle.rows.indexOf(failedSlot.row);
	var col = failedSlot.row.slots.indexOf(failedSlot);
	var bit = 1 << col;
	if (!(domains[row][failedValue] & bit))
		return null;
	var fullDomain = (1 << domains[row].length) - 1;
	for (var i = 0; i < clues.length; i++) {
		var clue = clues[i];
		var trial = copyDomains(domains);
		clue.constrain(trial, fullDomain);
		if (trial[row][failedValue] & bit)
			continue;
		return {
			clues: clue.display ? [clue] : [],
			clue: clue,
			rule: "clue",
			placement: false,
			row: row,
			symbol: failedValue,
			removed: bit,
		};
	}
	return null;
}

function combineRelatedProofSteps(puzzle, steps) {
	var causeFields = {
		"adjacent3.middle.outer-not-adjacent": "outer",
		"adjacent3.outer.middle-not-adjacent": "middle",
		"adjacent3.outer.other-not-two-away": "other",
	};
	var combined = [];
	for (var i = 0; i < steps.length; i++) {
		var step = steps[i];
		var previous = combined[combined.length - 1];
		var causeField = causeFields[step.deduction];
		var sameCause = previous && causeField &&
			previous.deductionValues &&
			step.deductionValues &&
			previous.deductionValues[causeField] ==
				step.deductionValues[causeField];
		if (!previous || !causeField ||
		    step.deduction != previous.deduction ||
		    step.clue != previous.clue || step.row != previous.row ||
		    step.symbol != previous.symbol || !sameCause) {
			combined.push(step);
			continue;
		}

		var before = previous.domain | previous.removed;
		previous.removed |= step.removed;
		previous.domain = step.domain;
		previous.domains = step.domains;
		previous.placements = step.placements;
		previous.placement = step.placement;
		previous.conclusion = previous.conclusion || step.conclusion;
		previous.message = proofDeductionMessage(puzzle, previous, before,
			previous.domain, previous.domains);
	}
	return combined;
}

/* Use a local random stream and leave the displayed clue order intact. */
function clueRouteOrder(clues, route) {
	var order = clues.slice();
	if (route) {
		var random = seedRandom(Math.imul(route, 0x9e3779b9));
		for (var i = order.length - 1; i > 0; i--) {
			var j = Math.floor(random() * (i + 1));
			[order[i], order[j]] = [order[j], order[i]];
		}
	}
	return order;
}

/* Keep the original route on ties. Fixed shuffle seeds make alternate routes
 * reproducible without changing clue display order or the game's random stream.
 */
function buildProofSteps(puzzle, base, basePlacements,
			 failedSlot, failedValue) {
	var best = [];
	for (var route = 0; route < 5; route++) {
		var clues = clueRouteOrder(puzzle.clues, route);
		var steps = buildProofRoute(puzzle, base, basePlacements,
			failedSlot, failedValue, clues);
		if (steps.length && (!best.length || steps.length < best.length))
			best = steps;
		if (best.length == 1)
			break;
	}
	if (!best.length && puzzle.extreme) {
		var walkthrough = buildHintSteps(puzzle, null, base, basePlacements);
		var end = walkthrough.findIndex(step =>
			!step.stalled && !step.chalkBase &&
			proofConclusionPresented(puzzle, step.domains, step.placements,
				failedSlot, failedValue));
		/* Hypothetical snapshots cannot establish the conclusion. Keep
		 * each chalk lemma intact through its proved elimination. */
		if (end >= 0) {
			best = pruneLemmaProof(puzzle, base, basePlacements,
				walkthrough.slice(0, end + 1), failedSlot, failedValue);
		}
	}
	return best;
}

function buildProofRoute(puzzle, base, basePlacements,
			 failedSlot, failedValue, clues) {
	var direct = directFailedProofStep(puzzle, base, failedSlot,
		failedValue, clues);
	if (direct) {
		var directDomains = copyDomains(base);
		var directPlacements = basePlacements.slice();
		var before = directDomains[direct.row][direct.symbol];
		applyProofStep(directDomains, directPlacements, direct);
		if (proofConcluded(puzzle, directDomains, failedSlot, failedValue)) {
			direct.domain = directDomains[direct.row][direct.symbol];
			direct.domains = copyDomains(directDomains);
			direct.placements = directPlacements;
			direct.message = proofDeductionMessage(puzzle, direct, before,
				direct.domain, directDomains);
			direct.conclusion = true;
			return [direct];
		}
	}
	var current = copyDomains(base);
	var placements = basePlacements.slice();
	var steps = [];
	while (true) {
		var step = nextForcedProofStep(current, placements);
		if (!step && proofConcluded(puzzle, current,
					    failedSlot, failedValue))
			break;
		/* Prefer a newly available conclusion over another clue branch.
		 * Pruning can remove steps, but cannot invent this shortcut later.
		 */
		if (!step)
			step = directFailedProofStep(puzzle, current,
				failedSlot, failedValue, clues);
		if (!step)
			step = nextClueProofStep(puzzle, clues, current);
		if (!step || steps.length > 500)
			return [];
		applyProofStep(current, placements, step);
		steps.push(step);
	}

	steps = steps.filter(function(step) { return step.rule == "clue"; });
	steps = pruneProofSteps(puzzle, base, basePlacements, steps,
		failedSlot, failedValue);
	steps = orderProofSteps(puzzle, base, basePlacements, steps,
		failedSlot, failedValue);
	current = copyDomains(base);
	placements = basePlacements.slice();
	var replay = [];
	function recordStep(step, before) {
		step.domain = current[step.row][step.symbol];
		step.domains = copyDomains(current);
		step.placements = placements.slice();
		step.message = step.rule == "clue" ?
			proofDeductionMessage(puzzle, step, before, step.domain, current) :
			forcedProofMessage(puzzle, step);
		replay.push(step);
	}
	for (var i = 0; i < steps.length; i++) {
		var step = refreshProofStep(puzzle, steps[i], current);
		/* Ordering may expose another deduction as redundant. */
		if (!step)
			continue;
		var before = current[step.row][step.symbol];
		var middleRow = step.clue && step.clue.mRow ?
			puzzle.rows.indexOf(step.clue.mRow) : -1;
		var middleSymbol = step.clue && step.clue.mRow ?
			step.clue.mRow.slots[step.clue.mCol].value : -1;
		var fullDomain = (1 << current[step.row].length) - 1;
		if (step.placement && step.clue.constructor == Adjacent3Clue &&
		    (step.row != middleRow || step.symbol != middleSymbol) &&
		    before != fullDomain) {
			/*
			 * If earlier clues have already narrowed an outer symbol, show
			 * each remaining adjacent-three reason before the row singleton
			 * turns into a placement.
			 */
			var target = before & ~step.removed;
			while (current[step.row][step.symbol] != target) {
				var domain = current[step.row][step.symbol];
				var removed = domain & ~target;
				var group = adjacent3OuterCommonCauseGroup(puzzle,
					step, removed, current);
				if (!group)
					group = removed & -removed;
				var split = Object.assign({}, step, {
					placement: false,
					removed: group,
				});
				applyProofStep(current, placements, split);
				recordStep(split, domain);
			}
		} else {
			applyProofStep(current, placements, step);
			recordStep(step, before);
		}
		drainForcedProofSteps(current, placements, recordStep, function() {
			return proofConclusionPresented(puzzle, current,
				placements, failedSlot, failedValue);
		});
	}
	if (!proofConcluded(puzzle, current, failedSlot, failedValue)) {
		var step = directFailedProofStep(puzzle, current,
			failedSlot, failedValue, clues);
		if (!step)
			return [];
		var before = current[step.row][step.symbol];
		applyProofStep(current, placements, step);
		recordStep(step, before);
	}
	steps = replay;
	var conclusion = proofConclusionMessage(puzzle, failedSlot, failedValue);
	if (steps.length && failedSlot.value != failedValue)
		steps[steps.length - 1].conclusion = true;
	else if (steps.length && steps[steps.length - 1].placement &&
		 steps[steps.length - 1].row == puzzle.rows.indexOf(failedSlot.row) &&
		 steps[steps.length - 1].symbol == failedValue &&
		 steps[steps.length - 1].domain ==
			1 << failedSlot.row.slots.indexOf(failedSlot))
		steps[steps.length - 1].conclusion = true;
	else if (steps.length && steps[steps.length - 1].message == conclusion)
		steps[steps.length - 1].conclusion = true;
	else {
		var row = puzzle.rows.indexOf(failedSlot.row);
		var col = failedSlot.row.slots.indexOf(failedSlot);
		var step = {
			clues: [],
			conclusion: true,
			domains: copyDomains(current),
			placements: placements.slice(),
			row: row,
			symbol: failedValue,
		};
		var id = failedSlot.value == failedValue ?
			"conclusion.placement" : "conclusion.remove-position";
		step.message = identifiedDeduction(step, id, {
			subject: proofSymbolReference(puzzle, row, failedValue),
			position: ordinalName(col),
		});
		steps.push(step);
	}
	var finalStep = steps[steps.length - 1];
	var failedRow = puzzle.rows.indexOf(failedSlot.row);
	var failedCol = failedSlot.row.slots.indexOf(failedSlot);
	var failedBit = 1 << failedCol;
	var conflictingPlacement = finalStep && finalStep.placement &&
		finalStep.row == failedRow &&
		(finalStep.symbol == failedValue ?
		 !(finalStep.domain & failedBit) : finalStep.domain == failedBit);
	if (finalStep && finalStep.conclusion && conflictingPlacement &&
	    finalStep.symbol != failedValue)
		finalStep.contradicts = proofSymbolReference(puzzle, failedRow,
			failedValue);
	return combineRelatedProofSteps(puzzle, steps);
}

function clueSlots(clue) {
	if (clue.slot)
		return [clue.slot];
	if (clue.mRow) {
		return [clue.lRow.slots[clue.lCol],
			clue.mRow.slots[clue.mCol],
			clue.rRow.slots[clue.rCol]];
	}
	if (clue.tRow) {
		return [clue.tRow.slots[clue.col],
			clue.bRow.slots[clue.col]];
	}
	if (clue.lRow) {
		return [clue.lRow.slots[clue.lCol],
			clue.rRow.slots[clue.rCol]];
	}
	return [];
}

function clueDescription(puzzle, clue) {
	var symbols = clueSlots(clue).map(slot =>
		proofSymbolReference(puzzle, puzzle.rows.indexOf(slot.row), slot.value));
	if (clue.slot)
		return symbols[0] + " is in the " + ordinalName(clue.row.slots.indexOf(clue.slot)) + " column.";
	if (clue.mRow)
		return symbols[1] + " is immediately between " + symbols[0] + " and " + symbols[2] + ".";
	if (clue.tRow)
		return symbols[0] + " and " + symbols[1] + " are in the same column.";
	if (clue.constructor == OrderClue)
		return symbols[0] + " is to the left of " + symbols[1] + ".";
	return symbols[0] + " and " + symbols[1] + " are next to each other.";
}

function isClueExhausted(clue) {
	return clueSlots(clue).every(function(slot) { return slot.single; });
}

/* Placement-first route effort and scarcity, averaged over ten routes.
 * The integer weight balances their sampled spreads; see analysis/DIFFICULTY.md.
 */
function difficultyRating(metrics) {
	var score = metrics.excessDiscards + 5 * metrics.scarcity;
	return { score, level: score < 47 ? "easy" : score < 70 ? "medium" : "hard" };
}

/* Rate the original puzzle, regardless of the player's current progress.
 * This does not mutate the puzzle or consume the generator's random stream.
 */
function puzzleDifficulty(puzzle) {
	return { ...difficultyRating(measureDifficulty(puzzle)), version: puzzleDifficultyVersion };
}

function difficultyPlacements(domains) {
	var total = 0;
	for (var row of domains)
		for (var bits of row)
			if (bits && !(bits & (bits - 1)))
				total++;
	return total;
}

/* Group all reductions to one target from one clue as one observation. */
function difficultyOpportunities(puzzle, domains, allowContradiction = false,
				 complete = copyDomains(domains)) {
	var full = (1 << domains[0].length) - 1;
	var result = [];
	// Reuse one scratch board. Restore each reduction as we record it
	// so every clue sees the same starting candidates.
	for (var clue of puzzle.clues) {
		if (clue.applyInitialState)
			continue;
		var changed = clue.constrain(complete, full);
		if (changed === 0 || changed === false)
			continue;
		for (var row = 0; row < domains.length; row++) {
			for (var symbol = 0; symbol < domains[row].length; symbol++) {
				var before = domains[row][symbol];
				var after = before & complete[row][symbol];
				if (!after && !allowContradiction)
					throw new Error("constraint contradicted generated solution");
				if (after == before)
					continue;
				complete[row][symbol] = before;
				result.push({ row, symbol, after,
					placement: countBits(after) == 1 });
			}
		}
	}
	return result;
}

/* Look ahead only through automatic row deductions, not subsequent clues.
 * A discard that opens a cascade competes equally with a direct placement.
 */
function placementDifficultyChoices(domains, placements, available) {
	var best = -1, choices = [];
	for (var move of available) {
		// Forced moves have already drained. Only the changed row can
		// produce new placements until we consult another clue.
		var row = domains[move.row];
		var trial = [row.slice()];
		trial[0][move.symbol] = move.after;
		drainForcedProofSteps(trial, [placements[move.row]]);
		var gain = difficultyPlacements(trial) - difficultyPlacements([row]);
		if (gain > best) {
			best = gain;
			choices = [];
		}
		if (gain == best)
			choices.push(move);
	}
	return choices;
}

function traceDifficulty(puzzle, orderSeed) {
	var random = seedRandom(orderSeed);
	var full = (1 << puzzle.rows[0].slots.length) - 1;
	var domains = puzzle.rows.map(row => row.slots.map(() => full));
	var placements = puzzle.rows.map(() => 0);
	for (var clue of puzzle.clues)
		if (clue.applyInitialState)
			clue.constrain(domains, full);
	drainForcedProofSteps(domains, placements);
	var scarcity = 0;
	var gap = 0, excessDiscards = 0;
	while (difficultyPlacements(domains) < domains.flat().length) {
		var available = difficultyOpportunities(puzzle, domains);
		if (!available.length)
			throw new Error("difficulty solver stalled");
		scarcity += 1 / available.length;
		var choices = placementDifficultyChoices(domains, placements, available);
		var move = choices[Math.floor(random() * choices.length)];
		var beforePlacements = difficultyPlacements(domains);
		domains[move.row][move.symbol] = move.after;
		drainForcedProofSteps(domains, placements);
		if (!move.placement) {
			gap++;
			// The first three discards of each stretch are routine work.
			if (gap > 3)
				excessDiscards++;
		}
		if (difficultyPlacements(domains) > beforePlacements)
			gap = 0;
	}
	return { scarcity, excessDiscards };
}

/* Measure an already-generated puzzle without changing its board or clues.
 * Fixed route seeds keep the result independent of the game's random stream.
 */
function measureDifficulty(puzzle, routes = 10) {
	if (!Number.isInteger(routes) || routes < 1)
		throw new Error("difficulty analysis needs a positive route count");
	var metrics = { scarcity: 0, excessDiscards: 0 };
	for (var i = 0; i < routes; i++) {
		var run = traceDifficulty(puzzle, Math.imul(i + 1, 0x9e3779b9));
		for (var key of Object.keys(metrics))
			metrics[key] += run[key];
	}
	for (var key of Object.keys(metrics))
		metrics[key] /= routes;
	return metrics;
}

function initialDomains(puzzle) {
	var numRows = puzzle.rows.length;
	var rowSize = puzzle.rows[0].slots.length;
	var fullDomain = (1 << rowSize) - 1;
	var domains = [];

	for (var row = 0; row < numRows; row++)
		domains[row] = Array(rowSize).fill(fullDomain);
	return domains;
}

/* Try to solve the puzzle, leaving any deductions in the supplied board. */
function cluesSolve(puzzle, clues, domains = initialDomains(puzzle)) {
	var numRows = puzzle.rows.length;
	var rowSize = puzzle.rows[0].slots.length;
	if (!cluesAllow(puzzle, clues, domains))
		return false;

	for (var row = 0; row < numRows; row++) {
		for (var symbol = 0; symbol < rowSize; symbol++) {
			var domain = domains[row][symbol];
			if (!domain || (domain & (domain - 1)) != 0)
				return false;
		}
	}
	return true;
}

function clueVariable(domains, row, slot) {
	var rowNum = row.puzzle.rows.indexOf(row);
	return {
		domains: domains[rowNum],
		symbol: slot.value
	};
}

function restrictVariable(variable, allowed) {
	var old = variable.domains[variable.symbol];
	variable.domains[variable.symbol] &= allowed;
	return old != variable.domains[variable.symbol];
}

function Row(puzzle, symbols, display, family) {
	this.puzzle = puzzle;
	this.elem = display;
	this.familyClass = "family-" + family;
	this.slots = [];
	for (var i = 0; i < symbols.length; i++)
		this.slots[i] = new Slot(this, symbols, display.insertCell());

	this.clear = function() {
		for (var i = 0; i < this.slots.length; i++) {
			renderTileSymbol(this.slots[i].singleElem, this.slots[i].symbols[i]);
			this.slots[i].displaySingle();
		}
	}

	this.newGame = function() {
		var values = [];
		for (var i = 0; i < this.slots.length; i++)
			values.push(i);
		shuffle(values);
		for (var i = 0; i < this.slots.length; i++)
			this.slots[i].newGame(values[i]);
	}

	this.clearPencilDisplay = function() {
		this.elem.classList.remove("pencil-conflict");
		for (var i = 0; i < this.slots.length; i++)
			this.slots[i].clearPencilDisplay();
	}

	this.removePossible = function(value) {
		for (var i = 0; i < this.slots.length; i++)
			this.slots[i].removePossible(value, true);
		for (var i = 0; i < this.slots.length; i++)
			this.slots[i].checkSingleton();
		for (var i = 0; i < this.slots.length; i++)
			if (i != value)
				this.checkSingleton(i);
	}

	this.checkSingleton = function(value) {
		var possible = this.slots.filter(
			function(slot) { return slot.isPossible(value) });
		if (possible.length == 1)
			possible[0].choose(value);
	}

	this.isComplete = function() {
		for (var i = 0; i < this.slots.length; i++)
			if (!this.slots[i].single)
				return false;
		return true;
	}
}

/* A null slot uses the tray's currently expanded slot and action selector. */
function bindTileActions(puzzle, elem, slot, value) {
	var touchPress = false;
	var press = null;
	function suppressReleaseClick() {
		/* Closing the tray can retarget the release click to the board. */
		var controller = new AbortController();
		var options = { capture: true, signal: controller.signal };
		document.addEventListener("pointerdown", function() {
			controller.abort();
		}, options);
		document.addEventListener("click", function(click) {
			controller.abort();
			if (click.detail) {
				click.preventDefault();
				click.stopImmediatePropagation();
			}
		}, options);
	}
	function resetSwipe() {
		elem.style.transform = "";
		elem.style.opacity = "";
		elem.classList.remove("tile-swiping");
		press = null;
	}
	function move(ev) {
		if (!press || press.id != ev.pointerId)
			return;
		var dx = ev.clientX - press.x;
		var dy = ev.clientY - press.y;
		if (!press.swiping && Math.max(Math.abs(dx), Math.abs(dy)) < 6)
			return;
		press.swiping = true;
		press.distance = Math.max(Math.abs(dx), Math.abs(dy));
		elem.classList.add("tile-swiping");
		elem.style.transform = "translate(" + dx + "px," + dy + "px)";
		elem.style.opacity = Math.max(0.15, 1 - press.distance / 100);
	}

	function act(ev, contextMenu) {
		if (!slot)
			puzzle.applySlotTrayAction(value, ev, contextMenu);
		else if (contextMenu || ev.shiftKey || !puzzle.expandTileChoices)
			puzzle.requestPointerTileAction(slot, value, ev, contextMenu);
	}
	elem.addEventListener("pointerdown", function(ev) {
		resetSwipe();
		touchPress = ev.pointerType == "touch";
		if (touchPress) {
			press = { id: ev.pointerId, x: ev.clientX, y: ev.clientY,
				slot: slot || puzzle.expandedSlot };
			if (elem.setPointerCapture)
				elem.setPointerCapture(ev.pointerId);
		}
		if (slot)
			puzzle.pressTile(elem, ev, slot, value);
	});
	elem.addEventListener("pointermove", move);
	elem.addEventListener("pointerup", function(ev) {
		if (!press || press.id != ev.pointerId)
			return;
		move(ev);
		var swipe = press;
		resetSwipe();
		if (!swipe.swiping)
			return;
		suppressReleaseClick();
		if (swipe.distance >= 30 && swipe.slot &&
		    (slot || puzzle.expandedSlot == swipe.slot) &&
		    swipe.slot.possible[value]) {
			swipe.slot.swiping = true;
			try {
				act(ev, true);
			} finally {
				swipe.slot.swiping = false;
			}
		}
	});
	function cancelSwipe() {
		if (press && press.swiping)
			suppressReleaseClick();
		resetSwipe();
	}
	elem.addEventListener("pointercancel", cancelSwipe);
	elem.addEventListener("lostpointercapture", cancelSwipe);
	elem.addEventListener("click", function(ev) {
		if (puzzle.suppressTileClick == elem) {
			puzzle.suppressTileClick = null;
			return;
		}
		act(ev, false);
	});
	elem.addEventListener("contextmenu", function(ev) {
		ev.preventDefault();
		if (puzzle.suppressTileContextMenu == elem) {
			puzzle.suppressTileContextMenu = null;
			return;
		}
		if (press && press.swiping)
			return;
		resetSwipe();
		if (!slot && puzzle.expandedSlot && (touchPress || ev.pointerType == "touch"))
			suppressReleaseClick();
		act(ev, true);
	});
}

function Slot(row, symbols, display) {
	this.row = row;
	this.symbols = symbols;
	this.elem = display;
	this.elem.className = "slot " + row.familyClass;
	this.elem.addEventListener("click", function(slot) {
		return function(ev) {
			var puzzle = slot.row.puzzle;
			if (!puzzle.expandTileChoices || ev.shiftKey)
				return;
			puzzle.openSlotTray(slot);
		};
	}(this));

	this.say = function(msg) { this.row.puzzle.say(msg) };

	this.newGame = function(value) {
		this.value = value;
		renderTileSymbol(this.singleElem, this.symbols[value]);
		this.possible = [];
		for (var i = 0; i < this.symbols.length; i++)
			this.possible.push(true);
		this.displayPossible();
	}

	this.symbol = function() {
		return this.symbols[this.value];
	}

	this.displaySingle = function(source, supposed) {
		var sourceRect;
		if (source && source.getBoundingClientRect)
			sourceRect = source.getBoundingClientRect();
		this.singleElem.classList.remove("placing", "failed-action",
			"proof-change");
		this.singleElem.hidden = false;
		this.possibleElem.hidden = true;
		if (source) {
			var x = 0;
			var y = -1;
			var scaleX = 1.04;
			var scaleY = 1.04;
			if (sourceRect && this.singleElem.getBoundingClientRect) {
				var destRect = this.singleElem.getBoundingClientRect();
				x = sourceRect.left + sourceRect.width / 2 -
					(destRect.left + destRect.width / 2);
				y = sourceRect.top + sourceRect.height / 2 -
					(destRect.top + destRect.height / 2);
				scaleX = sourceRect.width / destRect.width;
				scaleY = sourceRect.height / destRect.height;
			}
			this.singleElem.style.setProperty("--tile-place-x", x + "px");
			this.singleElem.style.setProperty("--tile-place-y", y + "px");
			this.singleElem.style.setProperty("--tile-place-scale-x", scaleX);
			this.singleElem.style.setProperty("--tile-place-scale-y", scaleY);
			this.singleElem.style.setProperty("--tile-place-overshoot-x",
				(x ? -Math.sign(x) * 2 : 0) + "px");
			this.singleElem.style.setProperty("--tile-place-overshoot-y",
				(y ? -Math.sign(y) * 2 : 0) + "px");
			this.singleElem.classList.add("placing");
		}
		if (!supposed)
			this.single = true;
	}

	this.reveal = function() {
		if (this.single)
			return;
		this.singleElem.hidden = true;
		this.possibleElem.hidden = false;
		this.possibleElem.className = "solution";
		this.possibilityElems[this.value].className = "possibility answer";
	}

	this.displayPossible = function() {
		this.singleElem.classList.remove("placing", "failed-action",
			"proof-change", "clue-highlight-source");
		this.possibleElem.className = "";
		for (var i = 0; i < this.possibilityElems.length; i++)
			this.possibilityElems[i].className = "possibility";
		this.singleElem.hidden = true;
		this.possibleElem.hidden = false;
		this.single = false;
	}

	this.displayProof = function(domains, col, placements, change) {
		this.singleElem.classList.remove("placing");
		var bit = 1 << col;
		var placed = -1;
		for (var i = 0; i < domains.length; i++) {
			if (placements & (1 << i) && domains[i] == bit) {
				placed = i;
				break;
			}
		}
		this.singleElem.classList.remove("failed-action", "proof-change");
		if (placed >= 0) {
			renderTileSymbol(this.singleElem, this.symbols[placed]);
			if (change && (change.placement && change.symbol == placed ||
			    change.event && !change.placement && (change.removed & bit || change.symbol == placed)))
				this.singleElem.classList.add("proof-change");
			if (this.row.puzzle.proof &&
			    this.row.puzzle.proof.failedSlot == this &&
			    this.row.puzzle.proof.failedValue == placed)
				this.singleElem.classList.add("failed-action");
			this.singleElem.hidden = false;
			this.possibleElem.hidden = true;
			return;
		}
		this.possibleElem.className = "proof";
		for (var i = 0; i < this.possibilityElems.length; i++) {
			var failed = this.row.puzzle.proof &&
				this.row.puzzle.proof.failedSlot == this &&
				this.row.puzzle.proof.failedValue == i;
			var changed = change && !change.placement &&
				change.symbol == i && change.removed & bit;
			this.possibilityElems[i].className = "possibility" +
				(domains[i] & bit ? "" : " proof-impossible") +
				(changed ? " proof-change" : "") +
				(failed ? " failed-action" : "");
		}
		this.singleElem.hidden = true;
		this.possibleElem.hidden = false;
	}

	this.clearPencilDisplay = function() {
		if (!this.possible)
			return;
		for (var i = 0; i < this.possibilityElems.length; i++) {
			var elem = this.possibilityElems[i];
			var discarding = elem.classList.contains("discarding");
			elem.className = this.possible[i] ? "possibility" :
				"possibility dead-possibility" + (discarding ? " discarding" : "");
		}
	}

	this.choose = function(value, playerAction) {
		if (this.row.puzzle.gameOver || this.row.puzzle.paused ||
		    this.row.puzzle.proof)
			return;
		this.row.puzzle.clearHint();
		this.row.puzzle.clearPracticeMistake();
		if (this.value == value) {
			/* A shared move may replace a hypothetical symbol. Restore it
			 * here so Suppose need not redraw committed tiles each turn. */
			if (this.row.puzzle.suppose)
				renderTileSymbol(this.singleElem, this.symbol());
			if (playerAction || this.row.puzzle.placeSoundAllowed)
				this.row.puzzle.playSound("place");
			this.row.puzzle.placeSoundAllowed = false;
			this.displaySingle(this.possibilityElems[value]);
			this.row.removePossible(value);
			this.row.puzzle.checkWin();
		} else {
			var clues = this.row.puzzle.findContradictingClues(
				this, value, false);
			this.row.puzzle.lose(
				this.row.puzzle.practiceMode ?
					practiceMistakeMessage(false, clues) :
					randomChoice(falsePlacementMessages),
				clues, this, value);
		}
	}

	this.discard = function(value, playerAction) {
		if (this.single || this.row.puzzle.gameOver ||
		    this.row.puzzle.paused || this.row.puzzle.proof)
			return;
		this.row.puzzle.clearHint();
		this.row.puzzle.clearPracticeMistake();
		if (this.value == value) {
			var clues = this.row.puzzle.findContradictingClues(
				this, value, true);
			this.row.puzzle.lose(
				this.row.puzzle.practiceMode ?
					practiceMistakeMessage(true, clues) :
					randomChoice(falseEliminationMessages),
				clues, this, value);
		} else {
			if (playerAction)
				this.row.puzzle.placeSoundAllowed = true;
			this.removePossible(value);
			this.row.checkSingleton(value);
			if (playerAction && this.row.puzzle.placeSoundAllowed)
				this.row.puzzle.playSound("discard");
			this.row.puzzle.placeSoundAllowed = false;
		}
	}

	this.isPossible = function(value) {
		return !this.single && this.possible[value];
	}

	this.removePossible = function(value, deferCheck) {
		var animate = this.possible[value] && !this.single && !this.swiping &&
			!this.row.puzzle.effectsSuppressed;
		this.possible[value] = false;
		this.possibilityElems[value].className =
			"possibility dead-possibility" + (animate ? " discarding" : "");
		if (!deferCheck)
			this.checkSingleton();
	}

	this.checkSingleton = function() {
		if (this.single)
			return;
		var count = 0;
		var last;
		for (var i = 0; i < this.possible.length; i++) {
			if (this.possible[i]) {
				count++;
				last = i;
			}
		}
		if (count == 1)
			this.choose(last);
	}

	this.singleElem = document.createElement("div");
	this.singleElem.className = "single";
	this.singleElem.hidden = true;
	this.singleElem.addEventListener("pointerdown", ev => {
		var puzzle = this.row.puzzle;
		if ((ev.button !== undefined && ev.button != 0) || puzzle.proof)
			return;
		var identity = this;
		if (!this.single) {
			if (!puzzle.suppose || this.singleElem.hidden)
				return;
			var domains = puzzle.suppose.domains[puzzle.rows.indexOf(this.row)];
			var symbol = domains.findIndex(bits => bits == (1 << this.row.slots.indexOf(this)));
			identity = this.row.slots.find(slot => slot.value == symbol);
			if (!identity)
				return;
		}
		highlightCluesForSlots(puzzle, [identity]);
		this.singleElem.classList.add("clue-highlight-source");
		if (this.singleElem.setPointerCapture)
			this.singleElem.setPointerCapture(ev.pointerId);
	});
	var clearHighlight = () => {
		clearClueHighlights(this.row.puzzle);
		this.singleElem.classList.remove("clue-highlight-source");
	};
	this.singleElem.addEventListener("pointerup", clearHighlight);
	this.singleElem.addEventListener("pointercancel", clearHighlight);
	this.possibleElem = document.createElement("table");
	this.possibilityElems = [];

	// Lay the possibilities out as close to square as we can.
	var rows = Math.floor(Math.sqrt(this.symbols.length));
	var cols = Math.floor(this.symbols.length / rows);
	for (var i = 0; i < rows; i++) {
		var possibleRow = this.possibleElem.insertRow();
		var lo = i * cols;
		var hi = (i+1) * cols;
		if (hi > this.symbols.length)
			hi = this.symbols.length;
		for (var j = lo; j < hi; j++) {
			var recess = possibleRow.insertCell();
			recess.className = "tile-recess";
			var cell = this.possibilityElems[j] = document.createElement("div");
			recess.appendChild(cell);
			var symbol = document.createElement("span");
			symbol.className = "possibility-symbol";
			renderTileSymbol(symbol, this.symbols[j]);
			cell.appendChild(symbol);
			cell.className = "possibility";
			cell.addEventListener("animationend", function(ev) {
				if (ev.animationName == "tile-sink")
					ev.currentTarget.classList.remove("discarding");
			});
			bindTileActions(this.row.puzzle, cell, this, j);
		}
	}

	this.elem.appendChild(this.singleElem);
	this.elem.appendChild(this.possibleElem);
}

function clearClueSlot(slot) {
	slot.cancelCluePress?.();
	slot.cancelCluePress = null;
	slot.animateClueDismissal = null;
	slot.replaceChildren();
	slot.className = "clue";
	slot.onclick = null;
	slot.oncontextmenu = null;
	slot.onpointerdown = null;
	slot.onpointerup = null;
	slot.onpointercancel = null;
	slot.onpointermove = null;
	slot.onlostpointercapture = null;
}

function checkClueDisplay(clue, animate) {
	if (!clue.rendered) {
		clue.render();
		clue.rendered = true;
	}
	if (animate && clue.display.classList.contains("clue-hidden") == clue.active)
		clue.display.animateClueDismissal?.();
	if (clue.active)
		clue.display.classList.remove("clue-hidden");
	else
		clue.display.classList.add("clue-hidden");
}

function highlightCluesForSlots(puzzle, slots, selected) {
	for (var i = 0; i < puzzle.clues.length; i++) {
		var clue = puzzle.clues[i];
		if (!clue.display)
			continue;
		clue.display.classList.remove("clue-highlight-source",
			"clue-highlight-related");
		if (clue == selected)
			clue.display.classList.add("clue-highlight-source");
		else if (clueSlots(clue).some(function(slot) {
			return slots.indexOf(slot) >= 0;
		}))
			clue.display.classList.add("clue-highlight-related");
	}
}

function highlightRelatedClues(puzzle, selected) {
	highlightCluesForSlots(puzzle, clueSlots(selected), selected);
}

function clearClueHighlights(puzzle) {
	for (var i = 0; i < puzzle.clues.length; i++) {
		if (puzzle.clues[i].display)
			puzzle.clues[i].display.classList.remove(
				"clue-highlight-source", "clue-highlight-related");
	}
}

var clueTouchHighlightDelay = 80;

function renderClue(puzzle, clue, slot, type, elements, horizontal) {
	slot.cancelCluePress?.();
	slot.replaceChildren();
	var content = slot;
	if (horizontal) {
		content = document.createElement("div");
		content.className = "clue-content";
		slot.appendChild(content);
	}
	for (var i = 0; i < elements.length; i++) {
		var elem = document.createElement(type);
		var entry = elements[i];
		if (entry.slot) {
			elem.className = "tile " + entry.slot.row.familyClass;
			renderTileSymbol(elem, entry.slot.symbol());
		} else {
			elem.className = entry.className;
			elem.innerHTML = entry.html;
		}
		content.appendChild(elem);
	}
	var press = null;
	var highlightTimer = null;
	var pointerType = null;
	var dismissed = false;
	var swipeCover = null;
	var swipeAnimation = null;
	var originalChildren = null;
	function clearHighlightDelay() {
		clearTimeout(highlightTimer);
		highlightTimer = null;
	}
	function resetSwipe() {
		swipeAnimation?.cancel();
		swipeAnimation = null;
		if (originalChildren)
			slot.replaceChildren(...originalChildren);
		originalChildren = null;
		swipeCover = null;
		slot.classList.remove("clue-swiping");
	}
	function startCover(swipe) {
		swipe.size = Math.max(1, swipe.axis == "X" ? slot.clientWidth : slot.clientHeight);
		swipe.active = clue.active;
		originalChildren = Array.from(slot.children);
		swipeCover = document.createElement("div");
		swipeCover.className = "clue-swipe-cover";
		swipeCover.setAttribute("aria-hidden", "true");
		slot.appendChild(swipeCover);
		slot.classList.add("clue-swiping");
	}
	function coverPosition(swipe, offset) {
		/* Dismissal pulls a cover in; restoration pushes the existing cover out. */
		if (swipe.active)
			offset -= swipe.direction * swipe.size;
		return "translate" + swipe.axis + "(" + offset + "px)";
	}
	function finishSwipe(swipe, committed) {
		if (!swipe?.axis || !swipeCover)
			return;
		if (!swipeCover.animate || (typeof matchMedia == "function" &&
		    matchMedia("(prefers-reduced-motion: reduce)").matches)) {
			resetSwipe();
			return;
		}
		var end = committed ? swipe.direction * swipe.size : 0;
		swipeAnimation = swipeCover.animate([
			{ transform: coverPosition(swipe, swipe.offset) },
			{ transform: coverPosition(swipe, end) },
		], { duration: 160, easing: "ease-out", fill: "forwards" });
		swipeAnimation.onfinish = resetSwipe;
	}
	slot.animateClueDismissal = function() {
		if (puzzle.proof || puzzle.effectsSuppressed || swipeCover)
			return;
		resetSwipe();
		var swipe = { axis: horizontal ? "X" : "Y",
			direction: clue.active ? -1 : 1, offset: 0 };
		startCover(swipe);
		swipe.active = !clue.active;
		finishSwipe(swipe, true);
	};
	function dismiss() {
		puzzle.requestClueAction(clue, !clue.active);
	}
	slot.cancelCluePress = function() {
		clearHighlightDelay();
		if (press)
			clearClueHighlights(puzzle);
		press = null;
		resetSwipe();
	};
	slot.onclick = function(ev) {
		ev.preventDefault();
		/* Pointer-down already handles physical control-clicks. */
		if (ev.ctrlKey && !dismissed && pointerType != "touch")
			dismiss();
	};
	slot.oncontextmenu = function(ev) {
		ev.preventDefault();
		/* A touch hold is for highlighting, even if it opens a menu. */
		if (ev.pointerType == "touch" || pointerType == "touch")
			return;
		if (!dismissed)
			dismiss();
	};
	slot.onpointerdown = function(ev) {
		if (ev.isPrimary === false) {
			clearHighlightDelay();
			if (press)
				press.cancelled = true;
			return;
		}
		slot.cancelCluePress();
		pointerType = ev.pointerType;
		dismissed = false;
		if (puzzle.proof)
			return;
		if (pointerType != "touch" && (ev.button == 2 || ev.ctrlKey)) {
			ev.preventDefault();
			dismiss();
			dismissed = true;
			return;
		}
		if (ev.button !== undefined && ev.button != 0)
			return;
		ev.preventDefault();
		press = {
			id: ev.pointerId,
			x: ev.clientX,
			y: ev.clientY,
			touch: pointerType == "touch",
			cancelled: false,
		};
		if (press.touch) {
			/* Let the start of a swipe suppress highlighting without timing a hold. */
			highlightTimer = setTimeout(function() {
				highlightTimer = null;
				if (press && !press.axis && !press.cancelled && !puzzle.proof)
					highlightRelatedClues(puzzle, clue);
			}, clueTouchHighlightDelay);
		} else {
			highlightRelatedClues(puzzle, clue);
		}
		if (slot.setPointerCapture)
			slot.setPointerCapture(ev.pointerId);
	};
	slot.onpointermove = function(ev) {
		if (!press || press.id != ev.pointerId || !press.touch || press.cancelled)
			return;
		var dx = ev.clientX - press.x;
		var dy = ev.clientY - press.y;
		if (!press.axis) {
			if (Math.max(Math.abs(dx), Math.abs(dy)) < 6)
				return;
			press.axis = Math.abs(dx) >= Math.abs(dy) ? "X" : "Y";
			clearHighlightDelay();
			clearClueHighlights(puzzle);
			startCover(press);
		}
		var distance = press.axis == "X" ? dx : dy;
		press.direction = distance < 0 ? -1 : 1;
		press.offset = Math.max(-press.size, Math.min(press.size, distance));
		swipeCover.style.transform = coverPosition(press, press.offset);
	};
	slot.onlostpointercapture = function() {
		if (press)
			slot.onpointercancel();
	};
	slot.onpointerup = function(ev) {
		if (!press || press.id != ev.pointerId)
			return;
		slot.onpointermove(ev);
		clearHighlightDelay();
		clearClueHighlights(puzzle);
		var swipe = press;
		press = null;
		var distance = swipe.axis == "X" ? ev.clientX - swipe.x : ev.clientY - swipe.y;
		var committed = swipe.touch && !swipe.cancelled && swipe.axis &&
			Math.abs(distance) >= 30;
		if (committed)
			dismiss();
		finishSwipe(swipe, committed);
	};
	slot.onpointercancel = function() {
		clearHighlightDelay();
		finishSwipe(press, false);
		press = null;
		clearClueHighlights(puzzle);
	};
}

function OrderClue(puzzle) {
	this.lRow = puzzle.rows[randInt(0, puzzle.rows.length)];
	this.rRow = puzzle.rows[randInt(0, puzzle.rows.length)];
	this.lCol = randInt(0, this.lRow.slots.length - 1);
	this.rCol = randInt(this.lCol + 1, this.rRow.slots.length);
	this.displayType = "horizontal";

	this.constrain = function(domains, fullDomain) {
		var left = clueVariable(domains, this.lRow,
					this.lRow.slots[this.lCol]);
		var right = clueVariable(domains, this.rRow,
					 this.rRow.slots[this.rCol]);
		var leftDomain = left.domains[left.symbol];
		var rightDomain = right.domains[right.symbol];
		// Any position below the highest right bit can go on the
		// left, and any position above the lowest left bit on the right.
		var leftAllowed = rightDomain ? (1 << (31 - Math.clz32(rightDomain))) - 1 : 0;
		var rightAllowed = leftDomain ? -(2 * (leftDomain & -leftDomain)) : 0;
		return restrictVariable(left, leftAllowed) |
			restrictVariable(right, rightAllowed);
	}

	this.render = function() {
		renderClue(puzzle, this, this.display, "span", [
			    { slot: this.lRow.slots[this.lCol] },
			    { className: "dots", html: "..." },
			    { slot: this.rRow.slots[this.rCol] }
		], true);
	}
}
OrderClue.weight = 5;

function Adjacent2Clue(puzzle) {
	this.lRow = puzzle.rows[randInt(0, puzzle.rows.length)];
	this.rRow = puzzle.rows[randInt(0, puzzle.rows.length)];
	this.lCol = randInt(0, this.lRow.slots.length - 1);
	this.rCol = this.lCol + 1;
	this.displayType = "horizontal";

	if (puzzleRandom() < 0.5) {
		var tmp = this.lCol;
		this.lCol = this.rCol;
		this.rCol = tmp;
	}

	this.constrain = function(domains, fullDomain) {
		var left = clueVariable(domains, this.lRow,
					this.lRow.slots[this.lCol]);
		var right = clueVariable(domains, this.rRow,
					 this.rRow.slots[this.rCol]);
		var leftDomain = left.domains[left.symbol];
		var rightDomain = right.domains[right.symbol];
		var leftAllowed = (rightDomain << 1) | (rightDomain >> 1);
		var rightAllowed = (leftDomain << 1) | (leftDomain >> 1);
		return restrictVariable(left, leftAllowed & fullDomain) |
			restrictVariable(right, rightAllowed & fullDomain);
	}

	this.render = function() {
		renderClue(puzzle, this, this.display, "span", [
			    { slot: this.lRow.slots[this.lCol] },
			    { className: "arrow", html: clueArrow },
			    { slot: this.rRow.slots[this.rCol] }
		], true);
	}
}
Adjacent2Clue.weight = 5;

function Adjacent3Clue(puzzle) {
	this.mRow = puzzle.rows[randInt(0, puzzle.rows.length)];
	this.lRow = puzzle.rows[randInt(0, puzzle.rows.length)];
	this.rRow = puzzle.rows[randInt(0, puzzle.rows.length)];
	this.mCol = randInt(1, this.mRow.slots.length - 1);
	this.lCol = this.mCol - 1;
	this.rCol = this.mCol + 1;
	this.displayType = "horizontal";

	if (puzzleRandom() < 0.5) {
		var tmp = this.lCol;
		this.lCol = this.rCol;
		this.rCol = tmp;
	}

	this.constrain = function(domains, fullDomain) {
		var left = clueVariable(domains, this.lRow,
					this.lRow.slots[this.lCol]);
		var middle = clueVariable(domains, this.mRow,
					  this.mRow.slots[this.mCol]);
		var right = clueVariable(domains, this.rRow,
					 this.rRow.slots[this.rCol]);
		var leftDomain = left.domains[left.symbol];
		var middleDomain = middle.domains[middle.symbol];
		var rightDomain = right.domains[right.symbol];
		// Align both ends with the middle in each orientation, then
		// shift the supported centers back to their endpoints.
		var forward = (leftDomain << 1) & middleDomain & (rightDomain >> 1);
		var reverse = (rightDomain << 1) & middleDomain & (leftDomain >> 1);
		var leftAllowed = (forward >> 1) | (reverse << 1);
		var middleAllowed = forward | reverse;
		var rightAllowed = (reverse >> 1) | (forward << 1);
		var changed = restrictVariable(left, leftAllowed);
		changed |= restrictVariable(middle, middleAllowed);
		changed |= restrictVariable(right, rightAllowed);
		return changed;
	}

	this.render = function() {
		renderClue(puzzle, this, this.display, "span", [
			    { slot: this.lRow.slots[this.lCol] },
			    { slot: this.mRow.slots[this.mCol] },
			    { slot: this.rRow.slots[this.rCol] }
		], true);
	}
}
Adjacent3Clue.weight = 5;

function ColumnClue(puzzle) {
	this.tRow = puzzle.rows[randInt(0, puzzle.rows.length)];
	this.col = randInt(0, this.tRow.slots.length);
	this.bRow = this.tRow;
	while (this.bRow == this.tRow)
		this.bRow = puzzle.rows[randInt(0, puzzle.rows.length)];
	this.displayType = "vertical";

	this.constrain = function(domains, fullDomain) {
		var top = clueVariable(domains, this.tRow,
				       this.tRow.slots[this.col]);
		var bottom = clueVariable(domains, this.bRow,
					  this.bRow.slots[this.col]);
		var common = top.domains[top.symbol] &
			bottom.domains[bottom.symbol];
		return restrictVariable(top, common) |
			restrictVariable(bottom, common);
	}

	this.render = function() {
		renderClue(puzzle, this, this.display, "div", [
			    { slot: this.tRow.slots[this.col] },
			    { slot: this.bRow.slots[this.col] }
		]);
	}
}
ColumnClue.weight = 5;

function ExactClue(puzzle) {
	this.row = puzzle.rows[randInt(0, puzzle.rows.length)];
	this.slot = this.row.slots[randInt(0, this.row.slots.length)];

	this.constrain = function(domains, fullDomain) {
		var variable = clueVariable(domains, this.row, this.slot);
		var pos = this.row.slots.indexOf(this.slot);
		return restrictVariable(variable, 1 << pos);
	}

	this.applyInitialState = function() {
		this.slot.choose(this.slot.value);
	}
}
ExactClue.weight = 1;
