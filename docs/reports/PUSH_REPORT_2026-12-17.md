# Push report for December 17, 2026

This update advances `sschan39/card-game` on `origin/main` from `83e1d9a9`. The six code and documentation commits below are listed in push order. A final documentation commit adds this report.

## Changes by commit

| Commit | Changes |
| --- | --- |
| [`4f5a408c`](https://github.com/sschan39/card-game/commit/4f5a408cd03da22475833f39815f7bfd7b1edafc) | Isolates engine and integration tests from the live catalog using fixture cards and tokens. Expands per-card assertions for lands, tokens, spells, equipment, triggers, and other effects. Updates the card behavior audit and testing guide. |
| [`a603b8c0`](https://github.com/sschan39/card-game/commit/a603b8c07ec8041bfd65d1e1e949d5a0aadf0b20) | Plans automatic payment from eligible untapped sources, checks whether a complete cast or ability can be paid for, and shows when no legal choice can complete it. Auto-pass considers playable actions without treating a standalone mana activation as a reason to wait. |
| [`d295e50e`](https://github.com/sschan39/card-game/commit/d295e50e421cfff5c9513b695019ac369869829f) | Updates client and real-room assertions for payment acknowledgements, unaffordable casts, and target selection. Covers clearing selection after acceptance and preserving it after rejection. |
| [`40b625ab`](https://github.com/sschan39/card-game/commit/40b625ab1a5ff04f1307d778478b85fc7a36bb13) | Automatically resolves combat damage when there is a single legal recipient and preserves prompts for genuine damage splits. Filters illegal damage recipients and guides the player through blocker assignment. Updates engine, client, and live-routing coverage. |
| [`252a55d8`](https://github.com/sschan39/card-game/commit/252a55d81d09bee73f324387b6ff2f24675d7ea8) | Rearranges the match HUD, hand, phase controls, and decision prompts. Fixes click layering around the board. Adds structured match history for turns, spells, resolutions, reveals, combat, and life changes, with bounded session history. |
| [`1075cf7c`](https://github.com/sschan39/card-game/commit/1075cf7c86885f6cf20b0d5da38d77b83fa040ae) | Adds reusable animation emphasis for resolution, counters, lost targets, prevention, and attachment transfers. Gives overlapping statuses their own persistent accents. Improves exact targeting and adds a stack comparison cue with step-by-step playback. Fixes phone clipping and adds portrait, landscape, and single-screen landscape previews in Design Preview. Updates frontend and animation guides and extends client regression tests. |

## Verification

- Confirmed `origin/main` was at `83e1d9a9` before this update. `git diff --check` passed.
- The card catalog check, client type check, and client build passed. The build emitted a bundle-size warning.
- All 3,617 client, engine, and per-card tests passed across 208 files.
- Three real-socket integration checks passed for selected mana payment, multi-blocker damage after reconnect, and ordinary commands from assigned Test Lab seats. The broader socket run was stopped in favor of these focused checks.
- Checked the phone layout in the browser at 320 × 568, 390 × 844, and 844 × 390, with a desktop check at 1280 × 720.
- Checked the Lab's single-screen landscape study at 844 × 390 and 740 × 360. The crowded board, stack, hand, and turn controls fit without page scrolling. Long card names can truncate on crowded boards, with full names and rules available in card inspection. The study runs in the Lab. The match uses the responsive layout with vertical scrolling when needed.

## Local work kept out of this push

The paused card-art edits and drafts remain in the workspace. Local Scenario Lab logs and verification configurations also remain local.

## File changes by commit

Each list is the Git change inventory for that commit. This report itself is added by the final documentation commit.

<details>
<summary>4f5a408c Isolate engine and integration fixtures and strengthen per-card behavior tests</summary>

```text
M	docs/card-testing-ui-verification.md
M	docs/per-card-testing.md
A	docs/reports/CARD_BEHAVIOR_AUDIT.md
A	tests/card-cases/ancient-weapon-battlefield.ts
M	tests/card-cases/andu-gittes.ts
M	tests/card-cases/angel-empress-butterfly.ts
A	tests/card-cases/angel-holy-land.ts
A	tests/card-cases/aurora-northland.ts
M	tests/card-cases/awakened-blood-mountain.ts
A	tests/card-cases/beast-holy-land.ts
A	tests/card-cases/blazing-dragon-habitat.ts
A	tests/card-cases/blazing-wind-river.ts
M	tests/card-cases/broken-fireball.ts
M	tests/card-cases/death-assembly.ts
A	tests/card-cases/demon-flame-abyss.ts
A	tests/card-cases/divine-wind-torii.ts
A	tests/card-cases/empire-servant.ts
M	tests/card-cases/far-north-crown.ts
A	tests/card-cases/far-north-graveyard.ts
M	tests/card-cases/flame-fangs.ts
M	tests/card-cases/flame-mercenary.ts
M	tests/card-cases/frost-messenger.ts
M	tests/card-cases/frost-soul.ts
M	tests/card-cases/frostmoon-gatekeeper.ts
A	tests/card-cases/frozen-snowball.ts
A	tests/card-cases/great-wave-thunder-array.ts
M	tests/card-cases/heavenly-divine-city.ts
M	tests/card-cases/heavenly-gatekeeper.ts
M	tests/card-cases/hera-phantom-spell.ts
M	tests/card-cases/ice-dragon-staff.ts
M	tests/card-cases/icewind-guardian.ts
A	tests/card-cases/land-red.ts
A	tests/card-cases/musketeer-infantry.ts
A	tests/card-cases/nether-ancient-land.ts
M	tests/card-cases/northern-guide-lysandria.ts
M	tests/card-cases/phantasm-altar.ts
M	tests/card-cases/phantom-captain.ts
M	tests/card-cases/phantom-demon-hera-nia.ts
M	tests/card-cases/phantom-dreamer.ts
M	tests/card-cases/phantom-ghostfire-scythe.ts
M	tests/card-cases/phantom-puppet-factory.ts
M	tests/card-cases/phantom-sea-corporal.ts
M	tests/card-cases/phantom-sea-gotu.ts
A	tests/card-cases/phantom-underworld.ts
A	tests/card-cases/sea-city-noble.ts
A	tests/card-cases/sea-domain.ts
M	tests/card-cases/sea-god-caller-haya.ts
M	tests/card-cases/shifting-sea-lokinia.ts
A	tests/card-cases/sky-hound.ts
M	tests/card-cases/swift-spirit-envoy.ts
M	tests/card-cases/thunder-gate.ts
A	tests/card-cases/thunder-main-camp.ts
A	tests/card-cases/thunder-tundra.ts
A	tests/card-cases/token-angel-1-1.ts
M	tests/card-cases/token-phantom-stitch-monster.ts
M	tests/card-cases/trigger-probe.ts
A	tests/card-cases/undying-dusk-forest.ts
M	tests/card-cases/vitality-wood-staff.ts
A	tests/card-cases/wind-beast-bean.ts
M	tests/card-cases/wind-spirit-banner-namalan.ts
M	tests/card-cases/wind-spirit-blade-wolf.ts
A	tests/card-cases/winged-envoy.ts
A	tests/card-cases/winter-drake.ts
M	tests/card-cases/wolf-king-keps.ts
A	tests/card-cases/worlds-merchant.ts
M	tests/card-cases/worlds-pyromancer.ts
A	tests/card-cases/worlds-sea.ts
M	tests/card-cases/worlds-sin-emperor.ts
M	tests/card-cases/worlds-traveler.ts
M	tests/engine/mixed-mode-timing.test.ts
M	tests/engine/playtest-edit.test.ts
M	tests/engine/st01a-consumers.test.ts
A	tests/fixtures/catalog/README.md
A	tests/fixtures/catalog/cards.json
A	tests/fixtures/catalog/tokens.json
M	tests/helpers/card-test-cases.ts
M	tests/helpers/common-card-cases.ts
A	tests/helpers/companion-card.ts
M	tests/helpers/equipment-card-case.ts
A	tests/helpers/fixture-catalog.ts
M	tests/helpers/flame-reveal-card-case.ts
M	tests/helpers/temporary-power-card-case.ts
M	tests/helpers/test-room-factory.ts
M	tests/helpers/wind-reveal-card-case.ts
M	tests/library/per-card.test.ts
M	tests/server/live-routing.test.ts
M	vitest.shared.mts
```

</details>

<details>
<summary>a603b8c0 Align mana payment, cast availability, and auto-pass</summary>

```text
M	apps/game-client/features/match/decisions/TargetSelector.tsx
M	apps/server/src/rooms/room-runtime.ts
M	packages/engine/src/engine/action-choices.ts
A	packages/engine/src/engine/automatic-mana.ts
M	packages/engine/src/engine/game-engine.ts
M	packages/engine/src/engine/handlers/play-land-handler.ts
M	packages/engine/src/engine/legal-actions.ts
M	packages/engine/src/engine/option-service.ts
M	packages/engine/src/engine/player-action-query.ts
M	tests/engine/legal-actions.test.ts
```

</details>

<details>
<summary>d295e50e Update payment and targeting integration assertions</summary>

```text
M	tests/client/mana-options.test.ts
M	tests/client/pending-choices.test.ts
M	tests/server/scenarios.test.ts
```

</details>

<details>
<summary>40b625ab Resolve forced combat damage and guide blocker selection</summary>

```text
M	apps/game-client/features/match/decisions/PhaseBar.tsx
M	apps/game-client/styles/phase-controls.css
M	packages/engine/src/engine/combat-rules.ts
M	packages/engine/src/engine/combat-service.ts
M	tests/client/combat-flow.test.ts
M	tests/engine/combat-choices.test.ts
M	tests/engine/combat-damage-step.test.ts
M	tests/engine/coverage-engine-b-combat-service.test.ts
M	tests/engine/m7-boundaries.test.ts
M	tests/engine/ordinary-turn.test.ts
M	tests/engine/player-action-query.test.ts
M	tests/engine/trigger-events.test.ts
M	tests/server/live-routing.test.ts
```

</details>

<details>
<summary>252a55d8 Rework match HUD and fix board click layering</summary>

```text
M	apps/game-client/features/match/board/Hand.tsx
M	apps/game-client/features/match/decisions/PhaseBar.tsx
M	apps/game-client/features/match/history/GameLog.tsx
M	apps/game-client/features/match/history/LogDrawer.tsx
M	apps/game-client/features/match/history/game-log-entry.ts
M	apps/game-client/features/match/history/game-log-storage.ts
M	apps/game-client/features/playtest/playtest.css
M	apps/game-client/styles/hand.css
M	apps/game-client/styles/match-decisions.css
M	apps/game-client/styles/match-layout.css
M	apps/game-client/styles/match-rail.css
M	apps/game-client/styles/phase-controls.css
M	apps/game-client/styles/responsive.css
M	apps/game-client/styles/seats.css
M	tests/client/action-feedback.test.ts
M	tests/client/basic-play.test.ts
M	tests/client/debug-controls.test.ts
M	tests/client/game-over.test.ts
```

</details>

<details>
<summary>1075cf7c Polish match effects and add mobile layout previews</summary>

```text
M	apps/game-client/config/animation-schema.ts
M	apps/game-client/config/animations.json
M	apps/game-client/config/animations.ts
M	apps/game-client/features/match/GameScreen.tsx
M	apps/game-client/features/match/audio/useMatchAudio.ts
M	apps/game-client/features/match/board/Battlefield.tsx
M	apps/game-client/features/match/board/PermanentHalf.tsx
M	apps/game-client/features/match/cards/CardComponent.tsx
M	apps/game-client/features/match/decisions/TargetingLines.tsx
M	apps/game-client/features/match/motion/board-anchors.ts
M	apps/game-client/features/match/motion/board-transitions.ts
M	apps/game-client/features/match/motion/card-motion.ts
A	apps/game-client/features/match/motion/emphasis-motion.ts
M	apps/game-client/features/match/motion/feedback-motion.ts
M	apps/game-client/features/match/motion/useBoardMotion.ts
M	apps/game-client/styles/board-motion.css
M	apps/game-client/styles/permanent-status.css
M	apps/game-client/styles/responsive.css
M	apps/game-client/styles/stack.css
M	apps/game-client/styles/targeting-lines.css
M	apps/game-client/ui-lab/DesignPreview.tsx
M	apps/game-client/ui-lab/LabScreen.tsx
M	apps/game-client/ui-lab/PreviewBoard.tsx
A	apps/game-client/ui-lab/StackPolishLab.tsx
M	apps/game-client/ui-lab/cast-playback.ts
M	apps/game-client/ui-lab/lab.css
A	apps/game-client/ui-lab/landscape-fit.css
M	apps/game-client/ui-lab/preview-match.ts
M	apps/game-client/ui-lab/sample-player.ts
M	apps/game-client/ui-lab/stack-sample.ts
M	apps/game-client/ui-lab/status-sample.ts
M	docs/frontend-map.md
M	docs/match-animation-guide.md
M	docs/match-animation-roadmap.md
M	tests/client/board-motion.test.ts
M	tests/client/board-render.test.ts
M	tests/client/board-transitions.test.ts
A	tests/client/stack-polish.test.ts
```

</details>
