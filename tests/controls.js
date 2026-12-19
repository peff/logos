import {
	Logos, FakeElement, ColumnClue, symbols, assert, selectTileAction,
	makePuzzle,
} from "./helpers.js";

Deno.test("the custom cursor is a saved boolean option", function() {
	localStorage.removeItem("customCursor");
	const puzzle = makePuzzle(6);
	assert(String(document.body.dataset.customCursor) == "true" &&
	       puzzle.options.querySelector("#custom-cursor").checked,
	       "the custom cursor was not enabled by default");
	puzzle.setCustomCursor(false);
	assert(String(document.body.dataset.customCursor) == "false" &&
	       !puzzle.options.querySelector("#custom-cursor").checked &&
	       localStorage.getItem("customCursor") == "false",
	       "the custom cursor choice was not applied and saved");
	localStorage.removeItem("customCursor");
	puzzle.stopTimer();
});

Deno.test("control and the discard toggle combine to select the discard cursor",
		function() {
	const puzzle = makePuzzle(6);
	document.listeners.keydown({
		key: "Control",
		ctrlKey: true,
	});
	assert(document.body.dataset.discardCursor == "true",
	       "pressing control did not enable the discard cursor");
	selectTileAction(puzzle, "remove");
	document.listeners.keyup({ key: "Control" });
	assert(document.body.dataset.discardCursor == "true",
	       "releasing control cleared the selected discard mode");
	selectTileAction(puzzle, "place");
	puzzle.updateActionCursor();
	assert(!Object.hasOwn(document.body.dataset, "discardCursor"),
	       "selecting choose did not restore the regular cursor");
	document.listeners.keydown({ key: "Control", ctrlKey: true });
	selectTileAction(puzzle, "remove");
	selectTileAction(puzzle, "place");
	assert(document.body.dataset.discardCursor == "true",
	       "changing the toggle cleared held control state");
	document.listeners.keyup({ key: "Control" });
	puzzle.stopTimer();
});

Deno.test("Shift previews a supposition independently of discard mode", function() {
	const puzzle = makePuzzle(6);
	const cursor = document.body.dataset;
	document.listeners.keydown({ key: "Shift", shiftKey: true });
	assert(cursor.supposeCursor == "true" && !cursor.discardCursor);
	document.listeners.keydown({ key: "Control", ctrlKey: true, shiftKey: true });
	assert(cursor.supposeCursor == "true" && cursor.discardCursor == "true");
	document.listeners.keyup({ key: "Control", shiftKey: true });
	assert(cursor.supposeCursor == "true" && !cursor.discardCursor);
	selectTileAction(puzzle, "remove");
	assert(cursor.supposeCursor == "true" && cursor.discardCursor == "true");
	document.listeners.keyup({ key: "Shift" });
	assert(!cursor.supposeCursor && cursor.discardCursor == "true");
	selectTileAction(puzzle, "place");
	puzzle.stopTimer();
});

Deno.test("Control-click fallback discards with or without Alt", function() {
	const puzzle = makePuzzle(1);
	const slot = puzzle.rows[0].slots[0];
	const cell = slot.possibilityElems[slot.value];
	const actions = [];
	puzzle.requestTileAction = function(slot, value, action) {
		actions.push(action);
	};
	for (const coarse of [false, true]) {
		puzzle.coarsePointer = coarse;
		selectTileAction(puzzle, "place");
		for (const modifier of [null, "altKey"]) {
			const event = {
				button: 0,
				ctrlKey: true,
				shiftKey: modifier == "shiftKey",
				altKey: modifier == "altKey",
				currentTarget: cell,
			};
			actions.length = 0;
			/* Coarse input defers to click; also cover click alone. */
			if (coarse)
				cell.listeners.pointerdown(event);
			cell.listeners.click(event);
			const expected = "remove";
			assert(actions.length == 1 && actions[0] == expected,
			       `coarse=${coarse}, ${modifier}: ` +
			       `expected ${expected}, got ${actions}`);
		}
	}
});

Deno.test("control-tap falls back to the context-menu event", function() {
	const puzzle = makePuzzle(1);
	const slot = puzzle.rows[0].slots[0];
	const wrong = (slot.value + 1) % symbols.length;
	const cell = slot.possibilityElems[wrong];
	cell.listeners.contextmenu({
		button: 0,
		ctrlKey: true,
		currentTarget: cell,
		preventDefault() {},
	});
	assert(!slot.possible[wrong],
	       "a control-tap without pointer events did not discard");
	puzzle.stopTimer();
});

Deno.test("right-click discards when Tap controls select Choose", function() {
	const puzzle = makePuzzle(1);
	const slot = puzzle.rows[0].slots[0];
	const wrong = (slot.value + 1) % symbols.length;
	const cell = slot.possibilityElems[wrong];
	function rightClick() {
		cell.listeners.contextmenu({
			currentTarget: cell,
			preventDefault() {},
		});
	}

	selectTileAction(puzzle, "place");
	rightClick();
	assert(!slot.possible[wrong],
	       "right-click did not use declared discard");
	puzzle.stopTimer();
});

