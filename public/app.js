'use strict';
const WA='255747048630'; // WhatsApp 0747048630 in international format (+255)
const WAI='<svg viewBox="0 0 24 24"><path d="M12 2a10 10 0 0 0-8.6 15L2 22l5.2-1.4A10 10 0 1 0 12 2zm5.3 14.1c-.2.6-1.300 1.200-1.800 1.200-.5.1-1 .2-3.300-.7-2.800-1.100-4.600-4-4.700-4.200-.1-.2-1.100-1.500-1.100-2.800s.7-2 1-2.300c.2-.3.500-.3.700-.3h.5c.2 0 .4 0 .6.500l.8 2c.1.2.1.300 0 .5l-.3.500-.4.400c-.1.100-.3.300-.1.600.2.300.8 1.300 1.700 2.100 1.200 1 2.100 1.300 2.400 1.500.3.1.500.1.700-.1l.9-1.100c.2-.3.400-.2.700-.1l1.900.9c.3.100.5.200.5.300.1.100.1.700-.1 1.300z"/></svg>';
const $=s=>document.querySelector(s),app=$('#app');
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt=t=>t?new Date(t).toLocaleString([],{dateStyle:'medium',timeStyle:'short'}):'TBA';
async function api(p,m='GET',b){const r=await fetch('/api'+p,{method:m,headers:{'Content-Type':'application/json','x-hyt':'1'},body:b?JSON.stringify(b):undefined,credentials:'same-origin'});const d=await r.json().catch(()=>({}));if(!r.ok){const e=new Error(d.error||'Something went wrong');e.data=d;e.status=r.status;throw e}return d}
function toast(m,bad){const e=document.createElement('div');e.className='toast'+(bad?' bad':'');e.textContent=m;$('#toasts').append(e);setTimeout(()=>{e.style.transition='opacity .3s';e.style.opacity=0;setTimeout(()=>e.remove(),300)},2800)}
function ask(msg,ok='Confirm'){return new Promise(r=>{const m=$('#modal');m.innerHTML=`<div class="ov"><div class="card"><h2>Are you sure?</h2><p>${esc(msg)}</p><div class="row"><button class="sec" data-x="0">Cancel</button><button class="dng" data-x="1">${esc(ok)}</button></div></div></div>`;m.onclick=e=>{const b=e.target.closest('[data-x]');if(b||e.target.classList.contains('ov')){m.innerHTML='';r(b&&b.dataset.x==='1')}}})}
async function busy(b,f){b&&b.classList.add('busy');try{return await f()}finally{b&&b.classList.remove('busy')}}
let S={me:null,tab:'tourn',ts:[],hosts:[],open:{},es:null,dirty:false,newOpen:false},poll=null;

/* ---------------- HOME ---------------- */
function home(){clearInterval(poll);S.es&&S.es.close();S.es=null;
app.innerHTML=`<div class="wrap"><div class="logo">HOST<span>YOUR</span>TOURNAMENT</div><div class="tag">Join a tournament or run your own.</div>
<div class="card"><h2>Enter tournament code</h2><p>Got a code from your host? Enter it to see open slots and register your team.</p><form id="cf" class="row"><input class="code-in" id="code" maxlength="8" placeholder="CODE" autocomplete="off" autocapitalize="characters" spellcheck="false"><button>Enter</button></form><div class="err" id="ce"></div></div>
<div class="card"><h2>Host &amp; admin login</h2><p>Hosts and admins sign in here.</p><form id="lf" class="stack"><input id="un" placeholder="Username" autocomplete="username" maxlength="40"><input id="pw" type="password" placeholder="Password" autocomplete="current-password" maxlength="100"><button style="width:100%">Sign in</button></form><div class="err" id="le"></div><div id="up"></div></div>
<div class="card gcard"><h2>Get access to host your tournament</h2><p>Want your own tournament page, team registration and live results? Message us and we'll set you up.</p><a class="wa" href="https://wa.me/${WA}?text=${encodeURIComponent('Hi, I want access to host my tournament on HostYourTournament.')}" target="_blank" rel="noopener noreferrer">${WAI}Chat on WhatsApp · 0747 048 630</a></div></div>`;
$('#cf').onsubmit=async e=>{e.preventDefault();const c=$('#code').value.trim().toUpperCase();if(!c)return;$('#ce').textContent='';try{await busy(e.target.querySelector('button'),async()=>{const d=await api('/t/'+encodeURIComponent(c));tourney(c,d)})}catch(x){$('#ce').textContent=x.message}};
$('#lf').onsubmit=async e=>{e.preventDefault();$('#le').textContent='';$('#up').innerHTML='';try{const me=await busy(e.target.querySelector('button'),()=>api('/login','POST',{username:$('#un').value,password:$('#pw').value}));S.me=me;S.tab=me.role==='admin'?'hosts':'tourn';dash()}catch(x){if(x.data&&x.data.expired){$('#up').innerHTML=`<div class="upg"><b>Upgrade now, your login has expired.</b><a class="wa" href="https://wa.me/${WA}?text=${encodeURIComponent('Hi, my host login has expired. I want to renew it.')}" target="_blank" rel="noopener noreferrer">${WAI}Renew on WhatsApp</a></div>`}else $('#le').textContent=x.message}}}

