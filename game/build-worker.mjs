import {readFile,mkdir,writeFile,copyFile,readdir} from 'node:fs/promises';
import {assets as routes,apiPaths} from './routes.mjs';
const path=(name)=>new URL(name,import.meta.url);
const assets={};
for(const [route,[file,type]] of Object.entries(routes)){
  const binary=/^(image|font)\//.test(type);
  assets[route]={type,binary,body:await readFile(path(file),binary?'base64':'utf8')};
}
const server=(await readFile(path('server.mjs'),'utf8')).replace(/^import .* from '.\/words\.mjs';\r?\n/m,'');
async function wrapModule(file,name,bindings,expose) {
  const source=(await readFile(path(file),'utf8')).replace(/^import .* from .*;\r?\n/gm,'').replace(/^export /gm,'');
  return `const ${name}=(()=>{${bindings}\n${source}\nreturn {${expose}};})();\n`;
}
const wordModule=await wrapModule('words.mjs','wordModule','','words,wordCategories,normalizeWord,wordHint');
const modules=[
  await wrapModule('landlord.mjs','landlordModule','','landlordStart,landlordMove,landlordView,beats,cardRank,combinations'),
  await wrapModule('mahjong.mjs','mahjongModule','','mahjongStart,mahjongMove,mahjongView,resolveMahjong,advanceMahjongSetup,mahjongRules'),
  await wrapModule('gomoku.mjs','gomokuModule','','gomokuStart,gomokuMove,gomokuView'),
  await wrapModule('soup.mjs','soupModule','','soupStart,soupMove,soupView,warmSoup,validSoupClues'),
  await wrapModule('poker.mjs','pokerModule','','pokerStart,pokerMove,pokerView,pokerTransfer'),
  await wrapModule('table-bots.mjs','botsModule',`const {beats,cardRank,combinations}=landlordModule; const {mahjongView}=mahjongModule;`,'botModes,botMove'),
  await wrapModule('undercover.mjs','undercoverModule','','undercoverStart,undercoverMove,undercoverView,advanceUndercover'),
  await wrapModule('trpg-scenario.mjs','scenarioModule','','twinLakes'),
  await wrapModule('trpg.mjs','trpgModule','const {twinLakes}=scenarioModule;','trpgStart,trpgMove,trpgView'),
  await wrapModule('table-server.mjs','tableModule',`const {trpgStart,trpgMove,trpgView}=trpgModule; const {undercoverStart,undercoverMove,undercoverView,advanceUndercover}=undercoverModule; const {landlordStart,landlordMove,landlordView}=landlordModule; const {mahjongStart,mahjongMove,mahjongView,resolveMahjong,advanceMahjongSetup,mahjongRules}=mahjongModule; const {gomokuStart,gomokuMove,gomokuView}=gomokuModule; const {soupStart,soupMove,soupView,warmSoup}=soupModule; const {pokerStart,pokerMove,pokerView,pokerTransfer}=pokerModule; const {botModes,botMove}=botsModule;`,'tableGame')
].join('');
const worker=`
const assets=${JSON.stringify(assets)};
const apiPaths=${JSON.stringify(apiPaths)};
export default {
 async fetch(request,env){
   const url=new URL(request.url);
   if(Object.hasOwn(apiPaths,url.pathname)) {
     const mode=apiPaths[url.pathname];
     try{return mode==='draw'?await game(request,d1Store(env.DB),'https://grubbsbai.github.io'):await tableModule.tableGame(request,d1Store(env.DB),'https://grubbsbai.github.io',mode);}
     catch{return Response.json({error:'联机服务暂时不可用'},{status:503,headers:{'Access-Control-Allow-Origin':'https://grubbsbai.github.io'}});}
   }
   if(Object.hasOwn(assets,url.pathname+'/'))return Response.redirect(url.origin+url.pathname+'/',308);
   const asset=Object.hasOwn(assets,url.pathname)?assets[url.pathname]:null;
   if(!asset)return new Response('Not found',{status:404});
   return new Response(asset.binary?Uint8Array.from(atob(asset.body),char=>char.charCodeAt(0)):asset.body,{headers:{'Content-Type':asset.type+'; charset=utf-8','Cache-Control':'no-cache'}});
 }
};`;
for(const dir of ['dist/server/','dist/.openai/','dist/drizzle/']) await mkdir(path(dir),{recursive:true});
await writeFile(path('dist/server/index.js'),wordModule+'const {words:WORD_BANK,wordCategories,normalizeWord,wordHint}=wordModule;\n'+server+'\n'+modules+worker);
await copyFile(path('.openai/hosting.json'),path('dist/.openai/hosting.json'));
for(const migration of await readdir(path('drizzle/'))) {
  if(migration.endsWith('.sql')) await copyFile(path('drizzle/'+migration),path('dist/drizzle/'+migration));
}
