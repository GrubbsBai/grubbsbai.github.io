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
    function mount(container,numbered=false,rows=stretchRows(container),columns=sheetColumns){
      if(!rows.length)return;
      const table=document.createElement('table');
      table.className=numbered?'sheet-table sheet-main':'sheet-table';
      table.setAttribute('role','presentation');
      const widths=document.createElement('colgroup');
      for(let n=numbered?-1:0;n<columns;n++){
        const col=document.createElement('col');
        if(n===-1)col.className='sheet-gutter';
        else if(n===0)col.className='sheet-column-a';
        else if(n===2)col.className='sheet-column-c';
        widths.append(col);
      }
      table.append(widths);
      if(numbered){
        const captions=table.createTHead().insertRow();
        for(const title of ['',...'ABCDEFGHIJ'.slice(0,columns)]){
          const heading=document.createElement('th');
          heading.textContent=title;
          captions.append(heading);
        }
        captions.setAttribute('aria-hidden','true');
      }
      const body=table.createTBody();
      const entries=[];
      const blankCells=count=>Array.from({length:count},()=>cell(null,1,false));
      const sheetRows=numbered?[...rows,...Array.from({length:12},()=>blankCells(columns))]:rows;
      for(const cells of sheetRows){
        const row=body.insertRow();
        if(cells.every(entry=>!entry.border))row.className='sheet-empty-row';
        if(numbered){
          const number=row.insertCell();
          number.className='sheet-row-number';
          number.setAttribute('aria-hidden','true');
        }
        const width=cells.reduce((total,entry)=>total+entry.span,0);
        for(const {node,span,border} of [...cells,...blankCells(columns-width)]){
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
    const pokerEntrance=document.body.dataset.game==='poker'?main.querySelector('#entrance'):null;
    let pokerEntranceMounted=false;
    function pokerNavigation(){
      return [cell(header.querySelector('.mark')),cell(header.querySelector('a[href="../"]')),cell(header.querySelector('a[href="../../"]')),
        cell(create('strong','','模式切换')),...[...switcher.children].map(node=>cell(node))];
    }
    let stopPokerLayout;
    function mountPokerRoom(){
      const room=main.querySelector('#room');
      const intro=main.querySelector('.banner');
      mount(main,true,[pokerNavigation(),
        [cell(intro.querySelector('h1'),2),cell(intro.querySelector('p'),3),cell(intro.querySelector('button'),2)],
        [cell(main.querySelector('#status'),7)]
      ],7);
      const sheet=layouts.get(main).table;
      sheet.classList.add('poker-room-sheet');
      const body=sheet.tBodies[0];
      const blank=body.querySelector('.sheet-empty-row');
      const sources=['players','center','poker-hand','result','poker-raise-chips'].map(id=>document.getElementById(id));
      const get=id=>document.getElementById(id);
      const entries=[];
      const staticRows=[];
      function insert(cells,before=blank){
        const row=body.insertRow(before.sectionRowIndex);
        row.insertCell().className='sheet-row-number';
        for(const {node,span} of cells){
          const td=row.insertCell();
          td.className='sheet-bordered';
          td.colSpan=span;
          if(node instanceof Node)td.append(node);
          else td.textContent=node??'';
        }
        return row;
      }
      function fixed(cells,owners=[]){
        for(const {node} of cells){
          if(!node?.parentNode)continue;
          const anchor=document.createComment('poker worksheet cell');
          node.before(anchor);
          entries.push([anchor,node]);
        }
        const row=insert(cells);
        staticRows.push({row,cells,owners});
        return row;
      }
      fixed([cell(get('code'),2),cell(get('room-id')),cell(get('progress'),4)]);
      fixed([cell(get('copy-room-invite'),2),cell(get('back'),2),cell(get('withdraw')),cell(get('close'),2)]);
      const nickname=get('nickname');
      const settings=get('lobby-settings');
      const raise=get('poker-raise');
      function formCells(form){
        const label=form.querySelector('label');
        const field=label.querySelector('input');
        const submit=form.querySelector('button');
        field.setAttribute('form',form.id);
        submit.setAttribute('form',form.id);
        return {label,submit};
      }
      for(const form of [nickname,settings]){
        const {label,submit}=formCells(form);
        fixed([cell(label,5),cell(submit,2)],[form]);
      }
      const roster=get('roster');
      fixed([cell(roster.querySelector('h3'),2),cell(get('waiting'),5)],[roster]);
      const lobbyActions=fixed([cell(get('add-bot'),2),cell(get('start'),2),cell(get('prepare'),3)],[roster]);
      const board=get('board');
      fixed([cell(get('notice'),6),cell(get('timer'))],[board]);
      const turn=get('poker-actions');
      const turnRow=fixed([cell(get('poker-fold'),2),cell(get('poker-call'),3),cell(get('poker-allin'),2)],[board,turn]);
      const {label,submit}=formCells(raise);
      fixed([cell(label,5),cell(submit,2)],[board,turn,raise]);
      let dynamic=[];
      function duplicate(node){
        const copy=node.cloneNode(true);
        if(node instanceof HTMLButtonElement)copy.onclick=()=>node.click();
        return copy;
      }
      function render(){
        for(const row of dynamic)row.remove();
        dynamic=[];
        for(const {row,cells,owners} of staticRows){
          row.hidden=owners.some(node=>node.hidden)||cells.every(entry=>entry.node?.hidden);
        }
        if(!roster.hidden){
          for(const player of get('players').children){
            const [name,detail,score,...actions]=[...player.children];
            dynamic.push(insert([cell(duplicate(name),2),cell(duplicate(detail),2),cell(duplicate(score)),...Array.from({length:2},(_,i)=>cell(actions[i]?duplicate(actions[i]):null))],lobbyActions));
          }
        }
        if(board.hidden)return;
        for(const [id,before] of [['center',turnRow],['poker-hand',turnRow],['result',blank]]){
          const source=get(id);
          if(source.hidden)continue;
          for(const row of source.querySelectorAll('.poker-cell-grid tr')){
            dynamic.push(insert([...row.cells].map(td=>cell(td.textContent,td.colSpan)),before));
          }
        }
        if(!turn.hidden&&!raise.hidden){
          const chips=[...get('poker-raise-chips').querySelectorAll('button')];
          if(chips.length)dynamic.push(insert([cell('筹码面值',7-chips.length),...chips.map(chip=>cell(duplicate(chip)))]));
        }
      }
      const observer=new MutationObserver(render);
      for(const source of sources)observer.observe(source,{childList:true,subtree:true,attributes:true,attributeFilter:['disabled']});
      for(const node of [roster,board,turn,raise,nickname,settings,...staticRows.flatMap(({cells})=>cells.map(entry=>entry.node)).filter(Boolean)]){
        observer.observe(node,{attributes:true,attributeFilter:['hidden']});
      }
      stopPokerLayout=()=>{
        observer.disconnect();
        for(const [anchor,node] of entries)anchor.replaceWith(node);
      };
      render();
    }
    function mountPokerEntrance(){
      const directory=document.getElementById('directory');
      const directorySlot=create('span','','');
      directorySlot.hidden=true;
      const intro=main.querySelector('.banner');
      const open=pokerEntrance.querySelector('#create');
      const join=pokerEntrance.querySelector('#join');
      const field=id=>{
        const input=document.getElementById(id);
        const caption=input.labels[0].querySelector('span');
        const label=create('label','',caption.textContent);
        label.htmlFor=id;
        return [label,input];
      };
      const [nameLabel,name]=field('poker-room-name');
      const [chipsLabel,chips]=field('poker-initial-chips');
      const [codeLabel,code]=field('poker-join-code');
      const [passwordLabel,password]=field('poker-join-password');
      mount(main,true,[
        pokerNavigation(),
        [cell(intro.querySelector('h1'),2),cell(intro.querySelector('p'),3),cell(intro.querySelector('button'),2)],
        [cell(main.querySelector('#status'),7)],
        [cell(open.querySelector('h2'),2),cell(nameLabel),cell(name),cell(open.querySelector('.password-option')),cell(open.querySelector('[data-room-password]'),2)],
        [cell(chipsLabel,2),cell(chips,2),cell(open.querySelector('button.primary'),3)],
        [cell(join.querySelector('h2'),4),cell(join.querySelector('#refresh'),3)],
        [cell(join.querySelector('#directoryStatus'),7)],
        [cell(directorySlot,7)],
        [cell(codeLabel),cell(code,2),cell(passwordLabel),cell(password,2),cell(join.querySelector('button.primary'))]
      ],7);
      const sheet=layouts.get(main).table;
      sheet.classList.add('poker-entrance-sheet');
      const slot=directorySlot.closest('tr');
      let roomRows=[];
      function renderDirectory(){
        for(const row of roomRows)row.remove();
        roomRows=[];
        for(const entry of directory.children){
          const original=entry.querySelector('button');
          const row=sheet.tBodies[0].insertRow(slot.sectionRowIndex);
          row.insertCell().className='sheet-row-number';
          const name=row.insertCell();
          name.colSpan=3;
          name.className='sheet-bordered';
          const label=create('button','',original.querySelector('strong').textContent);
          label.type='button';
          label.disabled=original.disabled;
          label.onclick=()=>original.click();
          name.append(label);
          const detail=row.insertCell();
          detail.colSpan=4;
          detail.className='sheet-bordered';
          detail.textContent=original.querySelector('small').textContent;
          roomRows.push(row);
        }
        slot.hidden=roomRows.length>0;
      }
      const directoryObserver=new MutationObserver(renderDirectory);
      directoryObserver.observe(directory,{childList:true});
      stopPokerLayout=()=>directoryObserver.disconnect();
      renderDirectory();
      pokerEntranceMounted=true;
      addTextControls();
      syncTextControls.observe(main,{childList:true,subtree:true,attributes:true,attributeFilter:['disabled','hidden']});
    }
    function toggleWorkbook(enabled){
      if(enabled&&!layouts.size){
        if(document.body.classList.contains('hub')){
          mount(main,true,lobbyRows());
          return;
        }
        if(pokerEntrance){
          const rules=main.querySelector('#poker-rules');
          const rulesHeader=rules.querySelector('.poker-rules-header');
          mount(rules,false,[
            [cell(rulesHeader.querySelector('h2'),5),cell(rulesHeader.querySelector('form'),2)],
            [cell(rules.querySelector('p'),7)],
            [cell(rules.querySelector('h3'),7)],
          ],7);
          if(pokerEntrance.hidden){
            mountPokerRoom();
            addTextControls();
            syncTextControls.observe(main,{childList:true,subtree:true,attributes:true,attributeFilter:['disabled','hidden']});
          }else mountPokerEntrance();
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
        stopPokerLayout?.();
        stopPokerLayout=undefined;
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
        pokerEntranceMounted=false;
      }
    }
    if(pokerEntrance){
      new MutationObserver(()=>{
        if(current!=='sheet'||pokerEntranceMounted===!pokerEntrance.hidden)return;
        toggleWorkbook(false);
        toggleWorkbook(true);
      }).observe(pokerEntrance,{attributes:true,attributeFilter:['hidden']});
    }
    return toggleWorkbook;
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
