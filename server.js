const express=require('express'),helmet=require('helmet'),rl=require('express-rate-limit'),bcrypt=require('bcryptjs'),jwt=require('jsonwebtoken'),crypto=require('crypto'),cp=require('cookie-parser'),{createClient}=require('@libsql/client');
const db=createClient({url:process.env.TURSO_DATABASE_URL||'file:local.db',authToken:process.env.TURSO_AUTH_TOKEN});
const SECRET=process.env.JWT_SECRET||crypto.randomBytes(32).toString('hex');
// ADMIN LOGIN: change here or (better) via Render env vars ADMIN_USER / ADMIN_PASS
const ADMIN_USER=process.env.ADMIN_USER||'supreme.gg',ADMIN_PASS=process.env.ADMIN_PASS||'123456';
const PROD=process.env.NODE_ENV==='production',DAY=864e5;
const app=express();app.set('trust proxy',1);app.disable('x-powered-by');
app.use(helmet({contentSecurityPolicy:{directives:{defaultSrc:["'self'"],scriptSrc:["'self'"],styleSrc:["'self'"],styleSrcAttr:["'unsafe-inline'"],imgSrc:["'self'","data:"],connectSrc:["'self'"],frameAncestors:["'none'"],objectSrc:["'none'"],baseUri:["'self'"],formAction:["'self'"]}}}));
app.use(express.json({limit:'20kb'}));app.use(cp());
app.use('/api',rl({windowMs:60000,limit:150,standardHeaders:true,legacyHeaders:false}));
app.use('/api',(q,s,n)=>{if(q.method!=='GET'&&q.get('x-hyt')!=='1')return s.status(403).json({error:'Blocked'});n()});
const A=(f)=>(q,s,n)=>f(q,s,n).catch(e=>{console.error(e);s.status(500).json({error:'Server error'})});
const Q=async(sql,args=[])=>(await db.execute({sql,args})).rows.map(r=>({...r}));
const clean=(v,m)=>typeof v==='string'?v.replace(/[\u0000-\u001f<>]/g,'').trim().slice(0,m):'';
const int=(v,a,b)=>{v=Number(v);return Number.isInteger(v)&&v>=a&&v<=b?v:null};
const eq=(a,b)=>{const h=x=>crypto.createHash('sha256').update(String(x)).digest();return crypto.timingSafeEqual(h(a),h(b))};
const sse=new Set();const ping=()=>sse.forEach(r=>r.write('data: 1\n\n'));
setInterval(()=>sse.forEach(r=>r.write(': hb\n\n')),25000);
const ALPHA='ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const mkCode=()=>Array.from({length:8},()=>ALPHA[crypto.randomInt(ALPHA.length)]).join('');

(async()=>{await db.batch([
`CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY AUTOINCREMENT,username TEXT UNIQUE NOT NULL COLLATE NOCASE,pass TEXT NOT NULL,expires_at INTEGER NOT NULL,suspended INTEGER DEFAULT 0,created_at INTEGER NOT NULL)`,
`CREATE TABLE IF NOT EXISTS tournaments(id INTEGER PRIMARY KEY AUTOINCREMENT,code TEXT UNIQUE NOT NULL,host_id INTEGER NOT NULL DEFAULT 0,name TEXT NOT NULL,game TEXT,slots INTEGER NOT NULL,starts_at INTEGER,prize TEXT,info TEXT,status TEXT DEFAULT 'open',suspended INTEGER DEFAULT 0,results TEXT DEFAULT '[]',created_at INTEGER NOT NULL)`,
`CREATE TABLE IF NOT EXISTS teams(id INTEGER PRIMARY KEY AUTOINCREMENT,tournament_id INTEGER NOT NULL,name TEXT NOT NULL,players TEXT NOT NULL,subs TEXT NOT NULL,created_at INTEGER NOT NULL)`,
`CREATE INDEX IF NOT EXISTS ix_teams_t ON teams(tournament_id)`],'write');for(const c of ["format TEXT DEFAULT 'standard'",'bracket TEXT'])try{await db.execute('ALTER TABLE tournaments ADD COLUMN '+c)}catch{}})().catch(e=>{console.error('DB init failed',e);process.exit(1)});

