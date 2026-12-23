const express=require('express'),helmet=require('helmet'),rl=require('express-rate-limit'),bcrypt=require('bcryptjs'),jwt=require('jsonwebtoken'),crypto=require('crypto'),cp=require('cookie-parser'),{createClient}=require('@libsql/client');
const db=createClient({url:process.env.TURSO_DATABASE_URL||'file:local.db',authToken:process.env.TURSO_AUTH_TOKEN});
const SECRET=process.env.JWT_SECRET||crypto.randomBytes(32).toString('hex');
// ADMIN LOGIN: change here or (better) via Render env vars ADMIN_USER / ADMIN_PASS
const ADMIN_USER=process.env.ADMIN_USER||'supreme.gg',ADMIN_PASS=process.env.ADMIN_PASS||'123456';
const PROD=process.env.NODE_ENV==='production',DAY=864e5;
const app=express();app.set('trust proxy',1);app.disable('x-powered-by');
app.use(helmet({contentSecurityPolicy:{directives:{defaultSrc:["'self'"],scriptSrc:["'self'"],styleSrc:["'self'"],styleSrcAttr:["'unsafe-inline'"],imgSrc:["'self'","data:"],connectSrc:["'self'"],frameAncestors:["'none'"],objectSrc:["'none'"],baseUri:["'self'"],formAction:["'self'"]}}}));
app.use(express.json({limit:'64kb'}));app.use(cp());
app.use('/api',rl({windowMs:60000,limit:600,standardHeaders:true,legacyHeaders:false}));
app.use('/api',(q,s,n)=>{s.set('Cache-Control','no-store');n()});
app.use('/api',(q,s,n)=>{if(q.method!=='GET'&&q.get('x-hyt')!=='1')return s.status(403).json({error:'Blocked'});n()});
const A=(f)=>(q,s,n)=>f(q,s,n).catch(e=>{console.error(e);s.status(500).json({error:'Server error'})});
const Q=async(sql,args=[])=>(await db.execute({sql,args})).rows.map(r=>({...r}));
const clean=(v,m)=>typeof v==='string'?v.replace(/[\u0000-\u001f<>]/g,'').trim().slice(0,m):'';
const int=(v,a,b)=>{v=Number(v);return Number.isInteger(v)&&v>=a&&v<=b?v:null};
const eq=(a,b)=>{const h=x=>crypto.createHash('sha256').update(String(x)).digest();return crypto.timingSafeEqual(h(a),h(b))};
const sse=new Set(),psse=new Set();const ping=()=>{sse.forEach(r=>r.write('data: 1\n\n'));psse.forEach(r=>r.write('data: 1\n\n'))};
/* live screen presence: tell admin dashboards when a display opens or closes */
let pt;const presence=()=>{clearTimeout(pt);pt=setTimeout(()=>sse.forEach(r=>r.admin&&r.write('data: 1\n\n')),500)};
setInterval(()=>{sse.forEach(r=>r.write(': hb\n\n'));psse.forEach(r=>r.write(': hb\n\n'))},15000);
const ALPHA='ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const mkCode=()=>Array.from({length:8},()=>ALPHA[crypto.randomInt(ALPHA.length)]).join('');

(async()=>{await db.batch([
`CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY AUTOINCREMENT,username TEXT UNIQUE NOT NULL COLLATE NOCASE,pass TEXT NOT NULL,expires_at INTEGER NOT NULL,suspended INTEGER DEFAULT 0,created_at INTEGER NOT NULL)`,
`CREATE TABLE IF NOT EXISTS tournaments(id INTEGER PRIMARY KEY AUTOINCREMENT,code TEXT UNIQUE NOT NULL,host_id INTEGER NOT NULL DEFAULT 0,name TEXT NOT NULL,game TEXT,slots INTEGER NOT NULL,starts_at INTEGER,prize TEXT,info TEXT,status TEXT DEFAULT 'open',suspended INTEGER DEFAULT 0,results TEXT DEFAULT '[]',created_at INTEGER NOT NULL)`,
`CREATE TABLE IF NOT EXISTS teams(id INTEGER PRIMARY KEY AUTOINCREMENT,tournament_id INTEGER NOT NULL,name TEXT NOT NULL,players TEXT NOT NULL,subs TEXT NOT NULL,created_at INTEGER NOT NULL)`,
`CREATE INDEX IF NOT EXISTS ix_teams_t ON teams(tournament_id)`],'write');for(const c of ["format TEXT DEFAULT 'standard'",'bracket TEXT','scoring TEXT','matches TEXT','live TEXT','sponsor TEXT','display TEXT'])try{await db.execute('ALTER TABLE tournaments ADD COLUMN '+c)}catch{}})().catch(e=>{console.error('DB init failed',e);process.exit(1)});

