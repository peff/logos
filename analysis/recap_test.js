import { assert, Logos, makePuzzle } from "../tests/helpers.js";
import { moments, recap } from "./recap.js";

function currentStep(puzzle) {
	return puzzle.proof.steps[puzzle.proof.position - 1];
}

function openHighlights(puzzle) {
	puzzle.postGameRecaps = true;
	puzzle.prepareRecap();
	puzzle.showHighlights();
	return puzzle.highlightsMenu.querySelector(".recap-moments");
}

function play(puzzle, moves) {
	for (const move of moves.trim().split(/\s+/)) {
		const [, tile, action, column] = move.match(/^(.+)([!@])([1-6])$/);
		const row = Logos.defaultSymbols.findIndex(symbols => symbols.includes(tile));
		puzzle.requestTileAction(puzzle.rows[row].slots[column - 1],
			Logos.defaultSymbols[row].indexOf(tile), action === "!" ? "remove" : "place");
	}
}

Deno.test("an either-way hint inside Suppose starts each case on the same board", function() {
	const puzzle = makePuzzle(6, true, Logos.defaultSymbols);
	puzzle.finishRun = () => {};
	puzzle.newGame(0xa54643f4, false, false, true);
	try {
		play(puzzle, `
			V!6 V!1 3!1 3!6 ⚀!6 IV!1 ○!1 ○!6 x!6 x!1 B!6 B!1 F!6 F!1
			2!1 C!6 ◇!1 √!6 1!6 1!1 −!6 −!1
		`);
		puzzle.enterSuppose();
		play(puzzle, `
			÷@6 ○@5 ⚄@4 x@5 1@4 ⚃@3 V!4 V!5 F!5 III!2 III!3 B!4 B!5 3!5 II!5 II!6
			△!6 □!6 4!6 □!2 5@3 V@2 B@2 √!1 +!2 =!2 −!3 √!3
		`);
		puzzle.backOutSuppose();
		for (const row of puzzle.rows)
			for (const slot of row.slots)
				if (!slot.single)
					puzzle.requestTileAction(slot, slot.value, "place");
		const history = JSON.stringify(puzzle.moveHistorySnapshot());
		openHighlights(puzzle);
		const { initial, steps } = puzzle.recap;
		const index = steps.findIndex(s => s.heading === "Move 23.28");
		assert(index >= 0);
		puzzle.openRecap(initial, steps, index + 1);
		const origin = currentStep(puzzle);
		assert(puzzle.explainButton.title === "Explain discard");
		puzzle.showHintView();
		const step = () => currentStep(puzzle);
		assert(step().domains[5][5] === 2);
		puzzle.moveProof(1);
		assert(step().chalkSelections.length === 1 && step().domains[5][1] === 2);
		assert(step().domains[5][5] & 4);
		puzzle.moveProof(1);
		assert(step().domains[4][2] === 4 && step().clues[0] === origin.clues[0]);
		puzzle.moveProof(1);
		assert(step().domains[5][4] === 4 && step().clues[0] === origin.clues[1]);
		puzzle.moveProof(1);
		assert(!step().chalkBase && step().domains[5][5] === 10);
		assert(step().domains[5][1] === 10 && step().domains[5][4] === 13);
		assert(puzzle.proofControls.querySelector(".proof-next").disabled);
		puzzle.showMoves();
		assert(step() === origin && JSON.stringify(puzzle.moveHistorySnapshot()) === history);
	} finally {
		puzzle.stopTimer();
	}
});

Deno.test("recap finds a common consequence and a missed placement after backing out", function() {
	const puzzle = makePuzzle(6, true, Logos.defaultSymbols);
	puzzle.finishRun = () => {};
	puzzle.newGame(0xa54643f4, false, false, true);
	try {
		play(puzzle, `
			V!6 V!1 3!1 3!6 ⚀!6 IV!1 ○!1 ○!6 x!6 x!1 B!6 B!1 F!6 F!1
			2!1 C!6 ◇!1 √!6 1!6 1!1 −!6 −!1 ÷!6 V@5 −!4 x!4 ÷!4 √!4
			+!5 =!5 =!3 +!3 =!2 +!2 =!1 +!1 3@5 B@5 II!3 F@4 III@3 II!2
			II!1 △!6 △!4 △!2 △!1 □!5 □!3 □!2 □!1 −!2 4!1 4!3 ⚃!6 ○!4
			▽!5 ▽!4 ○!5 ÷!5 x!5 √!2 ⚃!2 ⚃!3 5!2 5!3 1!4 5!6 ⚃!5 √!5
			C!2 ⚂!3 ⚂!1 ⚂!5 ⚂!6 ⚁!6 ⚁!4 4!2 ⚄!2 ⚄!5 ⚄!6
		`);
		puzzle.enterSuppose();
		play(puzzle, "5@1 ⚃@1 1@2 x@3 ○@3 ⚄@4 =!4 E@6 □@6");
		puzzle.backOutSuppose();
		play(puzzle, "=!4 E@6 □@6 4@4");
		const history = puzzle.moveHistorySnapshot();
		const report = recap(history);
		const { candidates } = report;
		const find = kind => candidates.find(c => c.kind === kind);
		assert(find("either way").move === 24 && find("either way").detail.includes("+@6 or =@6"));
		assert(find("available earlier").move === 82 && find("available earlier").detail.includes("after #40"));

		// Repeating the last three tentative moves on the main board
		// does not make the abandoned assumption a clever move.
		const selected = moments(report, undefined, 6);
		assert(selected.length === 4);
		assert(selected[0].start === 13 && selected[0].end === 14);
		assert(selected[0].combined.rounds === Infinity && selected[0].text.includes("between III and V"));
		assert(selected[1].start === 24 && selected[1].end === 24);
		assert(selected[1].text === "Whether + or = goes in column 6, V must go in column 5.");
		assert(selected[2].start === 62 && selected[2].text.includes("○ and x"));
		assert(selected[3].start === 82 && selected[3].end === 82);
		assert(selected[3].kind === "available earlier");
		assert(selected[3].text === "Discarding = from column 4 was already possible after move 40.");

		// The panel is experimental and only available once actually solved.
		puzzle.postGameRecaps = true;
		puzzle.prepareRecap();
		assert(puzzle.recapSummary.hidden);
		play(puzzle, "1@2 ⚃@1 x@3 ○@3 ⚄@4 C@1 ▽!1 A@2 2!3 IV!2 VI!1 ⚁@3 IV!4");
		assert(puzzle.gameOver);
		const solved = JSON.stringify(puzzle.moveHistorySnapshot());
		assert(!puzzle.recapSummary.hidden && !puzzle.movesButton.hidden);
		puzzle.showHighlights();
		const panel = puzzle.highlightsMenu;
		const skulls = Logos.extremeSkulls(puzzle.extremeDifficulty());
		assert(puzzle.recapSummary.querySelector(".summary-title").innerHTML === "<span>Extreme</span> " + skulls);
		assert(panel.querySelector(".recap-details").innerHTML === "Extreme " + skulls + " · a54643f4");
		const list = panel.querySelector(".recap-moments");
		const buttons = list.querySelectorAll(".detail");
		assert(!panel.hidden && buttons.length === 4);
		const headings = list.querySelectorAll(".kind");
		assert(headings.length === 2 && headings[0].textContent === "Clever moves");
		assert(headings[1].textContent === "Missed chance");
		assert(list.children[0].querySelectorAll(".detail").length === 3);
		buttons[0].onclick();
		assert(puzzle.proof.position === 13);
		for (const step of puzzle.proof.steps.slice(12, 14)) {
			assert(step.clues.length === 2);
			assert(Logos.proofMessageText(puzzle, step.message).includes("between III and V"));
		}
		puzzle.closeProof();
		buttons[1].onclick();
		const heading = puzzle.proofControls.querySelector(".proof-position");
		assert(heading.textContent === "Clever move · 24");
		assert(currentStep(puzzle).clues.length === 1);
		assert(Logos.proofMessageText(puzzle, currentStep(puzzle).message) === selected[1].text);
		puzzle.showHintView();
		const branch = puzzle.proof.steps.slice(puzzle.proof.position - 1);
		assert(branch.length === 5 && branch[0].symbol === 0 && branch[2].symbol === 4);
		assert(branch[1].domains[2][4] === 16 && branch[3].domains[2][4] === 16);
		assert(!branch[4].chalkBase && branch[4].domains[2][4] === 16);
		assert(branch[4].domains[5][0] === 63 && branch[4].domains[5][4] === 63);
		puzzle.moveProof(-1);
		assert(heading.textContent === "Clever move · 24");
		puzzle.moveProof(-1);
		assert(currentStep(puzzle).category !== "Clever move");
		puzzle.closeProof();
		buttons[3].onclick();
		assert(puzzle.analysis.hidden && heading.textContent === "Missed chance · 82");
		assert(puzzle.proof.steps.every(s => !s.heading.startsWith("Move 82.")));
		assert(currentStep(puzzle).event.action === "remove");
		assert(Logos.proofMessageText(puzzle, currentStep(puzzle).message) ===
			"Discard = from column 4. This was already possible after move 40.");
		const jump = () => puzzle.proofControls.querySelector(".proof-deduction").querySelector(".recap-jump");
		assert(jump().textContent === "move 40");
		const delayed = currentStep(puzzle);
		const explainDiscard = () => {
			const origin = currentStep(puzzle);
			assert(puzzle.explainButton.title === "Explain discard");
			puzzle.showHintView();
			const hint = currentStep(puzzle);
			assert(hint.clock === delayed.earlier.event);
			assert(hint.domains[5][4] === 32 && hint.clues[0] === delayed.earlier.clue);
			assert(puzzle.proofControls.querySelector(".proof-next").disabled);
			puzzle.showMoves();
			assert(currentStep(puzzle) === origin);
		};
		explainDiscard();
		jump().onclick();
		explainDiscard();
		assert(currentStep(puzzle).heading === "Move 40");
		assert(currentStep(puzzle).event === delayed.earlier.event);
		assert(delayed.earlier.clue.display.classList.contains("proof-current"));
		assert(Logos.proofMessageText(puzzle, currentStep(puzzle).message) === "Place F in column 4.");
		assert(jump().textContent === "move 82");
		// The note belongs to move 40 even when arriving via the arrows.
		puzzle.moveProof(-1);
		puzzle.moveProof(1);
		assert(jump().textContent === "move 82");
		assert(delayed.earlier.clue.display.classList.contains("proof-current"));
		const time = puzzle.timerText.textContent;
		puzzle.showHighlights();
		assert(!puzzle.recapSummary.hidden && puzzle.proofControls.hidden);
		assert(puzzle.movesButton.title === "Resume viewing moves");
		puzzle.moveProof(1);
		assert(currentStep(puzzle).heading === "Move 40");
		assert(delayed.earlier.clue.display.classList.contains("proof-current"));
		assert(puzzle.timerText.textContent === time);
		assert(puzzle.rows.some(row => row.slots.some(slot => !slot.possibleElem.hidden)));
		puzzle.showMoves();
		assert(puzzle.recapSummary.hidden && !puzzle.proofControls.hidden);
		assert(currentStep(puzzle).heading === "Move 40");
		jump().onclick();
		assert(currentStep(puzzle) === delayed);
		puzzle.moveProof(1);
		assert(heading.textContent === "Recap · Move 83");
		puzzle.moveProof(-1);
		jump().onclick();
		puzzle.moveProof(1);
		assert(heading.textContent === "Recap · Move 41");
		puzzle.closeProof();
		assert(!puzzle.recapSummary.hidden && !puzzle.pendingProof);
		puzzle.showMoves();
		assert(currentStep(puzzle).heading === "Move 41");
		puzzle.showMoves();
		assert(puzzle.proof.position === 1);
		puzzle.showHighlights();
		puzzle.showHighlights();
		assert(panel.open);
		puzzle.closeHighlights();
		assert(!panel.open);
		assert(puzzle.proof.position === 1 && !puzzle.recapSummary.hidden);
		puzzle.showMoves();
		assert(heading.textContent === "Recap · Move 1");
		puzzle.moveProof(-1);
		assert(heading.textContent === "Recap · Start");
		assert(puzzle.proof.position === 0 && !puzzle.rows[0].slots[0].possibleElem.hidden);
		puzzle.closeProof();
		assert(puzzle.rows.every(row => row.slots.every(slot => !slot.singleElem.hidden)));
		assert(JSON.stringify(puzzle.moveHistorySnapshot()) === solved);
		puzzle.actionController = {};
		puzzle.updateGameTools();
		assert(puzzle.movesButton.hidden && puzzle.recapSummary.hidden);
		puzzle.actionController = null;
	} finally {
		puzzle.stopTimer();
		puzzle.say("");
	}
});

Deno.test("recap folds applied sub-lemmas into the parent branch", async function() {
	const puzzle = makePuzzle(6, false, Logos.defaultSymbols);
	puzzle.newGame(0);
	try {
		puzzle.enterSuppose();
		const first = puzzle.rows[0].slots[0], second = puzzle.rows[1].slots[0];
		puzzle.requestTileAction(first, first.value, "place");
		puzzle.enterSuppose();
		puzzle.requestTileAction(second, second.value, "place");
		puzzle.moveSuppose(-1);
		puzzle.moveSuppose(1);
		await puzzle.acceptSuppose();
		puzzle.backOutSuppose();
		const history = puzzle.moveHistorySnapshot();
		assert(!puzzle.recapSteps(history).length);
		// A selected move keeps the enclosing branches, but navigating
		// back and forward over that move adds no replay steps.
		const inner = history.events.find(e => e.type === "suppose-move" && e.depth === 2);
		const steps = puzzle.recapSteps(history, null, [{ moves: [inner] }]);
		assert(steps.map(s => s.heading).join(",") === "Move 1.1,Move 1.1.1,Apply moves,Main board");
		assert(steps.at(-1).message === "Back out to the main board.");
		const { candidates } = recap(puzzle.moveHistorySnapshot());
		assert(candidates.some(c => c.detail.includes("depth 1, 2 steps, left")));
		assert(candidates.some(c => c.detail.includes("depth 2, 1 step, applied")));
	} finally {
		puzzle.stopTimer();
		puzzle.say("");
	}
});

