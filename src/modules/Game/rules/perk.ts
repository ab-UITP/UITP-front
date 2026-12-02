import type { EffectCard } from '../types/game.types'
import { EL } from './strength'

// Текст перка карты эффекта (значение приходит из card_definitions.effect).
export function perkText(card: EffectCard): string {
  if (card.kind === 'buff') return `+${card.val} силы своей карте${card.el ? ', ×1.25 если ' + EL[card.el].name : ''}`
  return `−${card.val} силы карте соперника${card.el ? ', ×1.25 если она ' + EL[EL[card.el].beats].name : ''}`
}
