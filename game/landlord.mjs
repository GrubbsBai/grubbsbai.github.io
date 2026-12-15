export const cardRank=card=>card<52?Math.floor(card/4)+3:card-36;
const ordered=values=>values.every((n,i)=>i===0||n===values[i-1]+1);
const ranks=cards=>cards.reduce((map,card)=>{const rank=cardRank(card);map.set(rank,(map.get(rank)??0)+1);return map;},new Map());
export function combinations(cards) {
  const count=ranks(cards), keys=[...count.keys()].sort((a,b)=>a-b), size=cards.length, types=[];
  const add=(kind,rank)=>types.push({kind,rank,size});
  const at=n=>keys.filter(key=>count.get(key)===n);
  const sequential=(length,n)=>keys.length>=length&&keys.at(-1)<=14&&ordered(keys)&&keys.every(key=>count.get(key)===n);
  if(size===1) add('单张',keys[0]);
  if(size===2&&keys[0]===16&&keys[1]===17) add('王炸',17);
  if(size===2&&at(2).length===1) add('对子',keys[0]);
  if(size===3&&at(3).length===1) add('三张',keys[0]);
  if(size===4&&at(4).length===1) add('炸弹',keys[0]);
  if(size===4&&at(3).length===1) add('三带一',at(3)[0]);
  if(size===5&&at(3).length===1&&at(2).length===1) add('三带对',at(3)[0]);
  if(size===6&&at(4).length===1) add('四带二',at(4)[0]);
  if(size===8&&at(4).length===1&&at(2).length===2) add('四带两对',at(4)[0]);
  if(sequential(5,1)) add('顺子',keys.at(-1));
  if(sequential(3,2)) add('连对',keys.at(-1));
  if(sequential(2,3)) add('飞机',keys.at(-1));
  for(const [factor,kind] of [[4,'飞机带单'],[5,'飞机带对']]) {
    const length=size/factor;
    if(!Number.isInteger(length)||length<2) continue;
    for(let start=3;start+length-1<=14;start++) {
      const spine=Array.from({length},(_,i)=>start+i);
      if(!spine.every(key=>count.get(key)===3)) continue;
      const wings=keys.filter(key=>!spine.includes(key));
      if(factor===4||(wings.length===length&&wings.every(key=>count.get(key)===2))) add(kind,spine.at(-1));
    }
  }
  return types;
}
export function beats(play,target) {
  if(!target) return true;
  if(play.kind==='王炸') return target.kind!=='王炸';
  if(target.kind==='王炸') return false;
  if(play.kind==='炸弹'&&target.kind!=='炸弹') return true;
  return play.kind===target.kind&&play.size===target.size&&play.rank>target.rank;
}
export function landlordReplies(hand,target) {
  const groups=new Map();
  for(const card of hand){
    const rank=cardRank(card);
    if(!groups.has(rank))groups.set(rank,[]);
    groups.get(rank).push(card);
  }
  const keys=[...groups.keys()].sort((a,b)=>a-b);
  const replies=new Map();
  function add(cards){
    const type=combinations(cards).find(play=>beats(play,target));
    if(type)replies.set(cards.slice().sort((a,b)=>a-b).join(','),{cards,type});
  }
  function wings(base,available,remaining,pairs,index=0,extra=[]){
    if(!remaining){add([...base,...extra]);return;}
    for(let i=index;i<available.length;i++){
      const cards=groups.get(available[i]);
      const min=pairs?2:1;
      const max=pairs?(cards.length>=2?2:0):Math.min(cards.length,remaining);
      for(let n=min;n<=max;n++)wings(base,available,remaining-(pairs?1:n),pairs,i+1,[...extra,...cards.slice(0,n)]);
    }
  }
  const singles={'单张':1,'对子':2,'三张':3};
  const attached={'三带一':[3,1,false],'三带对':[3,1,true],'四带二':[4,2,false],'四带两对':[4,2,true]};
  const runs={'顺子':[1,1],'连对':[2,2],'飞机':[3,3],'飞机带单':[3,4],'飞机带对':[3,5]};
  for(const rank of keys){
    const cards=groups.get(rank);
    if(cards.length===4)add(cards);
    if(rank<=target.rank)continue;
    const n=singles[target.kind];
    if(n&&cards.length>=n)add(cards.slice(0,n));
    if(attached[target.kind]){
      const [body,extra,pairs]=attached[target.kind];
      if(cards.length>=body)wings(cards.slice(0,body),keys.filter(key=>key!==rank),extra,pairs);
    }
  }
  if(runs[target.kind]){
    const [perRank,factor]=runs[target.kind],length=target.size/factor;
    for(let end=target.rank+1;end<=14;end++){
      const run=Array.from({length},(_,i)=>end-length+1+i);
      if(!run.every(rank=>(groups.get(rank)?.length??0)>=perRank))continue;
      const base=run.flatMap(rank=>groups.get(rank).slice(0,perRank));
      if(perRank===factor)add(base);
      else wings(base,keys.filter(rank=>!run.includes(rank)),length,factor===5);
    }
  }
  if(groups.has(16)&&groups.has(17))add([...groups.get(16),...groups.get(17)]);
  return [...replies.values()].sort((a,b)=>Number(a.type.kind!==target.kind)-Number(b.type.kind!==target.kind)||a.type.rank-b.type.rank)
    .map(({cards})=>cards);
}
const sortCards=hand=>hand.sort((a,b)=>a-b);
export function landlordStart(room,shuffle) {
  const deck=shuffle(Array.from({length:54},(_,i)=>i));
  const turn=(room.hand-1)%3;
  room.table={hands:[0,1,2].map(i=>sortCards(deck.slice(i*17,(i+1)*17))),kitty:deck.slice(51),turn,phase:'bid',bids:[null,null,null],highest:0,landlord:null,lead:null,passes:0,multiplier:1,plays:[0,0,0],notice:'轮流叫分'};
}
export function landlordMove(room,seat,cmd,kit) {
  const {assert,shuffle,finish}=kit;
  const table=room.table;
  assert(seat===table.turn,'还没轮到你');
  if(table.phase==='bid') {
    const value=cmd.bid;
    assert(cmd.move==='bid'&&Number.isInteger(value)&&value>=0&&value<=3&&(value===0||value>table.highest),'请选择不叫或更高分');
    table.bids[seat]=value;
    if(value>table.highest) {table.highest=value;table.landlord=seat;}
    if(value===3||table.bids.every(b=>b!==null)) {
      if(table.landlord===null) {landlordStart(room,shuffle);room.table.notice='无人叫分，已重新发牌';return;}
      table.turn=table.landlord;
      table.phase='play';
      table.hands[table.landlord]=sortCards([...table.hands[table.landlord],...table.kitty]);
      table.notice=room.players[table.landlord].name+' 当地主';
    } else table.turn=(seat+1)%3;
    return;
  }
  if(cmd.move==='pass') {
    assert(table.lead,'本轮先出，不能过牌');
    table.passes++;
    table.notice=room.players[seat].name+' 不出';
    if(table.passes===2) {table.turn=table.lead.seat;table.lead=null;table.passes=0;}
    else table.turn=(seat+1)%3;
    return;
  }
  assert(cmd.move==='play'&&Array.isArray(cmd.cards)&&cmd.cards.length>0&&new Set(cmd.cards).size===cmd.cards.length&&cmd.cards.every(card=>table.hands[seat].includes(card)),'请选择手里的牌');
  const play=combinations(cmd.cards).find(type=>beats(type,table.lead?.type));
  assert(play,'牌型不合法或压不过上家');
  table.hands[seat]=table.hands[seat].filter(card=>!cmd.cards.includes(card));
  table.lead={seat,cards:sortCards([...cmd.cards]),type:play};
  table.passes=0;table.plays[seat]++;
  table.notice=room.players[seat].name+' 打出'+play.kind;
  if(['炸弹','王炸'].includes(play.kind)) table.multiplier*=2;
  if(table.hands[seat].length===0) {
    const landlordWon=seat===table.landlord;
    const spring=room.settings?.rule!=='no-spring'&&(landlordWon?table.plays.every((count,i)=>i===table.landlord||count===0):table.plays[table.landlord]===1);
    if(spring) table.multiplier*=2;
    const unit=table.highest*table.multiplier*(landlordWon?1:-1);
    finish(room,table.plays.map((_,i)=>i===table.landlord?2*unit:-unit),(landlordWon?'地主胜':'农民胜')+(spring?' · 春天':''));
  } else table.turn=(seat+1)%3;
}
export function landlordView(table,seat,reveal) {
  return {hand:table.hands[seat],hands:reveal?table.hands:null,counts:table.hands.map(h=>h.length),turn:table.turn,stage:table.phase,lead:table.lead,landlord:table.landlord,bids:table.bids,highest:table.highest,kitty:table.landlord===null?[]:table.kitty,replies:!reveal&&table.phase==='play'&&table.turn===seat&&table.lead&&table.lead.seat!==seat?landlordReplies(table.hands[seat],table.lead.type):[],multiplier:table.multiplier,notice:table.notice};
}