Deno.test("recap trims rewound moves unless they explain a selected moment", async function() {
	const puzzle = makePuzzle(6, false, Logos.defaultSymbols);
	puzzle.newGame(0);
	try {
		const place = row => {
			const slot = puzzle.rows[row].slots[0];
			puzzle.requestTileAction(slot, slot.value, "place");
		};
		puzzle.enterSuppose();
		place(0);
		place(1);
		puzzle.moveSuppose(-1);
		place(4);
		await puzzle.acceptSuppose();
		const history = puzzle.moveHistorySnapshot();
		const steps = puzzle.recapSteps(history);
		assert(steps.map(s => s.heading).join(",") === "Move 1.1,Move 1.2,Apply moves");
		assert(steps[1].row === 4 && steps[2].message === "Applied 2 moves to the main board.");
		const undone = history.events.find(e => e.type === "suppose-move" && e.row === 1);
		const { states } = recap(history);
		assert(states[2] === steps[1].event && !states.includes(undone));
		const full = puzzle.recapSteps(history, null, [{ moves: [undone] }]);
		assert(full[1].event === undone && full[2].event.type === "suppose-rewind");
		assert(full[3].event === steps[1].event);
	} finally {
		puzzle.stopTimer();
		puzzle.say("");
	}
});

Deno.test("recap names one automatic placement after a discard", function() {
	const puzzle = makePuzzle(6, false, Logos.defaultSymbols);
	puzzle.newGame(0);
	try {
		const last = () => Logos.proofMessageText(puzzle,
			puzzle.recapSteps(puzzle.moveHistorySnapshot()).at(-1).message);
		play(puzzle, "2!1 2!2 2!3 2!4");
		assert(last() === "Discard 2 from column 4.");
		play(puzzle, "2!5");
		assert(last() === "Discard 2 from column 5, placing it in column 6.");

		// Both C and D fall into place. Mention only C.
		play(puzzle, "A@1 E@2 B@3 F@4 C!5");
		assert(last() === "Discard C from column 5, placing it in column 6.");

		puzzle.enterSuppose();
		play(puzzle, "⚀!1 ⚁!1 ⚂!1 ⚃!1 ⚅!1");
		assert(last() === "Discard ⚅ from column 1, placing ⚄.");
	} finally {
		puzzle.stopTimer();
		puzzle.say("");
	}
});

Deno.test("recap shows Reject on the resulting move in the parent board", function() {
	const puzzle = makePuzzle(6, false, Logos.defaultSymbols);
	puzzle.newGame(0);
	try {
		const first = puzzle.rows[0].slots[0], second = puzzle.rows[1].slots[0];
		const wrong = (first.value + 1) % 6;
		puzzle.enterSuppose();
		puzzle.requestTileAction(first, wrong, "place");
		puzzle.enterSuppose();
		puzzle.requestTileAction(second, second.value, "remove");
		puzzle.rejectSuppose();
		puzzle.rejectSuppose();

		const history = puzzle.moveHistorySnapshot();
		const steps = puzzle.recapSteps(history);
		assert(steps.map(s => s.heading).join(",") === "Move 1.1,Move 1.1.1,Move 1.2,Move 1");
		const [, , place, discard] = steps;
		assert(place.event.type === "suppose-move" && place.message.startsWith("Reject assumption. Place "));
		assert(discard.event === history.events.at(-1) && discard.message.startsWith("Reject assumption. Discard "));
		assert(discard.domains === discard.event.domains && discard.placements === discard.event.placements);
		puzzle.renderProofDomains(place.domains, place.placements, place);
		assert(second.singleElem.classList.contains("proof-change"));
		puzzle.renderProofDomains(discard.domains, discard.placements, discard);
		assert(second.singleElem.hidden);
		assert(first.possibilityElems[wrong].className.includes("proof-change"));
	} finally {
		puzzle.stopTimer();
		puzzle.say("");
	}
});

Deno.test("recap shows a mistaken rejection without advancing the move number", function() {
	const puzzle = makePuzzle(6, false, Logos.defaultSymbols);
	puzzle.newGame(0);
	puzzle.applyPracticeMode(true);
	try {
		const slot = puzzle.rows[0].slots[0];
		puzzle.enterSuppose();
		puzzle.requestTileAction(slot, slot.value, "place");
		puzzle.rejectSuppose();
		puzzle.requestTileAction(slot, slot.value, "place");
		const history = puzzle.moveHistorySnapshot();
		const [, reject, next] = puzzle.recapSteps(history);
		assert(reject.failure.action === "remove" && reject.clock === reject.failure);
		assert(JSON.stringify(reject.domains) === JSON.stringify(history.initial.domains));
		assert(next.heading === "Move 1");
	} finally {
		puzzle.stopTimer();
		puzzle.say("");
	}
});

Deno.test("recap shows nested decisions once and commits their result at Apply", async function() {
	const puzzle = makePuzzle(6, false, Logos.defaultSymbols);
	puzzle.newGame(0);
	try {
		const place = row => {
			const slot = puzzle.rows[row].slots[0];
			puzzle.requestTileAction(slot, slot.value, "place");
		};
		puzzle.enterSuppose();
		place(4);
		puzzle.enterSuppose();
		place(1);
		await puzzle.acceptSuppose();
		await puzzle.acceptSuppose();
		place(0);
		const history = puzzle.moveHistorySnapshot();
		const applied = history.events.filter(e => e.replay);
		assert(applied.length === 2);
		const steps = puzzle.recapSteps(history);
		assert(steps.map(s => s.heading).join(",") ===
			"Move 1.1,Move 1.1.1,Apply moves,Move 3");
		const apply = steps[2];
		assert(apply.message === "Applied 2 moves to the main board.");
		assert(apply.clock === applied[1] && apply.domains === applied[1].domains &&
			apply.placements === applied[1].placements);
	} finally {
		puzzle.stopTimer();
		puzzle.say("");
	}
});

Deno.test("an intervening move separates consecutive groups of Applies", async function() {
	const puzzle = makePuzzle(6, false, Logos.defaultSymbols);
	puzzle.newGame(0);
	try {
		for (const row of [0, 1, 4]) {
			puzzle.enterSuppose();
			const slot = puzzle.rows[row].slots[0];
			puzzle.requestTileAction(slot, slot.value, "place");
		}
		await puzzle.acceptSuppose();
		await puzzle.acceptSuppose();
		const slot = puzzle.rows[3].slots[0];
		puzzle.requestTileAction(slot, slot.value, "place");
		await puzzle.acceptSuppose();
		const steps = puzzle.recapSteps(puzzle.moveHistorySnapshot());
		assert(steps.map(s => s.heading).join(",") ===
			"Move 1.1,Move 1.1.1,Move 1.1.1.1,Apply moves,Move 1.4,Apply moves");
		assert(steps[3].message === "Applied moves to the outer supposition.");
		assert(steps[5].message === "Applied 4 moves to the main board.");
	} finally {
		puzzle.stopTimer();
		puzzle.say("");
	}
});

Deno.test("post-game recaps are opt-in and wait for the true end of a solo game", async function() {
	localStorage.removeItem("postGameRecaps");
	localStorage.removeItem("analysisUnlocked");
	const puzzle = makePuzzle(6, true, Logos.defaultSymbols);
	puzzle.finishRun = () => {};
	puzzle.newGame(0);
	try {
		puzzle.continueAfterLoss = true;
		puzzle.toggleOptions();
		puzzle.showAnalysis();
		assert(!puzzle.analysis.querySelector("#post-game-recaps").checked);
		await puzzle.setPostGameRecaps(true);
		puzzle.closeAnalysis();
		assert(localStorage.getItem("postGameRecaps") === "true");
		const slot = puzzle.rows[0].slots[0];
		puzzle.requestTileAction(slot, (slot.value + 1) % 6, "place");
		assert(puzzle.continuedFromLoss && !puzzle.recap && puzzle.movesButton.hidden);
		for (const row of puzzle.rows)
			for (const slot of row.slots)
				if (!slot.single)
					puzzle.requestTileAction(slot, slot.value, "place");
		assert(puzzle.gameOver && !puzzle.recapSummary.hidden && !puzzle.recap.loss);
		assert(puzzle.recapSummary.querySelector(".summary-title").innerHTML === "<span>" + puzzle.difficultyLabel() + "</span>");
		assert(puzzle.recap.steps.at(-1).event.type === "move");
		assert(puzzle.recapDifficulty.disabled);
		puzzle.toggleOptions();
		for (let i = 0; i < 3; i++)
			puzzle.openAnalysis();
		assert(puzzle.analysis.open);
		puzzle.closeAnalysis();
		assert(!puzzle.recapDifficulty.disabled);
		puzzle.showAnalysis(puzzle.recapDifficulty);
		assert(puzzle.analysis.open && puzzle.options.hidden);
		puzzle.closeAnalysis();
		assert(puzzle.recapDifficulty.focused && !puzzle.paused);
		puzzle.showMoves();
		puzzle.toggleOptions();
		puzzle.showAnalysis();
		assert(puzzle.analysis.querySelector("#post-game-recaps").checked);
		puzzle.setPostGameRecaps(false);
		assert(!puzzle.proof && !puzzle.recap && puzzle.movesButton.hidden);
		assert(localStorage.getItem("postGameRecaps") === "false");
		await puzzle.setPostGameRecaps(true);
		puzzle.closeAnalysis();
		assert(!puzzle.recapSummary.hidden);
		puzzle.newGame(1);
		assert(!puzzle.recap && puzzle.movesButton.hidden && puzzle.highlightsButton.hidden);
	} finally {
		localStorage.removeItem("postGameRecaps");
		localStorage.removeItem("analysisUnlocked");
		puzzle.stopTimer();
		puzzle.say("");
	}
});

Deno.test("loading the recap tools cannot bring a finished game into the next puzzle", async function() {
	const puzzle = makePuzzle(6, true, Logos.defaultSymbols);
	const engine = globalThis.LogosRecap;
	puzzle.finishRun = () => {};
	try {
		puzzle.newGame(0);
		puzzle.continueAfterLoss = false;
		const slot = puzzle.rows[0].slots[0];
		puzzle.requestTileAction(slot, slot.value, "remove");
		puzzle.postGameRecaps = true;
		globalThis.LogosRecap = undefined;
		let loaded;
		puzzle.loadRecapScripts = () => new Promise(resolve => { loaded = resolve; });
		const preparing = puzzle.prepareRecap();
		puzzle.newGame(1);
		globalThis.LogosRecap = engine;
		loaded();
		await preparing;
		assert(!puzzle.recap && !puzzle.gameOver && puzzle.recapSummary.hidden);
	} finally {
		globalThis.LogosRecap = engine;
		puzzle.stopTimer();
		puzzle.say("");
	}
});

Deno.test("a first-click loss ends the replay and leaves Explain mistake available", function() {
	for (const action of ["place", "remove"]) {
		const puzzle = makePuzzle(6, true, Logos.defaultSymbols);
		puzzle.finishRun = () => {};
		puzzle.newGame(0);
		puzzle.continueAfterLoss = false;
		try {
			const slot = puzzle.rows[0].slots[0];
			const symbol = action === "place" ? (slot.value + 1) % 6 : slot.value;
			const tile = slot.possibilityElems[symbol];
			puzzle.requestTileAction(slot, symbol, action);
			const history = JSON.stringify(puzzle.moveHistorySnapshot());
			assert(puzzle.gameOver && !slot.single);
			assert(!puzzle.recap && puzzle.movesButton.hidden);
			puzzle.postGameRecaps = true;
			puzzle.prepareRecap();
			assert(!puzzle.recapSummary.hidden && puzzle.highlightsButton.disabled);
			puzzle.showMoves();
			const heading = puzzle.proofControls.querySelector(".proof-position");
			assert(heading.textContent === "Mistake · 1");
			assert(currentStep(puzzle).message.startsWith(action === "place" ? "Placed" : "Discarded"));
			assert(tile.classList.contains("failed-action"));
			assert(puzzle.proof.steps.length === 1);
			assert(puzzle.proofControls.querySelector(".proof-next").disabled);
			puzzle.moveProof(-1);
			assert(!tile.className.includes("failed-action"));
			puzzle.moveProof(1);
			assert(currentStep(puzzle).category === "Mistake");
			puzzle.closeProof();
			assert(!slot.single && slot.possibleElem.className === "solution");
			assert(tile.classList.contains("failed-action") && !puzzle.explainButton.disabled);
			assert(JSON.stringify(puzzle.moveHistorySnapshot()) === history);
			puzzle.explainLoss();
			assert(puzzle.proof.failedSlot === slot && puzzle.proof.failedValue === symbol);
			assert(puzzle.proof.steps.length && !puzzle.proof.recap);
			puzzle.showMoves();
			assert(puzzle.proof.recap && !puzzle.explainButton.disabled);
			puzzle.showHighlights();
			assert(puzzle.highlightsButton.disabled && !puzzle.recapSummary.hidden);
			puzzle.showHintView();
			assert(puzzle.proof.failedSlot === slot && !puzzle.proof.recap);
			puzzle.showHighlights();
			assert(!puzzle.proof && !puzzle.recapSummary.hidden);
		} finally {
			puzzle.stopTimer();
			puzzle.say("");
		}
	}
});

Deno.test("a loss during Apply or Reject uses the existing failure step", async function() {
	for (const apply of [true, false]) {
		const puzzle = makePuzzle(6, true, Logos.defaultSymbols);
		puzzle.finishRun = () => {};
		puzzle.newGame(0);
		puzzle.continueAfterLoss = false;
		try {
			const slot = puzzle.rows[0].slots[0];
			puzzle.enterSuppose();
			puzzle.requestTileAction(slot, (slot.value + 1) % 6, apply ? "place" : "remove");
			if (apply)
				await puzzle.acceptSuppose();
			else
				puzzle.rejectSuppose();
			puzzle.postGameRecaps = true;
			puzzle.prepareRecap();
			puzzle.showMoves();
			assert(puzzle.proof.steps.length === 2);
			puzzle.moveProof(1);
			assert(currentStep(puzzle).category === "Mistake" && currentStep(puzzle).failure);
			assert(puzzle.proofControls.querySelector(".proof-next").disabled);
			puzzle.closeProof();
		} finally {
			puzzle.stopTimer();
			puzzle.say("");
		}
	}
});

