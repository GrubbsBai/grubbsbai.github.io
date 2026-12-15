
const SMALL_BLIND=5;
const BIG_BLIND=10;
const STREET_NAMES=['翻牌前','翻牌','转牌','河牌'];
const HAND_NAMES=['高牌','一对','两对','三条','顺子','同花','葫芦','四条','同花顺'];
const sum=values=>values.reduce((total,value)=>total+value,0);
const rank=card=>card%13+2;

function fiveCardRank(cards) {
  const ranks=cards.map(rank).sort((a,b)=>b-a);
  const distinct=[...new Set(ranks)];
  const straight=distinct.length===5
    ? distinct[0]-distinct[4]===4?distinct[0]:distinct.join(',')==='14,5,4,3,2'?5:0
    : 0;
  const flush=cards.every(card=>Math.floor(card/13)===Math.floor(cards[0]/13));
  const groups=distinct.map(value=>[ranks.filter(r=>r===value).length,value])
    .sort((a,b)=>b[0]-a[0]||b[1]-a[1]);
  const [top,second]=groups;
  const ordered=groups.map(group=>group[1]);
  if(flush&&straight)return [8,straight];
  if(top[0]===4)return [7,...ordered];
  if(top[0]===3&&second[0]===2)return [6,...ordered];
  if(flush)return [5,...ranks];
  if(straight)return [4,straight];
  if(top[0]===3)return [3,...ordered];
  if(top[0]===2&&second[0]===2)return [2,...ordered];
  if(top[0]===2)return [1,...ordered];
  return [0,...ranks];
}
export function pokerRank(cards) {
  let best=0;
  for(let i=0;i<cards.length-1;i++) {
    for(let j=i+1;j<cards.length;j++) {
      const values=fiveCardRank(cards.filter((_,index)=>index!==i&&index!==j));
      let score=0;
      for(let pos=0;pos<6;pos++)score=score*15+(values[pos]??0);
      best=Math.max(best,score);
    }
  }
  return best;
}
const category=score=>HAND_NAMES[Math.floor(score/15**5)];
const nextSeat=(table,seat,predicate)=>{
  for(let offset=1;offset<=table.stacks.length;offset++) {
    const next=(seat+offset)%table.stacks.length;
    if(predicate(next))return next;
  }
  return null;
};
function wager(table,seat,amount) {
  table.stacks[seat]-=amount;
  table.street[seat]+=amount;
  table.committed[seat]+=amount;
}
function uncover(table,count) {
  table.deck.pop();
  for(let i=0;i<count;i++)table.community.push(table.deck.pop());
}
const live=(table,seat)=>!table.folded[seat];
const canAct=(table,seat)=>live(table,seat)&&table.stacks[seat]>0;
const needsAction=(table,seat)=>canAct(table,seat)
  &&(table.actedAt[seat]===null||table.street[seat]<table.bet);
function settle(room,finish,showdown) {
  const table=room.table;
  const seats=table.stacks.map((_,seat)=>seat);
  if(showdown) {
    if(!table.community.length)uncover(table,3);
    while(table.community.length<5)uncover(table,1);
  }
  const ranks=seats.map(seat=>showdown&&live(table,seat)
    ?pokerRank([...table.hands[seat],...table.community]):0);
  const winners=new Set();
  let previous=0;
  for(const level of [...new Set(table.committed)].filter(Boolean).sort((a,b)=>a-b)) {
    const contributors=seats.filter(seat=>table.committed[seat]>=level);
    const amount=(level-previous)*contributors.length;
    previous=level;
    if(contributors.length===1) {
      table.stacks[contributors[0]]+=amount;
      continue;
    }
    const eligible=contributors.filter(seat=>live(table,seat));
    const best=Math.max(...eligible.map(seat=>ranks[seat]));
    const tied=eligible.filter(seat=>ranks[seat]===best);
    const order=tied.sort((a,b)=>((a-table.button-1+seats.length)%seats.length)-((b-table.button-1+seats.length)%seats.length));
    order.forEach((seat,index)=>{
      table.stacks[seat]+=Math.floor(amount/order.length)+(index<amount%order.length?1:0);
      winners.add(seat);
    });
  }
  if(!winners.size)seats.filter(seat=>live(table,seat)).forEach(seat=>winners.add(seat));
  table.turn=null;
  table.showdown=showdown;
  table.winners=[...winners];
  table.categories=ranks.map((score,seat)=>showdown&&live(table,seat)?category(score):null);
  room.pokerStacks=table.stacks.slice();
  const summary=table.winners.map(seat=>room.players[seat].name+
    (table.categories[seat]?'（'+table.categories[seat]+'）':'')).join('、')+' 获得底池';
  finish(room,table.stacks.map((stack,seat)=>stack-table.initial[seat]),summary);
}
function advance(room,after,finish) {
  const table=room.table;
  const liveSeats=table.stacks.map((_,seat)=>seat).filter(seat=>live(table,seat));
  if(liveSeats.length===1){settle(room,finish,false);return;}
  const active=liveSeats.filter(seat=>canAct(table,seat));
  if(active.length<=1) {
    const seat=active[0];
    if(seat===undefined||table.street[seat]>=table.bet){settle(room,finish,true);return;}
    table.turn=seat;
    return;
  }
  const next=nextSeat(table,after,seat=>needsAction(table,seat));
  if(next!==null){table.turn=next;return;}
  if(table.stage===3){settle(room,finish,true);return;}
  table.stage++;
  uncover(table,table.stage===1?3:1);
  table.street.fill(0);
  table.actedAt.fill(null);
  table.bet=0;
  table.minRaise=BIG_BLIND;
  table.turn=nextSeat(table,table.button,seat=>canAct(table,seat));
}

