# Match animation showcase

These browser recordings cover the shipped Design Preview cues and their scenarios. Open a group to view its looping GIFs. The [match animation guide](match-animation-guide.md) explains how to replay and tune the same effects in the Lab.

[Routine moves](#routine-moves) · [Stack and casting](#stack-interaction-and-cast-sequences) · [Combat](#combat-choreography) · [Statuses and departures](#statuses-and-departures) · [Batches and library](#batch-effects-and-library) · [Match rhythm](#match-rhythm-and-signatures) · [Individual effects](#individual-effects)

## Routine moves

Select **Routine moves** in Design Preview. Card flights share the same measured origin and destination. Tap, untap, and reflow use the existing battlefield slots. [Card motion](../apps/game-client/features/match/motion/card-motion.ts) · [Board transitions](../apps/game-client/features/match/motion/board-transitions.ts) · [Animation settings](../apps/game-client/config/animations.json)

<details>
<summary>Show 13 GIFs</summary>

| Lab scenario | GIF | What to watch |
| --- | --- | --- |
| **Draw two** | <img src="screenshots/match-animation/routine-draw-two.gif" width="510" loading="lazy" alt="Draw two gameplay animation"> | The viewer sees the new card faces land in hand. |
| **Opponent draws two** | <img src="screenshots/match-animation/routine-hidden-draw.gif" width="510" loading="lazy" alt="Opponent draws two gameplay animation"> | Anonymous backs travel from the opposing deck to the opposing hand. |
| **Play a land** | <img src="screenshots/match-animation/routine-play-land.gif" width="510" loading="lazy" alt="Play a land gameplay animation"> | The land leaves the hand and joins the resource row. |
| **Tap a land** | <img src="screenshots/match-animation/routine-tap.gif" width="510" loading="lazy" alt="Tap a land gameplay animation"> | The tapped copy tilts in its reserved slot next to the untapped stack. |
| **Untap a land** | <img src="screenshots/match-animation/routine-untap.gif" width="510" loading="lazy" alt="Untap a land gameplay animation"> | The copy rejoins the stack while its neighboring lands stay in place. |
| **Cast a creature** | <img src="screenshots/match-animation/routine-cast.gif" width="510" loading="lazy" alt="Cast a creature gameplay animation"> | A hand card lifts and travels to the stack. |
| **Resolve a creature** | <img src="screenshots/match-animation/routine-enter.gif" width="510" loading="lazy" alt="Resolve a creature gameplay animation"> | The card leaves the stack and lands on the battlefield. |
| **Discard** | <img src="screenshots/match-animation/routine-discard.gif" width="510" loading="lazy" alt="Discard gameplay animation"> | The card moves from hand to the graveyard pile. |
| **Creature dies** | <img src="screenshots/match-animation/routine-die.gif" width="510" loading="lazy" alt="Creature dies gameplay animation"> | The creature shrinks into its graveyard. |
| **Return to hand** | <img src="screenshots/match-animation/routine-return.gif" width="510" loading="lazy" alt="Return to hand gameplay animation"> | The card lifts from the battlefield and settles into the hand fan. |
| **Exile** | <img src="screenshots/match-animation/routine-exile.gif" width="510" loading="lazy" alt="Exile gameplay animation"> | The card moves to the exile pile and the pile lights up. |
| **Return from graveyard** | <img src="screenshots/match-animation/routine-revive.gif" width="510" loading="lazy" alt="Return from graveyard gameplay animation"> | The card rises from the graveyard to its battlefield slot. |
| **Change controller** | <img src="screenshots/match-animation/routine-control.gif" width="510" loading="lazy" alt="Change controller gameplay animation"> | The same permanent crosses to the other side of the board. |

</details>

## Stack interaction and cast sequences

The confirmed spell uses a card flight. Its target line starts when the card lands, and the stack outcome uses a shared feedback cue. **Cast sequence** adds an editable playhead for the full sequence. [Targeting lines](../apps/game-client/features/match/decisions/TargetingLines.tsx) · [Feedback motion](../apps/game-client/features/match/motion/feedback-motion.ts) · [Cast playback](../apps/game-client/ui-lab/cast-playback.ts)

<details>
<summary>Show 7 GIFs</summary>

| Lab scenario | GIF | What to watch |
| --- | --- | --- |
| **Deals damage** | <img src="screenshots/match-animation/stack-resolved.gif" width="510" loading="lazy" alt="Deals damage gameplay animation"> | Mana is paid, target lines draw in, and the impact shows the applied damage. |
| **Countered by a response** | <img src="screenshots/match-animation/stack-countered.gif" width="510" loading="lazy" alt="Countered by a response gameplay animation"> | The response targets the waiting spell. Both cards go to their respective graveyards. |
| **Damage prevented** | <img src="screenshots/match-animation/stack-prevented.gif" width="510" loading="lazy" alt="Damage prevented gameplay animation"> | Prevention appears at both targets without a damage impact. |
| **Loses its targets** | <img src="screenshots/match-animation/stack-lost.gif" width="510" loading="lazy" alt="Loses its targets gameplay animation"> | The targets leave the board and the spell reports that it has no legal targets. |
| **Retarget to an identical creature** | <img src="screenshots/match-animation/stack-retargeted.gif" width="510" loading="lazy" alt="Retarget to an identical creature gameplay animation"> | The remaining target line points to the selected copy. |
| **Cast sequence · Resolved** | <img src="screenshots/match-animation/sequence-resolved.gif" width="510" loading="lazy" alt="Cast sequence · Resolved gameplay animation"> | Payment, cast, link, impact, and graveyard travel play as one sequence. |
| **Cast sequence · Countered** | <img src="screenshots/match-animation/sequence-countered.gif" width="510" loading="lazy" alt="Cast sequence · Countered gameplay animation"> | The responding spell interrupts the first and both travel to their piles. |

</details>

## Combat choreography

Confirmed combat roles bring cards toward the center. The impact planner gives a damage batch one contact time and each participant one lunge. [Board layout](../apps/game-client/features/match/board/Battlefield.tsx) · [Impact motion](../apps/game-client/features/match/motion/impact-motion.ts) · [Batch planner](../apps/game-client/features/match/motion/motion-batches.ts)

<details>
<summary>Show 5 GIFs</summary>

| Lab scenario | GIF | What to watch |
| --- | --- | --- |
| **Unblocked attack** | <img src="screenshots/match-animation/combat-unblocked.gif" width="510" loading="lazy" alt="Unblocked attack gameplay animation"> | The attack line ends at the defending avatar, where the life-loss number appears. |
| **One blocker** | <img src="screenshots/match-animation/combat-blocked.gif" width="510" loading="lazy" alt="One blocker gameplay animation"> | The attack line becomes a blocker connection, then both creatures trade damage. |
| **Mutual kill** | <img src="screenshots/match-animation/combat-mutual.gif" width="510" loading="lazy" alt="Mutual kill gameplay animation"> | Both creatures depart after the same contact. |
| **Multiple blockers** | <img src="screenshots/match-animation/combat-multiple.gif" width="510" loading="lazy" alt="Multiple blockers gameplay animation"> | The blocker connections update when the assignment changes. The attacker lunges once. |
| **Blocked and unblocked attacks** | <img src="screenshots/match-animation/combat-mixed.gif" width="510" loading="lazy" alt="Blocked and unblocked attacks gameplay animation"> | The creature clash and the avatar hit land together. |

</details>

## Statuses and departures

Status changes use outlines, small marks, and attachment connections. Departure recipes pick a path or a char effect based on the cause and destination. [Permanent statuses](../apps/game-client/features/match/board/permanent-statuses.ts) · [Departure playback](../apps/game-client/features/match/motion/effects/departure-motion.ts) · [Departure recipes](../apps/game-client/config/animations.json)

<details>
<summary>Show 7 GIFs</summary>

| Lab scenario | GIF | What to watch |
| --- | --- | --- |
| **Attach, transfer, and detach** | <img src="screenshots/match-animation/status-attachment.gif" width="510" loading="lazy" alt="Attach, transfer, and detach gameplay animation"> | The connection leads to the new host. The attachment remains tucked under the creature. |
| **Buff, shield, and expiry** | <img src="screenshots/match-animation/status-expiry.gif" width="510" loading="lazy" alt="Buff, shield, and expiry gameplay animation"> | The shield remains visible until it prevents damage, and the temporary power boost expires. |
| **Scorch, combat death, and Scorch death** | <img src="screenshots/match-animation/status-scorch.gif" width="510" loading="lazy" alt="Scorch, combat death, and Scorch death gameplay animation"> | The Scorch glow persists. The Scorched combat casualty flies to the pile, and the actual Scorch death chars. |
| **Destroy a creature** | <img src="screenshots/match-animation/status-destroy.gif" width="510" loading="lazy" alt="Destroy a creature gameplay animation"> | A red departure leads to a graveyard landing pulse. |
| **Sacrifice a creature** | <img src="screenshots/match-animation/status-sacrifice.gif" width="510" loading="lazy" alt="Sacrifice a creature gameplay animation"> | A violet departure distinguishes the sacrifice at the same destination. |
| **Exile a creature** | <img src="screenshots/match-animation/status-exile.gif" width="510" loading="lazy" alt="Exile a creature gameplay animation"> | The exile recipe lifts the card and marks the exile pile. |
| **Return a creature to hand** | <img src="screenshots/match-animation/status-bounce.gif" width="510" loading="lazy" alt="Return a creature to hand gameplay animation"> | The return recipe lifts the card before it lands in hand. |

</details>

## Batch effects and library

Crowded batches show a few detailed flights and add a count at the destination. Search and reorder feedback go to the authorized seat. [Batch planner](../apps/game-client/features/match/motion/motion-batches.ts) · [Server feedback projection](../apps/server/src/projection/board-feedback.ts)

<details>
<summary>Show 4 GIFs</summary>

| Lab scenario | GIF | What to watch |
| --- | --- | --- |
| **Board wipe with waiting effects** | <img src="screenshots/match-animation/batch-wipe.gif" width="510" loading="lazy" alt="Board wipe with waiting effects gameplay animation"> | Several hits land together, then each graveyard shows how many cards arrived. |
| **Reveal, search, reorder, and shuffle** | <img src="screenshots/match-animation/batch-library.gif" width="510" loading="lazy" alt="Reveal, search, reorder, and shuffle gameplay animation"> | A public reveal count and the authorized library actions share the deck anchor. |
| **Create a group of tokens** | <img src="screenshots/match-animation/batch-tokens.gif" width="510" loading="lazy" alt="Create a group of tokens gameplay animation"> | Eight identical tokens appear in one stack with a count. |
| **Mill a group of cards** | <img src="screenshots/match-animation/batch-mill.gif" width="510" loading="lazy" alt="Mill a group of cards gameplay animation"> | A few cards fly from the deck and the graveyard reports the full group. |

</details>

## Match rhythm and signatures

Opening cards use the same measured card flight. The result waits for lethal contact when the match ends on a hit. GIFs are silent. To hear the cues, turn on **Game sound** in the Lab. [Match rhythm](../apps/game-client/features/match/motion/match-rhythm.ts) · [Match screen](../apps/game-client/features/match/GameScreen.tsx) · [Sound and impact settings](../apps/game-client/config/animations.json)

<details>
<summary>Show 6 GIFs</summary>

| Lab scenario | GIF | What to watch |
| --- | --- | --- |
| **Opening deal to victory** | <img src="screenshots/match-animation/rhythm-victory.gif" width="510" loading="lazy" alt="Opening deal to victory gameplay animation"> | The opening deal, redraw, combat entry, and turn handoff lead into the lethal spell and win panel. |
| **Opening deal to defeat** | <img src="screenshots/match-animation/rhythm-defeat.gif" width="510" loading="lazy" alt="Opening deal to defeat gameplay animation"> | The opposing viewpoint shows anonymous backs for the other seat’s redraw and ends on the loss panel. |
| **Both players lose** | <img src="screenshots/match-animation/rhythm-draw.gif" width="510" loading="lazy" alt="Both players lose gameplay animation"> | The result panel shows a draw. |
| **Arthur’s ice impact** | <img src="screenshots/match-animation/rhythm-frost.gif" width="510" loading="lazy" alt="Arthur’s ice impact gameplay animation"> | The frost bolt uses a distinct palette and an angular contact flash. |
| **Broken Fireball · Player** | <img src="screenshots/match-animation/fireball-player.gif" width="510" loading="lazy" alt="Broken Fireball · Player gameplay animation"> | The molten projectile hits the opponent’s life seal. |
| **Broken Fireball · Creature** | <img src="screenshots/match-animation/fireball-creature.gif" width="510" loading="lazy" alt="Broken Fireball · Creature gameplay animation"> | The same impact recipe uses a battlefield anchor and shows marked damage. |

</details>

## Individual effects

Select the named cue in Design Preview to play just that effect. These short clips are useful when tuning one piece. [Effect playback](../apps/game-client/features/match/motion/effects/effect-motion.ts) · [Animation settings](../apps/game-client/config/animations.json)

<details>
<summary>Show 7 GIFs</summary>

| Lab scenario | GIF | What to watch |
| --- | --- | --- |
| **Combat clash** | <img src="screenshots/match-animation/cue-combat.gif" width="510" loading="lazy" alt="Combat clash gameplay animation"> | The two-card lunge and flash show the instant of contact. |
| **Move to graveyard** | <img src="screenshots/match-animation/cue-graveyard.gif" width="510" loading="lazy" alt="Move to graveyard gameplay animation"> | The standard flight reaches the pile and fades. |
| **Scorch death** | <img src="screenshots/match-animation/cue-scorch.gif" width="510" loading="lazy" alt="Scorch death gameplay animation"> | The card chars, embers drift, and the graveyard receives a pulse. |
| **Draw a card** | <img src="screenshots/match-animation/cue-draw.gif" width="510" loading="lazy" alt="Draw a card gameplay animation"> | A blue deck ripple accompanies the card flight. |
| **Create a token** | <img src="screenshots/match-animation/cue-token.gif" width="510" loading="lazy" alt="Create a token gameplay animation"> | A new token lights up in its battlefield slot. |
| **Tap a land** | <img src="screenshots/match-animation/cue-tap.gif" width="510" loading="lazy" alt="Tap a land gameplay animation"> | A short tilt splits a tapped copy from a stack. |
| **Heal a player** | <img src="screenshots/match-animation/cue-heal.gif" width="510" loading="lazy" alt="Heal a player gameplay animation"> | A gold halo and positive life number appear at the avatar. |

</details>
