const sort=hand=>hand.sort((a,b)=>a-b);
const count=(hand,tile)=>hand.filter(t=>t===tile).length;
const suit=tile=>Math.floor(tile/9);
function remove(hand,tiles) {for(const tile of tiles) hand.splice(hand.indexOf(tile),1);}
export function winning(hand,melds=0) {
  if(hand.length!==(4-melds)*3+2) return false;
  const counts=Array(34).fill(0);
  for(const t of hand) counts[t]++;
  if(melds===0&&counts.reduce((n,c)=>n+Math.floor(c/2),0)===7&&counts.every(c=>c%2===0)) return true;
  function cover() {
    const t=counts.findIndex(n=>n>0);
    if(t<0) return true;
    if(counts[t]>=3) {counts[t]-=3;const result=cover();counts[t]+=3;if(result)return true;}
    if(t<27&&t%9<=6&&counts[t+1]>0&&counts[t+2]>0) {
      counts[t]--;counts[t+1]--;counts[t+2]--;
      const result=cover();
      counts[t]++;counts[t+1]++;counts[t+2]++;
      if(result)return true;
    }
    return false;
  }
  return counts.some((n,t)=>{
    if(n<2)return false;
    counts[t]-=2;const result=cover();counts[t]+=2;return result;
  });
}
export const mahjongRules=['standard','self-draw','blood-battle','blood-flow','guangdong'];
const sichuan=t=>t.rule==='blood-battle'||t.rule==='blood-flow';
const retired=(t,seat)=>t.rule==='blood-battle'&&!!t.wins?.[seat];
const ordered=t=>t.order??[0,1,2,3];
function after(t,seat){
  const order=ordered(t),i=order.indexOf(seat);
  return [1,2,3,4].map(step=>order[(i+step)%4]).find(other=>!retired(t,other));
}
function canHu(t,seat,hand){
  return !retired(t,seat)&&(!sichuan(t)||!hand.some(tile=>suit(tile)===t.missing[seat]))
    &&winning(hand,t.melds[seat].length);
}
function draw(room,seat,kit,replacement=false) {
  const t=room.table;
  if(!t.wall.length) {kit.finish(room,t.deltas??[0,0,0,0],t.wins?.some(Boolean)?'牌墙摸完':'流局');return;}
  const tile=replacement?t.wall.pop():t.wall.shift();
  t.hands[seat].push(tile);sort(t.hands[seat]);t.turn=seat;t.stage='discard';
  t.canWin=true;t.claim=null;t.lastDraw=tile;t.notice=room.players[seat].name+(replacement?' 补牌':' 摸牌');
}
const rollPair=()=>Array.from(crypto.getRandomValues(new Uint32Array(2)),value=>1+value%6);
export function mahjongStart(room,shuffle) {
  const rule=room.settings?.rule??'standard';
  const order=room.hand===1||!room.mahjongSeats?shuffle([0,1,2,3]):room.mahjongSeats;
  room.mahjongSeats=order;
  const previous=room.mahjongDealer;
  const lastDealer=previous?room.players.findIndex(player=>player.token===previous.token):-1;
  const lastDice=room.mahjongDice??null;
  const rolls=[];
  let contenders=order;
  while(contenders.length>1){
    const round=contenders.map(seat=>({seat,dice:rollPair()}));
    rolls.push(round);
    const sum=({dice})=>dice[0]+dice[1];
    const best=Math.max(...round.map(sum));
    contenders=round.filter(entry=>sum(entry)===best).map(entry=>entry.seat);
  }
  const [dealer]=contenders;
  const dice=rolls.at(-1).find(entry=>entry.seat===dealer).dice;
  room.mahjongDealer={token:room.players[dealer]?.token,name:room.players[dealer]?.name};
  room.mahjongDice=dice;
  const now=Date.now();
  room.table={rule,order,rolls,hands:[[],[],[],[]],wall:[],turn:dealer,dealer,
    lastDealer:lastDealer<0?null:lastDealer,lastDealerName:previous?.name??null,lastDice,dice,rolledAt:now,
    stage:'seating',setupDeadline:now+1200,canWin:false,claim:null,lastDraw:null,
    discards:[[],[],[],[]],melds:[[],[],[],[]],deltas:[0,0,0,0],wins:[0,0,0,0],
    exchanges:[null,null,null,null],missing:[null,null,null,null],notice:'随机分配东南西北座位'};
}
const setupStages=['exchange','missing'];
const piles=hand=>[0,1,2].map(n=>hand.filter(tile=>suit(tile)===n)).sort((a,b)=>a.length-b.length);
export function mahjongSetupChoice(t,seat){
  const groups=piles(t.hands[seat]);
  if(t.stage==='exchange')return {move:'exchange',tiles:groups.find(group=>group.length>=3).slice(0,3)};
  return {move:'missing',suit:suitFromSmallest(t.hands[seat])};
}
const suitFromSmallest=hand=>[0,1,2].reduce((best,n)=>
  hand.filter(tile=>suit(tile)===n).length<hand.filter(tile=>suit(tile)===best).length?n:best,0);