/* ---------- knockout bracket (TDM tournaments) ---------- */
const rName=n=>n===2?'Final':n===4?'Semi-finals':n===8?'Quarter-finals':'Round of '+n;
function settle(b){b.rounds.forEach((rd,r)=>rd.matches.forEach((m,i)=>{if(m.w||!m.a||!m.b||(m.a!=='BYE'&&m.b!=='BYE'))return;m.w=m.a==='BYE'?'b':'a';const nx=b.rounds[r+1];if(nx)nx.matches[i>>1][i%2?'b':'a']=m.w==='a'?m.a:m.b}))}
function buildBracket(names,slots){let P=2;while(P<slots)P*=2;const t=names.slice(0,P);for(let i=t.length-1;i>0;i--){const j=crypto.randomInt(i+1);[t[i],t[j]]=[t[j],t[i]]}
const h=P/2,rounds=[{name:rName(P),matches:Array.from({length:h},(_,i)=>({a:t[i]??'BYE',b:t[h+i]??'BYE',sa:0,sb:0,w:null}))}];
for(let n=h;n>=2;n/=2)rounds.push({name:rName(n),matches:Array.from({length:n/2},()=>({a:null,b:null,sa:0,sb:0,w:null}))});
const b={size:P,pub:false,rounds};settle(b);return b}

/* ---------- ranking system (normal tournaments): placement + elimination points ---------- */
const DEF_SC={kill:1,placement:[10,6,5,4,3,2,1,1,1,1]};
const pj=(x,d)=>{try{return x?JSON.parse(x):d}catch{return d}};
const scOf=t=>{const x=pj(t.scoring,null);return x&&Array.isArray(x.placement)?x:DEF_SC};
const num=(v,a,b)=>{v=Number(v);return v===v&&v>=a&&v<=b?Math.round(v*100)/100:null};
const r2=x=>Math.round(x*100)/100;
const mkId=()=>crypto.randomBytes(4).toString('hex');
function rankOf(t,teams){const sc=scOf(t),ms=pj(t.matches,[]),tot=teams.map(x=>({team:x.name,played:0,wins:0,kills:0,pp:0,kp:0,total:0}));
const matches=ms.map(m=>{const rows=[];teams.forEach((x,i)=>{const r=m.results&&m.results[x.id];if(!r||(!r.place&&!r.kills))return;
const pp=r.place>0?(sc.placement[r.place-1]||0):0,kp=r2((r.kills||0)*sc.kill),T=tot[i];
rows.push({team:x.name,place:r.place||0,kills:r.kills||0,pp,kp,pts:r2(pp+kp)});
T.played++;T.kills+=r.kills||0;T.pp=r2(T.pp+pp);T.kp=r2(T.kp+kp);T.total=r2(T.total+pp+kp);if(r.place===1)T.wins++});
rows.sort((a,b)=>b.pts-a.pts||b.kills-a.kills||(a.place||999)-(b.place||999));return{id:m.id,label:m.label,day:m.day,map:m.map,done:!!m.done,rows}});
return{matches,overall:tot.some(x=>x.played)?tot.slice().sort((a,b)=>b.total-a.total||b.kills-a.kills||b.wins-a.wins):[]}}

/* ---------- auth ---------- */
const cookieOpts={httpOnly:true,sameSite:'strict',secure:PROD,maxAge:12*3600e3,path:'/'};
const auth=A(async(q,s,n)=>{let p;try{p=jwt.verify(q.cookies.s,SECRET)}catch{return s.status(401).json({error:'Please sign in'})}
if(p.r==='admin'){q.u={role:'admin'};return n()}
const [u]=await Q('SELECT * FROM users WHERE id=?',[p.id]);
if(!u)return s.status(401).json({error:'Please sign in'});
if(u.suspended)return s.status(403).json({error:'This login has been suspended. Contact admin.'});
if(u.expires_at<Date.now())return s.status(403).json({expired:true,error:'Upgrade now, your login has expired.'});
q.u={role:'host',id:u.id,name:u.username};n()});
const adminOnly=(q,s,n)=>q.u.role==='admin'?n():s.status(403).json({error:'Admins only'});

app.post('/api/login',rl({windowMs:15*60e3,limit:12,message:{error:'Too many attempts. Try again later.'}}),A(async(q,s)=>{
const un=clean(q.body.username,40),pw=typeof q.body.password==='string'?q.body.password.slice(0,100):'';
if(!un||!pw)return s.status(400).json({error:'Enter your username and password'});
const sign=o=>s.cookie('s',jwt.sign(o,SECRET,{expiresIn:'12h'}),cookieOpts);
if(un.toLowerCase()===ADMIN_USER.toLowerCase()){if(eq(pw,ADMIN_PASS)){sign({r:'admin'});return s.json({role:'admin',name:ADMIN_USER})}return s.status(401).json({error:'Incorrect username or password'})}
const [u]=await Q('SELECT * FROM users WHERE username=?',[un]);
const ok=await bcrypt.compare(pw,u?u.pass:'$2a$10$7EqJtq98hPqEX7fNZaFWoOa5a5Q8s4vS0u6mYw1l1b2y3Z4x5c6d7');
if(!u||!ok)return s.status(401).json({error:'Incorrect username or password'});
if(u.suspended)return s.status(403).json({error:'This login has been suspended. Contact admin.'});
if(u.expires_at<Date.now())return s.status(403).json({expired:true,error:'Upgrade now, your login has expired.'});
sign({r:'host',id:u.id});s.json({role:'host',name:u.username})}));
app.post('/api/logout',(q,s)=>{s.clearCookie('s',cookieOpts);s.json({ok:1})});
app.get('/api/me',auth,(q,s)=>s.json({role:q.u.role,name:q.u.name||ADMIN_USER}));
app.get('/api/stream',auth,(q,s)=>{s.set({'Content-Type':'text/event-stream','Cache-Control':'no-cache, no-transform',Connection:'keep-alive','X-Accel-Buffering':'no'});s.flushHeaders();s.write('retry: 2000\n\n: ok\n\n');s.admin=q.u.role==='admin';sse.add(s);q.on('close',()=>sse.delete(s))});

