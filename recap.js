/* Shared by the experimental analysis panel and analysis/recap. A classic
 * script keeps local file:// games working without a module loader. */
globalThis.LogosRecap = function(game) {
	const tile = m => game.defaultSymbols[m.row][m.symbol];
	const discard = m => m.discard ?? (m.action === "remove");
	const label = m => tile(m) + (discard(m) ? "!" : "@") + (m.column + 1);
	const holds = (domains, m) => {
		const bits = domains[m.row][m.symbol];
		return discard(m) ? !(bits & (1 << m.column)) : bits === (1 << m.column);
	};

	// Keep the clue and automatic row consequences with each observation. A
	// discard that places a tile and a click placing it can have the same proof.
	function* observations(clues, domains, { tentative = false, placementsOnly = false } = {}) {
		const scratch = game.copyDomains(domains);
		for (const clue of clues) {
			for (const move of game.difficultyOpportunities({ clues: [clue] }, domains, tentative, scratch)) {
				if (!move.after || (placementsOnly && !move.placement))
					continue;
				const after = domains.slice();
				after[move.row] = domains[move.row].slice();
				after[move.row][move.symbol] = move.after;
				game.propagatePencilRow(after[move.row]);
				yield { clue, after, row: move.row, symbol: move.symbol, mask: move.after, placement: move.placement };
			}
		}
	}

	// Close under one clue at a time. For measuring a turning point only take
	// placements. For checking a proof also allow intermediate discards.
	function follow(clues, domains, target) {
		const used = new Set();
		while (!target || !holds(domains, target)) {
			const next = observations(clues, domains, { placementsOnly: !target }).next().value;
			if (!next)
				break;
			domains = next.after;
			used.add(next.clue);
		}
		return { domains, used: [...used] };
	}

	function proof(clues, domains, target) {
		if (holds(domains, target))
			return [];
		// Prefer a short explanation to a long chain that happens to get there.
		for (const { clue, after } of observations(clues, domains)) {
			if (holds(after, target))
				return [clue];
			for (const next of observations(clues, after))
				if (holds(next.after, target))
					return [...new Set([clue, next.clue])];
		}
		const result = follow(clues, domains, target);
		if (!holds(result.domains, target))
			return null;
		// Remove unrelated deductions from the route. This needn't be shortest.
		let needed = result.used;
		for (const clue of result.used) {
			const rest = needed.filter(c => c !== clue);
			if (holds(follow(rest, domains, target).domains, target))
				needed = rest;
		}
		return needed;
	}

	// Test both candidates for a slot. Can the very same clue establish the
	// player's move in either case? Don't use the generated answer to pick a side.
	function eitherWay(puzzle, domains, target) {
		for (const [row, masks] of domains.entries()) {
			for (const [column, slot] of puzzle.rows[row].slots.entries()) {
				const symbols = masks.flatMap((bits, i) => bits & (1 << column) ? [i] : []);
				if (symbols.length !== 2)
					continue;
				const cases = symbols.map(symbol => {
					const trial = game.copyDomains(domains);
					game.applyMove(trial, slot, symbol, false, puzzle.rows);
					game.propagatePencilRow(trial[row]);
					return trial;
				});
				const clue = puzzle.clues.find(c => cases.every(d =>
					!holds(d, target) && game.difficultyOpportunities({ clues: [c] }, d, true)
						.some(m => m.row === target.row && m.symbol === target.symbol &&
							m.after === (1 << target.column))));
				if (clue)
					return { row, column, symbols, clues: [clue], placement: target };
			}
		}
	}

	// A slot holds C or D. If putting C there forces F into the
	// disputed slot, D can't go there either way. F may be part of
	// the sequence itself or share a column with one of its tiles.
	function eitherWayDiscard(puzzle, domains, move) {
		const { row, column, symbol } = move;
		const bit = 1 << column;
		const replaces = slot => slot.row === puzzle.rows[row] && slot.value !== symbol &&
			(domains[row][slot.value] & bit);
		for (const source of domains[row].keys()) {
			const sourceBit = 1 << source;
			if (source === column || Math.abs(source - column) > 2 || !(domains[row][symbol] & sourceBit))
				continue;
			const alternatives = domains[row].flatMap((bits, i) =>
				i !== symbol && (bits & sourceBit) ? [i] : []);
			if (alternatives.length !== 1)
				continue;
			const other = alternatives[0];
			const choice = { row, column: source, symbols: [symbol, other] };
			for (const first of puzzle.clues) {
				if (!["Adjacent2Clue", "Adjacent3Clue"].includes(first.constructor.name))
					continue;
				const slots = game.clueSlots(first);
				if (!slots.some(s => s.row === puzzle.rows[row] && s.value === other))
					continue;
				// Let the clue test both orientations against all three
				// tiles. Don't bring in unrelated row deductions.
				const trial = game.copyDomains(domains);
				trial[row][other] = sourceBit;
				trial[row][symbol] &= ~sourceBit;
				first.constrain(trial, (1 << domains.length) - 1);
				for (const slot of slots) {
					const pivot = { row: puzzle.rows.indexOf(slot.row), symbol: slot.value };
					if (trial[pivot.row][pivot.symbol] !== bit || domains[pivot.row][pivot.symbol] === bit)
						continue;
					if (replaces(slot))
						return { ...choice, forced: pivot, clues: [first] };
					for (const second of puzzle.clues) {
						if (second.constructor.name !== "ColumnClue")
							continue;
						const pair = game.clueSlots(second);
						const match = pair.includes(slot) && pair.find(replaces);
						if (match && match.value !== other)
							return { ...choice, pivot, forced: { row, symbol: match.value },
								clues: [first, second] };
					}
				}
			}
		}
	}

	function readHistory(history, validate) {
		const { initial, events } = history;
		const states = [initial], branches = [], stack = [], trials = [];
		const numbers = new Map(), automatic = new Set(), boundaries = new Set();
		let trial, rejected = false, applying = [];
		for (const e of events) {
			const branch = stack.at(-1);
			if (e.type !== "suppose-move")
				trial = null;
			switch (e.type) {
			case "move": {
				validate(e);
				if (!holds(e.domains, e) || holds(states.at(-1).domains, e))
					throw new Error("expected a successful board move at #" + states.length);
				// Only the outer Apply tests moves against the solution.
				// Follow its successful prefix, skipping steps already
				// settled by the board. Keep the original event so notes
				// land on the decision, not the folded Apply step.
				let move = e;
				if (e.replay) {
					while (applying.length && holds(states.at(-1).domains, applying[0]))
						applying.shift();
					const step = applying.shift();
					if (step && step.row === e.row && step.column === e.column &&
					    step.symbol === e.symbol && discard(step) === discard(e) &&
					    step.domains.every((row, r) => row.every((bits, c) => bits === e.domains[r][c])))
						move = step;
					else
						applying = [];
				} else if (applying.length) {
					// Apply stopped short. Don't count a run across the
					// mistake and the player's return to the main board.
					boundaries.add(states.length - 1);
					applying = [];
				}
				if (rejected)
					automatic.add(move);
				rejected = false;
				states.push(move);
				break;
			}
			case "suppose-enter":
				boundaries.add(states.length - 1);
				rejected = false;
				stack.push({ base: e, start: states.length - 1, depth: stack.length + 1,
					prefix: [states.length, ...stack.map(b => b.position)].join("."),
					steps: [], outcome: "left", position: 0 });
				break;
			case "suppose-move":
				numbers.set(e, branch.prefix + "." + e.position);
				if (rejected)
					automatic.add(e);
				// Start a new stretch after nesting or rewinding. Neither the
				// assumption nor the automatic result of Reject is a deduction.
				if (!rejected && (e.position === 1 || branch.steps[branch.position - 1])) {
					if (!trial) {
						const base = e.position === 1 ? branch.base : branch.steps[branch.position - 1];
						trial = { states: [base] };
						trials.push(trial);
					}
					trial.states.push(e);
				}
				rejected = false;
				branch.steps.splice(e.position - 1, Infinity, e);
				branch.position = e.position;
				break;
			case "suppose-rewind":
				branch.position = e.position;
				break;
			case "suppose-keep":
			case "suppose-reject": {
				rejected = e.type === "suppose-reject";
				branch.outcome = rejected ? "rejected" : "applied";
				if (rejected)
					break;
				const kept = branch.steps.slice(0, branch.position);
				if (stack.length === 1)
					applying = kept;
				else {
					// The game folds these steps into the parent's history
					// without recording a second set of move events.
					const parent = stack.at(-2);
					parent.steps.splice(parent.position, Infinity, ...kept);
					parent.position = parent.steps.length;
				}
				break;
			}
			case "suppose-leave":
				do {
					branches.push(stack.pop());
				} while (e.all && stack.length);
				break;
			case "hint":
				break;
			default:
				throw new Error("unsupported event: " + e.type);
			}
		}
		const number = (i, trial) => numbers.get((trial?.states || states)[i]) ?? i;
		return { states, branches, trials, number, automatic, boundaries };
	}

	// Search a few placements ahead. A step that eliminates none of the
	// recorded possibilities may set up the next one. Bound the search
	// and only report a path if it accounts for every discard.
	function shortcut(clues, domains, discards, allow) {
		const queue = [{ domains, route: [] }], seen = new Set();
		for (let i = 0; i < queue.length && i < 128; i++) {
			const current = queue[i];
			// Prefer paths that explain more of the actual discards early.
			const coverage = option => discards.filter(m => holds(option.after, m)).length;
			const options = [...observations(clues, current.domains, { placementsOnly: true })];
			options.sort((a, b) => coverage(b) - coverage(a));
			for (const option of options) {
				if (allow && !allow(option, current.route.length))
					continue;
				const { row, symbol, clue, after } = option;
				const key = after.flat().join();
				if (seen.has(key))
					continue;
				seen.add(key);
				const column = Math.log2(after[row][symbol]);
				const route = [...current.route, { row, symbol, column, clue }];
				if (discards.every(m => holds(after, m)))
					return route;
				if (route.length < discards.length - 2)
					queue.push({ domains: after, route });
			}
		}
	}

	const shortcutScore = (count, route) => Math.min(99, 75 + 2 * (count - route.length));
	const shortcutText = (available, symbol, count) => available.map(symbol).join(" and ") +
		" could already be placed before these " + count + " discards.";

	// Only suggest placements available before the first discard. Prefer
	// one that immediately fixes the discarded tile via a second clue.
	function shortcutPlacements(clues, options, route, move) {
		const { row, symbol } = move;
		const placesTile = o => o.placement && o.row === row && o.symbol === symbol;
		const alreadyAvailable = options.some(placesTile);
		const available = [];
		for (const m of route) {
			const direct = options.find(o => o.placement && o.row === m.row &&
				o.symbol === m.symbol && holds(o.after, m));
			if (!direct)
				continue;
			const first = { ...m, clue: direct.clue };
			if (!alreadyAvailable) {
				const next = observations(clues, direct.after).find(placesTile);
				if (next)
					return { available: [first], followup: {
						row, symbol, clue: next.clue, column: Math.log2(next.after[row][symbol]),
					} };
			}
			if (available.length < 2)
				available.push(first);
		}
		return { available };
	}

	// Give every clue the same starting board for each round. This
	// distinguishes a long opening inherent in the clues from a player
	// simply choosing to do lots of discards before placing anything.
	function* waves(puzzle, initial) {
		const domains = game.copyDomains(initial);
		for (;;) {
			const options = game.difficultyOpportunities(puzzle, domains, true);
			if (!options.length)
				return;
			for (const { row, symbol, after } of options)
				domains[row][symbol] &= after;
			for (const row of domains)
				game.propagatePencilRow(row);
			// An assumption may lead to a contradiction. Stop before
			// an empty domain can appear to justify any discard.
			if (domains.some(row => row.includes(0)))
				return;
			yield domains;
		}
	}

	function firstWave(puzzle, initial, actual) {
		const placed = game.difficultyPlacements(initial);
		let round = 0;
		for (const domains of waves(puzzle, initial)) {
			round++;
			const gain = game.difficultyPlacements(domains) - placed;
			if (!gain)
				continue;
			if (gain === 1) {
				for (const [row, masks] of domains.entries())
					for (const [symbol, bits] of masks.entries())
						if (bits !== initial[row][symbol] && !(bits & (bits - 1)) &&
						    actual[row][symbol] === bits)
							return { row, symbol, round };
			}
			return;
		}
	}

	// A short proof by contradiction. Put the discarded tile back as
	// a placement. One clue fixes a second tile, which in turn forces
	// a different tile into the original slot. Don't propagate the trial
	// through the row: we want to identify the collision explicitly.
	function collision(puzzle, domains, move) {
		const { row, column, symbol } = move;
		const bit = 1 << column;
		const full = (1 << domains.length) - 1;
		const target = game.copyDomains(domains);
		target[row][symbol] = bit;
		for (const first of puzzle.clues) {
			const trial = game.copyDomains(target);
			first.constrain(trial, full);
			const ordinary = game.copyDomains(domains);
			first.constrain(ordinary, full);
			for (const slot of game.clueSlots(first)) {
				const r = puzzle.rows.indexOf(slot.row), s = slot.value;
				const forced = trial[r][s];
				if (!forced || (forced & (forced - 1)) || forced === ordinary[r][s] ||
				    (r === row && s === symbol))
					continue;
				for (const second of puzzle.clues) {
					const slots = game.clueSlots(second);
					if (second === first || !slots.includes(slot) ||
					    slots.some(t => t.row === puzzle.rows[row] && t.value === symbol))
						continue;
					const next = game.copyDomains(domains);
					next[r][s] = forced;
					second.constrain(next, full);
					for (const [other, bits] of next[row].entries()) {
						if (other === symbol || bits !== bit || trial[row][other] === bit)
							continue;
						const alone = game.copyDomains(target);
						second.constrain(alone, full);
						if (alone[row][other] === bit)
							continue;
						return { clues: [first, second], other: { row, symbol: other },
							pivot: { row: r, symbol: s, column: Math.log2(forced) } };
					}
				}
			}
		}
	}

	// One round takes every available deduction in parallel. This measures
	// dependency depth without counting unrelated moves or picking a route.
	function depth(puzzle, before, move) {
		let rounds = 0;
		for (const domains of waves(puzzle, before)) {
			rounds++;
			if (holds(domains, move))
				return rounds;
		}
		return Infinity;
	}

	function relationText(result, symbol) {
		const [a, b, c] = result.vars.map(v => symbol({ row: Math.floor(v / 6), symbol: v % 6 }));
		switch (result.kind) {
		case "same": return a + " and " + b + " share a column";
		case "beside": return a + " and " + b + " are neighbors";
		case "left": return a + " is left of " + b;
		case "triple": return b + " sits directly between " + a + " and " + c;
		}
	}

	const columns = mask => [1, 2, 3, 4, 5, 6].filter(n => mask & (1 << (n - 1)));
	const list = items => items.slice(0, -1).join(", ") + " and " + items.at(-1);

	// Describe a triple by just two of its tiles only if their distance
	// accounts for the whole restriction without help from the third.
	function spatialRelation(puzzle, before, cut) {
		const tiles = game.clueSlots(cut.clue).map(slot =>
			({ row: puzzle.rows.indexOf(slot.row), symbol: slot.value }));
		const index = tiles.findIndex(t => t.row === cut.row && t.symbol === cut.symbol);
		const bits = t => before[t.row][t.symbol];
		const fixed = t => !(bits(t) & (bits(t) - 1));
		const other = tiles[1 - index];
		switch (cut.clue.constructor.name) {
		case "Adjacent3Clue": {
			const matches = [];
			for (const [i, tile] of tiles.entries()) {
				if (i === index)
					continue;
				const distance = Math.abs(index - i);
				const allowed = (bits(tile) << distance) | (bits(tile) >> distance);
				if ((bits(cut) & allowed) === cut.mask)
					matches.push({ phrase: distance === 2 ? "two away from" : "next to",
						tile, fixed: fixed(tile) });
			}
			return matches.find(m => m.fixed) || matches[0];
		}
		case "Adjacent2Clue":
			return { phrase: "next to", tile: other, fixed: fixed(other) };
		case "OrderClue":
			return { phrase: index === 0 ? "left of" : "right of", tile: other, fixed: fixed(other) };
		case "ColumnClue":
			return { phrase: "in the same column as", tile: other, fixed: fixed(other) };
		}
	}

	// Each clue leaves a choice. Together they fix the tile. Use the
	// masks from the clues themselves, before automatic row deductions.
	function* intersections(puzzle, before, options, placements) {
		const groups = new Map();
		for (const o of options) {
			if (o.placement || (placements &&
			    !placements.some(p => p.row === o.row && p.symbol === o.symbol)))
				continue;
			const key = o.row * 6 + o.symbol;
			if (!groups.has(key))
				groups.set(key, []);
			groups.get(key).push(o);
		}
		for (const cuts of groups.values()) {
			if (cuts.length < 2)
				continue;
			// Prefer the shortest choice, starting from a known tile.
			// Otherwise save the spatial explanation for the deciding clue.
			const ranked = cuts.map(cut => ({ ...cut, relation: spatialRelation(puzzle, before, cut) }));
			const priority = cut => cut.relation?.fixed ? 0 : cut.relation ? 2 : 1;
			ranked.sort((a, b) => columns(a.mask).length - columns(b.mask).length ||
				priority(a) - priority(b));
			const match = intersectingCuts(ranked, placements ? 3 : 2);
			if (!match)
				continue;
			const { row, symbol } = ranked[0];
			const masks = match.map(c => c.mask);
			const placement = { row, symbol, column: Math.log2(masks.reduce((a, b) => a & b)) };
			if (!options.some(o => holds(o.after, placement)))
				yield { placement, clues: match.map(c => c.clue), masks, relations: match.map(c => c.relation) };
		}
	}

	// Exhaust the pairs first. A third clue is interesting only when
	// every pair leaves a choice, and only for a move the player made.
	function intersectingCuts(cuts, limit) {
		for (const [i, a] of cuts.entries()) {
			const b = cuts.slice(i + 1).find(o => Number.isInteger(Math.log2(a.mask & o.mask)));
			if (b)
				return [a, b];
		}
		if (limit === 3) {
			for (let i = 0; i < cuts.length - 2; i++) {
				for (let j = i + 1; j < cuts.length - 1; j++) {
					const pair = cuts[i].mask & cuts[j].mask;
					const c = cuts.slice(j + 1).find(o => Number.isInteger(Math.log2(pair & o.mask)));
					if (c)
						return [cuts[i], cuts[j], c];
				}
			}
		}
	}

	// A discard and a placement may have exactly the same effect. Look
	// at the resulting row, including any automatic placements.
	function placementsAfter(before, move) {
		const row = move.row;
		return move.domains[row].flatMap((bits, symbol) =>
			bits && bits !== before[row][symbol] && !(bits & (bits - 1)) ?
				[{ row, symbol, column: Math.log2(bits) }] : []);
	}

	const cascadeMinimum = 24;

	// Count tiles, not clicks. Start and end on a placement, but allow
	// one intervening discard per eight tiles. A later burst can make up
	// for a slow start, so try every pair of endpoints (at most 36 tiles).
	function placementCascade(states, positions, boundaries) {
		let best;
		for (let start = 1; start < states.length; start++) {
			const before = positions[start - 1].placed;
			if (positions[start].placed === before)
				continue;
			let discards = 0;
			for (let end = start; end < states.length; end++) {
				if (states[end].replay || (end > start && boundaries.has(end - 1)))
					break;
				if (positions[end].placed === positions[end - 1].placed) {
					discards++;
					continue;
				}
				const count = positions[end].placed - before;
				if (count < cascadeMinimum || 8 * discards > count)
					continue;
				if (!best || count > best.count || (count === best.count && discards < best.discards))
					best = { start, end, count, discards };
			}
		}
		return best;
	}

	// Allow eight follow-up moves before pointing out an unused insight.
	const insightDelay = 8;

	// Stop if a single clue settles the tile or the board rules it out.
	function overlooked(states, positions, i, placement) {
		const { row, symbol, column } = placement;
		const target = 1 << column;
		if (i <= 0 || i + insightDelay >= states.length || states[i].position === 1)
			return false;
		for (let k = i; k <= i + insightDelay; k++) {
			const step = states[k], bits = step.domains[row][symbol];
			if (step.replay || !(bits & target) || bits === target ||
			    positions[k]?.options.some(o => holds(o.after, placement)))
				return false;
		}
		return true;
	}

	// Only report the first opportunity, and only if it would have
	// unlocked further placements beyond those already available.
	function missedIntersections(puzzle, states, positions, add, evidence) {
		const seen = new Set();
		for (const [i, { options, reach }] of positions.entries()) {
			const before = states[i].domains;
			for (const match of intersections(puzzle, before, options)) {
				const { placement } = match;
				const { row, symbol } = placement;
				const key = row * 6 + symbol;
				if (seen.has(key))
					continue;
				seen.add(key);
				if (!overlooked(states, positions, i, placement))
					continue;
				const after = game.copyDomains(before);
				after[row][symbol] = 1 << placement.column;
				game.propagatePencilRow(after[row]);
				const total = game.difficultyPlacements(follow(puzzle.clues, after).domains);
				const gain = total - reach;
				if (gain < 2)
					continue;
				const finish = total === before.flat().length;
				add(finish ? 81 : 74, i, "missed intersection", label(placement) + " via " +
					evidence(match.clues) + ", placement-only reach " + reach + " → " + total,
					{ ...match, finish });
			}
		}
	}

	// A discard can enable a second clue to eliminate one of the last
	// two candidates in a slot. Look for a route the player bypassed,
	// even if they eventually filled the slot by solving the rest of its row.
	function missedOpenings(puzzle, states, positions, add, evidence) {
		const { clues } = puzzle;
		// The first discard changes just one tile. Only clues mentioning
		// that tile can offer a new deduction.
		const links = puzzle.rows.map(row => row.slots.map(() => []));
		for (const clue of clues)
			for (const slot of game.clueSlots(clue))
				links[puzzle.rows.indexOf(slot.row)][slot.value].push(clue);
		const seen = new Set();
		for (let i = 1; i + insightDelay < states.length; i++) {
			const { options, placed } = positions[i];
			const before = states[i].domains;
			for (const first of options) {
				const from = Math.log2(before[first.row][first.symbol] ^ first.mask);
				if (!Number.isInteger(from) || game.difficultyPlacements(first.after) !== placed)
					continue;
				for (const second of observations(links[first.row][first.symbol], first.after)) {
					const { row, symbol, mask } = second;
					const bit = first.after[row][symbol] ^ mask;
					const column = Math.log2(bit);
					if (first.clue === second.clue || !Number.isInteger(column) ||
					    options.some(o => !(o.after[row][symbol] & bit)))
						continue;
					const candidates = before[row].flatMap((bits, s) => bits & bit ? [s] : []);
					if (candidates.length !== 2)
						continue;
					const placement = { row, column, symbol: candidates.find(s => s !== symbol) };
					const key = label(placement);
					if (seen.has(key) || !overlooked(states, positions, i, placement))
						continue;
					// Both discards should disappear as consequences of
					// other moves, not as clicks on the suggested route.
					const cuts = [
						{ row: first.row, symbol: first.symbol, column: from, discard: true },
						{ row, symbol, column, discard: true },
					];
					const end = states.findIndex(e => holds(e.domains, placement));
					if (end < 0 || states.slice(i + 1, end + 1).some(e => cuts.some(c =>
					    discard(e) && e.row === c.row && e.symbol === c.symbol && e.column === c.column)))
						continue;

					// Another route may already solve the whole puzzle.
					// Look for a new immediate placement, not an increase
					// in the eventual number of reachable tiles.
					const next = observations(clues, second.after, { placementsOnly: true }).find(o =>
						!options.some(p => p.after[o.row][o.symbol] === o.mask));
					if (!next)
						continue;
					seen.add(key);
					const sources = [first.clue, second.clue];
					const followup = { row: next.row, symbol: next.symbol, column: Math.log2(next.mask) };
					add(74, i, "missed opening", cuts.map(label).join(", ") + " force " + key +
						" via " + evidence(sources) + ", unlocking " + label(followup),
						{ placement, cuts, clues: sources });
				}
			}
		}
	}

	const odd = 0b010101, even = 0b101010;

	// Three steps to neighbors alternate odd and even columns. The
	// direction can change at each step, so this isn't a straight line.
	function parity(puzzle, states, positions, add, evidence) {
		const edges = new Map();
		function link(from, to, clue) {
			if (!edges.has(from))
				edges.set(from, []);
			edges.get(from).push({ to, clue });
		}
		for (const clue of puzzle.clues) {
			if (!["Adjacent2Clue", "Adjacent3Clue"].includes(clue.constructor.name))
				continue;
			const slots = game.clueSlots(clue);
			for (let i = 1; i < slots.length; i++) {
				link(slots[i - 1], slots[i], clue);
				link(slots[i], slots[i - 1], clue);
			}
		}
		const ref = slot => ({ row: puzzle.rows.indexOf(slot.row), symbol: slot.value });
		function visit(path, clues) {
			if (clues.length < 3) {
				for (const { to, clue } of edges.get(path.at(-1)))
					if (!path.includes(to) && !clues.includes(clue))
						visit([...path, to], [...clues, clue]);
				return;
			}
			const sequence = path.map(ref);
			const [anchor, a, b, target] = sequence;
			for (let i = 0; i + 1 < states.length; i++) {
				const bits = t => states[i].domains[t.row][t.symbol];
				const mixed = (t, step = i) => {
					const mask = states[step].domains[t.row][t.symbol];
					return (mask & odd) && (mask & even);
				};
				if (!Number.isInteger(Math.log2(bits(anchor))) || !mixed(target))
					continue;
				const mask = bits(anchor) & odd ? even : odd;
				const column = Math.log2(bits(target) & mask);
				if (!Number.isInteger(column))
					continue;
				// A shorter argument suffices if either intermediate
				// tile is already confined to one parity.
				if (!mixed(a) || !mixed(b))
					break;
				const placement = { ...target, column };
				const facts = { sequence, clues, column };
				const detail = label(placement) + " via " + evidence(clues);
				if (overlooked(states, positions, i, placement)) {
					add(76, i, "missed parity", detail, facts);
					break;
				}
				// The player may finish work elsewhere before using the
				// chain. Check the explanation on the actual move, too.
				for (let j = i; j < i + insightDelay && j + 1 < states.length; j++) {
					if (states[j + 1].replay || positions[j].options.some(o => holds(o.after, placement)))
						break;
					if (!holds(states[j + 1].domains, placement))
						continue;
					if (mixed(a, j) && mixed(b, j))
						add(83, j + 1, "parity", detail, facts);
					break;
				}
				break;
			}
		}
		for (const slot of edges.keys())
			visit([slot], []);
	}

	// Look for a short stretch with few productive clues and no
	// placements. A clue can be essential even if others offer discards.
	function bottlenecks(clues, states, positions, boundaries, add, evidence, number) {
		const counts = positions.map(p => new Set(p.options.map(o => o.clue)).size);
		for (let i = 3; i < states.length; i++) {
			const before = positions[i - 1];
			if (!before.placed || counts[i - 1] > 3)
				continue;
			const multiple = counts[i - 1] > 1;
			const sparse = k => counts[k] > 0 && counts[k] <= (multiple ? 5 : 3) &&
				positions[k].placed === before.placed && positions[k].reach === before.placed;
			if (!sparse(i - 3) || !sparse(i - 2) || !sparse(i - 1))
				continue;
			const reason = before.options.find(o => holds(o.after, states[i]));
			if (!reason)
				continue;
			const end = multiple || positions[i].reach > before.placed ? i : i + 1;
			if (end >= states.length || positions[end].reach - before.placed < (multiple ? 3 : 10) ||
			    states.slice(i - 2, end + 1).some((m, j) => m.replay || boundaries.has(i - 3 + j)))
				continue;

			if (multiple) {
				// Withhold the clue and exhaust all others, including
				// clues that only become useful after more discards.
				const rest = { clues: clues.filter(c => c !== reason.clue) };
				const rounds = waves(rest, states[i - 1].domains);
				if (!rounds.some(d => game.difficultyPlacements(d) > before.placed))
					add(74, i, "essential clue", evidence([reason.clue]), { clues: [reason.clue] });
				continue;
			}
			if (end !== i && !positions[i].options.some(o => holds(o.after, states[end])))
				continue;
			add(74, i, "one-clue bottleneck", evidence([reason.clue]) + " through #" + number(end),
				{ clues: [reason.clue] });
			// Don't describe the second move of the same breakthrough again.
			i = end;
		}
	}

	// A is left of B and F is next to B. If A and F compete for
	// the same row, A must also be left of F. The printed order
	// may refer to a tile in the same column as A.
	function orderBridge(result, sources) {
		if (result.kind !== "left")
			return;
		const [a, f] = result.vars;
		if (Math.floor(a / 6) !== Math.floor(f / 6))
			return;
		for (const { kind, vars: [left, b], clue } of sources) {
			if (kind !== "left" || b === f)
				continue;
			const same = sources.find(s => s.kind === "same" &&
				s.vars.includes(left) && s.vars.includes(a));
			if (left !== a && !same)
				continue;
			const neighbor = sources.find(s => (s.kind === "beside" || s.kind === "triple") &&
				s.vars.includes(b) && s.vars.includes(f) &&
				Math.abs(s.vars.indexOf(b) - s.vars.indexOf(f)) === 1);
			if (neighbor)
				return { row: Math.floor(b / 6), symbol: b % 6, order: clue, neighbor: neighbor.clue,
					same: same?.clue, left: { row: Math.floor(left / 6), symbol: left % 6 } };
		}
	}

	// A synthesized clue can settle a tile at a stall. Require that
	// this one placement suffice to finish without another assumption.
	function alternative(puzzle, base, synthesis) {
		function solved(domains) {
			for (const next of waves(puzzle, domains))
				domains = next;
			return game.difficultyPlacements(domains) === domains.flat().length;
		}
		if (solved(base))
			return;
		const entries = synthesis.catalogue(puzzle);
		// Prefer fewer clues, then a relationship within a single row.
		const cost = e => e.sources.length * 4 + new Set(e.result.vars.map(v => Math.floor(v / 6))).size;
		entries.sort((a, b) => cost(a) - cost(b));
		for (const { result, sources } of entries) {
			const masks = synthesis.allowedColumns(result, base);
			for (const [i, v] of result.vars.entries()) {
				const row = Math.floor(v / 6), symbol = v % 6;
				if (masks[i] === base[row][symbol] || !Number.isInteger(Math.log2(masks[i])))
					continue;
				const after = game.copyDomains(base);
				after[row][symbol] = masks[i];
				game.propagatePencilRow(after[row]);
				if (solved(after))
					return { result, clues: sources.map(s => s.clue), bridge: orderBridge(result, sources),
						placement: { row, symbol, column: Math.log2(masks[i]) } };
			}
		}
	}

	// Four tiles reserving four columns can reveal a pair in the other two.
	function reservedColumns(states, start) {
		const move = states[start], row = states[start - 1].domains[move.row];
		const open = row.flatMap((bits, symbol) => bits & (bits - 1) ? [symbol] : []);
		const free = open.filter(s => s !== move.symbol);
		for (let size = 2; size <= open.length - 2; size++) {
			for (let set = 1; set < (1 << free.length); set++) {
				const group = free.filter((_, i) => set & (1 << i));
				if (group.length !== size)
					continue;
				const mask = group.reduce((bits, s) => bits | row[s], 0);
				if (!(mask & (1 << move.column)) || columns(mask).length !== size)
					continue;
				// Don't pad a pair with a third symbol to explain a triple.
				if (size === 3 && group.some((s, i) => group.slice(i + 1).some(t =>
				    columns(row[s] | row[t]).length === 2)))
					continue;
				let end = start;
				while (end + 1 < states.length) {
					const next = states[end + 1];
					if (next.row !== move.row || !discard(next) ||
					    group.includes(next.symbol) || !(mask & (1 << next.column)))
						break;
					end++;
				}
				if (end === start)
					continue;
				// Describe the smaller side. On ties, name the tiles
				// the player actually discarded from the reserved columns.
				const others = open.filter(s => !group.includes(s));
				const alone = others.length <= size;
				const symbols = alone ? others : group;
				const slots = alone ? others.reduce((bits, s) => bits | row[s], 0) & ~mask : mask;
				// A bad supposition may have left too few columns.
				if (columns(slots).length !== symbols.length)
					continue;
				return { end, alone, mask: slots,
					tiles: symbols.map(symbol => ({ row: move.row, symbol })) };
			}
		}
	}

	// Count genuinely different continuations. Three tiles from one
	// clue, or three clues placing the same tile, are a single lead.
	function newLeads(before, after, slot) {
		const old = before.filter(o => o.placement);
		const same = (a, b) => a.clue === b.clue || (a.row === b.row && a.symbol === b.symbol);
		const fresh = after.filter(o => o.placement && game.clueSlots(o.clue).includes(slot) &&
			!old.some(p => same(p, o)));
		for (const [i, a] of fresh.entries()) {
			for (const b of fresh.slice(i + 1)) {
				if (same(a, b))
					continue;
				// A stack of same-column clues is a single observation.
				const c = fresh.find(c => !same(a, c) && !same(b, c) &&
					(a.mask !== b.mask || b.mask !== c.mask));
				if (c)
					return [a, b, c];
			}
		}
	}

	// Try both sides of an assumption on a stalled board. Only count
	// placements and automatic row consequences, and check the clues
	// even on a full board before calling it solved.
	function placementOutcome(puzzle, base, move, remove) {
		const domains = game.copyDomains(base);
		const { row, column, symbol } = move;
		game.applyMove(domains, puzzle.rows[row].slots[column], symbol, remove, puzzle.rows);
		// Count explicit placements along this route, not automatic
		// consequences or the initial assumption.
		let changed = row, count = 0;
		while (!game.propagatePencilRow(domains[changed])) {
			const options = game.difficultyOpportunities(puzzle, domains, true);
			if (options.some(o => !o.after))
				break;
			const place = options.find(o => o.placement);
			if (!place) {
				const solved = game.difficultyPlacements(domains) === domains.flat().length;
				return { outcome: solved ? "solved" : "stalled", count };
			}
			count++;
			changed = place.row;
			domains[changed][place.symbol] = place.after;
		}
		return { outcome: "contradiction", count };
	}

	// Enumerate the spans of consecutive tiles in one row. Without
	// an order clue either end can be on the left.
	function rowSpans(states, start, sequence, ordered) {
		const move = states[start];
		const row = states[start - 1].domains[move.row];
		const size = sequence.length;
		const starts = [], allowed = sequence.map(() => 0);
		for (let c = 0; c <= row.length - size; c++) {
			const forward = sequence.map((_, i) => c + i);
			const layouts = ordered ? [forward] : [forward, forward.slice().reverse()];
			for (const cols of layouts) {
				if (!sequence.every((t, j) => row[t.symbol] & (1 << cols[j])))
					continue;
				if (starts.at(-1) !== c)
					starts.push(c);
				cols.forEach((col, j) => allowed[j] |= 1 << col);
			}
		}

		// Putting the middle tile here would consume all three columns,
		// whichever way the ends face. Does some other tile need one?
		if (size === 3 && move.symbol === sequence[1].symbol && starts.includes(move.column - 1)) {
			const span = 7 << (move.column - 1);
			const other = row.findIndex((bits, symbol) => bits && !(bits & ~span) &&
				!sequence.some(t => t.symbol === symbol));
			if (other >= 0)
				return { blocked: { row: move.row, symbol: other }, end: start };
		}
		if (starts.length < 2 || sequence.some(t => t.symbol === move.symbol))
			return;
		// The latest start and earliest end bound the shared columns.
		const first = starts.at(-1), last = starts[0] + size - 1;
		if (move.column < first || move.column > last)
			return;

		let end = start;
		while (end + 1 < states.length) {
			const next = states[end + 1];
			if (!discard(next) || next.row !== move.row || next.column < first || next.column > last)
				break;
			const index = sequence.findIndex(t => t.symbol === next.symbol);
			if (index >= 0 && (allowed[index] & (1 << next.column)))
				break;
			end++;
		}
		return { starts, first, last, end };
	}

	// A five-tile line needs two columns on each side of its center.
	// Anchor the observation when just one central slot remains.
	function missedCenter(states, positions, middle, size) {
		const mask = ((1 << (size - 4)) - 1) << 2;
		const bits = step => step.domains[middle.row][middle.symbol] & mask;
		const i = states.findIndex(step => Number.isInteger(Math.log2(bits(step))));
		if (i > 0 && overlooked(states, positions, i, { ...middle, column: Math.log2(bits(states[i])) }))
			return i;
	}

	// One relationship accounting for a whole run of discards is often
	// more interesting than a later shortcut.
	function combinedScore(rounds, extra) {
		return Math.min(99, (rounds === Infinity ? 86 : 71) + Math.min(15, 5 * extra));
	}

	// A discard shows the direction of the chain only if that column
	// fits the reverse order. Discards ruling out the center at either
	// edge, for example, tell us nothing about the direction.
	function orderedChain(puzzle, states, indirect, slots, clues, orders, add, evidence) {
		const order = orders.find(c => game.clueSlots(c).every(s => slots.includes(s)));
		if (!order)
			return;
		const [left, right] = game.clueSlots(order);
		if (slots.indexOf(left) > slots.indexOf(right))
			slots = slots.slice().reverse();
		const ref = slot => ({ row: puzzle.rows.indexOf(slot.row), symbol: slot.value });
		const sequence = slots.map(ref);
		const slack = puzzle.rows.length - slots.length;
		const matches = move => {
			const k = sequence.findIndex(t => t.row === move.row && t.symbol === move.symbol);
			if (k < 0 || !discard(move))
				return false;
			const reverse = slots.length - 1 - k;
			return (move.column < k || move.column > k + slack) &&
				move.column >= reverse && move.column <= reverse + slack;
		};
		for (let j = 0; j < indirect.length; j++) {
			const start = indirect[j];
			if (!matches(states[start]))
				continue;
			while (indirect[j + 1] === indirect[j] + 1 && matches(states[indirect[j + 1]]))
				j++;
			const end = indirect[j];
			if (end === start)
				continue;
			const rounds = depth(puzzle, states[start - 1].domains, states[start]);
			const facts = { sequence, clues: [...clues, order], left: ref(left), right: ref(right), end };
			add(combinedScore(rounds, end - start), start, "combined clues",
				sequence.map(tile).join(" → ") + " via " + evidence(facts.clues), facts);
		}
	}

	// Two triples sharing an end must extend in opposite directions
	// if the tiles one (or two) steps away compete for the same row.
	// Keep the entire five-tile line: the middle three alone don't
	// explain why the shared tile can't be in column 2 or 5.
	function joinedTriples(puzzle, states, positions, indirect, triples, orders, add, evidence) {
		const size = puzzle.rows.length;
		const ref = slot => ({ row: puzzle.rows.indexOf(slot.row), symbol: slot.value });
		const arms = new Map();
		for (const clue of triples) {
			const [left, near, right] = game.clueSlots(clue);
			for (const [center, far] of [[left, right], [right, left]]) {
				if (!arms.has(center))
					arms.set(center, []);
				arms.get(center).push({ clue, near, far });
			}
		}
		for (const [center, sides] of arms) {
			for (const [j, a] of sides.entries()) for (const b of sides.slice(j + 1)) {
				const pairs = [];
				if (a.near !== b.near && a.near.row === b.near.row)
					pairs.push({ distance: 1, tiles: [ref(a.near), ref(b.near)] });
				if (a.far !== b.far && a.far.row === b.far.row)
					pairs.push({ distance: 2, tiles: [ref(a.far), ref(b.far)] });
				if (!pairs.length)
					continue;
				const slots = [a.far, a.near, center, b.near, b.far];
				const sequence = slots.map(ref);
				const middle = sequence[2], clues = [a.clue, b.clue];
				orderedChain(puzzle, states, indirect, slots, clues, orders, add, evidence);
				let through = 0;
				for (const i of indirect) {
					const move = states[i];
					if (i <= through || !discard(move))
						continue;
					const bits = states[i - 1].domains[middle.row][middle.symbol];
					const column = Math.log2(bits);
					let matches, pair;
					if (Number.isInteger(column)) {
						// With the center placed, each same-row pair reserves
						// two columns even when its order is unknown.
						if (column < 2 || column >= size - 2)
							continue;
						pair = pairs.find(p => p.tiles[0].row === move.row &&
							p.distance === Math.abs(move.column - column));
						if (!pair)
							continue;
						matches = m => m.row === move.row && !pair.tiles.some(t => t.symbol === m.symbol) &&
							Math.abs(m.column - column) === pair.distance;
					} else {
						if (move.column !== 1 && move.column !== size - 2)
							continue;
						matches = m => m.row === middle.row && m.symbol === middle.symbol &&
							(m.column < 2 || m.column >= size - 2);
					}
					if (!matches(move))
						continue;
					// Include neighboring discards even if another clue
					// would have explained them on its own.
					const follows = k => {
						const m = states[k];
						return k > 0 && m && discard(m) && !m.replay && m.position !== 1 &&
							(!pair || states[k - 1].domains[middle.row][middle.symbol] === bits) && matches(m);
					};
					let start = i, end = i;
					while (follows(start - 1))
						start--;
					while (follows(end + 1))
						end++;
					if (pair && start === end)
						continue;
					through = end;
					add(79 + 3 * (end - start), start, "joined triples",
						sequence.map(tile).join("–") + " via " + evidence(clues),
						{ sequence, clues, end, pair, column });
				}
				if (!through) {
					const missed = missedCenter(states, positions, middle, size);
					if (missed)
						add(84, missed, "missed center", sequence.map(tile).join("–") +
							" via " + evidence(clues), { sequence, clues });
				}
			}
		}
	}

	// An order clue on any two members fixes the direction of a triple.
	// Its ends cannot occupy the last or first two columns respectively.
	function triples(puzzle, states, positions, indirect, add, evidence) {
		const orders = puzzle.clues.filter(c => c.constructor.name === "OrderClue");
		const ref = slot => ({ row: puzzle.rows.indexOf(slot.row), symbol: slot.value });
		const adjacent = puzzle.clues.filter(c => c.constructor.name === "Adjacent3Clue");
		joinedTriples(puzzle, states, positions, indirect, adjacent, orders, add, evidence);
		const pairs = puzzle.clues.filter(c => c.constructor.name === "Adjacent2Clue");
		for (const clue of [...adjacent, ...pairs]) {
			const slots = game.clueSlots(clue);
			const order = orders.find(c => game.clueSlots(c).every(slot => slots.includes(slot)));
			const clues = order ? [clue, order] : [clue];
			const [left, right] = order ? game.clueSlots(order) : [];
			if (order && slots.indexOf(left) > slots.indexOf(right))
				slots.reverse();
			const sequence = slots.map(ref);
			let run;
			for (const i of indirect) {
				const move = states[i];
				if (!discard(move) || (run && i <= run.end))
					continue;
				// A mixed-row triple can still put two neighbors in
				// this row. Its two ends alone are not neighbors.
				const line = sequence.filter(t => t.row === move.row);
				const consecutive = line.length >= 2 && line.includes(sequence[1]);
				const spans = consecutive && rowSpans(states, i, line, order);
				if (spans) {
					if (line.length === 2) {
						// A run is better evidence of spotting the overlap
						// than a lone discard with other possible reasons.
						if (spans.end === i)
							continue;
						run = { clues: [clue], sequence: line, ...spans };
						add(75, i, "neighbor overlap", "covers " + (spans.first + 1) +
							" via " + evidence(run.clues), run);
						continue;
					}
					run = { clues, sequence, ...spans };
					const { blocked, first, last } = spans;
					if (blocked)
						add(82, i, "blocked triple", "no room for " + tile(blocked) + " via " + evidence(clues), run);
					else
						add(82, i, "triple overlap", "covers " + (first + 1) +
							(first === last ? "" : "–" + (last + 1)) + " via " + evidence(clues), run);
					continue;
				}
				if (!order || sequence.length !== 3)
					continue;
				const index = sequence.findIndex(t => t.row === move.row && t.symbol === move.symbol);
				if (!(index === 0 && move.column >= puzzle.rows.length - 2 ||
				      index === 2 && move.column < 2))
					continue;
				if (run?.left && run.end === i - 1) {
					run.end = i;
					continue;
				}
				run = { clues, sequence, left: ref(left), right: ref(right), end: i };
				add(78, i, "combined clues", sequence.map(tile).join(" → ") +
					" via " + evidence(clues), run);
			}
		}
	}

	function synthesized(puzzle, states, indirect, collisions, add, evidence, synthesis) {
		// Even a short chain is worth checking when we already have a
		// contradiction to explain. Keep the same range in that case.
		const runs = new Map(collisions.map(c => [c.start, c.end]));
		const depths = new Map();
		const targets = new Set();
		for (const i of indirect) {
			const move = states[i];
			const rounds = depth(puzzle, states[i - 1].domains, move);
			if (rounds >= 5 || runs.has(i)) {
				depths.set(i, rounds);
				targets.add(move.row * 6 + move.symbol);
			}
		}
		if (!targets.size)
			return;
		const entries = synthesis.catalogue(puzzle, targets);
		const eligible = new Set(indirect);
		let through = 0;
		for (const [i, rounds] of depths) {
			if (i <= through)
				continue;
			const move = states[i], before = states[i - 1].domains;
			const matches = [];
			for (const entry of entries) {
				const { result, sources } = entry;
				if (!result.vars.includes(move.row * 6 + move.symbol) ||
				    !synthesis.supports(result, before, move))
					continue;
				let end = i;
				while (eligible.has(end + 1) && states[end + 1].row === move.row &&
				       states[end + 1].symbol === move.symbol &&
				       synthesis.supports(result, states[end].domains, states[end + 1]))
					end++;
				if (rounds < 5 && end < runs.get(i))
					continue;
				matches.push({ result, clues: sources.map(c => c.clue), end, rounds });
			}
			if (!matches.length)
				continue;
			// Prefer one explanation for the whole run, then the simplest
			// relation among those requiring the fewest printed clues.
			matches.sort((a, b) => b.end - a.end || a.clues.length - b.clues.length ||
				a.result.vars.length - b.result.vars.length);
			const best = matches[0];
			through = best.end;
			const score = combinedScore(rounds, best.end - i);
			const cost = rounds === Infinity ? "no single-clue chain" : rounds + " rounds";
			add(score, i, "combined clues", relationText(best.result, tile) + " via " +
				evidence(best.clues) + " (" + cost + ")", best);
		}
	}

	function recap(history, puzzle, validate = () => {}, describe = () => "") {
		const { states, branches, trials, number, automatic, boundaries } = readHistory(history, validate);
		const { clues } = puzzle;
		const evidence = list => list.map(c => describe(c)).join(" + ");
		const candidates = [];
		const highlights = new Map();
		// Reuse the same clue geometry across the main board and Suppose.
		const synthesis = globalThis.LogosSynthesis(game);
		function add(score, move, kind, detail, facts) {
			candidates.push({ score, move, kind, detail, facts });
		}

		function deductions(states, positions, add, trial) {
			const indirect = [], collisions = [];
			let reservedThrough = 0;
			for (let i = 1; i < states.length; i++) {
				const move = states[i], before = states[i - 1].domains;
				if (move.position === 1)
					continue;
				const { options } = positions[i - 1];
				const reason = options.find(o => holds(o.after, move));
				if (reason)
					highlights.set(move, [reason.clue]);
				if (reason || automatic.has(move) || move.replay)
					continue;
				indirect.push(i);
				if (discard(move) && i > reservedThrough) {
					const group = reservedColumns(states, i);
					if (group) {
						reservedThrough = group.end;
						const pair = group.tiles.length === 2;
						add(pair ? 70 : 79, i, "reserved columns",
							group.tiles.map(tile).join(", ") + " in " + columns(group.mask).join(", "), group);
					}
				}
				// A discard can place the remaining tile in its slot, or
				// place the discarded tile in its only remaining column.
				const placements = discard(move) ? placementsAfter(before, move).filter(p =>
					p.column === move.column || p.symbol === move.symbol) : [move];
				let cases;
				if (placements.length) {
					for (const match of intersections(puzzle, before, options, placements)) {
						if (!placements.some(p => p.symbol === match.placement.symbol &&
						    p.row === match.placement.row && p.column === match.placement.column))
							continue;
						add(84, i, "intersection", evidence(match.clues), match);
						break;
					}
					for (const placement of placements) {
						cases = eitherWay(puzzle, before, placement);
						if (cases)
							break;
					}
				}
				// A reserved group explains the whole run better than
				// an either-way argument for an individual discard.
				if (!cases && discard(move) && i > reservedThrough)
					cases = eitherWayDiscard(puzzle, before, move);
				const pair = discard(move) && collision(puzzle, before, move);
				// A tentative board may be inconsistent. Use local explanations
				// there, since following arbitrary clues can hit a contradiction.
				const path = pair?.clues || (!cases && !trial && proof(clues, before, move));
				const support = cases?.clues || path;
				// A partial proof can be misleading. Keep long routes in
				// the analysis report without lighting up the whole board.
				highlights.set(move, support?.length <= 3 ? support : []);
				if (pair) {
					const last = collisions.at(-1);
					if (last && last.end === i - 1 && states[last.start].symbol === move.symbol &&
					    last.other.symbol === pair.other.symbol && last.other.row === move.row &&
					    last.clues.every((c, k) => c === pair.clues[k]))
						last.end = i;
					else
						collisions.push({ ...pair, start: i, end: i });
				}
				if (trial && !cases)
					continue;
				const score = cases ? 75 : path ? 25 : 40;
				const detail = cases ? cases.symbols.map(symbol => label({ ...cases, symbol })).join(" or ") +
					" with " + evidence(support) : path ? evidence(path) : "no single-clue chain found";
				add(score + (!options.length ? 20 : 0), i, cases ? "either way" : "indirect",
					detail + " (" + options.length + " other deductions)", cases);
			}
			triples(puzzle, states, positions, indirect, add, evidence);
			synthesized(puzzle, states, indirect, collisions, add, evidence, synthesis);
			for (const pair of collisions) {
				const { start, end, other } = pair;
				const score = 70 + Math.min(5, end - start) +
					pair.clues.filter(c => game.clueSlots(c).length === 3).length;
				const through = number(end, trial);
				add(score, start, "two-clue collision", "through #" + through + ", " +
					tile(states[start]) + " and " + tile(other) + " via " + evidence(pair.clues), pair);
			}

			return indirect;
		}

		const positions = states.map(({ domains }) => ({
			options: [...observations(clues, domains)],
			reach: game.difficultyPlacements(follow(clues, domains).domains),
			placed: game.difficultyPlacements(domains),
		}));
		const direct = (i, m) => positions[i].options.find(o => holds(o.after, m));
		const cascade = placementCascade(states, positions, boundaries);
		if (cascade) {
			const { start, end, count, discards } = cascade;
			add(70 + Math.floor((count - cascadeMinimum) / 5), start, "cascade",
				count + " tiles, " + discards + " intervening discards through #" + number(end), cascade);
		}
		let first = true;
		for (let i = 1; i < states.length; i++) {
			const move = states[i], before = states[i - 1].domains;
			const { options, reach, placed } = positions[i - 1];
			const gain = positions[i].reach - reach;
			const reason = direct(i - 1, move);
			if (first && positions[i].placed > placed) {
				add(Math.min(45, i), i, "first placement", (i - 1) + " earlier moves");
				if (i > 1 && !branches.some(b => b.start < i) && reason) {
					const wave = firstWave(puzzle, states[0].domains, move.domains);
					const placing = options.filter(o => game.difficultyPlacements(o.after) > placed);
					if (wave && wave.round >= 5 && placing.length && placing.every(o => o.clue === reason.clue)) {
						const finish = positions[i].reach === before.flat().length;
						add(finish ? 81 : 72, i, "narrow opening",
							wave.round + " rounds to " + tile(wave) + ", only " + describe(reason.clue) +
							" could produce a placement", { wave, finish });
					}
				}
				first = false;
			}
			const finish = gain > 0 && positions[i].reach === before.flat().length &&
				placed === positions[0].placed;
			if (gain >= 2 || finish) {
				// A fresh start is more interesting than an extension of a
				// sequence of placements that was already available.
				const fresh = placed === reach;
				let score = Math.min(60, 10 + 4 * gain) + (fresh ? 20 : 0);
				const facts = { reach: positions[i].reach };
				if (finish) {
					score = Math.max(score, 71);
					// The last discard can unlock the run without placing
					// anything itself. Keep that move as the replay anchor.
					const start = placed === positions[i].placed ? i + 1 : i;
					if (cascade?.start === start && (start === i || !boundaries.has(i))) {
						facts.cascade = cascade;
						score = Math.max(score, 75);
					} else {
						// follow() takes the first available placement in clue
						// order. Show the move that starts that very route.
						const first = positions[i].options.find(o => o.placement);
						const discards = states.slice(i + 1).filter(m =>
							discard(m) && !automatic.has(m) && !m.replay).length;
						if (first && discards >= insightDelay) {
							const { row, symbol, mask, clue } = first;
							facts.missed = { row, symbol, column: Math.log2(mask), clue, discards };
						}
					}
				}
				add(score, i, "opening", "placement-only reach " + reach + " → " +
					positions[i].reach + " (" + placed + " already placed)", facts);
			}
			if (!options.length)
				add(65, i, "bottleneck", "no single-clue deductions before this move");
			if (positions[i].placed > placed) {
				// A discard can itself cause several placements.
				const gained = placementsAfter(before, move);
				for (const source of gained) {
					const slot = puzzle.rows[source.row].slots[source.column];
					const leads = newLeads(options, positions[i].options, slot);
					if (leads) {
						add(50, i, "new leads", evidence(leads.map(o => o.clue)), { source, leads });
						break;
					}
				}
				if (!reason)
					continue;
				const available = n => positions[n].options.find(o =>
					gained.every(m => holds(o.after, m)));
				let start = i - 1;
				while (start && available(start - 1))
					start--;
				const wait = i - 1 - start;
				if (wait >= 5) {
					const earlier = available(start);
					const only = options.every(o => o.clue === reason.clue);
					add(Math.min(40, wait) + (only ? 35 : 0), i, "available earlier",
						gained.map(label).join(", ") + " after #" + number(start) + " via " +
						evidence([earlier.clue]) + ", " + wait + " intervening moves" +
						(only ? ", last available clue" : ""),
						{ start, source: earlier,
							earlierMove: holds(earlier.after, move) ? move : gained[0] });
				}
			}
		}

		const indirect = deductions(states, positions, add);
		missedIntersections(puzzle, states, positions, add, evidence);
		missedOpenings(puzzle, states, positions, add, evidence);
		parity(puzzle, states, positions, add, evidence);
		bottlenecks(clues, states, positions, boundaries, add, evidence, number);
		const committed = new Set(states);
		for (const trial of trials) {
			// Successful steps were already analyzed on the main path.
			// Keep their last board as the base for the untested suffix.
			let start = 0;
			while (committed.has(trial.states[start + 1]))
				start++;
			if (start === trial.states.length - 1)
				continue;
			if (start)
				trial.states = trial.states.slice(start);
			// Once a clue or row is impossible we can point to the
			// contradiction without knowing the answer. Don't attribute
			// further deductions to an inconsistent board.
			const steps = trial.states;
			let end = steps.length;
			for (const [i, step] of steps.entries()) {
				const conflict = game.positionContradiction(puzzle, step.domains, clues, { replay: true });
				if (!conflict)
					continue;
				end = i;
				const extra = steps.length - i - 1;
				if (i && extra >= 8) {
					candidates.push({ score: 95, move: i, trial,
						kind: "early contradiction", facts: { conflict, extra },
						detail: game.mapProofSymbols(conflict.message, tile) +
							" " + extra + " more moves in Suppose" });
				}
				break;
			}
			if (end < 2)
				continue;
			const options = steps.slice(0, end - 1).map(s => ({
				options: [...observations(clues, s.domains, { tentative: true })],
			}));
			deductions(steps.slice(0, end), options, (score, move, kind, detail, facts) =>
				candidates.push({ score, move, kind, detail, facts, trial }), trial);
		}

		// Anchor the comparison where play diverged, not where a
		// placement-only finish first became possible.
		const standalone = i => discard(states[i]) && !states[i].replay &&
			states[i].position !== 1 && !automatic.has(states[i]) &&
			positions[i].placed === positions[i - 1].placed;
		for (let start = 1; start < states.length; start++) {
			const before = states[start - 1].domains;
			if (!standalone(start) || positions[start - 1].reach !== before.flat().length)
				continue;
			let end = start;
			while (end + 1 < states.length && !boundaries.has(end) && standalone(end + 1))
				end++;
			if (end - start + 1 >= 5) {
				const route = shortcut(clues, before, states.slice(start, end + 1));
				if (route) {
					const placements = shortcutPlacements(clues, positions[start - 1].options,
						route, states[start]);
					const score = shortcutScore(end - start + 1, route);
					add(score, start, "shortcut", "through #" + number(end) + " via " +
						route.map(m => label(m) + " (" + describe(m.clue) + ")").join(", "),
						{ end, ...placements });
				}
			}
			start = end;
		}

		// Look back from an opening for a run of indirect moves, allowing
		// a single intervening ordinary deduction.
		for (const end of indirect) {
			if (positions[end].reach - positions[end - 1].reach < 2)
				continue;
			const run = [end];
			for (const i of indirect.filter(i => i < end).reverse()) {
				if (run[0] - i > 2 || positions[i].placed !== positions[end - 1].placed)
					break;
				run.unshift(i);
			}
			if (run.length >= 3)
				add(90, run[0], "indirect sequence", run.map(i => "#" + number(i) + " " +
					label(states[i])).join(", ") + " ending with an opening", { end });
		}

		for (const b of branches) {
			const steps = b.steps.slice(0, b.position);
			if (!steps.length)
				continue;
			const assumption = steps[0], start = b.start;
			add(b.outcome === "rejected" ? 60 : 15, start, "Suppose after",
				label(assumption) + ", depth " + b.depth + ", " + steps.length +
				(steps.length === 1 ? " step, " : " steps, ") + b.outcome);
			if (b.depth !== 1)
				continue;
			const base = states[start].domains;
			// A leftover discard needn't have any bearing on the fork.
			// Test the actual board whenever placements have stalled.
			const { placed, reach } = positions[start];
			if (reach === placed && base.flat().length - placed >= 10) {
				const trial = { states: [b.base, assumption] };
				const placing = placementOutcome(puzzle, base, assumption, false);
				const removing = placementOutcome(puzzle, base, assumption, true);
				if (placing.outcome !== removing.outcome &&
				    placing.outcome !== "stalled" && removing.outcome !== "stalled") {
					candidates.push({ score: 84, move: 1, trial, kind: "decisive assumption",
						detail: label(assumption) + ", placing: " + placing.outcome +
							" (" + placing.count + "), discarding: " + removing.outcome +
							" (" + removing.count + ")" });
				} else if (steps.length >= 5) {
					const facts = alternative(puzzle, base, synthesis);
					if (facts) {
						candidates.push({ score: 83, move: 1, trial, kind: "alternative", facts,
							detail: label(facts.placement) + " via " + evidence(facts.clues) });
					}
				}
			}
			const confirmedAt = states.findIndex((s, i) => i > start && holds(s.domains, assumption));
			if (b.outcome === "left" && confirmedAt >= 0)
				add(20, confirmedAt, "earlier assumption", label(assumption) + " explored after #" + start);
			const path = proof(clues, states[start].domains, assumption);
			if (path)
				add(35, start, "derivable assumption after", label(assumption) + " via " + evidence(path));
		}
		const order = new Map(history.events.map((event, i) => [event, i]));
		const when = c => order.get((c.trial?.states || states)[c.move]) ?? -1;
		// Of equally ranked missed contradictions, prefer the one that
		// could have saved the most moves in Suppose.
		const saved = c => c.kind === "early contradiction" ? c.facts.extra : 0;
		candidates.sort((a, b) => b.score - a.score || saved(b) - saved(a) || when(a) - when(b));
		// Rank against the replay before selected moments bring back
		// any abandoned branches or rewound moves.
		const retained = trials.length ? new Set(globalThis.LogosRecap.replayEvents(history.events)) : null;
		return { states, candidates, puzzle, highlights, order, retained, number };
	}

	// The opposite end of a triple must be exactly two columns away.
	// Use the gap only when it alone explains the discard on this board.
	function endpointReason(result, before, move, symbol) {
		if (result.kind !== "triple" || !discard(move))
			return;
		const [a, , c] = result.vars;
		const target = move.row * 6 + move.symbol;
		if (target !== a && target !== c)
			return;
		const other = target === a ? c : a;
		const tile = { row: Math.floor(other / 6), symbol: other % 6 };
		const mask = before[tile.row][tile.symbol];
		const bit = 1 << move.column;
		if (mask & ((bit << 2) | (bit >> 2)))
			return;
		return "The clues put " + symbol(move) + " and " + symbol(tile) + " two columns apart, so " +
			symbol(move) + " cannot be in column " + (move.column + 1) + ".";
	}

	// First establish A < F from the printed clues, then show what
	// that ordering rules out on the board before entering Suppose.
	function orderHint({ result, bridge, placement, clues }, base, symbol) {
		const tiles = result.vars.map(v => ({ row: Math.floor(v / 6), symbol: v % 6 }));
		const [a, f] = tiles.map(symbol);
		const b = symbol(bridge), left = symbol(bridge.left);
		const premises = [{
			clues: bridge.same ? [bridge.same, bridge.order] : [bridge.order],
			message: bridge.same ? a + " shares a column with " + left + ", which is left of " +
				b + ". So " + a + " is left of " + b + "." : a + " is left of " + b + ".",
		}, {
			clues: [bridge.neighbor],
			message: f + " is next to " + b + ". " + a + " cannot fit between them or share " +
				f + "’s column, so " + a + " must be left of " + f + ".",
		}];
		const placingLeft = placement.symbol === tiles[0].symbol;
		const other = placingLeft ? tiles[1] : tiles[0];
		const choices = columns(base.domains[other.row][other.symbol]);
		const limit = placingLeft ? "rightmost" : "leftmost";
		const edge = placingLeft ? choices.at(-1) : choices[0];
		const message = "Column " + edge + " is the " + limit + " possible column for " +
			symbol(other) + ". " + symbol(placement) + " must be " +
			(placingLeft ? "left" : "right") + " of it.";
		return { base, premises, placement, restrictions: [
			{ ...placement, mask: 1 << placement.column, clues, message },
		] };
	}

	function caption({ move, kind, facts }, states, symbol, number) {
		switch (kind) {
		case "parity":
		case "missed parity": {
			const names = facts.sequence.map(symbol);
			const [anchor, a, b, target] = names;
			const parity = facts.column % 2 ? "even" : "odd";
			const other = parity === "even" ? "odd" : "even";
			const base = kind === "parity" ? states[move - 1] : states[move];
			const { row, symbol: start } = facts.sequence[0];
			const column = Math.log2(base.domains[row][start]) + 1;
			const restrictions = facts.sequence.slice(1).map((tile, i) => {
				const mask = (column + i) % 2 ? even : odd;
				const from = i ? "an " + (mask === even ? "odd" : "even") + " column" : "column " + column;
				return { ...tile, clue: facts.clues[i], mask,
					message: names[i] + " is in " + from + ", so its neighbor " + names[i + 1] +
						" must be in an " + (mask === even ? "even" : "odd") + " column." };
			});
			return { category: kind === "parity" ? "Clever move" : "Missed opportunity",
				start: move, end: move, explain: facts,
				hint: { base, restrictions,
					placement: { ...facts.sequence[3], column: facts.column } },
				text: "Only one " + parity + " column was left for " + target + ".",
				reasons: [a + " is next to " + anchor + ", so it needs an " + parity +
					" column. That puts " + b + " in an " + other + " column and " +
					target + " in the only remaining " + parity + " one."] };
		}
		case "essential clue":
		case "one-clue bottleneck":
			return { category: "Bottleneck", beforeMove: true,
				start: move, end: move, explain: facts,
				text: kind === "essential clue" ?
					"Other clues still allowed discards, but only this clue could lead to another placement." :
					"Only one clue offered a move here." };
		case "alternative": {
			const name = symbol(facts.placement);
			let reason = relationText(facts.result, symbol) + ". That puts " +
				name + " in column " + (facts.placement.column + 1) + ".";
			if (facts.bridge) {
				const [a, f] = facts.result.vars.map(v => symbol({ row: Math.floor(v / 6), symbol: v % 6 }));
				const b = symbol(facts.bridge);
				reason = a + " is left of " + b + ". Since " + f + " is next to " + b +
					", " + a + " must also be left of " + f + ".";
			}
			return { category: "Alternative approach", beforeMove: true, start: move, end: move,
				hint: facts.bridge && orderHint(facts, states[move - 1], symbol),
				explain: facts, text: "Placing " + name + " would have avoided Suppose.", reasons: [reason] };
		}
		case "early contradiction": {
			const reason = game.mapProofSymbols(facts.conflict.message, symbol).replace(/^Contradiction: /, "");
			return { category: "Missed opportunity", start: move, end: move,
				explain: facts.conflict, text: reason + " You played " + facts.extra + " more moves in Suppose." };
		}
		case "decisive assumption": {
			const step = states[move];
			const assumption = symbol(step) + (discard(step) ? " goes elsewhere" : " goes here");
			return { category: "Clever move", start: move, end: move, explain: { clues: [] },
				text: "Placements alone solve one branch and disprove the other.",
				reasons: ["Suppose " + assumption + ". " +
					"Placements alone solve one branch and expose a contradiction in the other."] };
		}
		case "reserved columns": {
			const names = list(facts.tiles.map(symbol));
			const relation = facts.alone ? " are alone in columns " : " need columns ";
			return { category: "Clever move", start: move, end: facts.end,
				explain: { ...facts, clues: [] }, text: names + relation + list(columns(facts.mask)) + "." };
		}
		case "missed opening": {
			const [first, second] = facts.cuts;
			const where = first.column === second.column ? "there too" : "in column " + (second.column + 1);
			return { category: "Missed opportunity", start: move, end: move, explain: facts,
				hint: { deductions: facts.cuts.map((cut, i) => ({ ...cut, clue: facts.clues[i] })),
					target: facts.placement },
				text: "Ruling out " + symbol(first) + " in column " + (first.column + 1) +
					" rules out " + symbol(second) + " " + where + ", leaving only " + symbol(facts.placement) + "." };
		}
		case "missed intersection":
		case "intersection": {
			const name = symbol(facts.placement);
			const three = facts.clues.length === 3;
			const choices = columns(three ? facts.masks[0] & facts.masks[1] : facts.masks[0]);
			const a = facts.relations[0], b = facts.relations.at(-1);
			const describe = r => r.phrase + " " + symbol(r.tile);
			const missed = kind === "missed intersection";
			const text = missed && facts.finish ?
				"Two clues were enough to place " + name + ". Placements alone could finish the puzzle." :
				"Only one position for " + name + " fits " + (three ? "all three clues." : "both clues.");
			let first;
			if (three) {
				if (choices.length === 2)
					first = "Two clues put " + name + " in column " + choices.join(" or ") + ".";
			} else if (a?.fixed || (a && choices.length > 2))
				first = name + " must be " + describe(a) + ".";
			else if (choices.length === 2 && choices[0] === 3 && choices[1] === 4)
				first = name + " must be in one of the two middle columns.";
			else if (choices.length === 2)
				first = "One clue puts " + name + " in column " + choices.join(" or ") + ".";
			const second = b ? "Only one of those positions can be " + describe(b) + "." :
				"Only one of those positions fits the " + (three ? "third" : "other") + " clue.";
			return { category: missed ? "Missed opportunity" : "Clever move",
				start: move, end: move, explain: facts,
				hint: three ? undefined : {
					base: missed ? states[move] : states[move - 1],
					placement: facts.placement,
					restrictions: facts.clues.map((clue, i) => ({
						...facts.placement, clue, mask: facts.masks[i],
						message: !i && a && choices.length === 2 ?
							name + " must be " + describe(a) + ", leaving columns " + choices.join(" and ") + "." :
							undefined,
					})),
				},
				text, reasons: [first ? first + " " + second : text] };
		}
		case "narrow opening":
			return { category: "Bottleneck", beforeMove: true,
				start: move, end: move, opening: facts,
				text: "After " + (move - 1) + " discards, only one clue could produce the first placement." };
		case "missed center": {
			const name = facts.sequence.map(symbol).join("–");
			const center = symbol(facts.sequence[2]);
			return { category: "Missed opportunity", start: move, end: move, explain: facts,
				text: "Only one middle column was left for " + center + ".",
				reasons: [center + " is in the middle of " + name + ". " +
					"Only one middle column is available."] };
		}
		case "joined triples": {
			const name = facts.sequence.map(symbol).join("–");
			const center = symbol(facts.sequence[2]);
			if (facts.pair) {
				const { distance, tiles } = facts.pair, column = facts.column + 1;
				return { category: "Clever move", start: move, end: facts.end, explain: facts,
					text: "With " + center + " in column " + column + ", " + list(tiles.map(symbol)) +
						" must occupy columns " + (column - distance) + " and " + (column + distance) + "." };
			}
			return { category: "Clever move", start: move, end: facts.end, explain: facts,
				text: "Two clues form " + name + " in either direction.",
				reasons: states.slice(move, facts.end + 1).map(() =>
					name + " needs two columns on each side of " + center +
					", leaving only columns 3 and 4.") };
		}
		case "blocked triple": {
			const step = states[move];
			const range = step.column + "–" + (step.column + 2);
			const text = symbol(step) + " in column " + (step.column + 1) +
				" would leave no room for " + symbol(facts.blocked) + ".";
			return { category: "Clever move", start: move, end: move, explain: facts, text,
				reasons: [symbol(step) + " in column " + (step.column + 1) + " would put " +
					facts.sequence.map(symbol).join("–") + " in columns " + range +
					", leaving no room for " + symbol(facts.blocked) + "."] };
		}
		case "neighbor overlap": {
			const [a, b] = facts.sequence.map(symbol);
			const text = a + " and " + b + " must be neighbors, so one of them must be in column " +
				(facts.first + 1) + ".";
			return { category: "Clever move", start: move, end: facts.end, explain: facts, text };
		}
		case "triple overlap": {
			const { starts, first, last } = facts;
			const name = facts.sequence.map(symbol).join("–");
			const columns = first === last ? "column " + (first + 1) :
				"columns " + (first + 1) + " and " + (last + 1);
			const text = (starts.length === 2 ? "Both" : "All three") +
				" positions of " + name + " cover " + columns + ".";
			const ranges = starts.map(c => (c + 1) + "–" + (c + 3));
			const reasons = states.slice(move, facts.end + 1).map(step =>
				name + " fits in columns " + ranges.join(" or ") + ", so " + symbol(step) +
				" cannot be in column " + (step.column + 1) + ".");
			return { category: "Clever move", start: move, end: facts.end, combined: facts, text, reasons };
		}
		case "combined clues": {
			if (facts.sequence) {
				const order = symbol(facts.left) + " is left of " + symbol(facts.right);
				const line = facts.sequence.map(symbol).join("–");
				return { category: "Clever move", start: move, end: facts.end, combined: facts,
					text: facts.sequence.length === 5 ?
						"Since " + order + ", " + line + " must run from left to right." :
						order + ", so the order must be " + line + "." };
			}
			const reasons = states.slice(move, facts.end + 1).map((step, offset) =>
				endpointReason(facts.result, states[move + offset - 1].domains, step, symbol));
			if (reasons.every(Boolean)) {
				const [a, b, c] = facts.result.vars.map(v => symbol({ row: Math.floor(v / 6), symbol: v % 6 }));
				return { category: "Clever move", start: move, end: facts.end, combined: facts, reasons,
					text: a + " and " + c + " must be two columns apart, with " + b + " between them." };
			}
			return { category: "Clever move", start: move, end: facts.end, combined: facts,
				text: (facts.clues.length === 2 ? "Two" : "Three") + " clues imply that " +
					relationText(facts.result, symbol) + "." };
		}
		case "two-clue collision":
			return { category: "Clever move", start: move, end: facts.end, collision: facts,
				text: move === facts.end ?
					"Two clues ruled out " + symbol(states[move]) + " in column " +
						(states[move].column + 1) + "." :
					"Two clues ruled out " + (facts.end - move + 1) +
						" columns for " + symbol(states[move]) + "." };
		case "shortcut": {
			return { category: "Missed opportunity", beforeMove: true, start: move, end: facts.end,
				available: facts.available, followup: facts.followup,
				text: shortcutText(facts.available, symbol, facts.end - move + 1) };
		}
		case "either way": {
			const hint = { base: states[move - 1], cases: facts, discard: !!facts.forced };
			const [a, b] = facts.symbols.map(s => symbol({ row: facts.row, symbol: s }));
			if (facts.forced) {
				const forced = (facts.pivot ? symbol(facts.pivot) + " and " : "") + symbol(facts.forced);
				const text = "Column " + (facts.column + 1) + " holds " + a + " or " + b +
					". If it's " + b + ", " + forced +
					" must go in column " + (states[move].column + 1) + ", ruling out " + a + " either way.";
				return { category: "Clever move", start: move, end: move, text,
					explain: facts, hint, reasons: [text] };
			}
			const { placement } = facts;
			const text = "Whether " + a + " or " + b + " goes in column " + (facts.column + 1) +
				", " + symbol(placement) + " must go in column " + (placement.column + 1) + ".";
			return { category: "Clever move", start: move, end: move, text,
				explain: facts, hint,
				reasons: discard(states[move]) ? undefined : [text] };
		}
		case "available earlier": {
			const { earlierMove, start } = facts;
			const name = symbol(earlierMove);
			const what = discard(earlierMove) ? "Discarding " + name + " from" : "Placing " + name + " in";
			const action = what + " column " + (earlierMove.column + 1);
			const label = start ? "move " + number(start) : "the start";
			const when = " was already possible " + (start ? "after " : "at ") + label + ".";
			return { category: "Missed opportunity", start: move, end: move, text: action + when, earlierMove,
				onMove: (earlierMove === states[move] ? "This" : action) + when,
				earlier: { event: states[start], label, clue: facts.source.clue,
					hint: { deductions: [facts.source], target: earlierMove, discard: discard(earlierMove) },
					message: action + " was possible here, but you didn’t do it until " } };
		}
		case "cascade":
		case "opening": {
			const run = kind === "cascade" ? facts : facts.cascade;
			if (run) {
				const { count, discards, end } = run;
				const how = discards === 0 ? "without a break" : discards === 1 ?
					"with only one intervening discard" : "with only " + discards + " intervening discards";
				// Show the whole run going forward. If the opening was a
				// separate discard, show the note just after that discard.
				return { category: "Cascade", start: move, end, beforeMove: move === run.start,
					summary: count + " tiles placed", text: count + " tiles placed " + how + "." };
			}
			// A hypothetical cascade is worth showing only if the
			// placement-only finish starts with the very first tile.
			const { domains } = states[move];
			const initial = game.difficultyPlacements(states[0].domains);
			if (facts.reach !== domains.flat().length ||
			    game.difficultyPlacements(states[move - 1].domains) !== initial)
				return;
			if (facts.missed) {
				const { clue, column, discards } = facts.missed;
				return { category: "Missed opportunity", start: move, end: move,
					hint: { deductions: [facts.missed] }, explain: { clues: [clue] }, summary: discards + " avoidable discards",
					text: "Placing " + symbol(facts.missed) + " in column " + (column + 1) +
						" would have let you finish without another discard. You made " + discards + " more." };
			}
			const text = game.difficultyPlacements(domains) === initial ?
				"From here, placements alone could fill the entire board." :
				"After the first placement, the rest of the board could be filled without another discard.";
			return { category: "Cascade", start: move, end: move, text };
		}
		}
	}

	// Attach an indirect run to its opening, then let the highest-ranked
	// observation describe each stretch of play.
	function moments({ states: main, candidates, puzzle, order, retained, number = i => i }, symbol = tile, limit = 3) {
		const minimum = 70, repeatPenalty = 15;
		const eligible = [], detours = [], clever = new Set();
		for (const candidate of candidates) {
			if (candidate.score < minimum)
				break;
			const { trial } = candidate;
			const states = trial?.states || main;
			const run = candidate.kind === "indirect sequence";
			let event = run ? candidates.find(c =>
				c.kind === "opening" && c.move === candidate.facts.end) : candidate;
			// Rank the play independently of how we explain it.
			if (event.kind === "two-clue collision")
				event = candidates.find(c => c.kind === "combined clues" && c.trial === trial &&
					c.move === event.move && c.facts.end >= event.facts.end) || event;
			// The five-tile chain explains why the center needs room
			// on both sides without relying on earlier edge discards.
			if (event.kind === "combined clues" && event.facts.result)
				event = candidates.find(c => c.kind === "joined triples" && !c.facts.pair &&
					c.trial === trial && c.move === event.move && c.facts.end === event.facts.end) || event;
			const moment = caption(event, states, symbol, number);
			if (!moment)
				continue;
			if (run)
				moment.start = candidate.move;
			// An unmatched Apply copy has no step in the viewer.
			const moves = states.slice(moment.start, moment.end + 1);
			if (moves.some(step => step.replay))
				continue;
			if (moment.category === "Clever move")
				for (const step of moves)
					clever.add(step);
			const first = order?.get(moment.entry || moves[0]) ?? moment.start;
			const last = order?.get(moves.at(-1)) ?? moment.end;
			moment.before = states[moment.start - 1];
			moment.moves = moves;
			moment.start = number(moment.start, trial);
			moment.end = number(moment.end, trial);
			// A run may begin several discards before the move that
			// actually unlocks the cascade. Show the note at that move.
			if (run)
				moment.entry = states[event.move];
			const abandoned = trial && retained && moves.some(step => !retained.has(step));
			const group = abandoned ? detours : eligible;
			group.push({ ...moment, kind: event.kind, first, last, score: candidate.score });
		}

		const choices = [];
		const isCascade = m => m.kind === "cascade" || m.kind === "opening" || m.opening?.finish;
		function selectable(moment) {
			// Synthesis normalizes symmetric relations. The same
			// relationship can explain different tiles and columns.
			const result = moment.combined?.result;
			if (result && choices.some(c => c.combined?.result?.kind === result.kind &&
			    c.combined.result.vars.every((v, i) => v === result.vars[i])))
				return false;
			// An available finish and an actual run can describe the
			// same stretch even when their starting moves differ.
			if (isCascade(moment) && choices.some(isCascade))
				return false;
			// Repeatedly overlooking the same impossible clue is one lesson.
			if (moment.kind === "early contradiction" && moment.explain.clue &&
			    choices.some(c => c.kind === moment.kind && c.explain.clue === moment.explain.clue))
				return false;
			// A shorter route can subsume an interesting deduction.
			// Prefer explaining the deduction even if the shortcut scored higher.
			if (moment.kind === "shortcut" && moment.moves.some(step => clever.has(step)))
				return false;
			return !choices.some(c => c.first <= moment.last && moment.first <= c.last);
		}

		// Dropping a repeated suggestion from the caption can give the
		// other tile credit for a whole run of unrelated discards. Check
		// that the remaining suggestion can still start a shortcut.
		function distinctShortcut(moment) {
			const same = (a, b) => a.row === b.row && a.symbol === b.symbol;
			const repeated = m => choices.some(c => c.kind === "shortcut" &&
				c.available.some(a => same(a, m)));
			const available = moment.available.filter(m => !repeated(m));
			if (available.length === moment.available.length)
				return moment;
			if (!available.length)
				return;
			// We offer at most two placements, so only one can remain.
			const route = shortcut(puzzle.clues, moment.before.domains, moment.moves,
				(m, depth) => depth ? !repeated(m) : same(available[0], m));
			if (route)
				return { ...moment, available, score: shortcutScore(moment.moves.length, route),
					text: shortcutText(available, symbol, moment.moves.length) };
		}

		// Discount advice only after we've actually chosen an example.
		// Keep the original ranking on ties and prefer the surviving play.
		for (const group of [eligible, detours]) {
			while (choices.length < limit) {
				let best, high = 0;
				for (const candidate of group) {
					const moment = candidate.kind === "shortcut" ? distinctShortcut(candidate) : candidate;
					if (!moment)
						continue;
					let score = moment.score;
					if (moment.category === "Missed opportunity" || moment.kind === "alternative")
						score -= repeatPenalty * choices.filter(c => c.kind === moment.kind).length;
					if (score >= minimum && score > high && selectable(moment)) {
						best = moment;
						high = score;
					}
				}
				if (!best)
					break;
				// The compact list uses the best three in move order.
				best.rank = choices.length + 1;
				choices.push(best);
			}
		}
		return choices.sort((a, b) => a.first - b.first);
	}

	function summaryLabel(m, tile) {
		const sequence = items => items.map(tile).join("–");
		const facts = m.explain || m.combined;
		const first = m.moves[0];
		switch (m.kind) {
		case "early contradiction": {
			if (!facts.clue)
				return "Row conflict";
			const tiles = game.clueSlots(facts.clue).map(slot =>
				({ row: slot.row.puzzle.rows.indexOf(slot.row), symbol: slot.value }));
			return sequence(tiles) + " conflict";
		}
		case "reserved columns": return list(facts.tiles.map(tile)) +
			(facts.alone ? " alone" : " in columns " + list(columns(facts.mask)));
		case "essential clue": return "One essential clue";
		case "one-clue bottleneck": return "Only one usable clue";
		case "narrow opening": return "First placement after " + (m.start - 1) + " discards";
		case "cascade":
		case "opening": return m.summary || "Placements alone suffice";
		case "combined clues": {
			if (facts.sequence) return sequence(facts.sequence) + " ordering";
			const [a, b, c] = facts.result.vars.map(v => tile({ row: Math.floor(v / 6), symbol: v % 6 }));
			switch (facts.result.kind) {
			case "triple": return a + " and " + c + " two apart";
			case "same": return a + " above " + b;
			case "beside": return a + " next to " + b;
			case "left": return a + " left of " + b;
			}
			break;
		}
		case "joined triples": return facts.pair ? sequence(facts.pair.tiles) + " around " +
			tile(facts.sequence[2]) : sequence(facts.sequence);
		case "blocked triple": return tile(first) + " blocks " + tile(facts.blocked);
		case "triple overlap": return sequence(facts.sequence) + " overlap";
		case "neighbor overlap": return sequence(facts.sequence) + " neighbors";
		case "shortcut": return "Place " + m.available.map(tile).join(" and ") + " earlier";
		case "missed center": return tile(facts.sequence[2]) + " in the middle";
		case "intersection": return tile(facts.placement) +
			(facts.clues.length === 3 ? " from three clues" : " from two clues");
		case "available earlier":
			return (discard(m.earlierMove) ? "Discard " : "Place ") + tile(m.earlierMove) + " earlier";
		case "missed opening":
		case "missed intersection": return "Place " + tile(facts.placement) + " earlier";
		case "parity":
		case "missed parity": return tile(facts.sequence.at(-1)) +
			(facts.column % 2 ? " in an even column" : " in an odd column");
		case "decisive assumption": return tile(first) + " as a supposition";
		case "alternative": return tile(facts.placement) + " avoids Suppose";
		case "either way": return facts.forced ? "Rule out " + tile(first) + " either way" :
			tile(facts.placement) + " either way";
		}
		if (discard(first))
			return "Discard " + tile(first) + " from column " + (first.column + 1);
		return tile(first) + " in column " + (first.column + 1);
	}
	return { recap, moments, label, summaryLabel };
};

