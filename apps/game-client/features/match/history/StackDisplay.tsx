import { useShallow } from 'zustand/react/shallow';
import { useGameStore } from '../../../store/gameStore';
import { stackTarget } from '../decisions/targeting';
import { stackAnchor } from '../motion/board-anchors';
import { MatchCardFace } from '../cards/MatchCardFace';
import { CardStackDepth } from '../cards/CardStackDepth';

const EMPTY_STACK: never[] = [];

const timingLabels: Record<string, string> = {
  onEnter: 'Enters play', onLeave: 'Leaves play', onAttack: 'Attacks', onBlock: 'Blocks',
  onDeath: 'Dies', onDestroy: 'Destroyed', onReveal: 'Revealed', onUpkeep: 'Upkeep',
  onDamageDealt: 'Deals damage', onDamageTaken: 'Takes damage', onCast: 'Spell cast',
};

export default function StackDisplay() {
  const stack = useGameStore(useShallow((s) => s.room?.stack ?? EMPTY_STACK));
  const targeting = useGameStore(s => s.targeting);
  const toggleTarget = useGameStore(s => s.toggleTarget);

  if (stack.length === 0) return null;

  return (
    <div className="stack-display">
      <h3>Stack ({stack.length})</h3>
      <ol reversed>
        {stack.slice().reverse().map((so, index) => {
          const pointer = stackTarget(targeting, so.uuid);
          const targetable = !!pointer;
          const target = () => { if (pointer) toggleTarget(pointer); };
          const details = so.presentation;
          const timing = so.type === 'spell' ? 'Spell' : so.type === 'activated' ? 'Ability'
            : timingLabels[details?.timing ?? ''] ?? 'Triggered';
          return (
          <li key={so.uuid} data-board-anchor={stackAnchor(so.uuid)} className={[
            so.countered || so.fizzled ? 'countered' : '',
            targetable ? 'targetable' : '',
            targeting?.collected.some(t => t.stackUuid === so.uuid) ? 'selected' : '',
          ].join(' ')} data-stack-kind={so.type} data-stack-top={index === 0} onClick={target}>
            {index === 0 && so.type === 'spell' && so.source && (
              <div className="stack-top-card">
                <MatchCardFace card={so.source} className="stack-card-face" aria-label={so.source.name} />
                <CardStackDepth size={stack.length} />
              </div>
            )}
            <div className="stack-entry-copy">
              <span className="stack-entry-kind">{timing}</span>
              {targetable ? <button type="button" className="stack-entry-target"
                aria-pressed={targeting?.collected.some(t => t.stackUuid === so.uuid)}
                onClick={event => { event.stopPropagation(); target(); }}>
                {details?.sourceName ?? so.description}
              </button> : <strong>{details?.sourceName ?? so.description}</strong>}
              {details?.effects.map((effect, effectIndex) => <span className="stack-entry-effect" key={effectIndex}>{effect}</span>)}
              {so.countered && <span>Countered</span>}
              {so.fizzled && <span>No legal targets</span>}
            </div>
          </li>);
        })}
      </ol>
    </div>
  );
}