/* ---------- public: code holders can ONLY view open slots + register ---------- */
const CODE=/^[A-Z0-9]{8}$/;
/* public live stream: displays get a nudge the instant anything changes, then re-fetch /api/t/:code */
app.get('/api/t/:code/stream',(q,s)=>{if(!CODE.test(q.params.code.toUpperCase())||psse.size>=1000)return s.status(404).end();s.set({'Content-Type':'text/event-stream','Cache-Control':'no-cache, no-transform',Connection:'keep-alive','X-Accel-Buffering':'no'});s.flushHeaders();s.write('retry: 2000\n\n: ok\n\n');s.code=q.params.code.toUpperCase();s.host=q.query.who==='host';psse.add(s);presence();q.on('close',()=>{psse.delete(s);presence()})});
app.get('/api/t/:code',A(async(q,s)=>{const c=q.params.code.toUpperCase();if(!CODE.test(c))return s.status(404).json({error:'Invalid tournament code'});
const [t]=await Q('SELECT * FROM tournaments WHERE code=? AND suspended=0',[c]);if(!t)return s.status(404).json({error:'Invalid tournament code'});
const tm=await Q('SELECT id,name FROM teams WHERE tournament_id=? ORDER BY created_at',[t.id]),n=tm.length;
const host=t.host_id?(await Q('SELECT expires_at,suspended FROM users WHERE id=?',[t.host_id]))[0]:{};
if(t.host_id&&(!host||host.suspended||host.expires_at<Date.now()))return s.status(404).json({error:'This tournament is unavailable'});
const B=t.format==='bracket',live=pj(t.live,null),bk=pj(t.bracket,null);
s.json({name:t.name,sponsor:t.sponsor||null,game:t.game,starts_at:t.starts_at,prize:t.prize,info:t.info,slots:t.slots,taken:n,open:t.status==='open'&&n<t.slots,results:pj(t.results,[]),format:t.format||'standard',status:t.status,
bracket:bk&&(bk.pub||live)?bk:null,live,display:pj(t.display,null),scoring:B?null:scOf(t),rank:B?null:rankOf(t,tm),slotTeams:(B?!bk:live&&live.view==='slots')?tm.map(x=>x.name):null})}));
/* shared by public registration and host/admin registration. returns null or [status,message] */
async function register(t,b){const name=clean(b.team,24),pl=(Array.isArray(b.players)?b.players:[]).map(x=>clean(x,24)),sb=(Array.isArray(b.subs)?b.subs:[]).map(x=>clean(x,24)).filter(Boolean);
const solo=t.format==='bracket';if(solo){pl.length=0;pl.push(name);sb.length=0}
if(!name||(!solo&&(pl.length!==4||pl.some(x=>!x))))return[400,solo?'Enter the player name':'Enter a team name and all 4 players'];
if(name.toLowerCase()==='bye')return[400,'Choose a different name'];
if(!solo&&(sb.length<2||sb.length>3))return[400,'Add 2 or 3 substitutes'];
if(new Set([...pl,...sb].map(x=>x.toLowerCase())).size!==pl.length+sb.length)return[400,'Each player name must be unique'];
const r=await db.execute({sql:`INSERT INTO teams(tournament_id,name,players,subs,created_at) SELECT ?,?,?,?,? WHERE (SELECT COUNT(*) FROM teams WHERE tournament_id=?)<? AND NOT EXISTS(SELECT 1 FROM teams WHERE tournament_id=? AND lower(name)=lower(?))`,args:[t.id,name,JSON.stringify(pl),JSON.stringify(sb),Date.now(),t.id,t.slots,t.id,name]});
if(!r.rowsAffected){const [{n}]=await Q('SELECT COUNT(*) n FROM teams WHERE tournament_id=?',[t.id]);return[409,n>=t.slots?'All slots are taken':'That name is already registered']}
return null}
app.post('/api/t/:code/register',rl({windowMs:60e3,limit:10,message:{error:'Slow down and try again'}}),A(async(q,s)=>{const c=q.params.code.toUpperCase();
const [t]=CODE.test(c)?await Q('SELECT * FROM tournaments WHERE code=? AND suspended=0',[c]):[];if(!t)return s.status(404).json({error:'Invalid tournament code'});
if(t.status!=='open')return s.status(409).json({error:'Registration is closed'});
const e=await register(t,q.body);if(e)return s.status(e[0]).json({error:e[1]});
ping();s.json({ok:1})}));

