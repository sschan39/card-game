# Card behavior and change impact

14 December 2026 · Working tree based on 83e1d9a9

## Follow-up after test isolation

The [current workflow](../per-card-testing.md) isolates production definitions in one case file per ID. The earlier file counts and mutation table below describe the baseline. The strict rerun passed 616 checks, including 294 scenarios. All 44 previously missed edits now fail the relevant cases. Of these, 33 change an observable outcome or attachment legality. The remaining 11 are checked as compiled amounts because nine parent instructions are replaced by option effects, one counter is capped at one and a source can discard itself only once.

A separate in-memory probe changed Fireball's damage and mode ID, changed the Angel token's power and removed Red Wolf. Only Fireball and the Angel token failed among the selected live cases. Icewind Guardian, Andu Gittes, Heavenly Divine City and the selected engine and practice suites passed. These probes are a point-in-time evaluation, not exhaustive coverage of future definitions.

## Baseline before isolation

The manifest check and the [strict runner](../../tests/library/per-card.test.ts) passed for 159 cards (including four excluded development fixtures) and two tokens. Run `npm run test:cards -- --strict` to repeat the baseline. The 614 checks comprise 161 room setups, 292 authored scenarios and 161 coverage checks. 79 definitions have one scenario each. A scenario can exercise multiple outcomes.

The runner matches successful scenarios' manually declared covers labels against 213 abilities, six modes, 25 cast lists, nine entry lists, two additional costs, one alternative cost, one numeric declaration and play or token lifecycle. Ordinary test runs do not enforce missing labels. 39 definitions have multiple items in an ability effect list, static rule list, cast list or entry list. One label can cover a whole list. Neither mode branches inside an ability nor every individual result need independent evidence.

## How sensitive are the cases?

A temporary Vitest diagnostic cloned one JSON definition at a time, parsed it, substituted the blueprint for that ID through the catalog getter (including duplicate copies, with the separate getter for tokens), and ran only that definition's authored cases. All 161 unchanged controls passed. Any thrown error counted as detection, including an action becoming illegal. The diagnostic excluded strict label matching to isolate behavior. It did not run the full suite.

| Change | Detected | Still passed | Rejected by parser |
|---|---:|---:|---:|
| Remove one ability, individual list item, nested operation, keyword or special placement/attachment field | 344 | 10 | 7 |
| Increase the magnitude of a nested numeric amount, count, power or toughness by one (zero becomes one) | 179 | 34 | 0 |

44 valid edits across 36 definitions passed. Some changes can be equivalent in the tested situation, for example drawing more cards from an exhausted deck. These results measure scenario sensitivity. They do not establish that 36 cards malfunction. Removing a single-effect ability can fail just because activation is impossible. The probes did not exhaust targets, conditions, timing, costs, combinations or printed wording.

