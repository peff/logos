Multiplayer Prototype
=====================

Players meet in named rooms through the optional Cloudflare Worker. Everyone
uses the same **Join room** operation; the first arrival becomes the host and
later arrivals connect to that host over WebRTC. The Worker exchanges connection
messages only. Game traffic goes directly between browsers.

1. Choose **LOGOS with Friends** in Options.
2. Enter a room name and select **Join room**, or select **Random room**
   to claim a generated name. If it is taken, creation retries another name
   without joining the existing game (up to 16 attempts).
3. Share the room name or **Copy invitation link**. Friends can enter the same
   name or follow the link to join automatically. First-time players enter their
   name and select **Join room**. Names can be changed later in the Friends dialog.

Names are case-insensitive; spaces become hyphens. Links contain only the room
name, so an old link may lead to a new gathering if that name has been reused.
Knowing a room name permits joining it; rooms are not password-protected.

Invitations last 15 minutes. The host's signaling connection then closes, with
up to 30 seconds for handshakes already underway to finish. Established games
continue independently. When the invitation expires, **Reopen invitation**
appears to open another invitation for the same game; if someone else has claimed the name, choose another. A brief host
signaling interruption can reconnect, but guests are never promoted within an
existing room. Ending multiplayer closes invitations immediately.

If an established guest connection fails or times out, the host renews or
reopens the invitation for another 15 minutes. Intentional departures do not
extend it. Disconnected guests can select **Rejoin room** to reconnect and
receive the host's current puzzle, or **End multiplayer** to continue solo.
Rejoining never creates a new room. If another gathering has claimed an expired
name, the host must choose a new name and share its invitation.

The first arrival shares their current puzzle if they are already playing.
Otherwise, the room begins in the lobby. A guest arriving with an unfinished
solo puzzle shares it automatically if the room is still in the lobby,
including progress, elapsed time, and any nested supposition. The
original host continues coordinating the game. If several guests bring
puzzles, the host accepts the first offer.

If the room already has a puzzle, joining with an unfinished solo puzzle is
rejected with an explanation, leaving the solo game intact. Cancelling or
failing to connect also preserves it. Create a new room to share that puzzle.
Guests without an unfinished puzzle join normally; **Rejoin room** always
returns to the host's current game.

The signaling endpoint is configured by the `logos-rooms-endpoint` meta tag in
`index.html`. See [the server instructions](../server/README.md) for deployment
and local development. For local room testing, run the Worker with
`wrangler dev`, serve the repository over HTTP, and open
`tests/browser/rooms.html` for signaling checks or
`tests/browser/friends.html` for roster and gameplay checks. Both tests point
their clients at the local Worker on port 8787.

WebRTC uses Cloudflare's public STUN server, but no TURN relay is configured.
Some restrictive networks may therefore still prevent a connection.

Hosting during a game shares the current puzzle, progress, and elapsed time.
Earlier solo moves do not appear in the player action logs. Otherwise, hosting
opens a lobby so players can connect before starting. Anyone can press
**New Game** to start or replace the shared puzzle, using their own difficulty
preferences, or choose a particular seed in Options. Guests who join a game
already in progress receive its current state.

Once connected, committed moves and manual clue dismissal/restoration appear
for every player, including guests who join later. Automatic clue dismissal
preferences remain local. The same room link accepts additional guests while
the invitation is open.

The host processes tile moves in order. Simultaneous moves can both count,
even in the same slot, if the second choice is still available. If the first
move resolves the second choice, the host ignores the second move without
awarding extra credit or resyncing the guest. Manual clue choices also
survive intervening moves. Two players dismissing the same clue leave it
dismissed.

Suppose explores a private branch, including nested suppositions. Shared
moves update every saved step of that branch. When a shared move introduces
a conflict, the conflicting tiles get the gold outline and glow used for proof
steps. Further tentative moves are blocked, and **Rewind to conflict** replaces
**Apply moves** and **Reject**.
It steps backward every 300 ms, discarding each step until it reaches the last
consistent position and leaving nested branches if necessary. Pausing or
manually navigating history stops the animation; click Rewind again to
continue. The title marks conflicting positions;
the step that introduces a conflict explains it, while later steps retain
their original descriptions. The heading keeps a small tile reminder of the
current level’s initial assumption, with a discard slash when appropriate.
Its tooltip includes the column. Later shared moves can reveal additional
conflicting tiles, including within an already conflicting row. Each update
that reveals new conflicts plays the gentle Zen mistake sound when sound
effects are enabled. Shared placements remain visible; discarded tiles involved in a conflict appear as faded markers
and cannot be played. Shared moves continue updating the committed board even
after a conflict, so backing out always returns to the current shared position.
**Apply moves** asks the host to apply the current exploration. On acceptance,
all participants return to the shared board. The host replays the moves
with a 300 ms delay between them, skips moves already resolved on the shared
board, and stops at the first mistake (also in Zen mode). Shared board edits
are blocked during replay, but pointing and private exploration remain
available. The pause button suspends replay for everyone; local dialogs do not.
Late joiners receive the current board and follow the remaining moves.
**Reject** shares only the inverse of the initial assumption.
Players in the same supposition share hover highlights with each other. These
stay within the branch, while highlights from the shared board remain visible
to everyone. The multiplayer log marks entry into and
exit from Suppose with a fork and a slashed fork. Nested branches stay within the supposition;
an accepted Apply logs the exit before its replayed moves.

