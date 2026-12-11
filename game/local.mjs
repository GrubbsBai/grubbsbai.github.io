import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {game,memoryStore} from './server.mjs';
const store=memoryStore();
const assets={'/':['index.html','text/html'],'/style.css':['style.css','text/css'],'/app.js':['app.js','text/javascript']};
const port=Number(process.env.PORT||4175);
const server=createServer(async(req,res)=>{
  try {
    const url=new URL(req.url,'http://localhost');
    if(url.pathname==='/api/game'){
      const chunks=[];let size=0;
      for await(const chunk of req){size+=chunk.length;if(size>230000){res.writeHead(413);res.end();return;}chunks.push(chunk);}
      const body=chunks.length?Buffer.concat(chunks):undefined;
      const result=await game(new Request(url,{method:req.method,body}),store,'*');
      res.writeHead(result.status,Object.fromEntries(result.headers));res.end(Buffer.from(await result.arrayBuffer()));return;
    }
    const asset=assets[url.pathname];
    if(!asset){res.writeHead(404);res.end();return;}
    res.writeHead(200,{'Content-Type':asset[1]+'; charset=utf-8'});
    res.end(await readFile(new URL(asset[0],import.meta.url)));
  }catch{if(!res.headersSent)res.writeHead(500);res.end();}
});
server.listen(port,'127.0.0.1',()=>console.log('http://127.0.0.1:'+server.address().port));
