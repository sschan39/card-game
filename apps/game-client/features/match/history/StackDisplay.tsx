import { useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import type { PlayerView, StackView, TargetPointer } from '@card-game/protocol';
import { cardArt, cardDisplayColor } from '@card-game/ui';
import { useGameStore } from '../../../store/gameStore';
import { stackTarget } from '../decisions/targeting';
import { stackAnchor } from '../motion/board-anchors';

const timingLabels: Record<string, string> = {
  onEnter: 'Enters play', onLeave: 'Leaves play', onAttack: 'Attacks', onBlock: 'Blocks',
  onDeath: 'Dies', onDestroy: 'Destroyed', onReveal: 'Revealed', onUpkeep: 'Upkeep',
  onDamageDealt: 'Deals damage', onDamageTaken: 'Takes damage', onCast: 'Spell cast',
};

const FAN_SIZE = 3;
const effectName = (effect: StackView) => effect.presentation?.sourceName ?? effect.source?.name ?? effect.description;

function targetName(room: PlayerView, target: TargetPointer, accessible = false) {
  if (target.playerId) return target.playerId === room.viewerId ? 'You' : 'Opponent';
  const effect = room.stack.find(entry => entry.uuid === target.stackUuid);
  if (effect) return effectName(effect);
  const card = [...room.battlefield, ...(room.players[room.viewerId]?.hand ?? [])]
    .find(entry => entry.uuid === target.cardUuid &&
      (target.zoneRevision === undefined || target.zoneRevision === (entry.state.zoneRevision ?? 0)));
  if (card) return (card.state.controllerId === room.viewerId ? 'Your ' : 'Opponent’s ') + (accessible ? card.label : card.name);
  return 'Unavailable target';
}

function effectCopy(room: PlayerView, effect: StackView) {
  const kind = effect.type === 'spell' ? effect.source?.cardTypes.join(' ') || 'Spell'
    : effect.type === 'activated' ? 'Activated ability'
      : timingLabels[effect.presentation?.timing ?? ''] ?? 'Triggered ability';
  const text = effect.countered ? 'Countered' : effect.fizzled ? 'No legal targets'
    : effect.presentation?.effects.join(' · ') || (effect.type === 'spell' ? effect.source?.rulesText : effect.description);
  return { kind, text, targets: effect.targets?.map(target => targetName(room, target)).join(', ') };
}

export default function StackDisplay({ room, onPreview }: {
  room: PlayerView; onPreview: (id: string | null) => void;
}) {
  const targeting = useGameStore(state => state.targeting);
  const toggleTarget = useGameStore(state => state.toggleTarget);
  const [pinned, pin] = useState<{ uuid: string; top: string } | null>(null);
  const [hovered, hover] = useState<string | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const ordered = [...room.stack].reverse();
  const next = ordered[0];
  const front = ordered.find(effect => effect.uuid === pinned?.uuid && pinned.top === next?.uuid) ?? next;
  const preview = ordered.find(effect => effect.uuid === hovered) ?? front;
  const previewId = preview?.uuid ?? null;
  useLayoutEffect(() => { onPreview(previewId); }, [onPreview, previewId]);

  if (!front) return null;
  const fan = [front, ...ordered.filter(effect => effect !== front)].slice(0, FAN_SIZE);

  function select(effect: StackView) {
    const pointer = stackTarget(targeting, effect.uuid);
    if (pointer) toggleTarget(pointer);
    pin({ uuid: effect.uuid, top: next.uuid });
  }

  return <div className="stack-display">
    <h3><button type="button" onClick={() => dialog.current?.showModal()} aria-label="Inspect stack"
      title={effectName(next) + ' resolves next'}>
      Stack <span>({ordered.length})</span>
    </button></h3>
    {front !== next && <p className="stack-next">Next · {effectName(next)}</p>}
    <ol className="stack-fan" reversed start={ordered.length}>
      {ordered.filter(effect => fan.includes(effect)).map(effect => {
        const { kind, text, targets } = effectCopy(room, effect);
        const depth = fan.indexOf(effect);
        const name = effectName(effect);
        const art = cardArt(effect.source?.definitionId);
        const targetable = !!stackTarget(targeting, effect.uuid);
        const selected = targeting?.collected.some(target => target.stackUuid === effect.uuid) ?? false;
        const targetLabels = effect.targets?.map(target => targetName(room, target, true)).join(', ');
        return <li key={effect.uuid} data-board-anchor={stackAnchor(effect.uuid)}
          data-stack-depth={depth} style={{ '--effect-depth': depth } as CSSProperties}>
          <button type="button" className="stack-effect-card"
            data-color={cardDisplayColor(effect.source?.manaCost, effect.source?.colors)}
            data-effect-kind={effect.type} data-preview={preview === effect || undefined}
            data-resolves-next={next === effect || undefined}
            data-targetable={targetable || undefined} data-inactive={effect.countered || effect.fizzled || undefined}
            aria-label={[effect === ordered[0] ? 'Resolves next' : 'Waiting', effect.source?.label ?? name, kind, text, targetLabels].filter(Boolean).join(', ')}
            aria-pressed={targetable ? selected : front === effect}
            title={name} onClick={() => select(effect)}
            onPointerEnter={event => { if (event.pointerType === 'mouse') hover(effect.uuid); }}
            onPointerLeave={event => { if (!event.currentTarget.matches(':focus-visible')) hover(null); }}
            onFocus={() => hover(effect.uuid)} onBlur={() => hover(null)}
            onContextMenu={event => { event.preventDefault(); dialog.current?.showModal(); }}>
            <strong className="stack-effect-name">{name}</strong>
            <span className="stack-effect-art">{art && <img alt="" src={art} />}</span>
            <span className="stack-effect-copy">
              <span className="stack-effect-kind">{kind}</span>
              {text && <span className="stack-effect-text">{text}</span>}
              {targets && <span className="stack-effect-target">↳ {targets}</span>}
            </span>
          </button>
        </li>;
      })}
    </ol>
    <dialog ref={dialog} className="stack-inspector" aria-label="Stack effects">
      <form method="dialog"><button type="submit">Close</button></form>
      <ol reversed>
        {ordered.map(effect => {
          const { kind, text, targets } = effectCopy(room, effect);
          const targetable = !!stackTarget(targeting, effect.uuid);
          return <li key={effect.uuid}>
            <strong>{effectName(effect)}</strong> <span>{kind}</span>
            {text && <p>{text}</p>}
            {targets && <p>Target · {targets}</p>}
            <button type="button" onClick={() => { select(effect); dialog.current?.close(); }}>
              {targetable ? 'Select target' : 'Show on stack'}
            </button>
          </li>;
        })}
      </ol>
    </dialog>
  </div>;
}