Other players continue on their own boards. While application is pending, the
branch stays visible and its controls are locked until the host acknowledges
it. Rejection unlocks the branch for retry; shared pauses and the host viewing
a proof can prevent application. Resyncing the same game preserves branches
and recovers missed acknowledgments. A new game or ending multiplayer closes
private branches.

From the shared board, click a player's active fork tile to join their
supposition. Every participant has a fork tile leading to the same branch;
historical forks are not join links. While in a supposition, click your own
active fork or another participant's to return to the supposition panel.
Leave your current supposition before joining another one.

Participants are equals: tentative moves, clue dismissals, history navigation,
nesting, and conflict rewinds all change one shared state. **Apply moves** and
**Reject** resolve it for everyone (or keep/reject an inner supposition into
its parent). **Back out** discards the current level for everyone. It returns
the group to the enclosing supposition or, at the outermost level, to the
real board without applying any changes. **Leave** exits the group at any
depth without changing the others' position. The branch closes when its
last participant leaves or disconnects.

The eye beside **Suppose** identifies a shared group. Hover or press and hold
for a compact roster of the other participants, with a dot beside each name
matching their cursor color.
Keyboard users can hold Space or Enter while the eye button is focused.
When only one participant remains, the group controls disappear; the exploration and its history are preserved.

The host retains the full history and orders branch commands. Independent
concurrent tentative moves can both take effect. The host broadcasts changes
to tentative tiles and clues without a separate acknowledgment. Redundant
edits get no reply. Navigation, nesting, Apply,
and Reject require the branch version the requester saw; a stale request
leaves the current exploration intact and asks the player to review it before
trying again. Commands are deduplicated, so retries cannot replay an action.
Resync restores the host's history and participation, including an ongoing
conflict rewind. The host runs that animation; pausing or navigating stops it
for everyone. Large history messages are split into ordered WebRTC fragments.

The host can change **Zen mode** and **Continue after loss** in Options.
Guests see the host’s preferences while in the room and keep their own
settings when they leave. Turning on Zen mode stops the clock for everyone.
Turning it off takes effect on the next puzzle. With continuation enabled,
a mistake switches everyone to Zen mode. Changing either option after a
loss leaves the result intact.

The host maintains the shared clock, and any player can explicitly pause or
resume the game for everyone. Menus and tab visibility remain local for all
players and do not pause the game. While the clock runs, the host broadcasts
its time every ten seconds as well as with moves and pause/resume changes.

Connected players remain visible above the game controls, replacing the logo.
The host and guests see the same roster, including interrupted connections.
Click **LOGOS with Friends** above the roster to reopen the invitation and
leave controls.

With a mouse, hovering over a slot, possibility, or clue points it out to
other players using your roster color. Hover targets are relayed through the
host over WebRTC, independently of moves and history. Leaving the board and clue areas,
opening a dialog, or switching away clears the highlight; touch input does
not share a hover target.

The line under the roster heading fills as the team eliminates possibilities.
Each move gets credit for the automatic placements it triggers. Colors stay
in join order during play, including contributions from players who leave.
If you share a puzzle in progress, the bar starts with the possibilities
remaining when you share it.

When play ends, the roster and bar rank players by their share of all
possibilities eliminated during shared play. Hover over a row, tab to it, or hold a
player's name to see correct placements and discards, hints, and mistakes.

A hint icon or a red-bordered tile marks the action that put the team in
Zen mode or lost the game. Hold the tile to highlight its slot on the board.
If play continues after a loss, the roster keeps showing recent moves until
the puzzle is solved.

**Apply moves** credits each move to its original author, including moves
kept from nested suppositions. **Reject** credits the inverse move to the
player who rejected the assumption. Only moves that reach the shared board
affect the contribution bar.

The **Exploration** section counts tentative placements and discards made
during shared play, including moves later undone, abandoned, or applied.
Applying or rejecting a supposition adds no extra exploration moves.
