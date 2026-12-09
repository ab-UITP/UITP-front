// API игрового процесса: состояние матча и ходы. Каталог карт приходит прямо в состоянии
// (его отдаёт сервер из card_definitions), отдельный GET /catalog фронт не использует.
import { postJson, request } from '@/common/utilities/http'
import type { Element } from '../types/game.types'

export type CardKind = 'player' | 'trainer' | 'buff' | 'debuff'

/** Карта в состоянии матча: id — стабильный slot из match_cards. */
export interface CardView {
  id: number
  alias: string
  title: string
  kind: CardKind
  el: Element | null
  rar: 'R' | 'SR' | 'SSR'
  /** Путь к изображению карты (card_definitions.image_path) */
  art?: string
  /** Текст способности с макета (card_definitions.perk) */
  perk?: string
  str?: number
  coef?: number
  val?: number
}

export interface PlayedView {
  card: CardView
  target: number
  /** обратная совместимость со старыми снимками resolve в match_events */
  targetSlot?: number
}

export interface RoundCalc {
  base: number
  trainer: number
  el: Element | null
  adv: number
  advPts: number
  buffs: number
  debuffs: number
  total: number
}

export interface SeatView {
  seat: number
  name: string
  trainer: CardView | null
  table: CardView[]
}

export interface MySeatView extends SeatView {
  trainers: CardView[]
  handP: CardView[]
  handB: CardView[]
  deck: { players: number; effects: number }
  played: PlayedView[]
  submitted: boolean
  refillDone: boolean
}

export interface OpponentSeatView extends SeatView {
  handBCount: number
  playedCount: number
  submitted: boolean
  refillDone: boolean
}

export interface RoundSnapshot {
  round: number
  seats: { seat: number; calc: RoundCalc; trainer: CardView | null; table: CardView[]; played: PlayedView[] }[]
  winnerSeat: number | null
  totals: number[]
}

export type Phase = 'WAITING_GUEST' | 'TRAINER_PICK' | 'BUFFS' | 'REFILL' | 'FINISHED'

/** Полное состояние матча: «лобби»-поля (как у MatchState) плюс игра. */
export interface GameState {
  matchId: string
  inviteLink: string
  status: 'WAITING' | 'READY' | 'CLOSED'
  closeReason: 'CANCELLED' | 'LEFT' | null
  hostName: string | null
  guestName: string | null
  youAre: 'host' | 'guest' | null
  stateVersion: number
  phase: Phase
  round: number
  contentVersion: number
  scores: [number, number]
  /** окно на завершение текущей фазы (ISO); по нему тикает таймер ожидания соперника */
  deadline: string | null
  /** соперник на связи: его клиент недавно опрашивал состояние сервера */
  opponentOnline: boolean
  finished: { winnerSeat: number | null; reason: string | null; youWon: boolean; resultReason: string } | null
  you: MySeatView
  opponent: OpponentSeatView
  lastRound: RoundSnapshot | null
  rounds: { round: number; seat0: number; seat1: number; winnerSeat: number | null }[]
  lastDraw: { players: number; effects: number } | null
}

export interface MoveBody {
  type: 'pick_trainer' | 'play_buffs' | 'refill'
  clientMoveId: string
  payload: Record<string, unknown>
}

/** GET /matches/{id}/state?since=N — long-poll: сервер держит ответ до изменения версии. */
export function fetchGameState(matchId: string, since: number | undefined, signal?: AbortSignal): Promise<GameState> {
  const query = `${since === undefined ? '' : `?since=${since}`}`
  return request<GameState>(`/matches/${matchId}/state${query}`, { signal })
}

export function sendMove(matchId: string, body: MoveBody): Promise<GameState> {
  return postJson(`/matches/${matchId}/moves`, body)
}

export function surrenderMatch(matchId: string): Promise<GameState> {
  return postJson(`/matches/${matchId}/surrender`, {})
}
