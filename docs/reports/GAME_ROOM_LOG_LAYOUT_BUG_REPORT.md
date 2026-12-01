# Game room log shifts the match layout

**Reported** November 28, 2026. **Status** Fixed and verified in a live local demo match. **Priority** High. Opening the log could push the player's hand below the viewport on desktop or move the opponent's seat offscreen on a narrow display.

## Reproduce with `npm run demo`

1. Start a local development server with `npm run dev`. To use the built client, run `npm run build` followed by `npm start`.
2. Run `npm run demo` in a second terminal and leave it running. Open the printed Play URL, sign in as the printed demo player, and join the printed room code.
3. Choose **Paper** in the opening round. The scripted opponent picks Rock, so the human goes first. Click **Pass priority** once and wait for the log count to reach **2**.
4. Open **Log**, then close it. Repeat at 1280 × 720 and 615 × 720 without changing the match state between toggles. At narrow width, focusing the Log button and pressing Enter makes the closed and open states easy to compare.

The demo successfully created a room, seated the scripted opponent, and played through the first priority exchange. Reproduction used the built server and client with a temporary database. The demo is suitable for a one-person browser smoke test because it exercises the ordinary match UI and produces real log entries. Reuse the same steps in a browser regression test and measure layout before and after each toggle.

## Observed

| Browser viewport | Opening the log with two entries |
| --- | --- |
| 1280 × 720 | The battlefield grew from 450 to 525 px high. The player's seat, hand, and phase controls moved down 75 px. The hand dock started at y=722, below the visible viewport. |
| 615 × 720 | The board grew from 658 to 832 px high. The battlefield and hand moved up 174 px. The top of the opponent's seat moved from y=99 to y=−75. Closing the log restored the measured positions. |

The document scroll position stayed at zero during both populated-log measurements. At desktop width, opening the empty log left the battlefield, hand, and phase controls in place. An empty-log smoke test at that width would miss the bug.

## Expected and acceptance criteria

- Opening or closing the log keeps the battlefield, both seats, and hand in place at both viewport sizes. Phase controls stay visible and usable.
- A longer history scrolls inside the log. Opening it and receiving new entries leave the match layout stable.
- Check closed, open, and reclosed states in the same browser match. Compare the positions and sizes of the battlefield, seats, and hand within a small rendering tolerance. Locate the toggle by its **Log** label and use its expanded state to confirm the toggle took effect.

## Fix and retest

The open log previously participated in the match rail's grid sizing. The [log panel CSS](../../apps/game-client/style.css#L1721) now anchors a height-limited panel above the toggle. The log entries have their own scrollbar, and opening the panel leaves the rail's grid rules intact.

With eight demo match entries, opening and closing the log preserved the measured positions and dimensions of the board, both seats, hand, rail, phase controls, and Log button at 1280 × 720 and 615 × 720. The panel stayed inside the viewport. Pressing End in the log scrolled its entries at both widths while page scroll stayed at zero.
