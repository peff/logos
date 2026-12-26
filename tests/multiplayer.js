import {
	Logos, makePuzzle,
} from "./helpers.js";
import {
	InMemoryMultiplayerNetwork, MultiplayerSession, assert, boardState,
	makeSession, stopAll, wrongMove, captureMultiplayerRuns, finishSharedPuzzle,
} from "./multiplayer-helpers.js";

Deno.test("multiplayer resync preserves seasonal symbols until the next game", function() {
	let date = new Date(2026, 9, 26);
	const symbols = () => Logos.seasonalMaskForDate(date);
	const host = makeSession("host", "host", symbols);
	const guest = makeSession("guest", "guest", symbols);
	const network = new InMemoryMultiplayerNetwork(host.session);
	const revealed = game => game.puzzle.symbols[3]
		.filter(symbol => typeof symbol != "string").length;
	try {
		host.session.start(0x12345678);
		network.addGuest(guest.session);
		assert(revealed(host) == 1 && revealed(guest) == 1);
		date = new Date(2026, 9, 31);
		guest.session.receiveSync(host.session.syncMessage());
		assert(revealed(guest) == 1, "resync changed an existing game's artwork");
		host.session.start(0x12345678);
		assert(revealed(host) == 6 && revealed(guest) == 6,
		       "restarting the same seed did not refresh both players' symbols");
		date = new Date(2026, 10, 1);
		guest.session.receiveSync(host.session.syncMessage());
		assert(revealed(guest) == 6, "midnight resync removed active artwork");
		host.session.start(42);
		assert(revealed(host) == 0 && revealed(guest) == 0,
		       "new multiplayer game did not restore classic symbols");
	} finally {
		stopAll(host, guest);
	}
});

Deno.test("custom rows stay local across multiplayer moves, resyncs, and restarts", function() {
	const host = makeSession("host", "host");
	const guest = makeSession("guest", "guest");
	const network = new InMemoryMultiplayerNetwork(host.session);
	try {
		host.session.start(42);
		network.addGuest(guest.session);
		guest.puzzle.symbolSets.Custom = Logos.defaultSymbolConfig();
		guest.puzzle.symbolSets.Custom.rows[0].set = "math";
		guest.puzzle.symbolSets.Custom.rows[0].color = "#abcdef";
		guest.puzzle.setTileSet("custom");
		const move = wrongMove(guest.puzzle);
		guest.puzzle.requestTileAction(move.slot, move.value, "remove");
		assert(boardState(host.puzzle) == boardState(guest.puzzle));
		assert(host.puzzle.symbols === Logos.defaultSymbols &&
			guest.puzzle.symbols[0] === Logos.symbolRows.math.symbols);
		guest.session.receiveSync(host.session.syncMessage());
		assert(guest.puzzle.symbols[0] === Logos.symbolRows.math.symbols);
		host.session.start(43);
		assert(host.puzzle.symbols === Logos.defaultSymbols &&
			guest.puzzle.symbols[0] === Logos.symbolRows.math.symbols);
		assert(boardState(host.puzzle) == boardState(guest.puzzle));
	} finally {
		stopAll(host, guest);
		localStorage.removeItem("tileSet");
	}
});

Deno.test("multiplayer routes host and guest actions through the host", function() {
	const host = makeSession("host", "host");
	const guest = makeSession("guest", "alice");
	const network = new InMemoryMultiplayerNetwork(host.session);
	host.session.start(0x12345678);
	network.addGuest(guest.session);

	assert(boardState(host.puzzle) == boardState(guest.puzzle),
	       "the guest did not receive the initial game");

	let move = wrongMove(host.puzzle);
	host.puzzle.requestTileAction(move.slot, move.value, "remove");
	assert(host.session.revision == 1 && guest.session.revision == 1 &&
	       boardState(host.puzzle) == boardState(guest.puzzle),
	       "a host action did not synchronize");

	move = wrongMove(guest.puzzle, 1);
	guest.puzzle.requestTileAction(move.slot, move.value, "remove");
	assert(host.session.revision == 2 && guest.session.revision == 2 &&
	       boardState(host.puzzle) == boardState(guest.puzzle),
	       "a guest action did not synchronize");
	stopAll(host, guest);
});

Deno.test("a late multiplayer guest reconstructs the command history", function() {
	const host = makeSession("host", "host");
	host.session.start(0x87654321);

	for (let column = 0; column < 3; column++) {
		const move = wrongMove(host.puzzle, column);
		host.puzzle.requestTileAction(move.slot, move.value, "remove");
	}

	const guest = makeSession("guest", "late");
	new InMemoryMultiplayerNetwork(host.session).addGuest(guest.session);
	assert(guest.session.revision == host.session.revision &&
	       boardState(guest.puzzle) == boardState(host.puzzle),
	       "the late guest did not replay the host history");
	assert(guest.puzzle.sounds.length == 0,
	       "history replay produced move sounds");
	stopAll(host, guest);
});

Deno.test("remote moves dismiss exhausted clues locally", function() {
	const host = makeSession("host", "host");
	const guest = makeSession("guest", "alice");
	let dismissals = 0;
	guest.puzzle.dismissExhaustedClues = function() { dismissals++; };
	const network = new InMemoryMultiplayerNetwork(host.session);
	host.session.start(0x76543210);
	network.addGuest(guest.session);
	dismissals = 0;

	const move = wrongMove(host.puzzle);
	host.puzzle.requestTileAction(move.slot, move.value, "remove");
	assert(dismissals == 1,
	       "a remote commit did not check the guest's exhausted clues");
	stopAll(host, guest);
});

Deno.test("history replay checks exhausted clues after each tile move", function() {
	const host = makeSession("host", "host");
	host.session.start(0x13572468);
	for (let i = 0; i < 3; i++) {
		const move = wrongMove(host.puzzle, i);
		host.puzzle.requestTileAction(move.slot, move.value, "remove");
	}

	const guest = makeSession("guest", "late");
	let dismissals = 0;
	guest.puzzle.dismissExhaustedClues = function() { dismissals++; };
	new InMemoryMultiplayerNetwork(host.session).addGuest(guest.session);
	assert(dismissals == 3,
	       "history replay did not preserve clue dismissal order");
	stopAll(host, guest);
});

Deno.test("concurrent tile moves can commit even in the same slot", function() {
	const host = makeSession("host", "host");
	const guest = makeSession("guest", "alice");
	const queued = [];
	try {
		host.session.start(0xabcdef01);
		guest.session.connectHost(message => queued.push(message));
		host.session.addPeer("alice", message => guest.session.receive("host", message));

		const { slot, value } = wrongMove(guest.puzzle);
		const other = slot.possible.findIndex((ok, i) => ok && i != value && i != slot.value);
		assert(other >= 0);
		guest.puzzle.requestTileAction(slot, value, "remove");
		guest.puzzle.requestTileAction(slot, slot.value, "place");
		const hostMove = wrongMove(host.puzzle);
		host.puzzle.requestTileAction(hostMove.slot, other, "remove");
		for (const command of queued)
			host.session.receive("alice", command);

		assert(host.session.revision == 3 && guest.session.revision == 3 && slot.single);
		assert(host.session.contributions.get("alice").discarded == 1 &&
		       host.session.contributions.get("alice").placed == 1);
		assert(!guest.session.lastRejection && boardState(guest.puzzle) == boardState(host.puzzle));
	} finally {
		stopAll(host, guest);
	}
});

Deno.test("overtaken tile moves need no reply or extra credit", function() {
	const host = makeSession("host", "host");
	const guest = makeSession("guest", "alice");
	const queued = [], replies = [];
	try {
		host.session.start(0xabcdef01);
		guest.session.connectHost(message => queued.push(message));
		host.session.addPeer("alice", message => {
			replies.push(message.type);
			guest.session.receive("host", message);
		});

		const { slot, value } = wrongMove(guest.puzzle);
		guest.puzzle.requestTileAction(slot, value, "remove");
		guest.puzzle.requestTileAction(slot, value, "place");
		const move = wrongMove(host.puzzle);
		host.puzzle.requestTileAction(move.slot, move.value, "remove");
		replies.length = 0;
		assert(queued.length == 2);
		for (const command of queued)
			host.session.receive("alice", command);

		assert(!replies.length && host.session.revision == 1 && guest.session.revision == 1);
		assert(!host.session.contributions.has("alice") &&
		       host.session.contributions.get("host").discarded == 1);
		assert(boardState(guest.puzzle) == boardState(host.puzzle));
	} finally {
		stopAll(host, guest);
	}
});

