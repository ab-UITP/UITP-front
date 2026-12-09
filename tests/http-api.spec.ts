import { afterEach, describe, expect, it, vi } from 'vitest'
import { request, postJson, ApiError } from '../src/common/utilities/http'
import { fetchMe, login, register, logout } from '../src/modules/Account/api/authApi'
import { fetchGameState, sendMove, surrenderMatch } from '../src/modules/Game/api/gameApi'
import { createMatch, joinMatch, leaveMatch, fetchMatchState } from '../src/modules/Match/api/matchApi'
import { fetchHealth } from '../src/modules/Connection/api/healthApi'
afterEach(()=>vi.unstubAllGlobals())
function response(body: unknown, status=200) {
  const fetch=vi.fn().mockResolvedValue(new Response(JSON.stringify(body),{status,headers:{'Content-Type':'application/json'}}))
  vi.stubGlobal('fetch',fetch);return fetch
}
describe('HTTP and API contracts',()=>{
  it('passes the cancellation signal and constructs the API base',async()=>{
    const fetch=response({ok:true}),signal=new AbortController().signal
    await request('/health',{signal});expect(fetch).toHaveBeenCalledWith('/api/v1/health',{signal})
  })
  it('sends JSON with the correct content type',async()=>{
    const fetch=response({ok:true});await postJson('/test',{name:'Игрок'})
    expect(fetch).toHaveBeenCalledWith('/api/v1/test',{method:'POST',headers:{'Content-Type':'application/json'},body:'{"name":"Игрок"}'})
  })
  it('preserves status, code and message in API errors',async()=>{
    response({error:'MATCH_FULL',message:'Already full'},409)
    await expect(request('/test')).rejects.toMatchObject({status:409,code:'MATCH_FULL',message:'Already full'})
  })
  it('provides safe fallbacks for non-JSON error pages',async()=>{
    vi.stubGlobal('fetch',vi.fn().mockResolvedValue(new Response('<h1>Bad gateway</h1>',{status:502})))
    await expect(request('/test')).rejects.toMatchObject({status:502,code:'UNKNOWN'})
  })
  it('returns null for an unauthenticated me, but propagates server outages',async()=>{
    response({error:'UNAUTHORIZED'},401);expect(await fetchMe()).toBeNull()
    response({error:'INTERNAL'},500);await expect(fetchMe()).rejects.toBeInstanceOf(ApiError)
  })
  it.each([['login',login],['register',register]] as const)('sends %s credentials without altering the password',async(action,call)=>{
    const fetch=response({name:'Alice'});await call({name:'Alice',password:'  password  '})
    expect(fetch.mock.calls[0]?.[0]).toBe(`/api/v1/auth/${action}`)
    expect(JSON.parse(fetch.mock.calls[0]?.[1].body)).toEqual({name:'Alice',password:'  password  '})
  })
  it('logs out and sends match actions to their documented endpoints',async()=>{
    const fetch=response({ok:true});await logout();await createMatch();await joinMatch('id','A&B');await leaveMatch('id');await surrenderMatch('id')
    expect(fetch.mock.calls.map(c=>c[0])).toEqual(['/api/v1/auth/logout','/api/v1/matches','/api/v1/matches/id/join','/api/v1/matches/id/leave','/api/v1/matches/id/surrender'])
    expect(JSON.parse(fetch.mock.calls[2]?.[1].body)).toEqual({code:'A&B'})
  })
  it('encodes invitation query and preserves since=0',async()=>{
    const fetch=response({});const signal=new AbortController().signal
    await fetchMatchState('id','A&B',0,signal)
    const url=new URL(fetch.mock.calls[0]?.[0],'http://localhost')
    expect(url.searchParams.get('code')).toBe('A&B');expect(url.searchParams.get('since')).toBe('0')
  })
  it('online game state forwards version and moves preserve clientMoveId',async()=>{
    const fetch=response({});await fetchGameState('id',3);await sendMove('id',{type:'play_buffs',clientMoveId:'stable-id',payload:{effects:[]}})
    expect(fetch.mock.calls[0]?.[0]).toContain('since=3')
    expect(JSON.parse(fetch.mock.calls[1]?.[1].body).clientMoveId).toBe('stable-id')
  })
  it('health rejects an unsuccessful health response',async()=>{
    response({ok:false},503);await expect(fetchHealth()).rejects.toBeInstanceOf(Error)
  })
})
