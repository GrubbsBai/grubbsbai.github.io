(() => {
  const key='draw-relay-ui';
  const root=document.documentElement;
  const workerURL=new URL('./art-cache.js',document.currentScript.src);
  if('serviceWorker' in navigator&&workerURL.origin===location.origin){
    window.addEventListener('load',()=>{
      navigator.serviceWorker.register(workerURL).catch(()=>{});
    },{once:true});
  }
  let current='immersive',setWorkbook;
  function apply(mode) {
    current=mode==='sheet'||mode==='office'?mode:'immersive';
    root.toggleAttribute('data-sheet',current==='sheet');
    root.dataset.ui=current==='immersive'?'immersive':'office';
    setWorkbook?.(current==='sheet');
    for(const button of document.querySelectorAll('[data-ui-choice]')) {
      button.setAttribute('aria-pressed',String(button.dataset.uiChoice===current));
    }
  }
  function addWorkbook(){
    const main=document.querySelector('main'), header=document.querySelector('header');
    const switcher=header?.querySelector('.ui-switch');
    if(!main||!switcher)return;
    const create=(tag,className,text)=>{
      const node=document.createElement(tag);
      node.className=className;
      if(text)node.textContent=text;
      return node;
    };
    const mode=create('button','','办公模式');
    mode.type='button';
    mode.dataset.uiChoice='sheet';
    switcher.append(mode);
    const layouts=new Map();
    const inline='.actions,.bar-line,.board-head,.undercover-word,.undercover-room-summary,.header-actions,.ui-switch,.chat-compose,.chat-grip,.canvas-tools,.toolbar,.mode-grid';
    const sections='#entrance,#room,#board:not(canvas),#roster,#lobby,#play,#results,#chat-panel,#undercover-vote,#undercover-history,.arena,.studio,.rules:not(details),.room-directory,.room-invite,.lobby-grid,.game-grid,.game-card,.banner,.intro,.mode-gate,form';
    function rowsFor(container){
      const children=[...container.children].filter(node=>!node.matches('script,style,input[type=hidden],.visually-hidden,.emoji-picker,.art,.cover-art'));
      if(container.matches(inline))return [children];
      if(container.matches('.game-card,.banner,.undercover-directory-row'))return [children];
      if(!container.matches('form'))return children.map(node=>[node]);
      const rows=[];
      let row=[];
      const flush=()=>{if(row.length){rows.push(row);row=[];}};
      for(const node of children){
        if(node.matches('label,button,h2,h3')){
          row.push(node);
          if(row.length===4)flush();
        }else{
          flush();
          rows.push([node]);
        }
      }
      flush();
      return rows;
    }
    function mount(container,numbered=false){
      const rows=rowsFor(container).filter(row=>row.length);
      if(!rows.length)return;
      const table=document.createElement('table');
      table.className=numbered?'sheet-table sheet-main':'sheet-table';
      table.setAttribute('role','presentation');
      const columns=numbered?8:Math.max(...rows.map(row=>row.length));
      if(numbered){
        const header=table.createTHead().insertRow();
        for(const title of ['','A','B','C','D','E','F','G','H']){
          const cell=document.createElement('th');
          cell.textContent=title;
          header.append(cell);
        }
        header.setAttribute('aria-hidden','true');
      }
      const body=table.createTBody();
      const entries=[];
      for(const nodes of rows){
        const row=body.insertRow();
        if(numbered){
          const number=row.insertCell();
          number.className='sheet-row-number';
          number.setAttribute('aria-hidden','true');
        }
        nodes.forEach((node,index)=>{
          const anchor=document.createComment('sheet cell');
          node.before(anchor);
          const cell=row.insertCell();
          if(index===nodes.length-1)cell.colSpan=columns-index;
          cell.append(node);
          entries.push([anchor,node]);
        });
      }
      container.append(table);
      layouts.set(container,{table,entries});
    }
    return enabled=>{
      if(enabled&&!layouts.size){
        const containers=[...document.querySelectorAll(sections+','+inline+',.undercover-directory-row')]
          .filter(node=>node.closest('main,header'));
        containers.forEach(node=>mount(node));
        mount(main,true);
      }else if(!enabled&&layouts.size){
        for(const {table,entries} of [...layouts.values()].reverse()){
          for(const [anchor,node] of entries)anchor.replaceWith(node);
          table.remove();
        }
        layouts.clear();
      }
    };
  }
  try {apply(localStorage.getItem(key));} catch {apply(null);}
  document.addEventListener('DOMContentLoaded',()=>{
    setWorkbook=addWorkbook();
    apply(current);
    const form=document.querySelector('form#create');
    if(!form?.elements.roomName) return;
    const names=['朋友来一局','欢乐小桌','今晚开黑','休闲茶馆','周末游戏局','摸鱼小分队','临时搭子局','快乐补给站'];
    const checkbox=form.elements.passwordProtected;
    const password=form.elements.password;
    const syncPassword=()=>{
      password.closest('[data-room-password]').hidden=!checkbox.checked;
      password.disabled=!checkbox.checked;
      password.required=checkbox.checked;
    };
    const setDefault=()=>{
      form.elements.roomName.value=names[Math.floor(Math.random()*names.length)];
      syncPassword();
    };
    checkbox.addEventListener('change',syncPassword);
    form.addEventListener('reset',()=>queueMicrotask(setDefault));
    setDefault();
  });
  document.addEventListener('click',event=>{
    const button=event.target.closest('[data-ui-choice]');
    if(!button) return;
    apply(button.dataset.uiChoice);
    try {localStorage.setItem(key,current);} catch {}
  });
  window.addEventListener('storage',event=>{if(event.key===key) apply(event.newValue);});
})();
