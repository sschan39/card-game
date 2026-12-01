# Reveal, search, and graveyard browser checks

Verified in the match client at 1280 × 720, with graveyard browsing and search also checked at 615 × 720. The browser fixture used the two player views produced by the real engine and server projector. Browser selections submitted through the normal match components and were checked against those views. Automated tests played the underlying actions through the engine. A live network match was outside this verification because the approval check blocked provisioning a temporary Scenario Lab administrator.

| Journey | Outcome | Screenshots |
| --- | --- | --- |
| Beast Emperor’s Command reveals three cards | Both seats saw the same three faces. Only the caster received the captured top-to-bottom order. The fourth card stayed hidden. The reveal panel disappeared when the effect finished. | [Caster](../screenshots/card-zone-qa/01-reveal-seat-a.jpg) · [Opponent](../screenshots/card-zone-qa/02-reveal-seat-b.jpg) |
| Beast Emperor’s Command plays from the library | After paying, the caster selected the eligible Wind Beast, which moved directly to the battlefield. The two remaining revealed cards were ordered on the bottom. | [Deployment choice](../screenshots/card-zone-qa/08-play-from-revealed-library.jpg) |
| Wind Call searches the library | The caster saw only Swift Spirit Envoy. The opponent saw a waiting message. Enter selected the card, Confirm moved it into the caster’s hand, and a subsequent cast put it on the battlefield. The card-level test also verifies the shuffle. | [Library search](../screenshots/card-zone-qa/03-library-search.jpg) · [Card in play](../screenshots/card-zone-qa/07-library-card-in-play.jpg) |
| Demon Sea Spire plays a land from the graveyard | The caster saw the two eligible lands. The creature and the opponent’s cards stayed out of the choice. Confirm moved Aurora Northland to the battlefield. Both players’ public graveyard counts updated correctly. | [Graveyard search](../screenshots/card-zone-qa/05-graveyard-search.jpg) · [After play](../screenshots/card-zone-qa/06-graveyard-after-play.jpg) · [Narrow search](../screenshots/card-zone-qa/09-graveyard-search-narrow.jpg) |
| Each graveyard button opens its seat’s pile | Both players could open either graveyard during a pending choice. Each panel showed only the selected pile, including at narrow width. Escape closed the panel and returned focus to the button that opened it. | [Your graveyard](../screenshots/card-zone-qa/10-your-graveyard.jpg) · [Opponent’s graveyard](../screenshots/card-zone-qa/04-opponents-graveyard.jpg) |

### Navigation findings

Selection outlines and the disabled Confirm button make it clear when a choice is ready. The library and graveyard searches both use **Choose: search** as their heading. Players still have to infer the source zone and destination from the card or stack text.

### Repeat the automated checks

```sh
npm exec -- vitest run tests/server/card-zone-journeys.test.ts tests/server/player-projection.test.ts tests/client/pending-choices.test.ts
npm run test:cards -- --card beast-emperor-command --card wind-call --card demon-sea-spire --strict
```
