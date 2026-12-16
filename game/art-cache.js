const version='43';
const prefix='moyudazi-game-art-';
const cacheName=prefix+version;
const filenames=[
  'draw.webp','mahjong.webp','landlord.webp','gomoku.webp','soup.webp','poker.webp','undercover.webp',
  'mahjong-table.webp','mahjong-racks-v33.svg','mahjong-compass.webp','mahjong-dice.webp','mahjong-face.webp','mahjong-winds.webp'
];
const art=new Set(filenames.map(name=>new URL('./art/'+name+'?v='+version,self.registration.scope).href));
art.add(new URL('./art/mahjong-meld-perspective.webp?v=2',self.registration.scope).href);
art.add(new URL('./art/mahjong-sideways.webp?v=1',self.registration.scope).href);
art.add(new URL('./art/trpg.webp?v=1',self.registration.scope).href);
art.add(new URL('./art/undercover.webp?v=60',self.registration.scope).href);
art.add(new URL('./art/playing-cards-v52.webp?v=52',self.registration.scope).href);
for(const name of ['playing-cards-v51.webp','playing-card-back-v51.webp','poker-chips-v51.webp']){
  art.add(new URL('./art/'+name+'?v=51',self.registration.scope).href);
}

self.addEventListener('activate',event=>{
  event.waitUntil((async()=>{
    try{
      const names=await caches.keys();
      await Promise.all(names.filter(name=>name.startsWith(prefix)&&name!==cacheName).map(name=>caches.delete(name)));
    }catch{}
    await self.clients.claim();
  })());
});

self.addEventListener('fetch',event=>{
  const request=event.request;
  if(request.method!=='GET'||request.destination!=='image'||!art.has(request.url))return;
  const load=(async()=>{
    const cache=await caches.open(cacheName).catch(()=>null);
    const existing=await cache?.match(request).catch(()=>null);
    if(existing)return {response:existing};
    const response=await fetch(request);
    return {response,copy:response.ok&&cache?response.clone():null,cache};
  })();
  event.respondWith(load.then(({response})=>response));
  event.waitUntil(load.then(({copy,cache})=>copy?cache.put(request,copy):undefined).catch(()=>{}));
});