Deno.test("a gap in committed moves still resynchronizes the guest", function() {
	const host = makeSession("host", "host");
	const guest = makeSession("guest", "alice");
	try {
		host.session.start(0xabcdef01);
		guest.session.connectHost(message => host.session.receive("alice", message));
		host.session.addPeer("alice", message => {
			if (message.type != "commit" || message.revision != 1)
				guest.session.receive("host", message);
		});
		for (let i = 0; i < 2; i++) {
			const move = wrongMove(host.puzzle, i);
			host.puzzle.requestTileAction(move.slot, move.value, "remove");
		}
		assert(guest.session.revision == 2 && boardState(guest.puzzle) == boardState(host.puzzle));
	} finally {
		stopAll(host, guest);
	}
});

Deno.test("an accepted mistake loses the multiplayer game for everyone", function() {
	const host = makeSession("host", "host");
	host.session.rules.continueAfterLoss = false;
	const guest = makeSession("guest", "alice");
	const network = new InMemoryMultiplayerNetwork(host.session);
	host.session.start(0x10203040);
	network.addGuest(guest.session);

	const move = wrongMove(guest.puzzle);
	guest.puzzle.requestTileAction(move.slot, move.value, "place");
	assert(host.puzzle.gameOver && guest.puzzle.gameOver &&
	       host.session.revision == 1 && guest.session.revision == 1,
	       "a guest mistake was not committed as a shared loss");
	const stats = guest.session.summary.find(player => player.id == "alice");
	assert(stats.scoringEndedBy.type == "place" && stats.mistakes == 1 &&
	       !stats.eliminated && !stats.placed, "loss credited the revealed solution");
	stopAll(host, guest);
});

Deno.test("the host's multiplayer rules override guest preferences", function() {
	const host = makeSession("host", "host");
	host.session.rules.continueAfterLoss = false;
	const guestPuzzle = makePuzzle(6, true, Logos.defaultSymbols);
	guestPuzzle.practiceModePreference = true;
	guestPuzzle.continueAfterLoss = true;
	const guest = {
		puzzle: guestPuzzle,
		session: new MultiplayerSession(guestPuzzle, {
			role: "guest",
			playerId: "alice",
		}),
	};
	const network = new InMemoryMultiplayerNetwork(host.session);
	host.session.start(0x42424242);
	network.addGuest(guest.session);

	assert(!guest.puzzle.practiceMode &&
	       !guest.puzzle.continueAfterLoss && !guest.puzzle.scoreEligible,
	       "the guest retained conflicting single-player rules");
	guest.session.leave();
	assert(guest.puzzle.practiceModePreference &&
	       guest.puzzle.continueAfterLoss &&
	       !guest.puzzle.actionController,
	       "leaving did not restore the guest's preferences");
	stopAll(host, guest);
});

Deno.test("the host can start a new shared game", function() {
	const host = makeSession("host", "host");
	host.session.rules.continueAfterLoss = false;
	const guest = makeSession("guest", "alice");
	const network = new InMemoryMultiplayerNetwork(host.session);
	host.session.start(0x11111111);
	network.addGuest(guest.session);

	const move = wrongMove(guest.puzzle);
	guest.puzzle.requestTileAction(move.slot, move.value, "place");
	assert(host.puzzle.gameOver && guest.puzzle.gameOver,
	       "the first game did not end");
	host.session.start(0x22222222);
	assert(!host.puzzle.gameOver && !guest.puzzle.gameOver &&
	       host.session.revision == 0 && guest.session.revision == 0 &&
	       host.puzzle.seed == 0x22222222 &&
	       guest.puzzle.seed == 0x22222222 &&
	       boardState(host.puzzle) == boardState(guest.puzzle),
	       "the replacement game was not synchronized");
	stopAll(host, guest);
});

Deno.test("manual clue choices reach all guests and survive replay", function() {
	const host = makeSession("host", "host");
	const alice = makeSession("guest", "alice");
	const bob = makeSession("guest", "bob");
	const network = new InMemoryMultiplayerNetwork(host.session);
	host.session.start(0x12345678);
	network.addGuest(alice.session);
	network.addGuest(bob.session);
	const index = host.puzzle.clues.findIndex(clue => clue.display);
	alice.puzzle.clues[index].display.onpointerdown({
		button: 2, pointerType: "mouse", preventDefault() {},
	});
	for (const game of [host, alice, bob])
		assert(!game.puzzle.clues[index].active,
		       "a guest dismissal was not shared");
	bob.puzzle.requestClueAction(bob.puzzle.clues[index], true);
	for (const game of [host, alice, bob])
		assert(game.puzzle.clues[index].active,
		       "a guest restoration was not shared");
	host.puzzle.requestClueAction(host.puzzle.clues[index], false);
	const late = makeSession("guest", "late");
	network.addGuest(late.session);
	assert(!late.puzzle.clues[index].active && late.session.revision == 3,
	       "a late guest lost the manual clue choice");
	stopAll(host, alice, bob, late);
});

Deno.test("concurrent clue choices set the requested state across intervening moves", function() {
	const host = makeSession("host", "host");
	const guest = makeSession("guest", "alice");
	const queued = [];
	try {
		host.session.start(0x12345678);
		guest.session.connectHost(message => queued.push(message));
		host.session.addPeer("alice", message => guest.session.receive("host", message));
		const [first, second] = guest.puzzle.clues.filter(clue => clue.display);
		const index = guest.puzzle.clues.indexOf(first);
		const other = guest.puzzle.clues.indexOf(second);
		for (const game of [host, guest])
			game.puzzle.autoDismissClues = false;

		for (const active of [false, true]) {
			for (const clue of [first, second])
				clue.display.onpointerdown({ button: 2, pointerType: "mouse", preventDefault() {} });
			const move = wrongMove(host.puzzle);
			host.puzzle.requestTileAction(move.slot, move.value, "remove");
			host.puzzle.requestClueAction(host.puzzle.clues[index], active);
			assert(queued.length == 2);
			host.session.receive("alice", queued.shift());
			host.session.receive("alice", queued.shift());
			assert(!guest.session.lastRejection);
			for (const game of [host, guest])
				assert(game.puzzle.clues[index].active === active &&
				       game.puzzle.clues[other].active === active);
		}
	} finally {
		stopAll(host, guest);
	}
});

Deno.test("the host can enter Zen immediately but only leave it on the next game", function() {
	const host = makeSession("host", "host");
	const guest = makeSession("guest", "alice");
	const late = makeSession("guest", "late");
	const network = new InMemoryMultiplayerNetwork(host.session);
	const runs = captureMultiplayerRuns(host);
	const original = host.puzzle.practiceModePreference;
	try {
		host.session.start(42);
		network.addGuest(guest.session);
		host.puzzle.togglePause();
		assert(host.puzzle.setPracticeMode(true));
		for (const game of [host, guest])
			assert(game.puzzle.practiceMode && game.puzzle.practiceModePreference &&
			       !game.puzzle.manualPaused && !game.puzzle.paused && game.puzzle.timerTimeout === null);
		assert(!host.puzzle.setPracticeMode(false));
		const wrong = wrongMove(guest.puzzle);
		guest.puzzle.requestTileAction(wrong.slot, wrong.value, "place");
		network.addGuest(late.session);
		for (const game of [host, guest, late])
			assert(!game.puzzle.practiceModePreference && game.puzzle.practiceMode &&
			       !game.puzzle.gameOver && game.puzzle.timerTimeout === null &&
			       !game.puzzle.options.querySelector("#practice-mode").checked);
		finishSharedPuzzle(host);
		assert(!runs.length && !late.session.summary.some(player => player.scoringEndedBy));
		host.session.start(43);
		for (const game of [host, guest, late])
			assert(!game.puzzle.practiceMode && game.puzzle.timerTimeout !== null);
		host.puzzle.setPracticeMode(true);
		guest.session.leave();
		assert(!guest.puzzle.practiceModePreference && !guest.puzzle.options.querySelector("#practice-mode").checked);
		host.session.leave();
		assert(host.puzzle.practiceModePreference);
	} finally {
		stopAll(host, guest, late);
		host.puzzle.setPracticeMode(original);
	}
});

