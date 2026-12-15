(() => {
  const key='draw-relay-ui';
  const root=document.documentElement;
  const workerURL=new URL('./art-cache.js',document.currentScript.src);
  if('serviceWorker' in navigator&&workerURL.origin===location.origin){
    window.addEventListener('load',()=>{
      navigator.serviceWorker.register(workerURL).catch(()=>{});
    },{once:true});
  }
  let current='immersive';
  function apply(mode) {
    current=mode==='sheet'||mode==='office'?mode:'immersive';
    root.toggleAttribute('data-sheet',current==='sheet');
    root.dataset.ui=current==='immersive'?'immersive':'office';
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
    const name=header.querySelector('.mark,.brand .immersive-only:not(.brand-mark *)')?.textContent.trim()??'工作表';
    const top=create('div','workbook-bar workbook-only');
    const cell=create('span','workbook-cell','A1');
    const value=create('span','workbook-value',name);
    top.append(cell,create('span','workbook-fx','fx'),value);
    const axes=create('div','workbook-axes workbook-only');
    axes.setAttribute('aria-hidden','true');
    for(const col of ['','A','B','C','D','E','F','G','H'])axes.append(create('span','',col));
    main.before(top,axes);
    const rows=create('div','workbook-rows workbook-only');
    rows.setAttribute('aria-hidden','true');
    for(let n=1;n<=120;n++)rows.append(create('span','',String(n)));
    main.prepend(rows);
    const tabs=create('footer','workbook-tabs workbook-only');
    if(!document.body.classList.contains('hub')){
      const lobby=create('a','','游戏大厅');
      lobby.href='../';
      tabs.append(lobby);
    }
    tabs.append(create('span','workbook-active-tab',name));
    main.after(tabs);
    main.addEventListener('focusin',event=>{
      if(current!=='sheet')return;
      const control=event.target.closest('button,input,select,textarea,a,summary');
      if(!control)return;
      const bounds=main.getBoundingClientRect(), target=control.getBoundingClientRect();
      const column=Math.min(7,Math.max(0,Math.floor((target.left-bounds.left-33)/((bounds.width-33)/8))));
      cell.textContent=String.fromCharCode(65+column)+Math.max(1,Math.floor((target.top-bounds.top)/30)+1);
      value.textContent=control.getAttribute('aria-label')||control.labels?.[0]?.textContent.trim()||control.textContent.trim()||control.placeholder||name;
    });
  }
  try {apply(localStorage.getItem(key));} catch {apply(null);}
  document.addEventListener('DOMContentLoaded',()=>{
    addWorkbook();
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