Deno.test("a failed Apply reports the mistake after the entire tentative branch", async function() {
	const puzzle = makePuzzle(6, true, Logos.defaultSymbols);
	puzzle.finishRun = () => {};
	puzzle.newGame(0);
	puzzle.applyPracticeMode(true);
	try {
		const first = puzzle.rows[4].slots[0], wrong = puzzle.rows[1].slots[0], last = puzzle.rows[0].slots[0];
		const value = (wrong.value + 1) % 6;
		puzzle.enterSuppose();
		puzzle.requestTileAction(first, first.value, "place");
		puzzle.requestTileAction(wrong, value, "place");
		puzzle.requestTileAction(last, last.value, "place");
		await puzzle.acceptSuppose();
		assert(puzzle.losses === 1 && first.single && !last.single);
		const partial = puzzle.moveHistorySnapshot();
		const { states } = recap(partial);
		assert(states.length === 2 && states[1] === partial.events.find(e => e.type === "suppose-move"));
		// Finish on the main board to exercise the filtering of failed moves.
		for (const row of puzzle.rows)
			for (const slot of row.slots)
				if (!slot.single)
					puzzle.requestTileAction(slot, slot.value, "place");
		assert(puzzle.gameOver);
		puzzle.postGameRecaps = true;
		puzzle.prepareRecap();
		puzzle.showMoves();
		const steps = puzzle.proof.steps;
		assert(steps.slice(0, 3).every(s => s.event.type === "suppose-move" && !s.failure));
		const apply = steps[3];
		assert(apply.heading === "Apply moves" && apply.failure.symbol === value);
		assert(Logos.proofMessageText(puzzle, apply.message) ===
			"Applied 1 move, but placing " + Logos.defaultSymbols[1][value] + " in column 1 was a mistake.");
		assert(apply.clock === apply.failure && apply.domains === apply.failure.domains);
		assert(apply.placements[4] && !apply.placements[0] && !apply.placements[1]);
		assert(steps[4].heading === "Move 2");
		puzzle.moveProof(3);
		assert(wrong.possibilityElems[value].classList.contains("failed-action"));
		puzzle.moveProof(-1);
		assert(puzzle.proof.position === 3 && !last.singleElem.hidden);
		puzzle.closeProof();
	} finally {
		puzzle.stopTimer();
		puzzle.say("");
	}
});

Deno.test("an incorrect first discard leaves the board and move number unchanged", async function() {
	const puzzle = makePuzzle(6, false, Logos.defaultSymbols);
	puzzle.newGame(0);
	puzzle.applyPracticeMode(true);
	try {
		const slot = puzzle.rows[4].slots[0];
		puzzle.enterSuppose();
		puzzle.requestTileAction(slot, slot.value, "remove");
		await puzzle.acceptSuppose();
		puzzle.requestTileAction(slot, slot.value, "place");
		const history = puzzle.moveHistorySnapshot();
		const [, apply, next] = puzzle.recapSteps(history);
		assert(apply.failure.action === "remove");
		assert(Logos.proofMessageText(puzzle, apply.message) ===
			"Discarding " + Logos.defaultSymbols[4][slot.value] + " from column 1 was a mistake.");
		assert(JSON.stringify(apply.domains) === JSON.stringify(history.initial.domains));
		assert(next.heading === "Move 1");
		const { states } = recap(history);
		assert(states.length === 2 && states[1] === next.event);
	} finally {
		puzzle.stopTimer();
		puzzle.say("");
	}
});

// The first two steps show each clue's eliminations. Only the
// third step places the tile, even if the player placed it directly.
function checkIntersectionHint(puzzle, row, symbol, choices, result) {
	const origin = currentStep(puzzle);
	const [first, second] = origin.clues;
	assert(!puzzle.explainButton.disabled);
	puzzle.showHintView();
	assert(currentStep(puzzle).domains[row][symbol] === choices);
	assert(first.display.classList.contains("proof-current"));
	assert(!second.display.classList.contains("proof-current"));
	puzzle.moveProof(1);
	assert(currentStep(puzzle).domains[row][symbol] === result);
	assert(!(currentStep(puzzle).placements[row] & (1 << symbol)));
	assert(!first.display.classList.contains("proof-current"));
	assert(second.display.classList.contains("proof-current"));
	puzzle.moveProof(1);
	assert(currentStep(puzzle).placements[row] & (1 << symbol));
	assert(puzzle.proofControls.querySelector(".proof-next").disabled);
	puzzle.showMoves();
	assert(currentStep(puzzle) === origin);
}

Deno.test("recap explains the smaller choice before applying the other clue", function() {
	const puzzle = makePuzzle(6, true, Logos.defaultSymbols);
	puzzle.newGame(0xc82bd9c9);
	try {
		play(puzzle, "+@2 2@3 III@1 5@5");
		const [cross] = moments(recap(puzzle.moveHistorySnapshot()));
		assert(cross.reasons[0] === "5 must be two away from 2. " +
			"Only one of those positions can be next to x.");
	} finally {
		puzzle.stopTimer();
		puzzle.say("");
	}
});

Deno.test("three clues can earn a clever placement but never a missed chance", function() {
	const puzzle = makePuzzle(6, true, Logos.defaultSymbols);
	const { summaryLabel } = globalThis.LogosRecap(Logos);
	const tile = m => Logos.defaultSymbols[m.row][m.symbol];
	try {
		function analyze(moves) {
			puzzle.newGame(0x5b0b74a2);
			play(puzzle, "1!3 1!4 1!2 E!6 □!6 □!1 ⬠!1 ⬠!6 □!3 □!5 II@3");
			play(puzzle, moves);
			return recap(puzzle.moveHistorySnapshot());
		}
		const cross = moves => moments(analyze(moves)).find(m => m.kind === "intersection");
		const three = cross("△@6");
		assert(three.category === "Clever move" && three.explain.clues.length === 3);
		assert(summaryLabel(three, tile) === "△ from three clues");
		assert(three.text === "Only one position for △ fits all three clues.");
		assert(three.reasons[0] === "Two clues put △ in column 3 or 6. " +
			"Only one of those positions can be in the same column as A.");

		// Once we rule out column 3, the two triples suffice.
		const two = cross("△!3 △@6");
		assert(two.explain.clues.length === 2 && summaryLabel(two, tile) === "△ from two clues");

		// The recorded game leaves the triangle open for many moves.
		const actual = analyze("E!4 E!2 E@5 □@4 ⚅!5 =!5 I@6 ◇!5 F!4 A!4 △!5 B!6");
		assert(!actual.candidates.some(c => c.kind === "missed intersection"));
	} finally {
		puzzle.stopTimer();
		puzzle.say("");
	}
});

Deno.test("discarding the other candidate counts as placing the intersection", function() {
	const puzzle = makePuzzle(6, true, Logos.defaultSymbols);
	try {
		for (const action of ["5@5", "1!5"]) {
			puzzle.newGame(0xc82bd9c9);
			play(puzzle, "+@2 2@3 III@1 3!5 4!5 6!5 " + action);
			const report = recap(puzzle.moveHistorySnapshot());
			const cross = moments(report).find(m => m.kind === "intersection");
			assert(cross.start === 7 && cross.text === "Only one position for 5 fits both clues.");
			assert(cross.reasons[0].startsWith("5 must be two away from 2."));
			assert(!report.candidates.some(c => c.kind === "missed intersection"));

			for (const row of puzzle.rows)
				for (const slot of row.slots)
					if (!slot.single)
						puzzle.requestTileAction(slot, slot.value, "place");
			openHighlights(puzzle);
			const { initial, steps } = puzzle.recap;
			puzzle.openRecap(initial, steps, steps.findIndex(s => s.heading === "Move 7" && s.hint) + 1);
			checkIntersectionHint(puzzle, 0, 4, 17, 16);
			puzzle.closeProof();
		}
	} finally {
		puzzle.stopTimer();
		puzzle.say("");
	}
});

Deno.test("a placement-only finish followed by many discards is a missed opportunity", function() {
	const puzzle = makePuzzle(6, true, Logos.defaultSymbols);
	puzzle.finishRun = () => {};
	puzzle.newGame(0xc849e2b3);
	try {
		play(puzzle, `
			III!6 ⚂!6 ⚂!1 III!1 =!6 F!6 F!1 =!1 2!1 2!6 ▽!6 ▽!1 □!6 □!1 C!6 C!1
			√!1 √!6 II!6 II!1 II!2 II!5 ⚄!6 B!6 ⚄!1 B!1 ○!6 ○!1 ⚀!6 ⚃!1 D!6 E!1
			2!5 ⚀!1 ⚀!2 ⚃!2 ⚃!3 C!5 √!5 =!3
		`);
		const opening = () => moments(recap(puzzle.moveHistorySnapshot())).find(m => m.kind === "opening");
		play(puzzle, "▽!3 ○!5 ⚄!2 B!2 1!4 4!1 x!6");
		assert(opening().category === "Cascade");
		play(puzzle, "I!6");
		const missed = opening();
		assert(missed.start === 40 && missed.category === "Missed opportunity");
		assert(missed.summary === "8 avoidable discards");
		assert(missed.text === "Placing = in column 4 would have let you finish without another discard. " +
			"You made 8 more.");
		assert(missed.explain.clues.length === 1);
		assert(Logos.difficultyOpportunities({ clues: missed.explain.clues }, missed.moves[0].domains)
			.some(m => m.row === 5 && m.symbol === 4 && m.after === 8));

		play(puzzle, "⚂!5 ⬠!6 −!6 =!5 II!4 √!3 x!4 +!4 −!4 ÷!4");
		for (const row of puzzle.rows)
			for (const slot of row.slots)
				if (!slot.single)
					puzzle.requestTileAction(slot, slot.value, "place");
		const recorded = JSON.stringify(puzzle.moveHistorySnapshot());
		const list = openHighlights(puzzle);
		list.querySelectorAll(".detail")[0].onclick();
		const note = currentStep(puzzle);
		const hint = puzzle.explainButton;
		assert(!hint.disabled && hint.title === "Explain placement");
		const time = puzzle.timerText.textContent;
		puzzle.showHintView();
		const message = () => Logos.proofMessageText(puzzle, currentStep(puzzle).message);
		assert(message() === "= cannot be in the second column because neither ⚄ nor B can be in the first column.");
		assert(currentStep(puzzle).clues[0] === note.clues[0]);
		puzzle.moveProof(-1);
		assert(currentStep(puzzle) === note && puzzle.proof.steps === puzzle.recap.steps);
		puzzle.showHintView();
		puzzle.moveProof(1);
		assert(message() === "= cannot be in the fifth column because neither ⚄ nor B can be in the sixth column.");
		puzzle.moveProof(1);
		assert(currentStep(puzzle).domains[5][4] === 8 && currentStep(puzzle).placements[5] === 16);
		assert(puzzle.proofControls.querySelector(".proof-next").disabled);
		assert(puzzle.timerText.textContent === time);
		assert(hint.title === "Back to recap");
		const moves = puzzle.movesButton;
		assert(hint.attributes["aria-pressed"] === "true" && moves.attributes["aria-pressed"] === "false");
		assert(moves.title === "Resume viewing moves");
		puzzle.showMoves();
		assert(currentStep(puzzle) === note && puzzle.proof.steps === puzzle.recap.steps);
		assert(hint.attributes["aria-pressed"] === "false" && moves.attributes["aria-pressed"] === "true");
		assert(moves.title === "Go to first move");
		puzzle.moveProof(1);
		assert(currentStep(puzzle).heading === "Move 41" && hint.disabled);
		for (let i = 0; i < 10; i++)
			puzzle.moveProof(1);
		assert(currentStep(puzzle).heading === "Move 50" && !hint.disabled);
		puzzle.showHintView();
		assert(currentStep(puzzle).domains[5][0] === 31);
		puzzle.moveProof(1);
		assert(currentStep(puzzle).domains[4][3] === 31);
		puzzle.moveProof(1);
		assert(currentStep(puzzle).domains[4][0] === 32);
		assert(puzzle.proofControls.querySelector(".proof-next").disabled);
		puzzle.showHintView();
		assert(currentStep(puzzle).heading === "Move 50");
		assert(JSON.stringify(puzzle.moveHistorySnapshot()) === recorded);
	} finally {
		puzzle.stopTimer();
	}
});

Deno.test("a bypassed pair of discards could have opened the shapes row", function() {
	for (const finish of ["△@6", "◇!6", "+!6 △@6"]) {
		const puzzle = makePuzzle(6, true, Logos.defaultSymbols);
		puzzle.finishRun = () => {};
		puzzle.newGame(0xc849e2b3);
		try {
			play(puzzle, "○!5 ○!6 ▽!6 □!6 ⬠!6");
			play(puzzle, "III!6 ⚂!6 ⚂!1 III!1 =!6 F!6 F!1 =!1");
			play(puzzle, finish);
			const report = recap(puzzle.moveHistorySnapshot());
			const missed = moments(report).find(m => m.kind === "missed opening");
			if (finish === "△@6") {
				assert(missed.start === 5 && missed.explain.clues.length === 2);
				assert(missed.text === "Ruling out + in column 6 rules out ◇ there too, leaving only △.");
				assert(report.candidates.find(c => c.kind === "missed opening").detail.includes("unlocking □@5"));
			} else {
				assert(!missed);
			}
		} finally {
			puzzle.stopTimer();
		}
	}
});