/* ---------- knockout bracket (TDM tournaments) ---------- */
const rName=n=>n===2?'Final':n===4?'Semi-finals':n===8?'Quarter-finals':'Round of '+n;
function settle(b){b.rounds.forEach((rd,r)=>rd.matches.forEach((m,i)=>{if(m.w||!m.a||!m.b||(m.a!=='BYE'&&m.b!=='BYE'))return;m.w=m.a==='BYE'?'b':'a';const nx=b.rounds[r+1];if(nx)nx.matches[i>>1][i%2?'b':'a']=m.w==='a'?m.a:m.b}))}
function buildBracket(names,slots){let P=2;while(P<slots)P*=2;const t=names.slice(0,P);for(let i=t.length-1;i>0;i--){const j=crypto.randomInt(i+1);[t[i],t[j]]=[t[j],t[i]]}
const h=P/2,rounds=[{name:rName(P),matches:Array.from({length:h},(_,i)=>({a:t[i]??'BYE',b:t[h+i]??'BYE',sa:0,sb:0,w:null}))}];
for(let n=h;n>=2;n/=2)rounds.push({name:rName(n),matches:Array.from({length:n/2},()=>({a:null,b:null,sa:0,sb:0,w:null}))});
const b={size:P,pub:false,rounds};settle(b);return b}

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
app.get('/api/stream',auth,(q,s)=>{s.set({'Content-Type':'text/event-stream','Cache-Control':'no-cache',Connection:'keep-alive'});s.flushHeaders();s.write(': ok\n\n');sse.add(s);q.on('close',()=>sse.delete(s))});

/* ---------- public: code holders can ONLY view open slots + register ---------- */
const CODE=/^[A-Z0-9]{8}$/;
app.get('/api/t/:code',A(async(q,s)=>{const c=q.params.code.toUpperCase();if(!CODE.test(c))return s.status(404).json({error:'Invalid tournament code'});
const [t]=await Q('SELECT * FROM tournaments WHERE code=? AND suspended=0',[c]);if(!t)return s.status(404).json({error:'Invalid tournament code'});
const [{n}]=await Q('SELECT COUNT(*) n FROM teams WHERE tournament_id=?',[t.id]);
const host=t.host_id?(await Q('SELECT expires_at,suspended FROM users WHERE id=?',[t.host_id]))[0]:{};
if(t.host_id&&(!host||host.suspended||host.expires_at<Date.now()))return s.status(404).json({error:'This tournament is unavailable'});
s.json({name:t.name,game:t.game,starts_at:t.starts_at,prize:t.prize,info:t.info,slots:t.slots,taken:n,open:t.status==='open'&&n<t.slots,results:JSON.parse(t.results||'[]'),format:t.format||'standard',status:t.status,bracket:(()=>{const b=t.bracket&&JSON.parse(t.bracket);return b&&b.pub?b:null})()})}));
app.post('/api/t/:code/register',rl({windowMs:60e3,limit:10,message:{error:'Slow down and try again'}}),A(async(q,s)=>{const c=q.params.code.toUpperCase();
const [t]=CODE.test(c)?await Q('SELECT * FROM tournaments WHERE code=? AND suspended=0',[c]):[];if(!t)return s.status(404).json({error:'Invalid tournament code'});
if(t.status!=='open')return s.status(409).json({error:'Registration is closed'});
const name=clean(q.body.team,24),pl=(Array.isArray(q.body.players)?q.body.players:[]).map(x=>clean(x,24)),sb=(Array.isArray(q.body.subs)?q.body.subs:[]).map(x=>clean(x,24)).filter(Boolean);
const solo=t.format==='bracket';if(solo){pl.length=0;pl.push(name);sb.length=0}
if(!name||(!solo&&(pl.length!==4||pl.some(x=>!x))))return s.status(400).json({error:solo?'Enter your player name':'Enter a team name and all 4 players'});
if(name.toLowerCase()==='bye')return s.status(400).json({error:'Choose a different team name'});
if(!solo&&(sb.length<2||sb.length>3))return s.status(400).json({error:'Add 2 or 3 substitutes'});
if(new Set([...pl,...sb].map(x=>x.toLowerCase())).size!==pl.length+sb.length)return s.status(400).json({error:'Each player name must be unique'});
const r=await db.execute({sql:`INSERT INTO teams(tournament_id,name,players,subs,created_at) SELECT ?,?,?,?,? WHERE (SELECT COUNT(*) FROM teams WHERE tournament_id=?)<? AND NOT EXISTS(SELECT 1 FROM teams WHERE tournament_id=? AND lower(name)=lower(?))`,args:[t.id,name,JSON.stringify(pl),JSON.stringify(sb),Date.now(),t.id,t.slots,t.id,name]});
if(!r.rowsAffected){const [{n}]=await Q('SELECT COUNT(*) n FROM teams WHERE tournament_id=?',[t.id]);return s.status(409).json({error:n>=t.slots?'Sorry, all slots are taken':'That team name is already registered'})}
ping();s.json({ok:1})}));

