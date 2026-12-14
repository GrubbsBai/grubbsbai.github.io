const pairs=[
 ['咖啡','奶茶'],['雪人','冰雕'],['雨伞','遮阳伞'],['地铁','轻轨'],['月饼','蛋黄酥'],
 ['海豚','鲸鱼'],['日出','日落'],['冰箱','冰柜'],['电影','话剧'],['风筝','气球'],
 ['围巾','披肩'],['水瓶','保温杯'],['钢琴','电子琴'],['烧烤','火锅'],['地图','导航'],
 ['海滩','沙漠'],['猫咪','狐狸'],['蜜蜂','蝴蝶'],['窗帘','百叶窗'],['粽子','饭团'],
 ['望远镜','显微镜'],['邮票','明信片'],['网球','羽毛球'],['手电筒','台灯'],['电梯','扶梯'],
 ['面包','馒头'],['走廊','过道'],['瀑布','喷泉'],['抽屉','柜子'],['笔记本','便签']
];
const speechDuration=45_000;
const voteDuration=30_000;
const alive=t=>t.order.filter(seat=>t.active[seat]);

export function undercoverStart(room,shuffle){
  const choices=pairs.filter((_,i)=>i!==room.undercoverPair);
  const [pair]=shuffle(choices);
  room.undercoverPair=pairs.indexOf(pair);
  const [word,oddWord]=shuffle([...pair]);
  const order=shuffle(room.players.map((_,seat)=>seat));
  const [spy]=shuffle([...order]);
  room.table={
    word,oddWord,spy,order,active:room.players.map(()=>true),
    stage:'speech',turn:order[0],round:1,deadline:Date.now()+speechDuration,
    speeches:[],votes:{},candidates:[],ballots:[],runoff:false,stalled:0,winner:null
  };
}

function startVote(t,now,candidates,runoff=false){
  t.stage='vote';t.turn=null;t.deadline=now+voteDuration;
  t.votes={};t.candidates=candidates;t.runoff=runoff;
}

function nextSpeaker(t,seat,text,now){
  t.speeches.push({seat,text,round:t.round});
  const order=alive(t);
  const next=order[order.indexOf(seat)+1];
  if(next===undefined)startVote(t,now,order);
  else {t.turn=next;t.deadline=now+speechDuration;}
}

const eligibleVoters=t=>alive(t).filter(seat=>t.candidates.some(target=>target!==seat));

function settleVote(room,kit){
  const t=room.table;
  const totals=t.candidates.map(seat=>({seat,count:Object.values(t.votes).filter(target=>target===seat).length}));
  const highest=Math.max(...totals.map(entry=>entry.count));
  const top=totals.filter(entry=>entry.count===highest).map(entry=>entry.seat);
  const eliminated=highest&&top.length===1?top[0]:null;
  t.ballots.push({round:t.round,runoff:t.runoff,totals,eliminated});
  if(eliminated===null&&highest&&!t.runoff){
    startVote(t,kit.now,top,true);
    return;
  }
  if(eliminated!==null){
    t.active[eliminated]=false;
    t.stalled=0;
  }else t.stalled++;
  const survivors=alive(t);
  const winner=!t.active[t.spy]?'civilian':survivors.length<=2?'undercover':t.stalled>=2?'draw':null;
  if(winner){
    t.stage='end';t.winner=winner;t.turn=null;t.deadline=null;
    const deltas=room.players.map((_,seat)=>Number(winner==='undercover'?seat===t.spy:winner==='civilian'&&seat!==t.spy));
    kit.finish(room,deltas,{civilian:'平民获胜',undercover:'卧底获胜',draw:'连续两轮无人出局，本局平局'}[winner]);
    return;
  }
  t.round++;t.stage='speech';t.turn=survivors[0];t.deadline=kit.now+speechDuration;
  t.candidates=[];t.votes={};
}

export function advanceUndercover(room,kit){
  const t=room.table;
  if(t.deadline>kit.now)return false;
  if(t.stage==='speech')nextSpeaker(t,t.turn,null,kit.now);
  else if(t.stage==='vote')settleVote(room,kit);
  else return false;
  return true;
}

export function undercoverMove(room,seat,cmd,kit){
  const t=room.table;
  kit.assert(t.active[seat],'你已出局，只能观战');
  if(t.stage==='speech'){
    kit.assert(t.turn===seat&&(cmd.kind==='speak'||cmd.kind==='skip'),'还没轮到你发言');
    const text=cmd.kind==='skip'?null:typeof cmd.text==='string'?cmd.text.trim():'';
    kit.assert(text===null||(text.length>0&&text.length<=160),'请输入 1–160 字的描述');
    if(text)kit.assert(!text.normalize('NFKC').includes((seat===t.spy?t.oddWord:t.word).normalize('NFKC')),'请勿直接说出自己的词');
    nextSpeaker(t,seat,text,kit.now);
    return;
  }
  kit.assert(t.stage==='vote'&&cmd.kind==='vote'&&eligibleVoters(t).includes(seat),'当前无法投票');
  kit.assert(!Object.hasOwn(t.votes,seat),'本轮已投票');
  kit.assert(cmd.target!==seat&&t.candidates.includes(cmd.target),'请选择可投票的玩家');
  t.votes[seat]=cmd.target;
  if(eligibleVoters(t).every(voter=>Object.hasOwn(t.votes,voter)))settleVote(room,kit);
}

export function undercoverView(t,seat,reveal){
  return {
    word:t.spy===seat?t.oddWord:t.word,stage:t.stage,turn:t.turn,round:t.round,runoff:t.runoff,
    active:t.active,deadline:t.deadline,speeches:t.speeches,ballots:t.ballots,
    voted:Object.keys(t.votes).length,voters:t.stage==='vote'?eligibleVoters(t).length:0,
    options:t.stage==='vote'&&t.active[seat]&&!Object.hasOwn(t.votes,seat)?t.candidates.filter(target=>target!==seat):[],
    ...(reveal?{spy:t.spy,civilianWord:t.word,undercoverWord:t.oddWord,winner:t.winner}:{})
  };
}
