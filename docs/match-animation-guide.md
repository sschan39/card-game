# Match animation guide

Browse the [animated showcase](match-animation-showcase.md) for GIFs of the Lab cues and scenarios, with links to the shared motion code and recipes.

## Open the UI Lab

Run this from the repository root with the project's npm dependencies installed.

```sh
npm run ui:lab
```

The command opens **Lab → Design Preview** at `http://127.0.0.1:5176/lab`. Design Preview uses sample match data and needs no game server, account, or database.

- Pick **Sparse** or **Crowded** to inspect the real match layout. Use **Preview size** to check phone portrait or landscape, and scroll down to reach the entire board on shorter screens. Switching between the two phone sizes keeps the preview at its current step. Edits to the client styles and components show up as you save them.
- Choose **Landscape fit study** to compare a scroll-free layout at 844 × 390. Open **Scenario settings** to switch between crowded and sparse boards.
- Select a **Cue** and click **Play cue** to replay a spell hit, combat clash, graveyard move, Scorch death, draw, token entry, tap, or heal. Each replay starts from a fresh board.
- Select **Routine moves** to replay draws, land plays, tap and untap, casts and entries, discards, deaths, returns to hand, exile, revival, and control changes. **Acting seat** lets you see which information is available when either player acts.
- Open **Recipe editor** to browse the pieces, combine them, and preview the result on a creature or player. Use **Timing** to override travel and impact duration for this recipe, and **Inspect timeline** to scrub and jump between beats. The contact marker follows the travel duration.
- In **Export recipe**, give your combination a name and description. Copy the JSON, then paste the named entry into `impactRecipes` in [animations.json](../apps/game-client/config/animations.json). The export panel displays the JSON for manual copying too.

**Broken Fireball** is the showcase cue. **Play cue** runs it through the match animation path and shows the damage result. The recipe editor starts with `inferno`, which combines `solar-comet` and `solar-impact`. The palette and timing can be changed from the editor. Particle paths, fire texture, and compositing are authored in [inferno.ts](../apps/game-client/features/match/motion/effects/inferno.ts) and [fire-texture.ts](../apps/game-client/features/match/motion/effects/fire-texture.ts), with live reload in Design Preview.

### Author a cast sequence

![Broken Fireball cast sequence from mana payment through the stack, target, impact, and graveyard](screenshots/match-animation/sequence-resolved.gif)

1. Select **Cast sequence**. Choose the board density, seat, target and **Resolved** or **Countered**. **Play sequence** shows the whole action. Pause, scrub the playhead, enter an exact time, or jump to a named beat. The board restores the corresponding hand, stack, target and graveyard state when you seek backward.
2. Open **Sequence editor** to set the beat durations, choose an existing impact recipe, or retime its projectile and burst. Changes are kept in this tab. **Import or export sequence** lets another contributor load the same validated versioned JSON. Default recipes live under `sequenceRecipes` in [animations.json](../apps/game-client/config/animations.json).
3. To verify the action through the real rules, copy **Test Room setup** from the editor. Import it in **Scenario Lab → Scenarios** and choose **Play both seats**. Seat A taps Bloodflame Peak and casts Broken Fireball at Seat B. In the counter branch, pass priority, switch to Seat B, tap both Angelic Holy Lands and cast Aralaria’s Interception at the Fireball. Pass from each seat to let the top spell resolve. The creature target in Design Preview is a layout sample.

The sequence workspace stages public views over the real match components and reuses card flights and impact recipes. Timing edits apply to this preview. The [roadmap](match-animation-roadmap.md) lists which effects to promote into live matches next.

To create another sample position, edit [preview-match.ts](../apps/game-client/ui-lab/preview-match.ts). It supplies the same view shape the match screen already understands.

