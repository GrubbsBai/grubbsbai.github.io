const $=id=>document.getElementById(id);
const reveal=(id,visible)=>{$(id).hidden=!visible;};
const modeNames={classic:'你画我猜',relay:'猜画传递'};
let selectedMode=null;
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
  ? 'https://218.244.145.79/game/api/game'
  : new URL('api/game', location.href).href;
let token=sessionStorage.getItem('draw-relay-token');
let roomCode=sessionStorage.getItem('draw-relay-code');
let directoryRequest=0;
let room=null, strokes=[], active=null, boardKey='', writable=false, busy=false, polling=false, revision=0, sending=Promise.resolve(), dirty=false, statusUntil=0;
const ctx=$('board').getContext('2d');
function message(text) {$('status').textContent=text;reveal('status',!!text);statusUntil=Date.now()+6000;}
async function rpc(action,data={}) {
  const credentials=action==='rooms'?{}:{token,code:roomCode};
  const response=await fetch(backend,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action,...credentials,...data})});
  const result=await response.json();
  if(!response.ok) throw new Error(result.error || '操作失败');
  return result;
}
function leave() {
  token=null;room=null;roomCode=null;
  sessionStorage.removeItem('draw-relay-token');
  sessionStorage.removeItem('draw-relay-code');
  $('name').reset();render();showMode(null);
}
function showMode(mode, focus=true) {
  selectedMode=mode;
  reveal('mode-gate',!mode);
  reveal('mode-lobby',!!mode);
  if(mode) {
    $('mode-heading').textContent=modeNames[mode];
    if(focus) $('mode-heading').focus();
    if(focus) refreshRooms();
  } else {
    directoryRequest++;
  }
}
async function refreshRooms() {
  if(!selectedMode||room) return;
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
      choice.disabled=entry.phase!=='lobby'||entry.count>=entry.maxPlayers;
      const info=item('span','');
      info.append(item('strong',entry.code),item('small',modeNames[entry.mode]));
      const status=entry.phase==='play'?'游戏中':entry.phase==='results'?'已结束':choice.disabled?'已满':'可加入';
      const availability=item('span','');
      availability.append(item('strong',entry.count+' / '+entry.maxPlayers),item('small',status));
      choice.append(info,availability);
      choice.onclick=()=>{
        showMode(entry.mode,false);
        const {code,password}=$('join').elements;
        code.value=entry.code;
        password.value='';
        password.focus();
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
    if(request===directoryRequest||!selectedMode) button.disabled=false;
  }
}
$('refresh-rooms').onclick=refreshRooms;
function updateRoom(next) {
  room=next;
  if(roomCode!==room.code) {
    roomCode=room.code;
    sessionStorage.setItem('draw-relay-code',roomCode);
  }
  render();
}
async function act(action,data={}) {
  if(busy) return;
  busy=true;
  revision++;
  try {
    await sending;
    const result=await rpc(action,data);
    if(result.closed) leave();
    else {
      if(result.token) {token=result.token;sessionStorage.setItem('draw-relay-token',token);}
      updateRoom(result.room);
    }
    message('');
    return true;
  } catch(e) {message(e.message==='Failed to fetch'?'联机服务暂时无法访问':e.message);}
  finally {busy=false;}
}
async function poll() {
  if(Date.now()>statusUntil) reveal('status',false);
  if(!token||busy||polling||dirty||active) return;
  const known=token;
  const version=revision;
  polling=true;
  try {
    const result=await rpc('state');
    if(known===token&&version===revision) updateRoom(result.room);
  } catch(e) {
    if(known===token&&version===revision&&/关闭|失效|过期/.test(e.message)){leave();message(e.message);}
  } finally {polling=false;}
}
function item(tag,text) {const el=document.createElement(tag);el.textContent=text;return el;}
function renderPlayers(players, phase, classic) {
  $('players').replaceChildren(...players.map((player, seat) => {
    const self=seat===room.seat;
    const drawing=!!classic && seat===room.round && classic.winner===null;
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
    if(status) name.append(item('small',status));
    const score=item('span',phase==='play'?player.score+' 分':'');
    score.className='score';
    row.append(avatar,name,score);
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
  const ready=players.length>=(mode==='relay'?3:2)&&players.every(p=>p.name);
  $('room-title').textContent='房间 '+room.code;
  $('progress').textContent=(mode==='relay'?'猜画传递':'你画我猜')+' · '+players.length+' 人'+(phase==='play'?' · '+(mode==='relay'?'第 '+(room.step+1)+' / '+players.length+' 步':'第 '+(room.round+1)+' / '+players.length+' 题'):'');
  reveal('close',host);reveal('leave',!host&&(lobby||phase==='results'));
  reveal('name',lobby&&!name);reveal('lobby',lobby&&!!name);
  reveal('arena',phase==='play'||(lobby&&!!name));
  reveal('start',host);$('start').disabled=!ready;
  $('lobby-help').textContent=ready?'':(mode==='relay'?'至少 3 人':'至少 2 人')+'，所有玩家填写昵称后可开始。';
  renderPlayers(players,phase,classic);
  reveal('play',phase==='play');reveal('results',phase==='results');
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
  reveal('tools',writable);reveal('guess',classic?!classic.isDrawer&&classic.winner===null:task.kind==='guess'&&!done);
  reveal('submit',!classic&&writable);reveal('next',!!classic&&(host||classic.isDrawer));
  $('turn-label').textContent=classic&&classic.winner!==null?'已猜中':done?'已交卷':writable?'绘画回合':'猜词回合';
  const taskText=classic ?
    (classic.winner!==null ? players[classic.winner].name+' 猜中了：'+classic.word : (classic.isDrawer?'请画：'+classic.word:classic.drawer+' 正在画，轮到你猜')) :
    (done?'已提交，等待其他玩家（'+players.filter(p=>p.done).length+' / '+players.length+'）':task.kind==='draw'?'请画：'+task.word:'看画猜词');
  if($('task').textContent!==taskText) $('task').textContent=taskText;
  $('guesses').replaceChildren(...(classic?.guesses??[]).map(g=>item('li',g.name+'：'+g.text)));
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
      } else detail.append(item('p',entry.name+' 猜：'+entry.text+(entry.correct?' ✓':'')));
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
});
function finish(event) {
  if(!active)return;
  if(event.type!=='lostpointercapture'&&!$('board').hasPointerCapture(event.pointerId))return;
  active=null;queueDraw();
}
for(const event of ['pointerup','pointercancel','lostpointercapture']) $('board').addEventListener(event,finish);
let drawTimer;
function queueDraw() {
  if(!room?.classic) return;
  const round=room.round, board=structuredClone(strokes);
  dirty=true;clearTimeout(drawTimer);
  drawTimer=setTimeout(()=>sendDraw(round,board),180);
}
function sendDraw(round,board) {
  sending=sending.then(()=>rpc('draw',{round,board})).catch(e=>message(e.message)).finally(()=>{dirty=false;});
  return sending;
}
function flushDraw() {
  if(!dirty||!room?.classic)return sending;
  clearTimeout(drawTimer);
  return sendDraw(room.round,structuredClone(strokes));
}
for(const id of ['create','join','name','guess']) $(id).addEventListener('submit',async event=>{
  event.preventDefault();
  const data=Object.fromEntries(new FormData(event.currentTarget));
  const form=event.currentTarget;
  if(id==='create'||id==='join') data.mode=selectedMode;
  if(id==='guess') Object.assign(data,{round:room.round,step:room.step});
  if(await act(id==='guess'&&room.mode==='relay'?'submit':id,data)) form.reset();
});
for(const entry of document.querySelectorAll('[data-mode]')) {
  entry.onclick=()=>{message('');showMode(entry.dataset.mode);};
}
$('change-mode').onclick=()=>{
  message('');showMode(null);
  document.querySelector('[data-mode]').focus();
};
$('start').onclick=()=>act('start');
$('close').onclick=()=>{if(confirm('关闭房间并清除本局记录？'))act('close');};
$('leave').onclick=()=>room.phase==='lobby'?act('leave'):leave();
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
$('submit').onclick=()=>act('submit',{step:room.step,board:strokes});
$('next').onclick=async()=>{await flushDraw();if(room?.classic)act('next',{round:room.round});};
setInterval(poll,1250);
poll();