- [Hera Nia](../../tests/card-cases/phantom-demon-hera-nia.ts) exercises discard → return and mill → summon. Deleting the effect of discard → summon or mill → return passed. Assert both additional routes, including payment and destination.
- All eight equipment definitions tolerated removal of attachmentRequirements. Check ongoing host legality after a host changes attributes, separately from initial targeting.
- [Nature Gift and Hera Empowerment](../../tests/helpers/temporary-power-card-case.ts) tolerated an extra toughness point. Check both stats on each named target before and after cleanup.
- The [prior printed-card review](../starter-card-fidelity.md) covers 136 starter matches. The [ledger](../card-blockers-current.md#gaps-in-registered-cards-and-format-policy) flags six supplement lands with triggered tapping. Current definitions still use entry-tap. Confirm intended timing before changing them. This audit did not independently reconcile the workbook.

## Files affected before isolation

With a stable ID and path, edit one production JSON file for supported mechanics. Keep rulesText, labels and executable parameters aligned within it. The [generator](../../scripts/sync-card-catalog.mjs) only records paths and IDs. Moving a file changes the generated manifest. Changing an ID also requires reviewing scenario, deck, policy, art and test references. A new unsupported operation requires engine work.

| Example | Minimum source and test files to review for an intentional change |
|---|---|
| Fireball instant damage 5 → 6 | **5** including [definition](../../apps/server/src/catalog/cards/core/fireball.json), [card case](../../tests/card-cases/fireball.ts), [timing](../../tests/engine/mixed-mode-timing.test.ts#L75), [damage table](../../tests/engine/st01a-consumers.test.ts#L44) and [live match](../../tests/server/live-routing.test.ts#L638). The match also checks subsequent life totals. |
| Nature Gift power +2 → +3 | **3** including [definition](../../apps/server/src/catalog/cards/workbook/nature-gift.json), [case argument](../../tests/card-cases/nature-gift.ts) and [workbook table](../../tests/engine/workbook-consumers.test.ts#L165). |
| Fireball renaming both mode IDs | **9** including one definition and eight test files containing instant-damage or main-scorch. |

Counts come from source inspection, excluding documentation. Run the affected integrations separately. Keep exact balance values in independent card cases. Use controlled fixture cards for generic timing and transport tests when the production card itself is incidental.

## Per-definition results before isolation

Paths refer to the original JSON with zero-based array indices. The last column counts other test TypeScript files containing the exact quoted ID, excluding the named case itself. These are review candidates, including incidental mentions. Dynamic references and JSON scenarios are outside that count.

| ID | Scenarios | Passed despite change | Parser rejected | Other TS test files |
|---|---:|---|---|---:|
| ability-counter-fixture | 1 | — | — | 2 |
| abyss-giant | 2 | — | — | 2 |
| abyss-illusionist | 3 | — | — | 2 |
| achilles-blood-temple | 2 | — | — | 1 |
| achilles-minion | 2 | — | — | 3 |
| ancient-weapon-battlefield | 1 | — | — | 3 |
| andu-gittes | 5 | Δ abilities.0.effects.2.params.amount | — | 1 |
| angel-emperor-aralaria | 2 | — | remove abilities.2.effect.params.then.0 | 2 |
| angel-empress-butterfly | 3 | Δ abilities.0.effects.0.params.amount | — | 1 |
| angel-holy-land | 1 | — | — | 4 |
| aralarias-end | 1 | — | — | 1 |
| aralarias-interception | 2 | — | — | 3 |
| archangel-ferrani | 1 | — | — | 1 |
| aurora-ice-dragon | 1 | — | — | 3 |
| aurora-northland | 1 | — | — | 4 |
| aurora-seal | 2 | — | — | 1 |
| aurora-shield | 2 | — | — | 1 |
| awakened-blood-mountain | 3 | — | — | 5 |
| azure-sea-emperor-loki | 1 | — | — | 1 |
| beast-emperor-command | 5 | — | remove onCastEffects.1.params.then.0 | 2 |
| beast-holy-land | 1 | — | — | 4 |
| blazing-dragon-habitat | 1 | — | — | 2 |
| blazing-wind-river | 2 | — | — | 2 |
| bloodrage-maadini | 3 | — | — | 1 |
| blue-sea-prince | 3 | — | — | 2 |
| broken-fireball | 3 | — | — | 23 |
| card_09876_core_set | 1 | — | — | 8 |
| chiron | 1 | — | — | 1 |
| choice-practice | 3 | — | — | 8 |
| coldnest-lord-aleya | 1 | — | — | 1 |
| counterspell-fixture | 1 | — | — | 5 |
| death-assembly | 2 | — | — | 2 |
| deep-sea-tomb | 2 | — | — | 1 |
| demon-flame-abyss | 2 | — | — | 2 |
| demon-sea-spire | 1 | — | — | 3 |
| divine-wind-torii | 1 | — | — | 2 |
| dragon-tomb | 2 | — | — | 1 |
| dragons-blessing | 1 | — | — | 2 |
| empire-servant | 1 | — | — | 82 |
| eternal-sea | 1 | — | — | 1 |
| far-north-crown | 2 | attachmentRequirements | — | 1 |
| far-north-dragon-emperor-arthur | 1 | — | — | 2 |
| far-north-graveyard | 2 | — | — | 2 |
| fatiao-warrior | 1 | — | — | 2 |
| fireball | 3 | — | — | 12 |
| flame-ballista | 1 | — | — | 5 |
| flame-emperor-achilles | 2 | — | — | 1 |
| flame-fangs | 1 | Δ onCastEffects.1.params.amount | — | 2 |
| flame-mercenary | 3 | Δ abilities.0.effects.1.params.amount | — | 2 |
| frost-giant | 1 | — | — | 2 |
| frost-messenger | 2 | Δ abilities.0.effects.0.params.amount | — | 3 |
| frost-soul | 3 | Δ abilities.0.effect.params.amount | — | 2 |
| frostmoon-gatekeeper | 2 | Δ abilities.0.effect.params.amount | — | 1 |
| frostmoon-guardian | 1 | — | remove abilities.0.effect.params.then.0 | 1 |
| frozen-snowball | 1 | — | — | 4 |
| great-wave-thunder-array | 2 | — | — | 2 |
| heavenly-beast | 2 | — | — | 1 |
| heavenly-divine-city | 1 | — | — | 1 |
| heavenly-gate | 2 | — | — | 4 |
| heavenly-gatekeeper | 4 | Δ abilities.0.effects.1.params.amount<br>Δ abilities.1.effects.1.params.amount | — | 2 |
| heavenly-lance | 1 | attachmentRequirements<br>Δ abilities.1.rules.1.operation.add.0.effects.1.params.amount | — | 5 |
| heavenly-land-envoy-reila | 1 | — | — | 2 |
| heavenly-marquis-ivun | 1 | — | — | 1 |
| heavenly-marquis-laila | 2 | — | — | 2 |
| heavenly-patrol | 1 | — | — | 3 |
| heavenly-seeker-yela | 2 | — | — | 2 |
| hera-camp | 3 | — | — | 1 |
| hera-empowerment | 1 | Δ onCastEffects.0.params.toughness | — | 1 |
| hera-ghostfire | 1 | — | — | 1 |
| hera-phantom-spell | 3 | — | — | 1 |
| holy-energy-haste | 2 | — | — | 4 |
| ice-dragon-call | 3 | — | — | 1 |
| ice-dragon-staff | 1 | attachmentRequirements | — | 2 |
| ice-ridge-lord | 2 | — | — | 2 |
| icewind-guardian | 2 | — | — | 2 |
| ignition-wolf | 3 | — | — | 2 |
| land-red | 1 | — | — | 63 |
| lesser-wind-fatigue | 1 | — | — | 1 |
| musketeer-infantry | 1 | — | — | 10 |
| nature-gift | 1 | Δ onCastEffects.0.params.toughness | — | 1 |
| nether-ancient-land | 1 | — | — | 2 |
| northern-guide-lysandria | 3 | Δ abilities.1.effect.params.amount | — | 1 |
| okair-mountains | 1 | — | — | 1 |
| okair-tomb | 1 | Δ abilities.0.effect.params.toughness | — | 1 |
| phantasm-altar | 2 | Δ abilities.0.effects.0.params.amount | — | 1 |
| phantom-captain | 1 | Δ abilities.0.effect.params.toughness | — | 2 |
| phantom-castle | 1 | — | — | 3 |
| phantom-demon-hera-nia | 3 | Δ abilities.0.effect.params.amount<br>Δ abilities.1.effect.params.amount<br>Δ abilities.2.effects.0.params.amount<br>remove abilities.0.effect.choice.options.1.effects.0<br>remove abilities.1.effect.choice.options.0.effects.0 | remove abilities.0.effect.choice.options.1.effects.0.params.then.0<br>remove abilities.1.effect.choice.options.1.effects.0.params.then.0 | 1 |
| phantom-dreamer | 2 | Δ abilities.0.effects.0.params.then.0.params.amount | remove abilities.0.effects.0.params.then.0 | 1 |
| phantom-ghostaxe | 2 | — | — | 1 |
| phantom-ghostfire | 3 | — | — | 2 |
| phantom-ghostfire-scythe | 3 | attachmentRequirements | — | 1 |
| phantom-giant | 3 | — | — | 3 |
| phantom-land-soldier | 1 | — | — | 5 |
| phantom-puppet | 3 | — | — | 6 |
| phantom-puppet-factory | 1 | Δ abilities.0.effects.0.params.amount | — | 1 |
| phantom-puppet-legionnaire | 2 | — | — | 2 |
| phantom-puppet-sage | 1 | — | — | 2 |
| phantom-queen-hera | 1 | — | — | 1 |
| phantom-sapper | 1 | — | — | 2 |
| phantom-sea-corporal | 2 | Δ onEnterEffects.1.params.amount | — | 1 |
| phantom-sea-gotu | 2 | Δ abilities.0.effect.params.amount | — | 3 |
| phantom-sea-tassa | 3 | — | — | 2 |
| phantom-underworld | 1 | — | — | 3 |
| pursuit-of-purifying-fire | 4 | — | — | 1 |
| raging-sea-power | 1 | — | — | 3 |
| red-wolf | 1 | — | — | 10 |
| rise-of-power | 4 | — | — | 2 |
| sea-city-noble | 1 | — | — | 6 |
| sea-depths | 1 | — | — | 3 |
| sea-domain | 1 | — | — | 7 |
| sea-god-caller-haya | 2 | Δ abilities.0.effect.params.amount | — | 2 |
| sea-god-wrath-jormungandr | 2 | — | — | 2 |
| sea-patrol | 1 | — | — | 7 |
| seaborn-illusionist | 1 | — | — | 2 |
| sealed-aurora-dragon-statue | 1 | — | — | 1 |
| shadowwood-sword | 1 | attachmentRequirements | remove abilities.1.rules.1.operation.add.0.effects.0 | 3 |
| shifting-sea-lokinia | 2 | Δ abilities.0.effect.params.amount | — | 1 |
| shifting-sea-temple | 1 | — | — | 3 |
| sky-hound | 1 | — | — | 2 |
| strong-ignition-wolf | 1 | — | — | 2 |
| sunken-ship | 3 | — | — | 1 |
| swift-spirit-envoy | 3 | Δ abilities.0.effect.params.amount | — | 4 |
| thunder-devouring-holy-sword | 1 | attachmentRequirements<br>Δ abilities.1.rules.1.operation.add.0.effects.1.params.amount | — | 2 |
| thunder-gate | 1 | — | — | 1 |
| thunder-main-camp | 1 | — | — | 2 |
| thunder-tundra | 2 | — | — | 3 |
| token-angel-1-1 | 1 | — | — | 10 |
| token-phantom-stitch-monster | 2 | — | — | 3 |
| trigger-probe | 3 | Δ abilities.3.effect.params.amount | — | 6 |
| undying-dusk-forest | 2 | — | — | 2 |
| vitality-wood-staff | 2 | attachmentRequirements | — | 4 |
| wind-beast-bean | 1 | — | — | 5 |
| wind-beast-fox | 1 | — | — | 3 |
| wind-beast-rabbit | 2 | — | — | 2 |
| wind-call | 1 | — | — | 4 |
| wind-emperor-leon-galar | 1 | — | — | 1 |
| wind-spirit-banner-namalan | 2 | — | — | 1 |
| wind-spirit-beast-son | 2 | — | — | 1 |
| wind-spirit-beast-wrath | 3 | — | — | 1 |
| wind-spirit-blade-wolf | 2 | Δ abilities.0.effects.1.params.amount | — | 1 |
| wind-spirit-chief-leon | 2 | — | — | 2 |
| wind-spirit-general-haer | 1 | — | — | 1 |
| wind-spirit-hornblower-murad | 3 | — | — | 2 |
| wind-spirit-prophet | 1 | — | — | 3 |
| wind-spirit-regrowth | 4 | — | — | 3 |
| winged-envoy | 1 | — | — | 5 |
| winter-drake | 1 | — | — | 7 |
| wise-ignition-wolf | 2 | — | — | 2 |
| wolf-king-keps | 2 | Δ abilities.0.effects.1.params.amount | — | 2 |
| worlds-flameblade | 1 | attachmentRequirements<br>Δ abilities.1.rules.1.operation.add.0.effects.0.params.amount | — | 3 |
| worlds-merchant | 6 | — | — | 2 |
| worlds-pyromancer | 3 | Δ abilities.0.effects.1.params.amount | — | 3 |
| worlds-rebel | 2 | — | — | 3 |
| worlds-sea | 6 | — | — | 3 |
| worlds-sea-lord | 2 | — | — | 2 |
| worlds-sin-emperor | 1 | Δ abilities.1.effect.params.power | — | 1 |
| worlds-traveler | 1 | Δ abilities.0.effect.params.amount | — | 3 |
| worlds-wind-envoy | 1 | — | — | 2 |
| worlds-winter-emperor-kasnas | 1 | — | — | 1 |
| worlds-wisdom-emperor | 1 | — | — | 1 |
