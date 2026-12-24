(function() {

var {
	MultiplayerSession,
	WebRTCGuestTransport,
	WebRTCHostTransport,
	normalizePlayerName,
	playerColor,
} = globalThis.LogosFriends;

var friendsMenu = document.querySelector("#online-menu");
var status = friendsMenu.querySelector(".online-status");
var rejoinButton = friendsMenu.querySelector("#friends-rejoin");
var invitationNeedsAttention = false;
var leaveButton = friendsMenu.querySelector("#friends-leave");
var newGameButton = document.querySelector("#new-game-button");
var nameInput = friendsMenu.querySelector("#online-name");
var roster = document.querySelector("#friends-roster");
var rosterBar = document.querySelector("#friends-roster-bar");
var rosterPlayers = document.querySelector("#friends-roster-players");
var rosterStatus = document.querySelector("#friends-roster-status");
function updateRosterFades() {
	for (const name of rosterPlayers.querySelectorAll(".friends-roster-name"))
		name.classList.toggle("friends-roster-name-overflow", name.clientWidth > 0 && name.scrollWidth > name.clientWidth);
}
const rosterResize = new ResizeObserver(updateRosterFades);
document.fonts.ready.then(updateRosterFades);
document.fonts.addEventListener("loadingdone", updateRosterFades);
var rosterConnection = "connecting";
var session = null;
var transport = null;
var historyHighlight = null;
var room = null;
var roomInput = friendsMenu.querySelector("#friends-room-name");
var roomEditor = friendsMenu.querySelector(".friends-room-editor");
var roomNameDisplay = friendsMenu.querySelector("#friends-room-name-display");
var roomJoin = friendsMenu.querySelector("#friends-join-room");
var roomAccept = friendsMenu.querySelector("#friends-accept-room");
var roomRandom = friendsMenu.querySelector("#friends-random-room");
var roomSharing = friendsMenu.querySelector(".friends-room-sharing");
var roomRenew = friendsMenu.querySelector("#friends-renew-room");
var roomLink = "";

/* Hover targets use puzzle coordinates, never screen pixels. */
const hoverElements = new Set();
let hoverTarget = null;
let sentHover = null;
let hoverTimer = null;
let hoverGame = null;
let hoverSession = null;
let hoverBranch = null;
let hoverSupposing = false;
const board = document.querySelector("#board");
const hoverAreas = [board, document.querySelector("#hclues"), document.querySelector("#vclues")];

function renderSharedHover() {
	const targets = new Map();
	function addTarget(elem, color, tint) {
		if (!elem) return;
		if (!targets.has(elem)) targets.set(elem, { colors: [], tints: [] });
		const target = targets.get(elem);
		target.colors.push(color);
		if (tint) target.tints.push(tint);
	}
	for (const player of session?.players || []) {
		if (player.id == session.playerId) continue;
		const target = session.hoverForPlayer(player.id);
		if (!target) continue;
		const color = playerColor(player);
		let elem;
		let tint = color;
		if (Object.hasOwn(target, "clue")) {
			elem = puzzle.clues[target.clue]?.display;
		} else {
			const slot = puzzle.rows[target.row]?.slots[target.column];
			if (!slot) continue;
			const placed = puzzle.suppose ? puzzle.suppose.domains[target.row].some(bits =>
				bits === (1 << target.column)) : slot.single;
			elem = target.value !== null && !placed && slot.possible[target.value] ?
				slot.possibilityElems[target.value] : slot.elem;
			/* Locate the slot without losing the precise possibility target. */
			if (elem !== slot.elem) {
				addTarget(slot.elem, color, color);
				tint = null;
			}
		}
		addTarget(elem, color, tint);
	}
	/* Keep existing highlights when only the possibility changes. */
	for (const elem of hoverElements) {
		if (targets.has(elem)) continue;
		delete elem.dataset.sharedHover;
		elem.querySelector(":scope > .shared-hover-rings")?.remove();
		elem.style.removeProperty("--shared-hover-rings");
		elem.style.removeProperty("--shared-hover-tint");
		elem.style.removeProperty("--shared-hover-glow");
		hoverElements.delete(elem);
	}
	for (const [elem, { colors, tints }] of targets) {
		elem.dataset.sharedHover = "true";
		if (!elem.querySelector(":scope > .shared-hover-rings")) {
			const rings = document.createElement("span");
			rings.className = "shared-hover-rings";
			rings.setAttribute("aria-hidden", "true");
			elem.append(rings);
		}
		const rings = colors.map((color, i) =>
			`inset 0 0 0 ${(i + 1) * 0.1}rem ${color}`);
		/* Broad targets get a halo; possibilities retain a precise outline. */
		const glow = tints.map(color =>
			`0 0 0.45rem 0.12rem color-mix(in srgb, ${color} 90%, transparent)`);
		if (elem.classList.contains("slot"))
			elem.style.setProperty("--shared-hover-glow", glow.join(", ") || "none");
		else
			rings.push(...glow);
		elem.style.setProperty("--shared-hover-rings", rings.join(", "));
		/* Give each player a band rather than muddying overlapping colors. */
		if (tints.length && elem.classList.contains("clue"))
			elem.style.setProperty("--shared-hover-tint", `linear-gradient(to right, ${
				tints.map((color, i) => `color-mix(in srgb, ${color} 22%, transparent) ${
					i * 100 / tints.length}% ${(i + 1) * 100 / tints.length}%`).join(", ")})`);
		else
			elem.style.setProperty("--shared-hover-tint", "none");
		hoverElements.add(elem);
	}
}

function hoverAt(elem) {
	if (!session?.ready || session.seed === null || !elem || !hoverAreas.some(area => area.contains(elem)) ||
	    !friendsMenu.hidden || document.querySelector(".modal:not([hidden])")) return null;
	const clue = puzzle.clues.findIndex(clue => clue.display?.contains(elem));
	if (clue >= 0) return { clue };
	for (const [row, line] of puzzle.rows.entries()) {
		for (const [column, slot] of line.slots.entries()) {
			if (!slot.elem.contains(elem)) continue;
			const value = slot.single ? -1 : slot.possibilityElems.findIndex(cell => cell.contains(elem));
			return { row, column, value: value < 0 ? null : value };
		}
	}
	return null;
}

function queueHover(target) {
	hoverTarget = target;
	if (hoverTimer !== null) return;
	/* Combine the leave/enter pair without adding a dwell delay. */
	hoverTimer = setTimeout(() => {
		hoverTimer = null;
		if (JSON.stringify(hoverTarget) == JSON.stringify(sentHover)) return;
		sentHover = hoverTarget;
		session?.requestHover(hoverTarget);
	}, 0);
}
function clearLocalHover() { queueHover(null); }
for (const area of hoverAreas) {
	area.addEventListener("pointerover", event => {
		if (event.pointerType == "mouse") queueHover(hoverAt(event.target));
	});
	area.addEventListener("pointerout", event => {
		if (event.pointerType == "mouse") queueHover(hoverAt(event.relatedTarget));
	});
	area.addEventListener("pointercancel", clearLocalHover);
}
window.addEventListener("blur", clearLocalHover);
document.addEventListener("visibilitychange", () => {
	if (document.hidden) clearLocalHover();
});
/* Changing views can happen without moving the pointer. */
new MutationObserver(() => {
	if (hoverSupposing === !!puzzle.suppose) return;
	hoverSupposing = !!puzzle.suppose;
	clearLocalHover();
	renderSharedHover();
}).observe(document.body, { attributes: true, attributeFilter: ["class"] });
const modalObserver = new MutationObserver(() => {
	if (document.querySelector(".modal:not([hidden])")) clearLocalHover();
});
for (const modal of document.querySelectorAll(".modal"))
	modalObserver.observe(modal, { attributes: true, attributeFilter: ["hidden"] });

function clearHistoryHighlight() {
	if (!historyHighlight)
		return;
	var highlight = historyHighlight;
	historyHighlight = null;
	for (var slot of highlight.slots)
		slot.classList.remove("history-highlight");
	highlight.event.classList.remove("history-held");
	if (highlight.event.hasPointerCapture(highlight.pointerId))
		highlight.event.releasePointerCapture(highlight.pointerId);
}

function highlightHistory(event, actions, pointerId) {
	clearHistoryHighlight();
	var slots = actions.map(action => puzzle.rows[action.row].slots[action.column].elem);
	historyHighlight = { event, slots, pointerId };
	for (var slot of slots)
		slot.classList.add("history-highlight");
	event.classList.add("history-held");
}

for (var type of ["pointerup", "pointercancel", "lostpointercapture"])
	window.addEventListener(type, function(ev) {
		if (historyHighlight?.pointerId === ev.pointerId)
			clearHistoryHighlight();
	}, true);
window.addEventListener("blur", clearHistoryHighlight);
document.addEventListener("visibilitychange", clearHistoryHighlight);
rosterPlayers.addEventListener("scroll", clearHistoryHighlight, true);

function randomHex(bytes) {
	var data = new Uint8Array(bytes);
	crypto.getRandomValues(data);
	return Array.from(data, function(value) {
		return value.toString(16).padStart(2, "0");
	}).join("").toUpperCase();
}

function playerId() {
	return crypto.randomUUID ? crypto.randomUUID() : randomHex(16);
}

function updateGameControls() {
	for (const id of ["practice-mode", "continue-after-loss"]) {
		const control = document.getElementById(id);
		control.disabled = session?.role == "guest";
		control.closest("label").title = control.disabled ? "Set by the host" : "";
	}
}

function beginSession(role, rejoining = false) {
	if (transport)
		transport.close();
	session = new MultiplayerSession(window.puzzle, {
		role, rejoining,
		playerId: playerId(),
		playerName: playerName(role),
		onPlayersChanged: renderPlayers,
		onHoverChanged: renderSharedHover,
		onReady() {
			if (session?.role == "guest") updateWebRTCGuest({ state: "connected", connected: true });
		},
		onJoinRejected(message) {
			leave();
			if (friendsMenu.hidden) toggleMenu();
			status.textContent = message;
		},
	});
	rosterConnection = role == "host" ? "connected" : "connecting";
	roster.hidden = false;
	document.body.classList.add("multiplayer");
	window.puzzle.updateGameTools();
	renderPlayers(session.players);
	leaveButton.hidden = false;
	leaveButton.textContent = role == "host" ?
		"End multiplayer" : "Leave multiplayer";
	updateGameControls();
	newGameButton.onclick = function() {
		if (rosterConnection == "closed")
			window.puzzle.newGame();
		else
			session.requestNewGame();
	};
}

function renderRecentAction(actions, playerId, activeFork) {
	var action = actions[actions.length - 1];
	var event = document.createElement("span");
	event.className = "friends-roster-event";
	var branch = session?.branchForPlayer(playerId);
	var active = action === activeFork && action.type == "suppose-enter" &&
		branch && action.branchId === branch.id;
	var icon = document.createElement(active ? "button" : "span");
	icon.className = "friends-roster-action";
	icon.dataset.action = action.type;
	var description;
	if (action.type == "place" || action.type == "remove") {
		var row = puzzle.rows[action.row];
		var symbol = row.slots[action.column].symbols[action.value];
		icon.classList.add("proof-tile", row.familyClass);
		renderTileSymbol(icon, symbol);
		icon.dataset.mistake = !!action.mistake;
		description = (action.mistake && !session?.summary ? "Mistake: " : "") +
			(action.type == "place" ? "Placed " : "Discarded ") +
			tileSymbolLabel(symbol) + (actions.length > 1 ? " in columns " : " in column ") +
			actions.map(action => action.column + 1).join(", ");
	} else if (action.type == "hint" || action.type == "reveal-clue") {
		icon.textContent = "∵";
		description = actions.length == 1 ? "Asked for a hint" :
			"Asked for a hint " + actions.length + " times";
	} else if (action.type == "suppose-enter" || action.type == "suppose-leave") {
		var fork = document.querySelector("#suppose-button svg").cloneNode(true);
		if (action.type == "suppose-leave") {
			var slash = document.createElementNS("http://www.w3.org/2000/svg", "path");
			slash.setAttribute("d", "M4 3L21 20");
			fork.append(slash);
		}
		icon.append(fork);
		description = action.type == "suppose-enter" ? "Entered suppose mode" : "Left suppose mode";
	} else if (action.type == "new-game") {
		icon.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">' +
			'<g fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round">' +
			'<path d="M14 3H4v18h15v-8"/>' +
			'<path d="m9 15 2-5 8-8 3 3-8 8-5 2Z" fill="currentColor" stroke="none"/>' +
			'</g></svg>';
		description = "Started a new game";
	} else {
		var columns = document.querySelector("#timer .pause-columns").cloneNode(true);
		columns.removeAttribute("class");
		icon.append(columns);
		description = action.type == "pause" ? "Paused the game" : "Resumed the game";
	}
	if (active && branch.participants.includes(session.playerId)) {
		icon.type = "button";
		description = "Show supposition";
		icon.addEventListener("click", () => puzzle.showSupposeView());
	} else if (active) {
		icon.type = "button";
		var joinStatus = session.supposeJoinStatus(branch.id);
		icon.disabled = joinStatus != "join";
		if (joinStatus == "leave-first") {
			description = "Leave your current supposition before joining another.";
			event.addEventListener("click", () =>
				puzzle.say("Even the oracle must leave one supposition before joining another."));
		} else {
			var name = session.players.find(player => player.id == playerId)?.name || "player";
			description = "Join " + name + "'s supposition";
			icon.addEventListener("click", () => session.joinSuppose(branch.id));
		}
	}
	if (!session?.summary) icon.title = description;
	if (!active) icon.setAttribute("role", "img");
	icon.setAttribute("aria-label", description);
	event.append(icon);
	if (actions.length > 1) {
		var count = document.createElement("span");
		count.className = "friends-roster-count";
		count.textContent = actions.length;
		count.setAttribute("aria-hidden", "true");
		event.append(count);
	}
	if (!session?.summary) event.title = description;
	if (action.type == "place" || action.type == "remove") {
		event.classList.add("friends-roster-tile-event");
		event.addEventListener("pointerdown", function(ev) {
			if (ev.button != 0 || !ev.isPrimary)
				return;
			highlightHistory(event, actions, ev.pointerId);
			event.setPointerCapture(ev.pointerId);
		});
	}
	return event;
}

function hideContribution() {
	const tip = rosterPlayers.querySelector(".friends-contribution:not([hidden])");
	if (tip) tip.hidden = true;
}

rosterPlayers.addEventListener("scroll", () => {
	/* Tabbing to an offscreen row scrolls it into view after focus. */
	if (!rosterPlayers.querySelector("li:focus-visible")) hideContribution();
});
window.addEventListener("blur", hideContribution);
window.addEventListener("keydown", ev => {
	if (ev.key == "Escape") hideContribution();
});

function contributionTooltip(entry, player, total, share) {
	const tip = document.createElement("div");
	tip.className = "friends-contribution";
	tip.id = "friends-contribution-" + rosterPlayers.childElementCount;
	tip.setAttribute("role", "tooltip");
	tip.hidden = true;
	const heading = document.createElement("div");
	heading.className = "friends-contribution-heading";
	heading.textContent = entry.querySelector(".friends-roster-name").getAttribute("aria-label");
	heading.append(share.cloneNode(true));
	tip.append(heading, player.eliminated + " of " + total + " possibilities eliminated");

	function addCounts(stats, title) {
		const counts = document.createElement("div");
		counts.className = "friends-contribution-counts";
		if (title) {
			const label = document.createElement("strong");
			label.textContent = title;
			counts.append(label);
		}
		for (const [label, count] of [["Placed", stats.placed], ["Discarded", stats.discarded],
		                              ["Hints", stats.hints], ["Mistakes", stats.mistakes]]) {
			if (count === undefined) continue;
			const name = document.createElement("span");
			name.textContent = label;
			const value = document.createElement("b");
			value.textContent = count;
			counts.append(name, value);
		}
		tip.append(counts);
	}
	addCounts(player);
	if (player.exploration) addCounts(player.exploration, "Exploration");
	const action = player.scoringEndedBy;
	if (action) {
		const reason = document.createElement("div");
		reason.className = "friends-contribution-reason";
		const outcome = document.createElement("strong");
		outcome.textContent = puzzle.practiceMode ? "Switched to Zen mode" : "Game lost";
		const detail = document.createElement("div");
		let message;
		if (action.type == "hint")
			message = "Requested a hint";
		else if (action.type == "reveal-clue")
			message = "Revealed a clue";
		else
			message = (action.type == "place" ? "Placed " : "Discarded ") +
				proofSymbolReference(puzzle, action.row, action.value) +
				" in column " + (action.column + 1);
		renderProofMessage(puzzle, detail, message);
		entry.querySelector(".friends-roster-action").setAttribute("aria-label",
			outcome.textContent + ". " + proofMessageText(puzzle, message));
		reason.append(outcome, detail);
		tip.append(reason);
	}
	entry.append(tip);
	entry.tabIndex = 0;
	entry.setAttribute("aria-describedby", tip.id);
	function show() {
		hideContribution();
		tip.hidden = false;
	}
	entry.addEventListener("pointerenter", ev => {
		if (ev.pointerType == "mouse") show();
	});
	entry.addEventListener("pointerdown", ev => {
		if (historyHighlight) hideContribution();
		else if (ev.isPrimary && ev.button == 0) show();
	});
	entry.addEventListener("pointerleave", () => tip.hidden = true);
	entry.addEventListener("pointercancel", () => tip.hidden = true);
	entry.addEventListener("pointerup", ev => {
		if (ev.pointerType != "mouse") tip.hidden = true;
	});
	entry.addEventListener("focus", () => {
		if (entry.matches(":focus-visible")) show();
	});
	entry.addEventListener("blur", () => tip.hidden = true);
}

function renderContribution(entry, player, total) {
	const share = document.createElement("strong");
	const percent = total ? player.eliminated * 100 / total : 0;
	share.className = "friends-roster-share";
	share.textContent = Math.round(percent) + "%";
	if (player.scoringEndedBy)
		entry.append(renderRecentAction([player.scoringEndedBy], player.id));
	entry.append(share);
	contributionTooltip(entry, player, total, share);
}

function renderContributionBar() {
	rosterBar.replaceChildren();
	rosterBar.hidden = session?.seed == null || rosterPlayers.hidden;
	if (rosterBar.hidden) return;

	/* Colors are assigned in join order. Keep them in that order until
	 * we switch to the ranked summary, even if somebody leaves. */
	const players = session.summary ||
		[...session.contributions.values()].sort((a, b) => a.color - b.color);
	rosterBar.style.setProperty("--remaining", session.summary ? 0 : session.remainingChoices);
	for (const player of players) {
		if (!player.eliminated) continue;
		const segment = document.createElement("span");
		segment.style.flexGrow = player.eliminated;
		segment.style.backgroundColor = playerColor(player);
		rosterBar.append(segment);
	}
}

function renderPlayers(players) {
	const branchId = session?.branchForPlayer()?.id || null;
	if (hoverSession !== session || hoverGame !== session?.gameId || hoverBranch !== branchId) {
		clearTimeout(hoverTimer);
		hoverTimer = null;
		hoverTarget = sentHover = null;
		hoverSession = session;
		hoverGame = session?.gameId;
		hoverBranch = branchId;
	}
	renderSharedHover();
	clearHistoryHighlight();
	newGameButton.disabled = !!session && !session.ready && rosterConnection != "closed";
	rosterResize.disconnect();
	rosterPlayers.replaceChildren();
	const summary = session?.summary;
	const total = summary?.reduce((sum, player) => sum + player.eliminated, 0);
	rosterPlayers.classList.toggle("finished", !!summary);
	var visiblePlayers = summary || players;
	if (!summary && players.length > 4)
		visiblePlayers = players.filter(player => player.id != session?.playerId).slice(0, 4);
	rosterPlayers.dataset.columns = visiblePlayers.length > 2 ? "2" : "1";
	for (var player of visiblePlayers) {
		var entry = document.createElement("li");
		entry.dataset.state = player.state;
		entry.style.setProperty("--player-color", playerColor(player));
		var self = player.id == session?.playerId;
		entry.dataset.self = self;
		var description = player.name + (self ? " (you)" : "") +
			(player.state == "interrupted" ? " — connection interrupted" : "");
		if (!summary) entry.title = description;
		var identity = document.createElement("span");
		identity.className = "friends-roster-player";
		var name = document.createElement("span");
		name.className = "friends-roster-name";
		name.textContent = player.name;
		if (!summary) name.title = description;
		name.setAttribute("aria-label", description);
		identity.append(name);
		entry.append(identity);
		rosterPlayers.append(entry);
		rosterResize.observe(name);
		if (summary) {
			renderContribution(entry, player, total);
			continue;
		}
		var history = document.createElement("span");
		history.className = "friends-roster-history";
		var groups = [];
		var actions = session?.recentActions.get(player.id) || [];
		var activeFork = actions.findLast(action => action.type == "suppose-enter");
		for (var action of actions) {
			var previous = groups.at(-1)?.at(-1);
			if (action.type == "hint" && previous?.type == "hint" ||
			    action.type == "remove" && previous?.type == "remove" &&
			    action.row == previous.row && action.value == previous.value &&
			    !action.mistake && !previous.mistake)
				groups.at(-1).push(action);
			else
				groups.push([action]);
		}
		for (var group of groups)
			history.prepend(renderRecentAction(group, player.id, activeFork));
		entry.append(history);
	}
	updateRosterFades();
	roster.dataset.state = rosterConnection;
	if (rosterConnection == "disconnected")
		rosterStatus.textContent = "Connection interrupted";
	else if (rosterConnection == "closed")
		rosterStatus.textContent = "Host disconnected";
	else if (invitationNeedsAttention)
		rosterStatus.textContent = "Reopen invitation";
	else if (rosterConnection == "connecting" || !players.length)
		rosterStatus.textContent = "Connecting…";
	else
		rosterStatus.textContent = "";
	rosterStatus.hidden = !rosterStatus.textContent;
	rosterPlayers.hidden = rosterConnection != "connected" ||
		!players.length || invitationNeedsAttention && players.length == 1;
	renderContributionBar();
}

function playerName(role) {
	return normalizePlayerName(nameInput.value,
		role == "host" ? "Host" : "Guest");
}

function updateWebRTCHost(state) {
	if (state.unexpectedDeparture) room?.renew();
	if (state.state == "connected" && !friendsMenu.hidden)
		toggleMenu();
	if (state.state == "failed")
		status.textContent = "A guest connection failed. They can try joining again.";
}

function updateWebRTCGuest(state) {
	if (state.terminal && session?.preservedSolo) {
		leave();
		if (friendsMenu.hidden) toggleMenu();
		status.textContent = "Could not join the room. Your solo game is unchanged.";
		return;
	}
	if (state.terminal) room?.close();
	rejoinButton.hidden = !state.terminal;
	rejoinButton.disabled = false;
	rosterConnection = state.connected ? "connected" :
		state.state == "disconnected" ? "disconnected" :
		state.terminal || state.state == "closed" ? "closed" : "connecting";
	renderPlayers(session?.players || []);
	if (state.connected) {
		room?.connected();
		if (!session?.ready) {
			status.textContent = "Checking the room…";
			return;
		}
		status.textContent = "Connected to the host.";
		if (!friendsMenu.hidden)
			toggleMenu();
	} else if (state.state == "disconnected") {
		status.textContent = "The connection to the host was interrupted.";
	} else if (state.state == "failed" || state.state == "closed") {
		status.textContent = "The host disconnected. Rejoin the room, or " +
			"end multiplayer to keep playing solo.";
		leaveButton.textContent = "End multiplayer";
	} else {
		status.textContent = "Connecting to the host…";
	}
}

/* Seed starts and New Game share the same cleanup, including contemplation. */
window.puzzle.beforeNewGame = function() {
	if (session && rosterConnection == "closed")
		leave();
};

function setInvitationView(enabled) {
	roomEditor.hidden = enabled;
	roomAccept.hidden = !enabled;
	roomNameDisplay.hidden = !enabled;
	if (enabled) roomNameDisplay.textContent = roomInput.value;
}

function leave() {
	const restoreFocus = friendsMenu.contains(document.activeElement) &&
		document.activeElement.closest(".friends-footer-actions");
	rejoinButton.hidden = true;
	roomRenew.hidden = true;
	invitationNeedsAttention = false;
	setInvitationView(false);
	if (room) {
		const previous = room;
		room = null;
		previous.close();
	}
	roomSharing.hidden = true;
	roomEditor.hidden = false;
	roomNameDisplay.hidden = true;
	roomInput.disabled = false;
	roomRandom.disabled = false;
	roomJoin.disabled = roomAccept.disabled = false;
	clearHistoryHighlight();
	if (transport)
		transport.close();
	transport = null;
	session = null;
	renderSharedHover();
	clearLocalHover();
	newGameButton.disabled = false;
	roster.hidden = true;
	document.body.classList.remove("multiplayer");
	window.puzzle.updateGameTools();
	rosterPlayers.replaceChildren();
	rosterBar.replaceChildren();
	status.textContent = "";
	leaveButton.hidden = true;
	roomInput.setCustomValidity("");
	roomInput.value = "";
	updateGameControls();
	newGameButton.onclick = function() { window.puzzle.newGame(); };
	if (restoreFocus)
		roomRandom.focus({ preventScroll: true });
}

function toggleMenu() {
	clearHistoryHighlight();
	const toggled = window.puzzle.toggleOnline();
	document.querySelector("#friends-roster-button").setAttribute("aria-expanded", String(!friendsMenu.hidden));
	return toggled;
}

function roomInvitationStatus(state) {
	if (!room) return;
	status.textContent = state.message;
	if (session?.role == "host" && ["open", "error"].includes(state.state)) {
		invitationNeedsAttention = state.state == "error";
		renderPlayers(session.players);
	}
	roomRenew.hidden = !(session?.role == "host" &&
		(state.state == "expired" || state.state == "error"));
	roomJoin.disabled = roomAccept.disabled = state.state == "connecting";
	if (state.state == "error" && !session) {
		setInvitationView(false);
		roomNameDisplay.hidden = true;
		roomJoin.disabled = roomAccept.disabled = false;
		roomInput.disabled = false;
		roomRandom.disabled = false;
		leaveButton.hidden = true;
	}
	if (state.state == "error" && session?.role == "guest" && !session.ready) {
		if (room.guestOnly) {
			transport?.close();
			updateWebRTCGuest({ state: "closed", terminal: true });
			status.textContent = "Could not rejoin: " + state.message +
				". Ask the host to reopen the invitation.";
			return;
		}
		/* Keep the error visible, but restore solo controls after a failed join. */
		const message = state.message;
		leave();
		if (friendsMenu.hidden) toggleMenu();
		status.textContent = message;
	}
	if (state.state == "expired" || state.state == "error") {
		if (session?.role == "host") {
			setInvitationView(false);
			roomNameDisplay.hidden = true;
			roomInput.disabled = false;
			roomRandom.disabled = false;
		}
	}
	if (state.state == "open") {
		roomNameDisplay.textContent = room.name;
		roomNameDisplay.hidden = false;
		roomEditor.hidden = true;
		roomSharing.hidden = false;
		roomAccept.hidden = true;
		roomInput.value = room.name;
		const url = new URL(location.href);
		url.search = "";
		url.hash = "room=" + room.name;
		roomLink = url.href;
		friendsMenu.querySelector("#friends-copy-room").href = roomLink;
	}
}

function joinRoom(requestedName = roomInput.value, random = false, guestOnly = false) {
	const { RoomSignaling, normalizeRoomName, validRoomName } = globalThis.LogosFriends;
	const name = normalizeRoomName(requestedName);
	if (!validRoomName(name)) {
		roomInput.setCustomValidity("Use letters, numbers, and spaces or hyphens (up to 64 characters).");
		roomInput.reportValidity();
		return;
	}
	roomInput.setCustomValidity("");
	const endpoint = document.querySelector('meta[name="logos-rooms-endpoint"]')?.content;
	if (!endpoint) {
		status.textContent = "Room connections are not configured in this copy of Logos.";
		return;
	}
	const existingHost = session?.role == "host";
	if (room) {
		const previous = room;
		room = null;
		previous.close();
	}
	roomInput.disabled = true;
	roomRandom.disabled = true;
	leaveButton.hidden = false;
	leaveButton.textContent = existingHost ? "End multiplayer" : "Cancel";
	roomRenew.hidden = true;
	room = new RoomSignaling({
		name, endpoint, hostOnly: existingHost || random, guestOnly,
		randomName: random ? globalThis.LogosFriends.generateRoomName : null,
		onRole(role) {
			if (existingHost) return transport;
			beginSession(role, guestOnly);
			const update = role == "host" ? updateWebRTCHost : updateWebRTCGuest;
			const Transport = role == "host" ? WebRTCHostTransport : WebRTCGuestTransport;
			const next = new Transport(session, {
				playerName: playerName(role),
				onChange(state) {
					if (transport === next) update(state);
				},
			});
			transport = next;
			return transport;
		},
		onState: roomInvitationStatus,
	});
	room.start();
}

roomInput.value = "";
roomInput.addEventListener("input", () => roomInput.setCustomValidity(""));
roomInput.addEventListener("keydown", event => {
	if (event.key == "Enter") {
		event.preventDefault();
		if (!roomEditor.hidden && !roomJoin.disabled) joinRoom();
	}
});
roomRandom.addEventListener("click", () => {
	joinRoom(globalThis.LogosFriends.generateRoomName(), true);
});
roomJoin.addEventListener("click", () => joinRoom());
roomAccept.addEventListener("click", () => joinRoom());
roomRenew.addEventListener("click", function() {
	if (room?.role == "host" && roomInput.value == room.name) room.renew();
	else joinRoom();
});
rejoinButton.addEventListener("click", function() {
	rejoinButton.disabled = true;
	joinRoom(room.name, false, true);
});
friendsMenu.querySelector("#friends-copy-room").addEventListener("click", event => handleLinkClick(event, async function() {
	try {
		await navigator.clipboard.writeText(roomLink);
		status.textContent = "Invitation copied to clipboard.";
	} catch (e) {
		window.prompt("Copy this invitation link:", roomLink);
	}
}));
window.addEventListener("pagehide", () => room?.close());

async function readRoomLink() {
	const name = new URLSearchParams(location.hash.slice(1)).get("room");
	if (name === null || session) return;
	roomInput.value = globalThis.LogosFriends.normalizeRoomName(name);
	setInvitationView(globalThis.LogosFriends.validRoomName(roomInput.value));
	if (friendsMenu.hidden) await toggleMenu();
	if (normalizePlayerName(nameInput.value, "")) {
		joinRoom();
	} else {
		status.textContent = "Enter your name to join the room.";
		nameInput.focus();
	}
}
window.puzzle.onlineReady.then(readRoomLink);
window.addEventListener("hashchange", readRoomLink);

document.querySelector("#friends-roster-button").addEventListener("click", toggleMenu);
nameInput.addEventListener("online-name-change", function() {
	if (!session && !roomAccept.hidden && !roomAccept.disabled &&
		normalizePlayerName(nameInput.value, "")) {
		joinRoom();
		return;
	}
	if (!session) return;
	const name = playerName(session.role);
	if (transport) transport.playerName = name;
	session.setPlayerName(name);
});
leaveButton.addEventListener("click", leave);

})();