Deno.test("changing continuation cannot change a previous loss on resync", function() {
	const host = makeSession("host", "host");
	const guest = makeSession("guest", "alice");
	const network = new InMemoryMultiplayerNetwork(host.session);
	const original = host.puzzle.continueAfterLoss;
	try {
		network.addGuest(guest.session);
		for (const enabled of [false, true]) {
			host.session.start(42);
			host.puzzle.setContinueAfterLoss(enabled);
			assert(guest.puzzle.continueAfterLoss === enabled &&
			       guest.puzzle.options.querySelector("#continue-after-loss").checked === enabled);
			const { slot, value } = wrongMove(guest.puzzle);
			guest.puzzle.requestTileAction(slot, value, "place");
			assert(host.puzzle.gameOver === !enabled && guest.puzzle.gameOver === !enabled);
			host.puzzle.setContinueAfterLoss(!enabled);
			host.puzzle.setPracticeMode(true);
			guest.session.requestSync();
			assert(guest.puzzle.gameOver === !enabled && guest.puzzle.practiceMode === enabled &&
			       guest.puzzle.continueAfterLoss === !enabled, "resync reinterpreted the loss");
			host.puzzle.setPracticeMode(false);
		}
		host.session.start(43);
		assert(!host.puzzle.continueAfterLoss && !guest.puzzle.continueAfterLoss);
		host.session.leave();
		assert(!host.puzzle.continueAfterLoss, "leaving reverted the host's choice");
	} finally {
		stopAll(host, guest);
		host.puzzle.setContinueAfterLoss(original);
	}
});

Deno.test("continued multiplayer losses honor host preferences and replay", function() {
	const puzzle = makePuzzle(6, true, Logos.defaultSymbols);
	puzzle.continueAfterLoss = true;
	const host = { puzzle, session: new MultiplayerSession(puzzle, {
		role: "host", playerId: "host",
	}) };
	const guest = makeSession("guest", "alice");
	const network = new InMemoryMultiplayerNetwork(host.session);
	host.session.start(0x10203040);
	network.addGuest(guest.session);
	const mistake = wrongMove(guest.puzzle);
	guest.puzzle.requestTileAction(mistake.slot, mistake.value, "place");
	for (const game of [host, guest])
		assert(game.puzzle.continuedFromLoss && game.puzzle.practiceMode &&
		       !game.puzzle.gameOver, "the shared loss did not allow continuation");
	const move = wrongMove(host.puzzle);
	host.puzzle.requestTileAction(move.slot, move.value, "remove");
	assert(host.session.revision == 2 && guest.session.revision == 2 &&
	       boardState(host.puzzle) == boardState(guest.puzzle),
	       "a move after the loss did not synchronize");
	const late = makeSession("guest", "late");
	network.addGuest(late.session);
	assert(late.puzzle.continuedFromLoss && late.puzzle.practiceMode &&
	       !late.puzzle.timerStarted &&
	       late.puzzle.timerElapsed == host.puzzle.timerElapsed &&
	       boardState(late.puzzle) == boardState(host.puzzle),
	       "a late guest did not reconstruct the continued loss and stopped timer");
	host.session.start(0x22222222);
	assert(!host.puzzle.practiceMode && !guest.puzzle.practiceMode &&
	       !late.puzzle.practiceMode && host.puzzle.continueAfterLoss,
	       "a new shared game did not restore the host's rules");
	host.session.leave();
	assert(host.puzzle.continueAfterLoss,
	       "leaving changed the host's continuation preference");
	stopAll(host, guest, late);
});

Deno.test("replay preserves restoration of an exhausted clue and the finish time", function() {
	const host = makeSession("host", "host");
	host.puzzle.autoDismissClues = true;
	host.session.start(0x12345678);
	for (const row of host.puzzle.rows)
		for (const slot of row.slots)
			if (!slot.single)
				host.puzzle.requestTileAction(slot, slot.value, "place");
	assert(host.puzzle.gameOver, "the host did not finish the puzzle");
	const finished = host.session.history.at(-1);
	host.puzzle.timerElapsed = 1000;
	const index = host.puzzle.clues.findIndex(clue => clue.display && !clue.active);
	assert(index >= 0, "no clue was automatically dismissed");
	host.puzzle.requestClueAction(host.puzzle.clues[index], true);
	host.session.history.at(-1).committedAt = finished.committedAt + 5000;
	const guest = makeSession("guest", "late");
	guest.puzzle.autoDismissClues = true;
	new InMemoryMultiplayerNetwork(host.session).addGuest(guest.session);
	assert(guest.puzzle.clues[index].active,
	       "replay dismissed a clue restored after its last tile move");
	assert(guest.puzzle.timerElapsed == 1000,
	       "a clue action after the finish changed the replayed timer");
	stopAll(host, guest);
});

Deno.test("multiplayer menus and hidden tabs stay local for every player", function() {
	const host = makeSession("host", "host");
	const guest = makeSession("guest", "guest");
	const late = makeSession("guest", "late");
	const realNow = Date.now;
	let now = 1000000;
	Date.now = () => now;
	try {
		host.session.start(0x12345678);
		const network = new InMemoryMultiplayerNetwork(host.session);
		network.addGuest(guest.session);
		for (const game of [host, guest]) {
			game.puzzle.options.hidden = true;
			game.puzzle.toggleOptions();
			assert(!host.puzzle.paused && !guest.puzzle.paused &&
			       host.puzzle.timerTimeout !== null && guest.puzzle.timerTimeout !== null,
			       "a local menu paused the shared game");
			now += 60000;
			const move = wrongMove(guest.puzzle);
			guest.puzzle.requestTileAction(move.slot, move.value, "remove");
			assert(host.session.revision == guest.session.revision &&
			       boardState(host.puzzle) == boardState(guest.puzzle),
			       "a menu blocked another player's move");
			game.puzzle.toggleOptions();
			game.puzzle.setPageHidden(true);
			now += 60000;
			assert(!host.puzzle.paused && !guest.puzzle.paused,
			       "a hidden tab paused the shared game");
			guest.puzzle.togglePause();
			assert(host.puzzle.manualPaused && guest.puzzle.manualPaused,
			       "a hidden tab prevented a shared pause");
			now += 30000;
			guest.puzzle.togglePause();
			game.puzzle.setPageHidden(false);
			assert(!host.puzzle.paused && !guest.puzzle.paused &&
			       host.puzzle.timerStarted == guest.puzzle.timerStarted,
			       "returning from a hidden tab changed the shared clock");
		}
		host.puzzle.togglePause();
		const elapsed = host.puzzle.timerElapsed;
		now += 60000;
		network.addGuest(late.session);
		assert(late.puzzle.timerTimeout === null && late.puzzle.timerElapsed == elapsed,
		       "a late guest counted time while the room was paused");
		late.puzzle.togglePause();
		assert(host.puzzle.timerStarted == late.puzzle.timerStarted &&
		       host.puzzle.timerStarted == guest.puzzle.timerStarted,
		       "a late guest could not resume everyone's clock");
	} finally {
		stopAll(host, guest, late);
		Date.now = realNow;
	}
});

Deno.test("multiplayer clock synchronization does not depend on matching system clocks", function() {
	const host = makeSession("host", "host");
	const guest = makeSession("guest", "guest");
	const realNow = Date.now;
	let now = 1000000;
	Date.now = () => now;
	try {
		host.session.start(0x12345678);
		now += 12000;
		const sync = host.session.syncMessage();
		now += 3600000;
		guest.session.receive("host", sync);
		assert(now - guest.puzzle.timerStarted == 12000,
		       "a guest's system clock offset changed the elapsed time");
	} finally {
		stopAll(host, guest);
		Date.now = realNow;
	}
});

