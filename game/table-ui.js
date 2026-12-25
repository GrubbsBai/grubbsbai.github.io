import {setupChat} from './chat-ui.js?v=62';
const $=id=>document.getElementById(id);
const mode=document.body.dataset.game;
const mahjong=mode==='mahjong',gomoku=mode==='gomoku',soup=mode==='soup',poker=mode==='poker',undercover=mode==='undercover',trpg=mode==='trpg';
const ruleLabel=rule=>trpg?'AI 主持':undercover?'轮流发言 · 投票':soup?'经典问答':gomoku?(rule==='exact-five'?'恰好五子':'自由五子'):mahjong?({standard:'推倒胡', 'self-draw':'推倒胡 · 仅自摸',guangdong:'广东麻将 · 自摸简化','blood-battle':'四川 · 血战到底','blood-flow':'四川 · 血流成河'}[rule]??'推倒胡'):(rule==='no-spring'?'春天不翻倍':'经典计分');
const api=location.hostname==='grubbsbai.github.io'?new URL('https://218.244.145.79/game/'+mode+'/api/'):new URL('api/',location.href);
const key='party-table:'+mode+':';
const sessionKey=key+'session';
// Use the exact versioned URLs from table.css so CSS can reuse the image loads.
const mahjongArt=[
 'mahjong-table.webp?v=43','mahjong-racks-v33.svg?v=43','mahjong-compass.webp?v=43',
 'mahjong-dice.webp?v=43','mahjong-face.webp?v=43','mahjong-meld-flat.webp?v=1','mahjong-winds.webp?v=43'
];
const warmedImages=new Map();
function warmTableArt(background=false){
 const art=mahjong?mahjongArt:poker?['playing-cards-v52.webp?v=52','playing-card-back-v51.webp?v=51','poker-chips-v51.webp?v=51']:mode==='landlord'?['playing-cards-v52.webp?v=52','playing-card-back-v51.webp?v=51']:trpg?['trpg.webp?v=2']:[];
 if(document.documentElement.dataset.ui==='office')return;
 const connection=navigator.connection;
 if(background&&(document.hidden||connection?.saveData||['slow-2g','2g'].includes(connection?.effectiveType)))return;
 for(const asset of art){
  if(warmedImages.has(asset))continue;
  const image=new Image();
  warmedImages.set(asset,image);
  image.fetchPriority=background?'low':'auto';
  image.decoding='async';
  image.onerror=()=>warmedImages.delete(asset);
  image.src=new URL('./art/'+asset,import.meta.url).href;
  // Prime decoding as well as the HTTP cache, without waiting in the room flow.
  if(image.decode)void image.decode().catch(()=>{});
 }
}

