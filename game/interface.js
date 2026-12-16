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
    const inline='.actions,.bar-line,.board-head,.undercover-word,.undercover-room-summary,.trpg-inline,.header-actions,.ui-switch,.chat-compose,.chat-grip,.canvas-tools,.toolbar,.mode-grid,.tools,.palette,.editor-bar,#poker-actions,.undercover-directory-row';
    const sections='#entrance,#room,#board:not(canvas),#roster,#lobby,#play,#results,#chat-panel,#undercover-vote,#undercover-history,.trpg-section,.arena,.studio,.rules:not(details),.room-directory,.room-invite,.lobby-grid,.game-grid,.game-card,.banner,.intro,.mode-gate,.result-panel,.turn,.hand-area,.room-head,.soup-conversation,form';
    function rowsFor(container){
      const children=[...container.children].filter(node=>!node.matches('script,style,input[type=hidden],.visually-hidden,.emoji-picker,.art,.cover-art'));
      if(container.matches(inline))return Array.from({length:Math.ceil(children.length/5)},(_,i)=>children.slice(i*5,i*5+5));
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
    const sheetColumns=10;
    const controls=new Map();
    function addTextControls(){
      for(const field of main.querySelectorAll('select,input[type=checkbox],input[type=color]')){
        const link=create('button','sheet-text-control');
        link.type='button';
        const label=field.labels?.[0]?.textContent.trim()??'选项';
        link.setAttribute('aria-label',label);
        const update=()=>{
          link.textContent=field.matches('select')?field.selectedOptions[0]?.textContent:
            field.type==='checkbox'?(field.checked?'是':'否'):field.value;
          link.disabled=field.disabled;
        };
        link.onclick=()=>{
          if(field.type==='checkbox')field.click();
          else if(field.type==='color')field.click();
          else{
            const options=[...field.options].filter(option=>!option.disabled);
            field.value=options[(options.indexOf(field.selectedOptions[0])+1)%options.length].value;
            field.dispatchEvent(new Event('change',{bubbles:true}));
          }
          update();
        };
        field.insertAdjacentElement('afterend',link);
        field.classList.add('sheet-original-control');
        controls.set(field,{link,update});
        update();
      }
    }
    main.addEventListener('change',event=>controls.get(event.target)?.update());
    main.addEventListener('reset',()=>queueMicrotask(()=>controls.forEach(control=>control.update())));
    const syncTextControls=new MutationObserver(records=>{
      if(records.some(record=>!record.target.closest?.('.sheet-text-control'))){
        for(const [field,control] of controls){
          const value=field.matches('select')?field.selectedOptions[0]?.textContent:
            field.type==='checkbox'?(field.checked?'是':'否'):field.value;
          if(control.link.textContent!==value||control.link.disabled!==field.disabled)control.update();
        }
      }
    });
    function cell(node,span=1,border=true){
      return {node,span,border};
    }
    function lobbyRows(){
      const intro=main.querySelector('.banner');
      const modeTitle=create('strong','','模式切换');
      const rows=[
        [cell(header.querySelector('.mark')),cell(header.querySelector('a[href="../"]')),cell(null),cell(modeTitle),
          ...[...switcher.querySelectorAll('button')].map(button=>cell(button))],
        [cell(intro.querySelector('h1')),cell(intro.querySelector('p'),4),cell(null),cell(null)]
      ];
      for(const game of main.querySelectorAll('.game-card')){
        const link=create('a','','进入游戏');
        link.href=game.href;
        link.setAttribute('aria-label','进入'+game.querySelector('h2').textContent.trim());
        rows.push([cell(game.querySelector('h2')),cell(game.querySelector('p'),4),cell(game.querySelector('[data-playing]')),cell(link)]);
      }
      return rows;
    }
    function stretchRows(container){
      return rowsFor(container).filter(row=>row.length).map(nodes=>{
        const width=Math.floor(sheetColumns/nodes.length);
        return nodes.map((node,i)=>cell(node,i===nodes.length-1?sheetColumns-width*i:width));
      });
    }
    function mount(container,numbered=false,rows=stretchRows(container)){
      if(!rows.length)return;
      const table=document.createElement('table');
      table.className=numbered?'sheet-table sheet-main':'sheet-table';
      table.setAttribute('role','presentation');
      const widths=document.createElement('colgroup');
      for(let n=numbered?-1:0;n<sheetColumns;n++){
        const col=document.createElement('col');
        if(n===-1)col.className='sheet-gutter';
        else if(n===0)col.className='sheet-column-a';
        else if(n===2)col.className='sheet-column-c';
        widths.append(col);
      }
      table.append(widths);
      if(numbered){
        const captions=table.createTHead().insertRow();
        for(const title of ['',...'ABCDEFGHIJ']){
          const heading=document.createElement('th');
          heading.textContent=title;
          captions.append(heading);
        }
        captions.setAttribute('aria-hidden','true');
      }
      const body=table.createTBody();
      const entries=[];
      const blankCells=count=>Array.from({length:count},()=>cell(null,1,false));
      const sheetRows=numbered?[...rows,...Array.from({length:12},()=>blankCells(sheetColumns))]:rows;
      for(const cells of sheetRows){
        const row=body.insertRow();
        if(cells.every(entry=>!entry.border))row.className='sheet-empty-row';
        if(numbered){
          const number=row.insertCell();
          number.className='sheet-row-number';
          number.setAttribute('aria-hidden','true');
        }
        const width=cells.reduce((total,entry)=>total+entry.span,0);
        for(const {node,span,border} of [...cells,...blankCells(sheetColumns-width)]){
          const box=row.insertCell();
          box.colSpan=span;
          box.className=border?'sheet-bordered':'sheet-blank';
          if(!node)continue;
          if(node.parentNode){
            const anchor=document.createComment('sheet cell');
            node.before(anchor);
            entries.push([anchor,node]);
          }
          box.append(node);
        }
      }
      container.append(table);
      layouts.set(container,{table,entries});
    }
    return enabled=>{
      if(enabled&&!layouts.size){
        if(document.body.classList.contains('hub')){
          mount(main,true,lobbyRows());
          return;
        }
        const containers=[...document.querySelectorAll(sections+','+inline+',.undercover-directory-row')]
          .filter(node=>main.contains(node));
        containers.forEach(node=>mount(node));
        const modeTitle=create('strong','','模式切换');
        const title=header.querySelector('.mark,.brand')??create('strong','',document.title);
        const links=[...header.querySelectorAll('a')].filter(link=>link!==title&&!title.contains(link)).slice(0,2);
        const navigation=[cell(title),...links.map(link=>cell(link)),cell(modeTitle),
          ...[...switcher.querySelectorAll('button')].map(button=>cell(button))];
        mount(main,true,[navigation,...stretchRows(main)]);
        addTextControls();
        syncTextControls.observe(main,{childList:true,subtree:true,attributes:true,attributeFilter:['disabled','hidden']});
      }else if(!enabled&&layouts.size){
        syncTextControls.disconnect();
        for(const [field,control] of controls){
          field.classList.remove('sheet-original-control');
          control.link.remove();
        }
        controls.clear();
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
