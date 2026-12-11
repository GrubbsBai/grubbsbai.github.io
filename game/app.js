const $=id=>document.getElementById(id);
const reveal=(id,visible)=>{$(id).hidden=!visible;};
const modeNames={classic:'你画我猜',relay:'猜画传递'};
const uiButtons=[...document.querySelectorAll('[data-ui-choice]')];
function setInterface(mode) {
  document.documentElement.dataset.ui=mode;
  for(const button of uiButtons) button.setAttribute('aria-pressed',String(button.dataset.uiChoice===mode));
}
setInterface(document.documentElement.dataset.ui==='office'?'office':'immersive');
for(const button of uiButtons) {
  button.onclick=()=>{
    setInterface(button.dataset.uiChoice);
    try {localStorage.setItem('draw-relay-ui',button.dataset.uiChoice);} catch {}
  };
}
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
      info.append(item('strong',entry.code),item('small',modeNames[entry.mode],'mode-badge '+entry.mode));
      const status=saved?'重新进入':entry.phase==='play'?'游戏中':entry.phase==='results'?'已结束':choice.disabled?'已满':'可加入';
      const availability=item('span','');
      availability.append(item('strong',entry.count+' / '+entry.maxPlayers),item('small',status));
      choice.append(info,availability);
      choice.onclick=()=>{
        if(saved) {resume(entry.code,saved);return;}
        openJoin(entry.code);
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
      if(action==='create') saveRoomPassword(result.room.code,data.password);
      updateRoom(result.room);
    }
    message('');
    return true;
  } catch(e) {
    const error=e.message==='Failed to fetch'?'联机服务暂时无法访问':e.message;
    if(action==='join'&&$('join-dialog').open) {$('join-error').textContent=error;reveal('join-error',true);}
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
function item(tag,text) {const el=document.createElement(tag);el.textContent=text;return el;}
function renderPlayers(players, phase, classic) {
  $('players').replaceChildren(...players.map((player, seat) => {
    const self=seat===room.seat;
    const drawing=!!classic && seat===classic.drawerSeat && classic.winner===null;
    const row=item('li','');
    row.className='player';
    row.dataset.current=self;
    row.dataset.drawing=drawing;
    const avatar=item('span',Array.from(player.name || '?')[0]);
    avatar.className='avatar';
    avatar.setAttribute('aria-hidden','true');
    const name=item('span',(player.name || '正在填写昵称')+(self?'（你）':''));
    name.className='player-name';
    const status=drawing?'正在画':phase==='play'&&player.done?'已提交':'';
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
  if(!room) {boardKey='';active=null;return;}
  const {phase,mode,players,host,name,classic,task}=room;
  const lobby=phase==='lobby';
  const password=host&&lobby?roomPassword(room.code):null;
  reveal('room-invite',!!password);
  if(password) $('room-password').textContent=password;
  const {seconds=60,rounds=1,rule='standard'}=room.settings??{};
  const position=mode==='relay'?room.step:room.round;
  const stage=(position%players.length)+1;
  const cycle=Math.floor(position/players.length)+1;
  const ready=players.length>=(mode==='relay'?3:2)&&players.every(p=>p.name);
  $('room-title').textContent='房间 '+room.code;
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
  writable=classic ? classic.isDrawer&&classic.winner===null : task.kind==='draw'&&!done;
  const key=room.code+'-'+(classic?room.round:room.step);
  if(key!==boardKey) {boardKey=key;strokes=structuredClone((classic??task).board);active=null;}
  else if(!writable) strokes=(classic??task).board;
  draw(ctx,strokes);
  $('board').classList.toggle('editable',writable);
  reveal('studio',!!classic||!done);
  const guessing=classic?!classic.isDrawer&&classic.winner===null:task.kind==='guess'&&!done;
  reveal('tools',writable);reveal('guess',guessing);
  const hint=guessing?(classic?.hint??task?.hint):null;
  const hintNode=$('word-hint');
  if(hintNode) {
    hintNode.hidden=!hint;
    const hintText=hint?'提示：'+hint.length+' 字 · '+hint.category:'';
    if(hintNode.textContent!==hintText) hintNode.textContent=hintText;
  }
  reveal('submit',!classic&&writable);reveal('next',!!classic&&(host||classic.isDrawer));
  $('turn-label').textContent=classic&&classic.winner!==null?'已猜中':done?'已交卷':writable?'绘画回合':'猜词回合';
  const taskText=classic ?
    (classic.winner!==null ? players[classic.winner].name+' 猜中了：'+classic.word : (classic.isDrawer?'请画：'+classic.word:classic.drawer+' 正在画，轮到你猜')) :
    (done?'已提交，等待其他玩家（'+players.filter(p=>p.done).length+' / '+players.length+'）':task.kind==='draw'?'请画：'+task.word:'看画猜词');
  if($('task').textContent!==taskText) $('task').textContent=taskText;
  $('guesses').replaceChildren(...(classic?.guesses??[]).map(g=>item('li',g.name+'：'+g.text)));
}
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
      } else detail.append(item('p',entry.name+' 猜：'+(entry.text||'未作答')+(entry.correct?' ✓':'')));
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
  entry.onclick=async()=>{
    if(busy||room) return;
    const choiceButtons=[...document.querySelectorAll('[data-mode]')];
    for(const button of choiceButtons) button.disabled=true;
    try {
      const password=Array.from(crypto.getRandomValues(new Uint8Array(4)),byte=>byte.toString(16).padStart(2,'0')).join('').toUpperCase();
      if(await act('create',{mode:entry.dataset.mode,password})) $('name').elements.name.focus();
    } finally {for(const button of choiceButtons) button.disabled=false;}
  };
}
$('copy-invite').onclick=async()=>{
  const password=roomPassword(room.code);
  if(!password) return;
  try {
    await navigator.clipboard.writeText('房间号：'+room.code+'\n房间密码：'+password);
    message('房间号和密码已复制');
  } catch {message('请手动复制房间号和密码');}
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
$('next').onclick=async()=>{await flushDraw();if(room?.classic)act('next',{round:room.round});};
setInterval(poll,1250);
setInterval(renderCountdown,250);
document.addEventListener('visibilitychange',()=>{if(!document.hidden) poll();});
refreshRooms();
poll();