/* ---------- host + admin management ---------- */
const getT=async(q,s)=>{const [t]=await Q('SELECT * FROM tournaments WHERE id=?',[int(q.params.id,1,1e9)]);if(!t||(q.u.role!=='admin'&&t.host_id!==q.u.id)){s.status(404).json({error:'Not found'});return null}return t};
app.get('/api/manage/tournaments',auth,A(async(q,s)=>{const a=q.u.role==='admin';
const ts=await Q(`SELECT t.*,u.username owner FROM tournaments t LEFT JOIN users u ON u.id=t.host_id ${a?'':'WHERE t.host_id=?'} ORDER BY t.id DESC`,a?[]:[q.u.id]);
const teams=await Q('SELECT * FROM teams ORDER BY created_at');
s.json(ts.map(t=>({...t,owner:t.host_id?t.owner:'Admin',results:JSON.parse(t.results||'[]'),format:t.format||'standard',bracket:t.bracket?JSON.parse(t.bracket):null,teams:teams.filter(x=>x.tournament_id===t.id).map(x=>({id:x.id,name:x.name,players:JSON.parse(x.players),subs:JSON.parse(x.subs),created_at:x.created_at}))})))}));
app.post('/api/manage/tournaments',auth,A(async(q,s)=>{const b=q.body,name=clean(b.name,60),fmt=/^tdm/i.test(name)?'bracket':'standard',slots=int(b.slots,2,fmt==='bracket'?64:200);
if(!name||!slots)return s.status(400).json({error:'Enter a name and slots (2-200)'});
const hid=q.u.role==='admin'?0:q.u.id;
for(let i=0;i<8;i++){try{await Q('INSERT INTO tournaments(code,host_id,name,game,slots,starts_at,prize,info,created_at,format) VALUES(?,?,?,?,?,?,?,?,?,?)',[mkCode(),hid,name,clean(b.game,40),slots,Number(b.starts_at)||null,clean(b.prize,60),clean(b.info,800),Date.now(),fmt]);ping();return s.json({ok:1})}catch(e){if(!/UNIQUE/i.test(String(e)))throw e}}
s.status(500).json({error:'Could not generate code'})}));
app.patch('/api/manage/tournaments/:id',auth,A(async(q,s)=>{const t=await getT(q,s);if(!t)return;const b=q.body;
if(b.status==='open'||b.status==='closed')await Q('UPDATE tournaments SET status=? WHERE id=?',[b.status,t.id]);
if(typeof b.suspended==='boolean'&&q.u.role==='admin')await Q('UPDATE tournaments SET suspended=? WHERE id=?',[b.suspended?1:0,t.id]);
if(Array.isArray(b.results)){const r=b.results.slice(0,200).map(x=>({team:clean(x.team,24),placement:int(x.placement,0,999)||0,kills:int(x.kills,0,999)||0,points:int(x.points,0,99999)||0})).filter(x=>x.team);await Q('UPDATE tournaments SET results=? WHERE id=?',[JSON.stringify(r.sort((a,b)=>(a.placement||999)-(b.placement||999))),t.id])}
ping();s.json({ok:1})}));
app.delete('/api/manage/tournaments/:id',auth,A(async(q,s)=>{const t=await getT(q,s);if(!t)return;await db.batch([{sql:'DELETE FROM teams WHERE tournament_id=?',args:[t.id]},{sql:'DELETE FROM tournaments WHERE id=?',args:[t.id]}],'write');ping();s.json({ok:1})}));
app.delete('/api/manage/teams/:id',auth,A(async(q,s)=>{const [m]=await Q('SELECT t.* FROM teams x JOIN tournaments t ON t.id=x.tournament_id WHERE x.id=?',[int(q.params.id,1,1e9)]);
if(!m||(q.u.role!=='admin'&&m.host_id!==q.u.id))return s.status(404).json({error:'Not found'});await Q('DELETE FROM teams WHERE id=?',[int(q.params.id,1,1e9)]);ping();s.json({ok:1})}));