Deno.test("guests request shared pause states without toggling duplicate requests", function() {
	const host = makeSession("host", "host");
	const guest = makeSession("guest", "guest");
	const other = makeSession("guest", "other");
	try {
		host.session.start(0x12345678);
		const network = new InMemoryMultiplayerNetwork(host.session);
		network.addGuest(guest.session);
		network.addGuest(other.session);
		assert(!guest.puzzle.timer.disabled, "a guest cannot use the pause button");
		guest.puzzle.togglePause();
		for (const game of [host, guest, other])
			assert(game.puzzle.manualPaused && game.puzzle.timerTimeout === null,
			       "a guest pause did not stop everyone's clock");
		other.session.requestPause(true);
		assert(host.puzzle.manualPaused, "a second pause request resumed the host");
		other.puzzle.togglePause();
		for (const game of [host, guest, other])
			assert(!game.puzzle.manualPaused && game.puzzle.timerTimeout !== null,
			       "a guest resume did not restart everyone's clock");
		guest.session.requestPause(false);
		assert(!host.puzzle.manualPaused, "a second resume request paused the host");
		host.session.receive("stranger", {
			type: "pause", seed: host.session.seed, paused: true,
		});
		assert(!host.puzzle.manualPaused, "an unknown peer paused the room");
		host.session.receive("guest", {
			type: "pause", seed: host.session.seed + 1, paused: true,
		});
		assert(!host.puzzle.manualPaused, "a request for an old puzzle paused the room");
	} finally {
		stopAll(host, guest, other);
	}
});

Deno.test("host clock heartbeats correct drift without sending on every tick", function() {
	const host = makeSession("host", "host");
	const guest = makeSession("guest", "guest");
	const realNow = Date.now;
	let now = 1000000;
	Date.now = () => now;
	let messages = 0;
	try {
		host.session.start(0x12345678);
		host.session.addPeer("guest", message => {
			if (message.type == "clock") messages++;
			guest.session.receive("host", message);
		});
		host.session.timerTick();
		const initial = messages;
		guest.puzzle.timerStarted -= 5000;
		for (let i = 0; i < 9; i++) {
			now += 1000;
			host.session.timerTick();
		}
		assert(messages == initial, "a heartbeat was sent before ten seconds");
		now += 1000;
		host.session.timerTick();
		assert(messages == initial + 1 &&
		       host.puzzle.timerStarted == guest.puzzle.timerStarted,
		       "the heartbeat did not correct the guest's clock");
		host.session.removePeer("guest");
		now += 10000;
		host.session.timerTick();
		assert(messages == initial + 1, "a heartbeat was sent with no guests");
	} finally {
		stopAll(host, guest);
		Date.now = realNow;
	}
});

Deno.test("every player sees roster changes without replaying the puzzle", function() {
	const host = makeSession("host", "host");
	const alice = makeSession("guest", "alice");
	const bob = makeSession("guest", "bob");
	try {
		host.session.setPlayerName("Helen");
		alice.session.setPlayerName("Alice");
		bob.session.setPlayerName("Bob");
		host.session.start(0x12345678);
		const network = new InMemoryMultiplayerNetwork(host.session);
		network.addGuest(alice.session);
		const move = wrongMove(alice.puzzle);
		alice.puzzle.requestTileAction(move.slot, move.value, "remove");
		const identity = alice.puzzle.gameIdentity;
		network.addGuest(bob.session);
		for (const game of [host, alice, bob]) {
			assert(game.session.players.map(player => player.name).join() == "Helen,Alice,Bob",
			       "the roster did not include all player names");
			assert(game.session.players[0].role == "host",
			       "the roster did not identify the host");
		}
		assert(alice.puzzle.gameIdentity == identity && alice.session.revision == 1,
		       "a roster update replayed an existing guest's puzzle");
		host.session.setPeerState("bob", "interrupted");
		assert(alice.session.players[2].state == "interrupted",
		       "an interrupted connection was not shared");
		host.session.setPeerState("bob", "connected");
		assert(alice.session.players[2].state == "connected",
		       "a recovered connection was not shared");
		host.session.removePeer("bob");
		assert(alice.session.players.length == 2 && host.session.players.length == 2,
		       "a departed player remained in the shared roster");
		host.session.start(0x87654321);
		assert(alice.session.players.map(player => player.name).join() == "Helen,Alice",
		       "starting a new game lost the roster");
		let cleared = false;
		alice.session.onPlayersChanged = players => { cleared = players.length == 0; };
		alice.session.leave();
		assert(cleared && alice.session.players.length == 0,
		       "leaving did not clear the roster");
	} finally {
		stopAll(host, alice, bob);
	}
});

Deno.test("multiplayer connects in a lobby and any player can start a game", function() {
	const oldPuzzle = makePuzzle(6, true, Logos.defaultSymbols);
	const host = { puzzle: oldPuzzle, session: new MultiplayerSession(oldPuzzle, {
		role: "host", playerId: "host",
	}) };
	const guest = makeSession("guest", "guest");
	try {
		assert(host.session.ready && !guest.session.ready && !guest.session.requestNewGame(),
		       "an unconnected guest could request a game");
		new InMemoryMultiplayerNetwork(host.session).addGuest(guest.session);
		for (const game of [host, guest]) {
			assert(game.session.ready && game.session.seed === null &&
			       game.puzzle.seed === undefined && game.puzzle.gameOver &&
			       game.puzzle.timerTimeout === null && !game.puzzle.timer.hidden &&
			       game.puzzle.timerText.textContent === "—" &&
			       game.puzzle.clues.length == 0 && game.session.players.length == 2,
			       "connecting started a game or retained an old puzzle");
			assert(game.puzzle.hClueSlots.every(slot => !slot.onclick),
			       "the lobby retained clickable clues from the old game");
		}
		host.puzzle.randomPuzzleSeed = () => 0x87654321;
		guest.puzzle.randomPuzzleSeed = () => 0x87654321;
		guest.session.requestNewGame();
		for (const game of [host, guest])
			assert(game.session.gameId == 1 && game.session.seed == 0x87654321 &&
			       !game.puzzle.gameOver && game.puzzle.timerTimeout !== null,
			       "a guest could not start the shared game from the lobby");
		assert(boardState(host.puzzle) == boardState(guest.puzzle), "new boards differ");
		assert([host, guest].every(game => game.session.recentActions.size == 1 &&
		       game.session.recentActions.get("guest")?.[0].type == "new-game"),
		       "the new game was not attributed to its guest requester");
		host.session.requestNewGame();
		assert(host.session.gameId == 2 && guest.session.gameId == 2,
		       "the host could not replace a shared game");
		assert([host, guest].every(game => game.session.recentActions.size == 1 &&
		       game.session.recentActions.get("host")?.[0].type == "new-game"),
		       "host new game did not replace the previous starter's activity");
		guest.session.requestNewGame();
		assert(host.session.gameId == 3 && guest.session.gameId == 3,
		       "the guest could not replace a shared game");
	} finally {
		stopAll(host, guest);
	}
});

Deno.test("simultaneous new-game requests start only one puzzle", function() {
	const host = makeSession("host", "host");
	const alice = makeSession("guest", "alice");
	const bob = makeSession("guest", "bob");
	try {
		const network = new InMemoryMultiplayerNetwork(host.session);
		network.addGuest(alice.session);
		network.addGuest(bob.session);
		const queue = [];
		alice.session.connectHost(message => queue.push(["alice", message]));
		bob.session.connectHost(message => queue.push(["bob", message]));
		host.puzzle.randomPuzzleSeed = () => 0x12345678;
		alice.session.requestNewGame();
		bob.session.requestNewGame();
		for (const [from, message] of queue) host.session.receive(from, message);
		assert([host, alice, bob].every(game => game.session.gameId == 1),
		       "concurrent requests replaced the newly started game");
		assert([host, alice, bob].every(game => game.session.recentActions.size == 1 &&
		       game.session.recentActions.get("alice")?.[0].type == "new-game"),
		       "a coalesced request changed the new game's attribution");
		host.session.receive("stranger", { type: "new-game", gameId: 1 });
		assert(host.session.gameId == 1, "an unknown player started a game");
	} finally {
		stopAll(host, alice, bob);
	}
});

Deno.test("moves from a previous game cannot affect a replacement with the same seed", function() {
	const host = makeSession("host", "host");
	const guest = makeSession("guest", "guest");
	try {
		host.session.start(0x12345678);
		new InMemoryMultiplayerNetwork(host.session).addGuest(guest.session);
		let queued;
		guest.session.connectHost(message => queued = message);
		const move = wrongMove(guest.puzzle);
		guest.puzzle.requestTileAction(move.slot, move.value, "remove");
		host.session.start(0x12345678);
		host.session.receive("guest", queued);
		assert(host.session.revision == 0 && guest.session.revision == 0 &&
		       guest.session.lastRejection &&
		       boardState(host.puzzle) == boardState(guest.puzzle),
		       "an old move was accepted into the replacement game");
	} finally {
		stopAll(host, guest);
	}
});