Deno.test("a missed intersection can unlock a cascade before the first placement", function() {
	const puzzle = makePuzzle(6, true, Logos.defaultSymbols);
	puzzle.finishRun = () => {};
	puzzle.newGame(0xdf47c2ac);
	try {
		play(puzzle, `
			○!6 △!6 ○!1 △!1 √!1 √!6 1!6 1!1 +!2 +!1 +!5 +!6 E!3 E!4 E!6 E!1 C!2 F!2 C!5
			F!5 I!5 I!6 I!2 I!1 4!1 4!2 4!5 4!6 □!3 □!4 3!6 3!4 3!3 3!1 5!6 =!1 6!3 6!4
			5!1 2!2 6!2 2!3 2!4 2!5 6!5 □!5 □!2 ○!3 ○!4 √!3 √!4 1!3 1!4 5!5
		`);
		const selected = () => moments(recap(puzzle.moveHistorySnapshot()));
		// The ends of 4–I–E are two apart. E shares a column with 3.
		const report = recap(puzzle.moveHistorySnapshot());
		const ends = report.candidates.find(c => c.kind === "either way" && c.move === 54);
		assert(ends.facts.column === 2 && ends.facts.forced.symbol === 2);
		assert(ends.facts.clues.length === 2);
		// The next discard makes the reserved pair apparent.
		play(puzzle, "5!2 ⬠!6 =!6 ▽!1 =!2 =!3 ⚂!2 ⚂!1 V!1 C!6 C!1 VI!1");
		assert(!recap(puzzle.moveHistorySnapshot()).candidates.some(c =>
			c.kind === "either way" && c.move === 54));
		assert(!selected().some(m => m.kind === "missed intersection"));
		play(puzzle, `
			VI!2 △!5 △!2 ⚄!1 ⬠!1 ⚄!6 ⬠!2 ⬠!3 ⚄!4 ⚄!5 ◇!4 ▽!4 ▽!2 ▽!3 III!6 III!4 III!3
			III!1 x!2 x!5 ⚀!6 ⚀!1 ⚀!3 ⚀!4 V!5 V!6 V!2 =!4
		`);
		const [clever, missed, cascade] = selected();
		assert(clever.start === 54 && clever.category === "Clever move");
		assert(missed.start === 59 && missed.category === "Missed opportunity");
		assert(missed.explain.finish && missed.explain.clues.length === 2);
		assert(missed.reasons[0] === "V must be in one of the two middle columns. " +
			"Only one of those positions can be two away from =.");
		assert(cascade.start === 93 && cascade.text.includes("entire board"));
		play(puzzle, "⬠@5 4@3 +@3 1@2 E@5 I@4 VI@6 C@4 F@6 ⚄@3 6@1 IV!5 III@2 x@1 ⚂@4 ⚀@2 ⚁@6 ÷@6 A@1 ⚅@1 B@2");
		const [combined] = selected().filter(m => m.category === "Cascade");
		assert(combined.start === 93 && combined.end === 115);
		assert(combined.text === "36 tiles placed with only one intervening discard.");
		puzzle.postGameRecaps = true;
		puzzle.prepareRecap();
		const rows = puzzle.recapSummary.querySelector(".summary-rows").children;
		assert(rows.length === 3 && rows[2].children[1].textContent === "36 tiles placed");
		assert(rows[2].children[0].textContent === "Cascade");
		const list = puzzle.highlightsMenu.querySelector(".recap-moments");
		assert(list.querySelectorAll(".kind").map(h => h.textContent).join(",") ===
			"Clever moves,Missed chance,Cascade");
		assert(list.querySelectorAll(".detail").at(-1).textContent === combined.text);
		rows[1].onclick();
		assert(currentStep(puzzle).heading === "Move 59");
		checkIntersectionHint(puzzle, 2, 4, 12, 4);
		puzzle.closeProof();
		// The third clever move comes after the missed chance in the history.
		list.querySelectorAll(".detail")[2].onclick();
		assert(currentStep(puzzle).heading === "Move 77");
		puzzle.closeProof();
		rows[2].onclick();
		const note = currentStep(puzzle);
		assert(note.heading === "Move 93" && !note.event);
		assert(puzzle.proofControls.querySelector(".proof-position").textContent === "Cascade");
		assert(note.message === combined.text);
		puzzle.moveProof(-1);
		const move = currentStep(puzzle);
		assert(Logos.proofMessageText(puzzle, move.message) === "Discard V from column 2.");
		assert(note.clock === move.event && note.domains === move.domains && note.placements === move.placements);
		puzzle.closeProof();
	} finally {
		puzzle.stopTimer();
		puzzle.say("");
	}
});

Deno.test("recap skips either-way discards throughout a reserved pair run", function() {
	const puzzle = makePuzzle(6, true, Logos.defaultSymbols);
	puzzle.newGame(0x3b327ea3);
	try {
		play(puzzle, `
			⚃!6 ⚃!5 ⚄!6 ⚅!6 ⚄!1 ⚅!1 ⚂!6 ⚂!1 ⚃!1
			⚀!2 ⚁!2 ⚀!3 ⚁!3 ⚀!4 ⚁!4 ⚀!5 ⚁!5
		`);
		const { candidates } = recap(puzzle.moveHistorySnapshot());
		const pair = candidates.find(c => c.kind === "reserved columns");
		assert(pair.move === 10 && pair.facts.end === 17 && pair.score === 70);
		assert(!candidates.some(c => c.kind === "either way" && c.move >= 10));
	} finally {
		puzzle.stopTimer();
		puzzle.say("");
	}
});

Deno.test("compact recap labels distinguish discards from placements", function() {
	const { summaryLabel } = globalThis.LogosRecap(Logos);
	const label = action => summaryLabel({ moves: [{ action, column: 3 }] }, () => "−");
	assert(label("remove") === "Discard − from column 4");
	assert(label("place") === "− in column 4");
});

Deno.test("recap describes a reserved pair from either side of the split", function() {
	const puzzle = makePuzzle(6, true, Logos.defaultSymbols);
	puzzle.newGame(0xdf47c2ac);
	try {
		play(puzzle, `
			1!6 1!1 4!1 4!2 4!5 4!6 3!6 3!4 3!3 3!1 5!6 6!3 6!4 5!1
			2!2 6!2 2!3 2!4 2!5 6!5
			1!3 1!4 5!5 5!2
		`);
		const report = recap(puzzle.moveHistorySnapshot());
		const pairs = report.candidates.filter(c => c.kind === "reserved columns");
		assert(pairs.length === 2 && pairs.every(c => c.score === 70));
		assert(pairs[0].move === 15 && pairs[0].facts.end === 20);
		assert(pairs[0].detail === "2, 6 in 1, 6");
		assert(pairs[1].detail === "1, 3 in 2, 5");
		const { summaryLabel } = globalThis.LogosRecap(Logos);
		const tile = m => Logos.defaultSymbols[m.row][m.symbol];
		const labels = moments(report).filter(m => m.kind === "reserved columns")
			.map(m => summaryLabel(m, tile));
		assert(labels[0] === "2 and 6 alone");
		assert(labels[1] === "1 and 3 in columns 2 and 5");
	} finally {
		puzzle.stopTimer();
		puzzle.say("");
	}
});

Deno.test("recap names the discarded tiles on an even split", function() {
	const puzzle = makePuzzle(6, true, Logos.defaultSymbols);
	puzzle.newGame(0xdf47c2ac);
	try {
		play(puzzle, `
			1!6 1!1 1!4 3!6 3!1 3!4 4!6 4!1 4!4
			2!2 6!2 5!2 2!3 6!3 5!3 2!5 6!5 5!5
		`);
		const report = recap(puzzle.moveHistorySnapshot());
		const triple = moments(report).find(m => m.kind === "reserved columns");
		assert(triple.text === "2, 5 and 6 are alone in columns 1, 4 and 6.");
	} finally {
		puzzle.stopTimer();
		puzzle.say("");
	}
});

Deno.test("recap ranks intersecting clues ahead of a reserved pair", function() {
	const puzzle = makePuzzle(6, true, Logos.defaultSymbols);
	puzzle.newGame(0xf7c64a54);
	try {
		play(puzzle, `
			IV!6 ÷!1 +!2 +!6 √!1 √!6 ⬠!1 ⬠!6 B!1 ○!1 +!1 −!1 −!6 F!1 F!6 II!1
			II!6 A!1 A!2 1!1 1!3 2!1 2!5 ⬠!2 IV!2 1!4 2!2 2!6 1!5 2@4 ⬠!4
			IV!4 +!4 √@4 ⚃!1 ⚃!2 ⚃!6 V!1 V!3 x!2 V!5 x!6 B!3 B!5 ○!3 ○!5 C!1 C!3
			4!2 C!5 4!6 −!2 ÷!3 ÷!5 x!3 x!5 =!3 =!5
		`);
		const report = recap(puzzle.moveHistorySnapshot());
		const selected = moments(report);
		const [cross] = selected;
		assert(cross.start === 34 && cross.text === "Only one position for √ fits both clues.");
		assert(cross.reasons[0] === "√ must be in one of the two middle columns. " +
			"Only one of those positions can be next to +.");
		const [a, b] = cross.explain.masks;
		assert(a !== 8 && b !== 8 && (a & b) === 8);
		const pair = selected.find(m => m.kind === "reserved columns");
		assert(pair.start === 53 && pair.end === 58);
		assert(cross.rank < pair.rank);
	} finally {
		puzzle.stopTimer();
		puzzle.say("");
	}
});

Deno.test("a placement opens three distinct clues for three different tiles", function() {
	const puzzle = makePuzzle(6, true, Logos.defaultSymbols);
	puzzle.newGame(0xeaf955f3);
	try {
		play(puzzle, "B!5 B!1 D!1 V@6 ⬠@5 5@4");
		const report = recap(puzzle.moveHistorySnapshot());
		const leads = report.candidates.find(c => c.kind === "new leads");
		assert(leads.move === 6);
		assert(new Set(leads.facts.leads.map(o => o.clue)).size === 3);
		assert(new Set(leads.facts.leads.map(o => Logos.defaultSymbols[o.row][o.symbol])).size === 3);
		assert(moments(report).length === 0);
	} finally {
		puzzle.stopTimer();
		puzzle.say("");
	}
});

Deno.test("a two-way breakthrough is anchored at the original assumption", function() {
	const puzzle = makePuzzle(6, true, Logos.defaultSymbols);
	puzzle.newGame(0x8394c44a, false, false, true);
	try {
		play(puzzle, `
			F!1 F!6 B!1 √!6 ○!1 ○!2 ○!4 ○!6 x!1 x!3 x!4 x!5 E!1 ⚀!6 A!6 A!1 √!1
			B!2 ⚂!1 ⚂!2 I!1 +!1 I!6 +!6 △!2 △!6 A!2 √!2 B!3 F!2 =!1 =!5 D!1 ▽!1
			⚂!3 2!1 3!1 △!1 A!4 √!4 D!3 D!5 ▽!3 ▽!5 2!3 2!5 III!4 IV!4 ⚁!1 ⚁!6
		`);
		puzzle.enterSuppose();
		play(puzzle, "2@2");
		puzzle.backOutSuppose();
		const [moment] = moments(recap(puzzle.moveHistorySnapshot()));
		assert(moment.kind === "decisive assumption" && moment.start === "51.1");
		assert(moment.moves[0].type === "suppose-move");
		assert(moment.category === "Clever move");
		assert(moment.reasons[0] === "Suppose 2 goes here. " +
			"Placements alone solve one branch and expose a contradiction in the other.");
		puzzle.enterSuppose();
		play(puzzle, "2!2");
		puzzle.backOutSuppose();
		const [, opposite] = moments(recap(puzzle.moveHistorySnapshot()));
		assert(opposite.reasons[0] === "Suppose 2 goes elsewhere. " +
			"Placements alone solve one branch and expose a contradiction in the other.");
	} finally {
		puzzle.stopTimer();
		puzzle.say("");
	}
});

Deno.test("unrelated discards do not hide a two-way breakthrough", function() {
	const puzzle = makePuzzle(6, true, Logos.defaultSymbols);
	puzzle.finishRun = () => {};
	puzzle.newGame(0x8394c44a, false, false, true);
	try {
		play(puzzle, `
			x!4 x!5 x!3 A!6 A!4 A!2 x!1 √!6 √!4 √!2 ○!4 ○!6 ○!2 ○!1 F!1 ⚁!1 ⚁!6
			F!6 D!5 D!3 D!1 A!1 √!1 ▽!1 ▽!3 ▽!5 △!6 △!2 B!1 B!2 B!3 ⚂!3 ⚂!2 ⚂!1
			F!2 =!1 =!5 2!5 2!3 2!1 3!1 △!1 IV!4 ⚀!6 E!1 III!4 ⚃!1
		`);
		puzzle.enterSuppose();
		play(puzzle, "D@2 A@3 ▽@4 E!5 =!2 √@3 F!4 3@6");
		puzzle.rejectSuppose();
		play(puzzle, "⚀@1 ⚃@3 ⬠!2 IV!2");
		puzzle.enterSuppose();
		play(puzzle, "B@6");
		puzzle.backOutSuppose();
		const report = recap(puzzle.moveHistorySnapshot());
		const options = Logos.difficultyOpportunities(report.puzzle, report.states[52].domains);
		assert(options.length && options.every(o => !o.placement));
		const [alternative] = moments(report).filter(m => m.kind === "alternative");
		assert(alternative.start === "48.1" && alternative.explain.clues.length === 3);
		assert(alternative.category === "Alternative approach");
		assert(alternative.text === "Placing A would have avoided Suppose.");
		assert(alternative.reasons[0] === "A is left of B. Since F is next to B, A must also be left of F.");
		assert(alternative.explain.placement.column === 2);
		const forks = moments(report, undefined, 6).filter(m => m.kind === "decisive assumption");
		assert(forks.length === 1 && forks[0].start === "53.1");
		assert(forks[0].category === "Clever move");
		assert(forks[0].reasons[0] === "Suppose B goes here. " +
			"Placements alone solve one branch and expose a contradiction in the other.");

		for (const row of puzzle.rows)
			for (const slot of row.slots)
				if (!slot.single)
					puzzle.requestTileAction(slot, slot.value, "place");
		const panel = openHighlights(puzzle);
		const summaries = puzzle.recapSummary.querySelector(".summary-rows").children;
		assert(Array.from(summaries).some(row => row.children[0].textContent === alternative.category));
		assert(panel.querySelectorAll(".kind").some(h => h.textContent === alternative.category));
		panel.querySelectorAll(".detail").find(b =>
			b.textContent === alternative.text).onclick();
		const heading = puzzle.proofControls.querySelector(".proof-position");
		assert(heading.textContent === alternative.category);
		const note = currentStep(puzzle);
		assert(!note.event && note.clues.length === 3);
		assert(Logos.proofMessageText(puzzle, note.message) === alternative.reasons[0]);
		const recorded = JSON.stringify(puzzle.moveHistorySnapshot());
		puzzle.showHintView();
		const hint = () => currentStep(puzzle);
		const message = () => Logos.proofMessageText(puzzle, hint().message);
		assert(message() === "A shares a column with √, which is left of B. So A is left of B.");
		assert(hint().clues.length === 2 && hint().clues.every(c => c.display.classList.contains("proof-current")));
		assert(hint().domains[1][0] === 20 && hint().domains[1][3] === 42);
		puzzle.moveProof(1);
		assert(message().endsWith("so A must be left of F."));
		assert(hint().clues.length === 1 && hint().clues[0].display.classList.contains("proof-current"));
		puzzle.moveProof(1);
		assert(message().includes("rightmost possible column for F"));
		assert(hint().removed === 16 && hint().domains[1][0] === 4);
		puzzle.moveProof(1);
		assert(hint().placement && hint().column === 2 && hint().symbol === 0);
		assert(puzzle.proofControls.querySelector(".proof-next").disabled);
		puzzle.showMoves();
		assert(currentStep(puzzle) === note && JSON.stringify(puzzle.moveHistorySnapshot()) === recorded);
		puzzle.moveProof(-1);
		const previous = currentStep(puzzle);
		assert(previous.heading === "Move 47");
		assert(note.domains === previous.domains && note.clock === previous.event);
		puzzle.moveProof(1);
		puzzle.moveProof(1);
		assert(heading.textContent === "Recap · Move 48.1");
		assert(Logos.proofMessageText(puzzle, currentStep(puzzle).message) === "Suppose D is in column 2.");
		puzzle.closeProof();
	} finally {
		puzzle.stopTimer();
		puzzle.say("");
	}
});