const getB=async(q,s)=>{const t=await getT(q,s);if(!t)return null;if(t.format!=='bracket'){s.status(400).json({error:'Not a bracket tournament'});return null}return t};
app.post('/api/manage/tournaments/:id/bracket',auth,A(async(q,s)=>{const t=await getB(q,s);if(!t)return;
if(q.body.action==='pub'){const b=t.bracket&&JSON.parse(t.bracket);if(!b)return s.status(400).json({error:'Draw the bracket first'});b.pub=!!q.body.pub;await Q('UPDATE tournaments SET bracket=? WHERE id=?',[JSON.stringify(b),t.id]);ping();return s.json({ok:1})}
const names=(await Q('SELECT name FROM teams WHERE tournament_id=? ORDER BY created_at',[t.id])).map(x=>x.name);
if(names.length<2)return s.status(400).json({error:'At least 2 teams must register before the draw'});
await Q("UPDATE tournaments SET bracket=?,status='closed' WHERE id=?",[JSON.stringify(buildBracket(names,t.slots)),t.id]);ping();s.json({ok:1})}));
app.post('/api/manage/tournaments/:id/bracket/match',auth,A(async(q,s)=>{const t=await getB(q,s);if(!t)return;if(!t.bracket)return s.status(400).json({error:'Draw the bracket first'});
const b=JSON.parse(t.bracket),r=int(q.body.r,0,20),i=int(q.body.m,0,64),m=b.rounds[r]&&b.rounds[r].matches[i],w=q.body.winner;
if(!m||!m.a||!m.b||m.a==='BYE'||m.b==='BYE'||!['a','b',null].includes(w))return s.status(400).json({error:'Match not ready'});
const nx=b.rounds[r+1]&&b.rounds[r+1].matches[i>>1];if(nx&&nx.w)return s.status(400).json({error:'Undo the next round first'});
if(w){m.sa=int(q.body.sa,0,999)||0;m.sb=int(q.body.sb,0,999)||0}m.w=w;
if(nx)nx[i%2?'b':'a']=w?(w==='a'?m.a:m.b):null;
await Q('UPDATE tournaments SET bracket=? WHERE id=?',[JSON.stringify(b),t.id]);ping();s.json({ok:1})}));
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

app.use('/api',(q,s)=>s.status(404).json({error:'Not found'}));
app.use(express.static(__dirname+'/public',{maxAge:'1h'}));
app.listen(process.env.PORT||3000,()=>console.log('HostYourTournament running'));