/* ---------- host + admin management ---------- */
const getT=async(q,s)=>{const [t]=await Q('SELECT * FROM tournaments WHERE id=?',[int(q.params.id,1,1e9)]);if(!t||(q.u.role!=='admin'&&t.host_id!==q.u.id)){s.status(404).json({error:'Not found'});return null}return t};
app.get('/api/manage/tournaments',auth,A(async(q,s)=>{const a=q.u.role==='admin';
const ts=await Q(`SELECT t.*,u.username owner FROM tournaments t LEFT JOIN users u ON u.id=t.host_id ${a?'':'WHERE t.host_id=?'} ORDER BY t.id DESC`,a?[]:[q.u.id]);
const teams=await Q('SELECT * FROM teams ORDER BY created_at');
s.json(ts.map(t=>{const tm=teams.filter(x=>x.tournament_id===t.id),B=t.format==='bracket';return{...t,owner:t.host_id?t.owner:'Admin',results:pj(t.results,[]),format:t.format||'standard',bracket:pj(t.bracket,null),live:pj(t.live,null),display:pj(t.display,null),scoring:scOf(t),matches:pj(t.matches,[]),rank:B?null:rankOf(t,tm),teams:tm.map(x=>({id:x.id,name:x.name,players:JSON.parse(x.players),subs:JSON.parse(x.subs),created_at:x.created_at}))}}))}));
app.post('/api/manage/tournaments',auth,A(async(q,s)=>{const b=q.body,name=clean(b.name,60),fmt=/^tdm/i.test(name)?'bracket':'standard',slots=int(b.slots,2,fmt==='bracket'?64:200);
if(!name||!slots)return s.status(400).json({error:'Enter a name and slots (2-200)'});
const hid=q.u.role==='admin'?0:q.u.id;
for(let i=0;i<8;i++){try{await Q('INSERT INTO tournaments(code,host_id,name,game,slots,starts_at,prize,info,created_at,format,sponsor) VALUES(?,?,?,?,?,?,?,?,?,?,?)',[mkCode(),hid,name,clean(b.game,40),slots,Number(b.starts_at)||null,clean(b.prize,60),clean(b.info,800),Date.now(),fmt,clean(b.sponsor,60)||null]);ping();return s.json({ok:1})}catch(e){if(!/UNIQUE/i.test(String(e)))throw e}}
s.status(500).json({error:'Could not generate code'})}));
app.patch('/api/manage/tournaments/:id',auth,A(async(q,s)=>{const t=await getT(q,s);if(!t)return;const b=q.body;
if(b.status==='open'||b.status==='closed')await Q('UPDATE tournaments SET status=? WHERE id=?',[b.status,t.id]);
if(typeof b.name==='string'){const n=clean(b.name,60);if(!n)return s.status(400).json({error:'Tournament name cannot be empty'});await Q('UPDATE tournaments SET name=? WHERE id=?',[n,t.id])}
if(typeof b.sponsor==='string')await Q('UPDATE tournaments SET sponsor=? WHERE id=?',[clean(b.sponsor,60)||null,t.id]);
if(typeof b.game==='string')await Q('UPDATE tournaments SET game=? WHERE id=?',[clean(b.game,40),t.id]);
if(typeof b.prize==='string')await Q('UPDATE tournaments SET prize=? WHERE id=?',[clean(b.prize,60),t.id]);
if(typeof b.suspended==='boolean'&&q.u.role==='admin')await Q('UPDATE tournaments SET suspended=? WHERE id=?',[b.suspended?1:0,t.id]);
if(b.addSlots!==undefined){const add=int(b.addSlots,1,200),max=t.format==='bracket'?64:200;if(!add||t.slots+add>max)return s.status(400).json({error:t.slots>=max?'Already at the maximum of '+max+' slots':'You can add 1 to '+(max-t.slots)+' more slots'});await Q('UPDATE tournaments SET slots=slots+? WHERE id=? AND slots+?<=?',[add,t.id,add,max])}
if(Array.isArray(b.results)){const r=b.results.slice(0,200).map(x=>({team:clean(x.team,24),placement:int(x.placement,0,999)||0,kills:int(x.kills,0,999)||0,points:int(x.points,0,99999)||0})).filter(x=>x.team);await Q('UPDATE tournaments SET results=? WHERE id=?',[JSON.stringify(r.sort((a,b)=>(a.placement||999)-(b.placement||999))),t.id])}
ping();s.json({ok:1})}));
app.delete('/api/manage/tournaments/:id',auth,A(async(q,s)=>{const t=await getT(q,s);if(!t)return;await db.batch([{sql:'DELETE FROM teams WHERE tournament_id=?',args:[t.id]},{sql:'DELETE FROM tournaments WHERE id=?',args:[t.id]}],'write');ping();s.json({ok:1})}));
app.delete('/api/manage/teams/:id',auth,A(async(q,s)=>{const [m]=await Q('SELECT t.* FROM teams x JOIN tournaments t ON t.id=x.tournament_id WHERE x.id=?',[int(q.params.id,1,1e9)]);
if(!m||(q.u.role!=='admin'&&m.host_id!==q.u.id))return s.status(404).json({error:'Not found'});await Q('DELETE FROM teams WHERE id=?',[int(q.params.id,1,1e9)]);ping();s.json({ok:1})}));