/* ---------------- PUBLIC TOURNAMENT ---------------- */
function tourney(code,d){clearInterval(poll);
const draw=d=>{const free=d.slots-d.taken;
const slots=Array.from({length:d.slots},(_,i)=>`<div class="slot ${i>=d.taken?'o':''}">${i>=d.taken?'OPEN':'—'}</div>`).join('');
const res=d.results.length?`<div class="card"><h2>Results</h2><div class="scroll"><table><tr><th>#</th><th>Team</th><th>Kills</th><th>Points</th></tr>${d.results.map(r=>`<tr><td><b>${r.placement||'-'}</b></td><td>${esc(r.team)}</td><td>${r.kills}</td><td><b>${r.points}</b></td></tr>`).join('')}</table></div></div>`:'';
const inp=(id,ph,req)=>`<input id="${id}" maxlength="24" placeholder="${ph}" autocomplete="off" ${req?'':'data-opt="1"'}>`;
const form=d.open?`<div class="card"><h2>Register your team</h2><p>${free} of ${d.slots} slots left. Your team stays anonymous to other teams.</p><form id="rf" class="stack">${inp('tn','Team name',1)}<label>Players (4)</label><div class="g2">${[1,2,3,4].map(i=>inp('p'+i,'Player '+i,1)).join('')}</div><label>Substitutes (2 required, 3rd optional)</label><div class="g2">${inp('s1','Substitute 1',1)}${inp('s2','Substitute 2',1)}${inp('s3','Substitute 3 (optional)')}</div><button style="width:100%">Register team</button></form><div class="err" id="re"></div></div>`:`<div class="card"><div class="empty">${free<=0?'All slots are taken.':'Registration is closed.'}</div></div>`;
if(app.dataset.v==='t'&&document.activeElement&&document.activeElement.closest('#rf')){const f=$('#slotbox');if(f){f.innerHTML=slots;$('#cnt').textContent=free+' / '+d.slots;}return}
app.dataset.v='t';app.innerHTML=`<div class="wrap"><div class="logo">HOST<span>YOUR</span>TOURNAMENT</div><div class="tag"><a href="#" id="bk" style="color:var(--gold);text-decoration:none">← Back</a></div>
<div class="card"><h2>${esc(d.name)}</h2><div class="chips">${d.game?`<span class="chip">🎮 ${esc(d.game)}</span>`:''}<span class="chip">🗓 ${esc(fmt(d.starts_at))}</span>${d.prize?`<span class="chip">🏆 <b>${esc(d.prize)}</b></span>`:''}</div>${d.info?`<p style="white-space:pre-wrap">${esc(d.info)}</p>`:''}<label>Available slots · <span id="cnt">${free} / ${d.slots}</span></label><div class="slots" id="slotbox">${slots}</div></div><div id="regbox">${form}</div>${res}</div>`;
$('#bk').onclick=e=>{e.preventDefault();app.dataset.v='';home()};
const rf=$('#rf');if(rf)rf.onsubmit=async e=>{e.preventDefault();$('#re').textContent='';const g=i=>$('#'+i).value.trim();
try{await busy(rf.querySelector('button'),()=>api('/t/'+code+'/register','POST',{team:g('tn'),players:[1,2,3,4].map(i=>g('p'+i)),subs:[g('s1'),g('s2'),g('s3')].filter(Boolean)}));clearInterval(poll);$('#regbox').innerHTML=`<div class="card ok"><div class="tick">✓</div><h2>You're in!</h2><p>${esc(g('tn'))} is registered. Good luck!</p></div>`;}catch(x){$('#re').textContent=x.message}}};
app.dataset.v='';draw(d);
poll=setInterval(async()=>{try{draw(await api('/t/'+code))}catch{}},5000)}