Deno.test("touch swipes discard board and tray possibilities", function() {
	for (const tray of [false, true]) {
		for (const action of ["place", "remove"]) {
			for (const direction of [[45, 0], [-45, 0], [0, 45], [0, -45]]) {
				const puzzle = makePuzzle(1);
				const slot = puzzle.rows[0].slots[0];
				const value = (slot.value + 1) % symbols.length;
				puzzle.coarsePointer = false;
				puzzle.expandTileChoices = tray;
				selectTileAction(puzzle, action);
				if (tray)
					puzzle.expandedSlot = slot;
				const tile = tray ? puzzle.slotTrayTiles[value] :
					slot.possibilityElems[value];
				const ev = { pointerType: "touch", pointerId: 1,
					button: 0, clientX: 100, clientY: 100 };
				tile.listeners.pointerdown(ev);
				assert(!slot.single && slot.possible[value],
				       "touch down acted on a fine-pointer device");
				const end = { ...ev, clientX: 100 + direction[0],
					clientY: 100 + direction[1] };
				tile.listeners.pointermove(end);
				tile.listeners.contextmenu({ preventDefault() {} });
				assert(slot.possible[value],
				       "swiping triggered a long-press action");
				tile.listeners.pointerup(end);
				assert(!slot.possible[value],
				       "swipe did not discard with the selected action");
				assert(!tile.style.transform && !tile.style.opacity,
				       "swipe left its preview on a reused tile");
				selectTileAction(puzzle, "place");
				puzzle.stopTimer();
			}
		}
	}
});

Deno.test("reversed and cancelled tile swipes do not act", function() {
	for (const cancel of ["return", "pointercancel", "lostpointercapture"]) {
		const puzzle = makePuzzle(1);
		const slot = puzzle.rows[0].slots[0];
		const tile = slot.possibilityElems[slot.value];
		const ev = { pointerType: "touch", pointerId: 1,
			button: 0, clientX: 100, clientY: 100 };
		tile.listeners.pointerdown(ev);
		tile.listeners.pointermove({ ...ev, clientX: 145 });
		if (cancel == "return")
			tile.listeners.pointerup(ev);
		else
			tile.listeners[cancel](ev);
		assert(!slot.single && !puzzle.losses,
		       "cancelled swipe acted on the tile");
		let suppressed = false;
		document.listeners.click({ detail: 1, preventDefault() {},
			stopImmediatePropagation() { suppressed = true; } });
		assert(suppressed, "cancelled swipe allowed a release tap");
		assert(!tile.style.transform, "cancelled swipe left a preview");
		puzzle.stopTimer();
	}
});

Deno.test("coarse pointers use an expanded slot tray", function() {
	const puzzle = makePuzzle(1);
	const slot = puzzle.rows[0].slots[0];
	const wrong = (slot.value + 1) % symbols.length;
	puzzle.expandTileChoices = true;
	const panel = puzzle.slotTray;
	slot.elem.getBoundingClientRect = function() {
		return { left: 100, top: 100, width: 30, height: 30 };
	};
	panel.getBoundingClientRect = function() {
		return { width: 260, height: 200 };
	};
	globalThis.innerWidth = 800;
	globalThis.innerHeight = 400;

	slot.elem.listeners.click({ target: slot.possibleElem });
	assert(!slot.single && puzzle.expandedSlot == slot,
	       "clicking the slot space did not open its expanded tray");
	assert(!puzzle.slotTray.hidden &&
	       puzzle.slotTrayOptions.children.length == symbols.length,
	       "expanded tray did not show all possibilities");
	assert(puzzle.slotTrayTiles.every(function(tile, i) {
		return !slot.possible[i] ||
		       tile.attributes["aria-label"] == "Choose " + symbols[i];
	}), "expanded tray did not decorate its Choose action");
	assert(puzzle.slotTrayAction.className.includes("slot-tray-action-place") &&
	       puzzle.slotTrayAction.className.includes(slot.row.familyClass),
	       "expanded tray did not identify its Choose action");
	assert(panel.style.left == "8px" && panel.style.top == "15px",
	       "expanded tray was not anchored and clamped to its slot");
	assert(panel.classList.contains("opening") &&
	       panel.style["--tray-start-x"] == "92px" &&
	       panel.style["--tray-start-scale-x"] == String(30 / 260),
	       "expanded tray did not animate from its source slot");
	const trayTiles = puzzle.slotTrayTiles.slice();

	selectTileAction(puzzle, "remove");
	let tile = puzzle.slotTrayTiles[wrong];
	tile.listeners.click({});
	assert(!slot.possible[wrong], "tray removal did not commit");
	assert(puzzle.expandedSlot === null && puzzle.slotTray.hidden,
	       "tray removal did not close the slot");

	puzzle.openSlotTray(slot);
	assert(puzzle.slotTrayTiles.every(function(tile, i) {
		return tile === trayTiles[i];
	}), "expanded tray did not reuse its tiles");
	puzzle.applySlotTrayAction(wrong);
	assert(puzzle.expandedSlot == slot && puzzle.losses == 0,
	       "an eliminated tray tile applied an action");
	assert(puzzle.slotTrayTiles.every(function(tile, i) {
		return !slot.possible[i] ||
		       tile.attributes["aria-label"] == "Discard " + symbols[i];
	}), "expanded tray did not decorate its Discard action");
	assert(puzzle.slotTrayAction.className.includes("slot-tray-action-remove") &&
	       puzzle.slotTrayAction.className.includes(slot.row.familyClass),
	       "expanded tray did not identify its Discard action");
	selectTileAction(puzzle, "place");
	tile = puzzle.slotTrayTiles[slot.value];
	tile.listeners.click({});
	assert(slot.single && puzzle.expandedSlot === null &&
	       puzzle.slotTray.hidden,
	       "tray placement did not resolve and close the slot");
	assert(!panel.classList.contains("opening"),
	       "closing the tray retained its opening animation");
	delete globalThis.innerWidth;
	delete globalThis.innerHeight;
});