// Analyze the full recording, but replay only the path the player
// kept, plus any detours needed to explain a selected moment.
globalThis.LogosRecap.replayEvents = function(events, moments = []) {
	const selected = new Set();
	for (const moment of moments) {
		selected.add(moment.entry);
		for (const move of moment.moves)
			selected.add(move);
	}

	// Drop abandoned branches first. Navigating back, trying a
	// sub-lemma and backing out can then be treated as one rewind.
	const kept = [], starts = [];
	let lastSelected = -1;
	for (const event of events) {
		if (event.type === "suppose-enter")
			starts.push(kept.length);
		if (event.type === "suppose-leave") {
			const start = event.all ? starts[0] : starts.at(-1);
			starts.length = event.all ? 0 : starts.length - 1;
			const previous = kept.at(-1).type;
			if (previous !== "suppose-keep" && previous !== "suppose-reject" &&
			    lastSelected < start) {
				kept.length = start;
				continue;
			}
		}
		if (selected.has(event))
			lastSelected = kept.length;
		kept.push(event);
	}

	// Each position remembers where its replay ends. In particular,
	// undoing the result of a nested Reject also removes its branch.
	const path = [], branches = [];
	lastSelected = -1;
	for (const [i, event] of kept.entries()) {
		const branch = branches.at(-1);
		if (event.type === "suppose-rewind") {
			// Navigation goes in both directions. Only the position
			// we finally play from matters.
			if (kept[i + 1]?.type === "suppose-rewind")
				continue;
			const end = branch.ends[event.position];
			branch.ends.length = event.position + 1;
			if (end > lastSelected) {
				path.length = end;
				continue;
			}
			// Keep the return when it crosses a highlight or lands
			// inside an applied sub-lemma with no separate parent step.
		}
		if (selected.has(event))
			lastSelected = path.length;
		path.push(event);
		if (event.type === "suppose-enter")
			branches.push({ base: event.position, ends: [path.length] });
		else if (event.type === "suppose-move" || event.type === "suppose-rewind")
			branch.ends[event.position] = path.length;
		else if (event.type === "suppose-leave") {
			branches.length = event.all ? 0 : branches.length - 1;
			if (branches.length && kept[i - 1].type === "suppose-keep")
				branches.at(-1).ends[branch.base + event.position] = path.length;
		}
	}
	return path;
};

