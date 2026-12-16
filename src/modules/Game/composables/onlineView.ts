// Чистое преобразование состояния сервера (gameApi) в view-model экранов игры.
// Компоненты рендерят те же Side/Strength, что и раньше, но источником теперь БД и ходы соперника.
import type { CardView, GameState, PlayedView, RoundCalc, RoundSnapshot, SeatView } from '../api/gameApi'
import type { EffectCard, PlayerCard, RoundRecord, RoundWinner, Side, TrainerCard } from '../types/game.types'
import { calcStrength } from '../rules/strength'

export function toPlayerCard(view: CardView): PlayerCard {
  return { id: view.id, kind: 'player', el: view.el ?? 'morality', name: view.title, str: view.str ?? 0, rar: view.rar, art: view.art ?? '', perk: view.perk ?? '' }
}

export function toTrainerCard(view: CardView): TrainerCard {
  return { id: view.id, kind: 'trainer', el: view.el, name: view.title, coef: view.coef ?? 1, art: view.art ?? '', perk: view.perk ?? '' }
}

export function toEffectCard(view: CardView): EffectCard {
  return { id: view.id, kind: view.kind === 'buff' ? 'buff' : 'debuff', el: view.el, name: view.title, val: view.val ?? 0, art: view.art ?? '', perk: view.perk ?? '' }
}

export function playedCard(played: PlayedView): { card: EffectCard; target: number } {
  return { card: toEffectCard(played.card), target: played.target }
}

/** Сторона «я»: рука и разыгранные эффекты заменяются черновиком, пока ход не отправлен. */
export function mySide(state: GameState, draft: { played: { card: EffectCard; target: number }[] }): Side {
  const you = state.you
  const draftIds = new Set(draft.played.map((item) => item.card.id))
  return {
    name: you.name,
    deckP: [],
    deckB: [],
    trainers: you.trainers.map(toTrainerCard),
    trainer: you.trainer ? toTrainerCard(you.trainer) : null,
    table: you.table.map(toPlayerCard),
    handP: you.handP.map(toPlayerCard),
    handB: you.handB.filter((card) => !draftIds.has(card.id)).map(toEffectCard),
    played: you.submitted ? you.played.map(playedCard) : [...draft.played],
    wins: state.scores[you.seat] ?? 0,
  }
}

/** Сторона соперника: рука скрыта (только рубашка), разыгранные эффекты видны после расчёта. */
export function opponentSide(state: GameState): Side {
  const opponent = state.opponent
  const seat = opponent.seat
  return {
    name: opponent.name,
    deckP: [],
    deckB: [],
    trainers: [],
    trainer: opponent.trainer ? toTrainerCard(opponent.trainer) : null,
    table: opponent.table.map(toPlayerCard),
    handP: [],
    handB: Array.from({ length: opponent.handBCount }, (_, index) => ({ id: -1 - index, kind: 'buff', el: null, name: '', val: 0, art: '', perk: '' })),
    played: [],
    wins: state.scores[seat] ?? 0,
  }
}

/** История раундов с точки зрения игрока (me = мой seat). */
export function roundRecords(state: GameState): RoundRecord[] {
  const mySeat = state.you.seat
  return state.rounds.map((record) => {
    const mine = mySeat === 0 ? record.seat0 : record.seat1
    const theirs = mySeat === 0 ? record.seat1 : record.seat0
    const winner: RoundWinner = record.winnerSeat === null ? null : record.winnerSeat === mySeat ? 'me' : 'op'
    return { round: record.round, me: mine, op: theirs, winner }
  })
}

export interface RevealSide {
  calc: RoundCalc
  side: Side
}

/** Снимок расчёта раунда из match_events: итог раунда не пересчитывается на клиенте. */
export function revealView(state: GameState): { me: RevealSide; op: RevealSide } | null {
  const snapshot: RoundSnapshot | null = state.lastRound
  if (!snapshot) return null
  const mySeat = state.you.seat
  const bySeat = (seat: number) => {
    const entry = snapshot.seats.find((item) => item.seat === seat)
    if (!entry) return null
    const isMe = seat === mySeat
    const side: Side = {
      name: entry.seat === mySeat ? state.you.name : state.opponent.name,
      deckP: [],
      deckB: [],
      trainers: [],
      trainer: entry.trainer ? toTrainerCard(entry.trainer) : null,
      table: entry.table.map(toPlayerCard),
      handP: [],
      handB: [],
      played: entry.played.map((played) => ({ card: toEffectCard(played.card), target: played.target ?? played.targetSlot ?? -1 })),
      wins: state.scores[seat] ?? 0,
    }
    return { calc: entry.calc, side, isMe }
  }
  const mine = bySeat(mySeat)
  const theirs = bySeat(1 - mySeat)
  if (!mine || !theirs) return null
  return { me: { calc: mine.calc, side: mine.side }, op: { calc: theirs.calc, side: theirs.side } }
}

/** Прогноз силы на клиенте (итог всегда присылает сервер). */
export function forecast(state: GameState, draft: { played: { card: EffectCard; target: number }[] }): { me: ReturnType<typeof calcStrength>; op: ReturnType<typeof calcStrength> } | null {
  if (!state.you || !state.opponent) return null
  const me = mySide(state, draft)
  const op = opponentSide(state)
  return { me: calcStrength(me, op), op: calcStrength(op, me) }
}

export function isSeatView(seat: SeatView | undefined): seat is SeatView {
  return !!seat && typeof seat.seat === 'number'
}
