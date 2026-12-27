import "../synthesis.js";
import { loadGame, validatePosition } from "./puzzle.js";

const game = await loadGame();
const { catalogue, supports, explains } = globalThis.LogosSynthesis(game);
export { catalogue };

const row = v => Math.floor(v / 6);
const name = v => game.defaultSymbols[row(v)][v % 6];
const tile = (r, s) => r * 6 + s;
const text = c => (c.kind === "same" ? c.vars.slice().sort((a, b) => a - b) : c.vars).map(name).join({ same: " above ", left: " < ", beside: " beside ", triple: " — " }[c.kind]);

function puzzleFor(seed, extreme) {
	const puzzle = game.puzzleFromSeed(seed);
	if (extreme) {
		const indices = game.extremeClueIndices(puzzle);
		if (!indices)
			return null;
		puzzle.clues = indices.map(i => puzzle.clues[i]);
	}
	return puzzle;
}

const family = ({ sources, result }) =>
	sources.map(c => c.kind).sort().join(" + ") + " → " + result.kind;
const explanation = ({ sources, result }) => sources.map(text).join("  &  ") + "  ⇒  " + text(result);

function sample(count, extreme) {
	const families = new Map();
	let state = 0x731b9a2d;
	let accepted = 0;
	while (accepted < count) {
		state ^= state << 13;
		state ^= state >>> 17;
		state ^= state << 5;
		const seed = state >>> 0, puzzle = puzzleFor(seed, extreme);
		if (!puzzle)
			continue;
		accepted++;
		const seen = new Set();
		for (const entry of catalogue(puzzle)) {
			const id = family(entry);
			if (!families.has(id))
				families.set(id, { proofs: 0, puzzles: 0, example: game.formatSeed(seed) + " " + explanation(entry) });
			const stats = families.get(id);
			stats.proofs++;
			if (!seen.has(id))
				stats.puzzles++;
			seen.add(id);
		}
	}
	console.log(count + (extreme ? " Extreme" : " ordinary") + " puzzles");
	console.log("puzzles\tproofs\tfamily\texample");
	for (const [id, stats] of [...families].sort((a, b) => b[1].puzzles - a[1].puzzles))
		console.log([stats.puzzles, stats.proofs, id, stats.example].join("\t"));
}

export function matchHistory(history) {
	const { initial, events } = history;
	const seed = game.parseSeed(initial.seed);
	if (history.version !== 1 || seed === null || !Array.isArray(events))
		throw new Error("expected a version 1 move history");
	const puzzle = puzzleFor(seed, initial.extreme);
	if (!puzzle || initial.revealedClues.length || events.some(e => e.type === "reveal-clue"))
		throw new Error("expected a fixed clue set");
	validatePosition(game, puzzle, initial);
	const entries = catalogue(puzzle);
	const states = [initial], matches = [];
	let reject = false;
	for (const move of events) {
		if (move.type === "suppose-reject" && move.depth === 1)
			reject = true;
		if (move.type !== "move")
			continue;
		const i = states.length, before = states.at(-1).domains;
		validatePosition(game, puzzle, { ...move, generatorVersion: initial.generatorVersion });
		states.push(move);
		if (reject || move.replay || before[move.row][move.symbol] === move.domains[move.row][move.symbol]) {
			reject = false;
			continue;
		}
		if (game.difficultyOpportunities(puzzle, before).some(o =>
			explains(before, move, tile(o.row, o.symbol), o.after)))
			continue;

		const choices = [];
		for (const entry of entries) {
			if (!supports(entry.result, before, move))
				continue;
			let since = i - 1;
			while (since && supports(entry.result, states[since - 1].domains, move))
				since--;
			const direct = entry.result.vars.includes(tile(move.row, move.symbol));
			choices.push({ entry, since, direct });
		}
		choices.sort((a, b) => a.entry.sources.length - b.entry.sources.length ||
			b.direct - a.direct || b.since - a.since);
		if (choices.length)
			matches.push({ i, move, choices });
	}
	return matches;
}

function printHistory(history) {
	const matches = matchHistory(history);
	console.log(history.initial.seed + " — " + matches.length + " moves explained");
	// Collapse consecutive moves with exactly the same explanations.
	// Keep availability per move, since different columns open up at
	// different times even when the inferred relation is the same.
	for (let start = 0; start < matches.length;) {
		const { i, choices } = matches[start];
		const group = [matches[start++]];
		while (start < matches.length) {
			const next = matches[start];
			if (next.i !== i + group.length || choices.length !== next.choices.length ||
			    !choices.every(c => next.choices.some(n => n.entry === c.entry && n.direct === c.direct)))
				break;
			group.push(matches[start++]);
		}
		console.log(group.map(({ i, move }) => "#" + i + " " + name(tile(move.row, move.symbol)) +
			(move.action === "place" ? "@" : "!") + (move.column + 1)).join(", "));
		for (const { entry, direct } of choices) {
			const times = group.map(m => m.choices.find(c => c.entry === entry).since);
			const when = times.map(t => t ? "#" + t : "start").join(", ");
			console.log("  " + explanation(entry) + (direct ? "" : " via row") +
				" (available from " + when + ")");
		}
	}
}

const usage = `Usage: analysis/synthesis [--extreme] SEED...
       analysis/synthesis [--extreme] --sample COUNT
       analysis/synthesis GAME.json...

List all minimal two- and three-clue implications for a seed, count families
in a deterministic sample, or explain moves in exported histories.`;

async function main(args) {
	const extreme = args[0] === "--extreme";
	if (extreme)
		args.shift();
	if (args[0] === "--sample") {
		const count = Number(args[1]);
		if (args.length !== 2 || !Number.isSafeInteger(count) || count < 1)
			throw new Error(usage);
		return sample(count, extreme);
	}
	if (!args.length || args.includes("--help"))
		return console.log(usage);
	if (args[0] === "--history") {
		const history = JSON.parse(await new Response(Deno.stdin.readable).text());
		return printHistory(history);
	}
	for (const input of args) {
		const seed = game.parseSeed(input);
		if (seed === null)
			throw new Error(usage);
		const puzzle = puzzleFor(seed, extreme);
		if (!puzzle)
			throw new Error(input + " has no Extreme variant");
		const entries = catalogue(puzzle).sort((a, b) => a.sources.length - b.sources.length);
		console.log(game.formatSeed(seed) + (extreme ? " Extreme" : "") + " — " + entries.length + " proofs");
		for (const entry of entries)
			console.log(explanation(entry));
	}
}

if (import.meta.main) {
	try {
		await main(Deno.args);
	} catch (error) {
		console.error("synthesis: " + error.message);
		Deno.exitCode = 1;
	}
}
