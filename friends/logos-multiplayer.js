/*
 * Transport-independent coordination for a host-authoritative Logos game.
 *
 * A transport calls receive() for incoming messages. The session itself only
 * needs functions which send messages to a named peer, which keeps WebRTC and
 * its offer/answer ceremony out of the game protocol.
 */

(function() {

function normalizePlayerName(name, fallback) {
	name = String(name || "")
		.replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g, " ")
		.trim().replace(/\s+/g, " ");
	name = Array.from(name).slice(0, 32).join("");
	return name || fallback;
}

const playerColors = ["#2374b8", "#a84391", "#25866a", "#6754b3", "#ac4242", "#36858e", "#827028"];
function playerColor(player = {}) {
	const color = Number.isInteger(player.color) ? player.color : 0;
	return playerColors[color] || `hsl(${color * 137.508 % 360} 55% 40%)`;
}

var recentActionLimit = 12;

function copyMessage(message) {
	return JSON.parse(JSON.stringify(message));
}

function actionFromSlot(puzzle, slot, value, type) {
	var row = puzzle.rows.indexOf(slot.row);
	var column = row < 0 ? -1 : slot.row.slots.indexOf(slot);
	return { type: type, row: row, column: column, value: value };
}

function slotForAction(puzzle, action) {
	if (!action || !Number.isInteger(action.row) ||
	    !Number.isInteger(action.column) ||
	    !Number.isInteger(action.value))
		return null;
	var row = puzzle.rows[action.row];
	if (!row)
		return null;
	return row.slots[action.column] || null;
}

/* Count only wrong candidates. A solved slot can retain stale possible
 * flags, but has no more candidates to eliminate. */
function remainingChoices(row) {
	let count = 0;
	for (const slot of row.slots)
		if (!slot.single)
			count += slot.possible.filter(Boolean).length - 1;
	return count;
}

function validSupposeMoves(puzzle, action) {
	return Array.isArray(action.moves) && action.moves.length <= 4096 &&
		action.moves.every(move => {
			var slot = slotForAction(puzzle, move);
			return slot && ["place", "remove"].includes(move.type) &&
				move.value >= 0 && move.value < slot.possible.length;
		}) && Array.isArray(action.clues) && action.clues.length <= puzzle.clues.length &&
		action.clues.every(index => Number.isInteger(index) && !!puzzle.clues[index]?.display);
}

function applicableAction(puzzle, action) {
	if (!action)
		return false;
	if (action.type == "suppose-apply")
		return !puzzle.gameOver && !puzzle.paused && (!puzzle.proof || !!puzzle.proof.supposeSnapshot) && validSupposeMoves(puzzle, action);
	if (action.type == "hint")
		return puzzle.seed !== undefined && !puzzle.gameOver && !puzzle.paused &&
			Number.isInteger(action.stage) && action.stage >= 1 && action.stage <= 3;
	if (action.type == "reveal-clue")
		return puzzle.extreme && !puzzle.gameOver && !puzzle.paused &&
			Number.isInteger(action.clue) && !!puzzle.originalClues[action.clue] &&
			!puzzle.clues.includes(puzzle.originalClues[action.clue]);
	if (action.type == "clue")
		return Number.isInteger(action.clue) &&
			typeof action.active == "boolean" &&
			!!puzzle.clues[action.clue]?.display;
	if (action.type != "place" && action.type != "remove")
		return false;
	var slot = slotForAction(puzzle, action);
	return !!slot && !puzzle.gameOver && !puzzle.paused && (!puzzle.proof || !!puzzle.proof.supposeSnapshot) &&
		action.value >= 0 && action.value < slot.possible.length &&
		!slot.single && slot.possible[action.value];
}

function applyAction(puzzle, action, playerAction) {
	if (action.type != "hint" && puzzle.proof?.supposeSnapshot)
		puzzle.closeProof();
	try {
		return applySharedAction(puzzle, action, playerAction);
	} finally {
		puzzle.reconcileSuppose();
	}
}

function applySharedAction(puzzle, action, playerAction) {
	if (action.type == "suppose-apply") {
		const applied = [];
		for (const move of action.moves) {
			const slot = slotForAction(puzzle, move);
			if (slot.single || !slot.possible[move.value])
				continue;
			applySharedAction(puzzle, move, playerAction);
			applied.push(move);
			if ((slot.value == move.value) == (move.type == "remove") || puzzle.gameOver) {
				action.clues = [];
				break;
			}
		}
		action.moves = applied;
		for (const index of action.clues)
			puzzle.applyClueAction(puzzle.clues[index], false);
		return;
	}
	if (action.type == "hint") {
		puzzle.practiceMode = true;
		puzzle.scoreEligible = false;
		puzzle.stopTimer();
		puzzle.updatePauseControl();
		if (playerAction)
			puzzle.hint(action.stage, true);
		return;
	}
	if (action.type == "reveal-clue")
		return puzzle.revealExtremeClue(action.clue);
	if (action.type == "clue")
		return puzzle.applyClueAction(puzzle.clues[action.clue],
			action.active);
	var slot = slotForAction(puzzle, action);
	if (!slot)
		throw new Error("invalid multiplayer action coordinates");
	puzzle.applyTileAction(slot, action.value, action.type, {
		playerAction,
	});
	if (puzzle.actionController?.ready &&
	    action.rejectedFor?.includes(puzzle.actionController.playerId))
		puzzle.showSupposeResult({ row: action.row, column: action.column,
			symbol: action.value, discard: action.type == "remove" });
}

class MultiplayerSession {
	constructor(puzzle, options) {
		options = options || {};
		this.puzzle = puzzle;
		this.role = options.role;
		this.playerId = options.playerId || this.role;
		this.playerName = options.playerName || this.playerId;
		this.onReady = options.onReady || function() {};
		this.onJoinRejected = options.onJoinRejected || function() {};
		this.onPlayersChanged = options.onPlayersChanged || function() {};
		this.onHoverChanged = options.onHoverChanged || function() {};
		this.hovers = new Map();
		this.nextColor = 1;
		this.players = this.role == "host" ? [{
			id: this.playerId, name: this.playerName, role: "host", state: "connected", color: 0,
		}] : [];
		this.revision = 0;
		this.nextCommand = 1;
		this.seed = null;
		this.gameId = 0;
		this.runId = null;
		this.result = null;
		this.gamePlayers = new Map();
		this.participatingRunId = null;
		this.savedResults = new Set();
		this.rules = {
			practiceMode: options.practiceMode === undefined ?
				!!puzzle.practiceModePreference : !!options.practiceMode,
			continueAfterLoss: options.continueAfterLoss === undefined ?
				!!puzzle.continueAfterLoss : !!options.continueAfterLoss,
		};
		this.clock = null;
		this.updatingTimer = false;
		this.lastClockBroadcast = null;
		this.replay = null;
		this.replayTimer = null;
		this.acceptedSupposes = [];
		this.history = [];
		this.contributions = new Map();
		this.summary = null;
		this.initialPosition = null;
		this.recentActions = new Map();
		this.branches = new Map();
		this.nextBranch = 1;
		this.viewingBranch = null;
		this.leavingBranch = false;
		this.joinRequest = null;
		this.branchCommands = new Map();
		this.branchRewinds = new Map();
		this.startingBranch = null;
		this.queuedBranchActions = [];
		this.updatingBranches = false;
		this.lastPaused = false;
		this.pauseActor = null;
		this.committedCommands = new Map();
		this.peers = new Map();
		this.hostSender = null;
		this.ready = false;
		this.lastRejection = null;
		this.localRules = {
			practiceMode: puzzle.practiceModePreference,
			continueAfterLoss: puzzle.continueAfterLoss,
		};

		if (this.role != "host" && this.role != "guest")
			throw new Error("a multiplayer session must be host or guest");
		const playing = puzzle.seed !== undefined && !puzzle.gameOver && puzzle.pendingSeed === undefined;
		this.pendingSolo = this.role == "guest" && playing && !options.rejoining;
		this.importedGame = null;
		this.soloOffer = null;
		const adopt = this.role == "host" && playing;
		const suppose = adopt && puzzle.suppose ? puzzle.supposeModel().serialize() : null;
		puzzle.setActionController(this, this.pendingSolo);
		if (this.pendingSolo) {
			this.joinRequest = "solo-game";
			puzzle.updateSupposeControls();
			return;
		}
		if (adopt)
			this.adoptGame();
		else
			puzzle.showMultiplayerLobby();
		this.ready = this.role == "host";
		if (suppose) {
			/* Adopt the whole exploration, including nested and future steps.
			 * Guests still start on the committed board and can join this branch.
			 */
			const id = this.playerId + ":" + this.nextBranch++;
			const model = puzzle.supposeModel(suppose);
			this.branches.set(id, { id, participants: [this.playerId], soloAuthor: this.playerId,
				snapshot: model.snapshot(), state: model.serialize(), version: 1, generation: 0 });
			this.recentActions.set(this.playerId, [{ type: "suppose-enter", branchId: id }]);
			this.updateBranchView();
		}
	}

	adoptGame() {
		var puzzle = this.puzzle;
		puzzle.closeProof();
		puzzle.clearPracticeMistake();
		this.seed = puzzle.seed;
		this.gameId++;
		this.runId = crypto.randomUUID();
		this.participatingRunId = this.runId;
		this.gamePlayers = new Map(this.players.map(player => [player.id, player.name]));
		this.initialPosition = this.capturePosition();
		puzzle.scoreEligible = false;
		/* Keep the solo menu's pause until hosting setup is closed. Later
		 * multiplayer dialogs do not set resumeAfterModal.
		 */
		if (!puzzle.resumeAfterModal)
			puzzle.paused = puzzle.manualPaused;
		this.lastPaused = puzzle.manualPaused;
		if (!puzzle.paused && !puzzle.practiceMode && puzzle.timerTimeout === null)
			puzzle.startTimer();
		puzzle.updatePauseControl();
	}

	capturePosition() {
		const puzzle = this.puzzle;
		return {
			rows: puzzle.rows.map(row => row.slots.map(slot => ({
				single: slot.single, possible: slot.possible.slice(),
			}))),
			clues: puzzle.clues.map(clue => !!clue.active),
			revealedClues: puzzle.revealedClues.slice(),
			practiceMode: puzzle.practiceMode,
			continuedFromLoss: puzzle.continuedFromLoss,
			nextMilestone: puzzle.nextMilestone,
		};
	}

	restoreInitialPosition(position) {
		if (!position)
			return;
		var puzzle = this.puzzle;
		for (var index of position.revealedClues || [])
			puzzle.revealExtremeClue(index, false);
		for (var [row, slots] of position.rows.entries()) {
			for (var [column, state] of slots.entries()) {
				var slot = puzzle.rows[row].slots[column];
				slot.possible = state.possible.slice();
				if (state.single)
					slot.displaySingle();
				else {
					slot.displayPossible();
					slot.clearPencilDisplay();
				}
			}
		}
		for (var [index, active] of position.clues.entries())
			if (puzzle.clues[index].display)
				puzzle.applyClueAction(puzzle.clues[index], active);
		puzzle.practiceMode = position.practiceMode;
		puzzle.continuedFromLoss = position.continuedFromLoss;
		puzzle.nextMilestone = position.nextMilestone;
		if (position.continuedFromLoss)
			puzzle.timer.classList.add("lost");
	}

	start(seed, actor = this.playerId, extreme = false) {
		if (this.role != "host")
			throw new Error("only the host can start a game");
		var wasReady = this.ready;
		this.ready = false;
		this.applyRoomRules();
		if (!this.puzzle.newGame(seed, false, false, extreme)) {
			this.ready = wasReady;
			return false;
		}
		this.setReplay(null);
		this.acceptedSupposes = [];
		this.pendingSuppose = null;
		this.applyRoomRules();
		this.seed = this.puzzle.seed;
		this.gameId++;
		this.runId = crypto.randomUUID();
		this.participatingRunId = this.runId;
		this.result = null;
		this.gamePlayers = new Map(this.players.map(player => [player.id, player.name]));
		this.revision = 0;
		this.history = [];
		this.contributions = new Map();
		this.summary = null;
		this.initialPosition = null;
		this.importedGame = null;
		this.recentActions.clear();
		for (const id of this.branchRewinds.keys()) this.cancelBranchRewind(id);
		this.branchCommands.clear();
		this.startingBranch = null;
		this.queuedBranchActions = [];
		this.branches.clear();
		this.viewingBranch = this.joinRequest = null;
		this.leavingBranch = false;
		this.hovers.clear();
		this.onHoverChanged();
		this.lastPaused = false;
		this.committedCommands.clear();
		this.puzzle.scoreEligible = false;
		this.ready = true;
		this.recordActivity(actor, { type: "new-game" });
		this.broadcast(this.syncMessage());
		return true;
	}

	requestNewGame(seed, extreme = this.puzzle.extremeMode) {
		if (!this.ready || this.role == "guest" && !this.hostSender)
			return false;
		if (seed === undefined) {
			/* No selected difficulties means contemplation in single-player. */
			if (!extreme && !this.puzzle.randomDifficulties.length) {
				this.puzzle.say("Choose a difficulty in Options before starting a shared game.");
				return false;
			}
			seed = this.puzzle.randomPuzzleSeed(extreme);
		}
		if (!Number.isInteger(seed) || seed < 0 || seed > 0xffffffff)
			return false;
		if (this.role == "host")
			return this.start(seed, this.playerId, extreme);
		this.hostSender({ type: "new-game", gameId: this.gameId, seed, extreme });
		return true;
	}

	receiveNewGame(from, message) {
		if (!this.ready || !this.peers.has(from))
			return;
		/* Coalesce requests made for the same game, including the lobby. */
		if (message.gameId !== this.gameId || !Number.isInteger(message.seed) ||
		    message.seed < 0 || message.seed > 0xffffffff || !this.start(message.seed, from, message.extreme))
			this.sendTo(from, this.syncMessage());
	}

	rejectJoin(reason) {
		this.joinError = reason;
		this.hostSender?.({ type: "decline-game" });
		this.leave();
		this.onJoinRejected(reason);
	}

	/* Only an empty lobby can accept an offer. The host processes offers
	 * synchronously, so a second arrival cannot replace the first game.
	 */
	receiveGameOffer(from, message) {
		if (!this.ready || !this.peers.has(from)) return;
		if (this.importedGame?.playerId === from && this.importedGame.id === message.id) {
			this.sendTo(from, this.syncMessage());
			return;
		}
		const reject = reason => this.sendTo(from, { type: "join-rejected", reason });
		if (this.seed !== null || message.gameId !== this.gameId) {
			reject("That room already has a game in progress. Your solo game is unchanged; create a room to share it.");
			return;
		}
		if (typeof message.id != "string" || message.id.length > 128 ||
		    !Number.isInteger(message.seed) || message.seed < 0 || message.seed > 0xffffffff ||
		    typeof message.extreme != "boolean" || !message.clock ||
		    !Number.isFinite(message.clock.elapsed) || message.clock.elapsed < 0 ||
		    typeof message.clock.paused != "boolean") {
			reject("Could not share this puzzle. Your solo game is unchanged.");
			return;
		}
		const puzzle = this.puzzle;
		this.ready = false;
		try {
			if (!puzzle.newGame(message.seed, false, false, message.extreme))
				throw new Error("invalid puzzle");
			const position = this.validateOfferedPosition(message.position);
			this.restoreInitialPosition(position);
			const model = this.restoreOfferedSuppose(message.suppose);
			this.seed = puzzle.seed;
			this.gameId++;
			this.runId = crypto.randomUUID();
			this.participatingRunId = this.runId;
			this.gamePlayers = new Map(this.players.map(player => [player.id, player.name]));
			this.initialPosition = position;
			this.importedGame = { playerId: from, id: message.id };
			puzzle.scoreEligible = false;
			puzzle.stopTimer();
			puzzle.timerElapsed = message.clock.elapsed;
			puzzle.manualPaused = puzzle.paused = message.clock.paused;
			puzzle.resumeAfterModal = false;
			this.lastPaused = puzzle.manualPaused;
			if (!puzzle.paused && !puzzle.practiceMode) puzzle.startTimer();
			puzzle.updatePauseControl();
			if (model.suppose) {
				const id = from + ":import:" + message.id;
				this.playerStats(from);
				this.branches.set(id, { id, participants: [from], soloAuthor: from, snapshot: model.snapshot(),
					state: model.serialize(), version: 1, generation: 0 });
				this.recentActions.set(from, [{ type: "suppose-enter", branchId: id }]);
			}
		} catch (error) {
			puzzle.showMultiplayerLobby();
			this.ready = true;
			reject("Could not share this puzzle. Your solo game is unchanged.");
			return;
		}
		this.ready = true;
		this.broadcast(this.syncMessage());
		this.onPlayersChanged(copyMessage(this.players));
	}

	validateOfferedPosition(position) {
		const puzzle = this.puzzle;
		const invalid = () => { throw new Error("invalid offered position"); };
		if (!position || !Array.isArray(position.rows) || position.rows.length !== puzzle.rows.length)
			invalid();
		position.rows.forEach((row, r) => {
			if (!Array.isArray(row) || row.length !== puzzle.rows[r].slots.length) invalid();
			row.forEach((slot, c) => {
				if (!slot || typeof slot.single != "boolean" || !Array.isArray(slot.possible) ||
				    slot.possible.length !== row.length || slot.possible.some(value => typeof value != "boolean") ||
				    !slot.single && !slot.possible[puzzle.rows[r].slots[c].value]) invalid();
			});
		});
		if (!Array.isArray(position.revealedClues) ||
		    position.revealedClues.length > puzzle.originalClues.length ||
		    new Set(position.revealedClues).size !== position.revealedClues.length) invalid();
		for (const index of position.revealedClues)
			if (!Number.isInteger(index) || !puzzle.revealExtremeClue(index, false)) invalid();
		if (!Array.isArray(position.clues) || position.clues.length !== puzzle.clues.length ||
		    position.clues.some(active => typeof active != "boolean") ||
		    typeof position.practiceMode != "boolean" || typeof position.continuedFromLoss != "boolean" ||
		    !Number.isInteger(position.nextMilestone) || position.nextMilestone < 0) invalid();
		return { rows: copyMessage(position.rows), clues: position.clues.slice(),
			revealedClues: position.revealedClues.slice(),
			practiceMode: position.practiceMode, continuedFromLoss: position.continuedFromLoss,
			nextMilestone: position.nextMilestone };
	}

	/* Import only the solo history's data. Rebuild labels, explanations and
	 * conflict bookkeeping locally instead of trusting client-rendered text.
	 */
	restoreOfferedSuppose(suppose) {
		const model = this.puzzle.supposeModel(null), levels = [];
		const invalid = () => { throw new Error("invalid offered supposition"); };
		for (let state = suppose; state; state = state.parent) {
			if (levels.length >= 128) invalid();
			levels.unshift(state);
		}
		const moveOK = move => move === null || move &&
			Number.isInteger(move.row) && Number.isInteger(move.column) && Number.isInteger(move.symbol) &&
			!!model.rows[move.row]?.slots[move.column] && move.symbol >= 0 &&
			move.symbol < model.rows[move.row].slots.length && typeof move.discard == "boolean";
		let steps = 0;
		for (const level of levels) {
			if (!Array.isArray(level.history) || !level.history.length ||
			    (steps += level.history.length) > 4096 || !Number.isInteger(level.position) ||
			    level.position < 0 || level.position >= level.history.length) invalid();
			model.enter();
			model.suppose.history = [];
			model.suppose.position = -1;
			for (const [i, step] of level.history.entries()) {
				if (!step || !Array.isArray(step.domains) || step.domains.length !== model.rows.length ||
				    !moveOK(step.move) || !moveOK(step.assumption) ||
				    (i === 0 ? step.move !== null : !step.move) ||
				    !Array.isArray(step.dismissed) || step.dismissed.length > model.clues.length ||
				    step.dismissed.some(index => !Number.isInteger(index) || !model.clues[index])) invalid();
				step.domains.forEach((row, r) => {
					if (!Array.isArray(row) || row.length !== model.rows[r].slots.length ||
					    row.some(bits => !Number.isInteger(bits) || bits < 0 || bits >= 1 << row.length)) invalid();
				});
				Object.assign(model.suppose, { domains: copyMessage(step.domains),
					assumption: copyMessage(step.assumption), dismissed: step.dismissed.slice(),
					message: step.move ? model.supposeMoveMessage(step.move, i === 1) : null });
				model.saveSupposeStep(copyMessage(step.move));
			}
			model.moveSuppose(level.position - model.suppose.position);
		}
		return model;
	}


	addPeer(playerId, sender, playerName) {
		if (this.role != "host")
			throw new Error("only the host can add peers");
		this.peers.set(playerId, sender);
		this.players = this.players.filter(player => player.id != playerId);
		this.players.push({
			id: playerId, name: playerName || playerId, role: "guest", state: "connected",
			color: this.nextColor++,
		});
		if (this.seed !== null && !this.result)
			this.gamePlayers.set(playerId, playerName || playerId);
		if (this.ready)
			sender(this.syncMessage());
		this.playersChanged();
	}

	removePeer(playerId) {
		if (!this.peers.delete(playerId))
			return;
		this.receiveSuppose(playerId, { gameId: this.gameId, active: false });
		this.players = this.players.filter(player => player.id != playerId);
		this.recentActions.delete(playerId);
		this.hovers.delete(playerId);
		this.onHoverChanged();
		this.playersChanged();
	}

	setPlayerName(name) {
		this.playerName = normalizePlayerName(name, this.playerName);
		if (this.role == "host") {
			this.renamePlayer(this.playerId, this.playerName);
		} else {
			this.pendingName = this.playerName;
			this.sendPlayerName();
		}
	}

	sendPlayerName() {
		if (!this.ready || !this.hostSender || !this.pendingName) return;
		const name = this.pendingName;
		this.pendingName = null;
		this.hostSender({ type: "name", name });
	}

	renamePlayer(id, name) {
		const player = this.players.find(player => player.id == id);
		if (!player || typeof name != "string") return;
		player.name = normalizePlayerName(name, player.name);
		if (this.contributions.has(id) && !this.summary)
			this.contributions.get(id).name = player.name;
		if (this.seed !== null && !this.result)
			this.gamePlayers.set(id, player.name);
		this.playersChanged();
		this.branchesChanged();
	}

	setPeerState(playerId, state) {
		var player = this.players.find(player => player.id == playerId);
		if (this.role != "host" || !player || player.state == state)
			return;
		player.state = state;
		if (state != "connected") {
			this.hovers.delete(playerId);
			this.onHoverChanged();
		}
		this.playersChanged();
	}

	playersChanged() {
		this.onPlayersChanged(copyMessage(this.players));
		if (this.role == "host")
			this.broadcast({ type: "players", players: copyMessage(this.players) });
	}

	receivePlayers(players) {
		if (!Array.isArray(players) || players.some(player =>
		    !player || typeof player.id != "string" || typeof player.name != "string" ||
		    !["host", "guest"].includes(player.role) ||
		    !["connected", "interrupted"].includes(player.state)))
			return;
		this.players = copyMessage(players);
		for (const id of this.hovers.keys())
			if (!players.some(player => player.id == id && player.state == "connected"))
				this.hovers.delete(id);
		this.onHoverChanged();
		for (var id of this.recentActions.keys())
			if (!players.some(player => player.id == id))
				this.recentActions.delete(id);
		this.refreshBranchView();
	}

	colorForPlayer(id) {
		return playerColor(this.players.find(player => player.id == id));
	}

	branchForPlayer(id = this.playerId) {
		return [...this.branches.values()].find(branch => branch.participants.includes(id));
	}

	startBranch() {
		if (!this.ready || this.seed === null || this.updatingBranches) return;
		this.startingBranch = this.playerId + ":" + this.nextBranch++;
		this.sendBranchRequest({ type: "suppose", gameId: this.gameId,
			active: true, branchId: this.startingBranch });
		if (this.role == "host") this.startingBranch = null;
	}

	sendBranchRequest(message) {
		if (this.role == "host") this.receive(this.playerId, message);
		else if (this.hostSender) this.hostSender(message);
	}

	recordSupposeActivity(actor, active, branchId) {
		const activity = { type: "suppose-activity", gameId: this.gameId, actor,
			action: { type: active ? "suppose-enter" : "suppose-leave", branchId } };
		this.recordActivity(actor, activity.action);
		this.broadcast(activity);
	}

	receiveSuppose(from, message) {
		if (!this.ready || message.gameId !== this.gameId ||
		    typeof message.active != "boolean" ||
		    !this.players.some(player => player.id == from))
			return;
		const branch = this.branchForPlayer(from);
		if (message.active) {
			if (branch || this.seed === null || this.puzzle.gameOver ||
			    typeof message.branchId != "string" || message.branchId.length > 256 ||
			    this.branches.has(message.branchId)) {
				if (from != this.playerId) this.sendTo(from, this.syncMessage());
				return;
			}
			const model = this.puzzle.supposeModel(null);
			model.enter();
			this.branches.set(message.branchId, { id: message.branchId,
				participants: [from], snapshot: model.snapshot(), state: model.serialize(),
				version: 1, generation: 0 });
			this.recordSupposeActivity(from, true, message.branchId);
		} else {
			if (!branch) return;
			branch.participants = branch.participants.filter(id => id != from);
			if (!branch.participants.length) {
				this.cancelBranchRewind(branch.id);
				this.branches.delete(branch.id);
			}
			this.recordSupposeActivity(from, false, branch.id);
		}
		this.branchesChanged();
	}

	/* Shared moves reconcile every branch, including ones the host is not
	 * viewing. Clients receive the resulting history from the host. */
	reconcileBranches() {
		if (this.role != "host" || !this.ready) return;
		let changed = false;
		for (const branch of this.branches.values()) {
			const model = this.puzzle.supposeModel(branch.state);
			const before = JSON.stringify(model.serialize());
			model.reconcile();
			if (JSON.stringify(model.serialize()) === before) continue;
			this.saveBranchState(branch, model);
			changed = true;
		}
		if (changed) this.branchesChanged();
	}

	saveBranchState(branch, model) {
		branch.state = model.serialize();
		branch.snapshot = model.snapshot();
		branch.version++;
	}

	closeBranch(branch) {
		this.cancelBranchRewind(branch.id);
		this.branches.delete(branch.id);
		for (const id of branch.participants) this.recordSupposeActivity(id, false, branch.id);
		this.branchesChanged();
	}

	requestBranchAction(action) {
		if (!this.ready || this.joinRequest || this.leavingBranch || this.pendingSuppose) return false;
		const branch = this.branchForPlayer();
		if (!branch) {
			if (this.startingBranch) this.queuedBranchActions.push(action);
			return !!this.startingBranch;
		}
		const command = { type: "branch-action", gameId: this.gameId, branchId: branch.id,
			commandId: this.playerId + ":" + this.nextCommand++,
			version: branch.version, generation: branch.generation, action };
		if (["apply", "reject"].includes(action.type)) {
			this.pendingSuppose = { commandId: command.commandId, state: this.puzzle.suppose, command };
			this.puzzle.suppose.pending = true;
			this.puzzle.renderSuppose();
		}
		if (["place", "remove"].includes(action.type) || action.type == "nest" && action.move)
			command.action = { ...action, autoDismissClues: this.puzzle.autoDismissClues };
		if (action.type == "leave") {
			this.leavingBranch = true;
			this.puzzle.clearSuppose();
		}
		this.sendBranchRequest(command);
		return true;
	}

	receiveBranchResult(message) {
		if (message.gameId !== this.gameId) return;
		if (this.pendingSuppose?.commandId === message.commandId) {
			delete this.pendingSuppose.state.pending;
			this.pendingSuppose = null;
			if (this.puzzle.suppose) this.puzzle.renderSuppose();
		}
		if (!message.accepted) {
			this.leavingBranch = false;
			this.puzzle.say(message.reason == "changed" ?
				"Supposition changed. Review this step and try again." :
				"That action is not available now. The supposition is saved.");
		}
	}

	/* keep() copies whole history steps into the parent, so the author
	 * follows a move through any number of nested applications. Count
	 * the work here, even if the step is later undone or abandoned. */
	applyBranchMove(model, author, slot, value, type, exploring = true) {
		const state = model.suppose, before = state.position;
		model.applySupposeAction(slot, value, type);
		if (state.position == before) return false;
		state.history[state.position].author = author;
		const stats = this.playerStats(author);
		if (exploring) {
			stats.exploration ??= { placed: 0, discarded: 0 };
			if (type == "place") stats.exploration.placed++;
			else stats.exploration.discarded++;
		}
		return true;
	}

	receiveBranchAction(from, message) {
		if (!this.ready || message.gameId !== this.gameId ||
		    !this.players.some(player => player.id == from) ||
		    typeof message.commandId != "string" || message.commandId.length > 256) return;
		const key = from + "\0" + message.commandId;
		const reply = result => {
			if (!result) return;
			if (from == this.playerId) this.receiveBranchResult(result);
			else this.sendTo(from, result);
		};
		if (this.branchCommands.has(key)) {
			reply(this.branchCommands.get(key));
			return;
		}
		const branch = this.branches.get(message.branchId), action = message.action;
		const result = { type: "branch-result", gameId: this.gameId,
			commandId: message.commandId, accepted: false, reason: "unavailable" };
		let valid = branch?.participants.includes(from) && action && typeof action.type == "string";
		const incremental = ["place", "remove", "clue"].includes(action?.type);
		if (valid && action.type != "leave" &&
		    (message.generation !== branch.generation || !Number.isInteger(message.version) ||
		     message.version < 1 || message.version > branch.version ||
		     !incremental && message.version !== branch.version)) {
			valid = false;
			result.reason = "changed";
		}
		/* Remember before executing: an in-memory transport can re-enter us
		 * while broadcasting the resulting state. */
		this.branchCommands.set(key, result);
		if (valid && action.type == "leave") {
			result.accepted = true;
			this.receiveSuppose(from, { gameId: this.gameId, active: false });
		} else if (valid && (action.type == "back-out" || !this.puzzle.paused && !this.puzzle.gameOver)) {
			const model = this.puzzle.supposeModel(branch.state), state = model.suppose;
			const conflict = state.sharedConflicts.some(Boolean);
			let steps = 0, depth = 0;
			for (let level = state; level; level = level.parent) {
				steps += level.history.length;
				depth++;
			}
			const fork = state.position < state.history.length - 1;
			const slot = slotForAction(this.puzzle, action);
			let changed = false, rewind = false;
			if (incremental && !conflict && !branch.rewinding && steps < 4096) {
				if (["place", "remove"].includes(action.type) && slot &&
				    action.value >= 0 && action.value < slot.possible.length) {
					if (typeof action.autoDismissClues == "boolean") model.autoDismissClues = action.autoDismissClues;
					if (!slot.single)
						changed = this.applyBranchMove(model, from, slot, action.value, action.type);
					result.accepted = true;
				} else if (action.type == "clue" && Number.isInteger(action.clue) &&
				           this.puzzle.clues[action.clue]?.active && typeof action.dismissed == "boolean") {
					result.accepted = true;
					if (state.dismissed.includes(action.clue) !== action.dismissed) {
						model.toggleSupposeClue(this.puzzle.clues[action.clue]);
						changed = true;
					}
				}
				/* The branch broadcast is enough for edits. Remember silence
				 * even for no-ops so a retry cannot become a new edit. */
				if (result.accepted)
					this.branchCommands.set(key, null);
			} else if (action.type == "back-out") {
				if (state.parent) {
					model.suppose = state.parent;
					changed = true;
				} else {
					result.accepted = true;
					this.closeBranch(branch);
				}
			} else if (action.type == "navigate" && Number.isInteger(action.position) &&
			           action.position >= 0 && action.position < state.history.length) {
				model.moveSuppose(action.position - state.position);
				changed = true;
			} else if (action.type == "nest" && !conflict && !branch.rewinding && state.assumption && steps < 4096 && depth < 64) {
				model.enter();
				if (action.move) {
					const move = action.move, target = slotForAction(this.puzzle, move);
					if (target && !target.single && ["place", "remove"].includes(move.type) &&
					    move.value >= 0 && move.value < target.possible.length && steps < 4095) {
						if (typeof action.autoDismissClues == "boolean") model.autoDismissClues = action.autoDismissClues;
						changed = this.applyBranchMove(model, from, target, move.value, move.type);
					}
				} else {
					changed = true;
				}
			} else if (action.type == "rewind" && model.supposeRewindTarget()) {
				rewind = model.rewindStep();
				changed = true;
			} else if (["apply", "reject"].includes(action.type) && !conflict &&
			           (action.type != "reject" || state.assumption)) {
				if (state.parent) {
					if (action.type == "apply") model.keep();
					else {
						const a = state.assumption;
						model.suppose = state.parent;
						/* Reject creates a new conclusion by the rejecter. */
						this.applyBranchMove(model, from, this.puzzle.rows[a.row].slots[a.column],
							a.symbol, a.discard ? "place" : "remove", false);
					}
					changed = true;
				} else {
					const a = state.assumption;
					const steps = action.type == "apply" ? state.history.slice(1, state.position + 1) : [];
					const moves = action.type == "reject" ? [{ row: a.row, column: a.column,
						value: a.symbol, type: a.discard ? "place" : "remove",
						rejectedFor: branch.participants.slice() }] :
						steps.map(({ move }) => ({
							row: move.row, column: move.column, value: move.symbol,
							type: move.discard ? "remove" : "place" }));
					const apply = { type: "suppose-apply", moves,
						clues: action.type == "reject" ? [] : state.dismissed.slice() };
					if (!this.replay && applicableAction(this.puzzle, apply)) {
						result.accepted = true;
						this.startSupposeReplay(from, { commandId: message.commandId, action: apply },
							steps.map(step => step.author ?? branch.soloAuthor));
					}
				}
			}
			if (changed) {
				this.cancelBranchRewind(branch.id);
				if (!incremental || fork && action.type != "clue") branch.generation++;
				this.saveBranchState(branch, model);
				result.accepted = true;
				if (rewind) this.scheduleBranchRewind(branch);
				this.branchesChanged({ branchId: branch.id, sound: model.sound, actor: from, action });
			}
		}
		if (!result.accepted && from != this.playerId)
			this.sendTo(from, { type: "branches", gameId: this.gameId,
				branches: copyMessage([...this.branches.values()]) });
		reply(this.branchCommands.get(key));
	}

	cancelBranchRewind(id) {
		clearTimeout(this.branchRewinds.get(id));
		this.branchRewinds.delete(id);
		const branch = this.branches.get(id);
		if (branch) branch.rewinding = false;
	}

	scheduleBranchRewind(branch) {
		branch.rewinding = true;
		this.branchRewinds.set(branch.id, setTimeout(() => {
			this.cancelBranchRewind(branch.id);
			if (!this.branches.has(branch.id)) return;
			if (!this.puzzle.paused && !this.puzzle.gameOver) {
				const model = this.puzzle.supposeModel(branch.state);
				const more = model.rewindStep();
				this.saveBranchState(branch, model);
				if (more) this.scheduleBranchRewind(branch);
			}
			this.branchesChanged();
		}, 300));
	}

	supposeJoinStatus(branchId) {
		if (!this.ready || !this.branches.has(branchId) || this.joinRequest ||
		    this.puzzle.proof || this.puzzle.gameOver || this.puzzle.paused || this.replay)
			return "disabled";
		const current = this.branchForPlayer();
		if (current && current.id !== branchId && this.puzzle.suppose)
			return "leave-first";
		return current || this.puzzle.suppose ? "disabled" : "join";
	}

	joinSuppose(branchId) {
		if (this.supposeJoinStatus(branchId) !== "join") return false;
		this.joinRequest = branchId;
		this.puzzle.updateSupposeControls();
		this.sendBranchRequest({ type: "branch-join", gameId: this.gameId, branchId });
		return true;
	}

	receiveJoin(from, message) {
		const branch = this.branches.get(message.branchId);
		if (this.ready && message.gameId === this.gameId && branch && !this.branchForPlayer(from) &&
		    this.players.some(player => player.id == from) && !this.puzzle.gameOver &&
		    !this.puzzle.paused && !this.replay) {
			branch.participants.push(from);
			this.recordSupposeActivity(from, true, branch.id);
		}
		this.branchesChanged();
		const result = { type: "join-result", gameId: this.gameId, branchId: message.branchId };
		if (from == this.playerId) this.receiveJoinResult(result);
		else this.sendTo(from, result);
	}

	receiveJoinResult(message) {
		if (message.gameId !== this.gameId || message.branchId !== this.joinRequest) return;
		this.joinRequest = null;
		this.puzzle.updateSupposeControls();
		this.onPlayersChanged(copyMessage(this.players));
	}

	recordBranchEvent(event) {
		if (!event || this.branchForPlayer()?.id !== event.branchId) return;
		if (event.sound) this.puzzle.playSound(event.sound);
		this.puzzle.recordMoveEvent("suppose-shared", { actor: event.actor, action: event.action });
	}

	branchesChanged(event = null) {
		const branches = copyMessage([...this.branches.values()]);
		this.refreshBranchView();
		this.broadcast({ type: "branches", gameId: this.gameId, branches, event });
		this.recordBranchEvent(event);
	}

	receiveBranches(branches, event = null) {
		if (!Array.isArray(branches)) return;
		this.branches = new Map(branches.map(branch => [branch.id, copyMessage(branch)]));
		this.refreshBranchView();
		this.recordBranchEvent(event);
		this.flushBranchActions();
	}

	flushBranchActions() {
		if (this.startingBranch && this.branchForPlayer()?.id === this.startingBranch) {
			this.startingBranch = null;
			const actions = this.queuedBranchActions.splice(0);
			for (const action of actions) this.requestBranchAction(action);
		}
	}

	/* A resync installs several related pieces of state before refreshing
	 * the branch position and roster together. */
	refreshBranchView() {
		if (this.updatingBranches) return;
		for (const [id, target] of this.hovers) {
			if ((target.branchId || null) !== (this.branchForPlayer(id)?.id || null))
				this.hovers.delete(id);
		}
		this.updateBranchView();
		this.onHoverChanged();
		this.onPlayersChanged(copyMessage(this.players));
	}

	updateBranchView() {
		if (this.updatingBranches) return;
		this.updatingBranches = true;
		try {
			const branch = this.branchForPlayer();
			if (branch) {
				if (this.leavingBranch) return;
				const changed = this.viewingBranch != branch.id || this.branchVersion != branch.version ||
					!this.puzzle.suppose;
				this.viewingBranch = branch.id;
				this.joinRequest = null;
				if (changed) {
					this.branchVersion = branch.version;
					const previous = this.puzzle.suppose || this.restoringSuppose;
					const existing = new Map();
					for (let state = previous; state; state = state.parent) existing.set(state.prefix, state);
					const restore = incoming => {
						if (!incoming) return null;
						const parent = restore(incoming.parent);
						const state = existing.get(incoming.prefix) || {};
						return Object.assign(state, incoming, { parent });
					};
					const state = restore(copyMessage(branch.state));
					if (this.pendingSuppose) {
						delete this.pendingSuppose.state.pending;
						state.pending = true;
						this.pendingSuppose.state = state;
					}
					state.displayed = this.puzzle.suppose?.displayed;
					this.puzzle.clearHint();
					this.puzzle.closeSlotTray();
					this.puzzle.restoreSuppose(state);
				}
			} else if (this.viewingBranch) {
				this.puzzle.clearSuppose();
				this.viewingBranch = null;
				this.leavingBranch = false;
				if (this.pendingSuppose) delete this.pendingSuppose.state.pending;
				this.pendingSuppose = null;
			}
			if (this.puzzle.suppose) this.puzzle.renderSuppose();
			else this.puzzle.updateSupposeControls();
		} finally {
			this.updatingBranches = false;
		}
	}

	hoverForPlayer(id) {
		const target = this.hovers.get(id);
		if (target?.branchId && (!this.puzzle.suppose ||
		    target.branchId !== this.branchForPlayer()?.id)) return null;
		return target;
	}

	requestHover(target) {
		if (!this.ready || this.seed === null) return;
		const branchId = this.branchForPlayer()?.id || null;
		/* Do not send targets from a view whose membership is still pending. */
		if (target !== null && !!this.puzzle.suppose !== !!branchId) return;
		const message = { type: "hover", gameId: this.gameId, branchId, target };
		if (this.role == "host") this.receiveHover(this.playerId, message);
		else if (this.hostSender) this.hostSender(message);
	}

	receiveHover(from, message) {
		if (!this.ready || this.seed === null || message.gameId !== this.gameId) return;
		const id = this.role == "host" ? from : message.playerId;
		if (!this.players.some(player => player.id == id && player.state == "connected")) return;
		const target = message.target;
		const branchId = message.branchId || null;
		if (target !== null && branchId !== (this.branchForPlayer(id)?.id || null)) return;
		if (target && Object.hasOwn(target, "clue")) {
			if (!Number.isInteger(target.clue) || !this.puzzle.clues[target.clue]?.displayType) return;
			this.hovers.set(id, { clue: target.clue });
		} else if (target !== null) {
			if (!target || !Number.isInteger(target.row) || !Number.isInteger(target.column)) return;
			const slot = this.puzzle.rows[target.row]?.slots[target.column];
			if (!slot || target.value !== null &&
			    (!Number.isInteger(target.value) || target.value < 0 || target.value >= slot.possible.length)) return;
			this.hovers.set(id, { row: target.row, column: target.column, value: target.value });
		} else {
			this.hovers.delete(id);
		}
		if (target !== null && branchId) this.hovers.get(id).branchId = branchId;
		this.onHoverChanged();
		if (this.role == "host") {
			for (const peerId of this.peers.keys()) {
				const visible = !branchId || this.branchForPlayer(peerId)?.id === branchId;
				this.sendTo(peerId, { type: "hover", gameId: this.gameId, playerId: id,
					branchId, target: visible ? this.hovers.get(id) || null : null });
			}
		}
	}

	connectHost(sender) {
		if (this.role != "guest")
			throw new Error("only a guest connects to a host");
		this.hostSender = sender;
	}

	requestPause(paused) {
		if (this.role != "guest" || !this.ready || !this.hostSender)
			return false;
		this.hostSender({ type: "pause", seed: this.seed, paused });
		return true;
	}

	receivePause(from, message) {
		if (!this.ready || !this.peers.has(from) || message.seed != this.seed ||
		    typeof message.paused != "boolean")
			return;
		/* Explicit states make simultaneous or duplicate requests harmless. */
		if (this.puzzle.manualPaused != message.paused) {
			this.pauseActor = from;
			try {
				this.puzzle.togglePause();
			} finally {
				this.pauseActor = null;
			}
		}
		this.sendTo(from, { type: "clock", gameId: this.gameId, clock: this.clockState() });
	}

	requestTileAction(slot, value, type) {
		if (this.role == "guest" && this.clock?.paused)
			return false;
		return this.requestAction(actionFromSlot(this.puzzle, slot, value, type));
	}

	requestClueAction(clue, active) {
		return this.requestAction({
			type: "clue", clue: this.puzzle.clues.indexOf(clue), active,
		});
	}

	requestAction(action) {
		if (!this.ready || this.seed === null || this.pendingSuppose || this.replay || this.viewingBranch && action.type != "hint" || this.joinRequest ||
		    this.role == "guest" && !this.hostSender)
			return false;
		var command = {
			type: "command",
			gameId: this.gameId,
			commandId: this.playerId + ":" + this.nextCommand++,
			expectedRevision: this.revision,
			action: action,
		};
		if (action.type == "suppose-apply" && this.puzzle.suppose) {
			this.pendingSuppose = { commandId: command.commandId, state: this.puzzle.suppose };
			this.puzzle.suppose.pending = true;
			this.puzzle.renderSuppose();
		}
		if (this.role == "host") {
			const accepted = this.receiveCommand(this.playerId, command);
			this.finishSuppose(command.commandId, accepted);
			return accepted;
		}
		this.hostSender(copyMessage(command));
		return true;
	}

	finishSuppose(commandId, accepted) {
		const pending = this.pendingSuppose;
		if (!pending || pending.commandId !== commandId)
			return;
		this.pendingSuppose = null;
		delete pending.state.pending;
		if (this.puzzle.suppose === pending.state) {
			if (accepted)
				this.puzzle.clearSuppose();
			else {
				this.puzzle.renderSuppose();
				this.puzzle.say("Moves not applied. Your supposition is saved; try again later.");
			}
		}
	}

	receive(from, message) {
		if (this.closed || !message || typeof message.type != "string")
			return;
		if (this.role == "host" && message.type == "branch-join")
			this.receiveJoin(from, message);
		else if (this.role == "host" && message.type == "branch-action")
			this.receiveBranchAction(from, message);
		else if (this.role == "guest" && message.type == "branch-result")
			this.receiveBranchResult(message);
		else if (this.role == "guest" && message.type == "join-result")
			this.receiveJoinResult(message);
		else if (this.role == "guest" && message.type == "branches" && message.gameId === this.gameId)
			this.receiveBranches(message.branches, message.event);
		else if (this.role == "host" && message.type == "suppose")
			this.receiveSuppose(from, message);
		else if (this.role == "guest" && message.type == "suppose-activity" &&
		         message.gameId === this.gameId &&
		         ["suppose-enter", "suppose-leave"].includes(message.action?.type))
			this.recordActivity(message.actor, message.action);
		else if (message.type == "hover")
			this.receiveHover(from, message);
		else if (this.role == "host" && message.type == "command")
			this.receiveCommand(from, message);
		else if (this.role == "host" && message.type == "decline-game" && this.peers.has(from)) {
			if (!this.recentActions.has(from)) this.gamePlayers.delete(from);
			this.removePeer(from);
		} else if (this.role == "host" && message.type == "offer-game")
			this.receiveGameOffer(from, message);
		else if (this.role == "guest" && message.type == "join-rejected" && this.pendingSolo)
			this.rejectJoin(message.reason);
		else if (this.role == "host" && message.type == "new-game")
			this.receiveNewGame(from, message);
		else if (this.role == "host" && message.type == "pause")
			this.receivePause(from, message);
		else if (this.role == "host" && message.type == "name" && this.peers.has(from))
			this.renamePlayer(from, message.name);
		else if (this.role == "host" && message.type == "sync-request")
			this.sendTo(from, this.syncMessage());
		else if (this.role == "guest" && message.type == "sync")
			this.receiveSync(message);
		else if (this.role == "guest" && message.type == "rules" && this.ready &&
		         message.gameId === this.gameId && typeof message.practiceMode == "boolean" &&
		         typeof message.rules?.practiceMode == "boolean" &&
		         typeof message.rules.continueAfterLoss == "boolean") {
			this.rules = copyMessage(message.rules);
			this.applyRoomRules(message.practiceMode);
			this.receiveClock(message.clock);
		} else if (this.role == "guest" && message.type == "players")
			this.receivePlayers(message.players);
		else if (this.role == "guest" && message.type == "clock" &&
		         message.gameId === this.gameId)
			this.receiveClock(message.clock, message.activity);
		else if (this.role == "guest" && message.type == "replay" && message.gameId === this.gameId) {
			if (message.replay)
				this.acceptSupposeReplay(message.replay);
			this.setReplay(message.replay);
		} else if (this.role == "guest" && message.type == "commit")
			this.receiveCommit(message);
		else if (this.role == "guest" && message.type == "reject")
			this.receiveRejection(message);
	}

	receiveCommand(from, message) {
		if (!this.ready)
			return false;
		if (typeof message.commandId != "string") {
			this.reject(from, null, "malformed-command");
			return false;
		}
		var commandKey = from + "\0" + message.commandId;
		if (this.committedCommands.has(commandKey)) {
			this.sendTo(from,
				this.committedCommands.get(commandKey).type == "replay" ?
					this.syncMessage() : this.committedCommands.get(commandKey));
			return true;
		}
		/* Tile moves and branch application can be checked against the
		 * current board even if another commit overtook the request.
		 * Clue choices set an explicit state. Share them even if the host
		 * already agrees, since automatic dismissal is local. */
		const type = message.action?.type;
		const tile = type == "place" || type == "remove";
		const older = Number.isInteger(message.expectedRevision) &&
			message.expectedRevision >= 0 && message.expectedRevision < this.revision;
		const revisionOK = message.expectedRevision === this.revision ||
			older && (tile || type == "clue" || type == "suppose-apply");
		if (tile && older && message.gameId === this.gameId) {
			/* The ordered commit stream already tells the guest about
			 * resolved choices. No extra credit or resync is needed. */
			const slot = slotForAction(this.puzzle, message.action);
			if (slot && (slot.single || slot.possible[message.action.value] === false))
				return false;
		}
		if (message.gameId !== this.gameId || this.replay ||
		    !!this.branchForPlayer(from) && message.action?.type != "hint" ||
		    !revisionOK ||
		    !applicableAction(this.puzzle, message.action)) {
			this.reject(from, message.commandId, "stale-or-inapplicable");
			return false;
		}

		if (message.action.type == "suppose-apply")
			return this.startSupposeReplay(from, message);
		this.commitAction(from, message.commandId, message.action);
		return true;
	}

	get remainingChoices() {
		return this.puzzle.rows.reduce((sum, row) => sum + remainingChoices(row), 0);
	}

	playerStats(id) {
		if (!this.contributions.has(id)) {
			const player = this.players.find(player => player.id == id);
			this.contributions.set(id, { id, name: player?.name || id, color: player?.color,
				eliminated: 0, placed: 0, discarded: 0, mistakes: 0, hints: 0 });
		}
		return this.contributions.get(id);
	}

	/* Only the host counts moves. Save the final standings in the closing
	 * commit so a resync also recovers contributions from departed players. */
	countMove(actor, action, slot, before, wasZen) {
		if (action.type == "hint" || action.type == "reveal-clue") {
			const stats = this.playerStats(actor);
			stats.hints++;
			if (!wasZen) stats.scoringEndedBy = { type: action.type };
			return;
		}
		if (!slot) return;
		const stats = this.playerStats(actor);
		if ((action.type == "place") != (slot.value == action.value)) {
			stats.mistakes++;
			if (!wasZen)
				stats.scoringEndedBy = { ...action, mistake: true };
		} else {
			stats.eliminated += before - remainingChoices(slot.row);
			if (action.type == "place") stats.placed++;
			else stats.discarded++;
		}
		/* A recorded loss can still be followed by play in Zen mode. */
		if (!this.puzzle.gameOver) return;
		for (const player of this.players)
			this.playerStats(player.id);
		this.summary = [...this.contributions.values()].sort((a, b) => b.eliminated - a.eliminated);
	}

	commitAction(from, commandId, action, remember = true) {
		const slot = action.type == "place" || action.type == "remove" ?
			slotForAction(this.puzzle, action) : null;
		const before = slot && remainingChoices(slot.row);
		const wasZen = this.puzzle.practiceMode;
		this.updatingTimer = true;
		try {
			applyAction(this.puzzle, action,
				action.type != "hint" || from == this.playerId);
		} finally {
			this.updatingTimer = false;
		}
		var commit = {
			type: "commit",
			gameId: this.gameId,
			revision: ++this.revision,
			commandId: commandId,
			actor: from,
			committedAt: Date.now(),
			action: copyMessage(action),
			clock: this.clockState(),
			result: copyMessage(this.result),
		};
		this.countMove(from, action, slot, before, wasZen);
		if (slot && this.summary)
			commit.summary = this.summary;
		else if (slot) {
			/* Send just the moving player's running total. Keep the color
			 * with it so late joiners can still draw departed players. */
			const { color, eliminated } = this.contributions.get(from);
			commit.contribution = { color, eliminated };
		}
		this.history.push(commit);
		if (remember)
			this.committedCommands.set(from + "\0" + commandId, commit);
		this.recordMove(commit);
		this.broadcast(commit);
		this.reconcileBranches();
		this.saveResult();
		return commit;
	}

	setReplay(replay) {
		clearTimeout(this.replayTimer);
		this.replayTimer = null;
		this.replay = replay;
		this.puzzle.explainButton.disabled = !!replay || !!this.puzzle.suppose ||
			this.puzzle.gameOver && !this.puzzle.pendingProof;
		if (this.puzzle.suppose)
			this.puzzle.renderSuppose();
	}

	acceptSupposeReplay(replay) {
		if (replay.actor === this.playerId)
			this.finishSuppose(replay.commandId, true);
	}

	replayState() {
		return this.replay ? { actor: this.replay.actor, commandId: this.replay.commandId } : null;
	}

	startSupposeReplay(actor, command, authors = []) {
		/* The caller owns the command and its acknowledgment. Only the
		 * host's branch history can assign a move to somebody else. */
		const moves = copyMessage(command.action.moves).map((move, i) =>
			({ move, author: authors[i] ?? actor }));
		const replay = { actor, commandId: command.commandId,
			moves, clues: command.action.clues.slice() };
		const accepted = { actor, commandId: command.commandId };
		this.acceptedSupposes.push(accepted);
		this.setReplay(replay);
		/* Acceptance closes the branch before anybody sees its moves. */
		const branch = this.branchForPlayer(actor);
		if (branch) this.closeBranch(branch);
		const message = { type: "replay", gameId: this.gameId, replay: accepted };
		this.committedCommands.set(actor + "\0" + command.commandId, message);
		this.acceptSupposeReplay(accepted);
		this.broadcast(message);
		this.advanceSupposeReplay();
		return true;
	}

	advanceSupposeReplay() {
		const replay = this.replay;
		if (!replay || this.role != "host") return;
		clearTimeout(this.replayTimer);
		const later = () => {
			this.replayTimer = setTimeout(() => this.advanceSupposeReplay(), 300);
		};
		if (this.puzzle.paused) {
			later();
			return;
		}
		while (!this.puzzle.gameOver && replay.moves.length) {
			const { move, author } = replay.moves.shift();
			const slot = slotForAction(this.puzzle, move);
			if (slot.single || !slot.possible[move.value]) continue;
			this.commitAction(author, replay.commandId, move, false);
			if ((slot.value === move.value) === (move.type === "remove")) {
				replay.clues = [];
				break;
			}
			if (!this.puzzle.gameOver && replay.moves.length) {
				later();
				return;
			}
		}
		if (!this.puzzle.gameOver)
			for (const clue of replay.clues)
				this.commitAction(replay.actor, replay.commandId, { type: "clue", clue, active: false }, false);
		this.setReplay(null);
		this.broadcast({ type: "replay", gameId: this.gameId, replay: null });
	}

	receiveCommit(message) {
		if (message.gameId !== this.gameId) {
			this.requestSync();
			return;
		}
		if (message.revision <= this.revision)
			return;
		if (!this.ready || message.revision != this.revision + 1) {
			this.requestSync();
			return;
		}
		if (!applicableAction(this.puzzle, message.action)) {
			this.requestSync();
			return;
		}
		this.updatingTimer = true;
		try {
			applyAction(this.puzzle, message.action,
				message.actor == this.playerId);
		} finally {
			this.updatingTimer = false;
		}
		if (message.actor === this.playerId)
			this.finishSuppose(message.commandId, true);
		this.receiveClock(message.clock);
		this.revision = message.revision;
		this.history.push(copyMessage(message));
		if (message.contribution)
			this.contributions.set(message.actor, message.contribution);
		if (message.summary) this.summary = message.summary;
		this.recordMove(message);
		this.result = copyMessage(message.result || null);
		this.saveResult();
	}

	receiveSync(message) {
		if ((message.seed !== null && !Number.isInteger(message.seed)) ||
		    !Number.isInteger(message.gameId) || !Array.isArray(message.history) ||
		    !message.rules ||
		    (message.extreme !== undefined && typeof message.extreme !== "boolean") ||
		    (message.seed === null && message.extreme))
			return;
		const soloSymbols = this.pendingSolo ? this.puzzle.symbols : null;
		if (this.pendingSolo) {
			if (message.importedGame?.playerId === this.playerId &&
			    message.importedGame?.id === this.soloOffer?.id) {
				this.pendingSolo = false;
				this.joinRequest = null;
				this.puzzle.setActionController(this);
			} else if (message.seed !== null) {
				this.rejectJoin("That room already has a game in progress. Your solo game is unchanged; create a room to share it.");
				return;
			} else {
				if (!this.soloOffer) {
					const player = message.players?.find(player => player.id === this.playerId);
					if (!player || !this.hostSender) return;
					this.soloOffer = { type: "offer-game", id: crypto.randomUUID(), gameId: message.gameId,
						seed: this.puzzle.seed, extreme: !!this.puzzle.extreme,
						position: this.capturePosition(),
						suppose: this.puzzle.supposeModel().serialize(),
						clock: { ...this.clockState(), paused: !!this.puzzle.manualPaused } };
				}
				this.hostSender(copyMessage(this.soloOffer));
				return;
			}
		}
		var sameGame = message.gameId === this.gameId && message.seed === this.seed;
		this.restoringSuppose = sameGame ? this.puzzle.suppose : null;

		if (!sameGame)
			this.pendingSuppose = null;
		var session = this;
		var wasReady = this.ready;
		var oldRules = this.rules;
		this.ready = false;
		this.rules = {
			practiceMode: !!message.rules.practiceMode,
			continueAfterLoss: !!message.rules.continueAfterLoss,
		};
		this.applyRoomRules();
		/* A resync of the same game must not change its seasonal artwork. */
		var symbols = soloSymbols || (message.gameId === this.gameId && message.seed === this.seed ?
			this.puzzle.symbols : null);
		if (message.seed === null)
			this.puzzle.showMultiplayerLobby();
		else if (!this.puzzle.newGame(message.seed, false, false, message.extreme)) {
			this.ready = wasReady;
			this.rules = oldRules;
			this.applyRoomRules();
			return;
		}
		if (symbols)
			this.puzzle.setSymbols(symbols);
		this.applyRoomRules();
		this.puzzle.scoreEligible = false;
		this.puzzle.withEffectsSuppressed(function() {
			session.restoreInitialPosition(message.initialPosition);
			/* A scored loss must replay outside Zen, even if we continued
			 * in Zen afterwards. Otherwise we can use the active mode:
			 * all moves before entering Zen were correct. Neither setting
			 * necessarily matches the host's preference for the next game. */
			if (message.result?.outcome == "lost") {
				session.puzzle.practiceMode = false;
				if (typeof message.continuedFromLoss == "boolean")
					session.puzzle.continueAfterLoss = message.continuedFromLoss;
			} else if (typeof message.practiceMode == "boolean") {
				session.puzzle.practiceMode = message.practiceMode;
			}
			for (var i = 0; i < message.history.length; i++) {
				applyAction(session.puzzle,
					message.history[i].action, false);
			}
			session.puzzle.continueAfterLoss = session.rules.continueAfterLoss;
		});
		this.seed = message.seed;
		this.gameId = message.gameId;
		this.runId = message.runId;
		this.result = copyMessage(message.result || null);
		if (this.seed !== null && !this.result)
			this.participatingRunId = this.runId;
		this.revision = message.revision;
		this.history = copyMessage(message.history);
		this.contributions.clear();
		for (const commit of this.history)
			if (commit.contribution)
				this.contributions.set(commit.actor, commit.contribution);
		this.summary = this.history.findLast(commit => commit.summary)?.summary || null;
		this.initialPosition = copyMessage(message.initialPosition || null);
		this.recentActions.clear();
		this.hovers.clear();
		this.onHoverChanged();
		for (var entry of message.recentActions || [])
			if (Array.isArray(entry) && typeof entry[0] == "string" && Array.isArray(entry[1]))
				this.recentActions.set(entry[0], copyMessage(entry[1].slice(-recentActionLimit)));
		this.branches = new Map((message.branches || []).map(branch => [branch.id, copyMessage(branch)]));
		this.updatingBranches = true;
		this.ready = true;
		if (this.pendingSuppose && [...message.history, ...(message.acceptedSupposes || [])].some(commit =>
		    commit.commandId === this.pendingSuppose.commandId && commit.actor === this.playerId))
			this.finishSuppose(this.pendingSuppose.commandId, true);
		this.setReplay(message.replay || null);
		this.receiveClock(message.clock);
		this.receivePlayers(message.players);
		this.updatingBranches = false;
		this.branchVersion = null;
		this.joinRequest = null;
		this.refreshBranchView();
		this.restoringSuppose = null;
		this.flushBranchActions();
		if (!this.branchForPlayer()) {
			this.startingBranch = null;
			this.queuedBranchActions = [];
		}
		if (this.pendingSuppose?.command && this.branchForPlayer())
			this.sendBranchRequest(this.pendingSuppose.command);
		this.sendPlayerName();
		this.saveResult();
		if (!wasReady) this.onReady();
	}

	receiveRejection(message) {
		this.lastRejection = copyMessage(message);
		if (message.sync)
			this.receiveSync(message.sync);
		this.finishSuppose(message.commandId, false);
	}

	reject(playerId, commandId, reason) {
		var message = {
			type: "reject",
			commandId: commandId,
			reason: reason,
			sync: this.syncMessage(),
		};
		if (playerId == this.playerId)
			this.lastRejection = message;
		else if (this.peers.has(playerId))
			this.peers.get(playerId)(copyMessage(message));
	}

	requestSync() {
		if (this.hostSender)
			this.hostSender({ type: "sync-request" });
	}

	syncMessage() {
		return {
			type: "sync",
			runId: this.runId,
			result: copyMessage(this.result),
			gameId: this.gameId,
			seed: this.seed,
			extreme: !!this.puzzle.extreme,
			rules: copyMessage(this.rules),
			practiceMode: this.puzzle.practiceMode,
			continuedFromLoss: this.puzzle.continuedFromLoss,
			revision: this.revision,
			history: copyMessage(this.history),
			branches: copyMessage([...this.branches.values()]),
			replay: this.replayState(),
			acceptedSupposes: copyMessage(this.acceptedSupposes),
			initialPosition: copyMessage(this.initialPosition),
			importedGame: copyMessage(this.importedGame),
			recentActions: copyMessage([...this.recentActions]),
			players: copyMessage(this.players),
			clock: this.clockState(),
		};
	}

	finishRun(outcome) {
		if (this.role != "host" || !this.ready || this.result || this.puzzle.practiceMode)
			return;
		this.result = {
			...this.puzzle.runRecord(outcome),
			elapsed: this.clockState().elapsed,
			multiplayer: true,
			multiplayerId: this.runId,
			players: [...this.gamePlayers.values()],
		};
	}

	saveResult() {
		var run = this.result;
		if (!run || run.multiplayerId !== this.participatingRunId ||
		    this.savedResults.has(run.multiplayerId))
			return;
		this.savedResults.add(run.multiplayerId);
		this.puzzle.recordOutcome(run.outcome, copyMessage(run)).then(saved => {
			if (!saved)
				this.savedResults.delete(run.multiplayerId);
		});
	}

	rulesChanged() {
		if (this.role != "host") return;
		this.rules = {
			practiceMode: this.puzzle.practiceModePreference,
			continueAfterLoss: this.puzzle.continueAfterLoss,
		};
		this.localRules = { ...this.rules };
		this.lastPaused = this.puzzle.manualPaused;
		this.broadcast({ type: "rules", gameId: this.gameId, rules: this.rules,
			practiceMode: this.puzzle.practiceMode, clock: this.clockState() });
	}

	applyRoomRules(practiceMode = this.rules.practiceMode) {
		this.puzzle.applyPracticePreference(this.rules.practiceMode);
		this.puzzle.practiceMode = practiceMode;
		this.puzzle.applyContinueAfterLoss(this.rules.continueAfterLoss);
	}

	recordMove(commit) {
		var action = commit.action;
		if (action.type == "suppose-apply") {
			for (const move of action.moves)
				this.recordMove({ ...commit, action: move });
			return;
		}
		if (action.type == "hint" || action.type == "reveal-clue") {
			this.recordActivity(commit.actor, action);
			return;
		}
		if (action.type != "place" && action.type != "remove")
			return;
		var slot = slotForAction(this.puzzle, action);
		this.recordActivity(commit.actor, {
			...action,
			mistake: action.type == "place" ? slot.value != action.value :
				slot.value == action.value,
		});
	}

	recordActivity(actor, action) {
		if (!this.players.some(player => player.id == actor)) {
			/* A departed author's replay can still update the bar or finish the game. */
			this.onPlayersChanged(copyMessage(this.players));
			return;
		}
		var actions = this.recentActions.get(actor) || [];
		actions.push(copyMessage(action));
		var recent = actions.slice(-recentActionLimit);
		const branch = this.branchForPlayer(actor);
		const entry = actions.findLast(action => action.type == "suppose-enter" && action.branchId == branch?.id);
		if (branch && entry && !recent.includes(entry))
			recent = [entry, ...recent.slice(1)];
		this.recentActions.set(actor, recent);
		this.onPlayersChanged(copyMessage(this.players));
	}

	clockState() {
		var puzzle = this.puzzle;
		return {
			elapsed: puzzle.timerTimeout === null ? puzzle.timerElapsed :
				Date.now() - puzzle.timerStarted,
			running: puzzle.timerTimeout !== null,
			paused: puzzle.paused && !puzzle.gameOver && !puzzle.practiceMode,
		};
	}

	timerChanged() {
		if (this.role == "host" && this.ready && !this.updatingTimer) {
			this.lastClockBroadcast = Date.now();
			var message = { type: "clock", gameId: this.gameId, clock: this.clockState() };
			if (this.puzzle.manualPaused != this.lastPaused) {
				this.lastPaused = this.puzzle.manualPaused;
				message.activity = {
					actor: this.pauseActor || this.playerId,
					action: { type: this.lastPaused ? "pause" : "resume" },
				};
				this.recordActivity(message.activity.actor, message.activity.action);
			}
			this.broadcast(message);
			if (this.puzzle.paused && this.branchRewinds.size) {
				for (const id of this.branchRewinds.keys()) this.cancelBranchRewind(id);
				this.branchesChanged();
			}
		}
	}

	timerTick() {
		/* Reuse the running clock's timer; stopped games need no heartbeat. */
		if (this.role != "host" || !this.ready || !this.peers.size ||
		    this.puzzle.timerTimeout === null)
			return;
		if (this.lastClockBroadcast === null ||
		    Date.now() - this.lastClockBroadcast >= 10000)
			this.timerChanged();
	}

	receiveClock(clock, activity) {
		if (!clock || !Number.isFinite(clock.elapsed) || clock.elapsed < 0 ||
		    typeof clock.running != "boolean" || typeof clock.paused != "boolean")
			return;
		this.clock = { ...clock, receivedAt: Date.now() };
		this.restoreHostTimer();
		if (activity && ["pause", "resume"].includes(activity.action?.type))
			this.recordActivity(activity.actor, activity.action);
	}

	/* Local menus and visibility changes cannot pause a guest's clock. */
	restoreHostTimer() {
		if (this.role != "guest" || !this.ready || !this.clock || this.updatingTimer)
			return false;
		var puzzle = this.puzzle;
		this.updatingTimer = true;
		try {
			puzzle.stopTimer();
			puzzle.timerElapsed = this.clock.elapsed + (this.clock.running ?
				Math.max(0, Date.now() - this.clock.receivedAt) : 0);
			puzzle.manualPaused = this.clock.paused;
			puzzle.paused = this.clock.paused;
			if (this.clock.running)
				puzzle.startTimer();
			puzzle.updatePauseControl();
		} finally {
			this.updatingTimer = false;
		}
		return true;
	}

	leave() {
		if (this.closed) return;
		this.closed = true;
		this.preservedSolo = this.pendingSolo;
		this.setReplay(null);
		this.pendingSuppose = null;
		if (this.puzzle.actionController == this) {
			if (this.pendingSolo) this.puzzle.actionController = null;
			else this.puzzle.setActionController(null);
		}
		this.pendingSolo = false;
		this.puzzle.applyPracticePreference(this.localRules.practiceMode);
		this.puzzle.applyContinueAfterLoss(this.localRules.continueAfterLoss);
		this.ready = false;
		this.peers.clear();
		this.players = [];
		this.recentActions.clear();
		for (const id of this.branchRewinds.keys()) this.cancelBranchRewind(id);
		this.branchCommands.clear();
		this.startingBranch = null;
		this.queuedBranchActions = [];
		this.branches.clear();
		this.viewingBranch = this.joinRequest = null;
		this.leavingBranch = false;
		this.hovers.clear();
		this.onHoverChanged();
		this.onPlayersChanged([]);
		this.hostSender = null;
		this.puzzle.updatePauseControl();
		this.puzzle.updateSupposeControls();
	}

	broadcast(message) {
		for (var sender of this.peers.values())
			sender(copyMessage(message));
	}

	sendTo(playerId, message) {
		if (playerId != this.playerId && this.peers.has(playerId))
			this.peers.get(playerId)(copyMessage(message));
	}
}

/* A synchronous transport for tests and same-page development. */
class InMemoryMultiplayerNetwork {
	constructor(host) {
		if (host.role != "host")
			throw new Error("an in-memory network requires a host session");
		this.host = host;
	}

	addGuest(guest) {
		if (guest.role != "guest")
			throw new Error("only guest sessions can join a network");
		var host = this.host;
		guest.connectHost(function(message) {
			host.receive(guest.playerId, message);
		});
		host.addPeer(guest.playerId, function(message) {
			guest.receive(host.playerId, message);
		}, guest.playerName);
	}
}

Object.assign(globalThis.LogosFriends ||= {}, {
	normalizePlayerName,
	playerColor,
	InMemoryMultiplayerNetwork,
	MultiplayerSession,
	actionFromSlot,
	applicableAction,
});

})();