/* host/admin can register players or teams at any time (slots still enforced) */
app.post('/api/manage/tournaments/:id/teams',auth,A(async(q,s)=>{const t=await getT(q,s);if(!t)return;const e=await register(t,q.body);if(e)return s.status(e[0]).json({error:e[1]});ping();s.json({ok:1,redraw:!!t.bracket})}));

/* ---------- ranking: scoring rules, matches, live display state (normal tournaments) ---------- */
const getS=async(q,s)=>{const t=await getT(q,s);if(!t)return null;if(t.format==='bracket'){s.status(400).json({error:'TDM tournaments use the knockout bracket'});return null}return t};
const setJ=(t,col,v)=>Q(`UPDATE tournaments SET ${col}=? WHERE id=?`,[v===null?null:JSON.stringify(v),t.id]);
app.put('/api/manage/tournaments/:id/scoring',auth,A(async(q,s)=>{const t=await getS(q,s);if(!t)return;
const k=num(q.body.kill,0,999),pl=(Array.isArray(q.body.placement)?q.body.placement.slice(0,30):[]).map(x=>num(x,0,9999));
if(k===null||!pl.length||pl.some(x=>x===null))return s.status(400).json({error:'Enter valid points (numbers, 0 or more)'});
await setJ(t,'scoring',{kill:k,placement:pl});ping();s.json({ok:1})}));
app.post('/api/manage/tournaments/:id/matches',auth,A(async(q,s)=>{const t=await getS(q,s);if(!t)return;const ms=pj(t.matches,[]);
if(ms.length>=60)return s.status(400).json({error:'Maximum 60 matches'});
const m={id:mkId(),label:clean(q.body.label,30)||('Match '+(ms.length+1)),day:int(q.body.day,1,99)||1,map:clean(q.body.map,30),results:{}};
ms.push(m);await setJ(t,'matches',ms);ping();s.json({ok:1,id:m.id})}));
app.put('/api/manage/tournaments/:id/matches/:mid',auth,A(async(q,s)=>{const t=await getS(q,s);if(!t)return;const ms=pj(t.matches,[]),m=ms.find(x=>x.id===q.params.mid);
if(!m)return s.status(404).json({error:'Match not found'});
const ids=new Set((await Q('SELECT id FROM teams WHERE tournament_id=?',[t.id])).map(x=>String(x.id))),inp=q.body.results&&typeof q.body.results==='object'?q.body.results:{},res={};
for(const k of Object.keys(inp)){if(!ids.has(k))continue;const p=int(inp[k]&&inp[k].place,0,200)||0,e=int(inp[k]&&inp[k].kills,0,999)||0;if(p||e)res[k]={place:p,kills:e}}
m.results=res;await setJ(t,'matches',ms);ping();s.json({ok:1})}));
/* live scoring for normal tournaments: change one team's elims/placement instantly, finish a match */
app.post('/api/manage/tournaments/:id/matches/:mid/team',auth,A(async(q,s)=>{const t=await getS(q,s);if(!t)return;const ms=pj(t.matches,[]),m=ms.find(x=>x.id===q.params.mid);
if(!m)return s.status(404).json({error:'Match not found'});
const [tm]=await Q('SELECT id FROM teams WHERE id=? AND tournament_id=?',[int(q.body.team,1,1e9),t.id]);if(!tm)return s.status(404).json({error:'Team not found'});
m.results=m.results||{};const k=String(tm.id),r={place:0,kills:0,...(m.results[k]||{})};
if(q.body.dk!==undefined)r.kills=Math.min(999,Math.max(0,(r.kills||0)+Math.max(-5,Math.min(5,Math.trunc(+q.body.dk)||0))));
if(q.body.kills!==undefined)r.kills=int(q.body.kills,0,999)||0;
if(q.body.place!==undefined)r.place=int(q.body.place,0,200)||0;
if(r.place||r.kills)m.results[k]={place:r.place||0,kills:r.kills||0};else delete m.results[k];
await setJ(t,'matches',ms);ping();s.json({ok:1})}));
app.post('/api/manage/tournaments/:id/matches/:mid/finish',auth,A(async(q,s)=>{const t=await getS(q,s);if(!t)return;const ms=pj(t.matches,[]),i=ms.findIndex(x=>x.id===q.params.mid);
if(i<0)return s.status(404).json({error:'Match not found'});const done=q.body.done!==false;ms[i].done=done;await setJ(t,'matches',ms);
const lv=pj(t.live,null);if(done&&lv&&lv.view==='match'&&(lv.match||ms[ms.length-1].id)===ms[i].id){const nx=ms.slice(i+1).find(x=>!x.done)||ms.find(x=>!x.done);await setJ(t,'live',nx?{view:'match',match:nx.id}:{view:'overall'})}
ping();s.json({ok:1})}));
app.delete('/api/manage/tournaments/:id/matches/:mid',auth,A(async(q,s)=>{const t=await getS(q,s);if(!t)return;
await setJ(t,'matches',pj(t.matches,[]).filter(x=>x.id!==q.params.mid));const l=pj(t.live,null);if(l&&l.match===q.params.mid)await setJ(t,'live',null);ping();s.json({ok:1})}));
/* what the live display shows. normal: {view:'overall'|'match'|'slots',match}. TDM: {r,m} = a bracket match, or r:null = back to the bracket */
app.put('/api/manage/tournaments/:id/live',auth,A(async(q,s)=>{const t=await getT(q,s);if(!t)return;const b=q.body;
if(t.format==='bracket'){if(b.r===null||b.r===undefined){await setJ(t,'live',null);ping();return s.json({ok:1})}
if(t.status==='open')return s.status(400).json({error:'Close registration first'});
const bk=pj(t.bracket,null),r=int(b.r,0,20),i=int(b.m,0,64),m=bk&&bk.rounds[r]&&bk.rounds[r].matches[i];
if(!m||!m.a||!m.b||m.a==='BYE'||m.b==='BYE')return s.status(400).json({error:'Match not ready'});
await setJ(t,'live',{r,m:i});ping();return s.json({ok:1})}
if(!['overall','match','slots'].includes(b.view))return s.status(400).json({error:'Choose a view'});
let match=null;if(b.view==='match'){match=pj(t.matches,[]).find(x=>x.id===b.match);if(!match)return s.status(400).json({error:'Create and choose a match first'});match=match.id}
await setJ(t,'live',{view:b.view,match});ping();s.json({ok:1})}));

