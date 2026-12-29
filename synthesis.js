// Infer relations using only printed clues and row uniqueness. Match moves
// separately, so neither the solution nor a player's domains imply a clue.
globalThis.LogosSynthesis = function(game) {
	const type = { ColumnClue: "same", OrderClue: "left", Adjacent2Clue: "beside", Adjacent3Clue: "triple" };
	const row = v => Math.floor(v / 6);
	const tile = (r, s) => r * 6 + s;
	const key = c => c.kind + ":" + c.vars.join(",");
	function relation(kind, vars) {
		if (kind !== "left" && vars[0] > vars.at(-1))
			vars = vars.slice().reverse();
		return { kind, vars };
	}

	function holds({ kind, vars }, cols) {
		const a = cols[vars[0]], b = cols[vars[1]];
		switch (kind) {
		case "same": return a === b;
		case "left": return a < b;
		case "beside": return Math.abs(a - b) === 1;
		case "triple": return Math.abs(a - b) === 1 && a + cols[vars[2]] === 2 * b;
		}
	}

	// Visit consistent joins of the source tuples. Every partial injection in
	// a row can be extended to a permutation. A true callback stops the search.
	function search(sources, visit) {
		const cols = new Int8Array(36).fill(-1), occupied = new Uint8Array(6);
		function join(i) {
			if (i === sources.length)
				return visit(cols, occupied);
			const { vars, tuples } = sources[i];
			for (const tuple of tuples) {
				let added = 0, j = 0;
				for (; j < vars.length; j++) {
					const v = vars[j], col = tuple[j];
					if (cols[v] === col)
						continue;
					if (cols[v] >= 0 || occupied[row(v)] & (1 << col))
						break;
					cols[v] = col;
					occupied[row(v)] |= 1 << col;
					added |= 1 << j;
				}
				if (j === vars.length && join(i + 1))
					return true;
				for (let k = 0; k < j; k++) {
					if (added & (1 << k)) {
						const v = vars[k];
						occupied[row(v)] &= ~(1 << cols[v]);
						cols[v] = -1;
					}
				}
			}
			return false;
		}
		return join(0);
	}

	// When a premise disappears, any tile mentioned only by that premise
	// becomes free. It still has to avoid occupied slots in its own row.
	function counterexample(sources, target) {
		return search(sources, (cols, occupied) => {
			function complete(i) {
				if (i === target.vars.length)
					return !holds(target, cols);
				const v = target.vars[i];
				if (cols[v] >= 0)
					return complete(i + 1);
				for (let col = 0; col < 6; col++) {
					if (occupied[row(v)] & (1 << col))
						continue;
					cols[v] = col;
					occupied[row(v)] |= 1 << col;
					if (complete(i + 1))
						return true;
					occupied[row(v)] &= ~(1 << col);
					cols[v] = -1;
				}
				return false;
			}
			return complete(0);
		});
	}

	// Start with the relations in the first legal arrangement. Every subsequent
	// arrangement can only eliminate candidates. Ignore trivial projections.
	function infer(sources) {
		const vars = [...new Set(sources.flatMap(c => c.vars))];
		const known = new Set(sources.map(c => key(relation(c.kind, c.vars))));
		for (const { kind, vars } of sources) {
			if (kind === "triple")
				for (const v of [vars[0], vars[2]])
					known.add(key(relation("beside", [v, vars[1]])));
		}
		let candidates;
		search(sources, cols => {
			if (!candidates) {
				candidates = [];
				for (const a of vars) for (const b of vars) {
					if (cols[a] < cols[b])
						candidates.push(relation("left", [a, b]));
					if (a < b && cols[a] === cols[b])
						candidates.push(relation("same", [a, b]));
					if (cols[a] + 1 !== cols[b])
						continue;
					candidates.push(relation("beside", [a, b]));
					for (const c of vars)
						if (cols[b] + 1 === cols[c])
							candidates.push(relation("triple", [a, b, c]));
				}
				candidates = candidates.filter(c => !known.has(key(c)));
			} else {
				let n = 0;
				for (const c of candidates)
					if (holds(c, cols))
						candidates[n++] = c;
				candidates.length = n;
			}
			return !candidates.length;
		});
		if (!candidates)
			throw new Error("incompatible source clues");
		return candidates.filter(c => sources.every((_, i) =>
			counterexample(sources.filter((_, j) => i !== j), c)));
	}

	// Cache by geometry, renaming rows and symbols in order of occurrence.
	// The same pattern occurs many times when sampling generated puzzles.
	const patterns = new Map();
	function implications(sources) {
		const rows = new Map(), symbols = new Map(), original = [];
		const normalized = sources.map(c => {
			const vars = c.vars.map(v => {
				if (!symbols.has(v)) {
					if (!rows.has(row(v)))
						rows.set(row(v), { id: rows.size, next: 0 });
					const r = rows.get(row(v)), local = tile(r.id, r.next++);
					symbols.set(v, local);
					original[local] = v;
				}
				return symbols.get(v);
			});
			return { kind: c.kind, vars, tuples: c.tuples };
		});
		const id = normalized.map(key).join("/");
		if (!patterns.has(id))
			patterns.set(id, infer(normalized));
		return patterns.get(id).map(c => relation(c.kind, c.vars.map(v => original[v])));
	}

	function catalogue(puzzle, targets) {
		const clues = puzzle.clues.filter(c => !c.applyInitialState).map(c => {
			const kind = type[c.constructor.name];
			const raw = game.cluePairTuples(puzzle, c);
			const vars = raw[0].map(([v]) => v);
			const tuples = raw.map(t => t.map(([, col]) => col));
			return { clue: c, kind, vars, tuples, rows: vars.reduce((mask, v) => mask | 1 << row(v), 0) };
		});
		const printed = new Set(clues.map(c => key(relation(c.kind, c.vars))));
		const results = [];
		function add(sources) {
			// A synthesized relation can only mention tiles in its sources.
			if (targets && !sources.some(c => c.vars.some(v => targets.has(v))))
				return;
			for (const result of implications(sources))
				if (!printed.has(key(result)))
					results.push({ sources, result });
		}
		for (let i = 0; i < clues.length; i++) for (let j = i + 1; j < clues.length; j++) {
			const a = clues[i], b = clues[j];
			const ab = a.rows & b.rows;
			if (ab)
				add([a, b]);
			for (let k = j + 1; k < clues.length; k++) {
				const c = clues[k];
				const ac = a.rows & c.rows, bc = b.rows & c.rows;
				if (ab ? ac || bc : ac && bc)
					add([a, b, c]);
			}
		}
		return results;
	}

	// Match the game's one-clue test: reduce one symbol, then take the
	// automatic consequences in that row. Don't chain unrelated deductions.
	function explains(domains, move, variable, after) {
		const r = row(variable), s = variable % 6;
		if (move.row !== r || domains[r][s] === after)
			return false;
		const masks = domains[r].slice();
		masks[s] = after;
		game.propagatePencilRow(masks);
		const bit = 1 << move.column;
		return move.action === "place" ? masks[move.symbol] === bit : !(masks[move.symbol] & bit);
	}

	// The relation's geometry is independent of the tiles' names. Generate
	// its possible column tuples once, then intersect with each actual board.
	const geometries = new Map();
	function geometry(c) {
		if (!geometries.has(c.kind)) {
			const cols = [], tuples = [];
			const local = { kind: c.kind, vars: c.vars.map((_, i) => i) };
			const extend = () => {
				if (cols.length === c.vars.length) {
					if (holds(local, cols))
						tuples.push(cols.map(col => 1 << col));
					return;
				}
				for (let col = 0; col < 6; col++) {
					cols.push(col);
					extend();
					cols.pop();
				}
			};
			extend();
			geometries.set(c.kind, tuples);
		}
		return geometries.get(c.kind);
	}

	function allowedColumns(c, domains) {
		const masks = c.vars.map(v => domains[row(v)][v % 6]);
		const allowed = masks.map(() => 0);
		for (const tuple of geometry(c)) {
			if (tuple.every((bit, i) => bit & masks[i]))
				tuple.forEach((bit, i) => allowed[i] |= bit);
		}
		return allowed;
	}

	function supports(c, domains, move) {
		if (!c.vars.some(v => row(v) === move.row))
			return false;
		const allowed = allowedColumns(c, domains);
		return c.vars.some((v, i) => explains(domains, move, v, allowed[i]));
	}


	return { catalogue, supports, explains, allowedColumns };
};