Deno.test("recap gives a contradiction room for follow-up moves and links to its first appearance", function() {
	const puzzle = makePuzzle(6, true, Logos.defaultSymbols);
	puzzle.finishRun = () => {};
	puzzle.newGame(0xf7c64a54);
	try {
		puzzle.enterSuppose();
		play(puzzle, "IV!6");
		puzzle.enterSuppose();
		// II must sit between two other tiles. Putting it at the edge
		// contradicts that clue, independently of the subsequent moves.
		play(puzzle, "II@1 ÷!1 +!2 +!6 √!1 √!6 ⬠!1 ⬠!6");
		const find = () => moments(recap(puzzle.moveHistorySnapshot())).find(m => m.kind === "early contradiction");
		assert(!find());
		play(puzzle, "B!1");
		const moment = find();
		assert(moment.start === "1.1.1" && moment.text.includes("8 more moves"));
		assert(moment.text.startsWith("II cannot fit between"));
		puzzle.backOutSuppose();
		puzzle.backOutSuppose();
		for (const row of puzzle.rows)
			for (const slot of row.slots)
				if (!slot.single)
					puzzle.requestTileAction(slot, slot.value, "place");
		const panel = openHighlights(puzzle);
		const summaries = puzzle.recapSummary.querySelector(".summary-rows").children;
		assert(summaries.some(row => row.children[1].textContent.includes("–II–") &&
			row.children[1].textContent.endsWith(" conflict")));
		panel.querySelectorAll(".detail")[0].onclick();
		const step = puzzle.proof.steps[puzzle.proof.position - 1];
		assert(step.category === "Missed chance" && step.heading === "Move 1.1.1");
		assert(step.clues.length === 1 && step.clues[0].display.classList.contains("proof-current"));
		assert(Logos.proofMessageText(puzzle, step.message) === moment.text);
		puzzle.closeProof();
	} finally {
		puzzle.stopTimer();
		puzzle.say("");
	}
});

Deno.test("repeated contradictions of one clue get a single caption for the longest follow-up", function() {
	const puzzle = makePuzzle(6, true, Logos.defaultSymbols);
	puzzle.newGame(0xf7c64a54);
	try {
		for (const longer of [false, true]) {
			puzzle.enterSuppose();
			play(puzzle, "II@1 ÷!1 +!2 +!6 √!1 √!6 ⬠!1 ⬠!6 B!1");
			if (longer)
				play(puzzle, "B!2");
			puzzle.backOutSuppose();
		}
		const report = recap(puzzle.moveHistorySnapshot());
		const missed = m => m.kind === "early contradiction";
		assert(report.candidates.filter(missed).length === 2);
		const selected = moments(report, undefined, 6).filter(missed);
		assert(selected.length === 1 && selected[0].text.includes("9 more moves"));
	} finally {
		puzzle.stopTimer();
		puzzle.say("");
	}
});

Deno.test("recap places IV directly only when its neighbor is fixed on an edge", function() {
	for (const [seed, moves, neighbor, direct] of [
		[0x155231a3, "6@6", "6", true],
		[0x04fa4dfe, "F!2 F!4 F!5 F!6 IV!3 IV!4 IV!6", "F", false],
	]) {
		const puzzle = makePuzzle(6, true, Logos.defaultSymbols);
		puzzle.newGame(seed);
		try {
			play(puzzle, moves);
			const clue = puzzle.clues.find(c => {
				const tiles = Logos.clueSlots(c).map(s => s.symbols[s.value]);
				return tiles.length === 2 && tiles.includes("IV") && tiles.includes(neighbor);
			});
			const note = { ...puzzle.positionSnapshot(), hint: { deductions: [{ row: 2, symbol: 3, clue }] } };
			puzzle.proof = { steps: [note], position: 1 };
			puzzle.explainRecapPlacement(note);
			const reasons = puzzle.proof.steps.slice(1).map(s => s.deduction);
			assert(reasons.join() === (direct ? "adjacent2.placement" : "adjacent2.not-adjacent,row.only-position"));
		} finally {
			puzzle.stopTimer();
		}
	}
});

Deno.test("a repeated shortcut cannot give IV credit for V's discards", function() {
	const puzzle = makePuzzle(6, true, Logos.defaultSymbols);
	puzzle.finishRun = () => {};
	puzzle.newGame(0x04fa4dfe);
	try {
		play(puzzle, `
			+!3 +!2 +!1 ⚀!3 ⚀!1 ⚀!5 ⚀!6 E!1 A!1 V!1 D!1 A!3 A!6 A!4 V!5 I!5 IV!6
			II!6 VI!6 IV!4 II!4 VI!4 C!4 F!4 C!6 F!6 E!3 D!3 6!5 4@2 2!4 3!4 1!4
			5!5 1!6 2!6 3!6 6!3 5!3 6!1 5!1 IV!1 IV!5 V@4
		`);
		const report = recap(puzzle.moveHistorySnapshot());
		const shortcuts = report.candidates.filter(c => c.kind === "shortcut");
		assert(shortcuts.length === 2 && shortcuts[1].facts.available.length === 2);
		const selected = moments(report, undefined, 6).filter(m => m.kind === "shortcut");
		assert(selected.length === 1 && selected[0].start === 15);
		// Without the first highlight, both placements are worth mentioning.
		const [second] = moments({ ...report, candidates: shortcuts.slice(1) });
		assert(second.text.startsWith("IV and V "));

		for (const row of puzzle.rows)
			for (const slot of row.slots)
				if (!slot.single)
					puzzle.requestTileAction(slot, slot.value, "place");
		openHighlights(puzzle);
		const { initial, steps } = puzzle.recap;
		const index = steps.findIndex(s => s.heading === "Move 15" && s.hint);
		assert(index >= 0);
		assert(Logos.proofMessageText(puzzle, steps[index].message) === "One clue was enough to place V in column 4.");
		puzzle.openRecap(initial, steps, index + 1);
		puzzle.showHintView();
		const message = () => Logos.proofMessageText(puzzle, currentStep(puzzle).message);
		assert(message() === "V cannot be in the second and fifth columns because A must be adjacent.");
		puzzle.moveProof(1);
		assert(message().includes("cannot be on either edge"));
		puzzle.moveProof(1);
		assert(currentStep(puzzle).domains[2][4] === 8);
		assert(puzzle.proofControls.querySelector(".proof-next").disabled);
		puzzle.showMoves();
		assert(currentStep(puzzle) === steps[index]);
	} finally {
		puzzle.stopTimer();
	}
});

Deno.test("repeated advice loses priority without penalizing a different missed chance", function() {
	const states = [{}, {}, {}, {}, {}, {}];
	const candidates = [1, 2, 3].map(move => ({
		move, score: 95, kind: "early contradiction",
		facts: { conflict: { clue: {}, message: "Contradiction: test." }, extra: 10 },
	}));
	candidates.push({ move: 4, score: 83, kind: "shortcut",
		facts: { available: [{ row: 0, symbol: 0 }], end: 4 } });
	candidates.push({ move: 5, score: 74, kind: "essential clue" });

	// The shortcut outranks the second contradiction (80). The third
	// scores only 65, even with room to spare in the expanded list.
	const selected = moments({ states, candidates }, undefined, 6);
	assert(selected.map(m => m.start).join() === "1,2,4,5");
	assert(selected.map(m => m.rank).join() === "1,3,2,4");
	assert(candidates.every(c => c.kind !== "early contradiction" || c.score === 95));
});

Deno.test("a row contradiction highlights the original position and clears on exit", function() {
	const puzzle = makePuzzle(6, true, Logos.defaultSymbols);
	puzzle.finishRun = () => {};
	puzzle.newGame(0x4b71b5ed);
	try {
		puzzle.enterSuppose();
		// B, D and E compete for just two columns. No tile has
		// disappeared and every column still has candidates.
		play(puzzle, "B!1 B!2 B!5 B!6 D!1 D!2 D!5 D!6 E!1 E!2 E!5 E!6");
		play(puzzle, "□!2 □!6 ○!6 ○!2 −!6 ÷!1 x!1 x!2");
		puzzle.backOutSuppose();
		const moment = moments(recap(puzzle.moveHistorySnapshot())).find(m => m.kind === "early contradiction");
		assert(moment.start === "1.12" && moment.explain.conflictRow === 1);
		assert(moment.text.includes("B, D, and E"));
		for (const row of puzzle.rows)
			for (const slot of row.slots)
				if (!slot.single)
					puzzle.requestTileAction(slot, slot.value, "place");
		const panel = openHighlights(puzzle);
		const summaries = puzzle.recapSummary.querySelector(".summary-rows").children;
		assert(summaries.some(row => row.children[1].textContent === "Row conflict"));
		const button = panel.querySelectorAll(".detail").find(b =>
			b.textContent === moment.text);
		button.onclick();
		assert(!currentStep(puzzle).event && puzzle.proof.position === 13);
		assert(Logos.proofMessageText(puzzle, currentStep(puzzle).message) === moment.text);
		assert(puzzle.rows[1].elem.classList.contains("pencil-conflict"));
		puzzle.closeProof();
		assert(!puzzle.rows[1].elem.classList.contains("pencil-conflict"));
	} finally {
		puzzle.stopTimer();
		puzzle.say("");
	}
});

Deno.test("a cascade counts automatic placements and allows one discard per eight tiles", function() {
	const puzzle = makePuzzle(6, true, Logos.defaultSymbols);
	try {
		for (const discards of [3, 4]) {
			puzzle.newGame(0);
			const place = slot => puzzle.requestTileAction(slot, slot.value, "place");
			const run = () => recap(puzzle.moveHistorySnapshot()).candidates.find(c => c.kind === "cascade");
			// Five clicks fill a row. Skip the row with a given tile.
			puzzle.rows[0].slots.slice(0, 5).forEach(place);
			const slot = puzzle.rows[5].slots[0];
			for (let i = 1; i <= discards; i++)
				puzzle.requestTileAction(slot, (slot.value + i) % 6, "remove");
			puzzle.rows[1].slots.slice(0, 5).forEach(place);
			puzzle.rows[3].slots.slice(0, 5).forEach(place);
			puzzle.rows[4].slots.slice(0, 4).forEach(place);
			assert(!run());
			place(puzzle.rows[4].slots[4]);
			if (discards === 3) {
				const { start, end, count } = run().facts;
				assert(start === 1 && end === 23 && count === 24);
			} else {
				assert(!run());
			}
		}
	} finally {
		puzzle.stopTimer();
		puzzle.say("");
	}
});

Deno.test("recap joins an indirect run to its opening and skips low scores", function() {
	const before = { domains: [[1, 2, 4, 8, 16, 32], [63, 63, 63, 63, 63, 63]] };
	const states = [before, before, before, {
		row: 1, symbol: 5, column: 4, action: "remove",
		domains: [[1, 2, 4, 8, 16, 32], [61, 61, 61, 61, 61, 2]],
	}];
	const opening = { score: 80, move: 3, kind: "opening", facts: { reach: 12 } };
	const run = { score: 90, move: 1, kind: "indirect sequence", facts: { end: 3 } };
	const selected = moments({ states, candidates: [run, opening] });
	assert(selected.length === 1 && selected[0].start === 1 && selected[0].end === 3);
	assert(selected[0].category === "Cascade");
	assert(selected[0].text.startsWith("After the first placement"));
	assert(!moments({ states, candidates: [{ ...opening, score: 60 }] }).length);
});

Deno.test("a cascade can start in a nested supposition and continue after Apply", async function() {
	const puzzle = makePuzzle(6, true, Logos.defaultSymbols);
	puzzle.finishRun = () => {};
	puzzle.newGame(0);
	try {
		const first = puzzle.rows[0].slots[0], second = puzzle.rows[1].slots[0];
		puzzle.enterSuppose();
		puzzle.requestTileAction(first, (first.value + 1) % 6, "remove");
		puzzle.enterSuppose();
		puzzle.requestTileAction(second, second.value, "place");
		await puzzle.acceptSuppose();
		// The inner Apply alone hasn't tested either move.
		assert(recap(puzzle.moveHistorySnapshot()).states.length === 1);
		await puzzle.acceptSuppose();
		for (const row of puzzle.rows)
			for (const slot of row.slots)
				if (!slot.single)
					puzzle.requestTileAction(slot, slot.value, "place");

		const history = puzzle.moveHistorySnapshot();
		const report = recap(history);
		const run = moments(report).find(m => m.category === "Cascade");
		assert(run.start === "1.1.1" && run.end === report.states.length - 1);
		assert(run.moves[0] === history.events.find(e => e.type === "suppose-move" && e.depth === 2));
		assert(run.moves.at(-1).type === "move" && !run.moves.some(e => e.replay));
		const panel = openHighlights(puzzle);
		panel.querySelectorAll(".detail").find(b => b.textContent === run.text).onclick();
		const note = currentStep(puzzle);
		assert(note.category === "Cascade" && note.heading === "Move 1.1.1");
		assert(note.clock.position === 1 && note.clock.depth === 1);
		assert(note.domains === note.clock.domains);
		puzzle.moveProof(1);
		assert(currentStep(puzzle).heading === "Move 1.1.1");
		puzzle.moveProof(1);
		assert(currentStep(puzzle).heading === "Apply moves");
		puzzle.closeProof();
	} finally {
		puzzle.stopTimer();
		puzzle.say("");
	}
});

Deno.test("Apply Moves cannot supply a recap moment or crowd out a later opening", function() {
	const domains = [[1, 2, 4, 8, 16, 32], [63, 63, 63, 63, 63, 63]];
	const states = [{ domains }, { domains, replay: true }, { domains, replay: true }, { domains }];
	const opening = { score: 80, move: 1, kind: "opening", facts: { reach: 12 } };
	assert(!moments({ states, candidates: [opening] }).length);
	const partial = { ...opening, move: 3, facts: { reach: 11 } };
	assert(!moments({ states, candidates: [partial] }).length);
	const later = { ...opening, move: 3, score: 75 };
	const selected = moments({ states, candidates: [opening, later] });
	assert(selected.length === 1 && selected[0].start === 3);
	assert(selected[0].text === "From here, placements alone could fill the entire board.");
});