function load(key,area=localStorage){try{return JSON.parse(area.getItem(key));}catch{return null;}}
function save(key,value,area=localStorage){try{if(value)area.setItem(key,JSON.stringify(value));else area.removeItem(key);}catch{}}
let session=load(sessionKey,sessionStorage)??load(key+'recent');
let room=null,busy=false,polling=false,requestVersion=0,lastView='',selected=new Set(),clockOffset=0;
const show=(id,visible)=>{$(id).hidden=!visible;};
function element(tag,text='',className=''){
 const node=document.createElement(tag);
 node.textContent=text;if(className)node.className=className;return node;
}
function button(text,execute,primary=false){
 const node=element('button',text,primary?'primary':'');
 node.type='button';node.onclick=execute;return node;
}
function message(text){$('status').textContent=text;show('status',!!text);}
async function rpc(action,data={}){
 const response=await fetch(api,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({action,...(action==='rooms'?{}:session),...data})});
 const result=await response.json();
 if(!response.ok) throw Error(result.error||'操作失败');
 return result;
}
function remember(){
 if(!session)return;
 save(sessionKey,session,sessionStorage);save(key+session.code,session);save(key+'recent',session);
}
function lobby(forget=false){
 if(session&&load(key+'recent')?.token===session.token)save(key+'recent',null);
 if(forget&&session&&load(key+session.code)?.token===session.token)save(key+session.code,null);
 session=null;save(sessionKey,null,sessionStorage);room=null;lastView='';selected.clear();requestVersion++;render();directory();
}
async function act(action,data={},reportError=message){
 if(busy)return false;
 if(action==='create'||action==='join'||action==='start')warmTableArt();
 busy=true;requestVersion++;
 try {
  const result=await rpc(action,data);
  if(result.closed)lobby(true);
  else {
   if(result.token){session={token:result.token,code:result.room.code};remember();}
   apply(result.room);
  }
  message('');return true;
 } catch(e){reportError(e.message);return false;}
 finally{busy=false;}
}
async function resume(saved){
 if(busy)return;
 warmTableArt();
 busy=true;requestVersion++;
 try {
  const result=await rpc('state',saved);
  session=saved;remember();apply(result.room);message('');
 }catch(e){
  if(/关闭|失效|过期/.test(e.message))save(key+saved.code,null);
  message(e.message);directory();
 }finally{busy=false;}
}
async function poll(){
 if(!session||polling||(busy&&!soup))return;
 const heartbeatOnly=busy;
 const version=requestVersion;
 polling=true;
 try {
  const {room:next}=await rpc('state');
  if(!heartbeatOnly&&version===requestVersion)apply(next);
 }catch(e){
  if(!heartbeatOnly&&version===requestVersion&&/关闭|失效|过期/.test(e.message)){lobby(true);message(e.message);}
 }finally{polling=false;}
}
async function directory(){
 $('refresh').disabled=true;
 try {
  const {rooms}=await rpc('rooms');
  $('directoryStatus').textContent=rooms.length?'选择房间，或手动输入房间号。':'暂无房间。';
  $('directory').replaceChildren(...rooms.map(item=>{
   const saved=load(key+item.code);
   const label=item.count+'/'+item.maxPlayers+' · '+(saved?'重新进入':item.phase==='play'?(trpg&&item.count<item.maxPlayers?'跑团中 · 可加入':'游戏中'):item.phase==='results'?'已结算':item.count>=item.maxPlayers?'已满':item.locked===false?'点击加入':'需要密码');
   const node=element('li');const action=button('',()=>{
    if(saved)resume(saved);
    else if(item.locked===false) act('join',{code:item.code});
    else {$('join').elements.code.value=item.code;$('join').elements.password.value='';$('join').elements.password.focus();}
   });
   action.append(element('strong',item.roomName??item.code),element('small',item.code+' · '+label,'room-id'));
   action.disabled=!saved&&((item.phase!=='lobby'&&!(trpg&&item.phase==='play'))||item.count>=item.maxPlayers);
   node.append(action);return node;
  }));
 }catch{$('directoryStatus').textContent='列表加载失败，请刷新或手动输入房间号。';}
 finally{$('refresh').disabled=false;}
}
function apply(next){
 clockOffset=performance.now()-next.serverNow;
 const stillChoosing=mahjong&&room?.code===next.code&&room.hand===next.hand&&room.table?.stage==='exchange'
  &&next.table?.stage==='exchange'&&!next.table.submitted[next.seat];
 if(!stillChoosing&&(!room||room.code!==next.code||room.revision!==next.revision))selected.clear();
 room=next;
 const {serverNow,...content}=next;
 const signature=JSON.stringify(content);
 if(signature!==lastView){lastView=signature;render();}
 updateTimer();
}
const suitNames=['黑桃','红桃','梅花','方块'];
const suitSymbols=['♠','♥','♣','♦'];
function face(value){
 if(mahjong){
  if(value===-1)return ['▧','',false];
  if(value>=27)return [['东','南','西','北','中','发','白'][value-27],'',value===31];
  const suit=Math.floor(value/9),number='一二三四五六七八九'[value%9];
  return [number,['万','条','筒'][suit],suit===0];
 }
 if(value>=52)return [value===52?'小王':'大王','♛',value===53];
 const suit=value%4,rank=Math.floor(value/4);
 return [['3','4','5','6','7','8','9','10','J','Q','K','A','2'][rank],suitSymbols[suit],suit%2===1];
}
function piece(value,interactive=false,index=-1,mini=false){
 const [rank,suit,red]=face(value);
 const immersive=immersiveTable();
 const label=mahjong?(value<0?'暗牌':rank+suit):value>=52?rank:suitNames[value%4]+rank;
 const node=interactive?button('',event=>{
  if(!mahjong||event.detail<=1)choose(index);
 }):element('span');
 if(mahjong&&interactive)node.ondblclick=()=>discardMahjongTile(value);
 node.className='piece'+(mini?' mini':'')+(immersive&&red?' red':'');
 if(mahjong&&immersive) {
  node.classList.add('mahjong-piece');
  if(value<0)node.classList.add('mahjong-back');
  else {
   const face=element('span','','mahjong-face');
   face.setAttribute('aria-hidden','true');
   face.style.backgroundPosition=(value%9*100/8)+'% '+(Math.floor(value/9)*100/3)+'%';
   node.append(face);
  }
 } else if(immersive)applyCardArt(node,value>=52?value-52:(Math.floor(value/4)+1)%13,value>=52?4:value%4);
 else node.textContent=label;
 node.setAttribute('aria-label',label);
 if(interactive){node.dataset.index=index;node.setAttribute('aria-pressed',String(selected.has(index)));}
 return node;
}
function choose(index){
 if(mahjong&&room.table.stage==='exchange'){
  if(selected.has(index))selected.delete(index);
  else if(selected.size<3)selected.add(index);
 } else if(mahjong){const already=selected.has(index);selected.clear();if(!already)selected.add(index);}
 else if(selected.has(index))selected.delete(index);
 else selected.add(index);
 syncHandSelection();
}
function syncHandSelection(){
 for(const node of $('hand').querySelectorAll('button')) node.setAttribute('aria-pressed',String(selected.has(Number(node.dataset.index))));
 renderActions();
}
function selectedPieces(){return [...selected].map(i=>room.table.hand[i]);}
function move(move,details={}){act('move',{move,revision:room.revision,hand:room.hand,...details});}
function discardMahjongTile(tile){
 if(room?.phase==='play'&&room.table.stage==='discard'&&room.table.turn===room.seat&&Number.isInteger(tile)&&(!room.table.allowed||room.table.allowed.includes(tile))){
  move('discard',{tile});
 }
}
function group(title,tiles){const box=element('div','','piece-group');box.append(element('p',title),...tiles.map(t=>piece(t,false,-1,true)));return box;}
function updateTimer(){
 const end=room?.phase==='play'?(room.table?.deadline??room.table?.claim?.deadline):null;
 show('timer',!!end);
 if(end)$('timer').textContent=Math.max(0,Math.ceil((end-(performance.now()-clockOffset))/1000))+(undercover?' 秒':room.table.deadline?' 秒准备':' 秒应答');
}
let replyKey='',replyIndex=-1;
function showLandlordReply(table){
 const key=JSON.stringify([room.code,room.hand,table.hand,table.lead.cards]);
 if(replyKey!==key){replyKey=key;replyIndex=-1;}
 replyIndex=(replyIndex+1)%table.replies.length;
 const cards=new Set(table.replies[replyIndex]);
 selected=new Set(table.hand.flatMap((card,index)=>cards.has(card)?[index]:[]));
 syncHandSelection();
 $('landlord-hint').focus();
}
if(mode==='landlord'){
 const hand=$('hand');
 let drag=null,suppressClick=false;
 hand.addEventListener('pointerdown',event=>{
  if(!event.isPrimary||event.button!==0)return;
  suppressClick=false;
  const card=event.target.closest('button[data-index]');
  if(card)drag={id:event.pointerId,start:Number(card.dataset.index),x:event.clientX,y:event.clientY,active:false,min:Infinity,max:-Infinity};
 });
 window.addEventListener('pointermove',event=>{
  if(!drag||drag.id!==event.pointerId)return;
  if(!drag.active){
   if(Math.abs(event.clientX-drag.x)<6||Math.abs(event.clientX-drag.x)<Math.abs(event.clientY-drag.y))return;
   drag.active=true;
   hand.setPointerCapture(event.pointerId);
   suppressClick=true;
  }
  const bounds=hand.getBoundingClientRect();
  const card=document.elementFromPoint(event.clientX,Math.min(bounds.bottom-2,Math.max(bounds.top+2,drag.y)))?.closest('#hand button[data-index]');
  if(!card)return;
  const end=Number(card.dataset.index),min=Math.min(drag.start,end),max=Math.max(drag.start,end);
  if(min>=drag.min&&max<=drag.max)return;
  drag.min=Math.min(min,drag.min);drag.max=Math.max(max,drag.max);
  for(let index=drag.min;index<=drag.max;index++)selected.add(index);
  syncHandSelection();
 });
 for(const type of ['pointerup','pointercancel','lostpointercapture'])window.addEventListener(type,event=>{if(drag?.id===event.pointerId)drag=null;});
 hand.addEventListener('click',event=>{
  if(suppressClick&&event.detail){event.stopImmediatePropagation();suppressClick=false;}
 },true);
}
function renderActions(){
 const {table,phase,seat}=room;
 const controls=[];
 if(phase==='play'){
  if(!mahjong&&table.turn===seat){
   if(table.stage==='bid'){
    controls.push(button('不叫',()=>move('bid',{bid:0})));
    for(let n=table.highest+1;n<=3;n++)controls.push(button('叫 '+n+' 分',()=>move('bid',{bid:n}),true));
   }else{
    const play=button('出牌',()=>move('play',{cards:selectedPieces()}),true);
    play.disabled=!selected.size;
    controls.push(play);
    if(table.lead){
     controls.push(button('不出',()=>move('pass')));
     if(table.lead.seat!==seat){
      const hint=button('提示',()=>showLandlordReply(table));
      hint.id='landlord-hint';
      hint.disabled=!table.replies?.length;
      if(hint.disabled)hint.title='没有可压过的牌';
      controls.push(hint);
     }
    }else {replyKey='';replyIndex=-1;}
   }
  }
  if(mahjong){
   if(table.stage==='exchange'&&!table.submitted[seat]){
    const tiles=selectedPieces();
    const exchange=button('确认换三张',()=>move('exchange',{tiles}),true);
    exchange.disabled=tiles.length!==3||new Set(tiles.map(tile=>Math.floor(tile/9))).size!==1;
    controls.push(exchange);
   }else if(table.stage==='missing'&&!table.submitted[seat]){
    ['万','条','筒'].forEach((label,suit)=>controls.push(button('缺'+label,()=>move('missing',{suit}))));
   }else if(table.claim?.options.length){
    for(const choice of table.claim.options){
     const label=choice.label+(choice.tiles?' '+choice.tiles.map(t=>face(t).slice(0,2).join('')).join(' '):'');
     controls.push(button(label,()=>move('claim',{choice:choice.id}),choice.id==='hu'));
    }
    controls.push(button('过',()=>move('claim',{choice:'pass'})));
   }else if(table.stage==='discard'&&table.turn===seat){
    if(table.hu)controls.push(button('自摸',()=>move('hu'),true));
    for(const tile of table.kong)controls.push(button('杠 '+face(tile).slice(0,2).join(''),()=>move('kong',{tile})));
    const discard=button('出牌',()=>discardMahjongTile(selectedPieces()[0]),true);
    discard.disabled=!selected.size||(!!table.allowed&&!table.allowed.includes(selectedPieces()[0]));controls.push(discard);
   }
  }
 }
 $('moves').replaceChildren(...controls);
}
function renderGomoku(table,seat,phase,players) {
 const {turn,black,board,last,line}=table;
 const playing=phase==='play';
 $('notice').textContent=playing?(turn===seat?'轮到你落子':players[turn].name+' 落子')+' · '+(turn===black?'黑棋':'白棋'):room.result.summary;
 const center=$('center');
 const sheet=workbookTable();
 if(!center.firstElementChild||center.firstElementChild.matches('table')!==sheet) {
  const grid=element(sheet?'table':'div','','gomoku-grid');
  const cells=sheet?grid.createTBody():null;
  grid.setAttribute('role','group');
  grid.setAttribute('aria-label','15 行 15 列棋盘');
  for(let i=0;i<board.length;i++) {
   const cell=button('',()=>act('move',{kind:'place',x:i%15,y:Math.floor(i/15),revision:room.revision}));
   cell.className='gomoku-cell';
   if(cells){
    const row=i%15===0?cells.insertRow():cells.rows[cells.rows.length-1];
    row.insertCell().append(cell);
   }else grid.append(cell);
  }
  center.replaceChildren(grid);
 }
 center.querySelectorAll('.gomoku-cell').forEach((cell,i)=>{
  const value=board[i];
  const stone=value===null?'':value===black?'black':'white';
  cell.dataset.stone=stone;
  cell.classList.toggle('last-stone',i===last);
  cell.classList.toggle('winning-stone',line.includes(i));
  cell.disabled=!playing||turn!==seat||value!==null;
  cell.setAttribute('aria-label','第 '+(Math.floor(i/15)+1)+' 行第 '+(i%15+1)+' 列'+(stone==='black'?'，黑棋':stone==='white'?'，白棋':'，空位'));
 });
 show('result',!playing);
 if(!playing) $('result').replaceChildren(element('h4','本局积分'),...room.result.deltas.map((delta,i)=>element('p',players[i].name+' +'+delta+' 分')));
}
function renderUndercover(table,phase,players,seat){
 const playing=phase==='play';
 const speaking=playing&&table.stage==='speech';
 const voting=playing&&table.stage==='vote';
 const myTurn=speaking&&table.turn===seat;
 const roundLabel=$('undercover-round');
 const sheet=workbookTable()&&!!roundLabel;
 if(roundLabel)roundLabel.textContent='第 '+table.round+' 轮';
 const stage=speaking?players[table.turn].name+' 发言':'投票';
 $('notice').textContent=!playing?room.result.summary:(sheet?'':'第 '+table.round+' 轮 · ')+stage;
 $('undercover-word').textContent=table.word??'白板 · 你没有词语';
 const log=$('chat-log');
 const key=room.code+':'+room.hand+':'+JSON.stringify(table.speeches);
 if(log.dataset.transcript!==key){
  log.dataset.transcript=key;
  log.replaceChildren(...table.speeches.map(({seat,text,round})=>{
   const line=element('li');
   line.append(element('strong',players[seat].name),element('span',' · 第 '+round+' 轮：','speech-round'),element('span',text??'跳过','speech-content'));
   return line;
  }));
  log.scrollTop=log.scrollHeight;
 }
 const form=$('chat-form');
 const turnKey=room.code+':'+room.hand+':'+table.round+':'+table.turn;
 if(form.dataset.turn!==turnKey){
  form.dataset.turn=turnKey;
  form.reset();
  undercoverChat.toggleEmoji(false);
 }
 show('chat-form',myTurn);
 show('undercover-pass',myTurn);
 $('undercover-chat-hint').textContent=myTurn?'请在倒计时结束前描述你的词语。':speaking?'等待 '+players[table.turn].name+' 发言。':voting?'发言已结束，请投票。':'本局发言已结束。';
 $('undercover-ballots').replaceChildren(...table.ballots.map(ballot=>{
  const tally=ballot.totals.map(({seat,count})=>players[seat].name+' '+count+' 票').join('、');
  const row=element('li');
  row.append(element('span','第 '+ballot.round+' 轮'+(ballot.runoff?'重投':'')+'：','ballot-round'),
   element('span',tally,'ballot-tally'),element('span',ballot.eliminated===null?'，无人出局':'，'+players[ballot.eliminated].name+' 出局','ballot-outcome'));
  return row;
 }));
 show('undercover-history',table.ballots.length>0);
 show('undercover-vote',voting);
 $('undercover-vote-status').textContent=voting?(!table.active[seat]?'你已出局，等待本轮投票结束。':table.hasVoted?'你已投票，结果将在投票结束后公布。':'请选择一名玩家，票数将在投票结束后公布。'):'';
 $('undercover-options').replaceChildren(...table.options.map(target=>button('投给 '+players[target].name,()=>{
  act('move',{kind:'vote',target,round:table.round,hand:room.hand});
 })));
 show('result',!playing);
 if(!playing)$('result').replaceChildren(
  element('h4','卧底：'+(table.spies??[table.spy]).map(index=>players[index].name+(index===table.whiteboardSeat?'（白板）':'')).join('、')),
  element('p','平民词语：'+table.civilianWord+' · 卧底词语：'+table.undercoverWord)
 );
}
const undercoverChat=undercover?setupChat($('chat-panel')):null;
if(undercover){
 let submitting=false;
 async function sendSpeech(kind) {
  const form=$('chat-form');
  if(form.hidden||submitting)return;
  const text=form.elements.text.value.trim();
  if(kind==='speak'&&!text)return;
  submitting=true;
  const send=$('undercover-send');
  send.disabled=true;
  $('undercover-pass').disabled=true;
  try{
   if(await act('move',{kind,text,revision:room.revision}))form.reset();
  }finally{
   submitting=false;
   send.disabled=false;
   $('undercover-pass').disabled=false;
  }
 }
 $('chat-form').onsubmit=event=>{
  event.preventDefault();
  sendSpeech('speak');
 };
 $('undercover-pass').onclick=()=>sendSpeech('skip');
}
function renderSoup(table,phase) {
 const playing=phase==='play';
 $('notice').textContent='汤面';
 const center=$('center');
 const questionKey=room.code+':'+room.hand;
 if(center.dataset.question!==questionKey){
  center.dataset.question=questionKey;
  $('soup-question').reset();
  $('soup-send-status').textContent='';
 }
 center.textContent=table.surface;
 const {found=0,total=0}=table.progress??{};
 const bar=$('soup-progress-bar');
 bar.max=total||1;
 if(total||!playing||!table.judgeReady) bar.value=found;
 else bar.removeAttribute('value');
 const progress=total?Math.floor(found*100/total)+'%':
   playing&&table.judgeReady?'正在整理线索…':'暂无线索进度';
 $('soup-progress-label').textContent=progress;
 const chat=$('soup-chat');
 const transcript=JSON.stringify(table.chat);
 if(chat.dataset.transcript!==transcript) {
  chat.dataset.transcript=transcript;
  chat.replaceChildren(...table.chat.map(({name,question,answer,hint})=>{
   const entry=element('li');
   const reply=element('div','','soup-reply');
   reply.append(element('blockquote',name+'：'+question),element('strong','AI 主持人：'+answer));
   if(hint)reply.append(element('div','提示：'+hint));
   entry.append(reply);
   return entry;
  }));
  chat.scrollTop=chat.scrollHeight;
 }
 show('soup-question',playing&&table.judgeReady);
 if($('soup-hint'))$('soup-hint').disabled=!table.hintAvailable;
 show('soup-key-status',playing&&!table.judgeReady);
 show('soup-host-actions',playing&&room.host);
 show('result',!playing);
 if(!playing) $('result').replaceChildren(element('h4','汤底'),element('p',table.solution));
}
if(soup) {
 $('soup-question').onsubmit=async event=>{
  event.preventDefault();
  const field=event.currentTarget.elements.text;
  const text=field.value.trim();
  const send=$('soup-send');
  const status=$('soup-send-status');
  if(send.disabled) return;
  if(!text) {
   status.textContent='请输入问题';
   return;
  }
  if(busy) {
   status.textContent='房间操作正在进行，请稍后再发送';
   return;
  }
  send.disabled=true;
  status.textContent='正在发送，等待 AI 主持人回答…';
  try {
   const sent=await act('move',{kind:'ask',text,revision:room.revision},error=>{
    status.textContent=error+'。问题已保留。';
   });
   if(sent) {
    if(field.value.trim()===text) field.value='';
    status.textContent='';
   }
  } finally {
   send.disabled=false;
  }
 };
 $('soup-send').addEventListener('click',event=>{
  event.preventDefault();
  $('soup-question').requestSubmit();
 });
 if($('soup-hint'))$('soup-hint').onclick=()=>act('move',{kind:'hint',revision:room.revision});
 $('soup-skip').onclick=()=>act('skip-question',{hand:room.hand});
 $('soup-reveal').onclick=()=>{
  if(confirm('现在为全房间揭晓汤底？')) act('move',{kind:'reveal',revision:room.revision});
 };
}
function applyCardArt(node,column,row){
 node.classList.add('playing-card-art');
 node.style.backgroundPosition=(column*100/12)+'% '+row*25+'%';
}
const holdemRanks=['2','3','4','5','6','7','8','9','10','J','Q','K','A'];
function cornerCard(rank,symbol,suit) {
 const joker=suit===null;
 const red=joker?rank==='大王':suit===1||suit===3;
 const card=element('span','','corner-card'+(red?' red':''));
 card.setAttribute('aria-label',joker?rank:suitNames[suit]+rank);
 if(joker){
  const letters=element('b','JOKER','corner-joker');
  letters.setAttribute('aria-hidden','true');
  card.append(letters);
 }else card.append(element('b',rank),element('span',symbol));
 return card;
}
function holdemCards(cards) {
 const row=element('div','','holdem-cards');
 for(const card of cards) {
  const suit=Math.floor(card/13);
  const rank=holdemRanks[card%13];
  const label=suitNames[suit]+rank;
  const immersive=immersiveTable();
  const cardNode=element('span',immersive?'':label,'holdem-card');
  if(immersive)applyCardArt(cardNode,card%13,suit);
  cardNode.setAttribute('aria-label',label);
  row.append(cardNode);
 }
 return row;
}
function showPokerRules() {
 const examples=[
  ['皇家同花顺','同一花色的 10、J、Q、K、A。','H10 HJ HQ HK HA'],
  ['同花顺','同一花色的五张连续牌。','S5 S6 S7 S8 S9'],
  ['四条','四张相同点数的牌。','SA HA CA DA H7'],
  ['葫芦','三张相同点数的牌加一对。','SQ HQ CQ D8 S8'],
  ['同花','同一花色的五张牌。','D2 D5 D8 DJ DK'],
  ['顺子','五张连续牌。A 也可以作 A、2、3、4、5 中的低牌。','H4 C5 S6 D7 H8'],
  ['三条','三张相同点数的牌。','S9 H9 C9 D3 HK'],
  ['两对','两组不同点数的对子。','SJ HJ C4 D4 SA'],
  ['一对','两张相同点数的牌。','S10 D10 H3 C6 HQ'],
  ['高牌','以上牌型都未组成时，先比最高的一张。','S2 H5 C8 DJ HA'],
 ];
 const suits='SHCD';
 const items=examples.map(([name,description,cards])=>{
  const item=element('li');
  const values=cards.split(' ').map(card=>suits.indexOf(card[0])*13+holdemRanks.indexOf(card.slice(1)));
  item.append(element('strong',name),element('p',description),holdemCards(values));
  return item;
 });
 const ranks=$('poker-hand-ranks');
 ranks.hidden=workbookTable();
 const sheet=$('poker-rules').querySelector('.sheet-table');
 if(workbookTable()&&sheet){
  for(const row of sheet.querySelectorAll('.poker-rule-row'))row.remove();
  const body=sheet.tBodies[0];
  for(const [name,description,cards] of examples){
   const row=body.insertRow();
   row.className='poker-rule-row';
   const values=[[name,2],[description,2],[cards.split(' ').map(card=>suitNames[suits.indexOf(card[0])]+card.slice(1)).join('、'),3]];
   for(const [value,span] of values){
    const cell=row.insertCell();
    cell.colSpan=span;
    cell.className='sheet-bordered';
    cell.append(element('span',value));
   }
  }
 }else ranks.replaceChildren(...items);
 $('poker-rules').showModal();
}
function pokerTransfer(action,target,max,defaultAmount,playerName){
 const {hand,revision}=room;
 const label=action==='poker-lend'?'为 '+playerName+' 向牌局借入':'归还给牌局';
 const input=window.prompt(label+'的筹码数'+(max===null?'':'（1–'+max+'）'),String(defaultAmount));
 if(input===null)return;
 const amount=Number(input.trim());
 if(!Number.isSafeInteger(amount)||amount<1||(max!==null&&amount>max)){message(max===null?'请输入正整数筹码数':'请输入 1–'+max+' 的整数筹码数');return;}
 act(action,{target,amount,hand,revision});
}
function pokerAction(kind,amount) {
 return act('move',{kind,amount,revision:room.revision});
}
const winds=['东','南','西','北'];
let mahjongFocus=null,mahjongTableKey='';
function dieSprite(value,rolling,previous,variant){
 const die=element('span','','mahjong-die');
 const display=face=>{
  die.style.backgroundPosition=(face-1)*20+'% '+variant*100+'%';
 };
 display(previous??value);
 if(rolling&&!matchMedia('(prefers-reduced-motion: reduce)').matches) {
  const timer=setInterval(()=>display(1+Math.floor(Math.random()*6)),95);
  setTimeout(()=>{clearInterval(timer);display(value);},rolling);
 } else display(value);
 return die;
}
function windFor(seat,order){return winds[order.indexOf(seat)];}
// One tabletop model and one fixed tile size for standing and flat tiles.
const tableDepth=.82,tileWidth=.062,tileLength=tileWidth*132/96,tileThickness=.026;
const mahjongTileScale=.72,handPitch=tileWidth+.003,groupGap=.012,tileGap=.003;
const meldLanes={
 top:{x:.025,y:-.067,dx:1,dy:0,angle:180,space:.95},
 left:{x:-.105,y:1.072,dx:0,dy:-1,angle:90,space:1.10},
 right:{x:1.105,y:-.072,dx:0,dy:1,angle:-90,space:1.10},
 bottom:{x:1.065,y:1.187,dx:-1,dy:0,angle:0,space:1.16}
};
const mahjongPlaneObserver=new ResizeObserver(entries=>{
 for(const {target,contentRect:{width}} of entries)projectMahjongMeldPlane(target,width,target.parentElement.clientHeight);
});
const mahjongFaceArt=mahjong?new Image():null;
const mahjongFaceCells=[],mahjongHandInk=[];
if(mahjongFaceArt)mahjongFaceArt.onload=()=>{
 const plane=document.querySelector('.mahjong-meld-plane');
 if(plane)projectMahjongMeldPlane(plane);
};
function mahjongFaceCell(value){
 if(!mahjongFaceArt.naturalWidth)return null;
 if(!mahjongFaceCells[value]){
  const source=element('canvas');
  source.width=mahjongFaceArt.naturalWidth/9;source.height=mahjongFaceArt.naturalHeight/4;
  source.getContext('2d').drawImage(mahjongFaceArt,value%9*source.width,Math.floor(value/9)*source.height,
   source.width,source.height,0,0,source.width,source.height);
  mahjongFaceCells[value]=source;
 }
 return mahjongFaceCells[value];
}
function handTileInk(value){
 if(mahjongHandInk[value])return mahjongHandInk[value];
 const face=mahjongFaceCell(value);
 if(!face)return null;
 const ink=element('canvas');
 const marginX=Math.round(face.width*.065),marginY=Math.round(face.height*.055);
 ink.width=face.width-2*marginX;ink.height=face.height-2*marginY;
 const ctx=ink.getContext('2d',{willReadFrequently:true});
 ctx.drawImage(face,marginX,marginY,ink.width,ink.height,0,0,ink.width,ink.height);
 const pixels=ctx.getImageData(0,0,ink.width,ink.height);
 for(let i=0;i<pixels.data.length;i+=4){
  const darkest=Math.min(pixels.data[i],pixels.data[i+1],pixels.data[i+2]);
  pixels.data[i+3]*=Math.max(0,Math.min(1,(199-darkest)/45));
 }
 ctx.putImageData(pixels,0,0);
 mahjongHandInk[value]=ink;
 return ink;
}
function projectMahjongMeldPlane(plane,width=plane.clientWidth,height=plane.parentElement.clientHeight){
 if(!width||!height)return;
 if(!mahjongFaceArt.src)mahjongFaceArt.src=new URL('./art/mahjong-meld-flat.webp?v=1',import.meta.url).href;
 const tiles=[...plane.querySelectorAll('.mahjong-meld-tile')];
 const key=[width,height,devicePixelRatio,mahjongFaceArt.naturalWidth,plane.dataset.racks,
  ...tiles.map(tile=>tile.dataset.value+'/'+tile.style.cssText)].join('/');
 if(plane.dataset.projection===key)return;
 plane.dataset.projection=key;
 const leftFar=.265,farY=.158,farWidth=.470,leftNear=.177,nearY=.763,nearWidth=.646;
 const weight=farWidth/nearWidth,depthWeight=weight-1;
 const xSlope=leftNear*weight-leftFar,ySlope=nearY*weight-farY;
 const elevation=width*.49;
 const canvas=plane.previousElementSibling,density=Math.min(devicePixelRatio,2);
 canvas.width=Math.round(width*density);canvas.height=Math.round(height*density);
 const ctx=canvas.getContext('2d');
 ctx.scale(canvas.width/width,canvas.height/height);
 plane.style.height=width*tableDepth+'px';
 plane.style.transform='matrix3d('+[
  farWidth,0,0,0,xSlope/tableDepth,ySlope*height/(width*tableDepth),0,depthWeight/(width*tableDepth),
  0,0,1,0,leftFar*width,farY*height-tileThickness*mahjongTileScale*elevation,0,1
 ].join(',')+')';
 const project=(x,y,z=0)=>{
  const depth=1+depthWeight*y;
  return [width*(farWidth*x+xSlope*y+leftFar)/depth,(height*(ySlope*y+farY)-z*elevation)/depth];
 };
 const corners=(x,y,w,h,z)=>[
  project(x-w,y-h,z),project(x+w,y-h,z),project(x+w,y+h,z),project(x-w,y+h,z)
 ];
 const mix=(a,b,t)=>[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t];
 function outline(points,radius=.10){
  ctx.beginPath();
  for(const [i,point] of points.entries()){
   const previous=points[(i+points.length-1)%points.length],next=points[(i+1)%points.length];
   const start=mix(point,previous,radius),end=mix(point,next,radius);
   if(i)ctx.lineTo(...start);else ctx.moveTo(...start);
   ctx.quadraticCurveTo(...point,...end);
  }
  ctx.closePath();
 }
 function fill(points,color,edge){
  outline(points);
  ctx.fillStyle=color;ctx.fill();
  if(edge){ctx.strokeStyle=edge;ctx.lineWidth=Math.max(.5,width*.0008);ctx.stroke();}
 }
 function splitFace(points,firstPart,first,second){
  ctx.save();
  outline(points);ctx.clip();
  ctx.fillStyle=second;ctx.fillRect(0,0,width,height);
  outline(firstPart,0);
  ctx.fillStyle=first;ctx.fill();
  ctx.restore();
  outline(points);
  ctx.strokeStyle='#345342';ctx.lineWidth=Math.max(.5,width*.0008);ctx.stroke();
 }
 const ivory='#f2e5c6',green='#2b7146';
 function texture(value,face,point){
  const art=handTileInk(value);
  if(!art)return;
  ctx.save();
  outline(face);ctx.clip();
  // Piecewise affine sampling keeps the ink attached to the rotated face under perspective.
  const steps=4;
  const sw=art.width/steps,sh=art.height/steps;
  for(let y=0;y<steps;y++)for(let x=0;x<steps;x++){
   const a=point(x/steps,y/steps),b=point((x+1)/steps,y/steps);
   const c=point((x+1)/steps,(y+1)/steps),d=point(x/steps,(y+1)/steps);
   for(const [triangle,origin,dx,dy] of [
    [[a,b,d],a,[b[0]-a[0],b[1]-a[1]],[d[0]-a[0],d[1]-a[1]]],
    [[b,c,d],[b[0]+d[0]-c[0],b[1]+d[1]-c[1]],[c[0]-d[0],c[1]-d[1]],[c[0]-b[0],c[1]-b[1]]]
   ]){
    ctx.save();
    const center=triangle.reduce(([px,py],[tx,ty])=>[px+tx/3,py+ty/3],[0,0]);
    ctx.beginPath();
    triangle.forEach((v,i)=>{
     const [px,py]=mix(v,center,-.08);
     if(i)ctx.lineTo(px,py);else ctx.moveTo(px,py);
    });
    ctx.closePath();ctx.clip();
    ctx.transform(dx[0]/sw,dx[1]/sw,dy[0]/sh,dy[1]/sh,...origin);
    ctx.drawImage(art,-x*sw,-y*sh);
    ctx.restore();
   }
  }
  ctx.restore();
 }
 function tileSilhouette(floor,cap){
  const points=[...floor,...cap].sort(([ax,ay],[bx,by])=>ax-bx||ay-by);
  const cross=(a,b,c)=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
  function edge(points){
   const hull=[];
   for(const p of points){
    while(hull.length>1&&cross(hull.at(-2),hull.at(-1),p)<=0)hull.pop();
    hull.push(p);
   }
   return hull.slice(0,-1);
  }
  return [...edge(points),...edge([...points].reverse())];
 }
 // Straight runs meet short, equally inset arcs on each projected face.
 function roundedFace(points,color,edge='#877c61'){
  const radius=width*.0032;
  function tangent(a,b){
   return mix(a,b,Math.min(.26,radius/Math.max(.01,Math.hypot(b[0]-a[0],b[1]-a[1]))));
  }
  ctx.beginPath();
  points.forEach((corner,i)=>{
   const start=tangent(corner,points[(i+points.length-1)%points.length]);
   const end=tangent(corner,points[(i+1)%points.length]);
   if(i===0)ctx.moveTo(...start);else ctx.lineTo(...start);
   ctx.quadraticCurveTo(...corner,...end);
  });
  ctx.closePath();
  ctx.fillStyle=color;ctx.fill();
  ctx.lineWidth=Math.max(.45,width*.00072);
  ctx.strokeStyle=edge;ctx.stroke();
 }
 function flatTile(tile,floor,cap){
  const {x,y,w,h,z,angle,value}=tile;
  const covered=value===34;
  const silhouette=tileSilhouette(floor,cap);
  ctx.save();
  outline(silhouette,.15);ctx.clip();
  ctx.fillStyle=covered?'#667052':'#937f5f';ctx.fillRect(0,0,width,height);
  const seam=corners(x,y,w,h,z/2);
  for(const [i,top] of cap.entries()){
   const j=(i+1)%cap.length;
   if(cap[j][0]>=top[0])continue;
   const ceramic=i===2?'#e7d6b2':'#d5c59f';
   const back=i===2?'#337c4d':'#275e41';
   roundedFace([seam[i],seam[j],floor[j],floor[i]],covered?ceramic:back,covered?'#877c61':'#3b593e');
   roundedFace([top,cap[j],seam[j],seam[i]],covered?back:ceramic,covered?'#3b593e':'#877c61');
  }
  roundedFace(cap,covered?'#428653':'#fff0cf',covered?'#3b593e':'#877c61');
  if(!covered){
   const c=Math.cos(angle),s=Math.sin(angle);
   texture(value,cap,(u,v)=>{
    const dx=(u-.5)*tileWidth*mahjongTileScale*.87,dy=(v-.5)*tileLength*mahjongTileScale*.89;
    return project(x+dx*c-dy*s,y+(dx*s+dy*c)/tableDepth,z);
   });
  }
  ctx.restore();
  outline(silhouette,.15);
  ctx.strokeStyle='#43573d';ctx.lineWidth=Math.max(.5,width*.0009);ctx.stroke();
 }
 function prism(tile){
  const {x,y,w,h,z,side}=tile;
  const floor=corners(x,y,w,h,0),cap=corners(x,y,w,h,z);
  if(!side){flatTile(tile,floor,cap);return;}
  for(let i=0;i<4;i++){
   const j=(i+1)%4;
   if(cap[j][0]>=cap[i][0])continue;
   const points=[cap[i],cap[j],floor[j],floor[i]];
   const whiteFrom=[side==='left'||side==='top',side==='top',side==='right',false];
   const mixed=i%2===(side==='left'||side==='right'?0:1);
   const whiteEdge=side==='left'?3:side==='right'?1:side==='top'?0:2;
   if(mixed){
    const midX=i===1?x+w:i===3?x-w:x;
    const midY=i===0?y-h:i===2?y+h:y;
    const seamTop=project(midX,midY,z),seamBottom=project(midX,midY);
    splitFace(points,[cap[i],seamTop,seamBottom,floor[i]],whiteFrom[i]?ivory:green,whiteFrom[i]?green:ivory);
   }else fill(points,i===whiteEdge?ivory:green,'#345342');
  }
  const split=side==='left'?[cap[0],project(x,y-h,z),project(x,y+h,z),cap[3]]:
   side==='right'?[project(x,y-h,z),cap[1],cap[2],project(x,y+h,z)]:
   [cap[0],cap[1],project(x+w,y,z),project(x-w,y,z)];
  splitFace(cap,split,'#fff4d5','#479256');
 }
 const drawn=tiles.map(tile=>({
  x:parseFloat(tile.style.left)/100,y:parseFloat(tile.style.top)/100,
  w:parseFloat(tile.style.width)/200,h:parseFloat(tile.style.height)/200,
  z:tileThickness*mahjongTileScale,angle:Number(tile.dataset.angle)*Math.PI/180,value:Number(tile.dataset.value)
 }));
 for(const {side,count,start} of JSON.parse(plane.dataset.racks??'[]')){
  const axis=meldLanes[side],scale=mahjongTileScale;
  for(let i=0;i<count;i++){
   const position=start+(i+.5)*handPitch*scale;
   const x=axis.x+axis.dx*position,y=axis.y+axis.dy*position/tableDepth;
   const w=(axis.dx?tileWidth:tileThickness)*scale/2,h=(axis.dy?tileWidth:tileThickness)*scale/(2*tableDepth);
   drawn.push({x,y,w,h,z:tileLength*scale,side});
  }
 }
 drawn.sort((a,b)=>a.y-b.y);
 drawn.forEach(prism);
}
const claimedMeldTile=(meld,index)=>!meld.concealed&&index===(meld.claimedIndex??0);
const meldPitch=(meld,index)=>claimedMeldTile(meld,index) ? tileLength : tileWidth;
function meldLayout(melds,count,lane,scale){
 const rackGap=melds.length&&count ? .048 : 0;
 const meldLength=melds.reduce((sum,meld)=>sum+meld.tiles.reduce((total,_,i)=>total+meldPitch(meld,i)+tileGap,0)+groupGap,0);
 const total=meldLength+rackGap+count*handPitch;
 const available=lane.space*(lane.dy?tableDepth:1);
 const inset=Math.max(0,(available-total*scale)/2);
 return {inset,start:inset+(meldLength+rackGap)*scale};
}
function renderMahjongMelds(rack,melds,side,scale,inset){
 const key=JSON.stringify([melds,scale,inset]);
 if(rack.dataset.melds===key)return;
 rack.dataset.melds=key;
 const lane=meldLanes[side];
 let cursor=0;
 rack.hidden=!melds.length;
 rack.replaceChildren(...melds.map(meld=>{
  const type=meld.concealed?'暗杠':({chi:'吃',pong:'碰',kong:'明杠'})[meld.kind];
  const group=element('div','','mahjong-meld');
  group.setAttribute('role','group');
  group.setAttribute('aria-label',type);
  meld.tiles.forEach((value,index)=>{
   const sideways=claimedMeldTile(meld,index);
   const covered=meld.concealed&&(side!=='bottom'||index===0||index===3);
   const tile=element('span','','mahjong-meld-tile');
   tile.classList.toggle('is-sideways',sideways);
   tile.classList.toggle('is-covered',covered);
   const faceIndex=covered?34:value;
   tile.dataset.value=faceIndex;
   tile.setAttribute('role','img');
   tile.setAttribute('aria-label',covered?'扣牌':face(value).slice(0,2).join('')+(sideways?' · 横放':''));
   tile.style.setProperty('--face-x',faceIndex%9*100/8+'%');
   tile.style.setProperty('--face-y',Math.floor(faceIndex/9)*100/3+'%');
   const slab=element('span','','mahjong-flat-face');
   tile.append(slab);
   const distance=inset+(cursor+meldPitch(meld,index)/2)*scale;
   const angle=lane.angle+(sideways?-90:0);
   tile.dataset.angle=angle;
   const quarterTurn=angle%180!==0;
   tile.style.left=(lane.x+lane.dx*distance)*100+'%';
   tile.style.top=(lane.y+lane.dy*distance/tableDepth)*100+'%';
   tile.style.width=(quarterTurn ? tileLength : tileWidth)*scale*100+'%';
   tile.style.height=(quarterTurn ? tileWidth : tileLength)*scale*100/tableDepth+'%';
   slab.style.setProperty('--flat-rotation',angle+'deg');
   slab.style.width=(quarterTurn?100*tileWidth/tileLength:100)+'%';
   slab.style.height=(quarterTurn?100*tileLength/tileWidth:100)+'%';
   cursor+=meldPitch(meld,index)+tileGap;
   group.append(tile);
  });
  cursor+=groupGap;
  return group;
 }));
}
function renderMahjongTable(table) {
 const scene=$('mahjong-table');
 if(!immersiveTable()){
  $('board').insertBefore(mahjongHandArea,$('moves'));
  mahjongPlaneObserver.disconnect();
  scene.hidden=true;scene.replaceChildren();mahjongTableKey='';return;
 }
 scene.hidden=false;
 const order=table.order??[0,1,2,3];
 const self=order.indexOf(room.seat);
 const key=[room.code,room.hand,table.rolledAt].join('/');
 if(mahjongTableKey!==key){
  mahjongTableKey=key;mahjongFocus=null;
  const field=element('div','','mahjong-playfield');
  const surface=element('div','','mahjong-surface');
  const compass=element('div','','mahjong-compass');
  for(const wind of winds){
   const keyButton=button('',()=>{
    const selectedSeat=order[winds.indexOf(wind)];
    mahjongFocus=mahjongFocus===selectedSeat?null:selectedSeat;
    renderMahjongTable(room.table);
   });
   keyButton.dataset.wind=wind;
   keyButton.setAttribute('aria-pressed','false');
   compass.append(keyButton);
  }
  const dice=element('div','','mahjong-dice');
  if(table.dice){
   const elapsed=Math.max(0,performance.now()-clockOffset-table.rolledAt);
   const rolling=Math.max(0,1300-elapsed);
   dice.setAttribute('role','img');
   dice.setAttribute('aria-label','骰子 '+table.dice.join(' 和 '));
   dice.append(...table.dice.map((value,index)=>dieSprite(value,rolling,table.lastDice?.[index],index)));
  }
  compass.append(dice);
  field.append(surface,compass,element('p','','mahjong-wall'));
  scene.replaceChildren(field);
  const plane=element('div','','mahjong-meld-plane');
  const projected=element('div','','mahjong-meld-projection');
  const bodies=element('canvas','','mahjong-meld-bodies');
  bodies.setAttribute('aria-hidden','true');
  projected.append(bodies,plane);
  field.append(projected);
  mahjongPlaneObserver.disconnect();
  mahjongPlaneObserver.observe(plane);
  for(const side of ['left','top','right','bottom']){
   plane.append(element('div','','mahjong-melds melds-'+side));
   const profile=element('div','','mahjong-profile profile-'+side);
   const avatar=element('span','','mahjong-profile-avatar');
   avatar.setAttribute('aria-hidden','true');
   const info=element('div','','mahjong-profile-info');
   info.append(element('strong',''),element('small',''));
   profile.append(avatar,info);
   scene.append(profile);
  }
 }
 scene.querySelector('.mahjong-wall').textContent=table.stage==='seating'?'抽签定座':table.stage==='opening'?'掷骰定庄 · 稍后发牌':'牌墙剩余 '+table.wall+' 张';
 const compass=scene.querySelector('.mahjong-compass');
 for(const [offset,keyButton] of [...compass.querySelectorAll('button')].entries()){
  const seat=order[offset];
  keyButton.dataset.side=['bottom','right','top','left'][(offset-self+4)%4];
  keyButton.title=room.players[seat].name+(seat===table.lastDealer?' · 上一局庄家':'');
  keyButton.setAttribute('aria-label',winds[offset]+'位 · '+keyButton.title);
  keyButton.setAttribute('aria-pressed',String(mahjongFocus===seat));
  keyButton.classList.toggle('was-dealer',table.lastDealer===seat);
  keyButton.classList.toggle('is-turn',table.turn===seat);
 }
 const seats=['bottom','right','top','left'].map((side,offset)=>({side,seat:order[(self+offset)%4]}));
 const scale=mahjongTileScale;
 const racks=[];
 for(const {side,seat} of seats){
  const profile=scene.querySelector('.profile-'+side);
  const player=room.players[seat];
  profile.querySelector('.mahjong-profile-avatar').textContent=Array.from(player.name)[0]??'?';
  profile.querySelector('strong').textContent=player.name;
  profile.querySelector('strong').title=player.name;
  profile.querySelector('small').textContent=windFor(seat,order)+'风 · '+player.score+' 分'+(table.wins?.[seat]?' · 胡 '+table.wins[seat]+' 次':'');
  profile.classList.toggle('is-turn',table.turn===seat&&room.phase==='play');
  profile.classList.toggle('is-focused',mahjongFocus===seat);
  const melds=table.melds[seat];
  const rack=scene.querySelector('.melds-'+side);
  const count=side==='bottom'?0:table.counts[seat];
  const lane=meldLanes[side];
  const layout=meldLayout(melds,count,lane,scale);
  renderMahjongMelds(rack,melds,side,scale,side==='bottom'?0:layout.inset);
  if(count)racks.push({side,count,start:layout.start});
 }
 const plane=scene.querySelector('.mahjong-meld-plane');
 plane.dataset.racks=JSON.stringify(racks);
 projectMahjongMeldPlane(plane);
}

