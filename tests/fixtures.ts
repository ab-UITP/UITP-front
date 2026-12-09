import type { GameState } from '../src/modules/Game/api/gameApi'
export function gameState(patch: Partial<GameState> = {}): GameState {
  return {
    matchId: '00000000-0000-4000-8000-000000000001', inviteLink: 'http://localhost/m/test', status: 'READY', closeReason: null,
    hostName: 'Alice', guestName: 'Bob', youAre: 'host', stateVersion: 1, phase: 'BUFFS', round: 1, contentVersion: 1, scores: [0,0],
    deadline: new Date(Date.now()+60000).toISOString(), opponentOnline: true, finished: null,
    you: { seat: 0, name: 'Alice', trainers: [{ id:10,alias:'coach',title:'Coach',kind:'trainer',el:null,rar:'R',art:'/cards/player/r/01.webp',perk:'',coef:1.25 }], trainer: null,
      table: [{id:1,alias:'one',title:'One',kind:'player',el:'luck',rar:'R',art:'/cards/player/r/01.webp',perk:'',str:8}],
      handP: [{id:2,alias:'two',title:'Two',kind:'player',el:'morality',rar:'R',art:'/cards/player/r/01.webp',perk:'',str:6},{id:3,alias:'three',title:'Three',kind:'player',el:'erudition',rar:'R',art:'/cards/player/r/01.webp',perk:'',str:9}],
      handB: [{id:4,alias:'buff',title:'Buff',kind:'buff',el:null,rar:'R',art:'/cards/player/r/01.webp',perk:'',val:3},{id:5,alias:'debuff',title:'Debuff',kind:'debuff',el:null,rar:'R',art:'/cards/player/r/01.webp',perk:'',val:2}],
      deck:{players:6,effects:2},played:[],submitted:false,refillDone:false },
    opponent:{seat:1,name:'Bob',trainer:null,table:[{id:21,alias:'op',title:'Opponent',kind:'player',el:'luck',rar:'R',art:'/cards/player/r/01.webp',perk:'',str:6}],handBCount:2,playedCount:0,submitted:false,refillDone:false},
    lastRound:null,rounds:[],lastDraw:null,...patch,
  }
}
