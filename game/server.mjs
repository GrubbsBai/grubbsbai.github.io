const WORDS = [
  // 动物
  '熊猫', '企鹅', '章鱼', '斑马', '猫头鹰', '恐龙', '长颈鹿', '河马',
  '袋鼠', '树懒', '刺猬', '鳄鱼', '变色龙', '骆驼', '孔雀', '啄木鸟',
  '海马', '水母', '大象', '蝙蝠', '蜜蜂', '蜗牛', '龙虾', '独角兽',
  // 食物
  '冰糖葫芦', '汉堡包', '披萨', '寿司', '荷包蛋', '煎饼果子', '棉花糖', '爆米花',
  '甜甜圈', '冰淇淋', '生日蛋糕', '火锅', '肉夹馍', '饺子', '粽子', '月饼',
  '西瓜', '菠萝', '香蕉', '椰子', '鸡腿', '珍珠奶茶', '蛋挞', '辣椒',
  // 日用品
  '行李箱', '烤面包机', '电风扇', '闹钟', '洗衣机', '剪刀', '创可贴', '牙刷',
  '雨伞', '吹风机', '放大镜', '望远镜', '灭火器', '订书机', '保温杯', '台灯',
  '衣架', '垃圾桶', '体重秤', '沙漏', '温度计', '吸尘器', '自拍杆', '橡皮鸭',
  // 景物和地点
  '火山', '雪人', '仙人掌', '摩天轮', '彩虹', '瀑布', '灯塔', '沙漠绿洲',
  '龙卷风', '流星雨', '日全食', '月牙', '冰山', '稻草人', '长城', '金字塔',
  '图书馆', '电影院', '动物园', '水族馆', '游乐园', '钟楼', '露营帐篷', '自动售货机',
  // 交通和出行
  '海盗船', '热气球', '直升机', '潜水艇', '火车', '校车', '救护车', '消防车',
  '碰碰车', '独轮车', '滑板车', '三轮车', '缆车', '帆船', '竹筏', '太空电梯',
  '宇宙飞船', '交通信号灯', '斑马线', '过山车', '服务区', '立体停车场', '火车站', '加油站',
  // 人物和物件
  '宇航员', '木偶', '摇滚乐队', '魔术师', '摄影师', '考古学家', '邮递员', '指挥家',
  '白胡子船长', '机器人', '吸血鬼', '狼人', '美人鱼', '雪怪', '骑士', '隐形斗篷',
  '魔法棒', '藏宝图', '宝箱', '耳机', '吉他', '手风琴', '架子鼓', '麦克风',
  // 活动和动作
  '风筝', '滑雪', '跳绳', '踢毽子', '打羽毛球', '举重', '射箭', '花样滑冰',
  '袋鼠跳', '翻跟头', '跳水', '潜水', '攀岩', '赛龙舟', '拔河', '打太极',
  '钓鱼', '放烟花', '打气球', '吹泡泡', '擀面皮', '堆沙堡', '走钢丝', '倒立',
  // 情景
  '猫踩键盘', '狗追尾巴', '企鹅滑冰', '袋鼠送快递', '松鼠藏坚果', '熊猫吃竹子', '乌龟赛跑', '大象玩水',
  '机器人浇花', '宇航员吃面条', '外星人坐公交', '海盗找宝藏', '猴子戴墨镜', '雪人打伞', '恐龙刷牙', '青蛙打鼓',
  '踩到香蕉皮', '在雨里骑车', '鞋带打结', '生日吹蜡烛', '工位上打瞌睡', '行李箱塞不下', '用筷子夹冰块', '骑扫帚送外卖'
];
export const ROOM_IDLE_MS = 30_000;
export const MAX_ROOMS = 10;
const MAX_PLAYERS = 8;
export const ONLINE_MS = 15_000;
const defaultSettings = {seconds:60,rounds:1,rule:'standard'};
const uid = () => crypto.randomUUID();
const clean = (s, max) => typeof s === 'string' ? s.trim().slice(0,max) : '';
const same = (a,b) => a.normalize('NFKC').replace(/\s/g,'').toLowerCase() === b.normalize('NFKC').replace(/\s/g,'').toLowerCase();
const last = (a) => a[a.length-1];
const assert = (ok, message) => { if (!ok) throw new Error(message); };
export async function hash(password, salt) {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey('raw',enc.encode(password),'PBKDF2',false,['deriveBits']);
  return Array.from(new Uint8Array(await crypto.subtle.deriveBits({name:'PBKDF2',hash:'SHA-256',salt:enc.encode(salt),iterations:100000},key,256)), n=>n.toString(16).padStart(2,'0')).join('');
}
function drawing(value) {
  assert(Array.isArray(value) && value.length <= 96, '画布已满，请清空后再画');
  let total = 0;
  for (const stroke of value) {
    assert(stroke && /^#[0-9a-f]{6}$/i.test(stroke.color) && [3,7,15,28].includes(stroke.size) && Array.isArray(stroke.points), '画笔数据无效');
    total += stroke.points.length;
    assert(total <= 4500 && stroke.points.length > 0 && stroke.points.every(p=>Array.isArray(p)&&p.length===2&&p.every(n=>Number.isInteger(n)&&n>=0&&n<=1000)), '画板数据过多或无效');
  }
  return value.map(({color,size,points})=>({color,size,points}));
}
const settingsOf=room=>({...defaultSettings,...room.settings});
function drawSettings(input,previous=defaultSettings) {
  const seconds=Number(input.seconds??previous.seconds);
  const rounds=Number(input.rounds??previous.rounds);
  const rule=input.rule??previous.rule;
  assert(Number.isInteger(seconds)&&seconds>=15&&seconds<=180,'每步时间须为 15–180 秒');
  assert(Number.isInteger(rounds)&&rounds>=1&&rounds<=3,'轮数须为 1–3 轮');
  assert(['standard','guesser-only'].includes(rule),'请选择可用的规则');
  return {seconds,rounds,rule};
}
export async function publicPlayerId(player) {
  if(player.id) return player.id;
  const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode('room-player:'+player.token));
  return Array.from(new Uint8Array(bytes).slice(0,16),b=>b.toString(16).padStart(2,'0')).join('');
}
export async function kickSeat(players,host,seat,phase,target) {
  assert(seat===host&&phase==='lobby','只有房主可以在准备阶段移除玩家');
  const ids=await Promise.all(players.map(publicPlayerId));
  const index=ids.indexOf(target);
  assert(index>=0&&index!==host,'该玩家已离开或不可移除');
  return index;
}
function awardGuess(room,seat,drawer) {
  room.players[seat].score+=2;
  if(settingsOf(room).rule==='standard') room.players[drawer].score+=1;
}
const activeDrawer=room=>room.round%room.players.length;
const relayStep=room=>room.step%room.players.length;
const relayCycle=room=>Math.floor(room.step/room.players.length);
const deadline=(room,now)=>now+settingsOf(room).seconds*1000;
function chainFor(room,seat) {
  const count=room.players.length;
  return room.chains[relayCycle(room)*count+(seat-relayStep(room)+count)%count];
}
function promptFor(chain) {
  return chain.entries.findLast(entry=>entry.kind==='guess'&&entry.text)?.text??chain.word;
}
function nextClassic(room,now) {
  room.history.push({word:room.words[room.round],entries:[{kind:'draw',name:room.players[activeDrawer(room)].name,board:room.board},...(room.winner===null?[]:[{kind:'guess',name:room.players[room.winner].name,text:room.words[room.round],correct:true}])]});
  room.round++;
  room.board=[];room.guesses=[];room.winner=null;
  if(room.round===room.words.length) room.phase='results';
  room.deadline=room.phase==='play'?deadline(room,now):null;
}
function nextRelay(room,now) {
  room.step++;
  room.players.forEach(p=>{p.done=false;p.board=[];});
  if(room.step===room.chains.length) room.phase='results';
  room.deadline=room.phase==='play'?deadline(room,now):null;
}
function settleTimeout(room,now) {
  if(room.mode==='classic') {nextClassic(room,now);return;}
  const drawing=relayStep(room)%2===0;
  room.players.forEach((player,seat)=>{
    if(player.done) return;
    const chain=chainFor(room,seat);
    chain.entries.push(drawing
      ? {kind:'draw',name:player.name,seat,board:player.board,timedOut:true}
      : {kind:'guess',name:player.name,text:'',correct:false,timedOut:true});
  });
  nextRelay(room,now);
}
async function playerView(store,room,seat) {
  const now=Date.now();
  await store.markPresent(room.code,room.salt,room.players[seat].token,now);
  const online=new Set(await store.online(room.salt,now-ONLINE_MS));
  const player = room.players[seat];
  const drawer = room.players[activeDrawer(room)];
  const task = room.phase==='play' && room.mode==='relay' ? chainFor(room,seat) : null;
  const previous = task && last(task.entries);
  return {
    code:room.code, mode:room.mode, phase:room.phase, host:room.host===seat, seat, name:player.name,
    players:await Promise.all(room.players.map(async({name,score,done,token,id})=>({name,score,done,online:online.has(token),...(seat===room.host?{id:await publicPlayerId({token,id})}:{})}))),
    round:room.round, step:room.step, settings:settingsOf(room), deadline:room.deadline??null, serverNow:now,
    classic:room.phase==='play' && room.mode==='classic' ? {drawer:drawer.name,drawerSeat:activeDrawer(room),isDrawer:seat===activeDrawer(room),board:room.board,guesses:room.guesses,winner:room.winner,word:seat===activeDrawer(room)||room.winner!==null?room.words[room.round]:null} : null,
    task:task ? relayStep(room)%2===0 ? {kind:'draw',word:promptFor(task),board:player.board} : {kind:'guess',board:previous.board} : null,
    replay:room.phase==='results' ? (room.mode==='relay'?room.chains:room.history) : null
  };
}
export async function game(request, store, origin) {
  const cors = {'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Headers':'content-type','Access-Control-Allow-Methods':'POST, OPTIONS','Cache-Control':'no-store'};
  const reply = (body,status=200) => Response.json(body,{status,headers:cors});
  if (request.method==='OPTIONS') return new Response(null,{status:204,headers:cors});
  if (request.method!=='POST') return reply({error:'仅支持 POST'},405);
  let cmd;
  try {
    const raw = await request.text();
    assert(raw.length<115000,'请求过大');
    cmd = JSON.parse(raw);
    assert(cmd && typeof cmd.action==='string','请求无效');
  } catch { return reply({error:'请求无效或过大'},400); }
  const {action}=cmd;
  if(action==='rooms') return reply({rooms:(await store.list(Date.now()-ROOM_IDLE_MS)).filter(entry=>['relay','classic'].includes(entry.mode)),limit:MAX_ROOMS});
  if(action==='create') {
    try {
      const password=clean(cmd.password,64);
      assert(password.length>=4,'房间密码至少 4 个字符');
      assert(['classic','relay'].includes(cmd.mode),'请选择模式');
      const settings=drawSettings(cmd);
      const salt=uid(), token=uid();
      const digest=await hash(password,salt);
      for(let attempt=0;attempt<8;attempt++) {
        const room={code:uid().slice(0,6).toUpperCase(),salt,digest,mode:cmd.mode,settings,players:[{token,id:uid(),name:'',score:0,done:false,board:[]}],phase:'lobby',host:0,round:0,step:0,board:[],guesses:[],winner:null,history:[],touched:Date.now()};
        const cutoff=room.touched-ROOM_IDLE_MS;
        if(await store.create(room,cutoff)) return reply({room:await playerView(store,room,0),token});
        assert((await store.list(cutoff)).length<MAX_ROOMS,'房间已满：最多同时开放 10 个房间');
      }
      return reply({error:'创建冲突，请重试'},409);
    } catch(e) {return reply({error:e.message},400);}
  }
  const code=clean(cmd.code,8).toUpperCase();
  const session=typeof cmd.token==='string'&&/^[a-f0-9-]{36}$/.test(cmd.token)?cmd.token:null;
  for(let attempt=0;attempt<8;attempt++) {
    const record=await store.read(code,session,Date.now()-ROOM_IDLE_MS);
    const room=['relay','classic'].includes(record?.state.mode)?record.state:null;
    let seat, token;
    try {
      if (action==='join') {
        const password=clean(cmd.password,64);
        assert(code&&room,'房间不存在或已过期');
        assert(await hash(password,room.salt)===room.digest,'密码错误');
        assert(!cmd.mode||cmd.mode===room.mode,'这个房间使用另一种模式，请返回切换模式');
        assert(room.phase==='lobby','游戏已开始');
        assert(room.players.length<MAX_PLAYERS,'房间人数已满');
        seat=room.players.length;
        token=uid();
        room.players.push({token,id:uid(),name:'',score:0,done:false,board:[]});
      } else {
        assert(room,'房间已关闭或过期');
        seat=room.players.findIndex(p=>p.token===session);
        assert(seat>=0,'房间会话已失效');
        const player=room.players[seat];
        if(action==='close') {
          assert(seat===room.host,'只有房主可以关闭房间');
          if(await store.write(record,null)) return reply({closed:true});
          continue;
        }
        const now=Date.now();
        if(room.phase==='play'&&(!room.deadline||room.deadline<=now)) {
          const expired=!!room.deadline;
          if(expired) settleTimeout(room,now);
          else room.deadline=deadline(room,now);
          room.touched=now;
          if(!(await store.write(record,room))) continue;
          if(action==='state') return reply({room:await playerView(store,room,seat)});
          if(expired) return reply({error:'时间到，已进入下一步'},409);
          continue;
        }
        if(action==='state') return reply({room:await playerView(store,room,seat)});
        if(action==='leave') {
          assert(seat!==room.host && room.phase==='lobby','本局已经开始，可刷新页面重新连接');
          room.players.splice(seat,1);
          room.touched=Date.now();
          if(await store.write(record,room)) {
            await store.removePresence(room.salt,session);
            return reply({closed:true});
          }
          continue;
        }
        if(action==='kick') {
          const index=await kickSeat(room.players,room.host,seat,room.phase,cmd.playerId);
          const [removed]=room.players.splice(index,1);
          room.touched=now;
          if(await store.write(record,room)) {
            await store.removePresence(room.salt,removed.token);
            return reply({room:await playerView(store,room,seat)});
          }
          continue;
        }
        if(action==='settings') {
          assert(seat===room.host&&room.phase==='lobby','只有房主可在准备阶段修改设置');
          room.settings=drawSettings(cmd,settingsOf(room));
        } else if(action==='prepare') {
          assert(seat===room.host&&room.phase==='results','只有房主可以在结算后返回准备阶段');
          room.phase='lobby';
          room.deadline=null;
          room.round=0;room.step=0;room.board=[];room.guesses=[];room.winner=null;
          room.history=[];room.chains=[];room.words=[];
          room.players.forEach(p=>{p.score=0;p.done=false;p.board=[];});
        } else if(action==='name') {
          assert(room.phase==='lobby','游戏已开始');
          const name=clean(cmd.name,18);
          assert(name && room.players.every((p,i)=>!p.name||i===seat||!same(p.name,name)),'请输入未使用的昵称');
          player.name=name;
        } else if(action==='start') {
          assert(seat===room.host && room.phase==='lobby','只有房主可以开局');
          assert(room.players.length>=(room.mode==='relay'?3:2) && room.players.every(p=>p.name),'人数不足，或有玩家尚未填写昵称');
          const words=[...WORDS];
          for(let i=words.length-1;i>0;i--) { const j=crypto.getRandomValues(new Uint32Array(1))[0]%(i+1); [words[i],words[j]]=[words[j],words[i]]; }
          room.words=words.slice(0,room.players.length*settingsOf(room).rounds);
          room.chains=room.words.map(word=>({word,entries:[]}));
          room.phase='play';
          room.deadline=deadline(room,now);
        } else {
          assert(room.phase==='play','当前回合已结束');
          if(room.mode==='classic') {
            assert(cmd.round===room.round,'回合已切换');
            if(action==='draw') {
              assert(seat===activeDrawer(room) && room.winner===null,'当前无法绘画');
              room.board=drawing(cmd.board);
            } else if(action==='guess') {
              const guess=clean(cmd.text,48);
              assert(seat!==activeDrawer(room) && room.winner===null && guess,'当前无法提交猜词');
              if(same(guess,room.words[room.round])) {
                room.winner=seat;awardGuess(room,seat,activeDrawer(room));
                room.deadline=Math.min(room.deadline,now+5000);
              } else room.guesses=[...room.guesses,{name:player.name,text:guess}].slice(-12);
            } else if(action==='next') {
              assert(seat===room.host || seat===activeDrawer(room),'只有画手和房主可以换题');
              nextClassic(room,now);
            } else throw new Error('操作无效');
          } else {
            assert(cmd.step===room.step && !player.done,'本步已提交或已切换');
            const chain=chainFor(room,seat);
            const drawingStep=relayStep(room)%2===0;
            if(action==='draw' && drawingStep) {
              player.board=drawing(cmd.board);
            } else if(action==='submit') {
              if(drawingStep) {
                const board=drawing(cmd.board);
                assert(board.length>0,'请先画一张图');
                chain.entries.push({kind:'draw',name:player.name,seat,board});
              } else {
                const guess=clean(cmd.text,48);
                assert(guess,'请输入猜到的词');
                const expected=promptFor(chain);
                const correct=last(chain.entries).board.length>0&&same(guess,expected);
                if(correct) awardGuess(room,seat,last(chain.entries).seat);
                chain.entries.push({kind:'guess',name:player.name,text:guess,correct});
              }
              player.done=true;
              if(room.players.every(p=>p.done)) nextRelay(room,now);
            } else throw new Error('操作无效');
          }
        }
      }
    } catch(e) {return reply({error:e.message},400);}
    room.touched=Date.now();
    if(await store.write(record,room)) return reply({room:await playerView(store,room,seat),...(token?{token}:{})});
  }
  return reply({error:'操作太频繁，请重试'},409);
}
export function memoryStore() {
  const rooms=new Map();
  const presence=new Map();
  const isActive=(state,cutoff)=>state.touched>cutoff||
    state.players.some(p=>(presence.get(state.salt)?.get(p.token)??0)>cutoff);
  const current=cutoff=>[...rooms.values()].filter(r=>isActive(r.state,cutoff));
  async function expire(cutoff) {
    for(const [code,{state}] of rooms) {
      if(!isActive(state,cutoff)) {rooms.delete(code);presence.delete(state.salt);}
    }
  }
  return {
    expire,
    list:async cutoff=>current(cutoff).map(({state:s})=>({code:s.code,mode:s.mode,phase:s.phase,count:s.players.length,maxPlayers:MAX_PLAYERS})),
    create:async(state,cutoff)=>{
      await expire(cutoff);
      if(rooms.has(state.code)||rooms.size>=MAX_ROOMS) return false;
      rooms.set(state.code,{version:0,state:structuredClone(state)});return true;
    },
    read:async(code,token,cutoff)=>{
      const found=code?rooms.get(code):current(cutoff).find(r=>token&&r.state.players.some(p=>p.token===token));
      return found&&isActive(found.state,cutoff)?structuredClone(found):null;
    },
    write:async({version,state},next)=>{
      const existing=rooms.get(state.code);
      if(!existing||existing.version!==version||existing.state.salt!==state.salt) return false;
      if(next) rooms.set(state.code,{version:version+1,state:structuredClone(next)});
      else {rooms.delete(state.code);presence.delete(state.salt);}
      return true;
    },
    markPresent:async(code,salt,token,now)=>{
      const state=rooms.get(code)?.state;
      if(state?.salt!==salt||!state.players.some(p=>p.token===token)||!isActive(state,now-ROOM_IDLE_MS)) return;
      if(!presence.has(salt)) presence.set(salt,new Map());
      presence.get(salt).set(token,now);
    },
    removePresence:async(salt,token)=>{presence.get(salt)?.delete(token);},
    online:async(salt,cutoff)=>[...(presence.get(salt)??[])].filter(([,seen])=>seen>cutoff).map(([token])=>token)
  };
}
export const roomSchema=`CREATE TABLE IF NOT EXISTS game_rooms (
  code TEXT PRIMARY KEY, salt TEXT NOT NULL, version INTEGER NOT NULL, touched INTEGER NOT NULL,
  mode TEXT NOT NULL, phase TEXT NOT NULL, player_count INTEGER NOT NULL, state TEXT NOT NULL
)`;
export const roomMigration=`INSERT OR IGNORE INTO game_rooms
  SELECT json_extract(state,'$.code'), json_extract(state,'$.salt'), version, json_extract(state,'$.touched'),
  json_extract(state,'$.mode'), json_extract(state,'$.phase'), json_array_length(state,'$.players'), state
  FROM room WHERE id=1 AND json_type(state)='object'`;