Deno.test("tray long-press and modified clicks discard with either selected action", function() {
	for (const action of ["place", "remove"]) {
		for (const gesture of ["long-press", "right-click", "control-click", "context-only"]) {
			const puzzle = makePuzzle(1);
			const slot = puzzle.rows[0].slots[0];
			const wrong = (slot.value + 1) % symbols.length;
			puzzle.expandTileChoices = true;
			selectTileAction(puzzle, action);
			puzzle.openSlotTray(slot);
			const tile = puzzle.slotTrayTiles[wrong];
			let actions = 0;
			const request = puzzle.requestTileAction;
			puzzle.requestTileAction = function(slot, value, action) {
				assert(this.expandedSlot === null && this.slotTray.hidden,
				       "tray was not closed before committing");
				actions++;
				return request.call(this, slot, value, action);
			};
			let prevented = false;
			const event = {
				button: gesture == "right-click" ? 2 : 0,
				ctrlKey: gesture == "control-click",
				pointerType: gesture == "long-press" ? "touch" : "mouse",
				currentTarget: tile,
				preventDefault() { prevented = true; },
			};
			if (gesture != "context-only")
				tile.listeners.pointerdown(event);
			assert(actions == 0, "tray acted before click or context menu");
			if (gesture == "control-click")
				tile.listeners.click(event);
			else {
				tile.listeners.contextmenu(event);
				assert(prevented, "tray context menu was not suppressed");
			}
			assert(actions == 1, "tray did not apply one discard");
			assert(!slot.possible[wrong], "tray did not discard the possibility");
			/* A follow-up event on the closed tray must not apply another action. */
			tile.listeners.contextmenu(event);
			tile.listeners.click(event);
			assert(actions == 1, "follow-up event applied another tray action");
			puzzle.stopTimer();
		}
	}
});

Deno.test("expanded tiles use touch defaults and saved settings",
		function() {
	localStorage.removeItem("expandTileChoices");
	let mediaQuery;
	globalThis.matchMedia = function(query) {
		mediaQuery = query;
		return { matches: true };
	};
	globalThis.innerWidth = 800;
	globalThis.innerHeight = 400;
	let puzzle = makePuzzle(1);
	assert(mediaQuery == "(pointer: coarse)" &&
	       puzzle.expandTileChoices,
	       "touch options did not use coarse/small defaults");

	localStorage.setItem("expandTileChoices", "false");
	puzzle = makePuzzle(1);
	assert(!puzzle.expandTileChoices,
	       "saved touch preferences did not override defaults");
	delete globalThis.matchMedia;
	delete globalThis.innerWidth;
	delete globalThis.innerHeight;
	localStorage.removeItem("expandTileChoices");
});

Deno.test("the persistent selector applies actions directly", function() {
	const puzzle = makePuzzle(1);
	const slot = puzzle.rows[0].slots[0];
	const wrong = (slot.value + 1) % symbols.length;
	puzzle.expandTileChoices = false;

	selectTileAction(puzzle, "remove");
	slot.possibilityElems[wrong].listeners.click({ ctrlKey: false });
	assert(!slot.possible[wrong] && puzzle.expandedSlot === null,
	       "direct removal opened the expanded tray");
});

Deno.test("the discard toggle updates its mode, indicator, and cursor", function() {
	const puzzle = makePuzzle(1);
	puzzle.toggleTileAction();
	assert(puzzle.getTileAction() === "remove");
	assert(puzzle.boardActions.attributes["aria-pressed"] === "true");
	assert(document.body.dataset.discardCursor === "true");
	puzzle.toggleTileAction();
	assert(puzzle.getTileAction() === "place");
	assert(puzzle.boardActions.attributes["aria-pressed"] === "false");
	assert(!document.body.dataset.discardCursor);
});

Deno.test("game tools remain visible throughout the game lifecycle", function() {
	const puzzle = makePuzzle(1);
	puzzle.showActionSelector = true;
	puzzle.seed = undefined;
	puzzle.gameOver = true;
	puzzle.updateActionControls();
	assert(puzzle.gameTools.disabled && !puzzle.boardActions.hidden);

	puzzle.seed = 1;
	puzzle.pendingSeed = 1;
	puzzle.invitationDeclined = true;
	puzzle.updateActionControls();
	assert(puzzle.gameTools.disabled && !puzzle.boardActions.hidden);

	puzzle.pendingSeed = undefined;
	puzzle.gameOver = false;
	puzzle.updateActionControls();
	assert(!puzzle.gameTools.disabled && !puzzle.boardActions.disabled);
	assert(puzzle.rosterButton.disabled && !puzzle.rosterButton.hidden);

	puzzle.gameOver = true;
	puzzle.updateActionControls();
	assert(puzzle.boardActions.disabled && !puzzle.boardActions.hidden);
});

