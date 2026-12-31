/* Use real browser transactions to test migration and persistence. */
var browserTestsDone = (async function() {
	const output = document.querySelector("#results");
	const factory = window.indexedDB;
	const database = "logos-storage-test-" + Date.now();
	const indexedDescriptor = Object.getOwnPropertyDescriptor(window, "indexedDB");
	const localDescriptor = Object.getOwnPropertyDescriptor(window, "localStorage");
	const values = new Map();
	const storage = {
		getItem(key) { return values.has(key) ? values.get(key) : null; },
		setItem(key, value) { values.set(key, String(value)); },
		removeItem(key) { values.delete(key); },
	};
	Object.defineProperty(window, "localStorage", { configurable: true, value: storage });
	Object.defineProperty(window, "indexedDB", { configurable: true, value: {
		open(name, version) {
			assert(name == "logos", "wrong database name");
			return factory.open(database, version);
		},
	} });
	function assert(condition, message) {
		if (!condition)
			throw new Error(message);
	}
	const passed = [];
	async function test(name, fn) {
		await fn();
		passed.push(name);
		output.textContent = passed.map(name => "PASS " + name).join("\n");
	}
	const win = { date: 1000, seed: 123, elapsed: 500, outcome: "won",
		rows: 6, columns: 6, generatorVersion: 1 };
	const loss = { date: 2000, seed: 456, elapsed: 100, outcome: "lost",
		rows: 6, columns: 6, generatorVersion: 1 };
	const old = { date: 500, seed: 789, elapsed: 900 };
	const legacy = JSON.stringify([
		{ date: win.date, seed: win.seed, elapsed: win.elapsed }, old, 1200,
	]);
	try {
		await test("upgrade version-1 history and index existing runs", async function() {
			await new Promise((resolve, reject) => {
				const request = factory.open(database, 1);
				request.onupgradeneeded = () =>
					request.result.createObjectStore("runs", { autoIncrement: true });
				request.onerror = () => reject(request.error);
				request.onsuccess = () => {
					const db = request.result;
					const transaction = db.transaction("runs", "readwrite");
					const store = transaction.objectStore("runs");
					store.add(win).onsuccess = event => { win.id = event.target.result; };
					store.add(loss).onsuccess = event => { loss.id = event.target.result; };
					transaction.oncomplete = () => { db.close(); resolve(); };
					transaction.onabort = () => { db.close(); reject(transaction.error); };
				};
			});
			const history = await accessRunHistory();
			assert(history.gameStats.won == 1 && history.gameStats.lost == 1 &&
			       history.highScores.length == 1 && history.highScores[0].id == win.id,
			       "upgrade lost existing runs or failed to populate the index");
		});
		await test("history browsing returns wins and losses with their database keys", async function() {
			const history = await accessRunHistory(null, true);
			assert(history.runs.length == 2 && history.runs[0].id == win.id &&
			       history.runs[1].id == loss.id && history.runs[1].outcome == "lost" &&
			       history.runs[1].seed == loss.seed,
			       "full history lost a run, its key, or its fields");
		});
		await test("difficulty backfill preserves the run and survives another read", async function() {
			const before = (await accessRunHistory(null, true)).runs;
			const difficulty = { version: 1, score: 60.5, level: "medium" };
			assert(await saveRunDifficulty(win.id, difficulty), "cache write failed");
			const after = (await accessRunHistory(null, true)).runs;
			const saved = after.find(run => run.id == win.id);
			assert(saved.difficulty.score == 60.5 && saved.difficulty.level == "medium" &&
			       saved.difficulty.version === 1,
			       "difficulty did not persist");
			delete saved.difficulty;
			assert(JSON.stringify(before) == JSON.stringify(after),
			       "backfill changed other fields, keys, counts, or runs");
			assert(await saveRunDifficulty(999999, difficulty), "missing-key transaction failed");
			assert((await accessRunHistory(null, true)).runs.length == before.length,
			       "backfill recreated a missing run");
		});
		await test("difficulty cache failures are harmless", async function() {
			const open = indexedDB.open;
			indexedDB.open = function() { throw new Error("storage unavailable"); };
			try {
				assert(await saveRunDifficulty(win.id, { score: 1, level: "easy" }) === false,
				       "cache failure escaped to the caller");
			} finally {
				indexedDB.open = open;
			}
		});
		await test("import legacy scores without duplicating recorded wins", async function() {
			storage.setItem("highScores", legacy);
			storage.setItem("gameStats", JSON.stringify({ won: 99, lost: 88 }));
			storage.setItem("soundEffects", "false");
			storage.setItem("multiplayerPlayerName", "test player");
			const history = await accessRunHistory();
			const runs = history.highScores;
			assert(history.gameStats.won == 3 && history.gameStats.lost == 1 && runs.length == 3,
			       "import duplicated a win or preserved obsolete aggregate counts");
			const imported = runs.find(run => run.seed == old.seed);
			assert(imported.date == old.date && imported.elapsed == old.elapsed &&
			       imported.outcome == "won" && imported.rows == 6 &&
			       imported.columns == 6 && imported.generatorVersion == 1,
			       "import lost score data or used incorrect defaults");
			assert(runs.some(run => run.elapsed == 1200 && run.date === null),
			       "an early score with no date or seed was lost");
			assert(!values.has("highScores") && !values.has("gameStats") &&
			       values.get("soundEffects") == "false" &&
			       values.get("multiplayerPlayerName") == "test player",
			       "cleanup left obsolete data or removed preferences");
		});
		await test("repeating an import is harmless", async function() {
			storage.setItem("highScores", legacy);
			assert((await accessRunHistory()).gameStats.won == 3,
			       "repeating the migration duplicated scores");
		});
		await test("new runs are appended even when their score matches", async function() {
			const repeated = Object.assign({}, win);
			delete repeated.id;
			const history = await accessRunHistory(repeated);
			assert(history.gameStats.won == 4 && repeated.id != win.id,
			       "de-duplication incorrectly discarded a new run");
		});
		await test("failed opening leaves legacy data for retry", async function() {
			storage.setItem("highScores", JSON.stringify([old]));
			storage.setItem("gameStats", "{\"won\":99,\"lost\":88}");
			const open = indexedDB.open;
			indexedDB.open = function() { throw new Error("storage unavailable"); };
			try {
				assert(await accessRunHistory() === null && values.has("highScores") &&
				       values.has("gameStats"), "failed opening removed legacy data");
			} finally {
				indexedDB.open = open;
			}
			assert((await accessRunHistory()).gameStats.won == 4 && !values.has("highScores"),
			       "retry failed or duplicated legacy scores");
		});
		await test("aborted import preserves legacy data", async function() {
			storage.setItem("highScores", JSON.stringify([{ date: 3000, seed: 999, elapsed: 800 }]));
			const add = IDBObjectStore.prototype.add;
			IDBObjectStore.prototype.add = function(value) {
				const request = add.call(this, value);
				request.addEventListener("success", () => this.transaction.abort());
				return request;
			};
			try {
				assert(await accessRunHistory() === null && values.has("highScores"),
				       "aborted import removed legacy data");
			} finally {
				IDBObjectStore.prototype.add = add;
			}
			assert((await accessRunHistory()).gameStats.won == 5 && !values.has("highScores"),
			       "retry after abort did not import exactly one score");
		});
		await test("Pantheon reads only the ten fastest wins", async function() {
			/* Include many faster losses and tied winning times. */
			for (let i = 1; i <= 25; i++) {
				await accessRunHistory({ outcome: "won", elapsed: i * 100, date: i, seed: i });
				await accessRunHistory({ outcome: "lost", elapsed: 0, date: i, seed: i });
			}
			const getAll = IDBObjectStore.prototype.getAll;
			const getAllKeys = IDBObjectStore.prototype.getAllKeys;
			const openCursor = IDBObjectStore.prototype.openCursor;
			const indexCursor = IDBIndex.prototype.openCursor;
			let visited = 0;
			IDBObjectStore.prototype.getAll = IDBObjectStore.prototype.getAllKeys =
				IDBObjectStore.prototype.openCursor = function() {
					throw new Error("unexpected full-store read");
				};
			IDBIndex.prototype.openCursor = function(range) {
				const request = indexCursor.call(this, range);
				request.addEventListener("success", () => {
					if (request.result)
						visited++;
				});
				return request;
			};
			try {
				const history = await accessRunHistory();
				assert(history && history.gameStats.won == 30 && history.gameStats.lost == 26 &&
				       history.highScores.length == 10 && visited == 10,
				       "indexed query read too many records or returned incorrect totals");
				assert(JSON.stringify(history.highScores.map(run => run.elapsed)) ==
				       JSON.stringify([100, 200, 300, 400, 500, 500, 500, 600, 700, 800]) &&
				       history.highScores.every(run => run.outcome == "won"),
				       "indexed query ranked losses or returned the wrong top ten");
				assert(history.highScores[4].id == win.id,
				       "ties did not retain primary-key order");
				visited = 0;
				const run = { outcome: "won", elapsed: 50, date: 4000, seed: 888 };
				const updated = await accessRunHistory(run);
				assert(updated && updated.gameStats.won == 31 && visited == 10 &&
				       updated.highScores[0].id == run.id,
				       "saving a result did not use the index or include the new run");
			} finally {
				IDBObjectStore.prototype.getAll = getAll;
				IDBObjectStore.prototype.getAllKeys = getAllKeys;
				IDBObjectStore.prototype.openCursor = openCursor;
				IDBIndex.prototype.openCursor = indexCursor;
			}
		});
		await test("difficulty rankings find ten matching wins and earlier unrated candidates", async function() {
			for (let i = 0; i < 12; i++) {
				await accessRunHistory({outcome: "won", elapsed: 10000+i, date: i, seed: i,
					difficulty: { version: 1, score: 80, level: "hard"}});
				await accessRunHistory({outcome: "won", elapsed: 10+i, date: i, seed: i,
					difficulty: { version: 1, score: 20, level: "easy"}});
			}
			await accessRunHistory({outcome: "lost", elapsed: 0, date: 1, seed: 1,
				difficulty: { version: 1, score: 80, level: "hard"}});
			const candidate = {outcome: "won", elapsed: 1, date: 1, seed: 0xe2a689dd,
				rows: 6, columns: 6, generatorVersion: 1};
			await accessRunHistory(candidate);
			const history = await accessRunHistory(null, false, "hard");
			assert(history.highScores.length == 10 && history.highScores[0].elapsed == 10000 &&
			       history.highScores[9].elapsed == 10009 &&
			       history.highScores.every(run => run.outcome == "won" && run.difficulty.level == "hard"),
			       "difficulty ranking included losses, other levels, or the wrong times");
			assert(history.unratedRuns.some(run => run.id == candidate.id),
			       "an earlier unclassified win was not offered for backfill");
		});
		await test("stale ratings are queued for refresh and replaced persistently", async function() {
			const stale = [
				{seed: 0x98079244, difficulty: {score: 100, level: "hard"}},
				{seed: 0xe2a689dd, difficulty: {version: 0, score: 20, level: "easy"}},
			];
			for (const [i, run] of stale.entries()) {
				Object.assign(run, {outcome: "won", elapsed: 2 + i, date: 123,
					rows: 6, columns: 6, generatorVersion: 1});
				await accessRunHistory(run);
			}
			const before = await accessRunHistory(null, false, "hard");
			assert(stale.every(run => before.unratedRuns.some(entry => entry.id === run.id)),
			       "stale labels were treated as current by the IndexedDB query");
			assert(before.highScores.every(run => !stale.some(old => old.id === run.id)),
			       "stale Hard rating entered the current ranking");
			for (const run of stale)
				assert(await saveRunDifficulty(run.id, puzzleDifficulty(puzzleFromSeed(run.seed))));
			const after = await accessRunHistory(null, true, "hard");
			assert(after.highScores.some(run => run.id === stale[1].id) &&
			       !after.highScores.some(run => run.id === stale[0].id),
			       "refreshed labels did not change ranking membership");
			for (const run of stale) {
				const saved = after.runs.find(entry => entry.id === run.id);
				assert(saved.difficulty.version === 1 && hasRunDifficulty(saved),
				       "refreshed version was not persisted");
				const {difficulty, ...fields} = saved;
				const {difficulty: previous, ...original} = run;
				assert(JSON.stringify(fields) === JSON.stringify(original), "refresh changed run fields");
			}
		});
		await test("multiplayer runs persist once without entering solo summaries", async function() {
			const before = await accessRunHistory(null, true);
			assert(before.hasMultiplayer === false, "solo history enabled multiplayer rankings");
			const shared = { ...win, id: undefined, elapsed: 1, multiplayer: true,
				multiplayerId: "room-game-1", players: ["Plato", "Socrates"],
				difficulty: { level: "easy", version: 1 } };
			delete shared.id;
			const copies = [structuredClone(shared), structuredClone(shared)];
			await Promise.all(copies.map(run => accessRunHistory(run)));
			assert(copies[0].id === copies[1].id, "concurrent copies received different database keys");
			await accessRunHistory(structuredClone(shared));
			await accessRunHistory({ ...shared, multiplayerId: "room-game-2", outcome: "lost" });
			const after = await accessRunHistory(null, true);
			assert(after.hasMultiplayer === true, "shared records were not detected");
			assert(after.runs.length === before.runs.length + 2, "shared run was duplicated or lost");
			assert(JSON.stringify(after.gameStats) === JSON.stringify(before.gameStats) &&
			       JSON.stringify(after.highScores) === JSON.stringify(before.highScores),
			       "multiplayer run changed solo statistics or rankings");
			const saved = after.runs.find(run => run.multiplayerId === shared.multiplayerId);
			assert(saved.players.join() === "Plato,Socrates" && saved.multiplayer && saved.elapsed === 1,
			       "shared run metadata did not survive storage");
			for (const level of ["easy", "medium", "hard"]) {
				const summary = await accessRunHistory(null, false, level);
				assert(!summary.highScores.some(run => run.multiplayer) &&
				       !summary.unratedRuns.some(run => run.multiplayer),
				       "multiplayer run entered a difficulty ranking or backfill");
			}
		});
		await test("multiplayer rankings have separate statistics and difficulty filters", async function() {
			const summary = await accessRunHistory(null, false, "all", true);
			assert(summary.gameStats.won === 1 && summary.gameStats.lost === 1 &&
			       summary.highScores.length === 1 && summary.highScores[0].multiplayer,
			       "multiplayer summary mixed in solo results");
			const easy = await accessRunHistory(null, false, "easy", true);
			const hard = await accessRunHistory(null, false, "hard", true);
			assert(easy.highScores.length === 1 && hard.highScores.length === 0 &&
			       hard.gameStats.won === 1, "difficulty filter lost multiplayer mode or changed totals");
		});
		await test("multiplayer summaries and duplicate saves use indexes", async function() {
			for (let i = 0; i < 20; i++)
				await accessRunHistory({ ...win, elapsed: 0, multiplayer: 1,
					multiplayerId: "fast-shared-" + i });
			const openCursor = IDBObjectStore.prototype.openCursor;
			const indexCursor = IDBIndex.prototype.openCursor;
			let visited = 0;
			IDBObjectStore.prototype.openCursor = function() {
				throw new Error("unexpected full-store scan");
			};
			IDBIndex.prototype.openCursor = function(range) {
				const request = indexCursor.call(this, range);
				request.addEventListener("success", () => {
					if (request.result) visited++;
				});
				return request;
			};
			try {
				const history = await accessRunHistory();
				assert(history && visited === 10 && history.highScores.length === 10 &&
				       history.highScores.every(run => !run.multiplayer),
				       "Pantheon scanned multiplayer runs or more than ten solo wins");
				visited = 0;
				const duplicate = await accessRunHistory({ ...win, elapsed: 0, multiplayer: 1,
					multiplayerId: "fast-shared-0" });
				assert(duplicate && visited === 10, "duplicate save scanned the history");
			} finally {
				IDBObjectStore.prototype.openCursor = openCursor;
				IDBIndex.prototype.openCursor = indexCursor;
			}
		});
		await test("version-2 upgrade indexes existing solo runs and preserves keys", async function() {
			await new Promise((resolve, reject) => {
				const request = factory.deleteDatabase(database);
				request.onsuccess = resolve;
				request.onerror = () => reject(request.error);
			});
			await new Promise((resolve, reject) => {
				const request = factory.open(database, 2);
				request.onupgradeneeded = () => {
					const store = request.result.createObjectStore("runs", { autoIncrement: true });
					store.createIndex("outcomeElapsed", ["outcome", "elapsed"]);
					const soloWin = { ...win };
					delete soloWin.multiplayer;
					store.add(soloWin, 7);
					store.add(loss, 8);
				};
				request.onsuccess = () => { request.result.close(); resolve(); };
				request.onerror = () => reject(request.error);
			});
			const history = await accessRunHistory(null, true);
			assert(history && history.runs.length === 2 && history.gameStats.won === 1 &&
			       history.gameStats.lost === 1 && history.highScores[0].id === 7 &&
			       history.runs.map(run => run.multiplayer).join() === "0,0",
			       "upgrade lost records, keys, or solo index entries");
			assert(await saveRunDifficulty(7, { version: 1, score: 20, level: "easy" }),
			       "difficulty cache could not open the upgraded database");
		});
		await test("Chronicle loads compressed moves separately from scores", async function() {
			assert(await loadRunMoves(7) === null, "old run unexpectedly has moves");
			const initial = { seed: formatSeed(win.seed), generatorVersion: 1,
				extreme: false, revealedClues: [], timerElapsed: 0,
				domains: initialDomains(puzzleFromSeed(win.seed)), placements: Array(6).fill(0) };
			const history = { initial, events: [{ type: "hint", stage: 1, timerElapsed: 1234 }] };
			const before = await accessRunHistory(null, true);
			await accessRunMoves(7, await encodeRunMoves(history));
			const after = await accessRunHistory(null, true);
			assert(JSON.stringify(before) === JSON.stringify(after), "move data changed scores");
			const restored = await loadRunMoves(7);
			assert(restored.initial.seed === initial.seed && restored.events[0].stage === 1 &&
				restored.events[0].timerElapsed === 1234, "move data did not survive a fresh read");
			assert(await loadRunMoves(8) === null, "moves leaked to a different run");
		});
		await test("a new database creates the index", async function() {
			await new Promise((resolve, reject) => {
				const request = factory.deleteDatabase(database);
				request.onsuccess = resolve;
				request.onerror = () => reject(request.error);
			});
			const history = await accessRunHistory();
			assert(history && !history.gameStats.won && !history.gameStats.lost &&
			       !history.highScores.length, "new database could not query its index");
		});
		await test("a multiplayer loss alone enables the shared rankings", async function() {
			const history = await accessRunHistory({ ...loss, multiplayer: 1, multiplayerId: "only-loss" });
			assert(history.hasMultiplayer && !history.highScores.length,
			       "existence check required a multiplayer win");
		});
		await test("untimed completions persist outside the score index", async function() {
			const before = await accessRunHistory(null, true);
			const timed = { ...loss };
			delete timed.id;
			await accessRunHistory(timed);
			const zen = { ...win, seed: timed.seed };
			delete zen.elapsed;
			delete zen.id;
			const history = await accessRunHistory(zen, true);
			assert(history.runs.length === before.runs.length + 2 &&
			       history.gameStats.won === before.gameStats.won &&
			       history.gameStats.lost === before.gameStats.lost + 1 &&
			       !history.highScores.some(run => run.id === zen.id),
			       "untimed completion was missing from history or entered the score index");
			const reloaded = await accessRunHistory(null, true);
			const appended = reloaded.runs.slice(before.runs.length);
			assert(appended.length === 2 && appended[0].id === timed.id &&
			       appended[1].id === zen.id && !("elapsed" in appended[1]),
			       "reload did not preserve the initial loss followed by its Zen completion");
		});
		await test("Extreme times persist without entering any Pantheon", async function() {
			const before = await accessRunHistory(null, true);
			const rating = { version: 1, complete: true, level: 3, score: 4000 };
			const records = [];
			for (let i = 0; i < 12; i++) {
				const run = { ...win, date: 9000 + i, seed: 0, elapsed: i,
					extreme: true, extremeDifficulty: rating };
				delete run.id;
				await accessRunHistory(run);
				records.push(run);
			}
			const shared = { ...win, extreme: true, extremeDifficulty: rating,
				elapsed: 0, multiplayer: 1, multiplayerId: "extreme-shared" };
			delete shared.id;
			await accessRunHistory(shared);
			await accessRunHistory({ ...shared });
			for (const multiplayer of [false, true])
				for (const level of ["all", "easy", "medium", "hard"]) {
					const history = await accessRunHistory(null, true, level, multiplayer);
					assert(history && !history.highScores.some(run => run.extreme) &&
					       !(history.unratedRuns || []).some(run => run.extreme),
					       "Extreme run entered a ranking or ordinary rating backfill");
				}
			const history = await accessRunHistory(null, true);
			assert(history.runs.length === before.runs.length + 13,
			       "Extreme records were lost or a shared result was duplicated");
			assert(history.highScores.map(run => run.id).join() ===
			       before.highScores.map(run => run.id).join(),
			       "skipping fast Extreme runs truncated the ordinary ranking");
			assert(history.runs.find(run => run.id === records[0].id).elapsed === 0,
			       "Extreme time was not retained");
			const infinite = { version: 1, complete: false, stalled: true, level: null };
			assert(await saveRunDifficulty(records[0].id, infinite));
			const saved = (await accessRunHistory(null, true)).runs.find(run => run.id === records[0].id);
			assert(saved.extremeDifficulty.stalled && saved.extremeDifficulty.level === null &&
			       saved.extreme && saved.elapsed === 0,
			       "Extreme cache update changed the run or lost its infinite rating");
		});
		output.textContent += "\n" + passed.length + " tests passed";
		return true;
	} catch (error) {
		output.textContent += "\nFAIL " + error.stack;
		return false;
	} finally {
		Object.defineProperty(window, "indexedDB", indexedDescriptor);
		Object.defineProperty(window, "localStorage", localDescriptor);
		factory.deleteDatabase(database);
	}
})();