const chipValues=[10000,1000,500,100,25,10,5,1];
function chipImage(index,front=false){
 const chip=element('span','','felt-chip');
 chip.style.backgroundPosition=(index*100/7)+'% '+(front?'100%':'0%');
 chip.setAttribute('aria-hidden','true');
 return chip;
}
function chipStack(amount,{compact=false,front=false}={}) {
 const chips=element('div','','felt-chips'+(compact?' compact':'')+(front?' front':' top'));
 chips.setAttribute('aria-label',amount+' 筹码');
 for(const [index,value] of chipValues.entries()) {
  const count=Math.floor(amount/value);
  amount%=value;
  if(!count) continue;
  const group=element('span','','felt-chip-group');
  group.title=front?value+' 面值筹码':count+' × '+value;
  const stack=element('span','','felt-chip-stack');
  for(let layer=0;layer<Math.min(count,front?4:3);layer++)stack.append(chipImage(index,front));
  group.append(stack);
  if(count>1&&!front) group.append(element('span','×'+count,'felt-chip-count'));
  chips.append(group);
 }
 return chips;
}
function pokerSeatCards(table,index,playing){
 const revealed=table.hands?.[index];
 const cards=element('div','','holdem-cards poker-public-cards');
 if(revealed?.length){
  for(const value of revealed){
   const suit=Math.floor(value/13);
   cards.append(cornerCard(holdemRanks[value%13],suitSymbols[suit],suit));
  }
  return cards;
 }
 if(!playing||!(table.dealt?.[index]??true))return null;
 cards.setAttribute('aria-label','两张盖牌');
 for(let i=0;i<2;i++)cards.append(element('span','','holdem-card poker-card-back'));
 return cards;
}
function landlordBacks(count){
 const stack=element('div','','landlord-seat-cards landlord-stack');
 stack.setAttribute('aria-label','剩余 '+count+' 张牌');
 for(let i=0;i<Math.min(count,5);i++){
  const card=element('span','','holdem-card poker-card-back');
  card.setAttribute('aria-hidden','true');
  stack.append(card);
 }
 if(count)stack.lastElementChild.append(element('b',count,'landlord-card-count'));
 else stack.append(element('span','0','landlord-card-count'));
 return stack;
}
function landlordPile(title,values) {
 if(!immersiveTable())return group(title,values);
 const row=element('section','','landlord-play');
 const stack=element('div','','landlord-stack');
 stack.append(...values.map(value=>piece(value)));
 row.append(element('p',title),stack);
 return row;
}
function renderLandlordKitty(values) {
 const kitty=$('landlord-kitty');
 kitty.hidden=!values.length;
 if(!values.length){kitty.replaceChildren();return;}
 kitty.replaceChildren(element('span','地主底牌'),...values.map(value=>{
  if(!immersiveTable())return piece(value);
  const [rank,suit]=face(value);
  return cornerCard(rank,suit,value>=52?null:value%4);
 }));
}
const seatLayout=[
 [],[8],[8,2],[8,4,6],[8,4,2,6],
 [8,4,1,3,6],[8,7,4,2,6,9],[8,7,4,1,3,6,9],[8,7,4,1,2,3,6,9]
];
const mahjongHandArea=mahjong?$('hand').closest('.hand-area'):null;
const immersiveTable=()=>document.documentElement.dataset.ui!=='office';
const workbookTable=()=>document.documentElement.hasAttribute('data-sheet');
function renderCardTable(table,phase) {
 const layout=$('card-table');
 for(const seat of layout.querySelectorAll('.felt-seat'))seat.remove();
 if(!immersiveTable()) return;
 const positions=seatLayout[room.players.length];
 for(const [offset,position] of positions.entries()) {
  const index=(room.seat+offset)%room.players.length;
  const player=room.players[index];
  const seat=element('div','','felt-seat');
  seat.dataset.position=position;
  seat.dataset.turn=String(phase==='play'&&table.turn===index);
  seat.dataset.offline=String(!player.online);
  const avatar=element('span',Array.from(player.name)[0]??'?', 'felt-avatar');
  avatar.setAttribute('aria-hidden','true');
  avatar.style.setProperty('--seat-hue',String([155,34,215,310,18,183,265,64][index]));
  const name=element('strong',player.name+(offset===0?'（你）':''));
  name.title=name.textContent;
  const details=element('div','','felt-seat-details');
  details.append(name);
  const role=poker
   ? [index===table.button?'庄家':'',index===table.smallBlind?'小盲':index===table.bigBlind?'大盲':''].filter(Boolean).join(' · ')
   : table.landlord===null?'':index===table.landlord?'地主':'农民';
  const state=poker
   ? (table.folded[index]?'弃牌':table.stacks[index]===0?'全下':table.street[index]?'下注 '+table.street[index]:'')
   : table.stage==='bid'&&table.bids[index]!==null?(table.bids[index]===0?'不叫':table.bids[index]+' 分'):'';
  const debt=poker?(room.debts?.[index]??0):0;
  details.append(element('small',[role,poker?table.stacks[index]+' 筹码':table.counts[index]+' 张',state,debt?'欠牌局 '+debt+' 筹码':''].filter(Boolean).join(' · ')));
  seat.append(avatar,details);
  if(poker){
   const cards=offset===0?null:pokerSeatCards(table,index,phase==='play');
   const amount=table.street[index];
   if(cards||(phase==='play'&&amount>0)){
    const row=element('div','','poker-seat-table');
    if(cards){
     cards.classList.toggle('folded',table.folded[index]);
     row.append(cards);
    }
    if(phase==='play'&&amount>0)row.append(chipStack(amount,{compact:true}));
    seat.append(row);
   }
  }
  if(!poker&&offset!==0)seat.append(landlordBacks(table.counts[index]));
  layout.append(seat);
 }
}
function pokerCommunity(cards) {
 const row=holdemCards(cards);
 if(immersiveTable()||workbookTable()) {
  for(let i=cards.length;i<5;i++){
   const slot=workbookTable()?element('span','盖牌','holdem-card workbook-covered-card'):element('span','','holdem-card poker-card-back');
   slot.setAttribute('aria-hidden','true');
   row.append(slot);
  }
 }
 return row;
}
function pokerCellGrid(rows){
 const grid=element('table','','poker-cell-grid');
 grid.setAttribute('role','presentation');
 const body=grid.createTBody();
 for(const entries of rows){
  const row=body.insertRow();
  for(const [value,span] of entries){
   const cell=row.insertCell();
   cell.colSpan=span;
   if(typeof value==='string')cell.textContent=value;
   else cell.append(value);
  }
 }
 return grid;
}
function pokerTextCard(card){
 return card===undefined?'盖牌':suitNames[Math.floor(card/13)]+holdemRanks[card%13];
}
function renderPoker(table,phase) {
 const playing=phase==='play';
 const options=playing?table.options:null;
 $('notice').textContent=playing
   ? table.stage+' · '+(table.turn===room.seat?'轮到你':room.players[table.turn].name+' 操作中')
   : room.result.summary;
 const center=$('center');
 renderCardTable(table,phase);
 const immersive=immersiveTable();
 const streetTotal=table.street.reduce((sum,amount)=>sum+amount,0);
 const pot=element('p','底池 '+table.pot+' · 小盲 5 / 大盲 10',immersive?'felt-pot':'');
 center.replaceChildren(pot);
 if(immersive&&table.pot>0)center.append(chipStack(table.pot));
 if(immersive&&playing)center.append(element('small','本轮投入 '+streetTotal));
 if(table.community.length||immersive||workbookTable())center.append(pokerCommunity(table.community));
 const hand=element('div','','poker-own-cards');
 hand.append(element('strong','我的底牌'),holdemCards(table.hand));
 $('poker-hand').replaceChildren(hand);
 if(immersive||workbookTable()){
  const balance=table.stacks[room.seat];
  const wallet=element('div','','poker-wallet');
  wallet.append(element('strong','剩余筹码 '+balance));
  if(immersive&&balance>0)wallet.append(chipStack(balance,{front:true}));
  $('poker-hand').append(wallet);
 }
 if(workbookTable()){
  const round=[['公共牌',2],...Array.from({length:5},(_,i)=>[pokerTextCard(table.community[i]),1])];
  center.replaceChildren(pokerCellGrid([
   [['底池 '+table.pot,2],['小盲 5 / 大盲 10',2],['本轮投入 '+streetTotal,3]],
   round
  ]));
  $('poker-hand').replaceChildren(pokerCellGrid([
   [['我的底牌',2],...Array.from({length:2},(_,i)=>[pokerTextCard(table.hand[i]),1]),['剩余筹码 '+table.stacks[room.seat],3]]
  ]));
 }
 show('poker-actions',!!options);
 if(!options)delete $('poker-raise').dataset.raiseKey;
 if(options) {
  const callButton=$('poker-call');
  const due=Math.min(table.stacks[room.seat],options.toCall);
  callButton.textContent=due?(due===table.stacks[room.seat]?'全下跟注 '+due:'跟注 '+due):'过牌';
  callButton.onclick=()=>pokerAction(due?'call':'check');
  const canRaise=options.canRaise&&options.maxTo>table.bet;
  const canFullRaise=canRaise&&options.maxTo>=options.minTo;
  if(!canFullRaise)delete $('poker-raise').dataset.raiseKey;
  show('poker-raise',canFullRaise);
  show('poker-allin',canRaise);
  if(canRaise) $('poker-allin').onclick=()=>pokerAction('raise',options.maxTo);
  if(canFullRaise)renderRaiseChips(options,immersive);
 }
 show('result',!playing);
 if(!playing) {
  const reports=room.players.map((player,seat)=>{
   const line=element('div','','holdem-result');
   const delta=room.result.deltas[seat];
   line.append(element('p',player.name+' '+(delta>0?'+':'')+delta+' 筹码'+(table.categories[seat]?' · '+table.categories[seat]:'')));
   if(table.hands?.[seat]?.length)line.append(holdemCards(table.hands[seat]));
   return line;
  });
  if(workbookTable()){
   const rows=room.players.map((player,seat)=>{
    const delta=room.result.deltas[seat];
    const hand=table.hands?.[seat]??[];
    return [[player.name,1],[(delta>0?'+':'')+delta+' 筹码',2],
     [table.categories[seat]??'',2],[hand.map(pokerTextCard).join('、'),2]];
   });
   $('result').replaceChildren(pokerCellGrid(rows));
  }else $('result').replaceChildren(...reports);
 }
}
function renderRaiseChips(options,immersive){
 const form=$('poker-raise');
 const amount=form.elements.amount;
 const picker=$('poker-raise-chips');
 const key=[room.code,room.hand,room.table.stage,options.minTo,options.maxTo].join('/');
 amount.min=options.minTo;
 amount.max=options.maxTo;
 if(form.dataset.raiseKey!==key){
  amount.value=options.minTo;
  form.dataset.raiseKey=key;
 }
 show('poker-raise-chips',immersive||workbookTable());
 if(!immersive&&!workbookTable())return;
 const current=()=>amount.value===''?options.minTo:Number(amount.value);
 const controls=chipValues.map((value,index)=>{
  const control=button('',()=>{
   const next=current()+value;
   if(next<=options.maxTo){amount.value=next;sync();}
  });
  control.setAttribute('aria-label','加 '+value+' 筹码');
  control.title='加 '+value;
  if(immersive)control.append(chipImage(index));
  control.append(element('span','+'+value));
  return control;
 });
 function sync(){
  for(let i=0;i<controls.length;i++)controls[i].disabled=current()+chipValues[i]>options.maxTo;
 }
 amount.oninput=sync;
 picker.replaceChildren(...controls);
 sync();
}
if(poker) {
 $('poker-fold').onclick=()=>pokerAction('fold');
 $('poker-raise').onsubmit=event=>{
  event.preventDefault();
  pokerAction('raise',Number(event.currentTarget.elements.amount.value));
 };
}
const trpgItems=new Set();
let trpgItemsKey='';
function renderTrpgItems(table,seat,playing){
 const character=table.characters[seat],inventory=character?.inventory??[];
 const key=[room.code,room.hand,seat].join('/');
 if(trpgItemsKey!==key||!playing||!character){trpgItems.clear();trpgItemsKey=key;}
 for(const item of trpgItems)if(!inventory.includes(item))trpgItems.delete(item);
 const gear=$('trpg-character-gear'),tags=$('trpg-selected-items'),input=$('trpg-action-input');
 const disabled=!playing||!!(table.pending||table.check);
 const signature=JSON.stringify([inventory,[...trpgItems],disabled]);
 if(gear.dataset.items!==signature){
  gear.replaceChildren(...inventory.map(item=>{
   const control=button(item,()=>{
    if(trpgItems.has(item))trpgItems.delete(item);else trpgItems.add(item);
    renderTrpgItems(room.table,room.seat,room.phase==='play');
    $('trpg-action-input').focus();
   });
   control.setAttribute('aria-pressed',String(trpgItems.has(item)));
   control.setAttribute('aria-label','使用'+item);
   control.disabled=disabled;
   return control;
  }));
  if(!inventory.length)gear.append(element('span','无物品'));
  tags.replaceChildren(...[...trpgItems].map(item=>{
   const tag=element('span','','trpg-item-tag');
   const remove=button('×',()=>{
    trpgItems.delete(item);
    renderTrpgItems(room.table,room.seat,room.phase==='play');
   });
   remove.setAttribute('aria-label','移除使用'+item);
   tag.append(element('span','使用'+item),remove);
   return tag;
  }));
  gear.dataset.items=signature;
 }
 input.required=trpgItems.size===0;
}
function renderTrpg(table,phase,players,seat){
 const playing=phase==='play',character=table.characters[seat],check=table.check;
 $('trpg-title').textContent=table.scenario.title;
 const scene=table.publicScene;
 $('trpg-scene').textContent=scene.title;
 $('trpg-background').textContent=scene.background??'';
 show('trpg-background',!!scene.background);
 $('trpg-objective').textContent=scene.objective??'';
 $('trpg-setting').textContent=scene.setting??'';
 for(const [id,label,items] of [
  ['trpg-people','trpg-people-label',scene.people],
  ['trpg-objects','trpg-objects-label',scene.objects],
  ['trpg-action-hints','trpg-actions-label',scene.actions]
 ]){
  $(id).textContent=(items??[]).map(item=>{
   const relation=id==='trpg-people'?scene.relations?.find(entry=>item.startsWith(entry.name+'：')||item.startsWith(entry.name+':')):null;
   const status=relation?'（好感 '+relation.affinity+' · '+relation.attitude+(relation.condition!=='正常'?' · '+relation.condition:'')+'）':'';
   return '• '+item+status;
  }).join('\n');
  show(id,!!items?.length);
  show(label,!!items?.length);
 }
 show('trpg-attribution',phase==='results'&&!!table.scenario.source);
 if(table.scenario.source){
  $('trpg-credit').textContent=table.scenario.credit;
  $('trpg-source').href=table.scenario.source;
  $('trpg-license').href=table.scenario.license;
 }
 $('trpg-ai-status').textContent=table.aiError?(table.pendingResult?'掷骰结果已保留，主持人暂时无法裁定，请重试裁定，无需重新掷骰。':'主持人暂时无法回复，可重试上一次请求。'):table.pending?'AI 主持人正在回应…':'';
 show('trpg-retry',playing&&table.aiError);
 const characterForm=$('trpg-character');
 const creating=playing&&!!room.name&&!character;
 const profileSelect=characterForm.elements.profile;
 const available=table.availableProfiles??[];
 const profileSignature=JSON.stringify(available);
 if(available.length&&profileSelect.dataset.profiles!==profileSignature){
  const selected=profileSelect.value;
  profileSelect.replaceChildren(...available.map(profile=>{
   const option=element('option',profile.title);option.value=profile.id;return option;
  }));
  if(available.some(profile=>profile.id===selected))profileSelect.value=selected;
  profileSelect.dataset.profiles=profileSignature;
 }
 if(creating){
  const draftKey=[room.code,room.hand,seat,room.name].join('/');
  if(characterForm.dataset.draftKey!==draftKey){
   characterForm.reset();
   characterForm.elements.name.value=room.name;
   characterForm.dataset.draftKey=draftKey;
  }
 }else if(character)delete characterForm.dataset.draftKey;
 show('trpg-character',creating);
 show('trpg-character-card',!!character);
 if(character){
  $('trpg-character-name').textContent=character.name+' · '+character.title;
  $('trpg-character-stats').textContent=['体魄','机敏','意志'].map((trait,i)=>trait+' +'+character.values[i]).join(' · ');

 }
 renderTrpgItems(table,seat,playing);
 show('trpg-live',playing&&!!character);
 const latestEvent=table.journal.findLast(entry=>entry.kind==='事件');
 $('trpg-event-status').textContent=latestEvent?latestEvent.by+' · '+latestEvent.description:'';
 show('trpg-event-status',!!latestEvent);
 $('trpg-speech').querySelector('button[type=submit]').disabled=!!(table.pending||check);
 show('trpg-check',!!check);
 show('trpg-resolve',check?.target===seat);
 $('trpg-check').textContent=check?table.characters[check.target].name+' · '+check.trait+' · 难度 '+check.difficulty:'';
 show('trpg-ending',phase==='results');
 $('trpg-ending-text').textContent=table.ending;
 const body=$('trpg-journal'),log=$('trpg-log');
 const signature=[room.code,room.hand,table.sequence].join('/');
 if(body.dataset.entries!==signature){
  const pinned=log.scrollHeight-log.clientHeight-log.scrollTop<45;
  body.replaceChildren(...table.journal.map(entry=>{
   const row=element('tr','',entry.kind==='事件'?'trpg-event-row':'');
   row.append(...[entry.kind,entry.by,entry.description].map(value=>element('td',value)));
   return row;
  }));
  body.dataset.entries=signature;
  if(pinned)log.scrollTop=log.scrollHeight;
 }
}
if(trpg){
 void rpc('catalog').then(({scenarios})=>{
  const select=$('trpg-scenario-select');
  if(!scenarios?.length||!select)return;
  select.replaceChildren(...scenarios.map(script=>{
   const option=element('option',script.title);option.value=script.id;return option;
  }));
 }).catch(()=>{});
 const bind=(id,move,map=data=>data)=>{
  $(id).onsubmit=async event=>{
   event.preventDefault();
   const form=event.currentTarget;
   const data=map(Object.fromEntries(new FormData(form)));
   if(await act('move',{...data,move,revision:room.revision,hand:room.hand})&&['say','character'].includes(move)){
    form.reset();
    if(move==='say'){trpgItems.clear();renderTrpgItems(room.table,room.seat,room.phase==='play');}
   }
  };
 };
 bind('trpg-character','character');
 bind('trpg-speech','say',data=>({...data,items:[...trpgItems]}));
 bind('trpg-dice','roll',data=>({sides:Number(data.sides)}));
 $('trpg-resolve').onclick=()=>move('roll',{sides:20,resolve:true});
 $('trpg-retry').onclick=()=>move('retry');
}
function render(){
 show('entrance',!room);show('room',!!room);
 if(!room)return;
 const {table,seat,phase,players,limit}=room;
 const {rounds=4,rule='standard'}=room.settings??{};
 const prep=phase==='lobby';
 $('room').dataset.phase=phase;
 const finished=phase==='results'&&(trpg|| (poker?table.stacks.filter(Boolean).length<2:!soup&&room.hand>=rounds));
 $('code').textContent=room.roomName??'房间 '+room.code;
 $('room-id').textContent=room.code;
 $('progress').textContent=poker?(prep?players.length+' / '+limit+' 人 · 每人 '+room.settings.initialChips+' 筹码':'第 '+room.hand+' 手') : trpg?(prep?'准备阶段 · '+players.length+' / '+limit+' 人':phase==='play'?'跑团进行中':'本团已结束') : soup?(prep?'准备阶段 · '+players.length+' / '+limit+' 人':'第 '+room.hand+' 题'):(prep?'准备阶段 · '+players.length+' / '+limit+' 人 · 共 '+rounds+' 局':'第 '+room.hand+' / '+rounds+' 局')+' · '+ruleLabel(rule);
 show('copy-room-invite',!!room.invite);
 show('close',room.host);show('withdraw',!room.host&&phase==='lobby');
 show('nickname',(phase==='lobby'||trpg&&phase==='play')&&!room.name);show('roster',!!room.name);
 $('players').replaceChildren(...players.map((p,i)=>{
  const li=element('li','','player');
  if(table?.turn===i&&phase==='play')li.classList.add('current');
  const detail=[p.bot?'机器人':p.online?'在线':'离线',trpg?(table?.characters[i]?.name??'冒险者'):'',table&&mode==='landlord'&&table.landlord!==null?(table.landlord===i?'地主':'农民'):'',
    undercover&&table&&!table.active[i]?'已出局':'',table&&mahjong&&table.dealer===i?'庄家':'',table?.counts?table.counts[i]+' 张':'',table&&gomoku?(table.black===i?'黑棋':'白棋'):'',table&&poker?((i===table.button?'庄家 ':'')+(i===table.smallBlind?'小盲 ':i===table.bigBlind?'大盲 ':'')+(table.folded[i]?'已弃牌':table.street[i]?'下注 '+table.street[i]:'' )).trim():''].filter(Boolean).join(' · ');
  li.append(element('strong',(p.name||'待填写昵称')+(i===seat?'（你）':'')),element('span',detail),element('b',poker?(table?.stacks[i]??room.settings.initialChips)+' 筹码':(soup||trpg)?'':p.score+' 分'));
  if(poker){
   const debt=room.debts?.[i]??0;
   if(debt)li.append(element('span','欠牌局 '+debt+' 筹码','poker-debt'));
   if(phase==='results'){
    if(room.host&&table.stacks[i]===0){
     const lend=button('借出筹码',()=>pokerTransfer('poker-lend',i,null,room.settings.initialChips,p.name));
     lend.setAttribute('aria-label','借出筹码给 '+p.name);
     li.append(lend);
    }
    const repay=Math.min(debt,table.stacks[i]);
    if(i===seat&&repay>0)li.append(button('归还筹码',()=>pokerTransfer('poker-repay',i,repay,repay,p.name)));
   }
  }
  if(room.host&&prep&&i!==seat&&p.id) {
   const kick=button('踢出',()=>{if(confirm('将这位玩家移出房间？'))act('kick',{playerId:p.id});});
   kick.className='kick';kick.setAttribute('aria-label','踢出 '+(p.name||'尚未填写昵称的玩家'));
   li.append(kick);
  }
  return li;
 }));
 const ready=players.length>=(soup||trpg?1:poker?2:undercover?(room.settings.spyCount??1)*2+1:limit)&&players.every(p=>p.name);
 if($('add-bot')) {
  show('add-bot',room.host&&prep&&!!room.name);
  $('add-bot').disabled=players.length>=limit;
 }
 show('start',room.host&&!!room.name&&(prep||(phase==='results'&&!finished)));
 show('prepare',room.host&&phase==='results');
 $('prepare').textContent=finished?'返回准备阶段':'结束本组，返回准备';
 if(!soup&&!trpg) show('lobby-settings',room.host&&prep&&!!room.name);
 if(!soup&&!trpg&&room.host&&prep) {
  const form=$('lobby-settings'),version=[room.code,rounds,rule,room.settings.initialChips,room.settings.spyCount,room.settings.whiteboard].join('/');
  if(form.dataset.version!==version) {
   if(poker) form.elements.initialChips.value=room.settings.initialChips;
   else {form.elements.rounds.value=rounds;form.elements.rule.value=rule;}
   if(undercover&&form.elements.spyCount){
    form.elements.spyCount.value=room.settings.spyCount??1;
    form.elements.whiteboard.checked=!!room.settings.whiteboard;
   }
   form.dataset.version=version;
  }
 }
 $('start').disabled=!ready;$('start').textContent=phase==='results'?(soup?'下一题':poker?'下一手':'下一局'):trpg?'开始跑团':'开始游戏';
 $('waiting').textContent=phase==='lobby'&&!ready?(soup||trpg?'等待玩家填写昵称。':poker?'至少需要两位玩家填写昵称。':undercover?'当前卧底人数需要至少 '+((room.settings.spyCount??1)*2+1)+' 位玩家填写昵称。':'等待 '+limit+' 位玩家填写昵称。'):'';
 show('board',!!table);
 if(!table)return;
 if(poker){renderPoker(table,phase);return;}
 if(trpg){renderTrpg(table,phase,players,seat);return;}
 if(soup){renderSoup(table,phase);return;}
 if(undercover){renderUndercover(table,phase,players,seat);return;}
 if(gomoku){renderGomoku(table,seat,phase,players);return;}
 $('notice').textContent=phase==='results'?room.result.summary:table.notice;
 const center=[];
 if(mahjong){
  renderMahjongTable(table);
  if(table.stage==='seating'){
   center.push(element('p',table.order.map((seat,i)=>winds[i]+'风：'+players[seat].name).join(' · ')));
  }else if(table.stage==='opening'){
   for(const [i,roll] of table.rolls.entries())center.push(element('p',(i?'平手加掷：':'各家点数：')+roll.map(({seat,dice})=>players[seat].name+' '+dice.join('+')+'='+dice.reduce((a,b)=>a+b)).join(' · ')));
   center.push(element('p',players[table.dealer].name+' 点数胜出，庄家先摸牌。'));
  }else if(!immersiveTable())center.push(element('p','牌墙剩余 '+table.wall+' 张'));
  if(table.submitted?.[seat])center.push(element('p','已选择，等待其他玩家。'));
  if(table.claim)center.push(group(players[table.claim.from].name+' 出牌',[table.claim.tile]));
  for(let i=0;i<players.length;i++){
   const row=element('section','','table-row');
   row.append(element('h4',players[i].name));
   if(!immersiveTable())for(const meld of table.melds[i])row.append(group(({chi:'吃',pong:'碰',kong:'杠'})[meld.kind],meld.tiles));
   if(table.discards[i].length)row.append(group('弃牌',table.discards[i]));
   center.push(row);
  }
 }else{
  renderCardTable(table,phase);
  center.push(element('p',table.stage==='bid'?'当前最高叫分：'+table.highest:'底分 '+table.highest+' × '+table.multiplier,immersiveTable()?'felt-pot':''));
  if(table.stage==='bid'&&!immersiveTable())center.push(element('p',table.bids.map((n,i)=>players[i].name+' '+(n===null?'待叫':n===0?'不叫':n+' 分')).join(' · ')));
  renderLandlordKitty(table.kitty);
  if(table.lead)center.push(landlordPile(players[table.lead.seat].name+' · '+table.lead.type.kind,table.lead.cards));
 }
 if(phase==='results'&&table.hands)for(let i=0;i<players.length;i++)if(i!==seat&&table.hands[i].length)center.push(mahjong?group(players[i].name+' 的手牌',table.hands[i]):landlordPile(players[i].name+' 的手牌',table.hands[i]));
 $('center').replaceChildren(...center);
 show('result',phase==='results');
 if(phase==='results'){
  $('result').replaceChildren(element('h4',finished?'本组已结束 · 最后一局积分':'本局积分'),...room.result.deltas.map((delta,i)=>element('p',players[i].name+' '+(delta>0?'+':'')+delta+' 分')));
 }
 const canSelect=phase==='play'&&(mahjong&&table.stage==='exchange'&&!table.submitted[seat]||table.turn===seat&&(mahjong?table.stage==='discard':table.stage==='play'));
 const hand=$('hand');
 const tiles=table.hand.map((value,index)=>piece(value,canSelect&&(!mahjong||!table.allowed||table.allowed.includes(value)),index));
 if(mahjong&&immersiveTable()&&phase==='play'&&table.turn===seat&&table.lastDraw!==null){
  const drawIndex=table.hand.lastIndexOf(table.lastDraw);
  if(drawIndex>=0){
   const [drawn]=tiles.splice(drawIndex,1);
   drawn.classList.add('is-drawn');
   tiles.push(drawn);
  }
 }
 if(mahjong)hand.style.setProperty('--hand-count',String(Math.max(1,tiles.length)));
 hand.replaceChildren(...tiles);
 renderActions();updateTimer();
}
if(poker||mahjong||undercover||gomoku||mode==='landlord') {
 new MutationObserver(()=>{
  if(room)warmTableArt();
  if(room?.table) render();
 }).observe(document.documentElement,{attributes:true,attributeFilter:['data-ui','data-sheet']});
}
for(const id of ['create','join','nickname']) $(id).onsubmit=async event=>{
 event.preventDefault();
 const form=event.currentTarget;
 const data=Object.fromEntries(new FormData(form));
 if(undercover&&form.elements.whiteboard)data.whiteboard=form.elements.whiteboard.checked;
 if(id==='create') data.passwordProtected=form.elements.passwordProtected.checked;
 if(await act(id==='nickname'?'name':id,data))form.reset();
};
$('refresh').onclick=directory;$('back').onclick=()=>lobby();
$('withdraw').onclick=()=>act('leave');
$('close').onclick=()=>{if(confirm('关闭该房间？房间积分和当前对局将结束。'))act('close');};
$('start').onclick=()=>act('start');
if($('add-bot')) $('add-bot').onclick=()=>act('add-bot');
$('prepare').onclick=()=>{
 if(poker){if(confirm('返回准备阶段并重置筹码及欠款？'))act('prepare');return;}
 if(soup||trpg||room.hand>=room.settings.rounds||confirm('结束本组并返回准备阶段？房间累计积分会保留。'))act('prepare');
};
if(!soup&&!trpg) $('lobby-settings').onsubmit=async event=>{
 event.preventDefault();
 const form=event.currentTarget,data=Object.fromEntries(new FormData(form));
 if(undercover&&form.elements.whiteboard)data.whiteboard=form.elements.whiteboard.checked;
 if(await act('settings',data))message('房间设置已保存');
};
if(mahjong||poker||trpg||mode==='landlord'){
 const preload=()=>warmTableArt(true);
 if('requestIdleCallback' in window)window.requestIdleCallback(preload,{timeout:1500});
 else setTimeout(preload,250);
}
setInterval(poll,1500);
setInterval(updateTimer,250);
document.addEventListener('visibilitychange',()=>{if(!document.hidden)poll();});
$('copy-room-invite').onclick=async()=>{
 if(!room?.invite) return;
 const url=new URL(location.pathname,location.origin);
 url.hash=new URLSearchParams({room:room.code,invite:room.invite});
 try {
  await navigator.clipboard.writeText(url.href);
  message('邀请链接已复制');
 } catch {
  window.prompt('复制邀请链接',url.href);
 }
};
if(poker) {
 const rulesButton=$('poker-rules-open');
 if(rulesButton)rulesButton.onclick=showPokerRules;
}
directory();
const invitation=new URLSearchParams(location.hash.slice(1));
const inviteCode=invitation.get('room');
const invite=invitation.get('invite');
if(inviteCode&&invite) {
 history.replaceState(history.state,'',location.pathname+location.search);
 const member=inviteCode===session?.code?session:load(key+inviteCode);
 if(member) resume(member);
 else act('join',{code:inviteCode,invite}).then(joined=>{
  if(joined) $('nickname').elements.name.focus();
  else poll();
 });
} else poll();
