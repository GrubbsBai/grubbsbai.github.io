(() => {
  const key='draw-relay-ui';
  const root=document.documentElement;
  const workerURL=new URL('./art-cache.js',document.currentScript.src);
  if('serviceWorker' in navigator&&workerURL.origin===location.origin){
    window.addEventListener('load',()=>{
      navigator.serviceWorker.register(workerURL).catch(()=>{});
    },{once:true});
  }
  function apply(mode) {
    root.dataset.ui=mode==='office'?'office':'immersive';
    for(const button of document.querySelectorAll('[data-ui-choice]')) {
      button.setAttribute('aria-pressed',String(button.dataset.uiChoice===root.dataset.ui));
    }
  }
  try {apply(localStorage.getItem(key));} catch {apply(null);}
  document.addEventListener('DOMContentLoaded',()=>{
    apply(root.dataset.ui);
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
    try {localStorage.setItem(key,root.dataset.ui);} catch {}
  });
  window.addEventListener('storage',event=>{if(event.key===key) apply(event.newValue);});
})();