/* ⚙ display settings: only the tournament's host or the admin can set them; every live display follows */
const DISP={view:['auto','overall','match','slots'],show:['all','t5','t10','rest'],cols:['auto','1','2'],stats:['auto','pts'],head:['on','off']};
app.put('/api/t/:code/display',auth,A(async(q,s)=>{const c=q.params.code.toUpperCase();
const [t]=CODE.test(c)?await Q('SELECT id,host_id FROM tournaments WHERE code=?',[c]):[];
if(!t||(q.u.role!=='admin'&&t.host_id!==q.u.id))return s.status(404).json({error:'Not found'});
const d={match:clean(q.body.match,16),at:Date.now()};for(const k in DISP)d[k]=DISP[k].includes(q.body[k])?q.body[k]:DISP[k][0];
await setJ(t,'display',d);ping();s.json({ok:1,at:d.at})}));

const getB=async(q,s)=>{const t=await getT(q,s);if(!t)return null;if(t.format!=='bracket'){s.status(400).json({error:'Not a bracket tournament'});return null}return t};
app.post('/api/manage/tournaments/:id/bracket',auth,A(async(q,s)=>{const t=await getB(q,s);if(!t)return;
if(q.body.action==='pub'){const b=t.bracket&&JSON.parse(t.bracket);if(!b)return s.status(400).json({error:'Draw the bracket first'});b.pub=!!q.body.pub;await Q('UPDATE tournaments SET bracket=? WHERE id=?',[JSON.stringify(b),t.id]);ping();return s.json({ok:1})}
const names=(await Q('SELECT name FROM teams WHERE tournament_id=? ORDER BY created_at',[t.id])).map(x=>x.name);
if(names.length<2)return s.status(400).json({error:'At least 2 teams must register before the draw'});
await Q("UPDATE tournaments SET bracket=?,status='closed',live=NULL WHERE id=?",[JSON.stringify(buildBracket(names,t.slots)),t.id]);ping();s.json({ok:1})}));
app.post('/api/manage/tournaments/:id/bracket/score',auth,A(async(q,s)=>{const t=await getB(q,s);if(!t)return;if(!t.bracket)return s.status(400).json({error:'Draw the bracket first'});
if(t.status==='open')return s.status(400).json({error:'Close registration first'});
const b=JSON.parse(t.bracket),r=int(q.body.r,0,20),i=int(q.body.m,0,64),m=b.rounds[r]&&b.rounds[r].matches[i],dl=q.body.dlt===true,cl=(v,x)=>Math.min(999,Math.max(0,(+v||0)+Math.max(-5,Math.min(5,Math.trunc(+x)||0)))),sa=dl?cl(m&&m.sa,q.body.sa):int(q.body.sa,0,999),sb=dl?cl(m&&m.sb,q.body.sb):int(q.body.sb,0,999);
if(!m||!m.a||!m.b||m.a==='BYE'||m.b==='BYE'||sa===null||sb===null)return s.status(400).json({error:'Match not ready'});
if(m.w)return s.status(400).json({error:'Match already finished. Undo the result first'});
m.sa=sa;m.sb=sb;await Q('UPDATE tournaments SET bracket=? WHERE id=?',[JSON.stringify(b),t.id]);ping();s.json({ok:1})}));
/* when the live match is finished, the next unfinished match goes live on every display at once */
const nextLive=(b,r,i)=>{const ok=m=>m&&m.a&&m.b&&m.a!=='BYE'&&m.b!=='BYE'&&!m.w,ms=b.rounds[r].matches;
for(let k=i+1;k<ms.length;k++)if(ok(ms[k]))return{r,m:k};for(let k=0;k<i;k++)if(ok(ms[k]))return{r,m:k};
for(let x=r+1;x<b.rounds.length;x++)for(let k=0;k<b.rounds[x].matches.length;k++)if(ok(b.rounds[x].matches[k]))return{r:x,m:k};return null};
app.post('/api/manage/tournaments/:id/bracket/match',auth,A(async(q,s)=>{const t=await getB(q,s);if(!t)return;if(!t.bracket)return s.status(400).json({error:'Draw the bracket first'});
if(t.status==='open')return s.status(400).json({error:'Close registration first'});
const b=JSON.parse(t.bracket),r=int(q.body.r,0,20),i=int(q.body.m,0,64),m=b.rounds[r]&&b.rounds[r].matches[i],w=q.body.winner;
if(!m||!m.a||!m.b||m.a==='BYE'||m.b==='BYE'||!['a','b',null].includes(w))return s.status(400).json({error:'Match not ready'});
const nx=b.rounds[r+1]&&b.rounds[r+1].matches[i>>1];if(nx&&nx.w)return s.status(400).json({error:'Undo the next round first'});
if(w){if(q.body.sa!==undefined)m.sa=int(q.body.sa,0,999)||0;if(q.body.sb!==undefined)m.sb=int(q.body.sb,0,999)||0}m.w=w;
if(nx)nx[i%2?'b':'a']=w?(w==='a'?m.a:m.b):null;
await Q('UPDATE tournaments SET bracket=? WHERE id=?',[JSON.stringify(b),t.id]);if(w){const lv=pj(t.live,null);if(lv&&lv.r===r&&lv.m===i){const n=nextLive(b,r,i);if(n)await setJ(t,'live',n)}}ping();s.json({ok:1})}));
/* later rounds: order[k] = which previous-round match feeds slot k. Whole branches move, so winners still advance correctly */
function reorder(b,r,order){let o=order;for(let p=r-1;p>=0;p--){const old=b.rounds[p].matches;b.rounds[p].matches=o.map(j=>old[j]);o=o.flatMap(j=>[2*j,2*j+1])}
for(let x=r;x<b.rounds.length;x++)b.rounds[x].matches=b.rounds[x].matches.map((m,i)=>{const pv=b.rounds[x-1].matches,side=k=>x===r&&pv[k].w?pv[k][pv[k].w]:null;return{a:side(2*i),b:side(2*i+1),sa:0,sb:0,w:null}});
settle(b);return b}
/* host/admin chooses who plays who in round 1 (pairs = [[a,b],...]); later rounds reset */
app.post('/api/manage/tournaments/:id/bracket/pairings',auth,A(async(q,s)=>{const t=await getB(q,s);if(!t)return;if(!t.bracket)return s.status(400).json({error:'Draw the bracket first'});
const old=JSON.parse(t.bracket),n=old.rounds[0].matches.length,pr=q.body.pairs,r=int(q.body.r??0,0,20);
if(r){const rd=old.rounds[r],o=q.body.order;if(!rd)return s.status(400).json({error:'Invalid round'});
if(old.rounds.slice(r).some(x=>x.matches.some(m=>m.w&&m.a!=='BYE'&&m.b!=='BYE')))return s.status(400).json({error:'Undo the results from this round onwards first'});
if(!Array.isArray(o)||o.length!==rd.matches.length*2||o.some(j=>!Number.isInteger(j)||j<0||j>=o.length)||new Set(o).size!==o.length)return s.status(400).json({error:'Each player can only appear once'});
await Q('UPDATE tournaments SET bracket=?,live=NULL WHERE id=?',[JSON.stringify(reorder(old,r,o)),t.id]);ping();return s.json({ok:1})}
if(!Array.isArray(pr)||pr.length!==n||pr.some(p=>!Array.isArray(p)||p.length!==2))return s.status(400).json({error:'Invalid pairings'});
const names=(await Q('SELECT name FROM teams WHERE tournament_id=? ORDER BY created_at',[t.id])).map(x=>x.name),flat=pr.flat().map(x=>clean(x,24)),real=flat.filter(x=>x!=='BYE');
if(real.some(x=>!names.includes(x)))return s.status(400).json({error:'Unknown player in pairings'});
if(new Set(real).size!==real.length)return s.status(400).json({error:'Each player can only appear once'});
if(real.length!==names.length)return s.status(400).json({error:'Every registered player must be placed'});
const rounds=old.rounds.map((rd,r)=>({name:rd.name,matches:rd.matches.map((m,i)=>r?{a:null,b:null,sa:0,sb:0,w:null}:{a:flat[2*i],b:flat[2*i+1],sa:0,sb:0,w:null})})),b={size:old.size,pub:old.pub,rounds};settle(b);
await Q('UPDATE tournaments SET bracket=?,live=NULL WHERE id=?',[JSON.stringify(b),t.id]);ping();s.json({ok:1})}));
app.get('/api/admin/hosts',auth,adminOnly,A(async(q,s)=>s.json(await Q('SELECT u.id,u.username,u.expires_at,u.suspended,u.created_at,(SELECT COUNT(*) FROM tournaments WHERE host_id=u.id) tournaments FROM users u ORDER BY u.id DESC'))));
app.post('/api/admin/hosts',auth,adminOnly,A(async(q,s)=>{const un=clean(q.body.username,30),pw=typeof q.body.password==='string'?q.body.password:'',days=int(q.body.days,1,3650);
if(!/^[\w.-]{3,30}$/.test(un)||pw.length<6||pw.length>100||!days)return s.status(400).json({error:'Username 3-30 chars, password 6+ chars, valid days 1-3650'});
if(un.toLowerCase()===ADMIN_USER.toLowerCase())return s.status(409).json({error:'Username not available'});
try{await Q('INSERT INTO users(username,pass,expires_at,created_at) VALUES(?,?,?,?)',[un,await bcrypt.hash(pw,11),Date.now()+days*DAY,Date.now()])}catch(e){if(/UNIQUE/i.test(String(e)))return s.status(409).json({error:'Username already exists'});throw e}
ping();s.json({ok:1})}));
app.patch('/api/admin/hosts/:id',auth,adminOnly,A(async(q,s)=>{const id=int(q.params.id,1,1e9),b=q.body;
if(typeof b.suspended==='boolean')await Q('UPDATE users SET suspended=? WHERE id=?',[b.suspended?1:0,id]);
if(b.days!==undefined){const d=int(b.days,1,3650);if(!d)return s.status(400).json({error:'Invalid days'});await Q('UPDATE users SET expires_at=? WHERE id=?',[Date.now()+d*DAY,id])}
if(typeof b.password==='string'&&b.password.length>=6)await Q('UPDATE users SET pass=? WHERE id=?',[await bcrypt.hash(b.password,11),id]);
ping();s.json({ok:1})}));
app.delete('/api/admin/hosts/:id',auth,adminOnly,A(async(q,s)=>{const id=int(q.params.id,1,1e9);
await db.batch([{sql:'DELETE FROM teams WHERE tournament_id IN(SELECT id FROM tournaments WHERE host_id=?)',args:[id]},{sql:'DELETE FROM tournaments WHERE host_id=?',args:[id]},{sql:'DELETE FROM users WHERE id=?',args:[id]}],'write');ping();s.json({ok:1})}));