Deno.test("tap controls respect saved preferences and clear a hidden discard mode", function() {
	localStorage.removeItem("showActionSelector");
	try {
		for (const coarse of [false, true]) {
			globalThis.matchMedia = () => ({ matches: coarse });
			localStorage.removeItem("showActionSelector");
			const puzzle = makePuzzle(1);
			assert(puzzle.showActionSelector === coarse);
			assert(puzzle.boardActions.hidden === !coarse);
			puzzle.setShowActionSelector(!coarse);
			const restored = makePuzzle(1);
			assert(restored.showActionSelector === !coarse);
			assert(restored.boardActions.hidden === coarse);
			assert(restored.options.querySelector("#show-action-selector").checked === !coarse);
			restored.setShowActionSelector(true);
			restored.toggleTileAction();
			restored.setShowActionSelector(false);
			assert(restored.boardActions.hidden && restored.slotTrayAction.hidden);
			assert(restored.getTileAction() === "place");
			assert(!Object.hasOwn(document.body.dataset, "discardCursor"));
		}
	} finally {
		delete globalThis.matchMedia;
		localStorage.removeItem("showActionSelector");
	}
});

Deno.test("finished games show the logo and still allow mistake proofs", function() {
	const puzzle = makePuzzle(6, true);
	puzzle.newGame(1);
	puzzle.recordOutcome = async () => true;
	puzzle.continueAfterLoss = false;
	const slot = puzzle.rows[0].slots[0];
	try {
		puzzle.lose("Mistake", [], slot, (slot.value + 1) % 6);
		assert(!puzzle.logoButton.hidden);
		assert(puzzle.explainButton.attributes["aria-label"] === "Explain mistake" && !puzzle.explainButton.disabled);
		puzzle.explainLoss();
		assert(puzzle.proof && puzzle.explainButton.attributes["aria-label"] === "Close proof");
		puzzle.closeProof();
		assert(!puzzle.logoButton.hidden);
		assert(puzzle.explainButton.attributes["aria-label"] === "Explain mistake");

		puzzle.newGame(2);
		for (const row of puzzle.rows)
			for (const candidate of row.slots)
				candidate.single = true;
		puzzle.checkWin();
		assert(!puzzle.logoButton.hidden);
	} finally {
		puzzle.stopTimer();
	}
});

Deno.test("Suppose returns from other views and nests only when already visible", function() {
	const puzzle = makePuzzle(6);
	puzzle.newGame(1);
	document.body.classList.add("multiplayer");
	try {
		puzzle.updateGameTools();
		assert(!puzzle.rosterButton.disabled);
		puzzle.showSupposeView();
		const slot = puzzle.rows[0].slots[0];
		puzzle.requestTileAction(slot, slot.value, "place");
		const branch = puzzle.suppose;
		const before = JSON.stringify(puzzle.supposeModel().serialize());
		puzzle.showRoster();
		puzzle.showRoster();
		assert(puzzle.rosterPeek && document.body.classList.contains("roster-peek"));
		assert(puzzle.rosterButton.attributes["aria-pressed"] === "true");
		puzzle.showSupposeView();
		assert(!puzzle.rosterPeek && puzzle.suppose === branch);
		assert(JSON.stringify(puzzle.supposeModel().serialize()) === before);
		assert(!puzzle.supposeButton.disabled);
		assert(puzzle.supposeButton.attributes["aria-pressed"] === "true");

		puzzle.hintAcknowledged = true;
		puzzle.hint();
		const proof = puzzle.proof, position = proof.position;
		puzzle.showRoster();
		puzzle.showRoster();
		assert(puzzle.rosterPeek);
		puzzle.showHintView();
		assert(!puzzle.rosterPeek && puzzle.proof === proof && proof.position === position);
		puzzle.showSupposeView();
		assert(!puzzle.proof && puzzle.suppose === branch && puzzle.savedExplanation);
		puzzle.showHintView();
		assert(puzzle.proof === proof && proof.position === position && puzzle.suppose === branch);
		puzzle.showSupposeView();
		puzzle.showSupposeView();
		assert(puzzle.suppose.parent === branch, "the visible Suppose action did not create a nested branch");
		assert(!puzzle.savedExplanation, "a nested branch retained its parent's explanation");
		const nested = puzzle.suppose;
		assert(puzzle.supposeButton.disabled, "an empty branch allowed further nesting");
		puzzle.showSupposeView();
		assert(puzzle.suppose === nested);
		puzzle.showRoster();
		assert(!puzzle.supposeButton.disabled, "an empty branch could not be reopened");
		puzzle.showSupposeView();
		assert(puzzle.suppose === nested && !puzzle.rosterPeek);
		puzzle.showRoster();
		document.body.classList.remove("multiplayer");
		puzzle.updateGameTools();
		assert(!puzzle.rosterPeek && puzzle.rosterButton.disabled);
	} finally {
		document.body.classList.remove("multiplayer", "roster-peek");
		puzzle.stopTimer();
	}
});

Deno.test("Hint advances in three clicks and restores covered explanations first", function() {
	const puzzle = makePuzzle(6);
	puzzle.newGame(1);
	puzzle.hintAcknowledged = true;
	try {
		puzzle.showSupposeView();
		puzzle.showHintView();
		const request = puzzle.hintRequest;
		assert(request && request.stage === 1 && puzzle.proofControls.hidden);
		puzzle.showHintView();
		assert(puzzle.hintRequest === request && request.stage === 2 && !puzzle.proofControls.hidden);
		puzzle.showSupposeView();
		assert(!puzzle.hintRequest && puzzle.savedExplanation);
		puzzle.showHintView();
		assert(puzzle.hintRequest === request && request.stage === 2);
		puzzle.showHintView();
		assert(puzzle.proof && !puzzle.hintRequest);
		puzzle.showHintView();
		assert(!puzzle.proof, "the fourth Hint click did not close the proof");

		puzzle.hint(2);
		const previous = puzzle.hintRequest;
		puzzle.showSupposeView();
		const slot = puzzle.rows[0].slots[0];
		puzzle.requestTileAction(slot, slot.value, "place");
		puzzle.showHintView();
		assert(puzzle.hintRequest !== previous && puzzle.hintRequest.stage === 1,
		       "a changed branch reused an obsolete hint");
		puzzle.clearHint();
		puzzle.leaveSuppose(true);
		puzzle.hint();
		assert(puzzle.proof && !puzzle.suppose && !puzzle.supposeButton.disabled);
		puzzle.showSupposeView();
		assert(puzzle.suppose && !puzzle.proof && !puzzle.suppose.parent,
		       "Suppose navigation could not start a branch from an ordinary hint");
	} finally {
		puzzle.stopTimer();
	}
});

