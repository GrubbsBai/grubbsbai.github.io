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
function draw(room,seat,kit,replacement=false) {
  const t=room.table;
  if(!t.wall.length) {kit.finish(room,[0,0,0,0],'流局');return;}
  const tile=replacement?t.wall.pop():t.wall.shift();
  t.hands[seat].push(tile);sort(t.hands[seat]);t.turn=seat;t.stage='discard';
  t.canWin=true;t.claim=null;t.lastDraw=tile;t.notice=room.players[seat].name+(replacement?' 补牌':' 摸牌');
}
export function mahjongStart(room,shuffle) {
  const wall=shuffle(Array.from({length:136},(_,i)=>Math.floor(i/4)));
  const dealer=(room.hand-1)%4;
  const previous=room.mahjongDealer;
  const lastDealer=previous?room.players.findIndex(player=>player.token===previous.token):-1;
  const lastDealerName=previous?.name??null;
  const lastDice=room.mahjongDice??null;
  const dice=Array.from(crypto.getRandomValues(new Uint32Array(2)),value=>1+value%6);
  room.mahjongDealer={token:room.players[dealer]?.token,name:room.players[dealer]?.name};
  room.mahjongDice=dice;
  room.table={hands:Array.from({length:4},()=>sort(wall.splice(0,13))),wall,turn:dealer,dealer,lastDealer:lastDealer<0?null:lastDealer,lastDealerName,lastDice,dice,rolledAt:Date.now(),stage:'discard',canWin:true,claim:null,lastDraw:null,discards:[[],[],[],[]],melds:[[],[],[],[]],notice:''};
  draw(room,dealer,{finish:()=>{}});
}
export function claimOptions(t,seat,from,tile) {
  if(seat===from) return [];
  const hand=t.hands[seat],options=[];
  if(winning([...hand,tile],t.melds[seat].length)) options.push({id:'hu',label:'胡'});
  if(count(hand,tile)>=3) options.push({id:'kong',label:'杠'});
  if(count(hand,tile)>=2) options.push({id:'pong',label:'碰'});
  if(seat===(from+1)%4&&tile<27) {
    for(let start=tile-2;start<=tile;start++) {
      if(start<0||suit(start)!==suit(tile)||suit(start+2)!==suit(tile)) continue;
      const tiles=[start,start+1,start+2],take=tiles.filter(t=>t!==tile);
      if(take.every(t=>hand.includes(t))) options.push({id:'chi-'+start,label:'吃',tiles,take});
    }
  }
  return options;
}
function result(room,winner,from,kit) {
  const deltas=[0,0,0,0];
  deltas[winner]=3;
  if(from===winner) for(let seat=0;seat<4;seat++) {if(seat!==winner)deltas[seat]=-1;}
  else deltas[from]=-3;
  kit.finish(room,deltas,room.players[winner].name+(winner===from?' 自摸':' 胡牌'));
}
export function resolveMahjong(room,kit) {
  const t=room.table,claim=t.claim;
  if(!claim) return;
  const priority={hu:3,kong:2,pong:2,chi:1};
  const candidates=Object.entries(claim.answers).filter(([,option])=>option).map(([seat,option])=>({seat:Number(seat),option}));
  candidates.sort((a,b)=>priority[b.option.id.split('-')[0]]-priority[a.option.id.split('-')[0]]||((a.seat-claim.from+4)%4)-((b.seat-claim.from+4)%4));
  const winner=candidates[0];
  t.claim=null;
  if(!winner) {draw(room,(claim.from+1)%4,kit);return;}
  const {seat,option}=winner;
  if(option.id==='hu') {t.hands[seat].push(claim.tile);sort(t.hands[seat]);result(room,seat,claim.from,kit);return;}
  t.discards[claim.from].pop();
  const kind=option.id.split('-')[0];
  const tiles=option.tiles??Array(kind==='kong'?4:3).fill(claim.tile);
  const take=option.take??tiles.slice(1);
  remove(t.hands[seat],take);
  t.melds[seat].push({kind,tiles});
  if(kind==='kong') draw(room,seat,kit,true);
  else {
    t.turn=seat;t.stage='discard';t.lastDraw=null;t.canWin=false;
    t.notice=room.players[seat].name+(kind==='chi'?' 吃牌':' 碰牌');
  }
}
export function mahjongMove(room,seat,cmd,kit) {
  const {assert,now}=kit,t=room.table;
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
  assert(t.turn===seat,'还没轮到你');
  const hand=t.hands[seat];
  if(cmd.move==='hu') {
    assert(t.canWin&&winning(hand,t.melds[seat].length),'当前不能自摸');
    result(room,seat,seat,kit);return;
  }
  if(cmd.move==='kong') {
    const tile=cmd.tile, pong=t.melds[seat].find(m=>m.kind==='pong'&&m.tiles[0]===tile);
    assert(t.canWin&&t.wall.length&&(count(hand,tile)===4||(pong&&hand.includes(tile))),'当前不能杠这张牌');
    if(pong) {remove(hand,[tile]);pong.tiles.push(tile);pong.kind='kong';}
    else {remove(hand,Array(4).fill(tile));t.melds[seat].push({kind:'kong',tiles:Array(4).fill(tile),concealed:true});}
    draw(room,seat,kit,true);return;
  }
  assert(cmd.move==='discard'&&hand.includes(cmd.tile),'请选择手里的牌');
  const tile=cmd.tile;
  remove(hand,[tile]);t.discards[seat].push(tile);t.lastDraw=null;
  const options=[0,1,2,3].map(other=>claimOptions(t,other,seat,tile).filter(o=>
    (o.id!=='kong'||t.wall.length)&&(o.id!=='hu'||room.settings?.rule!=='self-draw')));
  if(!options.some(list=>list.length)) {draw(room,(seat+1)%4,kit);return;}
  t.stage='claim';t.claim={from:seat,tile,options,answers:{},deadline:now+15_000};
  t.notice=room.players[seat].name+' 已出牌，等待应答';
}
export function mahjongView(t,seat,reveal) {
  const options=t.claim&&!Object.hasOwn(t.claim.answers,seat)?t.claim.options[seat]:[];
  const canAct=t.stage==='discard'&&t.turn===seat&&t.canWin;
  const hand=t.hands[seat];
  const kong=canAct&&t.wall.length?[...new Set(hand)].filter(tile=>count(hand,tile)===4||t.melds[seat].some(m=>m.kind==='pong'&&m.tiles[0]===tile)):[];
  return {hand,hands:reveal?t.hands:null,counts:t.hands.map(h=>h.length),dealer:t.dealer,lastDealer:t.lastDealer??null,lastDealerName:t.lastDealerName??null,lastDice:t.lastDice??null,dice:t.dice??null,rolledAt:t.rolledAt??0,turn:t.turn,stage:t.stage,wall:t.wall.length,notice:t.notice,lastDraw:t.turn===seat?t.lastDraw:null,
    discards:t.discards,melds:t.melds.map((melds,i)=>melds.map(m=>m.concealed&&i!==seat&&!reveal?{...m,tiles:[-1,-1,-1,-1]}:m)),
    claim:t.claim?{from:t.claim.from,tile:t.claim.tile,deadline:t.claim.deadline,options}:null,kong,hu:canAct&&winning(hand,t.melds[seat].length)};
}