Deno.test("empty requester difficulty choices do not clear only one player's game", function() {
	const host = makeSession("host", "host");
	const guest = makeSession("guest", "guest");
	try {
		host.session.start(0x12345678);
		new InMemoryMultiplayerNetwork(host.session).addGuest(guest.session);
		guest.puzzle.randomDifficulties = [];
		guest.session.requestNewGame();
		assert(host.session.gameId == 1 && guest.session.gameId == 1 &&
		       !host.puzzle.gameOver && !guest.puzzle.gameOver &&
		       boardState(host.puzzle) == boardState(guest.puzzle),
		       "a rejected new-game request cleared the host's puzzle");
	} finally {
		stopAll(host, guest);
	}
});

Deno.test("recent player actions retain attribution across sync and reset with the game", function() {
	const host = makeSession("host", "host");
	const guest = makeSession("guest", "alice");
	const late = makeSession("guest", "bob");
	const network = new InMemoryMultiplayerNetwork(host.session);
	try {
		host.session.start(0x12345678);
		network.addGuest(guest.session);
		let move = wrongMove(guest.puzzle);
		guest.puzzle.requestTileAction(move.slot, move.value, "remove");
		const commit = host.session.history[0];
		assert(host.session.recentActions.get("alice")[0].type == "remove" &&
		       !host.session.recentActions.get("alice")[0].mistake,
		       "guest discard was not attributed correctly");
		host.session.receiveCommand("alice", {
			...commit, expectedRevision: 0,
		});
		assert(guest.session.recentActions.get("alice").length == 1,
		       "duplicate commit added another activity");
		guest.puzzle.togglePause();
		guest.session.requestPause(true);
		host.puzzle.togglePause();
		host.session.timerChanged();
		assert(host.session.recentActions.get("alice").map(a => a.type).join() == "remove,pause",
		       "guest pause was misattributed or duplicated");
		assert(host.session.recentActions.get("host").map(a => a.type).join() == "new-game,resume",
		       "host resume or clock heartbeat was recorded incorrectly");
		network.addGuest(late.session);
		const snapshot = session => JSON.stringify([...session.recentActions]);
		assert(snapshot(host.session) == snapshot(guest.session) &&
		       snapshot(host.session) == snapshot(late.session),
		       "live and late guests have different histories");
		guest.session.requestSync();
		assert(snapshot(host.session) == snapshot(guest.session), "sync duplicated history");
		for (let i = 0; i < 14; i++)
			host.puzzle.togglePause();
		assert(host.session.recentActions.get("host").length == 12 &&
		       snapshot(host.session) == snapshot(guest.session), "history was not bounded");
		guest.session.requestSync();
		assert(snapshot(host.session) == snapshot(guest.session),
		       "sync did not retain all twelve actions");
		move = wrongMove(guest.puzzle);
		guest.puzzle.requestTileAction(move.slot, move.value, "place");
		assert(host.session.recentActions.get("alice").at(-1).mistake &&
		       snapshot(host.session) == snapshot(guest.session), "mistake was not marked");
		host.session.start(0x12345678);
		assert([host, guest, late].every(game => game.session.recentActions.size == 1 &&
		       JSON.stringify(game.session.recentActions.get("host")) == '[{"type":"new-game"}]'),
		       "new game retained old activity");
	} finally {
		stopAll(host, guest, late);
	}
});

Deno.test("hint requests share zen mode and attribution but keep explanations local", function() {
	const host = makeSession("host", "host");
	const guest = makeSession("guest", "alice");
	const late = makeSession("guest", "bob");
	const network = new InMemoryMultiplayerNetwork(host.session);
	try {
		host.session.start(0x12345678);
		network.addGuest(guest.session);
		guest.puzzle.hintAcknowledged = false;
		guest.puzzle.hint(1);
		assert(guest.puzzle.pendingHint && host.session.revision == 0,
		       "opening the hint notice recorded a hint");
		guest.puzzle.finishHintNotice(false);
		assert(!host.puzzle.practiceMode && !guest.puzzle.practiceMode,
		       "canceling the notice changed the game mode");
		guest.puzzle.hint(1);
		guest.puzzle.finishHintNotice(true);
		for (const game of [host, guest])
			assert(game.puzzle.practiceMode &&
			       game.puzzle.timerTimeout === null && !game.puzzle.practiceModePreference,
			       "the hint did not stop everyone's clock and enter game-local zen mode");
		assert(guest.puzzle.hintRequest?.stage == 1 && !host.puzzle.hintRequest,
		       "the hint was not confined to the requester");
		guest.puzzle.hint(2);
		assert(host.session.recentActions.get("alice").length == 2 &&
		       guest.session.recentActions.get("alice").every(action => action.type == "hint"),
		       "repeated hint presses did not create separate attributed events");
		guest.session.receiveCommit(host.session.history.at(-1));
		assert(guest.session.recentActions.get("alice").length == 2,
		       "a duplicate hint commit was logged twice");
		host.puzzle.hint(1);
		assert(host.session.recentActions.get("host").at(-1).type == "hint" &&
		       guest.puzzle.hintRequest.stage == 2 && host.puzzle.hintRequest.stage == 1,
		       "host hint changed another player's explanation");
		network.addGuest(late.session);
		guest.session.requestSync();
		for (const game of [guest, late])
			assert(game.puzzle.practiceMode &&
			       game.puzzle.timerTimeout === null && !game.puzzle.hintRequest &&
			       JSON.stringify([...game.session.recentActions]) ==
			       JSON.stringify([...host.session.recentActions]),
			       "sync did not replay zen mode and history without showing hints");
		host.session.start(0x12345678);
		assert([host, guest, late].every(game => !game.puzzle.practiceMode &&
		       game.puzzle.timerTimeout !== null),
		       "a new game retained hint-induced zen mode");
	} finally {
		stopAll(host, guest, late);
	}
});

Deno.test("shared results use the host's time and names, without replay duplicates", function() {
	const host = makeSession("host", "host");
	const guest = makeSession("guest", "alice");
	const late = makeSession("guest", "bob");
	const hostRuns = captureMultiplayerRuns(host);
	const guestRuns = captureMultiplayerRuns(guest);
	const lateRuns = captureMultiplayerRuns(late);
	const network = new InMemoryMultiplayerNetwork(host.session);
	try {
		host.session.setPlayerName("Plato");
		guest.session.playerName = "Socrates";
		host.session.start(0x12345678);
		network.addGuest(guest.session);
		host.session.addPeer("departed", () => {}, "Hypatia");
		host.session.removePeer("departed");
		host.puzzle.timerStarted = Date.now() - 45000;
		guest.puzzle.timerStarted = Date.now() - 900000;
		finishSharedPuzzle(host);
		assert(hostRuns.length == 1 && guestRuns.length == 1 &&
		       JSON.stringify(hostRuns) == JSON.stringify(guestRuns), "peers saved different results");
		const run = hostRuns[0];
		assert(run.multiplayer && run.outcome == "won" && run.elapsed >= 45000 &&
		       run.elapsed < 60000 && run.players.join() == "Plato,Socrates,Hypatia" && run.difficulty,
		       "result lost host timing, participant names, or normal run fields");
		guest.session.receiveCommit(host.session.history.at(-1));
		guest.session.requestSync();
		network.addGuest(late.session);
		assert(guestRuns.length == 1 && lateRuns.length == 0,
		       "replay duplicated a result or gave a completed run to a late arrival");
		host.session.start(0x12345678);
		finishSharedPuzzle(host);
		assert(hostRuns.length == 2 && guestRuns.length == 2 && lateRuns.length == 1 &&
		       hostRuns[0].multiplayerId != hostRuns[1].multiplayerId,
		       "reusing a seed did not create a separate shared run");
	} finally {
		stopAll(host, guest, late);
	}
});

Deno.test("resync recovers a missed result for an existing participant", function() {
	const host = makeSession("host", "host");
	const guest = makeSession("guest", "alice");
	captureMultiplayerRuns(host);
	const runs = captureMultiplayerRuns(guest);
	try {
		host.session.start(0x12345678);
		new InMemoryMultiplayerNetwork(host.session).addGuest(guest.session);
		const sender = host.session.peers.get("alice");
		host.session.peers.set("alice", message => { if (!message.result) sender(message); });
		finishSharedPuzzle(host);
		assert(!runs.length, "the result was not dropped by the test");
		host.session.peers.set("alice", sender);
		guest.session.requestSync();
		guest.session.requestSync();
		assert(runs.length == 1 && runs[0].elapsed == host.session.result.elapsed,
		       "resync did not recover exactly one authoritative result");
	} finally {
		stopAll(host, guest);
	}
});

