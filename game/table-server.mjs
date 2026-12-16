import {roomAccess,authorizeRoomJoin,displayRoomName,inviteFor,ROOM_IDLE_MS,MAX_ROOMS,ONLINE_MS,publicPlayerId,kickSeat} from './server.mjs';
import {landlordStart,landlordMove,landlordView} from './landlord.mjs';
import {mahjongStart,mahjongMove,mahjongView,resolveMahjong,advanceMahjongSetup,mahjongRules} from './mahjong.mjs';
import {gomokuStart,gomokuMove,gomokuView} from './gomoku.mjs';
import {soupStart,soupMove,soupView,warmSoup} from './soup.mjs';
import {undercoverStart,undercoverMove,undercoverView,advanceUndercover} from './undercover.mjs';
import {pokerStart,pokerMove,pokerView,pokerTransfer} from './poker.mjs';
import {trpgStart,trpgMove,trpgView,runTrpgNarration} from './trpg.mjs';
import {botModes,botMove} from './table-bots.mjs';
const ROOM_SIZE={landlord:3,mahjong:4,gomoku:2,soup:8,poker:8,undercover:8,trpg:8};
const alternateRule={landlord:'no-spring',mahjong:'self-draw',gomoku:'exact-five'};
const engines={
  trpg:{start:trpgStart,move:trpgMove,view:trpgView},
  landlord:{start:landlordStart,move:landlordMove,view:landlordView},
  mahjong:{start:mahjongStart,move:mahjongMove,view:mahjongView},
  gomoku:{start:gomokuStart,move:gomokuMove,view:gomokuView},
  soup:{start:soupStart,move:soupMove,view:soupView},
  undercover:{start:undercoverStart,move:undercoverMove,view:undercoverView},
  poker:{start:pokerStart,move:pokerMove,view:pokerView}
};
const assert=(condition,message)=>{if(!condition) throw new Error(message);};
const uid=()=>crypto.randomUUID();
const clean=(s,length)=>typeof s==='string'?s.trim().slice(0,length):'';
const minimumPlayers={soup:1,poker:2,undercover:3,trpg:2};
const defaults={rounds:4,rule:'standard'};
const tableSettings=room=>({...defaults,...room.settings});
function parseSettings(mode,input,prior=defaults) {
  if(mode==='trpg') return {};
  if(mode==='poker') {
    const initialChips=Number(input.initialChips??prior.initialChips??1000);
    assert(Number.isInteger(initialChips)&&initialChips>=100&&initialChips<=100000,'初始筹码须为 100–100000 的整数');
    return {initialChips};
  }
  const rounds=Number(input.rounds??prior.rounds);
  const rule=input.rule??prior.rule;
  assert(Number.isInteger(rounds)&&rounds>=1&&rounds<=16,'局数须为 1–16 局');
  assert(mode==='mahjong'?mahjongRules.includes(rule):rule==='standard'||(Object.hasOwn(alternateRule,mode)&&rule===alternateRule[mode]),'请选择可用的规则');
  if(mode==='undercover'){
    const spyCount=Number(input.spyCount??prior.spyCount??1);
    const whiteboard=input.whiteboard??prior.whiteboard??false;
    assert(Number.isInteger(spyCount)&&spyCount>=1&&spyCount<=3,'卧底人数须为 1–3 人');
    assert(typeof whiteboard==='boolean','白板设置无效');
    return {rounds,rule,spyCount,whiteboard};
  }
  return {rounds,rule};
}
function shuffle(items) {
  const seeds=crypto.getRandomValues(new Uint32Array(items.length));
  for(let i=items.length-1;i>0;i--){const j=seeds[i]%(i+1);[items[i],items[j]]=[items[j],items[i]];}
  return items;
}
function finish(room,deltas,summary){
  room.phase='results';
  room.players.forEach((player,seat)=>{player.score+=deltas[seat];});
  room.result={deltas,summary};
}
const kit=now=>({now,assert,shuffle,finish});
function narrateTrpg(room,store){
  if(room.mode==='trpg'&&room.phase==='play'){
    void runTrpgNarration(store,room,{finish,cutoff:()=>Date.now()-ROOM_IDLE_MS})
      ?.catch(()=>console.warn('TRPG narration could not be saved'));
  }
}
function player(token){return {token,id:uid(),name:'',score:0};}
async function tableView(store,room,seat) {
  const now=Date.now(), self=room.players[seat];
  await store.markPresent(room.code,room.salt,self.token,now);
  const online=new Set(await store.online(room.salt,now-ONLINE_MS));
  const reveal=room.phase==='results';
  return {
    code:room.code,roomName:displayRoomName(room),phase:room.phase,host:seat===0,seat,name:self.name,hand:room.hand,revision:room.revision,serverNow:now,limit:ROOM_SIZE[room.mode],
    ...(seat===0&&room.phase==='lobby'?{invite:await inviteFor(room)}:{}),
    settings:tableSettings(room),
    ...(room.mode==='poker'?{debts:room.pokerDebts??room.players.map(()=>0)}:{}),
    players:await Promise.all(room.players.map(async({name,score,token,id,bot})=>({name,score,bot:!!bot,online:!!bot||online.has(token),...(seat===0?{id:await publicPlayerId({token,id})}:{})}))),
    result:reveal?room.result:null,
    table:room.table?engines[room.mode].view(room.table,seat,reveal):null
  };
}
export async function tableGame(request,store,origin,mode) {
  const headers={'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Headers':'content-type','Access-Control-Allow-Methods':'POST, OPTIONS','Cache-Control':'no-store'};
  const reply=(body,status=200)=>Response.json(body,{status,headers});
  if(request.method==='OPTIONS')return new Response(null,{status:204,headers});
  if(request.method!=='POST')return reply({error:'仅支持 POST'},405);
  let cmd;
  try {
    const text=await request.text();
    assert(text.length<12000,'请求过大');
    cmd=JSON.parse(text);
    assert(cmd&&typeof cmd.action==='string','请求无效');
  } catch{return reply({error:'请求无效或过大'},400);}
  const {action}=cmd,limit=ROOM_SIZE[mode];
  if(action==='rooms') {
    const rooms=(await store.list(Date.now()-ROOM_IDLE_MS)).filter(r=>r.mode===mode);
    return reply({rooms:rooms.map(r=>({...r,maxPlayers:limit})),limit:MAX_ROOMS});
  }
  if(action==='create') {
    const salt=uid(),token=uid();
    let settings,access;
    try {
      settings=parseSettings(mode,mode==='soup'?{}:cmd);
      access=await roomAccess(cmd,salt);
    } catch(error) {return reply({error:error.message},400);}
    for(let attempt=0;attempt<8;attempt++){
      const now=Date.now(),cutoff=now-ROOM_IDLE_MS;
      const room={code:uid().slice(0,6).toUpperCase(),salt,...access,invite:uid(),mode,settings,players:[player(token)],hand:0,revision:0,phase:'lobby',touched:now,table:null,result:null};
      if(await store.create(room,cutoff))return reply({room:await tableView(store,room,0),token});
      if((await store.list(cutoff)).length>=MAX_ROOMS)return reply({error:'房间已满：全站最多同时开放 10 个房间'},400);
    }
    return reply({error:'创建冲突，请重试'},409);
  }
  const code=clean(cmd.code,6).toUpperCase();
  if(!code)return reply({error:'请输入房间号'},400);
  for(let attempt=0;attempt<8;attempt++){
    const now=Date.now();
    const record=await store.read(code,null,now-ROOM_IDLE_MS);
    const room=record?.state;
    if(room?.mode!==mode)return reply({error:'房间已关闭或过期'},400);
    let seat=room.players.findIndex(p=>!p.bot&&p.token===cmd.token),token;
    try {
      if(action==='join'){
        await authorizeRoomJoin(room,cmd);
        assert(room.phase==='lobby','游戏已开始');
        assert(room.players.length<limit,'房间人数已满');
        token=uid();seat=room.players.length;room.players.push(player(token));
      } else {
        assert(seat>=0,'房间会话已失效');
        if(action==='close'){
          assert(seat===0,'只有房主可以关闭房间');
          if(await store.write(record,null))return reply({closed:true});
          continue;
        }
        if(action==='leave'){
          assert(seat!==0&&room.phase==='lobby','本局已开始，可以返回大厅后重进');
          room.players.splice(seat,1);
          room.touched=now;
          if(await store.write(record,room)){
            await store.removePresence(room.salt,cmd.token);
            return reply({closed:true});
          }
          continue;
        }
        if(mode==='undercover'&&room.phase==='play'&&advanceUndercover(room,kit(now))){
          room.revision++;room.touched=now;
          if(!await store.write(record,room))continue;
          if(action==='state')return reply({room:await tableView(store,room,seat)});
          return reply({error:'本阶段已结束，请重试'},409);
        }
        if(mode==='mahjong'&&room.phase==='play'&&advanceMahjongSetup(room,kit(now))){
          room.revision++;room.touched=now;
          if(!await store.write(record,room))continue;
          if(action==='state')return reply({room:await tableView(store,room,seat)});
          return reply({error:'准备阶段已推进，请重试'},409);
        }
        if(mode==='mahjong'&&room.phase==='play'&&room.table.claim?.deadline<=now){
          resolveMahjong(room,kit(now));room.revision++;room.touched=now;
          if(!await store.write(record,room))continue;
          if(action==='state')return reply({room:await tableView(store,room,seat)});
          return reply({error:'应答时间已结束'},409);
        }
        if(action==='state'){
          narrateTrpg(room,store);
          const automated=room.phase==='play'&&botModes.includes(mode)&&now-room.touched>=700?botMove(room):null;
          if(automated) {
            const pendingClaim=mode==='mahjong'?room.table.claim:null;
            await engines[mode].move(room,automated.seat,automated.command,kit(now));
            if(!pendingClaim||pendingClaim!==room.table.claim)room.revision++;
            room.touched=now;
            if(!await store.write(record,room))continue;
          }
          return reply({room:await tableView(store,room,seat)});
        }
        if(action==='add-bot'){
          assert(botModes.includes(mode)&&seat===0&&room.phase==='lobby','只有房主可以在准备阶段添加机器人');
          assert(room.players.length<limit,'房间人数已满');
          let number=1;
          while(room.players.some(p=>p.name==='机器人 '+number))number++;
          room.players.push({...player(uid()),bot:true,name:'机器人 '+number});
        } else if(action==='kick'){
          const index=await kickSeat(room.players,0,seat,room.phase,cmd.playerId);
          const [removed]=room.players.splice(index,1);
          room.touched=now;
          if(await store.write(record,room)){
            await store.removePresence(room.salt,removed.token);
            return reply({room:await tableView(store,room,seat)});
          }
          continue;
        }
        else if(action==='settings'){
          assert(!['soup','trpg'].includes(mode),'此游戏无需设置局数');
          assert(seat===0&&room.phase==='lobby','只有房主可在准备阶段修改设置');
          room.settings=parseSettings(mode,cmd,tableSettings(room));
        } else if(action==='prepare'){
          assert(seat===0&&room.phase==='results','只有房主可以在结算后返回准备阶段');
          room.phase='lobby';room.hand=0;room.revision++;room.table=null;room.result=null;
          if(mode==='poker') {
            delete room.pokerStacks;
            delete room.pokerDebts;
            delete room.pokerButton;
            room.players.forEach(player=>{player.score=0;});
          }
        } else if(action==='name'){
          assert(room.phase==='lobby','本局已开始');
          const name=clean(cmd.name,18);
          assert(name&&room.players.every((p,i)=>i===seat||p.name!==name),'请输入未使用的昵称');
          room.players[seat].name=name;
        } else if(action==='start'||action==='skip-question'){
          if(action==='skip-question'){
            assert(mode==='soup'&&seat===0,'只有海龟汤房主可以换题');
            assert(['play','results'].includes(room.phase)&&cmd.hand===room.hand,'题目已切换，请刷新后重试');
          } else assert(seat===0&&['lobby','results'].includes(room.phase),'只有房主可开始下一局');
          assert(mode==='soup'||mode==='poker'||(mode==='trpg'?room.phase==='lobby':room.hand<tableSettings(room).rounds),'已完成设定局数，请返回准备阶段');
          assert(room.players.length>=(minimumPlayers[mode]??limit)&&room.players.every(p=>p.name),'人数未满或有玩家未填写昵称');
          if(mode==='poker'&&room.pokerStacks) assert(room.pokerStacks.filter(Boolean).length>=2,'不足两人还有筹码，请返回准备阶段');
          if(mode==='undercover')assert(room.players.length>=(room.settings?.spyCount??1)*2+1,'开局时平民人数必须多于卧底人数');
          room.phase='play';room.hand++;room.revision++;room.result=null;
          engines[mode].start(room,shuffle,finish);
        } else if(action==='poker-lend'||action==='poker-repay'){
          assert(mode==='poker','仅德州扑克支持借还筹码');
          pokerTransfer(room,seat,cmd,assert);
          room.revision++;
        } else if(action==='move'){
          assert(room.phase==='play','本局已结束');
          const parallelSetup=mode==='mahjong'&&['exchange','missing'].includes(room.table.stage)&&cmd.move===room.table.stage;
          const parallelVote=mode==='undercover'&&room.table.stage==='vote'&&cmd.kind==='vote';
          if(parallelVote)assert(cmd.round===room.table.round,'这一轮投票已结束');
          const parallelTrpg=mode==='trpg'&&['character','say','retry'].includes(cmd.move);
          assert(parallelSetup||parallelVote||parallelTrpg?cmd.hand===room.hand:cmd.revision===room.revision,'对局已推进，请重试');
          const pendingClaim=mode==='mahjong'?room.table.claim:null;
          await engines[mode].move(room,seat,cmd,kit(now));
          if(!pendingClaim||pendingClaim!==room.table.claim)room.revision++;
        } else throw new Error('操作无效');
      }
    } catch(error){return reply({error:error.message},400);}
    room.touched=Date.now();
    if(await store.write(record,room)){
      narrateTrpg(room,store);
      if(mode==='soup'&&(action==='start'||action==='skip-question')&&!room.table.clues) {
        void warmSoup(room.table).catch(()=>console.warn('Soup AI warm-up failed'));
      }
      return reply({room:await tableView(store,room,seat),...(token?{token}:{})});
    }
    if(mode==='soup'&&action==='move')return reply({error:'对话已更新，请重试'},409);
  }
  return reply({error:'操作太频繁，请重试'},409);
}