// Validate a completed export before replacing the current solo game.
// Start paused, then display the solution without playing moves, starting
// the timer or recording a result.
globalThis.LogosRecap.restore = function(puzzle, history, { parseSeed, puzzleFromSeed, puzzleGeneratorVersion }) {
	const { initial, events, final } = history;
	const seed = parseSeed(initial?.seed);
	if (history.version !== 1 || seed === null || initial.generatorVersion !== puzzleGeneratorVersion ||
	    !Array.isArray(events) || !events.length || initial.seed !== final?.seed ||
	    typeof initial.extreme !== "boolean" || initial.extreme !== final.extreme ||
	    !Array.isArray(final.revealedClues))
		throw new Error("Expected a Logos move history.");
	const board = puzzleFromSeed(seed);
	const validClue = i => initial.extreme && Number.isInteger(i) && i >= 0 && i < board.clues.length;
	if (!final.revealedClues.every(validClue))
		throw new Error("Invalid revealed clue.");
	const mask = n => Number.isInteger(n) && n >= 0 && n < 64;
	const six = (a, test) => Array.isArray(a) && a.length === 6 && a.every(test);
	const index = n => Number.isInteger(n) && n >= 0 && n < 6;
	let depth = 0, previous = initial;
	for (const event of [initial, ...events, final]) {
		if (!six(event.domains, row => six(row, mask)) ||
		    (event.placements && !six(event.placements, mask)) ||
		    (["move", "suppose-move"].includes(event.type) &&
		     ![event.row, event.column, event.symbol].every(index)))
			throw new Error("Invalid recorded position.");
		if (event !== initial && event !== final) {
			if (event.type === "suppose-enter")
				depth++;
			else if (event.type === "suppose-leave" && depth)
				depth = event.all ? 0 : depth - 1;
			else if (["suppose-move", "suppose-rewind", "suppose-keep", "suppose-reject"].includes(event.type) && depth) {
				if (!Number.isInteger(event.position) || event.position < 0 || event.position > events.length)
					throw new Error("Invalid Suppose position.");
			} else if (event.type === "reveal-clue") {
				if (!validClue(event.index))
					throw new Error("Invalid clue.");
			} else if (event.type !== "hint" && event.type !== "move")
				throw new Error("Unexpected move history event.");
			if (event.type !== "move")
				continue;
			const { row, symbol, column, action } = event;
			if (action !== "place" && action !== "remove")
				throw new Error("Invalid recorded action.");
			// As in the replay, skip mistaken clicks that left the board unchanged.
			if ((board.rows[row].slots[column].value === symbol) === (action === "place")) {
				const bit = 1 << column;
				const done = bits => action === "place" ? bits === bit : !(bits & bit);
				if (done(previous.domains[row][symbol]) || !done(event.domains[row][symbol]))
					throw new Error("Move does not match the recorded position.");
				previous = event;
			}
		}
		if (!six(event.placements, mask))
			throw new Error("Missing placement masks.");
		for (const [r, row] of board.rows.entries())
			for (const [c, slot] of row.slots.entries()) {
				const bits = event.domains[r][slot.value];
				if (!(bits & (1 << c)) || (event === final && bits !== 1 << c))
					throw new Error("Expected a completed puzzle matching the recorded seed.");
			}
	}
	if (depth)
		throw new Error("Unfinished supposition.");
	if (!puzzle.newGame(seed, true, false, initial.extreme))
		throw new Error("Invalid puzzle variant.");
	puzzle.gameOver = true;
	puzzle.scoreEligible = false;
	puzzle.pendingSeed = undefined;
	// The initial pause kept the timer off. A URL import has no dialog
	// to close to clear it before navigating the recap with arrow keys.
	puzzle.paused = false;
	for (const index of final.revealedClues || [])
		puzzle.revealExtremeClue(index, false);
	for (const row of puzzle.rows)
		for (const slot of row.slots)
			slot.displaySingle();
	puzzle.dismissExhaustedClues();
	puzzle.explainButton.disabled = true;
	puzzle.moveRecording = { version: 1, initial, events };
	puzzle.updateActionControls();
	puzzle.timerText.textContent = "—";
	puzzle.say("Replay of " + initial.seed);
	puzzle.analysisUnlocked = true;
};
