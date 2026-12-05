# Match animation guide

## Open the UI Lab

Run this from the repository root with the project's npm dependencies installed.

```sh
npm run ui:lab
```

The command opens **Lab → Design Preview** at `http://127.0.0.1:5176/lab`. Design Preview uses sample match data and needs no game server, account, or database.

- Pick **Sparse** or **Crowded** to inspect the real match layout. Resize your browser to check other window sizes. Edits to the client styles and components show up as you save them.
- Select a **Cue** and click **Play cue** to replay a spell hit, combat clash, graveyard move, Scorch death, draw, token entry, tap, or heal. Each replay starts from a fresh board.
- Open **Recipe editor** to browse the pieces, combine them, and preview the result on a creature or player. Use **Timing** to override travel and impact duration for this recipe, and **Inspect timeline** to scrub and jump between beats. The contact marker follows the travel duration.
- In **Export recipe**, give your combination a name and description. Copy the JSON, then paste the named entry into `impactRecipes` in [animations.json](../apps/game-client/config/animations.json). The export panel displays the JSON for manual copying too.

**Broken Fireball** is the showcase cue. **Play cue** runs it through the match animation path and shows the damage result. The recipe editor starts with `inferno`, which combines `solar-comet` and `solar-impact`. The palette and timing can be changed from the editor. Particle paths, fire texture, and compositing are authored in [inferno.ts](../apps/game-client/features/match/motion/effects/inferno.ts) and [fire-texture.ts](../apps/game-client/features/match/motion/effects/fire-texture.ts), with live reload in Design Preview.

To create another sample position, edit [preview-match.ts](../apps/game-client/ui-lab/preview-match.ts). It supplies the same view shape the match screen already understands.

Choose **Play Both Seats** in the same Lab header to open a Test Room, switch seats, or edit a live board. This mode uses the [Lab server and its Tester or Admin sign-in](scenario-lab-architecture.md#start-the-local-lab). From a live room, choose **Design Preview** to check a cue, then follow **Play Both Seats** back to that room. The room is retained on the server while the preview uses its own sample board. Export any recipe draft you want to keep before switching.

The development Lab forwards live requests to `http://127.0.0.1:3001`. If using a custom lab server, set `CARD_GAME_LAB_SERVER` when starting `npm run ui:lab` and include `http://127.0.0.1:5176` in that server's allowed origins. The built Lab is also available at `/lab` on the Lab server.

## Edit the animation settings

Edit [animations.json](../apps/game-client/config/animations.json) to change match effects. Cards can share pieces, and each piece and recipe has a description you can search for in that file. These settings change what the player sees and hears. The game continues to use the same rules and network messages.

The [animation schema](../apps/game-client/config/animation-schema.ts) validates the version, piece names, references and timing when the client loads the file. Departure recipes also declare the confirmed event, cause and destination they respond to. Each combination can select one recipe.

### Tune a Scorch death

1. Select **Scorch death** and click **Play cue** to see the creature leave the battlefield and the graveyard count increase.
2. Open **Recipe editor** to see the matching recipe. Adjust the palette or each track's start and duration. Use **Inspect timeline** to jump to the char, embers or pile pulse.
3. Open **Export recipe** to copy the validated recipe. Paste its `recipe` object under the matching ID in `departureRecipes`. The normal graveyard flight is the fallback whenever a confirmed departure has no matching recipe.

## Find an existing animation

| Section | What you can reuse |
| --- | --- |
| `projectiles` | **bolt** is a quick streak. **fireball** charges briefly, then flies with a flame tail. |
| `bursts` | **ring** expands in sparks. **embers** spreads a wider flash. **frost** gives an angular flash. **clash** marks combat contact. |
| `marks` | **ripple** expands over the deck. **halo** rises at the life total. **crystal** lands on a card. **spiral** rises and turns. **collapse** shrinks and fades. |
| `impactRecipes` | **standard**, **fire**, and **frost** combine flight and hit pieces. **combat** sets the flash at the end of a combat lunge. |
| `palettes` | Pick a `glow` and a brighter `core` using six-digit hex colors. The palette colors every piece in a damage recipe. |
| `timing` and `sounds` | Adjust shared card flights, combat lunges, tokens, floating numbers, and the three match tones. Times are in milliseconds. A sound volume of `0` mutes that cue. |

Change a shared piece when every recipe that uses it should change. To make a change for one card, copy the piece to a new name, describe the variation, and point that card's recipe to it.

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