/* ---------- admin control panel: who has a live display open, and remote control of it ---------- */
app.get('/api/admin/screens',auth,adminOnly,(q,s)=>{const o={};psse.forEach(r=>{const x=o[r.code]||(o[r.code]={total:0,host:0});x.total++;if(r.host)x.host++});s.json(o)});
app.post('/api/admin/control/:id',auth,adminOnly,A(async(q,s)=>{const t=await getT(q,s);if(!t)return;const b=q.body,B=t.format==='bracket',bad=m=>s.status(400).json({error:m});
const old=pj(t.display,{}),d={match:old.match||''};for(const k in DISP)d[k]=DISP[k].includes(b[k])?b[k]:DISP[k].includes(old[k])?old[k]:DISP[k][0];
if(b.screen!==undefined){let live;
if(B){if(b.screen==='bracket')live={view:'bracket'};
else if(b.screen==='match'){if(t.status==='open')return bad('Close registration first');const bk=pj(t.bracket,null),r=int(b.r,0,20),i=int(b.m,0,64),m=bk&&bk.rounds[r]&&bk.rounds[r].matches[i];
if(!m||!m.a||!m.b||m.a==='BYE'||m.b==='BYE')return bad('Match not ready');live={r,m:i}}else return bad('Choose a view')}
else{if(!['overall','match','slots'].includes(b.screen))return bad('Choose a view');let match=null;
if(b.screen==='match'){const x=pj(t.matches,[]).find(x=>x.id===b.match);if(!x)return bad('Create and choose a match first');match=x.id}live={view:b.screen,match}}
await setJ(t,'live',live);d.view='auto';d.match=''}
d.at=Date.now();await setJ(t,'display',d);ping();s.json({ok:1})}));

app.use('/api',(q,s)=>s.status(404).json({error:'Not found'}));
app.use(express.static(__dirname+'/public',{maxAge:'1h'}));
app.listen(process.env.PORT||3000,()=>console.log('HostYourTournament running'));
