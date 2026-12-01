# Automatic priority and combat declarations

## Match controls

- **Auto** is the default for normal browser matches. It passes priority when the rules engine finds no legal play or ability. It also submits an empty combat declaration when there are no eligible attackers, no eligible defenders, or no attackers left to block.
- **Full Control** stops at every opportunity to pass or declare combat. The browser remembers the selected mode in the current tab and reapplies it when the match reconnects. Test Lab starts in Full Control.
- **Pass for this turn** yields optional plays for the current turn and restores the selected mode when the turn changes. It still stops for combat declarations and required choices.

Land and other mana abilities count as legal actions. An inconclusive legality query leaves priority with the player.

## Server ownership

The server keeps one scheduled action per room and tracks each seat's preference on its live socket. Both players must be connected. Each action waits for a settled game position. The scheduler rechecks the current player, room state, session and legality before submitting a normal game command. Scheduled actions produce the usual match log, replay records and per-player deltas.

The engine verifies the empty declaration before submission. Combat with eligible choices stays manual. Pending choices, rules work and finished matches stop the scheduler. If an automatic command fails, the server disables automatic actions for that socket and reports the change.

## Configuration

- [Browser interface configuration](../apps/game-client/config/ui.json) sets the normal match default with `defaultAutoPass`.
- [Server room configuration](../apps/server/src/config/rooms.json) sets the delay with `autoPassDelayMs`. The shipped value of `0` schedules the action on the next timer callback.
- The client sends the room ID, selected mode and optional turn number. The server supplies the action deadline and derives the player from the authenticated socket.
