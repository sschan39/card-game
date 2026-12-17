# UI design guide

Use this guide to find the file that owns a visible part of the game. The rows link to the component that renders it, the stylesheet that controls its appearance, and the config or state owner where one applies.

[Shared design](#shared-design) · [Home and lobby](#home-and-lobby) · [Match board](#match-board) · [Responsive layout](#responsive-layout) · [Cards and inspection](#cards-and-inspection) · [Decisions and history](#decisions-and-history) · [Motion and sound](#motion-and-sound) · [Deck builder](#deck-builder) · [Administration and test rooms](#administration-and-test-rooms) · [Related docs](#related-docs)

## Shared design

| I want to change | Open these files |
| --- | --- |
| Palette, typography, text colors, borders, or shadows across apps | [theme.css](../packages/ui/src/styles/theme.css) defines the ink, brass, parchment and feedback colors, font stacks, radii, and shadows. The [shared stylesheet entry](../packages/ui/src/style.css) orders the shared layers. |
| Workspace links, labels, breadcrumb, or account slot | [WorkspaceHeader.tsx](../packages/ui/src/navigation/WorkspaceHeader.tsx) and [workspace-header.css](../packages/ui/src/styles/workspace-header.css). The [shared navigation config](../packages/ui/src/config/navigation.json) owns labels and link keys. [Built](../apps/server/src/config/navigation.json) and [Vite](../apps/server/src/config/navigation.vite.json) server configs own destinations and instance labels. |
| Shared card frame, face text, or mana pips | [CardSurface.tsx](../packages/ui/src/cards/CardSurface.tsx), [card-surface.css](../packages/ui/src/styles/card-surface.css), [ManaCost.tsx](../packages/ui/src/cards/ManaCost.tsx), and [mana-cost.css](../packages/ui/src/styles/mana-cost.css). [CardBack.tsx](../packages/ui/src/cards/CardBack.tsx) and [card-back.css](../packages/ui/src/styles/card-back.css) own the hidden face. |
| Shared confirmations and feedback | [ConfirmDialog.tsx](../packages/ui/src/feedback/ConfirmDialog.tsx), [Toast.tsx](../packages/ui/src/feedback/Toast.tsx), and [toast.css](../packages/ui/src/styles/toast.css). Check the calling app for placement and page-specific dialog styles. |

Each app has a CSS import index that shows its cascade order. Start with the [game client](../apps/game-client/style.css), [deck builder](../apps/deck-builder/style.css), or [admin app](../apps/admin/style.css). Change shared UI for visuals that should move together across apps. Use feature CSS when only one view needs a change.

## Home and lobby

| Home | Signed-out lobby |
| --- | --- |
| ![Home hero with workspace navigation, Sign in, and Decks](screenshots/ui-guide/home.jpg) | ![Play lobby with room controls and sign-in gate](screenshots/ui-guide/lobby.jpg) |

| Visible area | Component | Design and behavior |
| --- | --- | --- |
| Home hero, shortcuts, owned decks and Resume | [Home.tsx](../apps/game-client/features/home/Home.tsx) | [home.css](../apps/game-client/styles/home.css) owns the [home artwork](../apps/game-client/assets/home-hero.webp) and saved-deck rows. [pregame.css](../apps/game-client/styles/pregame.css) owns the shared page grid, panel, and primary action. [App.tsx](../apps/game-client/App.tsx) chooses Home, lobby, or match and checks whether the current room can resume. |
| Lobby room creation, join, readiness and deck selection | [StartScreen.tsx](../apps/game-client/features/lobby/StartScreen.tsx) and [LobbyDeckPicker.tsx](../apps/game-client/features/lobby/LobbyDeckPicker.tsx) | [lobby.css](../apps/game-client/styles/lobby.css) owns the [play artwork](../apps/game-client/assets/play-hero.webp) and room form. See [deck picker CSS](../apps/game-client/features/lobby/lobby-deck-picker.css), and [lobby loading styles](../apps/game-client/styles/lobby-loading.css). [lobby-readiness.ts](../apps/game-client/features/lobby/lobby-readiness.ts) owns readiness labels and gates. |
| Player sign-in and account menu | [AccountControls.tsx](../apps/game-client/features/account/AccountControls.tsx) | [account.css](../apps/game-client/styles/account.css). The account surfaces in the builder and admin have their own wrappers. |
| Opening rock-paper-scissors | [OpeningRound.tsx](../apps/game-client/features/lobby/OpeningRound.tsx), mounted from [Battlefield.tsx](../apps/game-client/features/match/board/Battlefield.tsx) | [battlefield.css](../apps/game-client/styles/battlefield.css). [RPS smoke checklist](smoke-test-rps.md) covers the opening flow. |

[Signed-in lobby with a selected deck and room actions](screenshots/ui-guide/lobby-ready.jpg). The lobby surfaces sign-in, deck setup, or recovery as the next step. Room creation and code entry appear when there is a selected deck and the account is free to set up a room.

The [navigation and session architecture](navigation-session-architecture.md) explains route and resume behavior. The [pregame UX audit](pregame-ux-audit-2026-11-18.md) records the earlier audit.

## Match board

Run `npm run ui:lab` and open **Design Preview** to edit and preview the match UI with local sample data. **Play Both Seats** in the same Lab opens real Test Rooms when the Lab server is running. See the [Lab guide](match-animation-guide.md#open-the-ui-lab) for the board controls, recipe editor, and server connection.

[card-interaction.css](../apps/game-client/styles/card-interaction.css) owns the match card edge palette and proportional title sizes. The shared title multiplier lives in [match-layout.css](../apps/game-client/styles/match-layout.css).

![Annotated player view showing both life totals, creatures, the land lane, hand, spell stack, and phase dock](screenshots/ui-guide/battlefield-annotated.jpg)

The callouts use the same names as the source map below. Creatures face the center, with lands on the left and other permanents on the right of each back row. Watch the stack's target highlight when reviewing a pending effect.

[Unannotated battlefield](screenshots/showcase/battlefield.jpg) · [Combat and Fireball clip](../README.md#a-match-in-play)

| Where to look in the screenshot | Structure | Size and appearance |
| --- | --- | --- |
| Whole table, Live/Retry status and result | [GameScreen.tsx](../apps/game-client/features/match/GameScreen.tsx) | [match-layout.css](../apps/game-client/styles/match-layout.css) owns board lanes and the [table background](../apps/game-client/assets/battle-table.webp). [match-result.css](../apps/game-client/styles/match-result.css) owns the end-of-match overlay. |
| Land lane, creatures, and other permanents | [Battlefield.tsx](../apps/game-client/features/match/board/Battlefield.tsx) and [PermanentHalf.tsx](../apps/game-client/features/match/board/PermanentHalf.tsx) | [battlefield.css](../apps/game-client/styles/battlefield.css) owns placement and tapped tilt. [density.ts](../apps/game-client/features/match/board/layout/density.ts) fits each wide lane to its measured space. |
| Opponent and player life totals, decks, graveyards, and available mana | [OpponentInfo.tsx](../apps/game-client/features/match/board/OpponentInfo.tsx), [PlayerInfo.tsx](../apps/game-client/features/match/board/PlayerInfo.tsx), and [SeatPiles.tsx](../apps/game-client/features/match/cards/SeatPiles.tsx) | [seats.css](../apps/game-client/styles/seats.css) places seat details, card piles, and mana. [battlefield.css](../apps/game-client/styles/battlefield.css) styles the open pile viewer. |
| Hand | [Hand.tsx](../apps/game-client/features/match/board/Hand.tsx) | [hand.css](../apps/game-client/styles/hand.css) owns overlap, fan, scroll and hover lift. The hand's width and reserved vertical space come from the board variables in [match-layout.css](../apps/game-client/styles/match-layout.css). |
| Center turn marker and right-side phase dock | [Battlefield.tsx](../apps/game-client/features/match/board/Battlefield.tsx) renders the turn marker. [GameScreen.tsx](../apps/game-client/features/match/GameScreen.tsx) places [PhaseBar.tsx](../apps/game-client/features/match/decisions/PhaseBar.tsx). | [battlefield.css](../apps/game-client/styles/battlefield.css) styles the center line. [phase-controls.css](../apps/game-client/styles/phase-controls.css) styles the phase strip and button. [match-layout.css](../apps/game-client/styles/match-layout.css) owns the grid position. |

### Responsive layout

![390 by 844 match showing the simplified hand and the phase control beside it](screenshots/ui-guide/battlefield-narrow.jpg)

For desktop board proportions, start in [match-layout.css](../apps/game-client/styles/match-layout.css) and [battlefield.css](../apps/game-client/styles/battlefield.css). `--board-side` sets the width of the outside columns. The player's deck and graveyard fill the lower-left column beside the hand. Their width in [seats.css](../apps/game-client/styles/seats.css) fits both that column and the height available below the lands. `fitBoardLane` keeps one row while distinct stacks fit, then wraps that lane into two. The land lane budgets for tapped and untapped copies together so a split keeps the same face size. In [hand.css](../apps/game-client/styles/hand.css), the idle fan shows about 70% of a card and a hovered or focused card rises in front of the player portrait.

The board uses bounded sizes through `clamp()`, container-width units, and dynamic viewport-height units. At a **44rem match container**, [responsive.css](../apps/game-client/styles/responsive.css) overrides those variables, unfolds the hand, relocates the stack and log rail, and positions the phase button beside the hand. The same file has separate short-viewport rules and the Home/lobby single-column rule. The [builder](../apps/deck-builder/styles/responsive.css) and [admin](../apps/admin/styles/responsive.css) own their respective breakpoints.

When adjusting the layout, compare sparse and crowded positions in a wide and short window. Check that rows stay separate as a stacked land taps, the hand rises above the portrait, and the phase button stays reachable. [Board rendering tests](../tests/client/board-render.test.ts), [density tests](../tests/client/board-density.test.ts), and [grouping tests](../tests/client/board-grouping.test.ts) cover the structure and sizing.

### Cards and inspection

| I want to change | Open these files |
| --- | --- |
| Card art, crop, framing, title, or printed face | [CardSurface.tsx](../packages/ui/src/cards/CardSurface.tsx) and [card-surface.css](../packages/ui/src/styles/card-surface.css) own shared portrait and battlefield faces. Artwork is resolved by stable definition ID in [card-art.ts](../packages/ui/src/cards/card-art.ts), with the files and provenance in the [art directory](../packages/ui/src/assets/card-art) and [manifest](../packages/ui/src/assets/card-art/manifest.json). |
| Default card back | Set `--card-back-art: url(...)` on `:root` in [card-back.css](../packages/ui/src/styles/card-back.css) using portrait artwork. The library, hidden hand, and anonymous draw use the same `.card-back` style. Replay **Routine moves → Draw two → Opponent** in the Lab to check all three. |
| Printed rules text or its match display | Edit the relevant definition in [catalog cards](../apps/server/src/catalog/cards) for the data. [CardDetail.tsx](../packages/ui/src/cards/CardDetail.tsx) and [card-detail.css](../packages/ui/src/styles/card-detail.css) own the shared detail view. [MatchCardFace.tsx](../apps/game-client/features/match/cards/MatchCardFace.tsx) owns match preview and inspection on hover, focus, hold, and the inspection key **I**. [match-rail.css](../apps/game-client/styles/match-rail.css) positions the match preview. |
| Which battlefield copies stack, the count badge, or the picker | [grouping.ts](../apps/game-client/features/match/board/layout/grouping.ts), [PermanentHalf.tsx](../apps/game-client/features/match/board/PermanentHalf.tsx), [PermanentStackPicker.tsx](../apps/game-client/features/match/board/PermanentStackPicker.tsx), and [battlefield.css](../apps/game-client/styles/battlefield.css). [CardStackDepth.tsx](../apps/game-client/features/match/cards/CardStackDepth.tsx) and [card-stack-depth.css](../apps/game-client/styles/card-stack-depth.css) draw the decorative card edges. |
| Counters, damage marks, attachment tabs, or ongoing effects | [CardComponent.tsx](../apps/game-client/features/match/cards/CardComponent.tsx) places status attributes on the battlefield face. [permanent-status.css](../apps/game-client/styles/permanent-status.css) styles the separate accents. [permanent-statuses.ts](../apps/game-client/features/match/board/permanent-statuses.ts) describes effects for inspection, and [PermanentHalf.tsx](../apps/game-client/features/match/board/PermanentHalf.tsx) renders attachment tabs. [permanent-effects.ts](../apps/server/src/projection/permanent-effects.ts) owns which applied effect details reach the browser. |
| Browse a graveyard, public reveals, or an offered library selection | [Graveyards.tsx](../apps/game-client/features/match/cards/Graveyards.tsx), [CardTray.tsx](../apps/game-client/features/match/cards/CardTray.tsx), [CardObservations.tsx](../apps/game-client/features/match/cards/CardObservations.tsx), and [battlefield.css](../apps/game-client/styles/battlefield.css) for the current tray layout. [Card zone browser QA](reports/CARD_ZONE_QA.md) shows both seat views and narrow selection examples. |

The game's card click, context menu, and keyboard behavior are in [CardComponent.tsx](../apps/game-client/features/match/cards/CardComponent.tsx) and [ContextMenu.tsx](../apps/game-client/features/match/decisions/ContextMenu.tsx). [card-interaction.css](../apps/game-client/styles/card-interaction.css) owns match-specific interaction and emphasis. See [card frames and effect examples](card-visuals-demo.md) for a closer look at faces and pile depth.

### Decisions and history

| Selected spell target | Spell on the stack |
| --- | --- |
| ![Selected Fireball target, connection line, and confirmation buttons](screenshots/ui-guide/spell-targeting.jpg) | ![Fireball on the right-hand stack with Pass response beneath it](screenshots/ui-guide/spell-stack.jpg) |

The targeting capture shows the caster. The stack capture shows the defending seat after priority passes to it.

The current choice leads with a gold action. Eligible cards keep a steady edge, and selected participants get a stronger outline or link. During a declaration or targeting, unrelated playable cards get less emphasis. The collapsed Log and priority settings stay subdued until opened. The same action treatment is used for the phase dock, target confirmation, and choices with a Confirm button. [phase-controls.css](../apps/game-client/styles/phase-controls.css) · [hand.css](../apps/game-client/styles/hand.css) · [card-interaction.css](../apps/game-client/styles/card-interaction.css) · [match-decisions.css](../apps/game-client/styles/match-decisions.css)

| I want to change | Open these files |
| --- | --- |
| Phase labels, Pass button, or priority settings | [PhaseBar.tsx](../apps/game-client/features/match/decisions/PhaseBar.tsx), [RoomControls.tsx](../apps/game-client/features/match/decisions/RoomControls.tsx), [AutoPassControl.tsx](../apps/game-client/features/match/decisions/AutoPassControl.tsx), and [phase-controls.css](../apps/game-client/styles/phase-controls.css). See [automatic priority](auto-pass-controls.md) for what Auto, Full Control, and Pass for this turn submit. |
| Target markers, selection line, and confirmation | [TargetSelector.tsx](../apps/game-client/features/match/decisions/TargetSelector.tsx) and [targeting.ts](../apps/game-client/features/match/decisions/targeting.ts) own the local targeting draft. [TargetingLines.tsx](../apps/game-client/features/match/decisions/TargetingLines.tsx) and [targeting-lines.css](../apps/game-client/styles/targeting-lines.css) draw links. [match-decisions.css](../apps/game-client/styles/match-decisions.css) styles the prompt. [Server target groups](../apps/server/src/projection/target-groups.ts) carry the legal candidates. |
| Modes, costs, required decisions, or the waiting prompt | [ChoicePanel.tsx](../apps/game-client/features/match/decisions/ChoicePanel.tsx), [match-decisions.css](../apps/game-client/styles/match-decisions.css), and [server choice projection](../apps/server/src/projection/choice-view.ts). [useGameActions.ts](../apps/game-client/hooks/useGameActions.ts) submits the chosen action. |
| Declare attackers, choose blockers, or assign damage | [CombatDisplay.tsx](../apps/game-client/features/match/decisions/CombatDisplay.tsx), [RoomControls.tsx](../apps/game-client/features/match/decisions/RoomControls.tsx), [combatSelection.ts](../apps/game-client/store/combatSelection.ts), and [match-decisions.css](../apps/game-client/styles/match-decisions.css). [Combat engine](combat-engine.md) covers rule flow. |
| Stack cards or Log drawer | [StackDisplay.tsx](../apps/game-client/features/match/history/StackDisplay.tsx) uses projected spell and ability descriptions. Hover or focus a card to see its target. Click to bring it forward, or open the stack heading to inspect all entries. [stack.css](../apps/game-client/styles/stack.css) owns the fan and [match-rail.css](../apps/game-client/styles/match-rail.css) owns the dock. [LogDrawer.tsx](../apps/game-client/features/match/history/LogDrawer.tsx) and [game-log-entry.ts](../apps/game-client/features/match/history/game-log-entry.ts) own the match log. |

![Declare Attackers with an attacker selected and the Attack with 1 button in the phase dock](screenshots/ui-guide/combat-declaration.jpg)

### Motion and sound

![Fireball resolution in four captured frames, from the stack to a hit at the defending life total](screenshots/ui-guide/fireball.gif)

[Static impact screenshot](screenshots/card-visuals/fireball-player.jpg) · [Six-color examples and setup](card-visuals-demo.md)

Start with the [match animation guide](match-animation-guide.md) to find existing pieces, combine them, and assign them in [animations.json](../apps/game-client/config/animations.json).

| Edit | Owner |
| --- | --- |
| Hover, focus, badges, or a local panel transition | Start in the feature stylesheet. Page entrance uses [page-transition.tsx](../packages/ui/src/motion/page-transition.tsx) and [page-motion.css](../packages/ui/src/styles/page-motion.css). |
| Detect a draw, card move, token appearance, or state pulse | [board-transitions.ts](../apps/game-client/features/match/motion/board-transitions.ts) compares accepted player views. [card-motion.ts](../apps/game-client/features/match/motion/card-motion.ts) plays the cue. [board-motion.css](../apps/game-client/styles/board-motion.css) styles movement overlays. |
| Fireball travel, hit burst, or combat contact | [damage-impacts.ts](../apps/server/src/projection/damage-impacts.ts) projects applied public damage. [impact-motion.ts](../apps/game-client/features/match/motion/impact-motion.ts) plays it and [board-impact.css](../apps/game-client/styles/board-impact.css) owns the palette and damage shapes. |
| Draw, heal, counter, buff, and destruction accents | [effect-visuals.ts](../apps/server/src/projection/effect-visuals.ts) projects confirmed effects from visible single-color sources. [animations.json](../apps/game-client/config/animations.json) picks the marks and their keyframes. [effect-motion.ts](../apps/game-client/features/match/motion/effects/effect-motion.ts) plays them and [effect-marks.css](../apps/game-client/styles/effect-marks.css) owns their shapes. |
| Timing, visual anchors, cleanup, or sound | [animations.json](../apps/game-client/config/animations.json) owns motion durations and sound settings. [board-anchors.ts](../apps/game-client/features/match/motion/board-anchors.ts) measures cards, life totals, and piles. [useBoardMotion.ts](../apps/game-client/features/match/motion/useBoardMotion.ts) coordinates playback and reset. [animate-overlay.ts](../apps/game-client/features/match/motion/animate-overlay.ts) removes finished or canceled overlays. [useMatchAudio.ts](../apps/game-client/features/match/audio/useMatchAudio.ts) owns the sound toggle and playback. |

The match renders the latest accepted seat view first. [SyncService](../apps/server/src/rooms/sync-service.ts) attaches confirmed public cues to the [view delta](../packages/protocol/src/deltas/view-delta.ts). [gameStore.ts](../apps/game-client/store/gameStore.ts) takes the accepted update and the motion hook measures the rendered board. Keep transient effects pointer-transparent and leave priority and commands independent of animation. Give each cue a static equivalent through the board state, a status badge, or the log. Use the [shared reduced-motion preference](../packages/ui/src/motion/reduced-motion.ts) for JavaScript and the media query for CSS. [Board motion tests](../tests/client/board-motion.test.ts), [transition tests](../tests/client/board-transitions.test.ts), and [server effect tests](../tests/server/effect-visuals.test.ts) cover the trigger and playback boundaries.

## Deck builder

| Deck library | Deck editor |
| --- | --- |
| ![Deck library with saved decks, filters, and the selected deck](screenshots/ui-guide/deck-library.jpg) | ![Deck editor with catalog filters, card tiles and the draft summary](screenshots/ui-guide/deck-editor.jpg) |

The draft stays visible beside the catalog on desktop. On narrow screens, **Browse cards** and **Deck list** jump between the two sections. Each card tile shows one rules excerpt and opens the full inspector from the card face. [Narrow deck editor](screenshots/ui-guide/deck-editor-narrow.jpg)

| Visible area | Component | Design and behavior |
| --- | --- | --- |
| Deck library, tiles, deck count, and library actions | [DeckLibrary.tsx](../apps/deck-builder/features/library/DeckLibrary.tsx) | [library.css](../apps/deck-builder/styles/library.css) and [page-header.css](../apps/deck-builder/styles/page-header.css). The latter loads the [deck header image](../apps/deck-builder/assets/deck-header.webp). |
| Catalog search, filters, grid and Add buttons | [CardCatalog.tsx](../apps/deck-builder/features/editor/CardCatalog.tsx) and shared [BuilderControls.tsx](../packages/ui/src/builder/BuilderControls.tsx) | [catalog.css](../apps/deck-builder/styles/catalog.css) owns grid appearance. Shared faces come from [CardSurface.tsx](../packages/ui/src/cards/CardSurface.tsx). |
| Draft, deck rows, validation, save and import/export | [App.tsx](../apps/deck-builder/App.tsx), [DeckPreview.tsx](../apps/deck-builder/features/editor/DeckPreview.tsx), and [DeckTransfer.tsx](../apps/deck-builder/features/transfer/DeckTransfer.tsx) | [workbench.css](../apps/deck-builder/styles/workbench.css), [deck-editor.css](../apps/deck-builder/styles/deck-editor.css), and [deck-validation-and-list.css](../apps/deck-builder/styles/deck-validation-and-list.css). [model.ts](../apps/deck-builder/model.ts) owns draft transformations. [ui.json](../apps/deck-builder/config/ui.json) owns list size and import limits. |
| Sign-in, handoff to Play, and draft recovery | [AccountMenu.tsx](../apps/deck-builder/features/account/AccountMenu.tsx), [handoff.ts](../apps/deck-builder/handoff.ts), and [storage.ts](../apps/deck-builder/storage.ts) | [account.css](../apps/deck-builder/styles/account.css) for the menu. [Deck builder architecture](deck-builder-architecture.md) explains storage and live play handoff. |

## Administration and test rooms

| Scenario Builder | Live board editor |
| --- | --- |
| ![Scenario Builder with the scenario selection tools and starting setup form](screenshots/ui-guide/scenario-builder.jpg) | ![Paused match showing board edit controls for the current test position](screenshots/ui-guide/board-editor.jpg) |

| I want to change | Open these files |
| --- | --- |
| Admin sidebar, sign-in, and route labels | [Admin App.tsx](../apps/admin/App.tsx), [router.ts](../apps/admin/router.ts), and [SignIn.tsx](../apps/admin/pages/SignIn.tsx). [shell.css](../apps/admin/styles/shell.css) and [sign-in.css](../apps/admin/styles/sign-in.css) own their appearance. |
| Operational rooms, logs, accounts, or settings | [Rooms.tsx](../apps/admin/pages/Rooms.tsx), [Logs.tsx](../apps/admin/pages/Logs.tsx), [Accounts.tsx](../apps/admin/pages/Accounts.tsx), and [Configuration.tsx](../apps/admin/pages/Configuration.tsx). Start with [AdminControls.tsx](../apps/admin/components/AdminControls.tsx), [page-controls.css](../apps/admin/styles/page-controls.css), [room-inspector.css](../apps/admin/styles/room-inspector.css), and [settings.css](../apps/admin/styles/settings.css). [ui.json](../apps/admin/config/ui.json) owns page size and polling interval. |
| Scenario draft form and admin Test Rooms | [Scenarios.tsx](../apps/admin/pages/Scenarios.tsx) and [scenario-workbench.css](../apps/admin/styles/scenario-workbench.css). Shared catalog controls are in [BuilderControls.tsx](../packages/ui/src/builder/BuilderControls.tsx). |
| Player-side Test Rooms, control both seats, or Edit board | [OperatorTestRooms.tsx](../apps/game-client/features/playtest/OperatorTestRooms.tsx), [PlaytestScreen.tsx](../apps/game-client/features/playtest/PlaytestScreen.tsx), [Editor.tsx](../apps/game-client/features/playtest/Editor.tsx), and [playtest.css](../apps/game-client/features/playtest/playtest.css). The playtest wrapper mounts the same [GameScreen.tsx](../apps/game-client/features/match/GameScreen.tsx). |

[Admin architecture](admin-architecture.md) explains operations and access. [Scenario Lab setup](scenario-lab-architecture.md) and the [illustrated tester manual](tester-manual/README.md) show how to run the lab and reproduce a specific state.

## Related docs

| Read this | When you need |
| --- | --- |
| [Match presentation and sync notes](game-ui-poc.md) | Board anchors, persistent effects, recovery behavior, early rendering tradeoffs, and table art provenance. |
| [Card frames and effects demo](card-visuals-demo.md) | Fireball setup, stacked cards, the six effect treatments, and card art provenance. |
| [Card zone browser QA](reports/CARD_ZONE_QA.md) and [historical motion QA](test-room-motion-browser-qa.md) | Evidence from earlier browser passes. Use the dates on the reports when comparing their captures with this guide. |
| [Deck builder architecture](deck-builder-architecture.md), [admin architecture](admin-architecture.md), and [navigation and sessions](navigation-session-architecture.md) | Data contracts, routes, permissions, and persistence behind each workspace. |
| [Concept map](MAP.md) and [architecture reference](../ARCHITECTURE.md) | Engine, transport, and projection ownership beyond the UI. |

## Refresh the guide

The live captures in [ui-guide](screenshots/ui-guide) use local demo data. The battlefield and effects use the [six-color Scenario Lab setup](card-visuals-demo.md#shared-color-treatments). Desktop captures start at 1280 × 720 and the narrow match is 390 × 844. The README clip and annotated board crop to the play surface. The clip adds captions below the board, and the still image adds callouts to the captured screen. The Fireball GIF is a short sequence of real frames. It illustrates the order of the visual beats. Use the config for actual durations.

When a visible screen changes, update its source row and recapture the affected view. Use the [local lab setup](scenario-lab-architecture.md#start-the-local-lab) for match screenshots, normal game actions for resolution, and an anonymous or synthetic local account for public UI captures. For a short effect, capture the setup, one frame in flight or at contact, and the resolved state. Verify focus, narrow layout, and reduced motion where those behaviors are involved.