Deno.test("recap connects an available placement to the tile discarded from that column", function() {
	const puzzle = makePuzzle(6, true, Logos.defaultSymbols);
	puzzle.finishRun = () => {};
	puzzle.newGame(0xebda0382);
	try {
		play(puzzle, "−@3 VI@4 III@5 I@6 =@4");
		const before = puzzle.positionSnapshot();
		play(puzzle, `
			⚀!1 ⚀!3 ⚀!5 ⚀!6 ⚄!6 ⚄!4 ⚄!2 ⚂!2 ⚂!4 ⚂!5 ⚂!6 IV!3 √@1 ○@1 ⚂@1 ⚀@2
			⚄@3 ⬠!4 ⬠!2 ⬠!6 ⚃!6 ⚃@4 △@5 ◇@2 ▽!6 x@5 D@5 B!6 F!6 F@4 ⚁!5 E@6
			3!4 3!3 3!2 3!1 B@3 A!1 5@1 2@4 4@5 1@3 ÷@2
		`);
		openHighlights(puzzle).querySelectorAll(".detail")[0].onclick();
		const step = puzzle.proof.steps[5];
		assert(puzzle.proof.position === 6 && !step.event && puzzle.proof.steps[6].event.action === "remove");
		assert(Logos.proofMessageText(puzzle, step.message) ===
			"Placing IV in column 1 would force ⚀ into column 2.");
		assert(step.clues.length === 2 && step.clues.every(c => c.display.classList.contains("proof-current")));
		const [first, second] = step.clues;
		const placesDie = m => m.row === 3 && m.symbol === 0 && m.after === 2;
		assert(!Logos.difficultyOpportunities({ clues: [second] }, before.domains).some(placesDie));
		assert(Logos.difficultyOpportunities({ clues: [first] }, before.domains).some(m =>
			m.row === 2 && m.symbol === 3 && m.after === 1));
		before.domains[2][3] = 1;
		assert(Logos.difficultyOpportunities({ clues: [second] }, before.domains).some(placesDie));
		puzzle.closeProof();
	} finally {
		puzzle.stopTimer();
		puzzle.say("");
	}
});

Deno.test("recap finds an essential clue even when other clues offer discards", function() {
	const puzzle = makePuzzle(6, true, Logos.defaultSymbols);
	puzzle.finishRun = () => {};
	puzzle.newGame(0x865169df);
	try {
		play(puzzle, `
			◇@4 IV!5 □!6 ⬠!6 IV!3 IV!1 ⬠!2 □!2 △!3 ▽!3 ○!3 B!6 B!5 B!3 B!1
			⚅!2 ⚄!2 ⚄!6 ⚄!1 5!1 5!3 5!5 A!6 A!5 A!4 =!6 √!6 √!5 √!3 III!4
			F!4 F!6 ⚂!6 4!6 4!5 ○!1 3!6 ÷!6 6!1 6!2 C!5 I!5 II!1 I!4 ⚀!5 ⚀!6
			1!4 1!6 1!2 E!1 +!6 +!5 E!6 D!5 =!5 2!6 6@6
		`);
		const report = recap(puzzle.moveHistorySnapshot());
		const [either, moment] = moments(report);
		assert(either.kind === "either way" && either.start === 54);
		assert(either.text.includes("⚂ and F must go in column 5"));
		assert(report.highlights.get(report.states[54]).length === 2);
		// Don't light up a long proof, or just its first few clues.
		assert(report.highlights.get(report.states[9]).length === 0);
		assert(report.highlights.get(report.states[32]).length === 2);
		assert(moment.kind === "essential clue" && moment.beforeMove && moment.start === 55);
		assert(moment.category === "Bottleneck" && moment.text.includes("Other clues"));
		assert(moment.explain.clues.length === 1);
		assert(report.candidates.find(c => c.kind === moment.kind).detail.startsWith("A — = — 2"));

		play(puzzle, `
			⚄!5 □!3 1@3 3!4 F!3 III!3 E!5 ⚂@5 C!3 C!2 C!1 III@5 A!1 B!2 2!2
			□@5 IV@4 5@2 3!1 4!1 ○@6 I!3 =!4 ⚅!6 +@3 E@2 I@2 ▽@2
		`);
		const panel = openHighlights(puzzle);
		panel.querySelector(".detail").onclick();
		const step = currentStep(puzzle);
		assert(step.category === "Clever move" && step.clues.length === 2);
		assert(step.message.includes("either way") && step.event.symbol === 3);
		puzzle.closeProof();
	} finally {
		puzzle.stopTimer();
		puzzle.say("");
	}
});

Deno.test("recap marks direct placements at the first discard and stays on the recorded path", function() {
	const puzzle = makePuzzle(6, true, Logos.defaultSymbols);
	puzzle.finishRun = () => {};
	puzzle.newGame(0x8587f68a);
	try {
		play(puzzle, `
			I!6 I!1 ⚁!2 1!2 ⬠!2 ÷!6 ÷!1 6!6 6!1 ▽!6 ▽!1 ⚂!6 4!1 B!1 B!6
			E!1 E!2 5!2 √!1 2!3 A!3 □!3 +!1 +!3 +!6 √!6 ⚄!6 −!1 −!5 4!2 △!2
			△!1 B!3 ÷!2 ◇!1 x!1 ⬠!1 5!1 B!2 E!3 E!4 ÷!5 x!6 √@5 III@4 ⚄@5
			I!5 +@2 ⚁@3 1@1 ⬠@3 5@3 △@5 B@4 ÷@3 ◇@2
		`);
		const before = puzzle.positionSnapshot();
		const [bottleneck, next] = moments(recap(puzzle.moveHistorySnapshot()));
		assert(next?.kind !== "essential clue");
		assert(bottleneck.kind === "one-clue bottleneck" && bottleneck.start === 42);
		assert(bottleneck.explain.clues.length === 1);
		play(puzzle, "6!2 F!2 F!1 4!6 2!4 3!4 2!5 3!5 F!5 A!1 A!5");
		play(puzzle, "2!2 V@6 VI@5 4@5 F@3 C!6 A@6 □@6 ⚀!6 ⚀!4 C@1");
		const solved = JSON.stringify(puzzle.moveHistorySnapshot());
		const panel = openHighlights(puzzle);
		const [highlight, button] = panel.querySelectorAll(".detail");
		highlight.onclick();
		assert(puzzle.proof.position === 42);
		assert(puzzle.proofControls.querySelector(".proof-position").textContent === "Bottleneck");
		const [clue] = puzzle.proof.steps[41].clues;
		assert(clue.display.classList.contains("proof-current"));
		puzzle.closeProof();
		assert(panel.querySelectorAll(".kind")[1].textContent === "Missed chance");
		assert(button.textContent.includes("could already be placed"));
		button.onclick();
		const original = puzzle.proof;
		const first = currentStep(puzzle);
		assert(first.heading === "Move 57" && !first.event);
		assert(first.clues.length === 2 && first.clues.every(c => c.display.classList.contains("proof-current")));
		assert(Logos.difficultyOpportunities({ clues: first.clues }, before.domains).some(m =>
			m.row === 0 && m.symbol === 3 && m.after === 1 << 4));
		assert(Logos.proofMessageText(puzzle, first.message) ===
			"Placing 4 in column 5 would force 6 into column 4.");
		puzzle.moveProof(-1);
		assert(JSON.stringify(currentStep(puzzle).domains) === JSON.stringify(before.domains));
		puzzle.moveProof(1);
		puzzle.moveProof(1);
		assert(puzzle.proof === original && currentStep(puzzle).heading === "Move 57");
		assert(Logos.proofMessageText(puzzle, currentStep(puzzle).message) === "Discard 6 from column 2.");
		puzzle.closeProof();
		assert(!puzzle.recapSummary.hidden && JSON.stringify(puzzle.moveHistorySnapshot()) === solved);
	} finally {
		puzzle.stopTimer();
		puzzle.say("");
	}
});

Deno.test("a five-tile chain takes precedence over a higher-scoring synthesized clue", function() {
	const puzzle = makePuzzle(6, true, Logos.defaultSymbols);
	puzzle.newGame(0xe2c7dbb7, false, false, true);
	try {
		play(puzzle, `
			□!6 ○!6 □!1 ○!1 ◇!1 ◇!2 III!6 ⚃!1 II!6 ⚁!1 F!1 F!6 E!6 √!1 1!6 1!1 ⚄!6
			⚄!1 VI!6 D!1 ◇!6 ○!5 ⬠!6 4!6 C!6 ⬠!5 F!5 D!6 VI!5 V!6 V!1 2!1 II!1 ⚁!2
			II!5 II!2 C!3 2!3 2!4 C!4 2!2 C!5 ○!4 ◇!3 4!5 F!4 ⚁!3 5!5 5!6 5!1 5!2
		`);
		const report = recap(puzzle.moveHistorySnapshot());
		const selected = moments(report, undefined, 6);
		const oriented = selected.filter(m => m.start === 41 || m.start === 42);
		assert(oriented.length === 1);
		const [direction] = oriented;
		assert(direction.start === 41 && direction.end === 42 && direction.combined.clues.length === 3);
		assert(direction.text === "Since ○ is left of ◇, C–○–II–◇–2 must run from left to right.");
		for (const [start, end, chain] of [[35, 36, "C–○–II–◇–2"], [48, 51, "⚀–⚄–5–□–⚅"]]) {
			const candidates = report.candidates.filter(c => c.move === start);
			assert(candidates[0].kind === "combined clues");
			const moment = selected.find(m => m.start === start);
			assert(moment.kind === "joined triples" && moment.end === end);
			assert(moment.reasons.every(reason => reason.includes(chain)));
		}
	} finally {
		puzzle.stopTimer();
		puzzle.say("");
	}
});

Deno.test("joined triples explain a run even when a third clue covers the edges", function() {
	const puzzle = makePuzzle(6, true, Logos.defaultSymbols);
	puzzle.finishRun = () => {};
	puzzle.newGame(0x7a84853a);
	try {
		play(puzzle, "4@4 ○!5 ○!6 ○!1 ○!2");
		const report = recap(puzzle.moveHistorySnapshot());
		assert(report.candidates.filter(c => c.kind === "joined triples").length === 1);
		const [moment] = moments(report);
		assert(moment.start === 2 && moment.end === 5 && moment.category === "Clever move");
		assert(moment.text.includes("F–x–○–=–E"));
		assert(moment.reasons.every(reason => reason.includes("only columns 3 and 4")));
		play(puzzle, `
			x!6 =!6 x!1 =!1 E!3 F!3 E!4 F!4 C!6 C!5 C!1 C!2 B!1 B!6 +!6 D!1
			B!2 E!1 −!6 −!5 5!2 x!4 x!2 ○!3 A!6 D!6 A!2 D!2
		`);
		const [, ends] = moments(recap(puzzle.moveHistorySnapshot()));
		assert(ends.start === 30 && ends.end === 33);
		assert(ends.text === "With ○ in column 4, F and E must occupy columns 2 and 6.");
		for (const row of puzzle.rows)
			for (const slot of row.slots)
				if (!slot.single)
					puzzle.requestTileAction(slot, slot.value, "place");
		const panel = openHighlights(puzzle);
		panel.querySelectorAll(".detail")[0].onclick();
		assert(puzzle.proof.position === 2);
		const steps = puzzle.proof.steps.slice(1, 5);
		assert(steps.every(s => s.clues.length === 2 && s.clues === steps[0].clues));
		assert(steps[0].clues.every(c => c.display.classList.contains("proof-current")));
		puzzle.closeProof();
	} finally {
		puzzle.stopTimer();
		puzzle.say("");
	}
});

Deno.test("missed joined triples point to the move that settles the center", function() {
	const puzzle = makePuzzle(6, true, Logos.defaultSymbols);
	puzzle.finishRun = () => {};
	puzzle.newGame(0x825e99ac);
	try {
		play(puzzle, `
			+!6 −!6 +!1 −!1 =!6 B!1 √!6 x!1 ▽!6 ▽!1 D!6 D!1 III!6 III!5 ⚂!6 ⚂!1
			⚄!1 ⚄!6 6!6 6!1 II!6 II!1 2!6 2!1 ▽!2 ▽!5 III!4 II!5 A!6 ⚄!5 ⚅!6
			5!6 ⬠!6 IV!1 ⚃!6 ÷!6 ⚀!6 ⚂@5 ⚃@4 ⚀!2 ÷!2 ÷!4 ÷!5 +!4 +!2 D!3
		`);
		const [either] = moments(recap(puzzle.moveHistorySnapshot())).filter(m => m.kind === "either way");
		assert(either.start === 40 && either.explain.clues.length === 1);
		assert(either.text.includes("If it's ⚅, ⚄ must go in column 2"));
		const find = () => moments(recap(puzzle.moveHistorySnapshot())).find(m => m.kind === "missed center");
		assert(!find());
		play(puzzle, "D!5");
		const missed = find();
		assert(missed.start === 39 && missed.category === "Missed opportunity");
		assert(missed.text === "Only one middle column was left for ⚅.");
		assert(missed.reasons[0] === "⚅ is in the middle of 5–⚄–⚅–6–3. " +
			"Only one middle column is available.");
		for (const row of puzzle.rows)
			for (const slot of row.slots)
				if (!slot.single)
					puzzle.requestTileAction(slot, slot.value, "place");
		const panel = openHighlights(puzzle);
		const buttons = panel.querySelectorAll(".detail");
		Array.from(buttons).find(b => b.textContent === missed.text).onclick();
		const step = currentStep(puzzle);
		const move = puzzle.proof.steps[puzzle.proof.position - 2];
		assert(!step.event && step.domains === move.domains && step.clues.length === 2);
		assert(step.clues.every(c => c.display.classList.contains("proof-current")));
		assert(move.event.symbol === 3 && step.domains[3][5] === 7);
		assert(Logos.proofMessageText(puzzle, step.message) === missed.reasons[0]);
		puzzle.closeProof();
	} finally {
		puzzle.stopTimer();
		puzzle.say("");
	}
});

function checkParityHint(puzzle, masks) {
	const origin = currentStep(puzzle);
	puzzle.showHintView();
	for (const [i, bits] of masks.entries()) {
		const step = currentStep(puzzle);
		assert(step.clues[0] === origin.clues[i] && step.clues[0].display.classList.contains("proof-current"));
		assert(step.domains[step.row][step.symbol] === bits && !step.placement);
		puzzle.moveProof(1);
	}
	assert(currentStep(puzzle).placement && currentStep(puzzle).domain === masks.at(-1));
	assert(puzzle.proofControls.querySelector(".proof-next").disabled);
	puzzle.showHintView();
	assert(currentStep(puzzle) === origin);
}