Deno.test("multiplayer contributions count eliminated candidates, including automatic placements", function() {
	const host = makeSession("host", "host");
	const guest = makeSession("guest", "alice");
	const late = makeSession("guest", "bob");
	const network = new InMemoryMultiplayerNetwork(host.session);
	try {
		host.session.start(42);
		network.addGuest(guest.session);
		const remaining = () => host.puzzle.rows.flatMap(row => row.slots)
			.reduce((sum, slot) => sum + (slot.single ? 0 :
				slot.possible.filter((possible, i) => possible && i != slot.value).length), 0);
		const total = remaining();
		let credit;
		for (const discard of [false, true]) {
			host.session.start(42);
			assert(!host.session.summary && !guest.session.summary &&
			       !host.session.contributions.size && !guest.session.contributions.size);
			const { slot } = wrongMove(guest.puzzle);
			if (discard) {
				for (const [i, possible] of slot.possible.entries())
					if (!slot.single && possible && i != slot.value)
						guest.puzzle.requestTileAction(slot, i, "remove");
				host.session.removePeer("alice");
				network.addGuest(late.session);
				const departed = late.session.contributions.get("alice");
				assert(departed.eliminated == credit && departed.color == guest.session.contributions.get("alice").color,
				       "late join lost a departed player's progress");
			} else {
				guest.puzzle.requestTileAction(slot, slot.value, "place");
				credit = total - remaining();
			}
			for (const game of [host, guest])
				assert(game.session.contributions.get("alice").eliminated == credit &&
				       game.session.remainingChoices + credit == total, "live progress missed a cascade");
			finishSharedPuzzle(host);
			const [leader, other] = host.session.summary;
			assert(leader.id == "host" && other.id == "alice" && other.eliminated == credit &&
			       leader.eliminated + other.eliminated == total, "progress depended on click order");
			assert(discard ? !other.placed && other.discarded > 0 :
			       other.placed == 1 && !other.discarded, "automatic moves counted as clicks");
		}
		late.session.requestSync();
		assert(JSON.stringify(late.session.summary) == JSON.stringify(host.session.summary),
		       "resync lost a departed player's contribution");
	} finally {
		stopAll(host, guest, late);
	}
});

Deno.test("multiplayer losses and zen eligibility follow solo recording rules", function() {
	const host = makeSession("host", "host");
	const guest = makeSession("guest", "alice");
	const hostRuns = captureMultiplayerRuns(host);
	const guestRuns = captureMultiplayerRuns(guest);
	try {
		host.session.rules.continueAfterLoss = true;
		host.session.start(0x12345678);
		new InMemoryMultiplayerNetwork(host.session).addGuest(guest.session);
		const mistake = wrongMove(guest.puzzle);
		guest.puzzle.requestTileAction(mistake.slot, mistake.value, "place");
		assert(hostRuns.length == 1 && guestRuns.length == 1 && hostRuns[0].outcome == "lost",
		       "continued loss did not save a shared loss");
		assert(!host.session.summary && !guest.session.summary);
		const second = wrongMove(host.puzzle);
		host.puzzle.requestTileAction(second.slot, second.slot.value, "remove");
		finishSharedPuzzle(host);
		const [leader, other] = guest.session.summary;
		assert(leader.mistakes == 1 && !leader.scoringEndedBy && leader.eliminated > 0 &&
		       other.scoringEndedBy.type == "place" && !other.eliminated);
		assert(hostRuns.length == 1 && guestRuns.length == 1, "continued completion saved another run");
		host.session.start(0x12345678);
		guest.puzzle.hintAcknowledged = true;
		guest.puzzle.hint(1);
		finishSharedPuzzle(host);
		const assisted = guest.session.summary[1];
		assert(assisted.hints == 1 && assisted.scoringEndedBy.type == "hint" && !assisted.eliminated);
		assert(hostRuns.length == 1 && guestRuns.length == 1, "hint-assisted game was recorded");
		host.session.rules.practiceMode = true;
		host.session.start(0x12345678);
		guest.puzzle.hint(1);
		const zenMistake = wrongMove(host.puzzle);
		host.puzzle.requestTileAction(zenMistake.slot, zenMistake.value, "place");
		finishSharedPuzzle(host);
		assert(!guest.session.summary.some(player => player.scoringEndedBy));
		assert(hostRuns.length == 1 && guestRuns.length == 1, "initial zen game was recorded");
	} finally {
		stopAll(host, guest);
	}
});

Deno.test("seed controls start and restart shared games through the host", function() {
	const host = makeSession("host", "host");
	const guest = makeSession("guest", "guest");
	try {
		new InMemoryMultiplayerNetwork(host.session).addGuest(guest.session);
		for (const game of [host, guest]) {
			game.puzzle.toggleOptions = () => { game.puzzle.options.hidden = true; };
			game.puzzle.randomDifficulties = [];
		}
		const input = guest.puzzle.options.querySelector("#game-seed");
		input.value = "10699";
		guest.puzzle.playSeed();
		assert(host.session.seed === 0x10699 && guest.session.seed === 0x10699 &&
		       boardState(host.puzzle) === boardState(guest.puzzle), "guest seed did not synchronize");
		assert(host.session.recentActions.get("guest")[0].type === "new-game");
		const firstRun = host.session.runId;
		guest.puzzle.playSeed();
		assert(host.session.runId !== firstRun && host.session.seed === 0x10699,
		       "restarting the same seed did not create a new shared run");
		host.puzzle.options.querySelector("#game-seed").value = "0";
		host.puzzle.playSeed();
		assert(host.session.seed === 0 && guest.session.seed === 0, "host seed zero was lost");
		const gameId = host.session.gameId;
		input.value = "not-a-seed";
		guest.puzzle.playSeed();
		assert(input.validationMessage && host.session.gameId === gameId,
		       "invalid seed was accepted");
		for (const seed of [-1, 0x100000000, 1.5, null, "10699"])
			host.session.receive("guest", {type: "new-game", gameId, seed});
		host.session.receive("guest", {type: "new-game", gameId: gameId - 1, seed: 1});
		assert(host.session.gameId === gameId, "invalid or stale request changed the game");
		guest.puzzle.randomDifficulties = ["easy"];
		guest.puzzle.randomPuzzleSeed = () => {
			assert(guest.puzzle.randomDifficulties.join() === "easy");
			return 0x12345678;
		};
		host.puzzle.randomPuzzleSeed = () => { throw Error("host chose a guest seed"); };
		input.value = "not-a-seed";
		guest.puzzle.playSeed(true);
		assert(host.session.seed === 0x12345678 && guest.session.seed === 0x12345678,
		       "random action did not request a requester-selected random game");
	} finally {
		stopAll(host, guest);
	}
});

