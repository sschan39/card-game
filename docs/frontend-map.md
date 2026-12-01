# Frontend map and animation plan

The player, deck builder, and admin are separate React apps. Start with the feature that owns the screen, then follow its imports for state, transport, or shared controls. Each app has one `style.css` entry point that lists its feature styles in cascade order.

| To change | Start here | Styles |
| --- | --- | --- |
| Player home, lobby, or sign-in | [Home](../apps/game-client/features/home/Home.tsx), [StartScreen](../apps/game-client/features/lobby/StartScreen.tsx), [AccountControls](../apps/game-client/features/account/AccountControls.tsx) | [Player stylesheet index](../apps/game-client/style.css) |
| Match shell, connection status, or result | [GameScreen](../apps/game-client/features/match/GameScreen.tsx) | [Match layout](../apps/game-client/styles/match-layout.css), [result](../apps/game-client/styles/match-result.css) |
| Hand, seats, battlefield, attachments, or counters | [Board](../apps/game-client/features/match/board), [match cards and graveyards](../apps/game-client/features/match/cards) | [Hand](../apps/game-client/styles/hand.css), [seats](../apps/game-client/styles/seats.css), [battlefield](../apps/game-client/styles/battlefield.css), [permanent status](../apps/game-client/styles/permanent-status.css) |
| Priority, choices, targeting, or combat controls | [Match decisions](../apps/game-client/features/match/decisions) | [Phase controls](../apps/game-client/styles/phase-controls.css), [match decisions](../apps/game-client/styles/match-decisions.css), [targeting lines](../apps/game-client/styles/targeting-lines.css) |
| Stack, logs, or playtest controls | [Match history](../apps/game-client/features/match/history), [Playtest](../apps/game-client/features/playtest) | [Stack](../apps/game-client/styles/stack.css), [match rail](../apps/game-client/styles/match-rail.css), [playtest](../apps/game-client/features/playtest/playtest.css) |
| Deck library, catalog, validation, or text transfer | [Builder features](../apps/deck-builder/features), [draft and route coordination](../apps/deck-builder/App.tsx) | [Builder stylesheet index](../apps/deck-builder/style.css) |
| Admin sign-in, accounts, configuration, logs, rooms, or Scenario Builder | [Admin pages](../apps/admin/pages), [common admin controls](../apps/admin/components/AdminControls.tsx) | [Admin stylesheet index](../apps/admin/style.css) |
| Shared card art and face, navigation, builder controls, or feedback | [Shared UI public exports](../packages/ui/src/index.ts) | [Shared stylesheet index](../packages/ui/src/style.css) |

Match rendering takes projected player state from the client store. Match commands still use the existing action hooks and transport. Keep components that depend on match state in the player app. Shared UI takes display data and callbacks so the same component can serve multiple workspaces.

## How to add motion

See the [card visuals demo](card-visuals-demo.md) for the fire effect, stack depth, and a Scenario Lab setup.

| Change | Where it belongs |
| --- | --- |
| Hover, focus, a local reveal, or panel visibility | Use a CSS transition or keyframe in the feature stylesheet. Include a reduced-motion rule and preserve a visible focus or selected state. |
| Page loading or route changes | Reuse [page transitions](../packages/ui/src/motion/page-transition.tsx) and the [shared entrance styles](../packages/ui/src/styles/page-motion.css). |
| Confirmed movement, damage, or a new visual cue | Derive the cue from the projected before and after views or a confirmed impact in [board-transitions.ts](../apps/game-client/features/match/motion/board-transitions.ts). Add a cue test in [board-transitions.test.ts](../tests/client/board-transitions.test.ts). |
| Playing a board cue | Measure the card or zone with [board anchors](../apps/game-client/features/match/motion/board-anchors.ts). Reuse [card playback](../apps/game-client/features/match/motion/card-motion.ts), [impact playback](../apps/game-client/features/match/motion/impact-motion.ts), or the [overlay animation helper](../apps/game-client/features/match/motion/animate-overlay.ts). Put timings in [player UI config](../apps/game-client/config/ui.json). |
| Board animation lifetime | [useBoardMotion](../apps/game-client/features/match/motion/useBoardMotion.ts) captures the old anchors, plays against the committed board, and cancels on resync, reduced-motion changes, or unmount. The overlay helper removes temporary visuals on finish or cancel. |

Keep the authoritative board visible and usable while animations play. The board coordinator waits for the next render to measure positions and leaves game commands, priority, and sync independent of playback. Preserve public-versus-private information in visual cues, especially when animating draws and reveals.

For future work, reuse the existing flight effect for public reveal and return-to-zone motion when both anchors exist. Reuse the status pulse for confirmed status changes and the impact renderer for new damage treatments. Use the shared [reduced-motion preference](../packages/ui/src/motion/reduced-motion.ts) for JavaScript effects and the media query for CSS. Give each effect a static equivalent, such as the updated card state, a visible badge, or a log entry. Check desktop and narrow layouts and make sure resync and cancellation leave the board clean.

## References and decisions

- Lichess groups game-round views separately from Chessground’s board animation. We followed that ownership split by keeping match components beside pure cue derivation and dedicated playback code. Our board needs zone and card anchors, so its sequencing stays specific to this game. [Lichess round view](https://github.com/lichess-org/lila/blob/master/ui/round/src/view/replay.ts) · [Chessground animation](https://github.com/lichess-org/chessground/blob/master/src/anim.ts)
- Mantine’s transition component separates timing and lifecycle from rendered content. We use the same separation with shared page transitions, feature CSS, and one small Web Animations helper. CSS handles state changes where the browser owns layout, and measured trajectories use the existing Web Animations API. This fits the current app without adding a runtime dependency. [Mantine Transition source](https://github.com/mantinedev/mantine/blob/master/packages/%40mantine/core/src/components/Transition/Transition.tsx)
- Motion’s accessibility guidance makes reduced motion a shared preference while leaving individual effects responsible for their fallback. We use that approach for page, scroll, and match effects. [Motion accessibility guide](https://motion.dev/docs/react-accessibility)

The refactor moved components and their helpers into named features, split all four large stylesheets into ordered sections, extracted builder and admin views, and separated reusable animation playback from cue detection. The CSS entries keep the same rule order and asset paths resolve to the same files.

## Verification

Type checking and all production builds passed. The final full test run passed
4,382 tests across 268 files. In the local demo, a card flew from hand to board,
landed, and left no temporary animation element behind. The lobby fit a
390-pixel viewport, the deck builder filtered its catalog, and the admin
sign-in loaded with its layout styles.
