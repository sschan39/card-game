# Match animation roadmap

Make a wide-board match easy to follow at a glance. A player should be able to tell which card acted, what it affected and what changed, even when both players act quickly. Use the existing board, original effects, and three visual scales. Routine actions get a short confirmation, meaningful interactions get a clear impact, and a few signature effects get a longer sequence.

Wizards describes how Arena uses consistent targeting cues across different card types, how a small pulse communicates that an effect was prevented, and how battlefield VFX are reviewed for gameplay distraction. Those are the reference points for this roadmap. [Arena targeting and card presentation](https://magic.wizards.com/en/news/mtg-arena/we-put-battles-on-mtg-arena-what-was-that-like) · [Arena prevention feedback](https://magic.wizards.com/en/news/mtg-arena/dev-diary-zurgo-thunders-decree) · [Arena battlefield VFX](https://magic.wizards.com/en/news/mtg-arena/making-the-april-fools-battlefield-and-other-battlefields)

## Starting point

The client already has hand and zone flights, anonymous opponent draws, a fanned stack, targeting lines, tap tilt, combat contact, damage and life numbers, status marks, token entry and exit, and a result reveal. Scorch death and Broken Fireball are examples of larger sequences. Confirmed updates drive the motion from the shared match screen. Design Preview plays local samples, and Play Both Seats checks the same renderer with the actual rules and both player perspectives. [Current recipes and Lab controls](match-animation-guide.md)

## Build order

| Pass | Work | Acceptance scenario |
| --- | --- | --- |
| **1. Routine card and board motion** | Align the feel of draw, play land, cast, enter, discard, die, return to hand, exile, revive and move between players. Keep the hover lift above the avatar and preserve a visible hand on short wide screens. Ease board rearrangement after insertions, removals and regrouping. Tap and untap inside reserved land slots. Stack identical cards and keep distinct creatures separate. | On a wide crowded board, draw two, play a land, tap it, cast a permanent and move it through the graveyard. Its origin and destination stay legible and no lane gains a scrollbar. The opponent sees permitted card faces and anonymous backs for hidden draws. |
| **2. Cast, target and resolve** | Make mana payment, card lift, stack entry, priority, and impact read as a single chain. Animate the active target line briefly, then hold its endpoints steadily. Highlight the top effect, distinguish a triggered or activated ability from the movement of its source card, and show a short confirmed cue for countered, prevented or lost-target outcomes. Give retargeting and multiple targets a consistent emphasis order. | With three stack entries and identical targets, track which copy is targeted through a response and a retarget. Compare a resolved spell, a countered spell, a prevented effect and a spell that loses its targets. Each outcome reads from both seats. |
| **3. Combat choreography** | Move declared attackers toward the combat line and settle them there until combat resolves. Show blocker assignments and reassignment with short connectors. Stage blocked contact and unblocked avatar hits from the same confirmed damage batch. Put numbers, impact sound and damage reactions on contact, then return survivors and run one departure per defeated card. | Run unblocked damage, a normal block, a mutual kill, multiple blockers and a mixed group of blocked and unblocked attackers. The scene makes each pairing and final destination clear on one screen. |
| **4. Results, statuses and cause-based variants** | Give stat increases and decreases, healing, counters, mana changes, and damage prevention distinct short confirmations. Animate attach, detach and transfer with a brief connection to the host and keep a compact attachment indicator. Give tokens, shields, poison or other supported persistent states a steady indicator and a clear expiry. Build destroy, sacrifice, exile, bounce and Scorch departures as variants of shared pieces. | Apply Scorch without a kill, kill a Scorched card in combat, then trigger a genuine Scorch death. Check two attached items, an expired modifier and a prevented hit. Players can distinguish each result without opening the log. |
| **5. Batch effects and hidden zones** | Show shuffle once per confirmed library shuffle. Add short reveal, search or reorder cues and acknowledge grouped mill, discard, draw and token creation at their destination. Coordinate board wipes and multi-target effects with a limited number of detailed hits plus a grouped landing. Preserve the order of sequential events and synchronize simultaneous ones. | Resolve a large board wipe during a stack chain, a multi-card reveal and a group of identical tokens. Both seats see the right destinations and counts. Reconnect mid-sequence and verify a clean current board. |
| **6. Match rhythm and signature effects** | Refine opening deal, mulligan, turn handoff, combat entry, victory, defeat and draw transitions. Give the few signature spells a focal impact and a sound cue. Keep ambient board motion subtle and separate from gameplay feedback. | Play through a full two-seat match from mulligan to result with sound on and off. Repeated actions feel quick and the standout effects are easy to follow on the same crowded board. |

The match and Design Preview share card travel, contact, departure, and feedback pieces. The guide lists the named preview and repeatable live check for each pass. [Replay milestones 2–6](match-animation-guide.md#replay-milestones-26) · [Animation GIFs by milestone](match-animation-showcase.md)

## Presentation polish pass

| Order | Work | Check in Design Preview |
| --- | --- | --- |
| **1. Shared emphasis** | Use one anchored effect for ordinary card pulses and for confirmed outcomes that need a stronger visual. Keep palettes, timings, and outcome shapes in the animation settings. | Compare a triggered ability, a successful quiet resolution, a countered spell, lost targets, and absorbed damage. The outcome should still read with motion reduced. |
| **2. Persistent status** | Give Scorch, shields, restrictions, and counters independent accents inside the card face. Keep each accented card's existing stats, name, targeting, and inspection. Give application, partial consumption, and expiry short confirmations. | Apply two effects to the same card, consume part of a shield, then expire the remaining effects. Repeat with the opposite seat selected and on a crowded board. |
| **3. Action relationships** | Follow attachment transitions with a visible endpoint effect. Make the source and each exact target clear even where a connector would be too short to draw. Keep confirmations steady after the initial beat. | Transfer equipment while a creature has an active status, then inspect a stacked effect and retarget to an identical card. |

All three passes use the current board slots and card dimensions. Arena uses steady cues for ongoing conditions, including multiple conditions on the same permanent. Use distinct parts of the card face to let ours coexist. [Arena persistent VFX examples](https://mtgarena-support.wizards.com/hc/en-us/articles/25736956145556-Patch-Notes-2024-36)

## Milestone 1 coverage checklist

Review the [reducer operations](../packages/engine/src/engine/game-reducer.ts) by the outcomes they can produce. One operation can lead to several outcomes, and several operations can lead to the same cue. Mark an outcome covered when its confirmed change is visible from the appropriate seat and can be replayed in the Lab.

| Confirmed outcome | Reducer paths to check | Shared feedback |
| --- | --- | --- |
| Draw, play a land, or cast | `DRAW_CARDS`, `MOVE_CARD`, `PUSH_STACK` | Flight from the deck or hand to the visible destination. An opponent's hidden draw uses a card back. |
| Resolve, discard, die, return to hand, exile, or revive | `MOVE_CARD`, `POP_STACK`, `REMOVE_STACK`, `DESTROY_CARD`, `SACRIFICE_CARD` | The card heads to its committed destination. A confirmed Scorch death can use its departure recipe. |
| A permanent changes controller or nearby cards rearrange | Controller changes from continuous effects and visible board changes from card moves | The transferred card crosses the board once. Neighboring cards ease into safe positions. |
| Tap or untap | `TAP_CARD`, `UNTAP_CARD` | Tilt in place. An identical land can split from or rejoin its group within reserved space. |
| Create or lose a token | `CREATE_TOKEN`, `CEASE_CARD` | Appear or fade at the permanent slot. |
| Hidden bookkeeping or no committed change | Internal queues, turn history, private library order, and rejected actions | No animation. Public shuffle and reveal cues are a later milestone. |

Use the same checklist as later milestones add stack decisions, combat, persistent effects, and match flow. Track the Lab scenario and both-seat verification alongside the cue so a new reducer can reuse an existing entry.

## Shared playback rules

- Aim for **100–180 ms** for local feedback, **220–430 ms** for a routine move, and **350–650 ms** for a combat contact or meaningful outcome. Keep longer sequences around **1–1.7 seconds** for signature effects such as Broken Fireball. These are tuning ranges for this game.
- Use the same source and destination anchors for a card flight, target line and impact. Track a card by its instance and zone revision. If an endpoint is offscreen or unavailable, acknowledge the visible destination or apply its final state.
- Give local hover and selection immediate feedback. Start confirmed gameplay cues from the server's accepted state change. Use an explicit public event when a diff cannot explain why something happened, such as an effect being prevented or a creature dying from Scorch.
- Let priority, input and the authoritative board update while motion plays. On fast chains, give focus to the current decision and shorten or group older cues. Keep overlays outside board layout and clear them on resync, seat change or match exit.
- Keep the current rendering stack. Use CSS and Web Animations for card motion and emphasis, Canvas 2D for particles and trails, and optional Web Audio cues. Reduced motion preserves target identification, numbers, state and outcomes using brief highlights.

## Contributor workflow

Add named pieces once, give them descriptions, and expose only the settings someone needs to reuse them. In the Lab, choose the action and condition, pick the pieces, edit timing and palette, scrub to contact, and export validated JSON. Show the matched recipe and its fallback in the preview. Reuse the same scenario in both modes when it can be represented by the live room editor. Most visual edits should be verifiable in Design Preview with the game server stopped.

Keep recipe selection deterministic. Match the public event, cause and destination first, then apply an optional card-specific variation within that event. One recipe owns each departure. The existing flight stays the default graveyard path. Add renderer code when a missing primitive is reusable by more than one recipe or earns its place as a signature effect.

## Definition of done

- Verify sparse and crowded layouts at **1280 × 720** and one shorter wide viewport. Include more than four distinct lands, artifacts and creatures, stacked copies, and a full hand. Check tap and untap stability, hover layering, targeting, and clipping at both seats.
- Compare ordinary and conditional outcomes in the actual room. Check one interrupted sequence, one simultaneous batch, hidden-information boundaries, and reduced motion. A snapshot or seat switch should show the current board cleanly.
- Check that a contributor can tune and replay each new recipe from the guide and Lab. Keep QA scenarios, the chosen recipe name, and timing in the same place as the preview.