Deno.test("following an odd-even chain earns a clever move instead of a missed placement", function() {
	const puzzle = makePuzzle(6, true, Logos.defaultSymbols);
	puzzle.newGame(0xd824ba62);
	try {
		play(puzzle, "−@2 F@3 D!2 E!2 A!5 B!5 B!6 D!6 ◇!6 ⚅!6 2!6 2!5 5@1 V@2 x!6 x@4");
		const report = recap(puzzle.moveHistorySnapshot());
		const [parity] = moments(report).filter(m => m.kind === "parity");
		assert(parity.category === "Clever move" && parity.start === 16);
		assert(!report.candidates.some(c => c.kind === "missed parity"));
		for (const row of puzzle.rows)
			for (const slot of row.slots)
				if (!slot.single)
					puzzle.requestTileAction(slot, slot.value, "place");
		openHighlights(puzzle);
		const { initial, steps } = puzzle.recap;
		puzzle.openRecap(initial, steps, steps.findIndex(s => s.heading === "Move 16" && s.hint) + 1);
		checkParityHint(puzzle, [10, 20, 8]);
	} finally {
		puzzle.stopTimer();
		puzzle.say("");
	}
});

Deno.test("neighbors in a mixed triple cover the middle of three slots", function() {
	const puzzle = makePuzzle(6, true, Logos.defaultSymbols);
	puzzle.newGame(0xd824ba62);
	try {
		play(puzzle, "−@2 F@3 D!2 E!2 A!5");
		assert(!moments(recap(puzzle.moveHistorySnapshot())).length);
		play(puzzle, `
			B!5 B!6 D!6 ◇!6 ⚅!6 2!6 2!5 5@1 V@2 x!6 2!3 III!6
			▽!1 ▽!2 ▽!5 △!3 ◇!3 ⬠!2 ○!2 □!2 ▽!4 ⬠!4 ○!4 □!4
		`);
		// The shapes on opposite sides of F are not neighbors.
		const selected = moments(recap(puzzle.moveHistorySnapshot()));
		assert(selected.length === 2);
		const [pair, parity] = selected;
		assert(parity.kind === "missed parity" && parity.start === 15);
		assert(parity.explain.clues.length === 3 && parity.explain.column === 3);
		assert(parity.reasons[0] === "◇ is next to F, so it needs an even column. " +
			"That puts 4 in an odd column and x in the only remaining even one.");
		assert(pair.start === 5 && pair.end === 6 && pair.explain.clues.length === 1);
		assert(pair.text === "D and E must be neighbors, so one of them must be in column 5.");
	} finally {
		puzzle.stopTimer();
		puzzle.say("");
	}
});

Deno.test("a reversible triple needs room for another tile and covers a shared column", function() {
	const puzzle = makePuzzle(6, true, Logos.defaultSymbols);
	puzzle.finishRun = () => {};
	puzzle.newGame(0xf7c64a54);
	try {
		play(puzzle, `
			2@4 1!5 1!3 1!1 IV!2 IV!4 IV!6 ÷!1 +!6 −!6 +!1 −!1 √!6 √!1 5!6 5!1 √!5 ⚁!5
			√!2 A!3 A!2 A!1 F!5 F!6 C!6 D!6 F!1 ○!6 ○!5 ○!1 ○!2 B!3 C!3 B!4 C!4 D!1 D!2
			D!5 E!3 4!5 +!2 B!1 ⚁!3 +!4 ○!3 B!5 B@6 C@2 F@3 +@5 −@3 4!2 4!6 1@6 IV@5 ÷@6
			II!6 III!6 5!2 ⚃@3 ⚀!6 ⬠@5 ⚅!6 ◇!6 6!5 VI!4 ▽!6 V!3 V!1 III!2 II!1 6!1 ⚀!1
			V!6 V!4 x@1 III!1 I!3 VI!3 □!3 □!2 ▽!1 ▽!3 II@3 6@3 ⚀@5 ⚁@6 ◇@3 ⚅@2 △@1 VI@6
		`);
		const [blocked, middle, overlap] = moments(recap(puzzle.moveHistorySnapshot()));
		assert(blocked.start === 23 && blocked.text === "F in column 5 would leave no room for A.");
		assert(middle.start === 28 && middle.end === 31);
		// The third span is possible only with D on the left.
		assert(overlap.start === 39 && overlap.text === "All three positions of C–F–D cover column 3.");
		const panel = openHighlights(puzzle);
		const buttons = panel.querySelectorAll(".detail");
		for (const [index, moment] of [[0, blocked], [2, overlap]]) {
			buttons[index].onclick();
			const step = puzzle.proof.steps[moment.start - 1];
			assert(puzzle.proof.position === moment.start && step.clues.length === 1);
			assert(step.clues[0].display.classList.contains("proof-current"));
			assert(Logos.proofMessageText(puzzle, step.message) === moment.reasons[0]);
			puzzle.closeProof();
		}
		const { initial, steps } = puzzle.recap;
		puzzle.openRecap(initial, steps, steps.findIndex(s => s.heading === "Move 51" && s.hint) + 1);
		checkParityHint(puzzle, [21, 42, 1]);
	} finally {
		puzzle.stopTimer();
		puzzle.say("");
	}
});

Deno.test("an order clue resolves both edge discards without a hypothetical", function() {
	const puzzle = makePuzzle(6, true, Logos.defaultSymbols);
	puzzle.newGame(0x4b71b5ed);
	try {
		play(puzzle, "II@1 2@1 □!2 □!6 B!2 B!1 C!1 B!6 C!6 E!1 A!1 A!2 F!6 F!5");
		const [moment] = moments(recap(puzzle.moveHistorySnapshot()));
		assert(moment.start === 13 && moment.end === 14 && !moment.collision);
		assert(moment.category === "Clever move" && moment.combined.clues.length === 2);
		assert(moment.text === "C is left of A, so the order must be F–C–A.");
	} finally {
		puzzle.stopTimer();
		puzzle.say("");
	}
});

Deno.test("an ordered triple explains other tiles' discards ahead of a shortcut", function() {
	const puzzle = makePuzzle(6, true, Logos.defaultSymbols);
	puzzle.finishRun = () => {};
	puzzle.newGame(0x4b71b5ed);
	try {
		play(puzzle, `
			II@1 2@1 □!2 □!6 B!2 B!1 C!1 B!6 C!6 E!1 A!1 A!2 F!6 F!5 ○!6 ○!2
			−!6 ÷!1 x!1 x!2 x!3 √@1 3@2 ▽@3 E!2 F!4 C!5 A!6 ⚀!6 III!2 I!2 I!3
			I!6 III!4 III!5 V!2 V!4 B!3 x!4 A!5 C!4 D!2 D!3 E!3 F!3 5!6 5!5
			⚃!5 ⚃!6 ⚄!1 ⚅@1 ⬠!2 ÷!2 =!6 =!5 4!4 4!5 1!3 V!5 ⚃!4 ⚃!3 C@3
			5@4 ○@4 V@3 I@4 4@3 1@6 =!3 ⚄!4 ⚄!3 VI@5 ⚄@5 ⚁@3 ÷!5 ÷!3 x@6 −!5
		`);
		const report = recap(puzzle.moveHistorySnapshot());
		assert(report.candidates[0].kind === "shortcut" && report.candidates[0].move === 42);
		const selected = moments(report);
		assert(selected.length === 2 && selected[0].start === 13);
		const overlap = selected[1];
		assert(overlap.start === 42 && overlap.end === 45);
		assert(overlap.text === "Both positions of F–C–A cover columns 2 and 3.");
		const panel = openHighlights(puzzle);
		panel.querySelectorAll(".detail")[1].onclick();
		assert(puzzle.proof.position === 42);
		const steps = puzzle.proof.steps.slice(41, 45);
		assert(steps.every(s => s.category === "Clever move" && s.clues.length === 2));
		assert(Logos.proofMessageText(puzzle, steps[0].message) ===
			"F–C–A fits in columns 1–3 or 2–4, so D cannot be in column 2.");
		assert(Logos.proofMessageText(puzzle, steps[3].message).endsWith("F cannot be in column 3."));
		puzzle.closeProof();
	} finally {
		puzzle.stopTimer();
		puzzle.say("");
	}
});

Deno.test("recap links a nested deduction to its original moves before Apply", async function() {
	const puzzle = makePuzzle(6, true, Logos.defaultSymbols);
	puzzle.finishRun = () => {};
	puzzle.newGame(0x4b71b5ed);
	try {
		play(puzzle, "II@1 2@1 □!2 □!6 B!2 B!1 C!1 B!6 C!6 E!1");
		puzzle.enterSuppose();
		play(puzzle, "A!1");
		puzzle.enterSuppose();
		play(puzzle, "A!2 F!6 F!5");
		await puzzle.acceptSuppose();
		await puzzle.acceptSuppose();
		const selected = moments(recap(puzzle.moveHistorySnapshot()));
		assert(selected.length === 1);
		const [moment] = selected;
		assert(moment.start === "11.1.2" && moment.end === "11.1.3");
		assert(moment.text.includes("F–C–A"));
		for (const row of puzzle.rows)
			for (const slot of row.slots)
				if (!slot.single)
					puzzle.requestTileAction(slot, slot.value, "place");
		assert(puzzle.gameOver);
		const buttons = openHighlights(puzzle).querySelectorAll(".detail");
		buttons[0].onclick();
		assert(puzzle.proof.position === 13);
		for (const step of puzzle.proof.steps.slice(12, 14)) {
			assert(step.event.type === "suppose-move" && step.category === "Clever move");
			assert(step.clues.length === 2 && Logos.proofMessageText(puzzle, step.message).includes("F–C–A"));
		}
		puzzle.closeProof();
	} finally {
		puzzle.stopTimer();
		puzzle.say("");
	}
});

Deno.test("a repeated relationship does not bring back an abandoned supposition", function() {
	const puzzle = makePuzzle(6, true, Logos.defaultSymbols);
	puzzle.newGame(0x5bd73f75, false, false, true);
	try {
		play(puzzle, `
			⚃!2 III!3 III!1 IV!2 IV!1 IV!6 −!5 −!1 ⚅!6 VI!1 C!6 C!1 −!6 III!2
			5!2 +!6 I!1 √!6 √!1 ⬠!2 □!1 C!3 E!1 ⚀!6 A!2 ○!2 =!6 =!1
		`);
		puzzle.enterSuppose();
		play(puzzle, "II@1 √@2 =@3 IV@5 III@6 +!5");
		puzzle.rejectSuppose();
		play(puzzle, "▽@2 =!2 √!2 ÷!4 D!6 D!2 D!1 II!4 VI!2 ⚂!1");
		puzzle.enterSuppose();
		play(puzzle, "I@2 +@1 √@3");
		puzzle.moveSuppose(-1);
		play(puzzle, "√!3 ⚂!2 ÷!5");
		puzzle.backOutSuppose();
		const history = puzzle.moveHistorySnapshot();
		const report = recap(history);
		const repeated = report.candidates.find(c => c.trial && c.kind === "combined clues");
		// Even if the abandoned deduction ranks first, prefer the use
		// of the same relationship that survived on the main board.
		const candidates = [{ ...repeated, score: 100 }, ...report.candidates.filter(c => c !== repeated)];
		const selected = moments({ ...report, candidates });
		assert(selected.map(m => m.start).join() === "14,33");
		assert(selected[1].text.includes("÷ and √"));
		const steps = puzzle.recapSteps(history, report, selected);
		assert(steps.at(-1).heading === "Move 39");
		assert(steps.some(s => s.heading === "Move 29.1"));
	} finally {
		puzzle.stopTimer();
		puzzle.say("");
	}
});

Deno.test("distinct clever moves of the same kind can share the recap", function() {
	const states = [{}, {}, {}, {}, {}];
	const candidates = [3, 2, 4, 1].map((move, i) =>
		({ kind: "either way", score: 90 - i, move, facts: {
			row: 0, symbols: [0, 1], column: 0, clues: [{}], placement: { row: 1, symbol: i, column: 1 },
		} }));
	const selected = moments({ states, candidates });
	assert(selected.map(m => m.start).join() === "2,3,4");
});

Deno.test("a direct explanation must cover the collision and use each move's starting board", function() {
	const states = [
		{ domains: [[63, 63, 63, 63, 63, 63], [14, 63, 63, 63, 63, 63]] },
		{ domains: [[59, 63, 63, 63, 63, 63], [6, 63, 63, 63, 63, 63]],
			action: "remove", row: 0, symbol: 0, column: 2 },
		{ action: "remove", row: 0, symbol: 0, column: 1 },
	];
	const collision = { kind: "two-clue collision", score: 73, move: 1, facts: { end: 2 } };
	const direct = { kind: "combined clues", score: 71, move: 1,
		facts: { end: 1, result: { kind: "triple", vars: [0, 2, 6] }, clues: [{}, {}] } };
	const report = { states, candidates: [collision, direct] };
	assert(moments(report)[0].collision);
	direct.facts.end = 2;
	const [moment] = moments(report);
	assert(moment.reasons[0].endsWith("1 cannot be in column 3."));
	assert(moment.reasons[1].endsWith("1 cannot be in column 2."));
	// If a tile two columns away is still possible, the distance alone
	// no longer explains the discard.
	states[0].domains[1][0] |= 1;
	assert(!moments(report)[0].reasons);
});

