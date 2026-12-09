import { afterEach,beforeEach,expect,it,vi } from 'vitest'
import { mount,flushPromises,type VueWrapper } from '@vue/test-utils'
import { createMemoryHistory,createRouter,type Router } from 'vue-router'
import { QueryClient,VueQueryPlugin } from '@tanstack/vue-query'
import PrimeVue from 'primevue/config'
import App from '../src/app/App.vue'
import Home from '../src/pages/index.vue'
import Match from '../src/pages/m/[id].vue'
import NotFound from '../src/pages/[...404].vue'
import { fetchMe } from '../src/modules/Account/api/authApi'
import { fetchHealth } from '../src/modules/Connection/api/healthApi'
import { createMatch,fetchMatchState,joinMatch,leaveMatch } from '../src/modules/Match/api/matchApi'
import { fetchGameState,surrenderMatch } from '../src/modules/Game/api/gameApi'
import { gameState } from './fixtures'
vi.mock('../src/modules/Account/api/authApi',()=>({fetchMe:vi.fn(),register:vi.fn(),login:vi.fn(),logout:vi.fn()}))
vi.mock('../src/modules/Connection/api/healthApi',()=>({fetchHealth:vi.fn()}))
vi.mock('../src/modules/Match/api/matchApi',()=>({createMatch:vi.fn(),fetchMatchState:vi.fn(),joinMatch:vi.fn(),leaveMatch:vi.fn()}))
vi.mock('../src/modules/Game/api/gameApi',()=>({fetchGameState:vi.fn(),sendMove:vi.fn(),surrenderMatch:vi.fn()}))
let client:QueryClient,router:Router,w:VueWrapper
const id='00000000-0000-4000-8000-000000000001'
beforeEach(()=>{
  client=new QueryClient({defaultOptions:{queries:{retry:false}}});router=createRouter({history:createMemoryHistory(),routes:[{path:'/',name:'home',component:Home},{path:'/m/:id',name:'match',component:Match},{path:'/:pathMatch(.*)*',component:NotFound}]})
  vi.mocked(fetchMe).mockResolvedValue({name:'Alice'});vi.mocked(fetchHealth).mockResolvedValue({ok:true})
  vi.mocked(fetchMatchState).mockImplementation(()=>new Promise(()=>{}));vi.mocked(fetchGameState).mockImplementation(()=>new Promise(()=>{}));vi.mocked(leaveMatch).mockResolvedValue({ok:true})
})
afterEach(()=>{w?.unmount();client.clear();vi.resetAllMocks();document.body.innerHTML=''})
async function open(path='/'){
  await router.push(path);await router.isReady()
  w=mount(App,{attachTo:document.body,global:{plugins:[router,PrimeVue,[VueQueryPlugin,{queryClient:client}]]}});await flushPromises()
}
async function matchState(s:ReturnType<typeof gameState>){client.setQueryData(['match',id],s);await flushPromises()}
it('APP: guest sees registration; authenticated player sees their name',async()=>{
  vi.mocked(fetchMe).mockResolvedValue(null);await open();expect(w.text()).toContain('Создайте аккаунт')
  client.setQueryData(['me'],{name:'Alice'});await flushPromises();expect(w.text()).toContain('Привет, Alice')
})
it('APP: creation preserves invitation token in route',async()=>{
  vi.mocked(createMatch).mockResolvedValue({...gameState({inviteLink:`http://localhost/m/${id}?code=ABC123`}),hostName:'Alice'})
  await open();await w.findAll('button').find(b=>b.text()==='Создать матч')!.trigger('click');await flushPromises()
  expect(router.currentRoute.value.path).toBe(`/m/${id}`);expect(router.currentRoute.value.query.code).toBe('ABC123')
})
it('APP: invitation route asks an unauthenticated user to log in',async()=>{
  vi.mocked(fetchMe).mockResolvedValue(null);await open(`/m/${id}?code=abc123`);expect(w.text()).toContain('Создайте аккаунт');expect(fetchMatchState).not.toHaveBeenCalled()
})
it('APP: lobby renders complete invitation and cancel returns to menu',async()=>{
  await open(`/m/${id}?code=abc123`);await matchState(gameState({status:'WAITING',youAre:'host'}))
  expect(w.get('#invite').element).toHaveProperty('value',expect.stringContaining('code=ABC123'))
  await w.findAll('button').find(b=>b.text()==='Отменить матч')!.trigger('click');await flushPromises()
  expect(leaveMatch).toHaveBeenCalledWith(id);expect(router.currentRoute.value.path).toBe('/')
})
it('APP: closed invitation offers a return to menu',async()=>{
  await open(`/m/${id}`);await matchState(gameState({status:'CLOSED',youAre:null}))
  expect(w.text()).toContain('Матч отменён');await w.findAll('button').find(b=>b.text()==='В меню')!.trigger('click');await flushPromises();expect(router.currentRoute.value.path).toBe('/')
})
it('APP: 404 route explains the missing page',async()=>{await open('/unknown-page');expect(w.text()).toMatch(/404|не найдена/i)})
it('APP: joining transitions from invitation through found screen to game, and cancellation leaves playing intact',async()=>{
  vi.mocked(joinMatch).mockResolvedValue({...gameState({youAre:'guest'}),hostName:'Alice'})
  await open(`/m/${id}?code=ABC123`);await matchState(gameState({youAre:null,status:'WAITING'}))
  await w.findAll('button').find(b=>b.text()==='Присоединиться')!.trigger('click');await flushPromises()
  expect(joinMatch).toHaveBeenCalledWith(id,'ABC123')
  await vi.waitFor(()=>expect(fetchGameState).toHaveBeenCalled(),{timeout:3500})
  client.setQueryData(['game',id],gameState());await vi.waitFor(()=>expect(w.text()).toContain('Готово, вскрываем'))
  await w.findAll('button').find(b=>b.text()==='Сдаться')!.trigger('click');await flushPromises()
  expect(document.body.textContent).toContain('Продолжить игру')
  const cancel=document.body.querySelectorAll('button');const button=Array.from(cancel).find(b=>b.textContent==='Продолжить игру')!;button.click();await flushPromises();expect(surrenderMatch).not.toHaveBeenCalled()
})