/* ---------------- DASHBOARD ---------------- */
async function load(){const [ts,hs]=await Promise.all([api('/manage/tournaments'),S.me.role==='admin'?api('/admin/hosts'):[]]);S.ts=ts;S.hosts=hs}
async function dash(){app.dataset.v='';clearInterval(poll);try{await load()}catch(x){if(x.data&&x.data.expired){S.me=null;home();toast(x.message,1);return}S.me=null;return home()}
draw();if(!S.es){S.es=new EventSource('/api/stream');S.es.onmessage=async()=>{if(document.activeElement&&/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)){S.dirty=true;return}try{await load();draw()}catch{}}}}
const stat=(n,l)=>`<div class="card stat"><b>${n}</b><small>${l}</small></div>`;
function draw(){const a=S.me.role==='admin',y=window.scrollY;
const mine=a?S.ts.filter(t=>!t.host_id):S.ts,list=S.tab==='tourn'&&a?S.ts:mine;
const teams=S.ts.reduce((n,t)=>n+t.teams.length,0),now=Date.now();
let body='';
if(a&&S.tab==='hosts')body=hostsView(now);
else{body=`${!a||S.tab==='mine'?newForm():''}${list.length?list.map(t=>tCard(t,a)).join(''):'<div class="card empty">No tournaments yet.</div>'}`}
app.innerHTML=`<div class="top"><div class="logo" style="font-size:15px;letter-spacing:2px;animation:none">HOST<span>YOUR</span>TOURNAMENT</div><div class="row" style="flex:none;align-items:center"><span class="live"><i></i>LIVE · ${esc(S.me.name)}</span><button class="sec sm" data-a="out">Sign out</button></div></div>
<div class="wrap wide"><div class="stats">${stat(S.ts.length,'Tournaments')}${stat(teams,'Registered teams')}${a?stat(S.hosts.length,'Hosts'):''}</div>
<div class="tabs">${a?[['hosts','Hosts'],['tourn','All tournaments'],['mine','My tournaments']].map(([k,l])=>`<button class="${S.tab===k?'on':''}" data-a="tab" data-k="${k}">${l}</button>`).join(''):''}</div>${body}</div>`;
window.scrollTo(0,y)}
const tf=t=>t?new Date(t-new Date().getTimezoneOffset()*6e4).toISOString().slice(0,16):'';
function newForm(){return`<div class="card"><div class="th" data-a="newt"><h3>＋ Add tournament</h3><span class="badge y">${S.newOpen?'HIDE':'NEW'}</span></div>${S.newOpen?`<form id="nf" class="tbody stack"><div class="g2"><input name="name" placeholder="Tournament name" maxlength="60" required><input name="game" placeholder="Game" maxlength="40"></div><div class="g2"><input name="slots" type="number" min="2" max="200" placeholder="Number of slots" required><input name="starts" type="datetime-local"></div><input name="prize" placeholder="Prize (e.g. $500)" maxlength="60"><textarea name="info" rows="3" maxlength="800" placeholder="Rules, format, room details…"></textarea><button style="width:100%">Create &amp; generate code</button></form>`:''}</div>`}
function tCard(t,a){const o=S.open[t.id],n=t.teams.length,pc=Math.min(100,n/t.slots*100);
const st=t.suspended?'<span class="badge r">SUSPENDED</span>':t.status==='open'?'<span class="badge">OPEN</span>':'<span class="badge y">CLOSED</span>';
const rows=t.teams.map((x,i)=>{const r=t.results.find(r=>r.team===x.name)||{};return{x,i,r}});
return`<div class="card tc ${t.suspended?'sus':''}"><div class="th" data-a="tog" data-id="${t.id}"><div><h3>${esc(t.name)} ${st}</h3><small>${esc(t.game||'—')} · ${esc(fmt(t.starts_at))}${a?' · by '+esc(t.owner):''}</small></div><div class="code" data-a="copy" data-v="${esc(t.code)}" title="Tap to copy">${esc(t.code)}</div></div><div class="bar"><i class="w" data-w="${pc}" style="width:${pc}%"></i></div><small style="color:var(--muted)">${n} / ${t.slots} teams registered</small>
${o?`<div class="tbody"><div class="acts"><button class="sm sec" data-a="status" data-id="${t.id}" data-v="${t.status==='open'?'closed':'open'}">${t.status==='open'?'Close registration':'Reopen registration'}</button>${a?`<button class="sm sec" data-a="susp" data-id="${t.id}" data-v="${t.suspended?0:1}">${t.suspended?'Unsuspend':'Suspend'}</button>`:''}<button class="sm dng" data-a="delt" data-id="${t.id}">Delete tournament</button></div>
<h4>Registered teams</h4>${n?`<div class="scroll"><table><tr><th>#</th><th>Team</th><th>Players</th><th>Subs</th><th>Registered</th><th></th></tr>${t.teams.map((x,i)=>`<tr><td>${i+1}</td><td><b>${esc(x.name)}</b></td><td><small>${x.players.map(esc).join(', ')}</small></td><td><small>${x.subs.map(esc).join(', ')}</small></td><td><small>${esc(fmt(x.created_at))}</small></td><td><button class="sm dng" data-a="delteam" data-id="${x.id}" data-n="${esc(x.name)}">Remove</button></td></tr>`).join('')}</table></div>
<h4>Results</h4><div class="scroll res" data-res="${t.id}"><table><tr><th>Team</th><th>Place</th><th>Kills</th><th>Points</th></tr>${rows.map(({x,r})=>`<tr><td>${esc(x.name)}<input type="hidden" value="${esc(x.name)}"></td><td><input type="number" min="0" value="${r.placement||''}"></td><td><input type="number" min="0" value="${r.kills||''}"></td><td><input type="number" min="0" value="${r.points||''}"></td></tr>`).join('')}</table></div><div class="acts" style="margin-top:12px"><button class="sm gold" data-a="saveres" data-id="${t.id}">Publish results</button>${t.results.length?`<button class="sm sec" data-a="clrres" data-id="${t.id}">Clear results</button>`:''}</div>`:'<div class="empty">No teams yet. Share the code above.</div>'}</div>`:''}</div>`}
function hostsView(now){return`<div class="card"><h2>Add a host login</h2><p>Create credentials and choose how long they stay valid.</p><form id="hf" class="stack"><div class="g2"><input name="u" placeholder="Username" maxlength="30" autocomplete="off" required><input name="p" placeholder="Password (6+ chars)" maxlength="100" autocomplete="off" required></div><div class="row"><select name="d"><option value="7">Valid 7 days</option><option value="30" selected>Valid 30 days</option><option value="90">Valid 90 days</option><option value="365">Valid 1 year</option></select><button>Create login</button></div></form></div>
${S.hosts.length?S.hosts.map(h=>{const ex=h.expires_at<now,left=Math.ceil((h.expires_at-now)/864e5);return`<div class="card"><div class="th" style="cursor:default"><div><h3>${esc(h.username)} ${h.suspended?'<span class="badge r">SUSPENDED</span>':ex?'<span class="badge r">EXPIRED</span>':'<span class="badge">ACTIVE</span>'}</h3><small>${ex?'Expired '+esc(fmt(h.expires_at)):left+' day'+(left===1?'':'s')+' left · until '+esc(fmt(h.expires_at))} · ${h.tournaments} tournament${h.tournaments===1?'':'s'}</small></div></div><div class="acts" style="margin:14px 0 0"><select data-days="${h.id}" style="width:auto"><option value="7">7 days</option><option value="30" selected>30 days</option><option value="90">90 days</option><option value="365">1 year</option></select><button class="sm gold" data-a="renew" data-id="${h.id}">${ex?'Renew':'Extend'}</button>${ex?'':`<button class="sm sec" data-a="hsusp" data-id="${h.id}" data-v="${h.suspended?0:1}">${h.suspended?'Unsuspend':'Suspend'}</button>`}<button class="sm dng" data-a="hdel" data-id="${h.id}" data-n="${esc(h.username)}">Delete permanently</button></div></div>`}).join(''):'<div class="card empty">No hosts yet. Create the first login above.</div>'}`}