Deno.test("hosting adopts the solo position and clock without old action history", function() {
	const puzzle = makePuzzle(6, true, Logos.defaultSymbols);
	puzzle.newGame(0x12345678);
	const remove = wrongMove(puzzle);
	puzzle.requestTileAction(remove.slot, remove.value, "remove");
	const placed = puzzle.rows[1].slots.find(slot => !slot.single);
	puzzle.requestTileAction(placed, placed.value, "place");
	const clue = puzzle.clues.find(clue => clue.display);
	puzzle.applyClueAction(clue, false);
	puzzle.timerStarted = Date.now() - 45000;
	puzzle.stopTimer();
	puzzle.paused = true;
	puzzle.resumeAfterModal = true;
	const before = boardState(puzzle);
	const host = {puzzle, session: new MultiplayerSession(puzzle, {role: "host", playerId: "host"})};
	const guest = makeSession("guest", "guest");
	const hostRuns = captureMultiplayerRuns(host);
	const guestRuns = captureMultiplayerRuns(guest);
	try {
		assert(boardState(puzzle) === before && puzzle.timerTimeout === null && puzzle.paused &&
		       host.session.clockState().elapsed >= 45000 && !puzzle.scoreEligible,
		       "hosting reset the position, clock, or eligibility");
		new InMemoryMultiplayerNetwork(host.session).addGuest(guest.session);
		assert(boardState(guest.puzzle) === before && guest.session.clockState().elapsed >= 45000 &&
		       guest.session.clockState().elapsed < 60000, "guest missed initial position or elapsed time");
		assert(!guest.puzzle.clues[puzzle.clues.indexOf(clue)].active,
		       "dismissed clue was restored for the guest");
		assert(!host.session.history.length && !guest.session.history.length &&
		       !host.session.recentActions.size && !guest.session.recentActions.size,
		       "solo moves appeared in shared history");
		assert(guest.puzzle.paused && guest.puzzle.timerTimeout === null,
		       "guest started playing while the host was setting up invitations");
		puzzle.options.hidden = false;
		puzzle.toggleOptions();
		assert(!puzzle.paused && !guest.puzzle.paused && puzzle.timerTimeout !== null &&
		       guest.puzzle.timerTimeout !== null && host.session.clockState().elapsed >= 45000,
		       "closing hosting setup did not resume the shared clock");
		const sharedTotal = host.session.remainingChoices;
		const next = wrongMove(guest.puzzle, 2);
		guest.puzzle.requestTileAction(next.slot, next.value, "remove");
		guest.session.requestSync();
		assert(boardState(puzzle) === boardState(guest.puzzle) && host.session.revision === 1,
		       "resync lost the initial position or subsequent shared move");
		assert(guest.session.remainingChoices + guest.session.contributions.get("guest").eliminated == sharedTotal,
		       "progress included solo moves");
		finishSharedPuzzle(host);
		assert(hostRuns.length === 1 && guestRuns.length === 1 && hostRuns[0].multiplayer &&
		       hostRuns[0].elapsed >= 45000, "adopted game did not save a multiplayer result");
		host.session.start(0x12345678);
		assert(host.session.initialPosition === null && guest.session.initialPosition === null,
		       "new game retained the adopted position");
		assert(boardState(puzzle) === boardState(guest.puzzle));
	} finally {
		stopAll(host, guest);
	}
});

Deno.test("hosting preserves an explicit pause or an existing zen game", function() {
	for (const zen of [false, true]) {
		const puzzle = makePuzzle(6, true, Logos.defaultSymbols);
		puzzle.newGame(0x12345678);
		puzzle.stopTimer();
		puzzle.timerElapsed = 12000;
		puzzle.practiceMode = zen;
		puzzle.manualPaused = puzzle.paused = !zen;
		const host = {puzzle, session: new MultiplayerSession(puzzle, {role: "host", playerId: "host"})};
		const guest = makeSession("guest", "guest");
		try {
			new InMemoryMultiplayerNetwork(host.session).addGuest(guest.session);
			for (const game of [host, guest])
				assert(game.puzzle.practiceMode === zen && game.puzzle.manualPaused === !zen &&
				       game.puzzle.timerTimeout === null && game.puzzle.timerElapsed === 12000,
				       "adoption lost pause or zen state");
			if (zen) {
				const runs = captureMultiplayerRuns(host);
				finishSharedPuzzle(host);
				assert(!runs.length, "adopting a zen game made it scoreable");
			}
		} finally {
			stopAll(host, guest);
		}
	}
});

Deno.test("finished and unstarted solo puzzles still open a multiplayer lobby", function() {
	for (const pending of [false, true]) {
		const puzzle = makePuzzle(6, true, Logos.defaultSymbols);
		puzzle.newGame(0x12345678, pending);
		if (!pending) {
			puzzle.gameOver = true;
			puzzle.stopTimer();
		}
		const session = new MultiplayerSession(puzzle, {role: "host", playerId: "host"});
		try {
			assert(session.seed === null && session.initialPosition === null &&
			       puzzle.seed === undefined && puzzle.timerTimeout === null,
			       "hosting adopted a completed or unstarted puzzle");
		} finally {
			stopAll({puzzle, session});
		}
	}
});

Deno.test("players can rename themselves before and after connecting", function() {
	const host = makeSession("host", "host");
	const guest = makeSession("guest", "alice");
	const observer = makeSession("guest", "bob");
	try {
		host.session.start(0x12345678);
		guest.session.setPlayerName("Sappho");
		const network = new InMemoryMultiplayerNetwork(host.session);
		network.addGuest(guest.session);
		network.addGuest(observer.session);
		assert(host.session.players[1].name == "Sappho", "pending rename lost");
		guest.session.setPlayerName("  Hypatia  ");
		host.session.setPlayerName("Plato");
		for (const game of [host, guest, observer]) {
			assert(game.session.players[0].name == "Plato", "host rename not shared");
			assert(game.session.players[1].name == "Hypatia", "guest rename not shared");
		}
		assert(host.session.gamePlayers.get("alice") == "Hypatia", "run participant name stale");
		host.session.receive("stranger", { type: "name", name: "Intruder" });
		host.session.receive("alice", { type: "name", name: null });
		host.session.receive("alice", { type: "name", playerId: "host", name: "Sappho" });
		assert(host.session.players[0].name == "Plato", "guest renamed another player");
		assert(host.session.players[1].name == "Sappho", "sender rename lost");
	} finally {
		stopAll(host, guest, observer);
	}
});

Deno.test("hover targets are attributed, transient, and separate from moves", function() {
	const host = makeSession("host", "host");
	const guest = makeSession("guest", "alice");
	const observer = makeSession("guest", "bob");
	try {
		host.session.start(0x12345678);
		const network = new InMemoryMultiplayerNetwork(host.session);
		network.addGuest(guest.session);
		network.addGuest(observer.session);
		const target = { row: 0, column: 1, value: 2 };
		guest.session.requestHover(target);
		for (const game of [host, guest, observer]) {
			assert(JSON.stringify(game.session.hovers.get("alice")) == JSON.stringify(target));
			assert(new Set(game.session.players.map(player => player.color)).size == 3,
				"players share a color");
			assert(game.session.history.length == 0 && game.session.revision == 0,
				"hover became a move");
		}
		const message = { type: "hover", gameId: host.session.gameId, playerId: "host", target };
		host.session.receive("alice", message);
		assert(!host.session.hovers.has("host"), "guest spoofed another player");
		host.session.receive("stranger", message);
		assert(!host.session.hovers.has("stranger"), "unknown player can hover");
		host.session.receive("alice", { ...message, target: { ...target, value: 99 } });
		assert(host.session.hovers.get("alice").value == 2, "invalid target accepted");
		const clue = host.puzzle.clues.findIndex(clue => clue.displayType);
		guest.session.requestHover({ clue });
		assert([host, guest, observer].every(game => game.session.hovers.get("alice").clue == clue),
			"clue hover not relayed");
		guest.session.requestHover({ clue: host.puzzle.clues.length });
		assert(host.session.hovers.get("alice").clue == clue, "invalid clue accepted");
		guest.session.requestHover(null);
		assert([host, guest, observer].every(game => !game.session.hovers.size), "clear not shared");
		host.session.requestHover({ row: 1, column: 1, value: null });
		assert(observer.session.hovers.has("host"), "host hover not relayed");
		guest.session.requestHover(target);
		host.session.setPeerState("alice", "interrupted");
		assert([host, guest, observer].every(game => !game.session.hovers.has("alice")),
			"interrupted player kept a highlight");
		host.session.start(10699);
		assert([host, guest, observer].every(game => !game.session.hovers.size), "new game retained hover");
		host.session.receive("host", message);
		assert(!host.session.hovers.size, "old game hover accepted");
	} finally {
		stopAll(host, guest, observer);
	}
});

