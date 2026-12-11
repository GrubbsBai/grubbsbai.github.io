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
const TTL = 45 * 60_000;
const uid = () => crypto.randomUUID();
const clean = (s, max) => typeof s === 'string' ? s.trim().slice(0,max) : '';
const same = (a,b) => a.normalize('NFKC').replace(/\s/g,'').toLowerCase() === b.normalize('NFKC').replace(/\s/g,'').toLowerCase();
const last = (a) => a[a.length-1];
const assert = (ok, message) => { if (!ok) throw new Error(message); };
async function hash(password, salt) {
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
function view(room, seat) {
  const player = room.players[seat];
  const drawer = room.players[room.round];
  const task = room.phase==='play' && room.mode==='relay' ? room.chains[(seat-room.step+room.players.length)%room.players.length] : null;
  const previous = task && last(task.entries);
  return {
    code:room.code, mode:room.mode, phase:room.phase, host:room.host===seat, seat, name:player.name,
    players:room.players.map(({name,score,done})=>({name,score,done})),
    round:room.round, step:room.step,
    classic:room.phase==='play' && room.mode==='classic' ? {drawer:drawer.name,isDrawer:seat===room.round,board:room.board,guesses:room.guesses,winner:room.winner,word:seat===room.round||room.winner!==null?room.words[room.round]:null} : null,
    task:task ? room.step%2===0 ? {kind:'draw',word:previous?.text??task.word,board:player.board} : {kind:'guess',board:previous.board} : null,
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
  for(let attempt=0;attempt<8;attempt++) {
    const {version,state} = await store.read();
    let room = state && Date.now()-state.touched<TTL ? state : null;
    let seat, token;
    const {action} = cmd;
    try {
      if (action==='create' || action==='join') {
        const password=clean(cmd.password,64);
        if(action==='create') {
          assert(!room,'房间已满：首版同时只开放一个房间');
          assert(password.length>=4,'房间密码至少 4 个字符');
          assert(['classic','relay'].includes(cmd.mode),'请选择模式');
          const salt=uid();
          room={code:uid().slice(0,6).toUpperCase(),salt,digest:await hash(password,salt),mode:cmd.mode,players:[],phase:'lobby',host:0,round:0,step:0,board:[],guesses:[],winner:null,history:[]};
        } else {
          assert(room && room.code===clean(cmd.code,8).toUpperCase(),'房间不存在或已过期');
          assert(await hash(password,room.salt)===room.digest,'密码错误');
          assert(!cmd.mode||cmd.mode===room.mode,'这个房间使用另一种模式，请返回切换模式');
          assert(room.phase==='lobby','游戏已开始');
          assert(room.players.length<8,'房间人数已满');
        }
        seat=room.players.length;
        token=uid();
        room.players.push({token,name:'',score:0,done:false,board:[]});
      } else {
        assert(room,'房间已关闭或过期');
        seat=room.players.findIndex(p=>p.token===cmd.token);
        assert(seat>=0,'房间会话已失效');
        const player=room.players[seat];
        if(action==='state') return reply({room:view(room,seat)});
        if(action==='close') {
          assert(seat===room.host,'只有房主可以关闭房间');
          if(await store.write(version,null)) return reply({closed:true});
          continue;
        }
        if(action==='leave') {
          assert(seat!==room.host && room.phase==='lobby','本局已经开始，可刷新页面重新连接');
          room.players.splice(seat,1);
          room.touched=Date.now();
          if(await store.write(version,room)) return reply({closed:true});
          continue;
        }
        if(action==='name') {
          assert(room.phase==='lobby','游戏已开始');
          const name=clean(cmd.name,18);
          assert(name && room.players.every((p,i)=>!p.name||i===seat||!same(p.name,name)),'请输入未使用的昵称');
          player.name=name;
        } else if(action==='start') {
          assert(seat===room.host && room.phase==='lobby','只有房主可以开局');
          assert(room.players.length>=(room.mode==='relay'?3:2) && room.players.every(p=>p.name),'人数不足，或有玩家尚未填写昵称');
          const words=[...WORDS];
          for(let i=words.length-1;i>0;i--) { const j=crypto.getRandomValues(new Uint32Array(1))[0]%(i+1); [words[i],words[j]]=[words[j],words[i]]; }
          room.words=words.slice(0,room.players.length);
          room.chains=room.words.map(word=>({word,entries:[]}));
          room.phase='play';
        } else {
          assert(room.phase==='play','当前回合已结束');
          if(room.mode==='classic') {
            assert(cmd.round===room.round,'回合已切换');
            if(action==='draw') {
              assert(seat===room.round && room.winner===null,'当前无法绘画');
              room.board=drawing(cmd.board);
            } else if(action==='guess') {
              const guess=clean(cmd.text,48);
              assert(seat!==room.round && room.winner===null && guess,'当前无法提交猜词');
              if(same(guess,room.words[room.round])) {
                room.winner=seat; player.score+=2; room.players[room.round].score+=1;
              } else room.guesses=[...room.guesses,{name:player.name,text:guess}].slice(-12);
            } else if(action==='next') {
              assert(seat===room.host || seat===room.round,'只有画手和房主可以换题');
              room.history.push({word:room.words[room.round],entries:[{kind:'draw',name:room.players[room.round].name,board:room.board},...(room.winner===null?[]:[{kind:'guess',name:room.players[room.winner].name,text:room.words[room.round],correct:true}])]});
              room.round+=1;
              room.board=[]; room.guesses=[]; room.winner=null;
              if(room.round===room.players.length) room.phase='results';
            } else throw new Error('操作无效');
          } else {
            assert(cmd.step===room.step && !player.done,'本步已提交或已切换');
            const count=room.players.length;
            const chain=room.chains[(seat-room.step+count)%count];
            if(action==='draw' && room.step%2===0) {
              player.board=drawing(cmd.board);
            } else if(action==='submit') {
              if(room.step%2===0) {
                const board=drawing(cmd.board);
                assert(board.length>0,'请先画一张图');
                chain.entries.push({kind:'draw',name:player.name,seat,board});
              } else {
                const guess=clean(cmd.text,48);
                assert(guess,'请输入猜到的词');
                const expected=chain.entries[room.step-2]?.text??chain.word;
                const correct=same(guess,expected);
                if(correct) { player.score+=2; room.players[last(chain.entries).seat].score+=1; }
                chain.entries.push({kind:'guess',name:player.name,text:guess,correct});
              }
              player.done=true;
              if(room.players.every(p=>p.done)) {
                room.step+=1;
                room.players.forEach(p=>{p.done=false;p.board=[];});
                if(room.step===count) room.phase='results';
              }
            } else throw new Error('操作无效');
          }
        }
      }
    } catch(e) {return reply({error:e.message},400);}
    room.touched=Date.now();
    if(await store.write(version,room)) return reply({room:view(room,seat),...(token?{token}:{})});
  }
  return reply({error:'操作太频繁，请重试'},409);
}
export function memoryStore() {
  let version=0,state=null;
  return {read:async()=>({version,state:structuredClone(state)}),write:async(v,s)=>{
    if(v!==version) return false;
    version++;state=structuredClone(s);return true;
  }};
}
export function d1Store(db) {
  return {
    async read(){const row=await db.prepare('SELECT version, state FROM room WHERE id=1').first();return {version:row.version,state:JSON.parse(row.state)};},
    async write(version,state){const result=await db.prepare('UPDATE room SET version=version+1, state=? WHERE id=1 AND version=?').bind(JSON.stringify(state),version).run();return result.meta.changes===1;}
  };
}
