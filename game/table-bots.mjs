
import {beats,cardRank,combinations} from './landlord.mjs';
import {mahjongView,mahjongSetupChoice} from './mahjong.mjs';

export const botModes=['mahjong','landlord','gomoku','poker'];

function landlordChoice(table,seat) {
  if(table.phase==='bid') {
    const hand=table.hands[seat];
    const strong=hand.filter(card=>cardRank(card)>=15).length>=4;
    return {move:'bid',bid:table.highest===0?1:strong&&table.highest<3?table.highest+1:0};
  }
  const hand=table.hands[seat];
  if(combinations(hand).some(type=>beats(type,table.lead?.type)))return {move:'play',cards:hand};
  if(table.lead&&seat!==table.landlord&&table.lead.seat!==table.landlord)return {move:'pass'};
  const groups=new Map();
  for(const card of hand) {
    const rank=cardRank(card);
    if(!groups.has(rank))groups.set(rank,[]);
    groups.get(rank).push(card);
  }
  const candidates=[];
  for(const cards of groups.values()) {
    for(let n=1;n<=cards.length;n++)candidates.push(cards.slice(0,n));
  }
  for(let start=3;start<=14;start++){
    for(const [n,min] of [[1,5],[2,3],[3,2]]) {
      const run=[];
      for(let rank=start;rank<=14&&(groups.get(rank)?.length??0)>=n;rank++) {
        run.push(...groups.get(rank).slice(0,n));
        if(run.length>=min*n)candidates.push(run.slice());
      }
    }
  }
  if(groups.has(16)&&groups.has(17))candidates.push([...groups.get(16),...groups.get(17)]);
  const legal=candidates.flatMap(cards=>combinations(cards).filter(type=>beats(type,table.lead?.type)).map(type=>({cards,type})));
  legal.sort((a,b)=>Number(/炸/.test(a.type.kind))-Number(/炸/.test(b.type.kind))
    ||b.cards.length-a.cards.length||a.type.rank-b.type.rank);
  return legal.length?{move:'play',cards:legal[0].cards}:{move:'pass'};
}

function mahjongChoice(table,seat) {
  const view=mahjongView(table,seat,false);
  if(view.claim) {
    const choice=view.claim.options.find(option=>['hu','kong','pong'].includes(option.id));
    return {move:'claim',choice:choice?.id??'pass'};
  }
  if(view.hu)return {move:'hu'};
  if(view.kong.length)return {move:'kong',tile:view.kong[0]};
  function connection(tile) {
    let score=view.hand.filter(value=>value===tile).length*4;
    if(tile<27)for(const other of view.hand) {
      const gap=Math.abs(tile-other);
      if(gap>0&&gap<=2&&Math.floor(other/9)===Math.floor(tile/9))score+=3-gap;
    }
    return score;
  }
  const tile=(view.allowed??view.hand).reduce((least,value)=>connection(value)<connection(least)?value:least);
  return {move:'discard',tile};
}

function gomokuChoice(table,seat) {
  const {board}=table;
  function potential(x,y,player) {
    let best=0;
    for(const [dx,dy] of [[1,0],[0,1],[1,1],[1,-1]]) {
      let count=0;
      for(const sign of [-1,1]) {
        let a=x+dx*sign,b=y+dy*sign;
        while(a>=0&&a<15&&b>=0&&b<15&&board[b*15+a]===player) {
          count++;a+=dx*sign;b+=dy*sign;
        }
      }
      best=Math.max(best,count);
    }
    return best;
  }
  let best=-Infinity,cell=0;
  for(let i=0;i<board.length;i++) {
    if(board[i]!==null)continue;
    const x=i%15,y=Math.floor(i/15);
    const score=12**potential(x,y,seat)*1.1+12**potential(x,y,1-seat)
      -(Math.abs(x-7)+Math.abs(y-7))/20;
    if(score>best){best=score;cell=i;}
  }
  return {kind:'place',x:cell%15,y:Math.floor(cell/15)};
}

export function botMove(room) {
  const {table,players,mode}=room;
  if(mode==='mahjong'&&['seating','opening'].includes(table.stage))return null;
  if(mode==='mahjong'&&['exchange','missing'].includes(table.stage)){
    const picked=table.stage==='exchange'?table.exchanges:table.missing;
    const seat=players.findIndex((player,i)=>player.bot&&picked[i]===null);
    return seat<0?null:{seat,command:mahjongSetupChoice(table,seat)};
  }
  if(mode==='mahjong'&&table.claim) {
    const seat=players.findIndex((player,index)=>player.bot&&table.claim.options[index]?.length
      &&!Object.hasOwn(table.claim.answers,index));
    return seat<0?null:{seat,command:mahjongChoice(table,seat)};
  }
  const seat=table.turn;
  if(!players[seat]?.bot)return null;
  if(mode==='mahjong')return {seat,command:mahjongChoice(table,seat)};
  if(mode==='landlord')return {seat,command:landlordChoice(table,seat)};
  if(mode==='gomoku')return {seat,command:gomokuChoice(table,seat)};
  if(mode==='poker') {
    const due=table.bet-table.street[seat];
    const strong=table.hands[seat].every(card=>card%13>=8)
      ||table.hands[seat][0]%13===table.hands[seat][1]%13;
    const kind=due<=0?'check':due<=10||strong?'call':'fold';
    return {seat,command:{kind}};
  }
  return null;
}