function proceedSetup(room,kit){
  const t=room.table;
  if(t.stage==='exchange'&&t.exchanges.every(Boolean)){
    t.exchanges.forEach((tiles,i)=>remove(t.hands[i],tiles));
    t.exchanges.forEach((tiles,i)=>{const seat=after(t,i);t.hands[seat]=sort([...t.hands[seat],...tiles]);});
    t.stage='missing';t.setupDeadline=kit.now+25_000;t.notice='请选择一门定缺';
  } else if(t.stage==='missing'&&t.missing.every(Number.isInteger)){
    t.setupDeadline=null;
    draw(room,t.dealer,kit);
  }
}
export function advanceMahjongSetup(room,kit){
  const t=room.table;
  if(!t.setupDeadline||t.setupDeadline>kit.now)return false;
  if(t.stage==='seating'){
    t.stage='opening';t.rolledAt=kit.now;t.setupDeadline=kit.now+3500;t.notice='四家掷骰定庄';
  }else if(t.stage==='opening'){
    t.wall=kit.shuffle(Array.from({length:sichuan(t)?108:136},(_,i)=>Math.floor(i/4)));
    for(const seat of ordered(t))t.hands[seat]=sort(t.wall.splice(0,13));
    if(sichuan(t)){
      t.stage='exchange';t.setupDeadline=kit.now+30_000;t.notice='请选择同花色的三张牌，顺时针交换';
    }else{
      t.setupDeadline=null;
      draw(room,t.dealer,kit);
    }
  }else{
    const list=t.stage==='exchange'?t.exchanges:t.missing;
    list.forEach((value,seat)=>{
      if(value!==null)return;
      const cmd=mahjongSetupChoice(t,seat);
      list[seat]=cmd.tiles??cmd.suit;
    });
    proceedSetup(room,kit);
  }
  return true;
}
export function claimOptions(t,seat,from,tile) {
  if(seat===from||retired(t,seat)) return [];
  const hand=t.hands[seat],options=[];
  if(!['self-draw','guangdong'].includes(t.rule)&&canHu(t,seat,[...hand,tile])) options.push({id:'hu',label:'胡'});
  if(sichuan(t)&&(suit(tile)===t.missing[seat]||hand.some(card=>suit(card)===t.missing[seat])||(t.rule==='blood-flow'&&t.wins[seat])))return options;
  if(count(hand,tile)>=3) options.push({id:'kong',label:'杠'});
  if(count(hand,tile)>=2) options.push({id:'pong',label:'碰'});
  if(!sichuan(t)&&seat===after(t,from)&&tile<27) {
    for(let start=tile-2;start<=tile;start++) {
      if(start<0||suit(start)!==suit(tile)||suit(start+2)!==suit(tile)) continue;
      const tiles=[start,start+1,start+2],take=tiles.filter(t=>t!==tile);
      if(take.every(t=>hand.includes(t))) options.push({id:'chi-'+start,label:'吃',tiles,take});
    }
  }
  return options;
}
function guangdongBase(t,winner){
  const hand=t.hands[winner],melds=t.melds[winner];
  const tiles=[...hand,...melds.flatMap(meld=>meld.tiles)];
  if(tiles[0]<27&&tiles.every(tile=>tile<27&&suit(tile)===suit(tiles[0])))return 4;
  const frequencies=[...new Set(hand)].map(tile=>count(hand,tile));
  if(melds.every(meld=>meld.kind!=='chi')&&frequencies.filter(n=>n===2).length===1&&frequencies.every(n=>n===2||n===3))return 2;
  return 1;
}
function scoreWin(room,winner,from,kit) {
  const t=room.table;
  const deltas=t.deltas??[0,0,0,0];
  if(from===winner){
    const value=t.rule==='guangdong'?guangdongBase(t,winner):1;
    for(let seat=0;seat<4;seat++) if(seat!==winner&&!retired(t,seat)){
      deltas[seat]-=value;deltas[winner]+=value;
    }
  }else{
    deltas[from]-=3;deltas[winner]+=3;
  }
  const notice=room.players[winner].name+(winner===from?' 自摸':' 胡牌');
  if(!sichuan(t)){kit.finish(room,deltas,notice);return true;}
  t.wins[winner]++;
  if(t.rule==='blood-battle'&&t.wins.filter(Boolean).length===3){
    kit.finish(room,deltas,'三家胡牌');return true;
  }
  return false;
}
export function resolveMahjong(room,kit) {
  const t=room.table,claim=t.claim;
  if(!claim) return;
  const priority={hu:3,kong:2,pong:2,chi:1};
  const candidates=Object.entries(claim.answers).filter(([,option])=>option).map(([seat,option])=>({seat:Number(seat),option}));
  candidates.sort((a,b)=>priority[b.option.id.split('-')[0]]-priority[a.option.id.split('-')[0]]||((ordered(t).indexOf(a.seat)-ordered(t).indexOf(claim.from)+4)%4)-((ordered(t).indexOf(b.seat)-ordered(t).indexOf(claim.from)+4)%4));
  const winner=candidates[0];
  t.claim=null;
  if(!winner) {draw(room,after(t,claim.from),kit);return;}
  const {seat,option}=winner;
  if(option.id==='hu') {
    if(!sichuan(t)){
      t.hands[seat].push(claim.tile);sort(t.hands[seat]);scoreWin(room,seat,claim.from,kit);
      return;
    }
    for(const win of candidates.filter(entry=>entry.option.id==='hu')){
      if(scoreWin(room,win.seat,claim.from,kit))return;
    }
    draw(room,after(t,claim.from),kit);
    return;
  }
  t.discards[claim.from].pop();
  const kind=option.id.split('-')[0];
  const tiles=option.tiles??Array(kind==='kong'?4:3).fill(claim.tile);
  const take=option.take??tiles.slice(1);
  remove(t.hands[seat],take);
  t.melds[seat].push({kind,tiles,claimedIndex:tiles.indexOf(claim.tile)});
  if(kind==='kong') draw(room,seat,kit,true);
  else {
    t.turn=seat;t.stage='discard';t.lastDraw=null;t.canWin=false;
    t.notice=room.players[seat].name+(kind==='chi'?' 吃牌':' 碰牌');
  }
}
export function mahjongMove(room,seat,cmd,kit) {
  const {assert,now}=kit,t=room.table;
  if(setupStages.includes(t.stage)){
    assert(cmd.move===t.stage,'当前正在准备手牌');
    if(t.stage==='exchange'){
      const {tiles}=cmd;
      assert(t.exchanges[seat]===null&&Array.isArray(tiles)&&tiles.length===3&&tiles.every(tile=>Number.isInteger(tile)&&tile>=0&&tile<27&&suit(tile)===suit(tiles[0])),'请选择同花色的三张牌');
      assert(tiles.every(tile=>count(tiles,tile)<=count(t.hands[seat],tile)),'请选择手里的三张牌');
      t.exchanges[seat]=tiles;
    }else{
      assert(t.missing[seat]===null&&[0,1,2].includes(cmd.suit),'请选择一门定缺');
      t.missing[seat]=cmd.suit;
    }
    proceedSetup(room,kit);
    return;
  }
  assert(!['seating','opening'].includes(t.stage),'正在定座或掷骰');
  if(t.stage==='claim') {
    const claim=t.claim;
    const options=claim.options[seat];
    assert(cmd.move==='claim'&&options?.length&&!Object.hasOwn(claim.answers,seat),'当前无需应答');
    const selected=options.find(choice=>choice.id===cmd.choice);
    assert(cmd.choice==='pass'||selected,'该操作不可用');
    claim.answers[seat]=selected??null;
    if(Object.keys(claim.answers).length===claim.options.filter(list=>list.length).length) resolveMahjong(room,kit);
    return;
  }
  assert(t.turn===seat&&!retired(t,seat),'还没轮到你');
  const hand=t.hands[seat];
  if(cmd.move==='hu') {
    assert(t.canWin&&canHu(t,seat,hand),'当前不能自摸');
    if(scoreWin(room,seat,seat,kit))return;
    remove(hand,[t.lastDraw]);
    t.discards[seat].push(t.lastDraw);
    draw(room,after(t,seat),kit);
    return;
  }
  const mustDiscard=mahjongDiscards(t,seat);
  if(cmd.move==='kong') {
    assert(!mustDiscard,'请先打出定缺牌或本巡摸牌');
    const tile=cmd.tile, pong=t.melds[seat].find(m=>m.kind==='pong'&&m.tiles[0]===tile);
    assert(t.canWin&&t.wall.length&&(count(hand,tile)===4||(pong&&hand.includes(tile))),'当前不能杠这张牌');
    if(pong) {remove(hand,[tile]);pong.tiles.push(tile);pong.kind='kong';}
    else {remove(hand,Array(4).fill(tile));t.melds[seat].push({kind:'kong',tiles:Array(4).fill(tile),concealed:true});}
    draw(room,seat,kit,true);return;
  }
  assert(cmd.move==='discard'&&hand.includes(cmd.tile),'请选择手里的牌');
  const tile=cmd.tile;
  assert(!mustDiscard||mustDiscard.includes(tile),'请先打出定缺牌或本巡摸牌');
  remove(hand,[tile]);t.discards[seat].push(tile);t.lastDraw=null;
  const options=[0,1,2,3].map(other=>claimOptions(t,other,seat,tile).filter(o=>
    (o.id!=='kong'||t.wall.length)&&(o.id!=='hu'||!['self-draw','guangdong'].includes(room.settings?.rule))));
  if(!options.some(list=>list.length)) {draw(room,after(t,seat),kit);return;}
  t.stage='claim';t.claim={from:seat,tile,options,answers:{},deadline:now+15_000};
  t.notice=room.players[seat].name+' 已出牌，等待应答';
}
function mahjongDiscards(t,seat){
  if(!sichuan(t))return null;
  if(t.rule==='blood-flow'&&t.wins[seat]&&t.lastDraw!==null)return [t.lastDraw];
  const missing=t.hands[seat].filter(tile=>suit(tile)===t.missing[seat]);
  return missing.length?missing:null;
}
export function mahjongView(t,seat,reveal) {
  const options=t.claim&&!Object.hasOwn(t.claim.answers,seat)?t.claim.options[seat]:[];
  const canAct=t.stage==='discard'&&t.turn===seat&&t.canWin;
  const hand=t.hands[seat];
  const allowed=t.stage==='discard'&&t.turn===seat?mahjongDiscards(t,seat):null;
  const kong=canAct&&!allowed&&t.wall.length?[...new Set(hand)].filter(tile=>count(hand,tile)===4||t.melds[seat].some(m=>m.kind==='pong'&&m.tiles[0]===tile)):[];
  return {order:ordered(t),rolls:t.stage==='seating'?[]:t.rolls??[],deadline:t.setupDeadline??null,wins:t.wins??null,missing:t.stage==='missing'?t.missing.map((value,i)=>i===seat?value:null):t.missing??null,submitted:t.stage==='exchange'?t.exchanges.map(Boolean):t.stage==='missing'?t.missing.map(Number.isInteger):null,allowed,hand,hands:reveal?t.hands:null,counts:t.hands.map(h=>h.length),dealer:t.stage==='seating'?null:t.dealer,lastDealer:t.lastDealer??null,lastDealerName:t.lastDealerName??null,lastDice:t.lastDice??null,dice:t.stage==='seating'?null:t.dice??null,rolledAt:t.rolledAt??0,turn:t.stage==='seating'?null:t.turn,stage:t.stage,wall:t.wall.length,notice:t.notice,lastDraw:t.turn===seat?t.lastDraw:null,
    discards:t.discards,melds:t.melds.map((melds,i)=>melds.map(m=>m.concealed&&i!==seat&&!reveal?{...m,tiles:[-1,-1,-1,-1]}:m)),
    claim:t.claim?{from:t.claim.from,tile:t.claim.tile,deadline:t.claim.deadline,options}:null,kong,hu:canAct&&canHu(t,seat,hand)};
}
