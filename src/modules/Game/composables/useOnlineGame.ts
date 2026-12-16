// Сетевая партия вместо бота: состояние приходит с сервера (PostgreSQL + ходы соперника),
// локально живут только черновики хода (выбор тренера, разыгранные бафы, добор).
// Публичный API совпадает с прежним useLocalGame, поэтому экраны игры не менялись.
import { useQuery, useQueryClient } from '@tanstack/vue-query'
import { computed, onScopeDispose, reactive, ref, watch } from 'vue'
import { ApiError } from '@/common/utilities/http'
import { fetchGameState, sendMove, surrenderMatch, type GameState, type MoveBody } from '../api/gameApi'
import type { EffectCard, GameScreen, PlayerCard, RoundRecord, Side, Strength, TrainerCard } from '../types/game.types'
import { calcStrength } from '../rules/strength'
import { mySide, opponentSide, revealView, roundRecords, type RevealSide } from './onlineView'

const WINS_TO_FINISH = 3
const MAX_ROUNDS = 4
const RETRY_DELAY_MS = 1500

function emptySide(): Side {
  return { name: '', deckP: [], deckB: [], trainers: [], trainer: null, table: [], handP: [], handB: [], played: [], wins: 0 }
}

function newMoveId(): string {
  // crypto.randomUUID есть только в secure context (localhost/https): игра по
  // http://<адрес-машины-в-сети> его не имеет — собираем UUID v4 сами
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID()
  const bytes = crypto.getRandomValues(new Uint8Array(16))
  bytes[6] = (bytes[6] & 0x0f) | 0x40
  bytes[8] = (bytes[8] & 0x3f) | 0x80
  const hex = [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('')
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
}

export function useOnlineGame(matchId: string) {
  const client = useQueryClient()
  const queryKey = ['game', matchId]

  // черновик фазы бафов: эффекты, положенные на карты до нажатия «Готово»
  const draft = reactive({ played: [] as { card: EffectCard; target: number }[] })
  const trainerDraft = reactive({ trainer: null as TrainerCard | null })
  let trainerMove: MoveBody | null = null
  // «Дальше» на экране расчёта — локальный шаг, сервер в это время уже раздал добор
  const ackedRounds = reactive(new Set<number>())

  const state = reactive({
    loading: true,
    screen: 'loading' as GameScreen,
    me: emptySide(),
    op: emptySide(),
    round: 1,
    history: [] as RoundRecord[],
    sel: null as EffectCard | null,
    waiting: false,
    refillStep: 1,
    discarded: null as PlayerCard | null,
    placed: [] as PlayerCard[],
    resultReason: '',
    iWon: false,
    isDraw: false,
    matchOver: false,
    finished: false,
    reveal: null as { me: RevealSide; op: RevealSide } | null,
    lastDraw: null as GameState['lastDraw'],
    submitting: false,
    recoveringTrainer: false,
    trainerError: '',
    // сетевое присутствие: дедлайн фазы с сервера и признак «соперник на связи»
    deadline: null as string | null,
    opponentOnline: false,
  })

  // секундный тикер для таймера ожидания: deadline пересчитывается локально
  const nowMs = ref(Date.now())
  const ticker = setInterval(() => { nowMs.value = Date.now() }, 1000)
  onScopeDispose(() => clearInterval(ticker))
  const secondsLeft = computed(() => {
    if (!state.deadline || state.finished) return null
    return Math.max(0, Math.ceil((Date.parse(state.deadline) - nowMs.value) / 1000))
  })

  /** Long-poll с автопродолжением: сервер держит запрос до изменения state_version. */
  const query = useQuery({
    queryKey,
    queryFn: ({ signal }) => {
      const since = client.getQueryData<GameState>(queryKey)?.stateVersion
      return fetchGameState(matchId, since, signal)
    },
    retry: (_count, error) => !(error instanceof ApiError && error.status === 404),
    retryDelay: RETRY_DELAY_MS,
    gcTime: 0,
    staleTime: Infinity,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  })

  watch(query.data, (data) => {
    if (data) apply(data)
  })

  // цепочка long-poll: после каждого ответа спрашиваем снова, пока матч не завершён
  watch(query.dataUpdatedAt, () => {
    if (query.data.value && query.data.value.status !== 'CLOSED') void query.refetch()
  })

  function apply(data: GameState) {
    if (data.phase !== 'BUFFS' || data.round !== state.round || data.you.submitted) {
      draft.played = []
      state.sel = null
    }
    if (data.you.trainer) {
      trainerDraft.trainer = null
      trainerMove = null
      state.trainerError = ''
    }
    state.me = mySide(data, draft)
    if (trainerDraft.trainer && !state.me.trainer) state.me.trainer = trainerDraft.trainer
    state.op = opponentSide(data)
    state.round = data.round
    state.history = roundRecords(data)
    state.reveal = revealView(data)
    state.lastDraw = data.lastDraw
    state.loading = false
    state.deadline = data.deadline
    state.opponentOnline = data.opponentOnline
    state.finished = data.phase === 'FINISHED'
    state.isDraw = state.finished && data.finished?.reason === 'draw' && data.finished.winnerSeat === null
    state.matchOver = state.finished
      || (state.me.wins >= WINS_TO_FINISH || state.op.wins >= WINS_TO_FINISH)
      || state.history.length >= MAX_ROUNDS

    if (state.finished) {
      state.screen = 'result'
      state.iWon = !!data.finished?.youWon
      state.resultReason = data.finished?.resultReason ?? ''
      return
    }
    switch (data.phase) {
      case 'TRAINER_PICK':
        state.screen = 'trainer'
        state.waiting = !!data.you.trainer && !data.opponent.trainer
        break
      case 'BUFFS':
        state.screen = 'round'
        state.waiting = data.you.submitted && !data.opponent.submitted
        break
      case 'REFILL':
        // расчёт раунда смотрим, пока не нажали «Дальше» (после обновления страницы — снова)
        state.screen = data.lastRound && !ackedRounds.has(data.round) ? 'reveal' : 'refill'
        // ждём соперника, если свой добор уже сделали
        state.waiting = data.you.refillDone && !data.opponent.refillDone
        break
      default:
        state.screen = 'loading'
    }
  }

  async function submit(body: Omit<MoveBody, 'clientMoveId'>, clientMoveId = newMoveId()) {
    state.submitting = true
    try {
      const next = await sendMove(matchId, { ...body, clientMoveId })
      client.setQueryData<GameState>(queryKey, next)
      apply(next)
    } finally {
      state.submitting = false
    }
  }

  // ------------------------------ выбор тренера ------------------------------
  function selectTrainer(trainer: TrainerCard) {
    if (state.waiting || state.submitting || state.recoveringTrainer || client.getQueryData<GameState>(queryKey)?.you.trainer) return
    if (trainerDraft.trainer?.id !== trainer.id) trainerMove = null
    trainerDraft.trainer = trainer
    state.me.trainer = trainer
  }

  async function startFirstRound() {
    if (!trainerDraft.trainer || state.waiting || state.submitting || state.recoveringTrainer
      || client.getQueryData<GameState>(queryKey)?.you.trainer) return
    trainerMove ??= { type: 'pick_trainer', payload: { trainerCardId: trainerDraft.trainer.id }, clientMoveId: newMoveId() }
    state.trainerError = ''
    state.waiting = true
    try {
      await submit(trainerMove, trainerMove.clientMoveId)
      trainerDraft.trainer = null
      trainerMove = null
    } catch {
      // The server may have accepted the move even if its response was lost.
      state.recoveringTrainer = true
      try {
        const latest = await fetchGameState(matchId, undefined, AbortSignal.timeout(5000))
        const cached = client.getQueryData<GameState>(queryKey)
        const next = cached && cached.stateVersion > latest.stateVersion ? cached : latest
        client.setQueryData<GameState>(queryKey, next)
        apply(next)
      } catch {
        const cached = client.getQueryData<GameState>(queryKey)
        if (cached) apply(cached)
        else state.waiting = false
      } finally {
        state.recoveringTrainer = false
      }
      if (!client.getQueryData<GameState>(queryKey)?.you.trainer) {
        state.trainerError = 'Не удалось подтвердить тренера. Повторите попытку.'
      }
    }
  }

  // ------------------------------ фаза бафов (черновик) ------------------------------
  function selectHand(card: EffectCard) {
    if (state.waiting || state.submitting || !state.me.handB.some((item) => item.id === card.id)) return
    state.sel = state.sel?.id === card.id ? null : card
  }

  function clearSelection() {
    state.sel = null
  }

  function isTarget(own: boolean) {
    return !!state.sel && !state.waiting && !state.submitting && ((state.sel.kind === 'buff' && own) || (state.sel.kind === 'debuff' && !own))
  }

  function applyTo(card: PlayerCard, own: boolean) {
    if (!isTarget(own) || !state.sel) return
    const effect = state.sel
    if (!state.me.handB.some((item) => item.id === effect.id) || draft.played.some((item) => item.card.id === effect.id)) return
    draft.played.push({ card: effect, target: card.id })
    state.me.played = [...draft.played]
    state.me.handB = state.me.handB.filter((item) => item.id !== effect.id)
    state.sel = null
  }

  function undo(played: { card: EffectCard; target: number }) {
    if (state.waiting || state.submitting) return
    const selected = draft.played.find((item) => item.card.id === played.card.id)
    if (!selected) return
    draft.played = draft.played.filter((item) => item.card.id !== played.card.id)
    state.me.played = [...draft.played]
    state.me.handB = [...state.me.handB, selected.card]
  }

  function ready() {
    if (state.waiting) return
    state.sel = null
    state.waiting = true
    const effects = draft.played.map((item) => ({ cardId: item.card.id, targetId: item.target }))
    void submit({ type: 'play_buffs', payload: { effects } }).then(() => {
      draft.played = []
    })
  }

  // ------------------------------ расчёт раунда ------------------------------
  function afterReveal() {
    if (state.matchOver || !state.reveal) return
    ackedRounds.add(state.round)
    state.refillStep = 1
    state.discarded = null
    state.placed = []
    state.screen = 'refill'
  }

  // ------------------------------ добор ------------------------------
  function discard(card: PlayerCard) {
    if (state.waiting || state.submitting) return
    if (state.refillStep === 1) state.discarded = state.discarded?.id === card.id ? null : card
  }

  function place(card: PlayerCard) {
    if (state.refillStep !== 2 || state.waiting || state.submitting) return
    const index = state.placed.findIndex((item) => item.id === card.id)
    if (index >= 0) state.placed.splice(index, 1)
    else if (state.placed.length < 2) state.placed.push(card)
  }

  function refillForward() {
    if (!state.discarded || state.waiting || state.submitting) return
    state.refillStep = 2
  }

  function refillBack() {
    if (state.waiting || state.submitting) return
    state.refillStep = 1
    state.placed = []
  }

  function nextRound() {
    if (!state.discarded || state.placed.length < 2 || state.submitting || state.waiting) return
    const discarded = state.discarded
    const placedIds = state.placed.map((card) => card.id)
    void submit({ type: 'refill', payload: { discardedCardId: discarded.id, placedCardIds: placedIds } }).then(() => {
      state.refillStep = 1
      state.discarded = null
      state.placed = []
    })
  }

  // ------------------------------ сдача ------------------------------
  function surrender() {
    void surrenderMatch(matchId).then((next) => {
      client.setQueryData<GameState>(queryKey, next)
      apply(next)
    })
  }

  const meCalc = computed<Strength>(() => calcStrength(state.me, state.op))
  const opCalc = computed<Strength>(() => calcStrength(state.op, state.me))
  const lastRound = computed<RoundRecord | null>(() => state.history[state.history.length - 1] ?? null)

  return {
    state,
    meCalc,
    opCalc,
    lastRound,
    secondsLeft,
    matchOver: computed(() => state.matchOver),
    reveal: computed(() => state.reveal),
    selectTrainer,
    startFirstRound,
    selectHand,
    clearSelection,
    isTarget,
    applyTo,
    undo,
    ready,
    afterReveal,
    discard,
    place,
    refillForward,
    refillBack,
    nextRound,
    surrender,
  }
}

export type OnlineGame = ReturnType<typeof useOnlineGame>
