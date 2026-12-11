import {readFile,mkdir,writeFile,copyFile,readdir} from 'node:fs/promises';
const path=(name)=>new URL(name,import.meta.url);
const assets={};
for(const [route,file,type] of [['/','index.html','text/html'],['/style.css','style.css','text/css'],['/app.js','app.js','text/javascript']]){
  assets[route]={type,body:await readFile(path(file),'utf8')};
}
const server=await readFile(path('server.mjs'),'utf8');
const worker=`
const assets=${JSON.stringify(assets)};
export default {
 async fetch(request,env){
   const url=new URL(request.url);
   if(url.pathname==='/api/game') {
     try{return await game(request,d1Store(env.DB),'https://grubbsbai.github.io');}
     catch{return Response.json({error:'联机服务暂时不可用'},{status:503,headers:{'Access-Control-Allow-Origin':'https://grubbsbai.github.io'}});}
   }
   const asset=assets[url.pathname];
   if(!asset)return new Response('Not found',{status:404});
   return new Response(asset.body,{headers:{'Content-Type':asset.type+'; charset=utf-8','Cache-Control':'no-cache'}});
 }
};`;
for(const dir of ['dist/server/','dist/.openai/','dist/drizzle/']) await mkdir(path(dir),{recursive:true});
await writeFile(path('dist/server/index.js'),server+worker);
await copyFile(path('.openai/hosting.json'),path('dist/.openai/hosting.json'));
for(const migration of await readdir(path('drizzle/'))) {
  if(migration.endsWith('.sql')) await copyFile(path('drizzle/'+migration),path('dist/drizzle/'+migration));
}