/* ---------------- actions ---------------- */
const run=async(b,f,ok)=>{try{await busy(b,f);ok&&toast(ok);await load();draw()}catch(x){toast(x.message,1)}};
document.addEventListener('focusout',()=>setTimeout(async()=>{if(S.dirty&&S.me&&!/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)){S.dirty=false;try{await load();draw()}catch{}}},150));
app.addEventListener('click',async e=>{const b=e.target.closest('[data-a]');if(!b)return;const d=b.dataset,id=d.id;
const M={
out:async()=>{await api('/logout','POST').catch(()=>{});S.me=null;home()},
tab:()=>{S.tab=d.k;draw()},newt:()=>{S.newOpen=!S.newOpen;draw()},
tog:()=>{if(e.target.closest('[data-a=copy]'))return;S.open[id]=!S.open[id];draw()},
copy:async()=>{try{await navigator.clipboard.writeText(d.v);toast('Code '+d.v+' copied')}catch{toast(d.v)}},
status:()=>run(b,()=>api('/manage/tournaments/'+id,'PATCH',{status:d.v})),
susp:()=>run(b,()=>api('/manage/tournaments/'+id,'PATCH',{suspended:d.v==='1'}),'Updated'),
delt:async()=>{if(await ask('This permanently deletes the tournament and all its teams.','Delete'))run(b,()=>api('/manage/tournaments/'+id,'DELETE'),'Tournament deleted')},
delteam:async()=>{if(await ask('Remove team "'+d.n+'"? Their slot will open up.','Remove'))run(b,()=>api('/manage/teams/'+id,'DELETE'),'Team removed')},
saveres:()=>{const rs=[...document.querySelectorAll(`[data-res="${id}"] tr`)].slice(1).map(tr=>{const i=tr.querySelectorAll('input');return{team:i[0].value,placement:+i[1].value||0,kills:+i[2].value||0,points:+i[3].value||0}});run(b,()=>api('/manage/tournaments/'+id,'PATCH',{results:rs}),'Results published')},
clrres:()=>run(b,()=>api('/manage/tournaments/'+id,'PATCH',{results:[]}),'Results cleared'),
renew:()=>run(b,()=>api('/admin/hosts/'+id,'PATCH',{days:+document.querySelector(`[data-days="${id}"]`).value}),'Login renewed'),
hsusp:()=>run(b,()=>api('/admin/hosts/'+id,'PATCH',{suspended:d.v==='1'}),'Updated'),
hdel:async()=>{if(await ask('Permanently delete "'+d.n+'" and all of their tournaments and teams?','Delete forever'))run(b,()=>api('/admin/hosts/'+id,'DELETE'),'Login deleted')}};
M[d.a]&&M[d.a]()});
app.addEventListener('submit',async e=>{const f=e.target;if(f.id==='hf'){e.preventDefault();const v=Object.fromEntries(new FormData(f));try{await busy(f.querySelector('button'),()=>api('/admin/hosts','POST',{username:v.u,password:v.p,days:+v.d}));f.reset();toast('Host login created');await load();draw()}catch(x){toast(x.message,1)}}
if(f.id==='nf'){e.preventDefault();const v=Object.fromEntries(new FormData(f));try{await busy(f.querySelector('button'),()=>api('/manage/tournaments','POST',{name:v.name,game:v.game,slots:+v.slots,starts_at:v.starts?new Date(v.starts).getTime():null,prize:v.prize,info:v.info}));S.newOpen=false;toast('Tournament created');await load();draw()}catch(x){toast(x.message,1)}}});

(async()=>{try{S.me=await api('/me');S.tab=S.me.role==='admin'?'hosts':'tourn';dash()}catch{home()}})();