Deno.test("recap keeps hypothetical collisions and shortcut alternatives out of the recorded replay", function() {
	const puzzle = makePuzzle(6, true, Logos.defaultSymbols);
	puzzle.finishRun = () => {};
	puzzle.newGame(0x7a317ee2);
	try {
		play(puzzle, `
			E!6 E!1 I!1 I!6 2!6 5!6 2!1 5!1 E!2 B!6 C!6 C!1 ◇!6 ◇!1 x!1 x!2
			x!3 ○!1 ○!2 ⚃!2 ⚃!1 V!1 V!2 V!6 ⚄!1 ⚅!6 ⚅!1 +!1 +!6 4!1 4!2 4!3
			2!5 B!5 C!5 ○!6 ⚃!6 △!6 △!1 ▽!6 ▽!5 2!4 ○!3 ⚃!3 6!2 6!3 I!5 6!6
			3!6 3!5 II!5 II!6 II!3 3!1 =!1 =!2 ÷!3 A!1 A!2 A!3 A!4 =!6 VI!1 VI!2
			VI!3 B!3 □!3 ⚁!1 ⚁!2 ⚁!3 ⚁!4 ⚂!6 ◇!5 ◇!4 F!2 F!3 △!5 F!6 □!1 ⬠!2
			⬠!3 ⬠!6 E@5 C@4 ⚁@6 x@6 ⚄@4 ○!4 2@3 ◇@3
		`);
		const before = puzzle.positionSnapshot();
		// Leave out the clever ⚀!2 discard, which would supersede the shortcut.
		play(puzzle, "5!5 III!6 III!5 III!2 √!2 I!3 IV!4 V!4 VI!4 III!4 IV!2 6!4 +!2 +!4");
		const report = recap(puzzle.moveHistorySnapshot());
		const selected = moments(report);
		const direct = selected.find(m => m.kind === "combined clues");
		assert(direct.start === 53 && direct.text === "I and II must be two columns apart, with 2 between them.");
		assert(direct.reasons[0] === "The clues put II and I two columns apart, so II cannot be in column 3.");
		const fallback = moments({ ...report, candidates: report.candidates.filter(c =>
			c.kind !== "combined clues") }).find(m => m.collision);
		assert(fallback.start === 53 && fallback.collision.other.symbol === 0);
		const opening = selected.find(m => m.kind === "narrow opening");
		assert(opening.start === 82 && opening.opening.wave.round === 8 && opening.opening.finish);
		const moment = selected.find(m => m.kind === "shortcut");
		assert(moment.start === 91 && moment.end === 104);
		assert(moment.available.length === 2 && moment.text.includes("V and 4"));
		for (const { row, symbol, column, clue } of moment.available)
			assert(Logos.difficultyOpportunities({ clues: [clue] }, before.domains).some(m =>
				m.row === row && m.symbol === symbol && m.after === 1 << column));

		play(puzzle, "+!5 ÷!1 ÷!5 ⬠@1 △@2 4@6 =@5 VI@6 V@5 5!4 √@1 ⚂@3 III@1 II@2 ÷@2 6@5");
		const recorded = JSON.stringify(puzzle.moveHistorySnapshot());
		puzzle.postGameRecaps = true;
		puzzle.prepareRecap();
		const rows = puzzle.recapSummary.querySelector(".summary-rows");
		rows.children[0].onclick();
		const heading = puzzle.proofControls.querySelector(".proof-position");
		assert(heading.textContent === "Clever move · 53");
		const discard = puzzle.proof.steps[puzzle.proof.position - 1];
		assert(discard.clues.length === 2 && !discard.hypothetical);
		assert(Logos.proofMessageText(puzzle, discard.message) === direct.reasons[0]);
		puzzle.closeProof();

		rows.children[1].onclick();
		assert(heading.textContent === "Bottleneck");
		puzzle.moveProof(1);
		assert(heading.textContent === "Recap · Move 82");
		for (let i = 82; i < 91; i++)
			puzzle.moveProof(1);
		assert(heading.textContent === "Missed chance");
		assert(currentStep(puzzle).message.endsWith("with one clue each."));
		const start = currentStep(puzzle);
		puzzle.showHintView();
		while (puzzle.proof.position < puzzle.proof.steps.length)
			puzzle.moveProof(1);
		for (const { row, symbol, column } of moment.available)
			assert(currentStep(puzzle).domains[row][symbol] === 1 << column);
		puzzle.showHintView();
		assert(currentStep(puzzle) === start);
		puzzle.moveProof(1);
		assert(heading.textContent === "Recap · Move 91");
		puzzle.moveProof(1);
		assert(heading.textContent === "Recap · Move 92");
		puzzle.closeProof();

		// Exercise the alternative proof with the displayed copies of the clues.
		const collision = fallback.collision;
		const clues = collision.clues.map(c => puzzle.clues[report.puzzle.clues.indexOf(c)]);
		const trial = puzzle.recapCollision(report.states[52], discard, { ...collision, clues });
		puzzle.openRecap(report.states[0], [...trial, discard], 1);
		for (let i = 0; i < 3; i++) {
			const step = puzzle.proof.steps[puzzle.proof.position - 1];
			assert(heading.textContent === "What if? · Move 53");
			assert(step.chalkSelections.length === i + 1);
			if (i)
				assert(step.clues[0].display.classList.contains("proof-current"));
			puzzle.moveProof(1);
		}
		assert(heading.textContent === "Clever move · 53");
		assert(puzzle.proof.steps[puzzle.proof.position - 1].event.action === "remove");
		puzzle.showMoves();
		assert(!puzzle.proof.steps.some(step => step.hypothetical));
		puzzle.closeProof();
		assert(JSON.stringify(puzzle.moveHistorySnapshot()) === recorded);
	} finally {
		puzzle.stopTimer();
		puzzle.say("");
	}
});

Deno.test("recap follows the recorded clock across pauses, Suppose and Zen", function() {
	const puzzle = makePuzzle(6, true, Logos.defaultSymbols);
	const now = Date.now;
	let time = 100000;
	Date.now = () => time;
	try {
		puzzle.newGame(0x4b71b5ed);
		time += 2000;
		play(puzzle, "II@1");
		puzzle.togglePause();
		time += 60000;
		puzzle.togglePause();
		puzzle.enterSuppose();
		time += 3000;
		play(puzzle, "2@1");
		puzzle.backOutSuppose();
		puzzle.applyPracticeMode(true);
		time += 2000;
		play(puzzle, "2@1");
		const history = puzzle.moveHistorySnapshot();
		assert(puzzle.recapSteps(history).length === 2);
		const entry = history.events.find(e => e.type === "suppose-move");
		const steps = puzzle.recapSteps(history, null, [{ entry, moves: [] }]);
		assert(steps[1].event.elapsed === 65000 && steps[1].event.timerElapsed === 5000);
		assert(steps.at(-1).event.timerElapsed === null);
		puzzle.gameOver = true;
		puzzle.openRecap(history.initial, steps, 0);
		assert(puzzle.timerText.textContent === "0:00");
		puzzle.moveProof(1);
		assert(puzzle.timerText.textContent === "0:02");
		puzzle.moveProof(1);
		assert(puzzle.timerText.textContent === "0:05");
		puzzle.moveProof(2);
		assert(puzzle.timer.classList.contains("zen"));
		puzzle.moveProof(-1);
		assert(!puzzle.timer.classList.contains("zen") && puzzle.timerText.textContent === "0:05");
		puzzle.closeProof();
		assert(puzzle.timer.classList.contains("zen"));
		assert(puzzle.timerTimeout === null && puzzle.timerElapsed === 5000);
	} finally {
		Date.now = now;
		puzzle.stopTimer();
		puzzle.say("");
	}
});

Deno.test("unlocked analysis can open before a solo puzzle starts", function() {
	const puzzle = makePuzzle(6, true, Logos.defaultSymbols);
	puzzle.clear();
	const seed = puzzle.options.querySelector("#game-seed");
	const display = puzzle.options.querySelector("#seed-difficulty");
	seed.value = "";
	puzzle.options.hidden = true;
	puzzle.analysisUnlocked = false;
	puzzle.toggleOptions();
	assert(display.disabled && !display.textContent);
	puzzle.openAnalysis();
	assert(puzzle.analysis.hidden && !puzzle.analysisClicks);
	puzzle.analysisUnlocked = true;
	seed.value = "abc";
	puzzle.updateSeedDifficulty();
	assert(display.disabled && !display.textContent);
	seed.value = "";
	puzzle.actionController = {};
	puzzle.updateSeedDifficulty();
	assert(display.disabled && !display.textContent);
	puzzle.actionController = null;
	puzzle.updateSeedDifficulty();
	assert(!display.disabled && display.textContent === "Puzzle analysis…");
	puzzle.openAnalysis();
	assert(puzzle.analysis.open && puzzle.options.hidden && puzzle.seed === undefined);
	assert(!puzzle.analysis.querySelector(".analysis-load").hidden);
	for (const name of ["summary", "copy", "copy-moves", "removed"])
		assert(puzzle.analysis.querySelector(".analysis-" + name).hidden);
	puzzle.analysis.listeners.cancel({ target: puzzle.analysis.querySelector("#analysis-history") });
	assert(puzzle.analysis.open);
	puzzle.analysis.listeners.cancel({ target: puzzle.analysis, preventDefault() {} });
	assert(puzzle.analysis.hidden && puzzle.timerTimeout === null);
});

Deno.test("a local moves fragment restores a completed game unless another game starts", async function() {
	const puzzle = makePuzzle(6, true, Logos.defaultSymbols);
	puzzle.finishRun = () => {};
	puzzle.newGame(0xf80b5ea7);
	try {
		for (const row of puzzle.rows)
			for (const slot of row.slots)
				if (!slot.single)
					puzzle.requestTileAction(slot, slot.value, "place");
		const history = puzzle.moveHistorySnapshot();
		const compressed = new Blob([JSON.stringify(history)]).stream().pipeThrough(new CompressionStream("gzip"));
		const bytes = new Uint8Array(await new Response(compressed).arrayBuffer());
		const moves = bytes.toBase64({ alphabet: "base64url" });
		puzzle.postGameRecaps = true;
		assert(!await puzzle.loadURLSeed("https://example.com/#moves=" + moves));
		assert(!await puzzle.loadURLSeed("file:///index.html#room=test&moves=" + moves));
		const url = "file:///index.html#moves=" + moves;
		const pending = puzzle.loadURLSeed(url);
		puzzle.newGame(1, true);
		assert(!await pending);
		assert(await puzzle.loadURLSeed(url));
		assert(puzzle.seed === 0xf80b5ea7 && puzzle.gameOver && !puzzle.scoreEligible);
		assert(puzzle.analysis.hidden && !puzzle.recapSummary.hidden && puzzle.recap);
		assert(JSON.stringify(puzzle.moveHistorySnapshot()) === JSON.stringify(history));
		puzzle.showMoves();
		const first = puzzle.proof.position;
		document.listeners.keydown({ key: "ArrowRight", preventDefault() {} });
		assert(puzzle.proof.position === first + 1);
		document.listeners.keydown({ key: "ArrowLeft", preventDefault() {} });
		assert(puzzle.proof.position === first && puzzle.timerTimeout === null);
		puzzle.closeProof();
	} finally {
		puzzle.stopTimer();
		puzzle.say("");
	}
});

Deno.test("loading a completed history replaces the current solo puzzle in analysis", async function() {
	const puzzle = makePuzzle(6, true, Logos.defaultSymbols);
	puzzle.finishRun = () => {};
	puzzle.newGame(0xf80b5ea7);
	const viewer = makePuzzle(6, true, Logos.defaultSymbols);
	viewer.postGameRecaps = true;
	viewer.finishRun = () => { throw new Error("replay recorded an outcome"); };
	viewer.newGame(0x1234);
	viewer.toggleOptions();
	viewer.showAnalysis();
	const input = viewer.analysis.querySelector("#analysis-history");
	const error = viewer.analysis.querySelector(".analysis-error");
	const load = history => {
		input.files = [new File([JSON.stringify(history)], "history.json")];
		input.value = "history.json";
		return viewer.loadMoveHistory(input);
	};
	try {
		play(puzzle, `
			6!6 ⚀!1 ⚀!6 ⚅!1 E!1 E!6 VI!6 VI!1 II!1 II!6 5!6 5!1 6!1 VI!5 F!6
			C!6 ÷!6 ○!6 ○!1 −!6 ⬠!1 A!6 A!5 A!1 1!6 1!1 ▽!1 −!5 V!6 V!1 △!1
			△!6 5!2 I!6 x!1 II!2 II!5 F!3 F!4 C!2 C!1 C!5
		`);
		const incomplete = puzzle.moveHistorySnapshot();
		const [combined] = moments(recap(incomplete));
		assert(combined.combined.rounds === 7 && combined.start === 40 && combined.end === 42);
		const previous = viewer.gameIdentity;
		await load(incomplete);
		assert(!error.hidden && error.textContent.includes("completed puzzle"));
		assert(viewer.gameIdentity === previous && input.value === "");
		play(puzzle, `
			B!6 B!1 VI@2 II@3 C@3 ÷@1 ○!2 √!5 ⚀!3 ⚀!2 △!2 △!3 B!2 √!4 A@2
			⚁!2 ⚁!1 ⚁!3 ⚃!4 ⚄!4 ⚅!4 ⚂!4 ⚃!5 ⚄!5 ⚅!5 ⚂!5 ⚁!6 ⬠!4 ⬠!5 2!3
			2!2 4!4 4!5 4!2 4!1 6!2 ▽!2 ▽!3 ⚅!2 ⚅!3 ⚀!5 ⚂@3 I@5 B@4 △@4 ⬠!3
			⚄@2 4@6 1!4 □!5 □!3 □!1 √@2 ⬠!2 6!3 =!3 =!4 6!5 −!4 =@5 1@3 x@6 IV!6
		`);
		const history = puzzle.moveHistorySnapshot();
		const duplicate = { ...history, events: [history.events[0], ...history.events] };
		await load(duplicate);
		assert(!error.hidden && error.textContent.includes("recorded position"));
		assert(viewer.gameIdentity === previous);
		viewer.actionController = {};
		await load(history);
		assert(viewer.gameIdentity === previous);
		viewer.actionController = null;
		await load(history);
		assert(error.hidden && input.value === "" && viewer.seed === puzzle.seed);
		assert(viewer.gameOver && !viewer.scoreEligible && viewer.analysis.hidden && !viewer.timerTimeout);
		assert(JSON.stringify(viewer.moveHistorySnapshot()) === JSON.stringify(history));
		const list = viewer.highlightsMenu.querySelector(".recap-moments");
		assert(list.querySelectorAll(".detail").length === 1 && !viewer.recapSummary.hidden);
		list.querySelector(".detail").onclick();
		for (let i = 40; i <= 42; i++) {
			const step = viewer.proof.steps[i - 1];
			assert(step.clues.length === 2 && step.clues.every(c => c.display.classList.contains("proof-current")));
			assert(Logos.proofMessageText(viewer, step.message).includes("C and II share a column"));
			viewer.moveProof(1);
		}
		viewer.closeProof();
		assert(viewer.timerText.textContent === "—");

		// Older exports only have wall-clock offsets.
		delete history.initial.timerElapsed;
		for (const [i, event] of history.events.entries()) {
			delete event.timerElapsed;
			event.elapsed = (i + 1) * 2000;
		}
		viewer.showAnalysis();
		await load(history);
		list.querySelector(".detail").onclick();
		assert(viewer.timerText.textContent === "1:20" && viewer.timer.title.includes("pauses"));
		viewer.moveProof(-1);
		assert(viewer.timerText.textContent === "1:18");
		viewer.closeProof();
		assert(viewer.timerText.textContent === "—" && viewer.timerTimeout === null);
		viewer.closeAnalysis();
	} finally {
		for (const game of [puzzle, viewer]) {
			game.stopTimer();
			game.say("");
		}
	}
});
