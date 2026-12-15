import { useState } from 'react';
import { ACTION_IDS, targetKey } from '@card-game/protocol';
import { useGameStore, selectTargeting } from '../../../store/gameStore';
import { useGameActions } from '../../../hooks/useGameActions';

/**
 * Targeting banner — renders when the player is in targeting mode.
 * Shows the card being cast and Cancel/Confirm buttons.
 * Legal target highlighting and tap-to-select are handled by
 * CardComponent (battlefield) and PlayerInfo/OpponentInfo (players).
 */
export default function TargetSelector() {
  const targeting = useGameStore(selectTargeting);
  const cancelTargeting = useGameStore((s) => s.cancelTargeting);
  const confirmTargeting = useGameStore((s) => s.confirmTargeting);
  const beginTargeting = useGameStore((s) => s.beginTargeting);
  const room = useGameStore((s) => s.room);
  const { playerAction } = useGameActions();
  const [submittingChoice, setSubmittingChoice] = useState<string>();
  const [submittingCast, setSubmittingCast] = useState(false);

  if (!targeting) return null;

  const def = targeting.targeting;
  const collected = targeting.collected;

  // Find the card name for the banner (cast spell → in hand; ability → battlefield).
  const cardName = (() => {
    if (!room) return 'card';
    for (const player of Object.values(room.players)) {
      const found = player.hand.find((c) => c.uuid === targeting.cardUuid);
      if (found) return found.name;
    }
    const onBattlefield = room.battlefield.find((c) => c.uuid === targeting.cardUuid);
    if (onBattlefield) return onBattlefield.name;
    return 'card';
  })();

  const canConfirm = collected.length >= (def.minTargets ?? (def.required ? 1 : 0)) && collected.length <= (def.maxTargets ?? Infinity);

  const choice = targeting.choice;
  const submitting = choice ? submittingChoice === choice.id : submittingCast;
  const answerChoice = (cancel = false) => {
    if (!choice || submitting) return;
    const answers = collected.flatMap(target => {
      const option = choice.options.find(option => targetKey(target) === targetKey(option.target));
      return option ? [option.id] : [];
    });
    setSubmittingChoice(choice.id);
    const command = playerAction(ACTION_IDS.choose, undefined, undefined,
      { choiceId: choice.id, ...(cancel ? { cancel: true } : { choices: answers }) },
      receipt => {
        if (!receipt?.accepted) setSubmittingChoice(current => current === choice.id ? undefined : current);
      });
    if (!command) setSubmittingChoice(undefined);
  };
  const handleConfirm = () => {
    if (submitting) return;
    if (choice) { answerChoice(); return; }
    const receive = (receipt?: { accepted: boolean }) => {
      setSubmittingCast(false);
      const current = useGameStore.getState().targeting;
      if (receipt?.accepted && !current?.choice && current?.cardUuid === targeting.cardUuid &&
          current.actionId === targeting.actionId) confirmTargeting();
    };
    let command: string | undefined;
    if (targeting.groups) {
      const index = targeting.groupIndex ?? 0;
      const completed = [...targeting.completedGroups ?? [], { id: targeting.groups[index].id, targets: collected }];
      if (index + 1 < targeting.groups.length) {
        beginTargeting({ ...targeting, groupIndex: index + 1, completedGroups: completed, targeting: targeting.groups[index + 1].targeting, collected: [] });
        return;
      }
      command = playerAction(targeting.actionId, targeting.cardUuid, undefined,
        { ...targeting.data, targetGroups: completed }, receive);
    } else command = playerAction(targeting.actionId, targeting.cardUuid, collected, targeting.data, receive);
    if (command) setSubmittingCast(true);
  };

  return (
    <div className="targeting-banner" role="group" aria-label="Choose targets">
      {!choice && <label><input type="checkbox" disabled={submitting} checked={targeting.data?.choosePayment === true}
        onChange={event => useGameStore.setState({ targeting: { ...targeting, data: { ...targeting.data, choosePayment: event.target.checked } } })} />Choose payment</label>}
      <span className="targeting-banner-text">
        {cardName}
        {(targeting.groups?.length ?? 0) > 1 && ` · ${(targeting.groupIndex ?? 0) + 1}/${targeting.groups!.length}`}
        {collected.length > 0 && ` · ${collected.length} selected`}
      </span>
      <div className="targeting-banner-actions">
        {(!choice || choice.cancellable) && <button disabled={submitting} onClick={choice ? () => answerChoice(true) : cancelTargeting}>Cancel</button>}
        <button data-action="confirm" onClick={handleConfirm} disabled={!canConfirm || submitting}>
          {submitting ? 'Submitting…' : 'Confirm'}
        </button>
      </div>
    </div>
  );
}
