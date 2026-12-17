import type { BoardFeedbackView } from '@card-game/protocol';
import { feedbackRecipes, setAnimationPalette } from '../../../config/animations';
import { animateOverlay } from './animate-overlay';
import { center, impactAnchor, seatAnchor, TABLE_CENTER, type Anchor } from './board-anchors';
import { playEmphasis } from './emphasis-motion';

export function feedbackAnchor(target: BoardFeedbackView['target']) {
  if (target.kind === 'center') return TABLE_CENTER;
  if (target.kind === 'zone') return seatAnchor(target.zone, target.playerId);
  return impactAnchor(target);
}

export function feedbackLabel(feedback: BoardFeedbackView) {
  switch (feedback.kind) {
    case 'paid': return `−${feedback.amount} mana`;
    case 'resolved': return 'Resolved';
    case 'countered': return 'Countered';
    case 'lost-target': return 'No legal targets';
    case 'prevented': return `${feedback.amount} prevented`;
    case 'shuffle': return feedback.amount === 1 ? 'Shuffled' : `Shuffled ×${feedback.amount}`;
    case 'reveal': return `Revealed ×${feedback.amount}`;
    case 'search': return 'Searching';
    case 'reorder': return 'Reordered';
    case 'arrival': return feedback.target.kind === 'permanent' ? `+${feedback.amount} tokens` : `+${feedback.amount} cards`;
    case 'hits': return `${feedback.amount} hits`;
    case 'turn': return 'New turn';
    case 'combat-entry': return 'Combat';
    case 'mulligan': return `New hand · ${feedback.amount}`;
  }
}

export function playFeedback(feedback: BoardFeedbackView, anchor: Anchor, layer: HTMLElement, delay = 0, reduced = false,
  emphasize = true) {
  const { palette, durationMs: duration, emphasis } = feedbackRecipes[feedback.kind];
  const visual = document.createElement('span');
  visual.className = 'board-feedback';
  visual.dataset.feedback = feedback.kind;
  visual.textContent = feedbackLabel(feedback);
  setAnimationPalette(visual, palette);
  const { x, y } = center(anchor.rect);
  visual.style.left = `${x}px`;
  visual.style.top = `${y}px`;
  const receipt = animateOverlay(layer, visual, reduced ? [{ opacity: 1 }, { opacity: 1 }] : [
    { opacity: 0, translate: '0 4px' },
    { opacity: 1, translate: '0 0px', offset: .20 },
    { opacity: 1, translate: '0 0px', offset: .74 },
    { opacity: 0, translate: '0 -7px' },
  ], { duration, delay: reduced ? 0 : delay, easing: 'ease-out' });
  return emphasize && emphasis
    ? [receipt, playEmphasis(anchor, layer, { palette, duration, shape: emphasis, delay, reduced })]
    : [receipt];
}
