import { moments, recap } from "./recap.js";
import { loadGame } from "./puzzle.js";
import { catalogue, matchHistory } from "./synthesis.js";

const game = await loadGame();

function assert(ok) {
	if (!ok)
		throw new Error("assertion failed");
}

Deno.test("shared middle and distinct letters force opposite ends", () => {
	const puzzle = game.puzzleFromSeed(0xf80b5ea7);
	const triples = ["÷ VI C", "F VI II", "V II A"];
	puzzle.clues = puzzle.clues.filter(c => triples.includes(game.clueSlots(c).map(s =>
		game.defaultSymbols[puzzle.rows.indexOf(s.row)][s.value]).join(" ")));
	assert(puzzle.clues.length === 3);
	const entries = catalogue(puzzle);
	function sizes(kind, ...vars) {
		return entries.filter(e => e.result.kind === kind && String(e.result.vars) === String(vars))
			.map(e => e.sources.length).join();
	}
	assert(sizes("same", 8, 13) === "2"); // C above II, even without V II A
	assert(sizes("same", 11, 32) === "2"); // F above ÷
	assert(sizes("triple", 6, 8, 16) === "3"); // A C V requires all three
	assert(!sizes("beside", 8, 17)); // already given by ÷ VI C
});

function history(seed, domains, row, symbol, columns) {
	const placements = Array(6).fill(0);
	const initial = { seed, generatorVersion: game.puzzleGeneratorVersion, domains, placements, revealedClues: [] };
	const events = columns.map(column => {
		domains = game.copyDomains(domains);
		domains[row][symbol] &= ~(1 << column);
		return { type: "move", action: "remove", row, symbol, column, domains, placements };
	});
	return { version: 1, initial, events };
}

Deno.test("both two-clue explanations cover the run of C discards", () => {
	const matches = matchHistory(history("f80b5ea7", [
		[30,63,63,63,28,30], [14,63,31,63,30,19], [31,12,63,63,30,14],
		[30,63,63,63,63,62], [30,62,63,63,62,30], [63,15,31,62,63,63],
	], 1, 2, [1, 0, 4]));
	assert(matches.length === 3);
	for (const { choices } of matches) {
		const pairs = choices.filter(c => c.entry.sources.length === 2 && c.direct);
		assert(pairs.some(c => String(c.entry.result.vars) === "8,13"));
		assert(pairs.some(c => String(c.entry.result.vars) === "8,17,11"));
	}
});

Deno.test("discarding minus from column two needs three printed clues", () => {
	const run = history("6cd6f89c", [
		[30,63,30,63,62,55], [63,63,63,56,31,30], [63,63,62,30,28,63],
		[31,63,30,63,7,62], [55,63,63,15,31,63], [63,14,28,63,63,30],
	], 5, 1, [1]);
	const [{ choices }] = matchHistory(run);
	assert(choices.length === 1 && choices[0].entry.sources.length === 3);
	assert(String(choices[0].entry.result.vars) === "16,31,32");
	const [moment] = moments(recap(run));
	assert(moment.combined.clues.length === 3 && moment.combined.rounds === 6);
	assert(moment.text.includes("− sits directly between V and ÷"));
	run.events[0].replay = true;
	assert(!moments(recap(run)).length);
	assert(!matchHistory(run).length);
});
