import { describe, expect, it } from 'vitest'
import type { CardView, GameState } from '../api/gameApi'
import { mySide, opponentSide, revealView, roundRecords, toEffectCard, toPlayerCard } from './onlineView'

const playerCard = (id: number, el: CardView['el'], str: number, title = `p${id}`): CardView =>
  ({ id, alias: `a${id}`, title, kind: 'player', el, rar: 'R', str })
const trainerCard = (id: number, coef = 1.25): CardView =>
  ({ id, alias: 'trainer', title: 'Тренер', kind: 'trainer', el: null, rar: 'R', coef })
const effectCard = (id: number, kind: 'buff' | 'debuff', val: number): CardView =>
  ({ id, alias: `e${id}`, title: kind === 'buff' ? 'Баф' : 'Дебаф', kind, el: null, rar: 'R', val })

function gameState(patch: Partial<GameState> = {}): GameState {
  return {
    matchId: '00000000-0000-0000-0000-000000000000',
    inviteLink: 'http://localhost/m/x',
    status: 'READY',
    closeReason: null,
    hostName: 'Хост',
    guestName: 'Гость',
    youAre: 'guest',
    stateVersion: 7,
    phase: 'BUFFS',
    round: 2,
    contentVersion: 1,
    scores: [1, 2],
    deadline: '2026-01-01T00:01:00.000Z',
    opponentOnline: true,
    finished: null,
    you: {
      seat: 1,
      name: 'Гость',
      trainer: trainerCard(11, 1.4),
      trainers: [trainerCard(10), trainerCard(11, 1.4)],
      table: [playerCard(21, 'luck', 6)],
      handP: [playerCard(22, 'erudition', 9)],
      handB: [effectCard(31, 'buff', 3)],
      deck: { players: 4, effects: 0 },
      played: [],
      submitted: false,
      refillDone: false,
    },
    opponent: {
      seat: 0,
      name: 'Хост',
      trainer: trainerCard(12),
      table: [playerCard(23, 'morality', 4)],
      handBCount: 2,
      playedCount: 0,
      submitted: false,
      refillDone: false,
    },
    lastRound: null,
    rounds: [
      { round: 1, seat0: 12, seat1: 15, winnerSeat: 1 },
      { round: 2, seat0: 20, seat1: 10, winnerSeat: 0 },
    ],
    lastDraw: { players: 2, effects: 1 },
    ...patch,
  }
}

describe('onlineView', () => {
  it('maps catalog views to display cards', () => {
    const card = toPlayerCard(playerCard(5, 'luck', 6, 'Мастер кубика'))
    expect(card).toEqual({ id: 5, kind: 'player', el: 'luck', name: 'Мастер кубика', str: 6, rar: 'R', art: '', perk: '' })
    const effect = toEffectCard(effectCard(6, 'debuff', 2))
    expect(effect).toEqual({ id: 6, kind: 'debuff', el: null, name: 'Дебаф', val: 2, art: '', perk: '' })
  })

  it('builds my side from the server state with scores by seat', () => {
    const side = mySide(gameState(), { played: [] })
    expect(side.name).toBe('Гость')
    expect(side.wins).toBe(2) // scores[1] — мой seat
    expect(side.table[0]?.name).toBe('p21')
    expect(side.trainers.map((trainer) => trainer.coef)).toEqual([1.25, 1.4])
  })

  it('drafted buffs leave the hand and land in played until submitted', () => {
    const buff = toEffectCard(effectCard(31, 'buff', 3))
    const side = mySide(gameState(), { played: [{ card: buff, target: 21 }] })
    expect(side.handB).toHaveLength(0)
    expect(side.played).toEqual([{ card: buff, target: 21 }])
  })

  it('server played effects replace the draft once the move is submitted', () => {
    const submitted = gameState({
      you: {
        ...gameState().you,
        submitted: true,
        played: [{ card: effectCard(31, 'buff', 3), target: 21 }],
        handB: [],
      },
    })
    const side = mySide(submitted, { played: [] })
    expect(side.played).toHaveLength(1)
    expect(side.handB).toHaveLength(0)
  })

  it('hides the opponent hand, showing only face-down count', () => {
    const side = opponentSide(gameState())
    expect(side.handB).toHaveLength(2)
    expect(side.handB.every((card) => card.name === '' && card.id < 0)).toBe(true)
    expect(side.wins).toBe(1) // scores[0] — соперник
  })

  it('maps round history to the viewer perspective', () => {
    const records = roundRecords(gameState())
    expect(records).toEqual([
      { round: 1, me: 15, op: 12, winner: 'me' },
      { round: 2, me: 10, op: 20, winner: 'op' },
    ])
  })

  it('builds the reveal from the server snapshot, not a client recalculation', () => {
    const snapshot = gameState({
      lastRound: {
        round: 2,
        seats: [
          { seat: 0, calc: { base: 4, trainer: 1, el: 'morality', adv: 1, advPts: 0, buffs: 0, debuffs: 0, total: 5 }, trainer: trainerCard(12), table: [playerCard(23, 'morality', 4)], played: [] },
          { seat: 1, calc: { base: 6, trainer: 2, el: 'luck', adv: 1.25, advPts: 2, buffs: 3, debuffs: 0, total: 13 }, trainer: trainerCard(11, 1.4), table: [playerCard(21, 'luck', 6)], played: [] },
        ],
        winnerSeat: 1,
        totals: [5, 13],
      },
    })
    const reveal = revealView(snapshot)
    expect(reveal?.me.calc.total).toBe(13) // мой seat 1
    expect(reveal?.op.calc.total).toBe(5)
    expect(reveal?.me.side.table[0]?.id).toBe(21)
  })

  it('returns null reveal before the first resolve', () => {
    expect(revealView(gameState())).toBeNull()
  })
})
