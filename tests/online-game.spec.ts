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
  it('submits a trainer once and includes a UUID move id',async()=>{
    const s=gameState({phase:'TRAINER_PICK'});await apply(s)
    const deferred=new Promise<GameState>(()=>{});vi.mocked(sendMove).mockReturnValue(deferred)
    game.selectTrainer(game.state.me.trainers[0]!);game.startFirstRound();game.startFirstRound()
    expect(sendMove).toHaveBeenCalledTimes(1)
    expect(vi.mocked(sendMove).mock.calls[0]?.[1]).toMatchObject({type:'pick_trainer',payload:{trainerCardId:10}})
    expect(vi.mocked(sendMove).mock.calls[0]?.[1].clientMoveId).toMatch(/^[0-9a-f-]{36}$/)
  })
  it('does not submit without a selected trainer',async()=>{await apply(gameState({phase:'TRAINER_PICK'}));game.startFirstRound();expect(sendMove).not.toHaveBeenCalled()})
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
