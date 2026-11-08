// Disposable in-memory PocketBase stand-in for local UI verification. Binds only to localhost.
const http = require('node:http');
const port = Number(process.env.RANKING_TEST_PB_PORT || 18190);
const session = { id:'localtestshow01', collectionId:'ranking', collectionName:'ranking', created:'2026-01-01 00:00:00.000Z', updated:'2026-01-01 00:00:00.000Z', showname:'LOCAL TEST SHOW', city:'Teststad', nr_players:4, nr_teams:2, teamname:'', playernames:'1_Alice,1_Bob,2_Charlie,2_Dana', photocircle:'', headings:'{}', current_fase:'01/01', team_assignments:'{}', priority:1, joined_players:[] };
const motherfile = { id:'localtestmother', fases:{}, media:[] };
const enc = value => Buffer.from(JSON.stringify(value)).toString('base64url');
const token = `${enc({alg:'none',typ:'JWT'})}.${enc({exp:Math.floor(Date.now()/1000)+3600,id:'localadmin',type:'auth'})}.test`;
http.createServer(async (req,res) => {
  res.setHeader('Access-Control-Allow-Origin','*'); res.setHeader('Access-Control-Allow-Headers','*'); res.setHeader('Access-Control-Allow-Methods','GET,POST,PATCH,DELETE,OPTIONS');
  if(req.method==='OPTIONS'){res.writeHead(204);return res.end();}
  const url = new URL(req.url,'http://127.0.0.1');
  if(url.pathname==='/api/realtime' && req.method==='GET'){res.writeHead(200,{'Content-Type':'text/event-stream','Cache-Control':'no-cache','Connection':'keep-alive'});return res.write('event: PB_CONNECT\ndata: {"clientId":"localtest"}\n\n');}
  let raw=''; for await(const part of req) raw+=part;
  let body={}; try { body=JSON.parse(raw||'{}'); } catch {}
  const send=(status,data)=>{res.writeHead(status,{'Content-Type':'application/json'});res.end(JSON.stringify(data));};
  if(url.pathname==='/api/collections/_superusers/auth-with-password') return send(200,{token,record:{id:'localadmin',collectionId:'_superusers',collectionName:'_superusers'}});
  if(url.pathname==='/api/realtime' && req.method==='POST') return send(204,{});
  if(url.pathname.startsWith('/api/collections/motherfile/records/')) return send(200,motherfile);
  if(url.pathname==='/api/collections/ranking/records') return send(200,{page:1,perPage:200,totalItems:1,totalPages:1,items:[session]});
  if(url.pathname===`/api/collections/ranking/records/${session.id}`){if(req.method==='PATCH')Object.assign(session,body);return send(200,session);}
  if(url.pathname.startsWith('/api/collections/') && url.pathname.endsWith('/records')) return send(200,{page:1,perPage:200,totalItems:0,totalPages:0,items:[]});
  return send(404,{message:'Not found in disposable test backend'});
}).listen(port,'127.0.0.1',()=>console.log(`Disposable test backend listening on 127.0.0.1:${port}`));