Deno.test("right and control presses toggle clues exactly once", function() {
	for (const control of [false, true]) {
		const puzzle = makePuzzle(2);
		const clue = new ColumnClue(puzzle);
		clue.display = new FakeElement();
		clue.active = true;
		clue.render();
		clue.rendered = true;
		puzzle.clues = [clue];
		const event = {
			button: control ? 0 : 2, ctrlKey: control,
			pointerType: "mouse", preventDefault() {},
		};
		for (const active of [false, true]) {
			clue.display.onpointerdown(event);
			assert(clue.active == active, "press did not toggle immediately");
			assert(!clue.display.classList.contains("clue-highlight-source"),
			       "dismissal flashed clue highlights");
			clue.display.onpointerup(event);
			clue.display.oncontextmenu(event);
			clue.display.onclick(event);
			assert(clue.active == active, "follow-up event toggled the clue again");
		}
	}
});

Deno.test("touch holds highlight clues without dismissing them", async function() {
	const puzzle = makePuzzle(2);
	const clue = new ColumnClue(puzzle);
	clue.display = new FakeElement();
	clue.active = true;
	clue.render();
	puzzle.clues = [clue];
	const event = {
		button: 0, pointerType: "touch", pointerId: 7, clientX: 100, clientY: 100,
		preventDefault() {},
	};
	clue.display.onpointerdown(event);
	assert(!clue.display.classList.contains("clue-highlight-source"),
	       "touch highlighted before the swipe grace period");
	await new Promise(resolve => setTimeout(resolve, 100));
	assert(clue.display.classList.contains("clue-highlight-source"),
	       "holding a clue did not highlight it");
	clue.display.oncontextmenu(event);
	assert(clue.active, "touch context menu dismissed the clue");
	clue.display.onpointerup(event);
	clue.display.onclick(event);
	assert(clue.active && !clue.display.classList.contains("clue-highlight-source"),
	       "touch release dismissed the clue or left highlights behind");
});

Deno.test("touch swipes slide a cover along either axis", async function() {
	const puzzle = makePuzzle(2);
	const clue = new ColumnClue(puzzle);
	clue.display = new FakeElement();
	clue.active = true;
	clue.render();
	clue.rendered = true;
	puzzle.clues = [clue];
	const display = clue.display;
	display.clientWidth = 100;
	display.clientHeight = 80;
	function event(x = 100, y = 100, pointerType = "touch") {
		return {
			button: 0, pointerType, pointerId: 7,
			clientX: x, clientY: y, preventDefault() {},
		};
	}
	function swipe(dx, dy = 0, options = {}) {
		const before = clue.active;
		display.onpointerdown(event(100, 100, options.pointerType));
		assert(clue.active == before &&
		       display.classList.contains("clue-highlight-source") == (options.pointerType == "mouse"),
		       "press did not distinguish immediate mouse and delayed touch highlighting");
		if (options.multi)
			display.onpointerdown({ ...event(), pointerId: 8, isPrimary: false });
		if (options.cancel)
			display.onpointercancel(event());
		if (options.lostCapture)
			display.onlostpointercapture();
		const release = event(100 + dx, 100 + dy, options.pointerType);
		display.onpointerup(release);
		const active = clue.active;
		display.onlostpointercapture();
		display.onclick(release);
		assert(clue.active == active &&
		       !display.classList.contains("clue-highlight-source"),
		       "follow-up events toggled dismissal or left highlights behind");
	}
	display.onpointerdown(event());
	display.onpointermove(event(115));
	assert(clue.active && !display.classList.contains("clue-highlight-source") &&
	       display.classList.contains("clue-swiping") &&
	       display.children.at(-1).className == "clue-swipe-cover" &&
	       display.children.at(-1).style.transform == "translateX(-85px)" &&
	       !display.children[0].style.transform,
	       "swipe did not slide a cover over the stationary symbols");
	display.onpointermove(event(145));
	display.onpointerup(event(105));
	assert(clue.active && !display.classList.contains("clue-swiping"),
	       "returning before release did not cancel dismissal");
	display.onpointerdown(event());
	display.onpointermove(event(145));
	display.onpointercancel();
	assert(clue.active && !display.classList.contains("clue-swiping") &&
	       !display.children.some(child => child.className == "clue-swipe-cover"),
	       "cancellation left a swipe preview behind");
	swipe(0);
	swipe(0);
	assert(clue.active, "taps dismissed the clue");
	swipe(15);
	assert(clue.active, "a small finger movement dismissed the clue");
	swipe(0, -40);
	assert(!clue.active, "upward swipe did not dismiss the clue");
	swipe(0, 40);
	assert(clue.active, "downward swipe did not restore the clue");
	swipe(40, 60);
	assert(!clue.active, "diagonal swipe did not use its dominant axis");
	swipe(-40, -60);
	assert(clue.active, "reverse diagonal swipe did not restore the clue");
	swipe(-40, 5);
	assert(!clue.active, "left swipe did not dismiss the clue");
	swipe(40, -5);
	assert(clue.active, "right swipe did not restore the clue");
	for (const options of [
		{ cancel: true }, { lostCapture: true }, { multi: true },
		{ pointerType: "mouse" },
	]) {
		swipe(60, 0, options);
		assert(clue.active, "cancelled gesture or mouse drag dismissed the clue");
	}
	await new Promise(resolve => setTimeout(resolve, 100));
	assert(!display.classList.contains("clue-highlight-source"),
	       "a released or cancelled touch left a highlight timer running");
	puzzle.proof = {};
	display.onpointerdown(event());
	display.onpointerup(event(160));
	assert(clue.active && !display.classList.contains("clue-highlight-source"),
	       "touch changed clues during a proof");
});

