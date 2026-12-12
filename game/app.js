const $=id=>document.getElementById(id);
const reveal=(id,visible)=>{$(id).hidden=!visible;};
const modeNames={classic:'你画我猜',relay:'猜画传递'};
const gridToggle=$('grid-toggle');
if(gridToggle) gridToggle.onclick=()=>{
  const show=gridToggle.getAttribute('aria-pressed')!=='true';
  gridToggle.setAttribute('aria-pressed',String(show));
  $('studio').classList.toggle('no-grid',!show);
};
const backend = location.hostname === 'grubbsbai.github.io'
  ? 'https://218.244.145.79/game/draw/api/game'
  : new URL('api/game', location.href).href;
let token=sessionStorage.getItem('draw-relay-token');
let roomCode=sessionStorage.getItem('draw-relay-code');
function remembered(code) {
  try {return localStorage.getItem('draw-relay-member:'+code);} catch {return null;}
}
function roomPassword(code) {
  try {return sessionStorage.getItem('draw-relay-password:'+code)??localStorage.getItem('draw-relay-password:'+code);}
  catch {return null;}
}
function saveRoomPassword(code,password) {
  try {
    sessionStorage.setItem('draw-relay-password:'+code,password);
    localStorage.setItem('draw-relay-password:'+code,password);
  } catch {}
}
if(!token) {
  try {
    roomCode=localStorage.getItem('draw-relay-active');
    token=roomCode&&remembered(roomCode);
  } catch {}
}
let directoryRequest=0;
let room=null, strokes=[], active=null, boardKey='', writable=false, busy=false, polling=false, revision=0, sending=Promise.resolve(), statusUntil=0, timeOrigin=0;
const ctx=$('board').getContext('2d');
function message(text) {$('status').textContent=text;reveal('status',!!text);statusUntil=Date.now()+6000;}
async function rpc(action,data={}) {
  const credentials=['rooms','word-categories','submit-word'].includes(action)?{}:{token,code:roomCode};
  const response=await fetch(backend,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action,...credentials,...data})});
  const result=await response.json();
  if(!response.ok) throw new Error(result.error || '操作失败');
  return result;
}
function remember() {
  if(!roomCode||!token) return;
  sessionStorage.setItem('draw-relay-code',roomCode);
  sessionStorage.setItem('draw-relay-token',token);
  try {
    localStorage.setItem('draw-relay-member:'+roomCode,token);
    localStorage.setItem('draw-relay-active',roomCode);
  } catch {}
}
function leave(forget=false) {
  revision++;
  try {
    if(forget&&remembered(roomCode)===token) {
      localStorage.removeItem('draw-relay-member:'+roomCode);
      localStorage.removeItem('draw-relay-password:'+roomCode);
      sessionStorage.removeItem('draw-relay-password:'+roomCode);
    }
    if(localStorage.getItem('draw-relay-active')===roomCode) localStorage.removeItem('draw-relay-active');
  } catch {}
  token=null;room=null;roomCode=null;
  sessionStorage.removeItem('draw-relay-token');
  sessionStorage.removeItem('draw-relay-code');
  $('name').reset();render();refreshRooms();
}
async function resume(code,savedToken) {
  if(busy) return;
  busy=true;revision++;
  try {
    const result=await rpc('state',{code,token:savedToken});
    token=savedToken;roomCode=code;remember();updateRoom(result.room);
    message('');
  } catch(error) {
    if(/关闭|失效|过期/.test(error.message)) {
      try {if(remembered(code)===savedToken) localStorage.removeItem('draw-relay-member:'+code);} catch {}
      refreshRooms();
    }
    message(error.message);
  } finally {busy=false;}
}
function openJoin(code='') {
  const form=$('join');
  form.reset();
  form.elements.code.value=code;
  reveal('join-error',false);
  $('join-dialog').showModal();
  form.elements[code?'password':'code'].focus();
}
async function refreshRooms() {
  if(room) return;
  const request=++directoryRequest;
  const button=$('refresh-rooms');
  button.disabled=true;
  try {
    const {rooms,limit}=await rpc('rooms');
    if(request!==directoryRequest||room) return;
    $('directory-count').textContent=rooms.length+' / '+limit;
    $('directory-status').textContent=rooms.length?'':'还没有开放的房间。';
    reveal('directory-status',!rooms.length);
    $('room-list').replaceChildren(...rooms.map(entry=>{
      const row=item('li','');
      const choice=item('button','');
      choice.type='button';
      choice.className='room-choice secondary';
      const saved=remembered(entry.code);
      choice.disabled=!saved&&(entry.phase!=='lobby'||entry.count>=entry.maxPlayers);
      const info=item('span','');
      info.append(item('strong',entry.roomName??entry.code),item('small',entry.code,'room-id'),item('small',modeNames[entry.mode],'mode-badge '+entry.mode));
      const status=saved?'重新进入':entry.phase==='play'?'游戏中':entry.phase==='results'?'已结束':choice.disabled?'已满':entry.locked===false?'点击加入':'需要密码';
      const availability=item('span','');
      availability.append(item('strong',entry.count+' / '+entry.maxPlayers),item('small',status));
      choice.append(info,availability);
      choice.onclick=()=>{
        if(saved) {resume(entry.code,saved);return;}
        if(entry.locked===false) act('join',{code:entry.code});
        else openJoin(entry.code);
      };
      row.append(choice);
      return row;
    }));
  } catch {
    if(request!==directoryRequest||room) return;
    $('directory-count').textContent='';
    $('directory-status').textContent='房间列表暂不可用，请刷新或输入房间号。';
    reveal('directory-status',true);
  } finally {
    if(request===directoryRequest) button.disabled=false;
  }
}
$('refresh-rooms').onclick=refreshRooms;
$('open-join').onclick=()=>openJoin();
for(const button of document.querySelectorAll('[data-close-dialog]')) {
  button.onclick=()=>$(button.dataset.closeDialog).close();
}
const wordForm=$('word-form');
const feedback=$('word-feedback');
function wordFeedback(text) {feedback.textContent=text;feedback.hidden=!text;}
$('open-word-submit').onclick=async()=>{
  if($('word-dialog').open) return;
  wordFeedback('');
  $('word-dialog').showModal();
  wordForm.elements.word.focus();
  const list=wordForm.elements.category;
  if(list.options.length>1) return;
  try {
    const {categories}=await rpc('word-categories');
    list.options.length=1;
    for(const category of categories) {
      const option=item('option',category);
      option.value=category;list.append(option);
    }
  } catch {wordFeedback('词库类别加载失败，请关闭后重试。');}
};
wordForm.onsubmit=async event=>{
  event.preventDefault();
  const submit=wordForm.querySelector('button[type=submit],button:not([type])');
  if(submit.disabled) return;
  submit.disabled=true;
  try {
    await rpc('submit-word',Object.fromEntries(new FormData(wordForm)));
    wordForm.elements.word.value='';
    wordFeedback('已添加到词库，新开局有机会抽到。');
    wordForm.elements.word.focus();
  } catch(error) {wordFeedback(error.message);}
  finally {submit.disabled=false;}
};
function updateRoom(next) {
  room=next;
  timeOrigin=performance.now()-(room.serverNow??Date.now());
  if(roomCode!==room.code||sessionStorage.getItem('draw-relay-token')!==token) {roomCode=room.code;remember();}
  render();
}
async function act(action,data={}) {
  if(busy) return;
  busy=true;
  revision++;
  try {
    await sending;
    const result=await rpc(action,data);
    if(result.closed) leave(true);
    else {
      if(result.token) {token=result.token;roomCode=null;}
      if(action==='create'&&data.password) saveRoomPassword(result.room.code,data.password);
      updateRoom(result.room);
    }
    message('');
    return true;
  } catch(e) {
    const error=e.message==='Failed to fetch'?'联机服务暂时无法访问':e.message;
    if(action==='create'&&$('create-room-dialog').open) {$('create-room-error').textContent=error;reveal('create-room-error',true);}
    else if(action==='join'&&$('join-dialog').open) {$('join-error').textContent=error;reveal('join-error',true);}
    else message(error);
  }
  finally {busy=false;}
}
async function poll() {
  if(Date.now()>statusUntil) reveal('status',false);
  if(!token||busy||polling) return;
  const known=token;
  const version=revision;
  polling=true;
  try {
    const result=await rpc('state');
    if(known===token&&version===revision) updateRoom(result.room);
  } catch(e) {
    if(known===token&&version===revision&&/关闭|失效|过期/.test(e.message)){leave(true);message(e.message);}
  } finally {polling=false;}
}
function item(tag,text,className='') {
  const el=document.createElement(tag);
  el.textContent=text;
  if(className) el.className=className;
  return el;
}
const playerColors=['#ffb4c2','#8edaff','#ffd078','#bba8ff','#8ce0ba','#ffad82','#d9eb87','#f9a9eb'];
function renderPlayers(players, phase, classic) {
  $('players').replaceChildren(...players.map((player, seat) => {
    const self=seat===room.seat;
    const drawing=!!classic && seat===classic.drawerSeat;
    const solved=classic?.solved?.find(entry=>entry.seat===seat);
    const row=item('li','');
    row.className='player';
    row.dataset.current=self;
    row.dataset.drawing=drawing;
    const avatar=item('span',Array.from(player.name || '?')[0]);
    avatar.className='avatar';
    avatar.style.setProperty('--player-color',playerColors[seat]);
    avatar.setAttribute('aria-hidden','true');
    const name=item('span',(player.name || '正在填写昵称')+(self?'（你）':''));
    name.className='player-name';
    const status=drawing?'正在画':solved?'第 '+(classic.solved.indexOf(solved)+1)+' 位猜中':phase==='play'&&player.done?'已提交':'';
    const presence=item('small',(player.online?'在线':'离线')+(status?' · '+status:''));
    presence.className='presence';
    presence.dataset.online=player.online===true;
    name.append(presence);
    const score=item('span',phase==='play'?player.score+' 分':'');
    score.className='score';
    if(room.host&&phase==='lobby'&&!self&&player.id) {
      const kick=item('button','踢出','secondary kick');
      kick.type='button';
      kick.setAttribute('aria-label','踢出 '+(player.name||'尚未填写昵称的玩家'));
      kick.onclick=()=>{if(confirm('将这位玩家移出房间？'))act('kick',{playerId:player.id});};
      row.append(avatar,name,kick);
    } else row.append(avatar,name,score);
    return row;
  }));
}
function draw(context,lines) {
  const {width,height}=context.canvas;
  context.clearRect(0,0,width,height);
  context.lineCap='round';context.lineJoin='round';
  for(const {color,size,points} of lines) {
    context.strokeStyle=color;context.lineWidth=size*width/800;
    const [[x,y]]=points;
    context.beginPath();
    context.moveTo(x*width/1000,y*height/1000);
    if(points.length===1) context.lineTo(x*width/1000+.04,y*height/1000);
    else for(const [a,b] of points.slice(1)) context.lineTo(a*width/1000,b*height/1000);
    context.stroke();
  }
}
function render() {
  reveal('entrance',!room);reveal('room',!!room);
  renderChat(room?.classic??null);
  if(!room) {boardKey='';active=null;return;}
  const {phase,mode,players,host,name,classic,task}=room;
  const lobby=phase==='lobby';
  const password=host&&lobby?roomPassword(room.code):null;
  reveal('room-invite',!!password||!!room.invite);
  reveal('password-line',!!password);
  reveal('copy-invite',!!password);
  reveal('copy-invite-link',!!room.invite);
  if(password) $('room-password').textContent=password;
  const {seconds=60,rounds=1,rule='standard'}=room.settings??{};
  const position=mode==='relay'?room.step:room.round;
  const stage=(position%players.length)+1;
  const cycle=Math.floor(position/players.length)+1;
  const ready=players.length>=(mode==='relay'?3:2)&&players.every(p=>p.name);
  $('room-title').textContent=room.roomName??'房间 '+room.code;
  $('room-id').textContent=room.code;
  $('progress').textContent=modeNames[mode]+' · '+players.length+' 人'+(phase==='play'?' · 第 '+cycle+' / '+rounds+' 轮 · '+stage+' / '+players.length+(mode==='relay'?' 步':' 题'):' · '+rounds+' 轮 · '+seconds+' 秒/步 · '+(rule==='guesser-only'?'仅猜中者得分':'猜中者与画手得分'));
  reveal('close',host);reveal('leave',true);reveal('withdraw',!host&&lobby);
  reveal('name',lobby&&!name);reveal('lobby',lobby&&!!name);
  reveal('arena',phase==='play'||(lobby&&!!name));
  reveal('lobby-settings',lobby&&host);reveal('prepare',phase==='results'&&host);
  if(lobby) $('results').dataset.code='';
  if(lobby&&host) {
    const form=$('lobby-settings');
    const version=[room.code,mode,seconds,rounds,rule].join('/');
    if(form.dataset.version!==version) {
      form.elements.mode.value=mode;
      form.elements.seconds.value=seconds;
      form.elements.rounds.value=rounds;
      form.elements.rule.value=rule;
      form.dataset.version=version;
    }
  }
  reveal('start',host);$('start').disabled=!ready;
  $('lobby-help').textContent=ready?'':(mode==='relay'?'至少 3 人':'至少 2 人')+'，所有玩家填写昵称后可开始。';
  renderPlayers(players,phase,classic);
  reveal('play',phase==='play');reveal('results',phase==='results');
  renderCountdown();
  if(phase==='results') {if($('results').dataset.code!==room.code) {renderResults();$('results').dataset.code=room.code;}return;}
  if(phase!=='play') return;
  const done=players[room.seat].done;
  writable=classic ? classic.isDrawer : task.kind==='draw'&&!done;
  const key=room.code+'-'+(classic?room.round:room.step);
  if(key!==boardKey) {boardKey=key;strokes=structuredClone((classic??task).board);active=null;}
  else if(!writable) strokes=(classic??task).board;
  draw(ctx,strokes);
  $('board').classList.toggle('editable',writable);
  reveal('studio',!!classic||!done);
  const guessing=classic?!classic.isDrawer&&!classic.hasSolved:task.kind==='guess'&&!done;
  reveal('tools',writable);reveal('guess',!classic&&guessing);
  const hint=guessing?(classic?.hint??task?.hint):null;
  const hintNode=$('word-hint');
  if(hintNode) {
    hintNode.hidden=!hint;
    const hintText=hint?'提示：'+hint.length+' 字 · '+hint.category:'';
    if(hintNode.textContent!==hintText) hintNode.textContent=hintText;
  }
  reveal('submit',!classic&&writable);
  $('turn-label').textContent=classic?.hasSolved?'已猜中':done?'已交卷':writable?'绘画回合':'猜词回合';
  const taskText=classic ?
    (classic.isDrawer?'请画：'+classic.word:classic.hasSolved?'你已猜中，等其他玩家继续猜':classic.drawer+' 正在画，轮到你猜') :
    (done?'已提交，等待其他玩家（'+players.filter(p=>p.done).length+' / '+players.length+'）':task.kind==='draw'?'请画：'+task.word:'看画猜词');
  if($('task').textContent!==taskText) $('task').textContent=taskText;
}
const chatPanel=$('chat-panel'),chatLog=$('chat-log'),danmu=$('danmu');
let chatRoom=null,chatRound=null,previousChat=new Set(),lane=0,drag=null;
function renderChat(classic) {
  const waiting=room?.mode==='classic'&&room.phase==='lobby'&&!!room.name;
  reveal('chat-panel',waiting||!!classic);
  if(!waiting&&!classic) {
    $('chat-input').value='';
    toggleEmoji(false);
    if(chatRoom!==null){chatRoom=null;previousChat.clear();chatLog.replaceChildren();danmu.replaceChildren();resetChatPosition();}
    return;
  }
  $('chat-title').textContent=waiting?'房间聊天':'猜词和聊天';
  const inputLabel=waiting?'输入消息':'输入猜词或消息';
  $('chat-input').placeholder=inputLabel;
  $('chat-form').querySelector('label').textContent=inputLabel;
  const initialized=chatRoom===room.code;
  if(!initialized) {
    chatRoom=room.code;
    previousChat.clear();
    chatLog.replaceChildren();
  }
  if(waiting||chatRound!==room.round||classic?.isDrawer) danmu.replaceChildren();
  chatRound=room.round;
  const messages=(waiting?room.chat:classic.chat)??[];
  const current=new Set(messages.map(entry=>entry.id));
  for(const node of [...chatLog.children]) if(!current.has(node.dataset.id)) node.remove();
  let appended=false;
  for(const entry of messages) {
    if(previousChat.has(entry.id)) continue;
    const line=item('li','');
    line.dataset.id=entry.id;
    line.append(item('strong',entry.name+'：'),item('span',entry.text));
    if(entry.points) line.append(item('small',' +'+entry.points+' 分'));
    chatLog.append(line);
    appended=true;
    if(initialized&&classic&&!classic.isDrawer) emitDanmu(entry);
  }
  previousChat=current;
  if(appended) chatLog.scrollTop=chatLog.scrollHeight;
}
function emitDanmu(entry) {
  if(danmu.childElementCount>=12) danmu.firstElementChild.remove();
  const bullet=item('span','');
  bullet.className='danmu';
  const seat=room.players.findIndex(player=>player.name===entry.name);
  const color=playerColors[seat];
  if(color) bullet.style.setProperty('--player-color',color);
  bullet.append(item('strong',entry.name+':'),document.createTextNode(' '+entry.text));
  bullet.style.setProperty('--lane',lane++%5);
  bullet.addEventListener('animationend',()=>bullet.remove(),{once:true});
  danmu.append(bullet);
}
function moveChat(x,y) {
  const edge=6;
  chatPanel.style.left=Math.max(edge,Math.min(x,innerWidth-chatPanel.offsetWidth-edge))+'px';
  chatPanel.style.top=Math.max(edge,Math.min(y,innerHeight-chatPanel.offsetHeight-edge))+'px';
}
function resetChatPosition() {
  chatPanel.classList.remove('floating');
  chatPanel.style.removeProperty('top');chatPanel.style.removeProperty('left');
  reveal('chat-reset',false);
}
$('chat-reset').onclick=resetChatPosition;
const grip=$('chat-grip');
grip.addEventListener('pointerdown',event=>{
  if(event.button!==0||event.target.closest('button')) return;
  const bounds=chatPanel.getBoundingClientRect();
  drag={id:event.pointerId,x:event.clientX,y:event.clientY,left:bounds.left,top:bounds.top,moving:false};
  grip.setPointerCapture(event.pointerId);
});
grip.addEventListener('pointermove',event=>{
  if(!drag||drag.id!==event.pointerId) return;
  const dx=event.clientX-drag.x,dy=event.clientY-drag.y;
  if(!drag.moving&&Math.hypot(dx,dy)<5) return;
  drag.moving=true;
  chatPanel.classList.add('floating');
  reveal('chat-reset',true);
  moveChat(drag.left+dx,drag.top+dy);
});
for(const event of ['pointerup','pointercancel','lostpointercapture']) grip.addEventListener(event,()=>{drag=null;});
window.addEventListener('resize',()=>{
  if(!chatPanel.classList.contains('floating')) return;
  const bounds=chatPanel.getBoundingClientRect();
  moveChat(bounds.left,bounds.top);
});
$('chat-form').onsubmit=async event=>{
  event.preventDefault();
  if(chatPanel.hidden) return;
  const input=$('chat-input');
  const text=input.value.trim();
  if(!text) return;
  if(await act('chat',{phase:room.phase,round:room.round,text})&&input.value.trim()===text) input.value='';
};
function toggleEmoji(shown) {
  reveal('emoji-picker',shown);
  $('emoji-toggle').setAttribute('aria-expanded',String(shown));
}
$('emoji-toggle').onclick=()=>toggleEmoji($('emoji-picker').hidden);
for(const emoji of ['😀','😂','🤔','😮','🥳','😭','😅','🤯','😎','🙈','👏','👍','💡','🎉','❤️','⭐','😜','👀','🎨','🔥','🫡','🙌','🍿','🤝']) {
  const choice=item('button',emoji);
  choice.type='button';
  choice.onclick=()=>{
    const input=$('chat-input'),start=input.selectionStart,end=input.selectionEnd;
    if(input.value.length-(end-start)+emoji.length<=input.maxLength) input.setRangeText(emoji,start,end,'end');
    toggleEmoji(false);input.focus();
  };
  $('emoji-picker').append(choice);
}
$('chat-form').addEventListener('keydown',event=>{
  if(event.key==='Escape'&&!$('emoji-picker').hidden) {toggleEmoji(false);$('emoji-toggle').focus();}
});
function renderCountdown() {
  const remaining=room?.phase==='play'&&room.deadline
    ? Math.max(0,Math.ceil((room.deadline-(performance.now()-timeOrigin))/1000)):null;
  reveal('countdown',remaining!==null);
  if(remaining===null) return;
  const formatted=Math.floor(remaining/60)+':'+String(remaining%60).padStart(2,'0');
  if($('countdown').textContent!==formatted) $('countdown').textContent=formatted;
  $('countdown').dataset.urgent=remaining<=10;
}
function renderResults() {
  const ranking=[...room.players].sort((a,b)=>b.score-a.score);
  let lastScore=-1, rank=0;
  $('rank').replaceChildren(...ranking.map((p,i)=>{
    if(p.score!==lastScore) rank=i+1;
    lastScore=p.score;
    const row=item('li',p.name+' · '+p.score+' 分');row.value=rank;row.dataset.winner=rank===1;return row;
  }));
  $('replay').replaceChildren(...room.replay.map((chain,i)=>{
    const detail=document.createElement('details');
    detail.append(item('summary',(room.mode==='relay'?'传递链 ':'题目 ')+(i+1)+' · '+chain.word));
    for(const entry of chain.entries) {
      if(entry.kind==='draw') {
        const figure=document.createElement('figure'), canvas=document.createElement('canvas');
        canvas.width=800;canvas.height=500;canvas.setAttribute('aria-label',entry.name+' 的画作');
        figure.append(item('figcaption',entry.name+' 画'),canvas);detail.append(figure);
        draw(canvas.getContext('2d'),entry.board);
      } else detail.append(item('p',entry.name+' 猜：'+(entry.text||'未作答')+(entry.correct?' ✓':'')+(entry.points?' +'+entry.points+' 分':'')));
    }
    return detail;
  }));
}
function coords(event) {
  const box=$('board').getBoundingClientRect();
  return [(event.clientX-box.left)/box.width,(event.clientY-box.top)/box.height].map(n=>Math.max(0,Math.min(1000,Math.round(n*1000))));
}
$('board').addEventListener('pointerdown',event=>{
  if(!writable||active||event.button!==0)return;
  if(strokes.length>=96 || strokes.reduce((n,s)=>n+s.points.length,0)>=4400){message('画布已满，可以撤销或清空');return;}
  active={color:$('color').value,size:Number($('size').value),points:[coords(event)]};
  strokes.push(active);$('board').setPointerCapture(event.pointerId);draw(ctx,strokes);
});
$('board').addEventListener('pointermove',event=>{
  if(!active||!$('board').hasPointerCapture(event.pointerId)) return;
  const point=coords(event),prev=active.points.at(-1);
  if(Math.hypot(point[0]-prev[0],point[1]-prev[1])<3 || strokes.reduce((n,s)=>n+s.points.length,0)>=4500) return;
  active.points.push(point);draw(ctx,strokes);
  queueDraw();
});
function finish(event) {
  if(!active)return;
  if(event.type!=='lostpointercapture'&&!$('board').hasPointerCapture(event.pointerId))return;
  active=null;queueDraw();
}
for(const event of ['pointerup','pointercancel','lostpointercapture']) $('board').addEventListener(event,finish);
let drawTimer;
function queueDraw() {
  if(!room||!writable||drawTimer) return;
  const turn={round:room.round,step:room.step,token,code:roomCode};
  drawTimer=setTimeout(()=>{
    drawTimer=null;
    if(turn.code===roomCode&&turn.round===room?.round&&turn.step===room?.step) sendDraw(turn,structuredClone(strokes));
  },180);
}
function sendDraw(turn,board) {
  sending=sending.then(()=>rpc('draw',{...turn,board})).catch(e=>{
    if(turn.code===roomCode&&!/切换|时间到|已提交/.test(e.message)) message(e.message);
  });
  return sending;
}
function flushDraw() {
  if(!drawTimer||!room)return sending;
  clearTimeout(drawTimer);
  drawTimer=null;
  return sendDraw({round:room.round,step:room.step,token,code:roomCode},structuredClone(strokes));
}
for(const id of ['join','name','guess']) $(id).addEventListener('submit',async event=>{
  event.preventDefault();
  const data=Object.fromEntries(new FormData(event.currentTarget));
  const form=event.currentTarget;
  if(id==='guess') Object.assign(data,{round:room.round,step:room.step});
  if(await act(id==='guess'&&room.mode==='relay'?'submit':id,data)) {
    form.reset();
    if(id==='join') $('join-dialog').close();
  }
});
for(const entry of document.querySelectorAll('[data-mode]')) {
  entry.onclick=()=>{
    if(busy||room) return;
    const form=$('create');
    form.reset();
    form.elements.mode.value=entry.dataset.mode;
    $('create-room-title').textContent='创建'+modeNames[entry.dataset.mode]+'房间';
    reveal('create-room-error',false);
    $('create-room-dialog').showModal();
    form.elements.roomName.focus();
  };
}
$('create').onsubmit=async event=>{
  event.preventDefault();
  const form=event.currentTarget;
  const data=Object.fromEntries(new FormData(form));
  data.passwordProtected=form.elements.passwordProtected.checked;
  if(await act('create',data)) {
    $('create-room-dialog').close();
    $('name').elements.name.focus();
  }
};
$('copy-invite').onclick=async()=>{
  const password=roomPassword(room.code);
  if(!password) return;
  try {
    await navigator.clipboard.writeText('房间号：'+room.code+'\n房间密码：'+password);
    message('房间号和密码已复制');
  } catch {message('请手动复制房间号和密码');}
};
$('copy-invite-link').onclick=async()=>{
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
$('start').onclick=()=>act('start');
$('prepare').onclick=()=>act('prepare');
$('lobby-settings').onsubmit=async event=>{
  event.preventDefault();
  if(await act('settings',Object.fromEntries(new FormData(event.currentTarget)))) message('房间设置已保存');
};
$('close').onclick=()=>{if(confirm('关闭房间并清除本局记录？'))act('close');};
$('leave').onclick=()=>{flushDraw();leave();};
$('withdraw').onclick=()=>act('leave');
$('undo').onclick=()=>{if(writable){strokes.pop();draw(ctx,strokes);queueDraw();}};
$('clear').onclick=()=>{if(writable){strokes=[];draw(ctx,strokes);queueDraw();}};
const colors=[...document.querySelectorAll('[data-color]')];
function syncPalette() {
  for(const swatch of colors) swatch.setAttribute('aria-pressed',String(swatch.dataset.color===$('color').value));
}
for(const swatch of colors) swatch.onclick=()=>{
  $('color').value=swatch.dataset.color;
  syncPalette();
};
$('color').addEventListener('input',syncPalette);
$('submit').onclick=()=>act('submit',{step:room.step,board:structuredClone(strokes)});
setInterval(poll,1250);
setInterval(renderCountdown,250);
document.addEventListener('visibilitychange',()=>{if(!document.hidden) poll();});
refreshRooms();
const invitation=new URLSearchParams(location.hash.slice(1));
const invitedCode=invitation.get('room');
const invite=invitation.get('invite');
if(invitedCode&&invite) {
  history.replaceState(history.state,'',location.pathname+location.search);
  const member=invitedCode===roomCode?token:remembered(invitedCode);
  if(member) {
    token=member;roomCode=invitedCode;poll();
  } else {
    act('join',{code:invitedCode,invite}).then(joined=>{
      if(joined) $('name').elements.name.focus();
      else poll();
    });
  }
} else poll();
