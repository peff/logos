import "../synthesis.js";
import "../recap.js";
import { loadGame, validatePosition, clueText } from "./puzzle.js";

const game = await loadGame();
const engine = globalThis.LogosRecap(game);
export const moments = engine.moments;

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
	// As in the game's replay, failed attempts don't advance the board
	// or move number. Keep tentative moves, including wrong assumptions.
	const events = history.events.filter(e => e.type !== "move" ||
		(puzzle.rows[e.row].slots[e.column].value === e.symbol) === (e.action === "place"));
	return engine.recap({ ...history, events }, puzzle,
		e => validatePosition(game, puzzle, { ...e, generatorVersion: initial.generatorVersion }),
		clue => clueText(game, puzzle, clue));
}

function printMoments(history, report) {
	const { initial } = history;
	const level = initial.extreme ? "extreme" :
		game.difficultyRating(game.measureDifficulty(report.puzzle)).level;
	console.log(initial.seed + " — " + level);
	for (const { category, start, end, text } of moments(report)) {
		const range = start === end ? "Move " + start : "Moves " + start + "–" + end;
		console.log("  " + category + " · " + range + " — " + text);
	}
}

function printReport(history, { states, candidates }, elapsed) {
	console.log(history.initial.seed + (history.initial.extreme ? " Extreme" : "") +
		" — " + (states.length - 1) + " moves, " + elapsed.toFixed(1) + " ms");
	for (const { score, move, kind, detail, trial } of candidates) {
		const event = (trial?.states || states)[move];
		const number = trial ? trial.prefix + "." + event.position : move;
		console.log(String(score).padStart(3), "#" + number, move ? engine.label(event) : "initial",
			kind, "—", detail);
	}
}

if (import.meta.main) {
	try {
		const history = JSON.parse(await new Response(Deno.stdin.readable).text());
		const start = performance.now();
		const report = recap(history);
		if (Deno.args.includes("--moments"))
			printMoments(history, report);
		else
			printReport(history, report, performance.now() - start);
	} catch (error) {
		console.error("recap: " + error.message);
		Deno.exitCode = 1;
	}
}
