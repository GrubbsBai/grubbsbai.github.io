import {createHash} from 'node:crypto';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {game,memoryStore,roomSchema,roomMigration,presenceSchema,submittedWordsSchema,sqlRoomStore,ROOM_IDLE_MS} from './server.mjs';
import {tableGame} from './table-server.mjs';
import {assets,apiPaths} from './routes.mjs';
const store=process.env.GAME_DB ? await persistentStore(process.env.GAME_DB) : memoryStore();
const expireRooms=()=>store.expire(Date.now()-ROOM_IDLE_MS);
await expireRooms();
const cleanup=setInterval(()=>expireRooms().catch(error=>console.error('Room cleanup failed:',error.message)),1000);
cleanup.unref();
async function persistentStore(path) {
  const {DatabaseSync}=await import('node:sqlite');
  const db=new DatabaseSync(path);
  db.exec(`PRAGMA busy_timeout=5000;
    PRAGMA journal_mode=WAL;
    CREATE TABLE IF NOT EXISTS room (id INTEGER PRIMARY KEY, version INTEGER NOT NULL, state TEXT NOT NULL);
    INSERT OR IGNORE INTO room VALUES (1, 0, 'null');`);
  db.exec('BEGIN IMMEDIATE');
  try {
    const version=db.prepare('PRAGMA user_version').get().user_version;
    if(version===0) db.exec(`${roomSchema}; ${roomMigration};`);
    if(version<2) db.exec(`${presenceSchema};`);
    if(version<3) db.exec(`${submittedWordsSchema};`);
    if(version<4) db.exec('DELETE FROM draw_submitted_words WHERE length(key)<2; PRAGMA user_version=4;');
    db.exec('COMMIT');
  } catch(error) {
    db.exec('ROLLBACK');
    throw error;
  }
  const statements=new Map();
  return sqlRoomStore((operation,query,...params)=>{
    if(!statements.has(query)) statements.set(query,db.prepare(query));
    const result=statements.get(query)[operation](...params);
    return operation==='run'?result.changes:result;
  });
}
const port=Number(process.env.PORT||4175);
const server=createServer(async(req,res)=>{
  try {
    const url=new URL(req.url,'http://localhost');
    if(Object.hasOwn(apiPaths,url.pathname)){
      const chunks=[];let size=0;
      for await(const chunk of req){size+=chunk.length;if(size>230000){res.writeHead(413);res.end();return;}chunks.push(chunk);}
      const body=chunks.length?Buffer.concat(chunks):undefined;
      const input=new Request(url,{method:req.method,body});
      const mode=apiPaths[url.pathname], origin='https://grubbsbai.github.io';
      const result=mode==='draw'?await game(input,store,origin):await tableGame(input,store,origin,mode);
      res.writeHead(result.status,Object.fromEntries(result.headers));res.end(Buffer.from(await result.arrayBuffer()));return;
    }
    if(Object.hasOwn(assets,url.pathname+'/')) {
      res.writeHead(308,{Location:'.'+url.pathname+'/'});res.end();return;
    }
    const asset=Object.hasOwn(assets,url.pathname)?assets[url.pathname]:null;
    if(!asset){res.writeHead(404);res.end();return;}
    const body=await readFile(new URL(asset[0],import.meta.url));
    const etag='"'+createHash('sha256').update(body).digest('base64url')+'"';
    const cacheControl=asset[1]==='text/html'?'no-cache':url.searchParams.has('v')?'public, max-age=86400':'public, max-age=300';
    const headers={
      'Content-Type':/^(image|font)\//.test(asset[1])?asset[1]:asset[1]+'; charset=utf-8',
      'Cache-Control':cacheControl,
      ETag:etag
    };
    const validators=req.headers['if-none-match']?.split(/,\s*/);
    if((req.method==='GET'||req.method==='HEAD')&&validators?.some(value=>value==='*'||value.replace(/^W\//,'')===etag)){
      res.writeHead(304,headers);res.end();return;
    }
    res.writeHead(200,{...headers,'Content-Length':body.length});
    res.end(req.method==='HEAD'?undefined:body);
  }catch{if(!res.headersSent)res.writeHead(500);res.end();}
});
server.listen(port,'127.0.0.1',()=>console.log('http://127.0.0.1:'+server.address().port));
