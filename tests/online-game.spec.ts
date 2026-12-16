import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h } from 'vue'
import { mount, flushPromises } from '@vue/test-utils'
import { QueryClient, VueQueryPlugin } from '@tanstack/vue-query'
import { useOnlineGame } from '../src/modules/Game/composables/useOnlineGame'
import { fetchGameState, sendMove, surrenderMatch } from '../src/modules/Game/api/gameApi'
import { gameState } from './fixtures'
import type { GameState } from '../src/modules/Game/api/gameApi'
vi.mock('../src/modules/Game/api/gameApi',()=>({fetchGameState:vi.fn(),sendMove:vi.fn(),surrenderMatch:vi.fn()}))
let client:QueryClient,game:ReturnType<typeof useOnlineGame>,wrapper:ReturnType<typeof mount>
beforeEach(()=>{
  vi.mocked(fetchGameState).mockImplementation(()=>new Promise(()=>{}))
  client=new QueryClient({defaultOptions:{queries:{retry:false}}})
  wrapper=mount(defineComponent({setup(){game=useOnlineGame('match');return()=>h('div')}}),{global:{plugins:[[VueQueryPlugin,{queryClient:client}]]}})
})
afterEach(()=>{wrapper.unmount();client.clear();vi.clearAllMocks()})
async function apply(s:GameState){client.setQueryData(['game','match'],s);await flushPromises()}
describe('Online game state and actions',()=>{
  it('starts loading and requests server state',()=>{expect(game.state.loading).toBe(true);expect(fetchGameState).toHaveBeenCalled()})
  it('renders own and hidden opponent state from server',async()=>{
    await apply(gameState());expect(game.state.screen).toBe('round');expect(game.state.op.handB).toHaveLength(2)
    expect(game.state.op.handB.every(c=>c.name===''&&c.id<0)).toBe(true)
    expect(game.state.loading).toBe(false)
  })
  it('maps both players score according to seat',async()=>{
    const s=gameState({scores:[2,1]});await apply(s);expect(game.state.me.wins).toBe(2);expect(game.state.op.wins).toBe(1)
  })
  it('selects and unselects a draft effect without a request',async()=>{
    await apply(gameState());const card=game.state.me.handB[0]!
    game.selectHand(card);expect(game.state.sel?.id).toBe(card.id);game.selectHand(card);expect(game.state.sel).toBeNull()
    expect(sendMove).not.toHaveBeenCalled()
  })
  it.each([['buff',true,false],['debuff',false,true]] as const)('restricts %s target side',async(kind,own,opponent)=>{
    await apply(gameState());game.selectHand(game.state.me.handB.find(c=>c.kind===kind)!)
    expect(game.isTarget(true)).toBe(own);expect(game.isTarget(false)).toBe(opponent)
  })
  it('applies an effect once to the draft and undo restores it',async()=>{
    await apply(gameState());game.selectHand(game.state.me.handB[0]!);game.applyTo(game.state.me.table[0]!,true)
    expect(game.meCalc.value.buffs).toBe(3)
    expect(game.state.me.played).toHaveLength(1);expect(game.state.me.handB).toHaveLength(1)
    expect(game.meCalc.value.buffs).toBe(3)
    game.undo(game.state.me.played[0]!);expect(game.state.me.handB).toHaveLength(2);expect(game.state.me.played).toHaveLength(0)
  })
  it('cannot apply a buff to opponent or edit confirmed effects',async()=>{
    await apply(gameState());game.selectHand(game.state.me.handB[0]!);game.applyTo(game.state.op.table[0]!,false)
    expect(game.state.me.played).toHaveLength(0);game.state.waiting=true;expect(game.isTarget(true)).toBe(false)
  })
  it('F01: poll updates preserve a draft exactly once and repeated undo cannot duplicate a card',async()=>{
    await apply(gameState());const card=game.state.me.handB[0]!
    game.selectHand(card);game.applyTo(game.state.me.table[0]!,true)
    await apply(gameState({stateVersion:2,opponentOnline:false}))
    expect(game.state.me.played).toHaveLength(1);expect(game.meCalc.value.buffs).toBe(3)
    game.selectHand(card);game.applyTo(game.state.me.table[0]!,true)
    expect(game.state.me.played).toHaveLength(1)
    const played=game.state.me.played[0]!
    game.undo(played);game.undo(played)
    expect(game.state.me.handB.filter(item=>item.id===card.id)).toHaveLength(1)
    expect(game.meCalc.value.buffs).toBe(0)
    game.selectHand(card);game.applyTo(game.state.me.table[0]!,true)
    expect(game.meCalc.value.buffs).toBe(3);expect(game.state.me.played).toHaveLength(1)
  })
  it('F01: a new round discards old effects and selections',async()=>{
    await apply(gameState());game.selectHand(game.state.me.handB[0]!);game.applyTo(game.state.me.table[0]!,true)
    game.selectHand(game.state.me.handB[0]!)
    await apply(gameState({round:2,stateVersion:2}))
    expect(game.state.sel).toBeNull();expect(game.state.me.played).toHaveLength(0)
    expect(game.state.me.handB).toHaveLength(2);expect(game.meCalc.value.buffs).toBe(0)
  })
  it('F01: server-confirmed effects replace the draft without doubling',async()=>{
    const s=gameState();await apply(s)
    game.selectHand(game.state.me.handB[0]!);game.applyTo(game.state.me.table[0]!,true)
    vi.mocked(sendMove).mockResolvedValue(gameState({stateVersion:2,you:{...s.you,submitted:true,handB:[s.you.handB[1]!],played:[{card:s.you.handB[0]!,target:1}]}}))
    game.ready();await flushPromises()
    expect(game.state.me.played).toHaveLength(1);expect(game.meCalc.value.buffs).toBe(3)
    game.undo(game.state.me.played[0]!);expect(game.state.me.played).toHaveLength(1)
  })
  it.each([
    [null,'draw',false,true], [1,'score',false,false], [0,'score',true,false],
    [1,'surrender',false,false], [null,'cancelled',false,false],
  ] as const)('F02: uses server outcome winner=%s reason=%s',async(winnerSeat,reason,youWon,isDraw)=>{
    await apply(gameState({phase:'FINISHED',status:'CLOSED',finished:{winnerSeat,reason,youWon,resultReason:'Результат матча'}}))
    expect(game.state.isDraw).toBe(isDraw);expect(game.state.iWon).toBe(youWon)
  })
  it('submits a trainer once and includes a UUID move id',async()=>{
    const s=gameState({phase:'TRAINER_PICK'});await apply(s)
    const deferred=new Promise<GameState>(()=>{});vi.mocked(sendMove).mockReturnValue(deferred)
    game.selectTrainer(game.state.me.trainers[0]!);game.startFirstRound();game.startFirstRound()
    expect(sendMove).toHaveBeenCalledTimes(1)
    expect(vi.mocked(sendMove).mock.calls[0]?.[1]).toMatchObject({type:'pick_trainer',payload:{trainerCardId:10}})
    expect(vi.mocked(sendMove).mock.calls[0]?.[1].clientMoveId).toMatch(/^[0-9a-f-]{36}$/)
  })
  it('does not submit without a selected trainer',async()=>{await apply(gameState({phase:'TRAINER_PICK'}));game.startFirstRound();expect(sendMove).not.toHaveBeenCalled()})
  it('F04: a rejected trainer can be retried with the same move id',async()=>{
    const s=gameState({phase:'TRAINER_PICK'});await apply(s)
    vi.mocked(fetchGameState).mockImplementation((_id,since)=>since===undefined?Promise.resolve(s):new Promise(()=>{}))
    const accepted=gameState({phase:'TRAINER_PICK',stateVersion:2,you:{...s.you,trainer:s.you.trainers[0]!}})
    vi.mocked(sendMove).mockRejectedValueOnce(new Error('503')).mockResolvedValueOnce(accepted)
    game.selectTrainer(game.state.me.trainers[0]!)
    await game.startFirstRound()
    expect(game.state.waiting).toBe(false);expect(game.state.submitting).toBe(false)
    expect(game.state.trainerError).toContain('Повторите');expect(game.state.me.trainer?.id).toBe(10)
    await game.startFirstRound()
    expect(sendMove).toHaveBeenCalledTimes(2)
    expect(vi.mocked(sendMove).mock.calls[1]![1]).toEqual(vi.mocked(sendMove).mock.calls[0]![1])
    expect(game.state.waiting).toBe(true);expect(game.state.trainerError).toBe('')
    await game.startFirstRound();expect(sendMove).toHaveBeenCalledTimes(2)
  })
  it('F04: lost responses are reconciled without resending an accepted trainer',async()=>{
    const s=gameState({phase:'TRAINER_PICK'});await apply(s)
    const accepted=gameState({phase:'TRAINER_PICK',stateVersion:2,you:{...s.you,trainer:s.you.trainers[0]!}})
    vi.mocked(sendMove).mockRejectedValueOnce(new TypeError('Failed to fetch'))
    vi.mocked(fetchGameState).mockImplementation((_id,since)=>since===undefined?Promise.resolve(accepted):new Promise(()=>{}))
    game.selectTrainer(game.state.me.trainers[0]!)
    await game.startFirstRound()
    expect(game.state.waiting).toBe(true);expect(game.state.trainerError).toBe('')
    await game.startFirstRound();expect(sendMove).toHaveBeenCalledTimes(1)
  })
  it('F04: failed resynchronization unlocks retry and preserves its identity',async()=>{
    const s=gameState({phase:'TRAINER_PICK'});await apply(s)
    vi.mocked(sendMove).mockRejectedValue(new TypeError('Offline'))
    vi.mocked(fetchGameState).mockImplementation((_id,since)=>since===undefined?Promise.reject(new TypeError('Offline')):new Promise(()=>{}))
    game.selectTrainer(game.state.me.trainers[0]!)
    await game.startFirstRound();await game.startFirstRound()
    expect(game.state.waiting).toBe(false);expect(game.state.recoveringTrainer).toBe(false)
    expect(game.state.trainerError).toContain('Повторите')
    expect(vi.mocked(sendMove).mock.calls[1]![1]).toEqual(vi.mocked(sendMove).mock.calls[0]![1])
  })
  it('F04: resynchronization keeps a newer confirmation from long-poll',async()=>{
    const s=gameState({phase:'TRAINER_PICK'});await apply(s)
    let rejectMove!:(error:Error)=>void
    vi.mocked(sendMove).mockImplementation(()=>new Promise((_resolve,reject)=>{rejectMove=reject}))
    vi.mocked(fetchGameState).mockImplementation((_id,since)=>since===undefined?Promise.resolve(s):new Promise(()=>{}))
    game.selectTrainer(game.state.me.trainers[0]!)
    const attempt=game.startFirstRound()
    await apply(gameState({phase:'TRAINER_PICK',stateVersion:3,you:{...s.you,trainer:s.you.trainers[0]!}}))
    rejectMove(new Error('Response lost'));await attempt
    expect(game.state.waiting).toBe(true);expect(game.state.trainerError).toBe('')
    expect(client.getQueryData<GameState>(['game','match'])?.stateVersion).toBe(3)
    await game.startFirstRound();expect(sendMove).toHaveBeenCalledTimes(1)
  })
  it('F04: pending requests block changes of trainer and duplicate submission',async()=>{
    const s=gameState({phase:'TRAINER_PICK'});await apply(s)
    vi.mocked(sendMove).mockImplementation(()=>new Promise(()=>{}))
    game.selectTrainer(game.state.me.trainers[0]!);game.startFirstRound()
    // An unrelated poll can clear waiting while the POST is still in flight.
    await apply(gameState({phase:'TRAINER_PICK',stateVersion:2}))
    game.selectTrainer({...game.state.me.trainers[0]!,id:99});game.startFirstRound()
    expect(game.state.me.trainer?.id).toBe(10);expect(sendMove).toHaveBeenCalledTimes(1)
  })
  it('sends prepared effects only once while waiting',async()=>{
    await apply(gameState());vi.mocked(sendMove).mockImplementation(()=>new Promise(()=>{}))
    game.selectHand(game.state.me.handB[0]!);game.applyTo(game.state.me.table[0]!,true);game.ready();game.ready()
    expect(sendMove).toHaveBeenCalledTimes(1)
    expect(vi.mocked(sendMove).mock.calls[0]?.[1].payload).toEqual({effects:[{cardId:4,targetId:1}]})
    expect(game.state.waiting).toBe(true)
  })
  it('switches to refill and requires one discard and two placements',async()=>{
    await apply(gameState({phase:'REFILL'}));expect(game.state.screen).toBe('refill')
    game.nextRound();expect(sendMove).not.toHaveBeenCalled()
    game.discard(game.state.me.table[0]!);game.refillForward();game.place(game.state.me.handP[0]!);game.nextRound();expect(sendMove).not.toHaveBeenCalled()
    game.place(game.state.me.handP[1]!);vi.mocked(sendMove).mockImplementation(()=>new Promise(()=>{}));game.nextRound();game.nextRound()
    expect(sendMove).toHaveBeenCalledTimes(1);expect(vi.mocked(sendMove).mock.calls[0]?.[1].payload).toEqual({discardedCardId:1,placedCardIds:[2,3]})
  })
  it('refill back clears placements, toggling discard clears selection',async()=>{
    await apply(gameState({phase:'REFILL'}));const card=game.state.me.table[0]!
    game.discard(card);game.discard(card);expect(game.state.discarded).toBeNull()
    game.refillForward();game.place(game.state.me.handP[0]!);game.refillBack();expect(game.state.placed).toHaveLength(0);expect(game.state.refillStep).toBe(1)
  })
  it.each(['submitting','waiting'] as const)('F03: refill actions cannot change a %s move',async(flag)=>{
    await apply(gameState({phase:'REFILL'}))
    game.discard(game.state.me.table[0]!);game.refillForward()
    game.place(game.state.me.handP[0]!);game.place(game.state.me.handP[1]!)
    const discarded=game.state.discarded?.id,placed=game.state.placed.map(card=>card.id)
    game.state[flag]=true
    game.place(game.state.me.handP[0]!);game.discard(game.state.me.table[0]!)
    game.refillBack();game.refillForward();game.nextRound()
    expect(game.state.discarded?.id).toBe(discarded)
    expect(game.state.placed.map(card=>card.id)).toEqual(placed)
    expect(game.state.refillStep).toBe(2);expect(sendMove).not.toHaveBeenCalled()
  })
  it('successful surrender consumes server winner and reason',async()=>{
    await apply(gameState());vi.mocked(surrenderMatch).mockResolvedValue(gameState({phase:'FINISHED',status:'CLOSED',finished:{winnerSeat:1,reason:'surrender',youWon:false,resultReason:'Вы сдались'}}))
    game.surrender();await flushPromises();expect(game.state.screen).toBe('result');expect(game.state.resultReason).toBe('Вы сдались');expect(game.state.iWon).toBe(false)
  })
  it('server deadline is clamped at zero and hidden after finish',async()=>{
    await apply(gameState({deadline:new Date(Date.now()-1000).toISOString()}));expect(game.secondsLeft.value).toBe(0)
    await apply(gameState({phase:'FINISHED',status:'CLOSED'}));expect(game.secondsLeft.value).toBeNull()
  })
  it('disposes its timer on unmount',()=>{
    const spy=vi.spyOn(globalThis,'clearInterval');wrapper.unmount();expect(spy).toHaveBeenCalled();spy.mockRestore()
  })
})
