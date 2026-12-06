import type { PlayerView } from '@card-game/protocol';
import { combatSample, combatSamples } from './combat-sample';
import { stackSample, stackSamples, type SampleSeat } from './stack-sample';
import { statusSample, statusSamples } from './status-sample';
import { batchSample, batchSamples } from './batch-sample';
import { rhythmSample, rhythmSamples } from './rhythm-sample';
import type { Density, SampleCue } from './preview-match';
import type { SampleFrame } from './sample-player';

type Sample = { initial: PlayerView; frames: SampleFrame[] };

function register<Choice extends string>(choices: Record<Choice, string>,
  build: (density: Density, seat: SampleSeat, choice: Choice) => Sample) {
  const options = Object.entries(choices) as [Choice, string][];
  return { options, build: (density: Density, seat: SampleSeat, value?: string) =>
    build(density, seat, options.find(([id]) => id === value)?.[0] ?? options[0][0]) };
}

const samples = {
  stack: register(stackSamples, stackSample),
  battle: register(combatSamples, combatSample),
  status: register(statusSamples, statusSample),
  batch: register(batchSamples, batchSample),
  rhythm: register(rhythmSamples, rhythmSample),
};

export function timedSample(cue: SampleCue) {
  return Object.prototype.hasOwnProperty.call(samples, cue) ? samples[cue as keyof typeof samples] : undefined;
}
