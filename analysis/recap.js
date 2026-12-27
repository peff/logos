import "../synthesis.js";
import "../recap.js";
import { loadGame, validatePosition, clueText } from "./puzzle.js";

const game = await loadGame();
const engine = globalThis.LogosRecap(game);

export function recap(history) {
	const { initial } = history;
	if (history.version !== 1 || !Array.isArray(history.events))
		throw new Error("expected a version 1 move history");
	const seed = game.parseSeed(initial.seed);
	if (seed === null)
		throw new Error("invalid seed");
	const puzzle = game.puzzleFromSeed(seed);
	validatePosition(game, puzzle, initial);
	if (initial.extreme) {
		const original = puzzle.clues;
		const indices = game.extremeClueIndices(puzzle);
		if (!indices)
			throw new Error("seed has no extreme variant");
		puzzle.clues = [...indices, ...initial.revealedClues]
			.map(i => original[i]);
	}
	return engine.recap(history, puzzle,
		e => validatePosition(game, puzzle, { ...e, generatorVersion: initial.generatorVersion }),
		clue => clueText(game, puzzle, clue));
}

function printReport(history, { states, candidates }, elapsed) {
	console.log(history.initial.seed + (history.initial.extreme ? " Extreme" : "") +
		" — " + (states.length - 1) + " moves, " + elapsed.toFixed(1) + " ms");
	for (const { score, move, kind, detail } of candidates)
		console.log(String(score).padStart(3), "#" + move, move ? engine.label(states[move]) : "initial",
			kind, "—", detail);
}

if (import.meta.main) {
	try {
		const history = JSON.parse(await new Response(Deno.stdin.readable).text());
		const start = performance.now();
		const report = recap(history);
		printReport(history, report, performance.now() - start);
	} catch (error) {
		console.error("recap: " + error.message);
		Deno.exitCode = 1;
	}
}
