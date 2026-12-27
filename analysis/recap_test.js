import { assert, Logos, makePuzzle } from "../tests/helpers.js";
import { recap } from "./recap.js";

function play(puzzle, moves) {
	for (const move of moves.trim().split(/\s+/)) {
		const [, tile, action, column] = move.match(/^(.+)([!@])([1-6])$/);
		const row = Logos.defaultSymbols.findIndex(symbols => symbols.includes(tile));
		puzzle.requestTileAction(puzzle.rows[row].slots[column - 1],
			Logos.defaultSymbols[row].indexOf(tile), action === "!" ? "remove" : "place");
	}
}

Deno.test("recap finds a common consequence and a proof independent of Suppose", function() {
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
		assert(candidates[0].kind === "independent sequence" && candidates[0].move === 82);
		assert(candidates[0].detail.includes("established #85"));

		// Rewinding past the repeated moves removes them from the active branch.
		const leave = history.events.findIndex(e => e.type === "suppose-leave");
		history.events.splice(leave, 0, { type: "suppose-rewind", position: 6 });
		assert(!recap(history).candidates.some(c => c.kind === "independent sequence"));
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
		const { candidates } = recap(puzzle.moveHistorySnapshot());
		assert(candidates.some(c => c.detail.includes("depth 1, 2 steps, left")));
		assert(candidates.some(c => c.detail.includes("depth 2, 1 step, applied")));
		assert(!candidates.some(c => c.kind === "independent sequence"));
	} finally {
		puzzle.stopTimer();
		puzzle.say("");
	}
});