Deno.test("pressing a clue highlights clues with shared symbols", function() {
	const puzzle = makePuzzle(3);
	function column(top, bottom, column) {
		const clue = new ColumnClue(puzzle);
		clue.tRow = puzzle.rows[top];
		clue.bRow = puzzle.rows[bottom];
		clue.col = column;
		clue.display = new FakeElement();
		clue.active = true;
		return clue;
	}
	const selected = column(0, 1, 0);
	const related = column(0, 2, 0);
	const unrelated = column(1, 2, 1);
	puzzle.clues = [selected, related, unrelated];
	for (const clue of puzzle.clues)
		clue.render();

	let prevented = false;
	selected.display.onpointerdown({
		button: 0,
		preventDefault() { prevented = true; },
	});
	assert(prevented &&
	       selected.display.classList.contains("clue-highlight-source") &&
	       related.display.classList.contains("clue-highlight-related") &&
	       !unrelated.display.classList.contains("clue-highlight-related"),
	       "press did not distinguish related clues");
	selected.display.onpointerup({});
	selected.display.onlostpointercapture();
	assert(!selected.display.classList.contains("clue-highlight-source") &&
	       !related.display.classList.contains("clue-highlight-related") &&
	       !unrelated.display.classList.contains("clue-highlight-related"),
	       "releasing the pointer did not clear clue highlights");

	selected.display.onclick({ preventDefault() {} });
	assert(selected.active,
	       "the click following a press dismissed the clue");
	selected.display.onclick({ preventDefault() {} });
	assert(selected.active,
	       "repeated mouse clicks dismissed the clue");
});

Deno.test("losing clue pointer capture clears highlights", function() {
	const puzzle = makePuzzle(2);
	const clue = new ColumnClue(puzzle);
	clue.display = new FakeElement();
	clue.active = true;
	clue.render();
	puzzle.clues = [clue];
	clue.display.onpointerdown({
		button: 0, shiftKey: true, preventDefault() {},
	});
	assert(clue.display.classList.contains("clue-highlight-source"),
	       "press did not highlight the clue");
	clue.display.onlostpointercapture();
	assert(!clue.display.classList.contains("clue-highlight-source") && clue.active,
	       "losing capture left highlights behind or dismissed the clue");
});

Deno.test("pressing a filled slot highlights its clues", function() {
	const puzzle = makePuzzle(3);
	const slot = puzzle.rows[0].slots[0];
	function column(top, bottom, column) {
		const clue = new ColumnClue(puzzle);
		clue.tRow = puzzle.rows[top];
		clue.bRow = puzzle.rows[bottom];
		clue.col = column;
		clue.display = new FakeElement();
		clue.active = true;
		return clue;
	}
	const related = column(0, 1, 0);
	const unrelated = column(1, 2, 1);
	puzzle.clues = [related, unrelated];
	for (const clue of puzzle.clues)
		clue.render();
	slot.displaySingle();

	slot.singleElem.listeners.pointerdown({ button: 0 });
	assert(slot.singleElem.classList.contains("clue-highlight-source") &&
	       related.display.classList.contains("clue-highlight-related") &&
	       !unrelated.display.classList.contains("clue-highlight-related"),
	       "filled slot did not highlight its related clues");
	slot.singleElem.listeners.pointerup({});
	assert(!slot.singleElem.classList.contains("clue-highlight-source") &&
	       !related.display.classList.contains("clue-highlight-related") &&
	       !unrelated.display.classList.contains("clue-highlight-related"),
	       "filled-slot highlights survived pointer release");

	slot.displayPossible();
	slot.singleElem.listeners.pointerdown({ button: 0 });
	assert(!related.display.classList.contains("clue-highlight-related"),
	       "an unresolved slot highlighted clues");

	const event = {
		button: 0,
		currentTarget: slot.possibilityElems[slot.value],
	};
	slot.possibilityElems[slot.value].listeners.pointerdown(event);
	assert(slot.single, "the possibility press did not fill its slot");
	assert(!related.display.classList.contains("clue-highlight-related"),
	       "a newly filled slot flashed its clue highlights");
});