Choose **Play Both Seats** in the same Lab header to open a Test Room, switch seats, or edit a live board. This mode uses the [Lab server and its Tester or Admin sign-in](scenario-lab-architecture.md#start-the-local-lab). From a live room, choose **Design Preview** to check a cue, then follow **Play Both Seats** back to that room. The room is retained on the server while the preview uses its own sample board. Export any recipe draft you want to keep before switching.

On a standalone Lab server, start the room from **Administration → Scenarios → Play both seats**. This uses the scenario editor and gives the operator both seats. The retained **Test Rooms** list is available on labs connected to the account authority.

The development Lab forwards live requests to `http://127.0.0.1:3001`. If using a custom lab server, set `CARD_GAME_LAB_SERVER` when starting `npm run ui:lab` and include `http://127.0.0.1:5176` in that server's allowed origins. The built Lab is also available at `/lab` on the Lab server.

## Replay milestones 2–6

Use **View from** to check each seat. **Play cue** starts from a fresh position and applies the same updates as a match. **Reset board** interrupts playback, which helps test how a seat switch or reconnect clears a sequence. Check **Sparse** and **Crowded** at 1280 × 720 and 1050 × 600.

| Cue | What to check in Design Preview | Repeatable live check |
| --- | --- | --- |
| **Stack interaction** | Pay mana, watch the spell enter the stack and its links draw in, then compare damage, countering, prevention, lost targets, and retargeting to the other copy. | Import **Cast sequence → Sequence editor → Test Room setup**. The Counter fixture lets Seat B pay for Aralaria’s Interception and target Seat A’s Broken Fireball. Pass from both seats and check one card in each graveyard and both life totals. |
| **Combat choreography** | Compare an unblocked attack, one block, a mutual kill, reassigned and multiple blockers, and a mixed attack. A creature lunges once per damage step, and damage numbers share the contact time. | Choose **Scenarios → Start combat practice**. Pass to Declare Attackers, attack with the Snowball, switch to Seat B and block with the Frost Messenger. Pass and confirm each damage assignment. Switch seats after contact to check the graveyard and surviving creature. |
| **Statuses and departures** | Attach two items, transfer one and detach the other. Watch a shield prevent a hit and a modifier expire. Compare combat death on a Scorched creature with actual Scorch death. | Use the **Scorch** rules profile. Start with Wise Ignition Wolf and Achilles Minion available and a low-toughness opposing creature. Use the Minion’s entry effect and the Wolf’s discard ability. For attachments, equip Worlds Flameblade to a creature and move it to another host. |
| **Batch effects and library** | Compare one public shuffle, the authorized seat’s search and reorder, three revealed cards, a crowded wipe, and eight tokens in one stack. Check the landing count after the individual flights. | In an ordinary game, use Wind Call to search and shuffle. Compare the search chooser’s messages to the waiting seat’s deck and hand counts. Death Assembly can destroy three valid Puppets and make a token in one resolution. |
| **Match rhythm and signatures** | Replay **Opening deal to match result** on both seats, **Both players lose**, and **Arthur’s ice impact**. Toggle **Game sound** during a match. | Set `rooms.rules.openingMulligan` to `true` in the local match profile. After the opening picks, redraw once on either seat, then choose **Keep hand** on both. Play through combat and a result with sound enabled and muted. |

The opening redraw shuffles the whole hand back and deals the same number of cards once per seat. Both players keep their hands before turn one begins. The setting is opt-in on a match profile.

## Edit the animation settings

Edit [animations.json](../apps/game-client/config/animations.json) to change match effects. Cards can share pieces, and each piece and recipe has a description you can search for in that file. These settings change what the player sees and hears. The game continues to use the same rules and network messages.

The [animation schema](../apps/game-client/config/animation-schema.ts) validates the version, piece names, references and timing when the client loads the file. Departure recipes also declare the confirmed event, cause and destination they respond to. Each combination can select one recipe.

### Tune routine movement

1. In **Design Preview → Routine moves**, choose a move and click **Play cue**. Check both acting seats and replay it with a crowded board.
2. In [animations.json](../apps/game-client/config/animations.json), change `cardFlightMs` for ordinary travel, `graveyardFlightMs` for movement that lands in the graveyard, or `moveStaggerMs` for the spacing in a batch. Change `tapMs` for the tap and untap tilt or `reflowMs` for nearby cards sliding into position. Save and replay. The server can stay off.
3. For another sample, add the route to [routine-moves.ts](../apps/game-client/ui-lab/routine-moves.ts). The sample feeds the same accepted update and renderer as a live match. New forms of card travel can reuse the same flight with different source and destination anchors.

The client compares the old and new boards once per render. The server supplies a route when a card travels through a concealed endpoint, such as the opponent's hand. Cards hidden at both ends use anonymous backs. Nearby cards glide only when they can stay in their row without crossing. A land stack reserves room for tapped copies next to the untapped ones, so neighboring lands stay in place on tap or untap.

### Tune a Scorch death

![A Scorched creature chars and disappears as embers travel toward the graveyard](screenshots/match-animation/cue-scorch.gif)

1. Select **Scorch death** and click **Play cue** to see the creature leave the battlefield and the graveyard count increase.
2. Open **Recipe editor** to see the matching recipe. Adjust the palette or each track's start and duration. Use **Inspect timeline** to jump to the char, embers or pile pulse.
3. Open **Export recipe** to copy the validated recipe. Paste its `recipe` object under the matching ID in `departureRecipes`. The normal graveyard flight is the fallback whenever a confirmed departure has no matching recipe.

The same departure library has entries for destroy, sacrifice, exile, and return to hand. Set the palette, then retime the shared `card-flight` and optional `pile-pulse`. To preview the change, choose the matching scenario under **Statuses and departures**.

## Find an existing animation

| Section | What you can reuse |
| --- | --- |
| `projectiles` | **bolt** is a quick streak. **fireball** charges briefly, then flies with a flame tail. |
| `bursts` | **ring** expands in sparks. **embers** spreads a wider flash. **frost** gives an angular flash. **clash** marks combat contact. |
| `marks` | **ripple** expands over the deck. **halo** rises at the life total. **crystal** lands on a card. **spiral** rises and turns. **collapse** shrinks and fades. |
| `impactRecipes` | **standard**, **fire**, and **frost** combine flight and hit pieces. **combat** sets the flash at the end of a combat lunge. |
| `feedbackRecipes` | Set the color and duration for payment, countering, lost targets, prevention, and grouped library and zone receipts. |
| `pulsePalettes` | Choose the color of a short card or player highlight for Scorch, shield changes, restrictions, expirations, and other confirmed changes. |
| `departureRecipes` | Choose which departure cause and destination use the char, card flight, embers, and landing pieces. |
| `palettes` | Pick a `glow` and a brighter `core` using six-digit hex colors. The palette colors every piece in a damage recipe. |
| `timing` and `sounds` | Adjust card flights, combat contact and recovery, targeting, attachment links, and the match tones. Times are in milliseconds. A sound volume of `0` mutes that cue. |

Change a shared piece when every recipe that uses it should change. To make a change for one card, copy the piece to a new name, describe the variation, and point that card's recipe to it.

### Tune emphasis and ongoing effects

1. In **Design Preview → Stack interaction**, compare **Ability resolves without damage**, **Countered by a response**, **Loses its targets**, and **Damage prevented**. A receipt can combine with `edge`, `cross`, `dissolve`, or `absorb` by setting its optional `emphasis` in `feedbackRecipes`. It shares the receipt's `palette` and `durationMs`. Omit `emphasis` for a receipt alone.
2. In **Statuses and departures → Overlapping statuses and partial prevention**, watch the card carry Scorch, a counter, a restriction, and a shield at once. The shield stays visible after the partial hit. To restyle an ongoing condition, edit its accent in [permanent-status.css](../apps/game-client/styles/permanent-status.css). The accents follow the card art. Effect names, values and durations live in the hold-to-inspect panel.
3. In **Attach, transfer, and detach**, check the link from the old position and the highlight at the receiving card. Tune `connectionMs` for the transfer and `statusPulseMs` for ordinary emphasis. The animation takes no board space. Reduced motion keeps a steady outcome cue and the status accents.

## Combine pieces for one card

1. Add this entry inside `impactRecipes`. The `projectile` runs first. The `burst` and optional `mark` play together when it lands. Leaving out the projectile gives an instant hit flash.

   ```json
   "frost-comet": {
     "description": "Blue flame flight with an angular flash and crystal at contact.",
     "projectile": "fireball",
     "burst": "frost",
     "mark": "crystal",
     "palette": "blue"
   }
   ```

2. Set `damageByCard` to the following object to try it on Broken Fireball. Keep any existing mappings when adding an entry. The key is the card's definition ID, which is the `id` in its [catalog file](../apps/server/src/catalog/cards/core/broken-fireball.json). The catalog file is only needed as a reference.

   ```json
   {
     "broken-fireball": "frost-comet"
   }
   ```

The client looks up the recipe by visible source card, then by `damageByColor`, then uses `standard`. Omit `palette` to use the source color. Combat hits use the `combat` recipe. The client can apply a per-card recipe when it has the public source card in the current or previous board view.

## Change a draw, heal, counter, buff, or destruction

Open `effectRecipes` and point `draw`, `heal`, `counter`, `grow`, or `destroy` to a named mark. For example, map `grow` to `crystal` to reuse the counter animation on a stat increase. The game keeps its usual target and source color. These mappings apply to the whole effect type. The current match messages identify the source card for some damage effects and carry a color and destination for these marks.

For a new variation, copy a mark and change `durationMs` or its `frames`. Each frame gives the position in time as `at` from `0` to `1`, its `scale`, and its `opacity`. Optional `riseRem` moves the mark vertically, with negative values moving up. Optional `rotationDeg` turns it. Keep the frames in ascending order, starting at `0` and ending at `1`.

## Check the result

- Run the client checks below. If the animation settings report a path such as `impactRecipes.fire.burst`, check that the name at that path exists in the matching piece library.
- Use **Preview recipe** in the UI Lab to check both target types. Use **Play cue** to confirm that the impact and damage number land together and that the effect clears after playback. For a full match check, use the [Fireball and six-color walkthrough](card-visuals-demo.md#demo).

```sh
npm run typecheck:client
npx vitest run tests/client/animation-config.test.ts tests/client/board-motion.test.ts tests/client/board-transitions.test.ts
```

Brand-new silhouettes or movement paths belong in the frontend renderer. [Motion source map](frontend-map.md#motion-and-sound)