export function pokerTransfer(room,seat,command,assert) {
  assert(room.phase==='results'&&command.hand===room.hand,'只能在本手结算后借还筹码');
  assert(command.revision===room.revision,'筹码已更新，请重试');
  const lending=command.action==='poker-lend';
  const target=lending?command.target:seat;
  const amount=command.amount;
  const stacks=room.pokerStacks;
  assert(Number.isInteger(target)&&target>=0&&target<room.players.length,'请选择借款玩家');
  assert(Number.isSafeInteger(amount)&&amount>0,'请输入正整数筹码数');
  const debts=room.pokerDebts??room.players.map(()=>0);
  if(lending){
    assert(seat===0,'只有房主可以借出筹码');
    assert(stacks[target]===0,'只能借给筹码为零的玩家');
    assert(Number.isSafeInteger(sum(stacks)+amount)&&Number.isSafeInteger(debts[target]+amount),'筹码数超出可用范围');
  }else{
    assert(amount<=debts[target],'还款不能超过欠款');
    assert(amount<=stacks[target],'你的筹码不足以归还该金额');
  }
  const delta=lending?amount:-amount;
  stacks[target]+=delta;
  debts[target]+=delta;
  room.pokerDebts=debts;
  room.table.stacks=stacks.slice();
}

export function pokerStart(room,shuffle,finish) {
  const stacks=room.pokerStacks?.slice()??room.players.map(()=>room.settings.initialChips);
  const size=stacks.length;
  const table={
    initial:stacks.slice(),stacks,button:null,turn:null,stage:0,bet:BIG_BLIND,minRaise:BIG_BLIND,
    deck:shuffle(Array.from({length:52},(_,i)=>i)),hands:stacks.map(()=>[]),community:[],
    street:stacks.map(()=>0),committed:stacks.map(()=>0),actedAt:stacks.map(()=>null),
    folded:stacks.map(stack=>stack===0)
  };
  room.table=table;
  table.button=nextSeat(table,room.pokerButton??size-1,seat=>live(table,seat));
  room.pokerButton=table.button;
  const headsUp=stacks.filter(Boolean).length===2;
  const small=headsUp?table.button:nextSeat(table,table.button,seat=>live(table,seat));
  const big=nextSeat(table,small,seat=>live(table,seat));
  table.smallBlind=small;table.bigBlind=big;
  let seat=table.button;
  for(let pass=0;pass<2;pass++){
    for(let i=0;i<stacks.filter(Boolean).length;i++){
      seat=nextSeat(table,seat,s=>live(table,s));
      table.hands[seat].push(table.deck.pop());
    }
  }
  wager(table,small,Math.min(stacks[small],SMALL_BLIND));
  wager(table,big,Math.min(stacks[big],BIG_BLIND));
  if(stacks.filter((_,seat)=>canAct(table,seat)).length<=1) table.bet=Math.max(...table.street);
  advance(room,big,finish);
}

function bettingOptions(table,seat) {
  return {
    toCall:Math.max(0,table.bet-table.street[seat]),
    minTo:table.bet+table.minRaise,
    maxTo:table.street[seat]+table.stacks[seat],
    canRaise:(table.actedAt[seat]===null||table.bet-table.actedAt[seat]>=table.minRaise)&&
      table.stacks.some((_,other)=>other!==seat&&canAct(table,other))
  };
}
export function pokerMove(room,seat,cmd,{assert,finish}) {
  const table=room.table;
  assert(seat===table.turn&&canAct(table,seat),'还没轮到你');
  const options=bettingOptions(table,seat);
  if(cmd.kind==='fold')table.folded[seat]=true;
  else if(cmd.kind==='check')assert(options.toCall===0,'当前需要跟注');
  else if(cmd.kind==='call') {
    assert(options.toCall>0,'当前无需跟注');
    wager(table,seat,Math.min(table.stacks[seat],options.toCall));
  } else if(cmd.kind==='raise') {
    const value=cmd.amount;
    assert(options.canRaise&&Number.isInteger(value)&&value>table.bet&&value<=options.maxTo
      &&(value>=options.minTo||value===options.maxTo),'加注金额不符合规则');
    const raise=value-table.bet;
    wager(table,seat,value-table.street[seat]);
    if(raise>=table.minRaise)table.minRaise=raise;
    table.bet=value;
  } else throw new Error('请选择可用操作');
  table.actedAt[seat]=table.bet;
  advance(room,seat,finish);
}
export function pokerView(table,seat,reveal) {
  return {
    turn:table.turn,stage:STREET_NAMES[table.stage],button:table.button,smallBlind:table.smallBlind,bigBlind:table.bigBlind,
    pot:sum(table.committed),community:table.community,stacks:table.stacks,folded:table.folded,
    street:table.street,bet:table.bet,hand:table.hands[seat],dealt:table.hands.map(cards=>cards.length===2),
    hands:reveal&&table.showdown?table.hands.map((cards,index)=>live(table,index)?cards:[]):null,
    winners:table.winners??[],categories:table.categories??[],
    options:table.turn===seat?bettingOptions(table,seat):null
  };
}