Deno.test("a guest shares its solo position and nested supposition with an empty lobby", function() {
	const host = makeSession("host", "host"), observer = makeSession("guest", "observer");
	const network = new InMemoryMultiplayerNetwork(host.session);
	network.addGuest(observer.session);
	const puzzle = makePuzzle(6, true, Logos.defaultSymbols);
	puzzle.newGame(0x12345678);
	const remove = wrongMove(puzzle);
	puzzle.requestTileAction(remove.slot, remove.value, "remove");
	const clue = puzzle.clues.find(clue => clue.display);
	const clueIndex = puzzle.clues.indexOf(clue);
	puzzle.applyClueAction(clue, false);
	const before = boardState(puzzle);
	puzzle.enterSuppose();
	const outer = wrongMove(puzzle, 2);
	puzzle.requestTileAction(outer.slot, outer.value, "remove");
	puzzle.enterSuppose();
	const inner = wrongMove(puzzle, 3);
	puzzle.requestTileAction(inner.slot, inner.value, "remove");
	puzzle.moveSuppose(-1);
	const suppose = JSON.stringify(puzzle.supposeModel().serialize());
	puzzle.timerStarted = Date.now() - 45000;
	puzzle.stopTimer();
	puzzle.paused = true;
	puzzle.resumeAfterModal = true;
	const guest = { puzzle, session: new MultiplayerSession(puzzle, { role: "guest", playerId: "alice" }) };
	try {
		assert(puzzle.suppose && puzzle.scoreEligible && boardState(puzzle) === before,
		       "connecting changed the solo game before the host replied");
		network.addGuest(guest.session);
		assert(guest.session.ready && !guest.session.pendingSolo, guest.session.joinError);
		for (const game of [host, guest, observer]) {
			assert(boardState(game.puzzle) === before, "shared board lost solo progress");
			assert(!game.puzzle.clues[clueIndex].active);
			assert(game.session.clockState().elapsed >= 45000 && !game.puzzle.paused,
			       "import lost elapsed time or retained the solo menu pause");
			assert(!game.puzzle.scoreEligible && !game.session.history.length);
		}
		assert(JSON.stringify(puzzle.supposeModel().serialize()) === suppose, "import lost nested history");
		assert(!host.puzzle.suppose && !observer.puzzle.suppose);
		assert(host.session.joinSuppose(guest.session.branchForPlayer().id));
		host.puzzle.moveSuppose(1);
		assert(puzzle.suppose.position === 1, "imported branch could not navigate saved future");
		guest.session.receiveSync(host.session.syncMessage());
		assert(puzzle.suppose.position === 1 && boardState(puzzle) === before);
	} finally {
		stopAll(host, guest, observer);
	}
});

Deno.test("joining an occupied room preserves the solo game and ignores late syncs", function() {
	const host = makeSession("host", "host");
	host.session.start(123);
	const puzzle = makePuzzle(6, true, Logos.defaultSymbols);
	puzzle.newGame(456);
	puzzle.enterSuppose();
	const move = wrongMove(puzzle);
	puzzle.requestTileAction(move.slot, move.value, "remove");
	const state = puzzle.suppose, before = boardState(puzzle), identity = puzzle.gameIdentity;
	let rejected;
	const guest = { puzzle, session: new MultiplayerSession(puzzle, {
		role: "guest", playerId: "alice", onJoinRejected: reason => rejected = reason,
	}) };
	try {
		new InMemoryMultiplayerNetwork(host.session).addGuest(guest.session);
		assert(rejected?.includes("already has a game") && !puzzle.actionController);
		assert(!host.session.peers.has("alice") && !host.session.gamePlayers.has("alice"),
		       "rejected guest remained in the room or the game participants");
		assert(puzzle.suppose === state && puzzle.gameIdentity === identity &&
		       puzzle.scoreEligible && boardState(puzzle) === before, "rejection discarded solo state");
		guest.session.receive("host", host.session.syncMessage());
		assert(puzzle.suppose === state && boardState(puzzle) === before, "late sync replaced rejected game");
		puzzle.moveSuppose(-1);
		assert(puzzle.suppose.position === 0, "rejection left solo controls locked");
	} finally {
		stopAll(host, guest);
	}
});

Deno.test("cancelling a pending solo join preserves the exploration", function() {
	const puzzle = makePuzzle(6, true, Logos.defaultSymbols);
	puzzle.newGame(123);
	puzzle.enterSuppose();
	const state = puzzle.suppose, identity = puzzle.gameIdentity;
	const session = new MultiplayerSession(puzzle, { role: "guest", playerId: "alice" });
	session.leave();
	assert(puzzle.suppose === state && puzzle.gameIdentity === identity &&
	       puzzle.scoreEligible && !puzzle.actionController);
	puzzle.stopTimer();
	puzzle.say("");
});

Deno.test("competing solo offers cannot replace the first accepted game", function() {
	const host = makeSession("host", "host");
	const guests = [123, 456].map((seed, i) => {
		const puzzle = makePuzzle(6, true, Logos.defaultSymbols);
		puzzle.newGame(seed);
		return { puzzle, session: new MultiplayerSession(puzzle, { role: "guest", playerId: "guest" + i }) };
	});
	const requests = [];
	try {
		for (const guest of guests) {
			guest.session.connectHost(message => requests.push([guest.session.playerId, message]));
			host.session.addPeer(guest.session.playerId, message => guest.session.receive("host", message));
		}
		assert(requests.length === 2);
		host.session.receive(...requests[0]);
		const id = host.session.runId;
		host.session.receive(...requests[1]);
		assert(host.session.seed === 123 && guests[0].session.ready && guests[1].session.joinError);
		assert(guests[1].puzzle.seed === 456 && guests[1].puzzle.scoreEligible && !guests[1].puzzle.actionController);
		host.session.receive(...requests[0]);
		assert(host.session.runId === id, "duplicate offer restarted the game");
	} finally {
		stopAll(host, ...guests);
	}
});

Deno.test("invalid game offers leave the lobby available for another guest", function() {
	const host = makeSession("host", "host");
	const puzzle = makePuzzle(6, true, Logos.defaultSymbols);
	puzzle.newGame(123);
	const guest = { puzzle, session: new MultiplayerSession(puzzle, { role: "guest", playerId: "alice" }) };
	let offer;
	try {
		guest.session.connectHost(message => { if (message.type === "offer-game") offer = message; });
		host.session.addPeer("alice", message => guest.session.receive("host", message));
		host.session.receive("alice", { ...offer, position: { ...offer.position, rows: [] } });
		assert(host.session.seed === null && host.puzzle.seed === undefined && host.session.ready);
		assert(puzzle.seed === 123 && puzzle.scoreEligible && !puzzle.actionController);
		host.session.start(456);
		assert(host.session.seed === 456, "bad offer left the lobby unusable");
	} finally {
		stopAll(host, guest);
	}
});

Deno.test("explicit rejoining replaces a disconnected shared game without offering it", function() {
	const host = makeSession("host", "host");
	host.session.start(123);
	const puzzle = makePuzzle(6, true, Logos.defaultSymbols);
	puzzle.newGame(456);
	const guest = { puzzle, session: new MultiplayerSession(puzzle, {
		role: "guest", playerId: "alice", rejoining: true,
	}) };
	try {
		new InMemoryMultiplayerNetwork(host.session).addGuest(guest.session);
		assert(guest.session.ready && puzzle.seed === 123 && !guest.session.soloOffer);
	} finally {
		stopAll(host, guest);
	}
});

Deno.test("a guest's explicit solo pause carries into the shared game", function() {
	const host = makeSession("host", "host");
	const puzzle = makePuzzle(6, true, Logos.defaultSymbols);
	puzzle.newGame(123);
	puzzle.togglePause();
	puzzle.timerElapsed = 12345;
	const guest = { puzzle, session: new MultiplayerSession(puzzle, { role: "guest", playerId: "alice" }) };
	try {
		new InMemoryMultiplayerNetwork(host.session).addGuest(guest.session);
		assert(guest.session.ready, guest.session.joinError);
		for (const game of [host, guest])
			assert(game.puzzle.manualPaused && game.puzzle.paused && game.puzzle.timerTimeout === null &&
			       game.puzzle.timerElapsed === 12345, "import resumed an explicit pause");
		puzzle.togglePause();
		assert(!puzzle.paused && !host.puzzle.paused && host.puzzle.timerTimeout !== null);
	} finally {
		stopAll(host, guest);
	}
});

Deno.test("retired chalk actions cannot change the shared game", function() {
	const host = makeSession("host", "host");
	const guest = makeSession("guest", "guest");
	const network = new InMemoryMultiplayerNetwork(host.session);
	try {
		host.session.start(42);
		network.addGuest(guest.session);
		const before = boardState(host.puzzle);
		const revision = host.session.revision;
		for (const type of ["chalk", "chalk-clue", "chalk-clear"])
			guest.session.requestAction({ type, row: 0, column: 0, value: 0,
				mark: "select", clue: 0, marked: true });
		assert(host.session.revision === revision);
		assert(boardState(host.puzzle) === before && boardState(guest.puzzle) === before);
	} finally {
		stopAll(host, guest);
	}
});
