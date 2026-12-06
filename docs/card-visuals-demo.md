# Card frames, stack depth, and fire effects

For the current ownership map, see the [UI design guide](frontend-map.md#cards-and-inspection). The [animation showcase](match-animation-showcase.md#match-rhythm-and-signatures) includes both the player and creature Fireball impacts.

## Demo

![Broken Fireball leaves the stack and hits the opponent’s life seal](screenshots/match-animation/fireball-player.gif)

| Capture | What it shows |
| --- | --- |
| [Card piles](screenshots/card-visuals/card-piles.jpg) | The same frame supports the portrait cards in hand and the compact landscape cards in play. Repeated creatures and lands show several card edges. |
| [Two spells on the stack](screenshots/card-visuals/spell-stack.jpg) | The resolving order is still readable. The front card and its visible edge show depth. |
| [Fire in flight](screenshots/card-visuals/creature-fire-flight.jpg) and [creature impact](screenshots/card-visuals/creature-fire-impact.jpg) | 諸界火術士’s attack trigger launched the fireball at 火槍團下等兵 and marked two damage on the creature. |
| [Fireball hitting the player](screenshots/card-visuals/fireball-player.jpg) | 破裂火球 resolved for three, then 火球術 resolved for five. The defending seat finished at 12 life. |

The captures come from live Scenario Lab matches. Start a Standard game at 20 life with two 14-card libraries of 血炎山. Give Seat A 火球術 and 破裂火球 in hand, with four 血炎山, three 凍土雪球 and one 諸界火術士 in play. Give Seat B one 火槍團下等兵 and two 血炎山 in play. Start with Seat A and no opening draw.

For a creature impact, attack with 諸界火術士 and choose 火槍團下等兵 when prompted. Pass both responses and keep the resolving seat selected to see the impact. For the spell stack, tap three lands, cast the damage mode of 火球術, and cast 破裂火球 in response against the same opponent. Pass both seats on each spell. 火球術’s Scorch mode continues to use the counter feedback already associated with it.

## Presentation choices

- [CardSurface](../packages/ui/src/cards/CardSurface.tsx) owns the frame, nameplate, artwork, and type badge across the hand, battlefield, stack, inspection, and catalog. The battlefield layout uses a wider crop. It keeps the same framing and focal point as the portrait face. The hand, stack, inspector, and catalog all loaded the same Fireball illustration in the browser.
- [CardStackDepth](../apps/game-client/features/match/cards/CardStackDepth.tsx) draws up to three decorative edges. Grouped battlefield cards still show the exact count and open the existing picker. Spell order and targeting still use the stack entries and their own identities.
- [Impact playback](../apps/game-client/features/match/motion/impact-motion.ts) draws the charge, projectile, and burst from the existing confirmed damage cue. Red damage uses a rounded core and flame tail. Measured source and target anchors drive travel, and the existing contact time coordinates the number, sound, and departure. The [match animation guide](match-animation-guide.md) shows how to reuse and combine the pieces.

## Animation plan

### Shared color treatments

The same animation works for any card with the corresponding applied effect.
The server projects the confirmed effect and its public destination. The
client chooses the silhouette from the effect and the palette from the source's
color.

| Color | Animation | Example |
| --- | --- | --- |
| Red | Flame projectile and hit burst on confirmed damage | 破裂火球 |
| Blue | Ripples at the deck while cards are drawn | 狂海幻力 |
| White | Frost crystal on a permanent that gains a counter | 巨龍的祝福 |
| Black | Collapsing ring where a permanent is destroyed | 死亡組裝 |
| Green | Rising spiral when a permanent gains power or toughness | 風靈再生 |
| Yellow | Gold halo at the life total on confirmed healing | 聖能術 · 速 |

The [server projector](../apps/server/src/projection/effect-visuals.ts)
derives these marks from applied rules events. The
[client playback](../apps/game-client/features/match/motion/effects/effect-motion.ts)
uses measured card, deck, and life-total positions. The
[effect styles](../apps/game-client/styles/effect-marks.css) share the existing
damage palette. Private sources, ordinary turn draws, and changes of zero
remain on the regular board-motion path. Grouped permanents share one mark per
effect and color.

To reproduce the six-color board, start at 16 life for Seat A and 20 for Seat B. Give both seats 14 血炎山 and set the opening draw to zero. Put the six examples above in Seat A’s hand. Put three 幻影木偶, one 寒冬幼龍, and one 血炎山 on Seat A’s battlefield and one 火槍團下等兵 on Seat B’s. Grant the required mana with Edit board before playing. In main phase, try 破裂火球 on Seat B, 巨龍的祝福 with the dragon in play, 死亡組裝 targeting the three puppets, and 狂海幻力 to draw before choosing discards. In combat, use 風靈再生’s attack boost on the dragon. For 聖能術 · 速, choose the life gain option to see Seat A go from 16 life to 17.

Use the same three beats for future damage treatments. Give each effect a readable source and silhouette, a path that fits the visible target, and a short contact effect with the result. Reuse the existing overlay cleanup and reduced-motion behavior. Keep backend cues and UI playback separate so the animation can change without changing a card definition or rules.

For additional styles, start with a distinct silhouette for each element. Ice can use a shard, lightning a brief fork, and poison a drifting plume. Keep the hit short when several targets resolve together. Test a player target, a permanent that survives, and one that leaves play. Check that packed or scrolled boards still provide a visible anchor before drawing a projectile.

Wizards’ Arena notes on Battles show why a permanent and its inspected view can use different proportions while still representing the same card. The Powered Cube diary also identifies art and frame cropping as a separate presentation pass. Unity’s fire example informed the layered flame and spark treatments. The demo uses the project’s own CSS and browser animation code. [Arena Battles design](https://magic.wizards.com/en/news/mtg-arena/we-put-battles-on-mtg-arena-what-was-that-like) · [Arena Powered Cube diary](https://magic.wizards.com/en/news/mtg-arena/dev-diary-creating-arena-powered-cube) · [Unity 2D effects](https://discussions.unity.com/t/create-2d-special-effects-in-unity-with-the-vfx-graph-and-shader-graph/1646746)

### Fireball illustration

The [new Fireball artwork](../packages/ui/src/assets/card-art/fireball-illustration.jpg) was made with the built-in image generator. The [art manifest](../packages/ui/src/assets/card-art/manifest.json) records its provenance and retains the previous source.

> Create an original, text-free card illustration for an independent dark-fantasy strategy card game. Landscape composition, approximately 3:2. A single tightly wound orange fireball streaks rightward over a charred volcanic ravine at dusk, with a bright ivory-hot center, curved tongues of flame, a small scattering of sparks and an ember trail. Moody charcoal rock, smoky dark wine-red sky and a restrained amber palette. Painterly fantasy illustration, strong silhouette, readable at miniature card size. Keep the glowing focal point in the central third and provide dark breathing room around it so it survives both a tall center crop and a wide crop. Edge-to-edge artwork only: no typography, card frame, border, seal, logo, symbols, people, or existing game assets.