Deno.test("help pages use stationary folios and switch through hints", function() {
	const puzzle = makePuzzle(1);
	const rules = puzzle.help.querySelector(".help-page-rules");
	const clues = puzzle.help.querySelector(".help-page-clues");
	const controls = puzzle.help.querySelector(".help-page-controls");
	const cluesPrevious = puzzle.helpFolios[1].querySelector(".help-page-previous");
	const controlsPrevious = puzzle.helpFolios[2].querySelector(".help-page-previous");
	assert(puzzle.help.querySelector(".help-navigation").children.length == 4 &&
	       puzzle.helpPages.every(page => !page.querySelectorAll(".help-folio").length),
	       "folios were not kept outside the scrolling pages");

	puzzle.showHelpPage(0);
	assert(!rules.inert && clues.inert && controls.inert,
	       "rules were not the only visible first page");

	puzzle.turnHelpPage(1);
	assert(rules.inert && !clues.inert && controls.inert,
	       "clues were not the only visible second page");
	assert(cluesPrevious.focused,
	       "page turn did not preserve keyboard focus");

	puzzle.turnHelpPage(1);
	assert(rules.inert && clues.inert && !controls.inert,
	       "controls were not the only visible third page");
	assert(controlsPrevious.focused,
	       "second page turn did not preserve keyboard focus");
	puzzle.turnHelpPage(1);
	const hints = puzzle.help.querySelector(".help-page-hints");
	assert(!hints.inert && controls.inert &&
	       !puzzle.helpFolios[3].hidden && puzzle.helpFolios[2].hidden &&
	       puzzle.helpFolios[3].querySelector(".help-page-number").textContent == "Leaf IV of IV" &&
	       puzzle.helpFolios[2].querySelector(".help-page-next").textContent == "Hints and Proofs ›",
	       "fourth leaf or generated navigation is wrong");
	puzzle.helpFolios[3].querySelector(".help-page-previous").onclick();
	assert(!controls.inert && hints.inert, "generated button did not turn the page");
});

Deno.test("help scrolling keeps page navigation and accessibility in sync", function() {
	const puzzle = makePuzzle(1);
	puzzle.help.hidden = false;
	const viewport = puzzle.helpViewport;
	viewport.clientWidth = 400;
	puzzle.showHelpPage(0);
	viewport.scrollLeft = 790;
	viewport.listeners.scroll();
	assert(puzzle.helpPage == 2 && viewport.scrollLeft == 790,
	       "scrolling did not select the nearest leaf without moving it");
	for (const [index, page] of puzzle.helpPages.entries()) {
		assert(page.inert == (index != 2) &&
		       page.attributes["aria-hidden"] == String(index != 2),
		       "offscreen pages remained accessible");
	}
	puzzle.turnHelpPage(-1);
	assert(puzzle.helpPage == 1 && viewport.scrollLeft == 400,
	       "button navigation did not follow the swiped page");
	viewport.clientWidth = 0;
	viewport.listeners.scroll();
	assert(puzzle.helpPage == 1, "a collapsed viewport lost the current page");
});

Deno.test("arrow keys navigate help without escaping the visible dialog", function() {
	const puzzle = makePuzzle(1);
	puzzle.help.hidden = false;
	puzzle.paused = true;
	document.modals = [puzzle.help];
	let prevented = 0;
	const press = (key, extra = {}) => document.listeners.keydown({
		key, preventDefault() { prevented++; }, ...extra,
	});
	try {
		press("ArrowLeft");
		assert(puzzle.helpPage == 0, "left arrow escaped the first leaf");
		press("ArrowRight");
		assert(puzzle.helpPage == 1 &&
		       puzzle.helpViewport.focused,
		       "right arrow did not turn the leaf and move focus");
		press("ArrowLeft");
		assert(puzzle.helpPage == 0, "left arrow did not turn back");
		for (const modifier of ["shiftKey", "ctrlKey", "altKey", "metaKey"])
			press("ArrowRight", { [modifier]: true });
		for (const target of [
			{ tagName: "INPUT", type: "text" },
			{ tagName: "SELECT" }, { tagName: "TEXTAREA" },
			{ isContentEditable: true },
		])
			press("ArrowRight", { target });
		assert(puzzle.helpPage == 0 && prevented == 3,
		       "navigation consumed a modified key or an editing key");
		puzzle.showHelpPage(puzzle.helpPages.length - 1);
		press("ArrowRight");
		assert(puzzle.helpPage == puzzle.helpPages.length - 1,
		       "right arrow escaped the last leaf");
		puzzle.about.hidden = false;
		document.modals.push(puzzle.about);
		puzzle.proof = {};
		puzzle.paused = false;
		puzzle.moveProof = () => { throw new Error("moved a covered proof"); };
		press("ArrowLeft");
		assert(puzzle.helpPage == puzzle.helpPages.length - 1 && prevented == 4,
		       "another dialog allowed navigation of the help behind it");
	} finally {
		document.modals = [];
	}
});