export const presenceSchema=`CREATE TABLE IF NOT EXISTS game_presence (
  salt TEXT NOT NULL, token TEXT NOT NULL, seen INTEGER NOT NULL, PRIMARY KEY(salt,token)
)`;
const activeRoom=`(game_rooms.touched>? OR EXISTS (
  SELECT 1 FROM game_presence WHERE game_presence.salt=game_rooms.salt AND seen>?
))`;
export const roomSql={
  list:`SELECT code,mode,phase,player_count AS count FROM game_rooms WHERE ${activeRoom} ORDER BY touched DESC, code`,
  read:`SELECT version,state FROM game_rooms WHERE code=? AND ${activeRoom}`,
  legacyRead:`SELECT version,state FROM game_rooms WHERE ${activeRoom} AND EXISTS (SELECT 1 FROM json_each(game_rooms.state,'$.players') WHERE json_extract(value,'$.token')=?)`,
  prune:`DELETE FROM game_rooms WHERE NOT ${activeRoom}`,
  create:`INSERT OR IGNORE INTO game_rooms SELECT ?,?,0,?,?,?,?,? WHERE (SELECT COUNT(*) FROM game_rooms WHERE ${activeRoom}) < ?`,
  update:'UPDATE game_rooms SET version=version+1,touched=?,mode=?,phase=?,player_count=?,state=? WHERE code=? AND salt=? AND version=?',
  remove:'DELETE FROM game_rooms WHERE code=? AND salt=? AND version=?',
  presence:`INSERT INTO game_presence SELECT ?,?,? WHERE EXISTS(
      SELECT 1 FROM game_rooms WHERE code=? AND salt=? AND ${activeRoom}
      AND EXISTS (SELECT 1 FROM json_each(game_rooms.state,'$.players') WHERE json_extract(value,'$.token')=?)
    ) ON CONFLICT(salt,token) DO UPDATE SET seen=MAX(game_presence.seen,excluded.seen)`,
  online:'SELECT token FROM game_presence WHERE salt=? AND seen>?',
  prunePresence:'DELETE FROM game_presence WHERE seen<=?',
  removePresence:'DELETE FROM game_presence WHERE salt=?',
  removePlayerPresence:'DELETE FROM game_presence WHERE salt=? AND token=?'
};
export function sqlRoomStore(run) {
  const fields=s=>[s.touched,s.mode,s.phase,s.players.length,JSON.stringify(s)];
  async function expire(cutoff) {
    await run('run',roomSql.prune,cutoff,cutoff);
    await run('run',roomSql.prunePresence,cutoff);
  }
  return {
    expire,
    async list(cutoff){
      const rows=await run('all',roomSql.list,cutoff,cutoff);
      return rows.map(row=>({...row,maxPlayers:MAX_PLAYERS}));
    },
    async read(code,token,cutoff){
      const row=code?await run('get',roomSql.read,code,cutoff,cutoff):token?await run('get',roomSql.legacyRead,cutoff,cutoff,token):null;
      return row?{version:row.version,state:JSON.parse(row.state)}:null;
    },
    async create(s,cutoff){
      await expire(cutoff);
      return (await run('run',roomSql.create,s.code,s.salt,...fields(s),cutoff,cutoff,MAX_ROOMS))===1;
    },
    async write({version,state},next){
      const key=[state.code,state.salt,version];
      if(next) return (await run('run',roomSql.update,...fields(next),...key))===1;
      if((await run('run',roomSql.remove,...key))!==1) return false;
      await run('run',roomSql.removePresence,state.salt);return true;
    },
    async markPresent(code,salt,token,now){
      const cutoff=now-ROOM_IDLE_MS;
      await run('run',roomSql.presence,salt,token,now,code,salt,cutoff,cutoff,token);
    },
    async removePresence(salt,token){await run('run',roomSql.removePlayerPresence,salt,token);},
    async online(salt,cutoff){return (await run('all',roomSql.online,salt,cutoff)).map(row=>row.token);}
  };
}
export function d1Store(db) {
  return sqlRoomStore(async(operation,query,...params)=>{
    const statement=db.prepare(query).bind(...params);
    if(operation==='get') return statement.first();
    const result=await (operation==='all'?statement.all():statement.run());
    return operation==='all'?result.results:result.meta.changes;
  });
}
