(() => {
  const key='draw-relay-ui';
  const root=document.documentElement;
  function apply(mode) {
    root.dataset.ui=mode==='office'?'office':'immersive';
    for(const button of document.querySelectorAll('[data-ui-choice]')) {
      button.setAttribute('aria-pressed',String(button.dataset.uiChoice===root.dataset.ui));
    }
  }
  try {apply(localStorage.getItem(key));} catch {apply(null);}
  document.addEventListener('DOMContentLoaded',()=>apply(root.dataset.ui));
  document.addEventListener('click',event=>{
    const button=event.target.closest('[data-ui-choice]');
    if(!button) return;
    apply(button.dataset.uiChoice);
    try {localStorage.setItem(key,root.dataset.ui);} catch {}
  });
  window.addEventListener('storage',event=>{if(event.key===key) apply(event.newValue);});
})();
