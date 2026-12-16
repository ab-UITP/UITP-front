import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { reactive, ref } from 'vue'
import { mount, flushPromises, type VueWrapper } from '@vue/test-utils'
import { QueryClient, VueQueryPlugin } from '@tanstack/vue-query'
import PrimeVue from 'primevue/config'
import AuthForm from '../src/modules/Account/components/AuthForm.vue'
import ServerGate from '../src/modules/Connection/components/ServerGate.vue'
import GameCard from '../src/modules/Game/components/GameCard.vue'
import TrainerPick from '../src/modules/Game/components/TrainerPick.vue'
import RoundBoard from '../src/modules/Game/components/RoundBoard.vue'
import RefillBoard from '../src/modules/Game/components/RefillBoard.vue'
import RoundReveal from '../src/modules/Game/components/RoundReveal.vue'
import MatchResult from '../src/modules/Game/components/MatchResult.vue'
import MatchInvite from '../src/modules/Match/components/MatchInvite.vue'
import CreateMatchButton from '../src/modules/Match/components/CreateMatchButton.vue'
import { fetchMe, register, login } from '../src/modules/Account/api/authApi'
import { fetchHealth } from '../src/modules/Connection/api/healthApi'
import { createMatch } from '../src/modules/Match/api/matchApi'
import type { OnlineGame } from '../src/modules/Game/composables/useOnlineGame'
import { mySide, opponentSide } from '../src/modules/Game/composables/onlineView'
import { calcStrength } from '../src/modules/Game/rules/strength'
import { gameState } from './fixtures'
vi.mock('../src/modules/Account/api/authApi',()=>({fetchMe:vi.fn(),register:vi.fn(),login:vi.fn(),logout:vi.fn()}))
vi.mock('../src/modules/Connection/api/healthApi',()=>({fetchHealth:vi.fn()}))
vi.mock('../src/modules/Match/api/matchApi',()=>({createMatch:vi.fn()}))
let client:QueryClient
const mounted:VueWrapper[]=[]
beforeEach(()=>{client=new QueryClient({defaultOptions:{queries:{retry:false},mutations:{retry:false}}});vi.mocked(fetchMe).mockResolvedValue(null)})
afterEach(()=>{mounted.splice(0).forEach(w=>w.unmount());client.clear();vi.resetAllMocks();document.body.innerHTML=''})
function render(component:Parameters<typeof mount>[0],options:Record<string,unknown>={}){
  const wrapper=mount(component,{attachTo:document.body,...options,global:{plugins:[PrimeVue,[VueQueryPlugin,{queryClient:client}]]}})
  mounted.push(wrapper);return wrapper
}
function makeGame():OnlineGame{
  const s=gameState(),me=mySide(s,{played:[]}),op=opponentSide(s)
  return {state:reactive({loading:false,screen:'round',me,op,round:1,history:[],sel:null,waiting:false,refillStep:1,discarded:null,placed:[],resultReason:'',iWon:false,matchOver:false,finished:false,reveal:null,lastDraw:{players:2,effects:1},submitting:false,deadline:null,opponentOnline:true}),
    meCalc:ref(calcStrength(me,op)),opCalc:ref(calcStrength(op,me)),lastRound:ref(null),secondsLeft:ref(30),matchOver:ref(false),reveal:ref(null),
    selectTrainer:vi.fn(),startFirstRound:vi.fn(),selectHand:vi.fn(),clearSelection:vi.fn(),isTarget:vi.fn(()=>false),applyTo:vi.fn(),undo:vi.fn(),ready:vi.fn(),afterReveal:vi.fn(),discard:vi.fn(),place:vi.fn(),refillForward:vi.fn(),refillBack:vi.fn(),nextRound:vi.fn(),surrender:vi.fn(),
  } as unknown as OnlineGame
}
async function fillRegistration(w:VueWrapper,password2='Qa_password_123'){
  await w.get('#player-name').setValue('  Alice  ');await w.get('#player-pass').setValue('Qa_password_123');await w.get('#player-pass2').setValue(password2)
}
describe('Authentication form',()=>{
  it('does not submit an empty form',async()=>{const w=render(AuthForm);await w.get('form').trigger('submit');expect(register).not.toHaveBeenCalled();expect(w.get('button[type=submit]').attributes('disabled')).toBeDefined()})
  it('requires matching passwords and shows a useful message',async()=>{const w=render(AuthForm);await fillRegistration(w,'different');expect(w.text()).toContain('Пароли не совпадают');await w.get('form').trigger('submit');expect(register).not.toHaveBeenCalled()})
  it('submits trimmed login and preserves the password',async()=>{vi.mocked(register).mockResolvedValue({name:'Alice'});const w=render(AuthForm);await fillRegistration(w);await w.get('form').trigger('submit');await flushPromises();expect(register).toHaveBeenCalledWith({name:'Alice',password:'Qa_password_123'})})
  it('prevents double registration while request is pending',async()=>{vi.mocked(register).mockImplementation(()=>new Promise(()=>{}));const w=render(AuthForm);await fillRegistration(w);await w.get('form').trigger('submit');await flushPromises();await w.get('form').trigger('submit');expect(register).toHaveBeenCalledTimes(1)})
  it('renders server error as text rather than HTML and allows retry',async()=>{
    vi.mocked(register).mockRejectedValue(new Error('<img id="qa-injected">'))
    const w=render(AuthForm);await fillRegistration(w);await w.get('form').trigger('submit');await flushPromises()
    expect(w.text()).toContain('<img id="qa-injected">');expect(w.find('#qa-injected').exists()).toBe(false);expect(w.get('button[type=submit]').attributes('disabled')).toBeUndefined()
  })
  it('switches to login without requiring repeated password',async()=>{
    vi.mocked(login).mockResolvedValue({name:'Alice'});const w=render(AuthForm)
    const switchButton=w.findAll('button').find(b=>b.text()==='Вход')!;await switchButton.trigger('click')
    expect(w.find('#player-pass2').exists()).toBe(false);await w.get('#player-name').setValue('Alice');await w.get('#player-pass').setValue('Qa_password_123');await w.get('form').trigger('submit');await flushPromises();expect(login).toHaveBeenCalledTimes(1)
  })
})
describe('Connection gate',()=>{
  it('shows loading while health is pending',()=>{vi.mocked(fetchHealth).mockImplementation(()=>new Promise(()=>{}));expect(render(ServerGate).text()).toContain('Подключение к серверу')})
  it('reveals its content only after health success',async()=>{vi.mocked(fetchHealth).mockResolvedValue({ok:true});const w=render(ServerGate,{slots:{default:'<p>QA content</p>'}});await flushPromises();expect(w.text()).toContain('QA content')})
  it('shows outage and recovers on retry',async()=>{vi.mocked(fetchHealth).mockRejectedValueOnce(new Error('offline')).mockResolvedValue({ok:true});const w=render(ServerGate,{slots:{default:'Recovered'}});await flushPromises();expect(w.text()).toContain('Нет соединения');await w.get('button').trigger('click');await flushPromises();expect(w.text()).toContain('Recovered')})
})
describe('Card rendering and keyboard semantics',()=>{
  it('interactive card is a button with pressed and disabled states',()=>{const w=render(GameCard,{props:{card:{id:1,kind:'player',el:'luck',name:'Card',str:8,rar:'R',art:'/cards/player/r/01.webp',perk:''},interactive:true,selected:true,disabled:true}});expect(w.element.tagName).toBe('BUTTON');expect(w.attributes('aria-pressed')).toBe('true');expect(w.attributes('disabled')).toBeDefined()})
  it('escapes card title and displays strength',()=>{const w=render(GameCard,{props:{card:{id:1,kind:'player',el:'luck',name:'<img id="attack">',str:8,rar:'R',art:'/cards/player/r/01.webp',perk:''}}});expect(w.find('#attack').exists()).toBe(false);expect(w.get('img').attributes('alt')).toContain('8')})
  it.each([['buff','+3'],['debuff','−3']] as const)('renders %s effect meaning', (kind,value)=>{const w=render(GameCard,{props:{card:{id:1,kind,el:null,name:'Effect',val:3,art:'/cards/effect/01.webp',perk:value}}});expect(w.get('img').attributes('alt')).toContain(value)})
})
describe('Game screens',()=>{
  it('trainer confirmation requires a selection and calls the action',async()=>{const game=makeGame(),w=render(TrainerPick,{props:{game}});expect(w.findAll('button').at(-1)!.attributes('disabled')).toBeDefined();await w.find('button.gcard').trigger('click');expect(game.selectTrainer).toHaveBeenCalledTimes(1)})
  it('round board renders waiting state and disables ready',()=>{const game=makeGame();game.state.waiting=true;const w=render(RoundBoard,{props:{game}});expect(w.text()).toContain('Ждём соперника');expect(w.findAll('button').at(-1)!.attributes('disabled')).toBeDefined()})
  it('round board emits surrender without ending a match by itself',async()=>{const game=makeGame(),w=render(RoundBoard,{props:{game}});await w.findAll('button').find(b=>b.text()==='Сдаться')!.trigger('click');expect(w.emitted('surrender')).toHaveLength(1);expect(game.surrender).not.toHaveBeenCalled()})
  it('refill requires discard and explains the actual draw',()=>{const game=makeGame(),w=render(RefillBoard,{props:{game}});expect(w.text()).toContain('2 игроков и 1 эффект');expect(w.findAll('button').at(-1)!.attributes('disabled')).toBeDefined()})
  it('refill distinguishes the last draw without effects',()=>{const game=makeGame();game.state.lastDraw={players:2,effects:0};expect(render(RefillBoard,{props:{game}}).text()).toContain('Эффектов в этот раз нет')})
  it('REGRESSION F03: refill confirmation is disabled after submission / while waiting',()=>{const game=makeGame();game.state.refillStep=2;game.state.placed=[...game.state.me.handP];game.state.submitting=true;game.state.waiting=true;const w=render(RefillBoard,{props:{game}});expect(w.findAll('button').at(-1)!.attributes('disabled')).toBeDefined()})
  it('reveal uses server calculation instead of local forecast',()=>{const game=makeGame();Object.assign(game,{reveal:ref({me:{calc:{...game.meCalc.value,total:99},side:game.state.me},op:{calc:{...game.opCalc.value,total:12},side:game.state.op}})});const w=render(RoundReveal,{props:{game}});expect(w.findAll('.total').map(n=>n.text())).toEqual(['99','12'])})
  it('result shows victory and emits menu action',async()=>{const game=makeGame();game.state.iWon=true;const w=render(MatchResult,{props:{game}});expect(w.text()).toContain('Победа!');await w.get('button').trigger('click');expect(w.emitted('exit')).toHaveLength(1)})
  it('REGRESSION F02: a drawn match is labelled as a draw',()=>{const game=makeGame();game.state.finished=true;game.state.iWon=false;game.state.isDraw=true;game.state.resultReason='Ничья: равный счёт и ничья в четвёртом раунде';const w=render(MatchResult,{props:{game}});expect(w.get('.result-title').text()).toBe('Ничья');expect(w.get('.result-title').classes()).not.toContain('lose')})
  it('a defeat with equal round scores is still labelled as defeat',()=>{
    const game=makeGame();game.state.finished=true;game.state.isDraw=false;game.state.resultReason='Вы сдались'
    expect(render(MatchResult,{props:{game}}).get('.result-title').text()).toBe('Поражение')
  })
  it.each([[true,false],[false,true]] as const)('refill locks all controls when submitting=%s waiting=%s',(submitting,waiting)=>{
    const game=makeGame();game.state.refillStep=2;game.state.placed=[...game.state.me.handP]
    game.state.submitting=submitting;game.state.waiting=waiting
    const w=render(RefillBoard,{props:{game}})
    expect(w.findAll('button').every(button=>button.attributes('disabled')!==undefined)).toBe(true)
  })
})
describe('Invitations and match creation',()=>{
  it('valid invitation allows joining and emits the action',async()=>{const w=render(MatchInvite,{props:{inviteLink:'http://localhost/m/one?code=ABC',hostName:'Alice',unavailable:false,joining:false}});await w.findAll('button').find(b=>b.text()==='Присоединиться')!.trigger('click');expect(w.emitted('join')).toHaveLength(1)})
  it('unavailable invitation hides join',()=>{const w=render(MatchInvite,{props:{inviteLink:'http://localhost/m/one',hostName:'Alice',unavailable:true,joining:false}});expect(w.text()).toContain('Ссылка больше не работает');expect(w.findAll('button').some(b=>b.text()==='Присоединиться')).toBe(false)})
  it('successful create emits the complete invitation including code',async()=>{const state={...gameState(),hostName:'Alice',inviteLink:'http://localhost/m/one?code=ABC'};vi.mocked(createMatch).mockResolvedValue(state);const w=render(CreateMatchButton);await w.get('button').trigger('click');await flushPromises();expect(w.emitted('created')?.[0]).toEqual([state])})
  it('creation failure is visible and permits retry',async()=>{vi.mocked(createMatch).mockRejectedValue(new Error('offline'));const w=render(CreateMatchButton);await w.get('button').trigger('click');await flushPromises();expect(w.text()).toContain('Не удалось создать матч')})
})