Deno.test("Help page turns retarget an ongoing smooth scroll", function() {
	const puzzle = makePuzzle(1);
	puzzle.help.hidden = false;
	const viewport = puzzle.helpViewport;
	viewport.clientWidth = 400;
	const scrolls = [];
	viewport.scrollTo = options => scrolls.push(options);
	globalThis.matchMedia = () => ({ matches: false });
	try {
		puzzle.showHelpPage(0);
		puzzle.turnHelpPage(1);
		assert(puzzle.helpPage == 1 && scrolls[0].behavior == "smooth",
		       "single help turn did not animate");
		viewport.scrollLeft = 100;
		viewport.listeners.scroll();
		assert(puzzle.helpPage == 1, "animation replaced the intended help page");
		puzzle.turnHelpPage(1);
		assert(puzzle.helpPage == 2 && viewport.scrollLeft == 100 &&
		       puzzle.helpScroll.target == 800 && scrolls.length == 2 &&
		       scrolls[1].left == 800 && scrolls[1].behavior == "smooth",
		       "second help turn did not retarget the animation");
		viewport.listeners.scroll();
		assert(puzzle.helpPage == 2, "intermediate scrolling replaced the destination");
		puzzle.turnHelpPage(-1);
		assert(puzzle.helpPage == 1 && scrolls[2].left == 400 &&
		       scrolls[2].behavior == "smooth", "reverse turn did not retarget smoothly");
		viewport.scrollLeft = 400;
		viewport.listeners.scroll();
		assert(puzzle.helpScroll.target === null, "arrival retained the pending destination");
		globalThis.matchMedia = () => ({ matches: true });
		puzzle.turnHelpPage(-1);
		assert(viewport.scrollLeft == 0 && scrolls.length == 3,
		       "reduced motion animated a help turn");
		globalThis.matchMedia = () => ({ matches: false });
		puzzle.turnHelpPage(1);
		viewport.listeners.pointerdown();
		viewport.scrollLeft = 800;
		viewport.listeners.scroll();
		assert(puzzle.helpPage == 2 && puzzle.helpScroll.target === null,
		       "direct manipulation did not take over from the pending turn");
	} finally {
		delete globalThis.matchMedia;
	}
});

Deno.test("modifiers preserve the choice of placement or discard", function() {
	const puzzle = makePuzzle(1);
	try {
		for (const modifier of ["shiftKey", "altKey"]) {
			for (const action of ["place", "remove"]) {
				selectTileAction(puzzle, action);
				assert(puzzle.tileActionForPointer({ [modifier]: true }, false) === action);
				assert(puzzle.tileActionForPointer({ [modifier]: true }, true) === "remove");
			}
		}
	} finally {
		puzzle.stopTimer();
	}
});

Deno.test("Shift tile gestures start nested suppositions without committing moves", function() {
	for (const input of ["mouse", "coarse", "expanded", "tray"]) {
		const puzzle = makePuzzle(6, false, Logos.defaultSymbols);
		puzzle.newGame(0);
		puzzle.coarsePointer = input === "coarse";
		puzzle.expandTileChoices = input === "tray" || input === "expanded";
		selectTileAction(puzzle, "place");
		const before = JSON.stringify(puzzle.positionSnapshot());
		try {
			for (const [row, gesture] of ["click", "right-click", "control-click"].entries()) {
				const slot = puzzle.rows[row].slots.find(slot => !slot.single);
				const discard = gesture !== "click";
				const value = discard ? (slot.value + 1) % 6 : slot.value;
				const parent = puzzle.suppose;
				if (input === "tray") puzzle.openSlotTray(slot);
				const tile = input === "tray" ? puzzle.slotTrayTiles[value] : slot.possibilityElems[value];
				const event = { shiftKey: true, ctrlKey: gesture === "control-click",
					button: gesture === "right-click" ? 2 : 0,
					pointerType: "mouse", currentTarget: tile, preventDefault() {} };
				tile.listeners.pointerdown(event);
				if (gesture !== "right-click") {
					tile.listeners.click(event);
					if (input === "expanded") slot.elem.listeners.click(event);
				}
				if (discard) tile.listeners.contextmenu(event);
				assert(puzzle.suppose && puzzle.suppose !== parent, input + " " + gesture + " did not fork");
				assert(puzzle.suppose.parent === parent);
				assert(puzzle.suppose.assumption.row === row &&
				       puzzle.suppose.assumption.symbol === value &&
				       puzzle.suppose.assumption.discard === discard);
				assert(puzzle.suppose.history.length === 2, "one gesture applied more than one move");
				assert(JSON.stringify(puzzle.positionSnapshot()) === before);
				assert(!puzzle.expandedSlot);
			}
		} finally {
			puzzle.stopTimer();
		}
	}
});

Deno.test("blocked Shift gestures never fall back to committed moves", function() {
	const puzzle = makePuzzle(6, false, Logos.defaultSymbols);
	puzzle.newGame(0);
	const slot = puzzle.rows[0].slots[0];
	const before = JSON.stringify(puzzle.positionSnapshot());
	try {
		for (const [key, value] of [["paused", true], ["gameOver", true],
		     ["pendingSeed", 1], ["proof", {}], ["supposeReplay", {}],
		     ["actionController", { joinRequest: "pending" }]]) {
			const old = puzzle[key];
			puzzle[key] = value;
			puzzle.requestPointerTileAction(slot, slot.value, { shiftKey: true });
			assert(!puzzle.suppose, key + " allowed entry");
			assert(JSON.stringify(puzzle.positionSnapshot()) === before);
			puzzle[key] = old;
		}
		puzzle.enterSuppose();
		const empty = puzzle.suppose;
		puzzle.requestPointerTileAction(slot, slot.value, { shiftKey: true });
		assert(puzzle.suppose === empty && empty.assumption, "did not fill the empty branch");
		empty.pending = true;
		const next = puzzle.rows[1].slots[0];
		puzzle.requestPointerTileAction(next, next.value, { shiftKey: true });
		assert(puzzle.suppose === empty && empty.history.length === 2);
		assert(JSON.stringify(puzzle.positionSnapshot()) === before);
	} finally {
		puzzle.stopTimer();
	}
});
