export function setupChat(panel){
  const $=id=>panel.querySelector('#'+id);
  const show=(id,visible)=>{$(id).hidden=!visible;};
  const chatPanel=panel;
  let drag=null;
  function moveChat(x,y) {
    const edge=6;
    chatPanel.style.left=Math.max(edge,Math.min(x,innerWidth-chatPanel.offsetWidth-edge))+'px';
    chatPanel.style.top=Math.max(edge,Math.min(y,innerHeight-chatPanel.offsetHeight-edge))+'px';
  }
  function resetChatPosition() {
    chatPanel.classList.remove('floating');
    chatPanel.style.removeProperty('top');chatPanel.style.removeProperty('left');
    show('chat-reset',false);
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
    show('chat-reset',true);
    moveChat(drag.left+dx,drag.top+dy);
  });
  for(const event of ['pointerup','pointercancel','lostpointercapture']) grip.addEventListener(event,()=>{drag=null;});
  window.addEventListener('resize',()=>{
    if(!chatPanel.classList.contains('floating')) return;
    const bounds=chatPanel.getBoundingClientRect();
    moveChat(bounds.left,bounds.top);
  });
  function toggleEmoji(shown) {
    show('emoji-picker',shown);
    $('emoji-toggle').setAttribute('aria-expanded',String(shown));
  }
  $('emoji-toggle').onclick=()=>toggleEmoji($('emoji-picker').hidden);
  for(const emoji of ['😀','😂','🤔','😮','🥳','😭','😅','🤯','😎','🙈','👏','👍','💡','🎉','❤️','⭐','😜','👀','🎨','🔥','🫡','🙌','🍿','🤝']) {
    const choice=document.createElement('button');
    choice.type='button';choice.textContent=emoji;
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
  return {resetChatPosition,toggleEmoji};
}
