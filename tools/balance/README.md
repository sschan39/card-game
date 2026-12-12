# Balance lab

The balance lab is a standalone command. It runs the game engine as a library and writes local reports and command traces. The game server and browser do not need to be running.

## Run the benchmark

```powershell
npm run balance:build
npm run balance -- run --practice-only --out output/balance/practice
```

For an AI pilot, set `BALANCE_AI_BASE_URL` to the API base URL, including its version prefix if it has one, and set `BALANCE_AI_MODEL` to the provider's model ID. Supply `BALANCE_AI_API_KEY` through the shell environment or your local secret manager when the endpoint requires authentication. The command appends `/chat/completions` to the base URL.

```powershell
npm run balance -- run --out output/balance/ai-pilot
```

The pilot schedules eight seeds and up to 64 games with a shared limit of 2,000 API requests. It uses Ember Wolfpack and Aurora Guardians by default. Use `--seeds` or repeat `--seed` to select seed coverage, `--request-cap` to change the request budget, and `--deck-a` or `--deck-b` for a standard-format deck JSON file. Use `--rules` with a JSON file containing match rule overrides. For example, `{"openingMulligan":true}` enables opening-hand redraws for a test of mulligan decisions.

Open `report.html` first. Review the tactical decisions and the fallback and incomplete counts before interpreting matchup results. Keep the run folder together so replay links continue to work. The generated files include private in-game choices and are intended for local analysis.

### Legal moves and engine lookahead

The pilot enumerates legal gameplay moves one decision at a time, including attack subsets, mixed blocker assignments, and the answers to targeting, payment, ordering, and damage choices. Concessions and debug shortcuts are omitted. The generation and numeric-range budgets keep very large positions tractable. A capped position is identified in the report and trace.

The defaults are 128 listed moves, two sampled worlds, and up to six committed engine actions per rollout. When there are more than eight candidates, every listed move gets an immediate simulation in each supported world, and the eight highest-scoring immediate moves get the longer rollout. The API can choose any listed move. Use `--move-limit`, `--lookahead-worlds`, `--lookahead-depth`, and `--lookahead-deep-moves` to tune coverage. Set `--lookahead-depth 0` to measure the API pilot without forecasts.

Each world samples unknown cards from the configured fixed decklists, after accounting for the acting player's visible cards. It uses a separate RNG from the live game. Forecasts use scripted replies and an evaluation of life, hand size, and board strength. The scores estimate short-term position changes, and sampled wins count terminal outcomes observed in the branches. Positions with captured hidden state that the sampler cannot reconstruct are marked as skipped. Check forecast coverage and depth in **Run quality and cost**, then inspect decisions under **Replays**.

## Compare a balance change

Save a baseline run, apply the card or rules change, and rebuild after changes to code or card definitions. Run the same command into a new folder with the same seeds, decklists, model, lookahead settings, and action limit. Then build the paired report.

```powershell
npm run balance -- compare output/balance/before output/balance/after --change "Describe the exact change" --card broken-fireball --out output/balance/comparison
```

Repeat `--card` to focus the comparison on multiple cards. The comparison keeps links to both original runs. Its primary estimates use matching games that completed without API fallback on either side. Practice-only comparisons use completed Practice Bot pairs. The reports describe the tested decks and policies and show how much data came from each seed and condition.

```powershell
npm run balance -- report output/balance/ai-pilot
npm run balance -- report output/balance/comparison
npm run balance -- replay output/balance/ai-pilot s1-ai-ai-first-a
```

Report regeneration and replay use saved data without API calls. To replay a match after changing cards or rules code, build the original game and catalog revision.
