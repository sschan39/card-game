# Match presentation and sync notes

For current layout and source ownership, start in the [illustrated UI design guide](frontend-map.md#match-board).
These notes cover how the match board gets its data, identifies positions, and recovers after a sync gap.

## Motion anchors and persistent state

To add a cue, first look for the change in the before and after `PlayerView`. For example, a life change produces a `number` cue at `seatAnchor('life', id)`. Put that same anchor in the seat component's `data-board-anchor` attribute. Add a case to `playCue` if the cue needs a different visual. Cover the trigger in [board-transitions.test.ts](../tests/client/board-transitions.test.ts) with two player views.

For a card movement, give the source and destination distinct anchors. Hand and battlefield anchors use the card's instance ID and zone revision. The cue pairs visible instances across zones. Ability sources on the stack are references to cards, so only spell cards travel there. Deck draws use the visible hand and deck count. Opponent hand contents stay private.

The board always renders the latest accepted view. The motion hook measures the old and new layouts and draws brief, pointer-transparent effects on top. Several updates in one render produce one visual diff and a bounded list of hits. Snapshots establish a fresh baseline and clear active animations. With reduced motion enabled, targeting lines and counter badges remain visible.

## Add an effect

- **Targeting** uses the legal targets and selected targets in the local draft. One available target gets a dashed guide. Hover or focus previews a target when there are several. A selected link stays solid until the draft closes.
- **Combat and spell hits** use the optional `impacts` field on accepted deltas. [damage-impacts.ts](../apps/server/src/projection/damage-impacts.ts) projects applied damage into visible source and target references. Reciprocal damage produces one clash. An unblocked attacker lunges toward the defending seat. The hit can use the previous layout when a card died in that update.
- **Elemental art** uses the visible source's single card color. To change the look of a red hit, edit `[data-impact="red"]` in the effects stylesheet. Mixed-color, colorless, and private sources use the neutral preset. The [shared color treatments](card-visuals-demo.md#shared-color-treatments) also accent confirmed draws, healing, added counters, stat increases, and destruction.

### Tokens, attachments, and ongoing effects

- Tokens show their type on the card face. Matching tokens share a counted slot. Click the stack to open it or use **Group** to collapse it. Groups open automatically when the player needs an individual card for targeting or combat. Each token keeps its instance ID and zone revision. A collapsed slot supplies an animation anchor for each member.
- Confirmed token entries and exits drive their motion. Entries appear in place. A departing token fades in place when its slot disappears. If the group is still on the board, its count changes and the group pulses.
- A host shows tabs for attachments on its current battlefield incarnation. Hover or focus a tab to inspect the attachment. Separate battlefield endpoints can be exposed when an attachment needs to be targeted. The tabs use the public attachment references already in the player view.
- Scorch, other counters, and marked damage come from current card state. Add a counter label or tone in [permanent-statuses.ts](../apps/game-client/features/match/board/permanent-statuses.ts) and its style in [permanent-status.css](../apps/game-client/styles/permanent-status.css). The card and inspection panel use the same badge description.
- The server currently projects applied stat deltas, keyword grants, and restrictions on attacking or blocking. Inspection includes the duration and, when the exact source is still a public permanent, its name. To expose another effect, add a display shape to [player-view.ts](../packages/protocol/src/views/player-view.ts), map an actual rules application in [permanent-effects.ts](../apps/server/src/projection/permanent-effects.ts), and format it in [permanent-statuses.ts](../apps/game-client/features/match/board/permanent-statuses.ts). The projector shares the board's characteristic evaluation, including immunity and unique-effect rules.
- Persistent visuals are rebuilt from every accepted board view. When a counter, attachment, or ongoing effect ends, its badge or tab disappears. A reconnect restores what is active at that point.

## Library options

| Library | Where it fits |
| --- | --- |
| [Motion](https://motion.dev/docs/react-layout-animations) | React card reflow, spring gestures, and shared-layout transitions. It could replace the card movement renderer when hand drag or layout animation grows. |
| [PixiJS](https://pixijs.com/8.x/guides/components/scene-objects/particle-container) | A transparent 2D canvas for lots of particles, texture effects, and layered spell art. It is the first library to try for a more elaborate effects layer. |
| [Rive](https://rive.app/docs/runtimes/web/web-js) | Art-directed reusable animations such as a shield, portal, or persistent aura. Designers can author the animation and wire its states to the existing UI cues. |
| [Three.js](https://threejs.org/docs/pages/WebGLRenderer.html) | Camera movement, 3D card models, lighting, or a fully rendered table. It adds a scene and a camera to maintain. |

This prototype uses CSS and the browser's Web Animations API. A library can replace `playImpact` while the server projection, targeting, and persistent state stay in their current files.

## Board updates and recovery

```mermaid
flowchart LR
    UI["Match controls"] -->|"playerAction"| Server["Server validates and updates match"]
    Server -->|"Per-seat stateDelta"| Client["Browser checks and applies sequence"]
    Client -->|"Accepted player view"| Board["React board and visual cues"]
    Client -->|"Gap: requestRoomSnapshot"| Server
    Server -->|"Private roomSnapshot"| Client
```

We kept the existing Socket.IO connection because commands, opponent updates, and recovery snapshots can use the same ordered stream and the existing seat authentication. The browser drops duplicate or older deltas. On a gap it pauses gameplay input and requests a fresh snapshot. The response must match the current room and viewer and cover the newest sequence the browser has seen. A timeout exposes Retry. Reconnect also establishes a new baseline. The browser never resends a gameplay command during recovery.

Full snapshots cost more to send than deltas, so they are used for setup and recovery. This approach restores the current board after a gap. For a future effect that must depict every intermediate step, the protocol would need ordered, viewer-filtered presentation events with replay. Two snapshots can only show their net changes.

## Design references

The frontend refactor kept cue derivation, playback, and view components separate, following the ownership split in [Lichess's round view](https://github.com/lichess-org/lila/blob/master/ui/round/src/view/replay.ts) and [Chessground animation](https://github.com/lichess-org/chessground/blob/master/src/anim.ts). The existing CSS and Web Animations approach follows the same separation of rendered content and transition lifecycle as [Mantine Transition](https://github.com/mantinedev/mantine/blob/master/packages/%40mantine/core/src/components/Transition/Transition.tsx). The shared reduced-motion preference follows [Motion’s accessibility guidance](https://motion.dev/docs/react-accessibility).

## Reproduce the board states

Use the [local Scenario Lab](scenario-lab-architecture.md#start-the-local-lab) and the [illustrated tester manual](tester-manual/README.md). The [Fireball demo](card-visuals-demo.md#demo) lists the starting cards and the actions that produce a creature hit and a player hit.

## Table art

The background was created with built-in image generation and saved as a local JPEG. [battle-table.jpg](../apps/game-client/assets/battle-table.jpg)

<details>
<summary>Image prompt</summary>

Generate a single ultra-wide landscape background texture for a high-end fantasy trading card tabletop game interface. Straight-down orthographic view, dark deep charcoal-teal/forest-green aged leather table surface with understated fine-grain detail, a precisely incised understated thin aged antique brass double-line rectangular border and very small angular brass corner filigree around the outer edges, faint broad concentric engraved geometric rings and faint radial compass geometry in the central 45 percent. The leather is nearly black at edges and subdued in center. No objects, no cards, no characters, no UI, no text, no letters, no numbers, no bright glow. Authentic realistic material and engraving, rich yet restrained lighting, extremely low-contrast detail to make pale text and small cards pop when overlaid. Composition extends edge to edge. Wide 16:9 landscape.

</details>
