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
const app_still=()=>{app.classList.remove('still');clearTimeout(app_still.t);app_still.t=setTimeout(()=>app.classList.add('still'),900)};
let S={me:null,tab:'tourn',ts:[],hosts:[],open:{},es:null,dirty:false,newOpen:false,sub:{},pe:{},sel:{},pr:{},msel:{},scN:{},ed:{}},poll=null;

/* ---------------- HOME ---------------- */
function home(){app_still();clearInterval(poll);S.es&&S.es.close();S.es=null;
app.innerHTML=`<div class="wrap"><div class="logo">HOST<span>YOUR</span>TOURNAMENT</div><div class="tag">Join a tournament or run your own.</div>
<div class="card"><h2>Enter tournament code</h2><p>Got a code from your host? Enter it to see open slots and register your team.</p><form id="cf" class="row"><input class="code-in" id="code" maxlength="8" placeholder="CODE" autocomplete="off" autocapitalize="characters" spellcheck="false"><button>Enter</button></form><div class="err" id="ce"></div></div>
<div class="card"><h2>Host &amp; admin login</h2><p>Hosts and admins sign in here.</p><form id="lf" class="stack"><input id="un" placeholder="Username" autocomplete="username" maxlength="40"><input id="pw" type="password" placeholder="Password" autocomplete="current-password" maxlength="100"><button style="width:100%">Sign in</button></form><div class="err" id="le"></div><div id="up"></div></div>
<div class="card gcard"><h2>Get access to host your tournament</h2><p>Want your own tournament page, team registration and live results? Message us and we'll set you up.</p><a class="wa" href="https://wa.me/${WA}?text=${encodeURIComponent('Hi, I want access to host my tournament on HostYourTournament.')}" target="_blank" rel="noopener noreferrer">${WAI}Chat on WhatsApp · 0747 048 630</a></div></div>`;
$('#cf').onsubmit=async e=>{e.preventDefault();const c=$('#code').value.trim().toUpperCase();if(!c)return;$('#ce').textContent='';try{await busy(e.target.querySelector('button'),async()=>{const d=await api('/t/'+encodeURIComponent(c));tourney(c,d)})}catch(x){$('#ce').textContent=x.message}};
$('#lf').onsubmit=async e=>{e.preventDefault();$('#le').textContent='';$('#up').innerHTML='';try{const me=await busy(e.target.querySelector('button'),()=>api('/login','POST',{username:$('#un').value,password:$('#pw').value}));S.me=me;S.tab=me.role==='admin'?'hosts':'tourn';dash()}catch(x){if(x.data&&x.data.expired){$('#up').innerHTML=`<div class="upg"><b>Upgrade now, your login has expired.</b><a class="wa" href="https://wa.me/${WA}?text=${encodeURIComponent('Hi, my host login has expired. I want to renew it.')}" target="_blank" rel="noopener noreferrer">${WAI}Renew on WhatsApp</a></div>`}else $('#le').textContent=x.message}}}

/* ---------------- PUBLIC TOURNAMENT ---------------- */
function tourney(code,d){app_still();clearInterval(poll);
const draw=d=>{const free=d.slots-d.taken;
const B=d.format==='bracket',slots=B?`<div class="scroll">${wcHtml(d.bracket||skel(d),null,d.prize)}</div>`:Array.from({length:d.slots},(_,i)=>`<div class="slot ${i>=d.taken?'o':''}">${i>=d.taken?'OPEN':'—'}</div>`).join('');
const rk=d.rank&&d.rank.matches.length&&d.rank.overall.length?`<div class="card"><h2>Leaderboard</h2><p>${d.rank.matches.length} match${d.rank.matches.length===1?'':'es'} played · <a class="lnk" href="/?live=${code}" target="_blank" rel="noopener">Open live display ↗</a></p><div class="scroll"><table><tr><th>#</th><th>Team</th><th>Played</th><th>Elims</th><th>Points</th></tr>${d.rank.overall.map((r,i)=>`<tr><td><b>${i+1}</b></td><td>${esc(r.team)}</td><td>${r.played}</td><td>${r.kills}</td><td><b>${r.total}</b></td></tr>`).join('')}</table></div></div>`:'';
const res=!rk&&d.results.length?`<div class="card"><h2>Results</h2><div class="scroll"><table><tr><th>#</th><th>Team</th><th>Kills</th><th>Points</th></tr>${d.results.map(r=>`<tr><td><b>${r.placement||'-'}</b></td><td>${esc(r.team)}</td><td>${r.kills}</td><td><b>${r.points}</b></td></tr>`).join('')}</table></div></div>`:'';
const lr=d.live&&d.bracket&&d.bracket.rounds[d.live.r],lm=B&&lr&&lr.matches[d.live.m];
const lc=lm&&lm.a&&lm.b?`<div class="card lcard"><div class="eb">${lm.w?'■ FULL TIME':'● LIVE NOW'} · ${esc(lr.name.toUpperCase())}</div><div class="lsc"><span>${esc(lm.a)}</span><b>${lm.sa||0}</b><i>–</i><b>${lm.sb||0}</b><span>${esc(lm.b)}</span></div><p style="margin:10px 0 0;text-align:center"><a class="lnk" href="/?live=${code}" target="_blank" rel="noopener">Watch the live display ↗</a></p></div>`:'';
const inp=(id,ph,req)=>`<input id="${id}" maxlength="24" placeholder="${ph}" autocomplete="off" ${req?'':'data-opt="1"'}>`;
const form=d.open?(B?`<div class="card"><h2>Register to play</h2><p>${free} of ${d.slots} slots left. 1v1 knockout: enter your player name.</p><form id="rf" class="stack">${inp('tn','Your player name',1)}<button style="width:100%">Register</button></form><div class="err" id="re"></div></div>`:`<div class="card"><h2>Register your team</h2><p>${free} of ${d.slots} slots left. Your team stays anonymous to other teams.</p><form id="rf" class="stack">${inp('tn','Team name',1)}<label>Players (4)</label><div class="g2">${[1,2,3,4].map(i=>inp('p'+i,'Player '+i,1)).join('')}</div><label>Substitutes (2 required, 3rd optional)</label><div class="g2">${inp('s1','Substitute 1',1)}${inp('s2','Substitute 2',1)}${inp('s3','Substitute 3 (optional)')}</div><button style="width:100%">Register team</button></form><div class="err" id="re"></div></div>`):`<div class="card"><div class="empty">${free<=0?'All slots are taken.':'Registration is closed.'}</div></div>`;
if(app.dataset.v==='t'&&document.activeElement&&document.activeElement.closest('#rf')){const f=$('#slotbox');if(f){f.innerHTML=slots;$('#cnt').textContent=free+' / '+d.slots;}return}
app.dataset.v='t';app.innerHTML=`<div class="wrap"><div class="logo">HOST<span>YOUR</span>TOURNAMENT</div><div class="tag"><a href="#" id="bk" style="color:var(--gold);text-decoration:none">← Back</a></div>
${lc}<div class="card"><h2>${esc(d.name)}</h2><div class="chips">${d.game?`<span class="chip">🎮 ${esc(d.game)}</span>`:''}<span class="chip">🗓 ${esc(fmt(d.starts_at))}</span>${d.prize?`<span class="chip">🏆 <b>${esc(d.prize)}</b></span>`:''}</div>${d.info?`<p style="white-space:pre-wrap">${esc(d.info)}</p>`:''}<label>Available slots · <span id="cnt">${free} / ${d.slots}</span></label><div class="${B?'':'slots'}" id="slotbox">${slots}</div></div><div id="regbox">${form}</div>${rk}${res}</div>`;
$('#bk').onclick=e=>{e.preventDefault();app.dataset.v='';home()};
const rf=$('#rf');if(rf)rf.onsubmit=async e=>{e.preventDefault();$('#re').textContent='';const g=i=>$('#'+i).value.trim();
try{await busy(rf.querySelector('button'),()=>api('/t/'+code+'/register','POST',B?{team:g('tn')}:{team:g('tn'),players:[1,2,3,4].map(i=>g('p'+i)),subs:[g('s1'),g('s2'),g('s3')].filter(Boolean)}));clearInterval(poll);$('#regbox').innerHTML=`<div class="card ok"><div class="tick">✓</div><h2>You're in!</h2><p>${esc(g('tn'))} is registered. Good luck!</p></div>`;}catch(x){$('#re').textContent=x.message}}};
app.dataset.v='';draw(d);
let last=JSON.stringify(d);poll=setInterval(async()=>{try{const n=await api('/t/'+code),g=JSON.stringify(n);if(g!==last){last=g;draw(n)}}catch{}},3000)}

/* ---------------- DASHBOARD ---------------- */
let SIG='';
async function load(){const [ts,hs]=await Promise.all([api('/manage/tournaments'),S.me.role==='admin'?api('/admin/hosts'):[]]);const n=JSON.stringify([ts,hs]),ch=n!==SIG;SIG=n;S.ts=ts;S.hosts=hs;return ch}
async function dash(){app_still();app.dataset.v='';clearInterval(poll);try{await load()}catch(x){if(x.data&&x.data.expired){S.me=null;home();toast(x.message,1);return}S.me=null;return home()}
draw();if(!S.es){S.es=new EventSource('/api/stream');S.es.onmessage=async()=>{if(document.activeElement&&/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)){S.dirty=true;return}try{if(await load())draw()}catch{}}}}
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
applyEd();window.scrollTo(0,y);LV&&liveDraw()}
const tf=t=>t?new Date(t-new Date().getTimezoneOffset()*6e4).toISOString().slice(0,16):'';
function newForm(){return`<div class="card"><div class="th" data-a="newt"><h3>＋ Add tournament</h3><span class="badge y">${S.newOpen?'HIDE':'NEW'}</span></div>${S.newOpen?`<form id="nf" class="tbody stack"><div class="g2"><input name="name" placeholder="Tournament name" maxlength="60" required><input name="game" placeholder="Game" maxlength="40"></div><div class="g2"><input name="slots" type="number" min="2" max="200" placeholder="Number of slots" required><input name="starts" type="datetime-local"></div><input name="prize" placeholder="Prize (e.g. $500)" maxlength="60"><div class="bnote" id="fh" hidden></div><textarea name="info" rows="3" maxlength="800" placeholder="Rules, format, room details…"></textarea><button style="width:100%">Create &amp; generate code</button></form>`:''}</div>`}
const rName=n=>n===2?'Final':n===4?'Semi-finals':n===8?'Quarter-finals':'Round of '+n;
const bNames=n=>{let P=2;while(P<n)P*=2;const o=[];for(;P>=2;P/=2)o.push(rName(P));return o};
function mcard(m,r,i,id){const ready=m.a&&m.b&&m.a!=='BYE'&&m.b!=='BYE';return`<div class="bm">${['a','b'].map(k=>{const nm=m[k],win=m.w===k;return`<div class="bt ${win?'w':''} ${m.w&&!win?'l':''} ${nm==='BYE'?'by':nm==='Open slot'?'op':nm==='Registered'?'rg':''}"><span>${nm?esc(nm):'TBD'}</span>${id&&ready&&!m.w?`<input type="number" min="0" data-bs="${k}" placeholder="0">`:`<b>${m.w&&ready?m['s'+k]:''}</b>`}${id&&ready&&(!m.w||win)?`<button class="sm ${win?'sec':'gold'}" data-a="win" data-id="${id}" data-r="${r}" data-m="${i}" data-w="${win?'':k}">${win?'↺':'✓'}</button>`:''}</div>`}).join('')}</div>`}
function bracketHtml(b,id){return`<div class="bk">${b.rounds.map((rd,r)=>`<div class="bcol"><div class="bh">${esc(rd.name)}</div><div class="bms">${rd.matches.map((m,i)=>mcard(m,r,i,id)).join('')}</div></div>`).join('')}</div>`}
/* World Cup layout: two halves meet at the final in the centre */
function wcHtml(b,id,prize){const R=b.rounds.length;if(!R)return bracketHtml(b,id);
const col=(r,sd)=>{const rd=b.rounds[r],h=rd.matches.length/2;return`<div class="bcol"><div class="bh">${esc(rd.name)}</div><div class="bms">${rd.matches.map((m,i)=>[m,i]).filter(([m,i])=>sd?i>=h:i<h).map(([m,i])=>mcard(m,r,i,id)).join('')}</div></div>`};
const L=[],Rt=[];for(let r=0;r<R-1;r++){L.push(col(r,0));Rt.unshift(col(r,1))}
return`<div class="bk wc s${R}${R>=4?' dense':''}">${L.join('')}<div class="bcol fin"><div class="bh">Final</div><div class="bms">${mcard(b.rounds[R-1].matches[0],R-1,0,id)}<div class="trophy">🏆${prize?`<small>PRIZE POOL</small><b>${esc(prize)}</b>`:''}</div></div></div>${Rt.join('')}</div>`}
function skel(d){let P=2;while(P<d.slots)P*=2;const n=[];for(let s=0;s<P;s++)n.push(s<d.taken?((d.names&&d.names[s])||'Registered'):s<d.slots?'Open slot':'BYE');
const rounds=[{name:rName(P),matches:Array.from({length:P/2},(_,i)=>({a:n[2*i],b:n[2*i+1],sa:0,sb:0,w:null}))}];
for(let k=P/2;k>=2;k/=2)rounds.push({name:rName(k),matches:Array.from({length:k/2},()=>({a:null,b:null,sa:0,sb:0,w:null}))});return{rounds}}
const tOf=id=>S.ts.find(x=>String(x.id)===String(id));
const fp=n=>Math.round(n*100)/100;
const ptsOf=(sc,pl,k)=>fp((pl>0?(sc.placement[pl-1]||0):0)+k*sc.kill);
const ord=n=>n+(n%100>=11&&n%100<=13?'th':({1:'st',2:'nd',3:'rd'}[n%10]||'th'));
/* values typed into editors survive background refreshes until saved */
function applyEd(){document.querySelectorAll('[data-e]').forEach(el=>{const k=el.dataset.e;if(k in S.ed)el.value=S.ed[k]});document.querySelectorAll('[data-pp]').forEach(el=>el.dataset.prev=el.value);document.querySelectorAll('.mres tr[data-tid]').forEach(recalc)}
function clrEd(p){Object.keys(S.ed).forEach(k=>k.startsWith(p)&&delete S.ed[k])}
function recalc(tr){const tb=tr.closest('.mres'),t=tb&&tOf(tb.dataset.t),pt=tr.querySelector('.pt');if(!t||!pt)return;const v=tr.querySelectorAll('input');pt.textContent=ptsOf(t.scoring,+v[0].value||0,+v[1].value||0)}

function regForm(t,B){const id=t.id,ea=n=>`data-e="rg:${id}:${n}"`;
return`<form class="rgf stack" data-id="${id}"><h4 style="margin:0">${B?'Register a player':'Register a team'}</h4>${B?`<div class="row"><input name="team" ${ea('team')} maxlength="24" placeholder="Player name" autocomplete="off"><button class="sm gold">＋ Register</button></div>`:`<input name="team" ${ea('team')} maxlength="24" placeholder="Team name" autocomplete="off"><div class="g2">${[1,2,3,4].map(i=>`<input name="p${i}" ${ea('p'+i)} maxlength="24" placeholder="Player ${i}" autocomplete="off">`).join('')}</div><div class="g2"><input name="s1" ${ea('s1')} maxlength="24" placeholder="Substitute 1" autocomplete="off"><input name="s2" ${ea('s2')} maxlength="24" placeholder="Substitute 2" autocomplete="off"><input name="s3" ${ea('s3')} maxlength="24" placeholder="Substitute 3 (optional)" autocomplete="off"></div><button class="sm gold" style="width:100%">＋ Register team</button>`}${t.status==='open'?'':'<small style="color:var(--muted)">Registration is closed for players. You can still add entries as host or admin.</small>'}</form>`}

function pairEdit(t){const r=S.pr[t.id]||0,tabs=`<div class="acts" style="margin-bottom:12px">${t.bracket.rounds.map((x,i)=>`<button class="sm ${i===r?'gold':'sec'}" data-a="prnd" data-id="${t.id}" data-r="${i}">${esc(x.name)}</button>`).join('')}</div>`;
if(r){const id=t.id,rs=t.bracket.rounds,pv=rs[r-1].matches,locked=rs.slice(r).some(x=>x.matches.some(m=>m.w&&m.a!=='BYE'&&m.b!=='BYE'));
const opts=v=>pv.map((m,j)=>`<option value="${j}" ${j===v?'selected':''}>${esc(m.w?m[m.w]:'Winner of '+rs[r-1].name+' match '+(j+1))}</option>`).join(''),
sel=(i,s,k)=>`<select data-pp="1" data-prev="${k}" data-e="pp:${id}:${i}:${s}" ${locked?'disabled':''}>${opts(k)}</select>`;
return`<h4>Edit pairings · ${esc(rs[r].name)}</h4>${tabs}<p style="color:var(--muted);font-size:13px;margin:0 0 12px">${locked?'This round already has results. Undo them in Live match to change the pairings.':'Pick who plays who. Choosing a player who is already placed swaps the two.'}</p>${rs[r].matches.map((m,i)=>`<div class="pairrow"><span class="pn">${i+1}</span>${sel(i,'a',2*i)}<span class="vs">VS</span>${sel(i,'b',2*i+1)}</div>`).join('')}<div class="acts" style="margin-top:14px">${locked?'':`<button class="sm gold" data-a="pesave" data-id="${id}">Save pairings</button>`}<button class="sm sec" data-a="pecancel" data-id="${id}">Cancel</button></div>`}
const id=t.id,b=t.bracket,names=t.teams.map(x=>x.name),used=new Set(b.rounds[0].matches.flatMap(m=>[m.a,m.b])),miss=names.filter(x=>!used.has(x)),
opts=v=>['BYE',...names].map(x=>`<option value="${esc(x)}" ${x===v?'selected':''}>${esc(x)}</option>`).join('');
return`<h4>Edit pairings · ${esc(b.rounds[0].name)}</h4>${tabs}<p style="color:var(--muted);font-size:13px;margin:0 0 12px">Pick who plays who. Choosing a player who is already placed swaps the two. A BYE gives the other player a free pass. Saving resets the later rounds.</p>${miss.length?`<div class="bnote" style="margin-bottom:12px">Not placed yet: ${miss.map(esc).join(', ')}. Swap them into a match or replace a BYE.</div>`:''}${b.rounds[0].matches.map((m,i)=>`<div class="pairrow"><span class="pn">${i+1}</span><select data-pp="1" data-prev="${esc(m.a)}" data-e="pp:${id}:${i}:a">${opts(m.a)}</select><span class="vs">VS</span><select data-pp="1" data-prev="${esc(m.b)}" data-e="pp:${id}:${i}:b">${opts(m.b)}</select></div>`).join('')}<div class="acts" style="margin-top:14px"><button class="sm gold" data-a="pesave" data-id="${id}">Save pairings</button><button class="sm sec" data-a="pecancel" data-id="${id}">Cancel</button></div>`}
function bracketPanel(t){const b=t.bracket;if(b&&S.pe[t.id])return pairEdit(t);return`<h4>Knockout bracket · ${t.slots} players</h4><div class="acts"><button class="sm gold" data-a="draw" data-id="${t.id}" data-has="${b?1:0}">${b?'Redraw bracket':'Draw bracket'}</button>${b?`<button class="sm sec" data-a="pedit" data-id="${t.id}">✎ Edit pairings</button><button class="sm sec" data-a="bpub" data-id="${t.id}" data-v="${b.pub?0:1}">${b.pub?'Hide from players':'Show to players'}</button>`:''}</div>${b?`<div class="scroll">${wcHtml(b,t.id,t.prize)}</div>`:'<div class="empty">Draw the bracket once your players have registered.</div>'}`}

/* TDM: pick a match, enter the score, go live */
function matchPanel(t){const id=t.id,b=t.bracket;
if(t.status==='open')return`<div class="bnote">Registration is still open. Close it to start scoring matches.</div><div class="acts" style="margin-top:12px"><button class="sm gold" data-a="status" data-id="${id}" data-v="closed">Close registration</button></div>`;
if(!b)return`<div class="bnote">Registration is closed. Draw the bracket in the Bracket tab to create the matches.</div>`;
const L=[];b.rounds.forEach((rd,r)=>rd.matches.forEach((m,i)=>{if(m.a&&m.b&&m.a!=='BYE'&&m.b!=='BYE')L.push({r,i,m,rd})}));
if(!L.length)return'<div class="empty">No matches are ready yet. Finish the earlier rounds first.</div>';
const lv=t.live,key=S.sel[id],isL=x=>lv&&lv.r===x.r&&lv.m===x.i;
const cur=L.find(x=>x.r+'-'+x.i===key)||L.find(isL)||L.find(x=>!x.m.w)||L[L.length-1],{r,i,m}=cur,k=r+'-'+i,done=!!m.w,dis=done?'disabled':'';
const ref=`data-id="${id}" data-r="${r}" data-m="${i}"`;
const side=x=>`<div class="sbt ${done&&m.w===x?'win':''}"><b>${esc(m[x])}</b><div class="sbn"><button class="sm sec" data-a="sbump" ${ref} data-s="${x}" data-d="-1" ${dis}>−</button><input type="number" min="0" max="999" data-e="ms:${id}:${k}:${x}" value="${m['s'+x]||0}" ${dis}><button class="sm gold" data-a="sbump" ${ref} data-s="${x}" data-d="1" ${dis}>＋1</button></div></div>`;
return`<h4>Live match control</h4><select data-a="ssel" data-id="${id}">${L.map(x=>`<option value="${x.r}-${x.i}" ${x===cur?'selected':''}>${esc(x.rd.name)} · Match ${x.i+1}: ${esc(x.m.a)} vs ${esc(x.m.b)}${isL(x)?'  ● LIVE':''}${x.m.w?'  ✓':''}</option>`).join('')}</select><div class="sbc">${side('a')}<div class="vs">VS</div>${side('b')}</div><div class="acts">${done?`<span class="badge y">FINISHED · ${esc(m.w==='a'?m.a:m.b)} advances</span><button class="sm sec" data-a="sundo" ${ref}>↺ Undo result</button>`:`<button class="sm sec" data-a="supd" ${ref}>Update score</button><button class="sm gold" data-a="sgo" ${ref}>● Go live</button><button class="sm gold" data-a="sfin" ${ref}>✓ Finish match</button>`}${isL(cur)?'<span class="badge">ON DISPLAY</span>':''}${lv?`<button class="sm sec" data-a="sstop" data-id="${id}">Show bracket on display</button>`:''}</div><small style="color:var(--muted)">Go live puts this match on the display. − and ＋1 change the live score instantly. Finish match picks the winner by score and moves them to the next round.</small>`}

/* normal tournaments: scoring rules */
function scorePanel(t){const id=t.id,sc=t.scoring,N=S.scN[id]??sc.placement.length;
return`<h4>Scoring rules</h4><p style="color:var(--muted);font-size:13px;margin:0 0 12px">Match points = placement points + eliminations × points per elimination. Applies to every match.</p><div class="g2"><div><label>Points per elimination</label><input type="number" min="0" step="0.1" data-e="sc:${id}:kill" value="${sc.kill}"></div></div><label style="margin-top:14px">Placement points</label><div class="pgrid">${Array.from({length:N},(_,i)=>`<div><label>${ord(i+1)}</label><input type="number" min="0" step="0.1" data-e="sc:${id}:p${i}" value="${sc.placement[i]??0}"></div>`).join('')}</div><div class="acts" style="margin-top:14px"><button class="sm gold" data-a="scsave" data-id="${id}">Save scoring</button><button class="sm sec" data-a="scadd" data-id="${id}">＋ Add place</button><button class="sm sec" data-a="scdel" data-id="${id}">− Remove last</button></div>`}

/* normal tournaments: create matches, enter placement + eliminations */
function matchesPanel(t){const id=t.id,ms=t.matches,cur=ms.find(m=>m.id===S.msel[id])||ms[ms.length-1];
const create=`<form class="mkf stack" data-id="${id}"><h4 style="margin:0">Create match</h4><div class="g2"><input name="label" data-e="mk:${id}:label" maxlength="30" placeholder="Match ${ms.length+1}"><input name="map" data-e="mk:${id}:map" maxlength="30" placeholder="Map (optional)"></div><div class="row"><input name="day" type="number" min="1" max="99" data-e="mk:${id}:day" placeholder="Day (default 1)"><button class="sm gold">＋ Create match</button></div></form>`;
if(!ms.length)return create+'<div class="empty">Create your first match, then enter each team’s placement and eliminations.</div>';
if(!t.teams.length)return create+'<div class="empty">Register teams first.</div>';
const rows=t.teams.map(x=>{const r=(cur.results||{})[x.id]||{},ea=k=>`data-e="mr:${id}:${cur.id}:${x.id}:${k}"`;return`<tr data-tid="${x.id}"><td><b>${esc(x.name)}</b></td><td><input type="number" min="0" max="200" ${ea('p')} value="${r.place||''}" placeholder="—"></td><td><input type="number" min="0" max="999" ${ea('k')} value="${r.kills||''}" placeholder="0"></td><td><b class="pt">${ptsOf(t.scoring,r.place||0,r.kills||0)}</b></td></tr>`}).join('');
return create+`<h4>Enter results</h4><select data-a="msel" data-id="${id}">${ms.map(m=>`<option value="${m.id}" ${m.id===cur.id?'selected':''}>${esc(m.label)} · Day ${m.day}${m.map?' · '+esc(m.map):''}</option>`).join('')}</select><div class="scroll" style="margin-top:10px"><table class="mres" data-t="${id}" data-mt="${cur.id}"><tr><th>Team</th><th>Placement</th><th>Elims</th><th>Points</th></tr>${rows}</table></div><div class="acts" style="margin-top:12px"><button class="sm gold" data-a="mrsave" data-id="${id}" data-m="${cur.id}">Save match results</button><button class="sm dng" data-a="mdel" data-id="${id}" data-m="${cur.id}">Delete match</button></div>`}

/* normal tournaments: choose what the live display shows */
function livePanel(t){const id=t.id,lv=t.live||{view:'overall'},ms=t.matches,vw=lv.view||'overall',mm=lv.match||(ms.length?ms[ms.length-1].id:''),sel=(a,b)=>a===b?'selected':'';
return`<h4>Live display</h4><p style="color:var(--muted);font-size:13px;margin:0 0 12px">Choose what the audience sees, then push it. Everyone with the display link follows your choice.</p><div class="g2"><div><label>View</label><select data-e="lv:${id}:view"><option value="overall" ${sel(vw,'overall')}>Overall leaderboard</option><option value="match" ${sel(vw,'match')}>Selected match results</option><option value="slots" ${sel(vw,'slots')}>Team slots</option></select></div><div><label>Match (for match view)</label><select data-e="lv:${id}:match">${ms.length?ms.map(m=>`<option value="${m.id}" ${sel(m.id,mm)}>${esc(m.label)} · Day ${m.day}</option>`).join(''):'<option value="">No matches yet</option>'}</select></div></div><div class="acts" style="margin-top:14px"><button class="sm gold" data-a="lvpush" data-id="${id}">Push to display</button><button class="sm sec" data-a="live" data-id="${id}">↗ Open live display</button><button class="sm sec" data-a="dlink" data-v="${esc(t.code)}">Copy display link</button></div>${t.results.length&&!ms.length?`<div class="acts"><button class="sm sec" data-a="clrres" data-id="${id}">Clear old manual results</button></div>`:''}`}

function tCard(t,a){const o=S.open[t.id],id=t.id,n=t.teams.length,pc=Math.min(100,n/t.slots*100),B=t.format==='bracket';
const sub=S.sub[id]||(B?'players':'teams');
const st=t.suspended?'<span class="badge r">SUSPENDED</span>':t.status==='open'?'<span class="badge">OPEN</span>':'<span class="badge y">CLOSED</span>';
const tbl=`<div class="scroll"><table><tr><th>#</th><th>${B?'Player':'Team'}</th>${B?'':'<th>Players</th><th>Subs</th>'}<th>Registered</th><th></th></tr>${t.teams.map((x,i)=>`<tr><td>${i+1}</td><td><b>${esc(x.name)}</b></td>${B?'':`<td><small>${x.players.map(esc).join(', ')}</small></td><td><small>${x.subs.map(esc).join(', ')}</small></td>`}<td><small>${esc(fmt(x.created_at))}</small></td><td><button class="sm dng" data-a="delteam" data-id="${x.id}" data-n="${esc(x.name)}">Remove</button></td></tr>`).join('')}</table></div>`;
const roster=regForm(t,B)+`<h4>Registered ${B?'players':'teams'}</h4>`+(n?tbl:`<div class="empty">No ${B?'players':'teams'} yet. Share the code above.</div>`);
const panel=B?(sub==='bracket'?bracketPanel(t):sub==='match'?matchPanel(t):roster):(sub==='scoring'?scorePanel(t):sub==='matches'?matchesPanel(t):sub==='live'?livePanel(t):roster);
const tabs=(B?[['players','Players'],['bracket','Bracket'],['match','Live match']]:[['teams','Teams'],['scoring','Scoring'],['matches','Matches'],['live','Live display']]).map(([k,l])=>`<button class="sm ${sub===k?'gold':'sec'}" data-a="sub" data-id="${id}" data-k="${k}">${l}</button>`).join('');
return`<div class="card tc ${t.suspended?'sus':''}"><div class="th" data-a="tog" data-id="${id}"><div><h3>${esc(t.name)} ${st}${B?' <span class="badge y">TDM</span>':''}</h3><small>${esc(t.game||'—')} · ${esc(fmt(t.starts_at))}${a?' · by '+esc(t.owner):''}</small></div><div class="code" data-a="copy" data-v="${esc(t.code)}" title="Tap to copy">${esc(t.code)}</div></div><div class="bar"><i class="w" style="width:${pc}%"></i></div><small style="color:var(--muted)">${n} / ${t.slots} ${B?'players':'teams'} registered</small>
${o?`<div class="tbody"><div class="acts"><button class="sm gold" data-a="live" data-id="${id}">↗ Live display</button><button class="sm sec" data-a="dlink" data-v="${esc(t.code)}">Copy display link</button><button class="sm sec" data-a="status" data-id="${id}" data-v="${t.status==='open'?'closed':'open'}">${t.status==='open'?'Close registration':'Reopen registration'}</button>${a?`<button class="sm sec" data-a="susp" data-id="${id}" data-v="${t.suspended?0:1}">${t.suspended?'Unsuspend':'Suspend'}</button>`:''}<button class="sm dng" data-a="delt" data-id="${id}">Delete tournament</button></div><div class="acts subt">${tabs}</div>${panel}</div>`:''}</div>`}
/* ---------------- LIVE DISPLAY (fullscreen broadcast) ---------------- */
let LV=null,PD=null,LK='',PR={},LS={};
const pad=n=>String(n).padStart(2,'0');
/* live display only: drop rounds once every match in them is decided (the final always stays) */
function trimB(b){let s=0;while(s<b.rounds.length-1&&b.rounds[s].matches.every(m=>m.w))s++;return{...b,rounds:b.rounds.slice(s)}}
function liveFit(){const el=$('#live')&&$('#lin'),h=$('#live');if(!el||!h)return;el.style.transform='none';
/* a wide bracket is shrunk to the width of its frame first, so every round is visible */
const bk=el.querySelector('.bk'),bx=el.querySelector('.lbox');if(bk&&bx){bk.style.zoom='';const cs=getComputedStyle(bx),av=bx.clientWidth-parseFloat(cs.paddingLeft)-parseFloat(cs.paddingRight),nw=bk.scrollWidth;if(nw>av)bk.style.zoom=(av/nw).toFixed(4)}
const w=h.clientWidth,H=h.clientHeight,cw=el.scrollWidth,ch=el.scrollHeight,k=Math.min(1,w/Math.max(cw,1),H/Math.max(ch,1));el.style.transform=`translate(${Math.max(0,(w-cw*k)/2)}px,${Math.max(0,(H-ch*k)/2)}px) scale(${k})`}
function liveOpen(get,pub){LV=get;LK='';PR={};LS={};let el=$('#live');if(!el){el=document.createElement('div');el.id='live';document.body.append(el)}
el.className='lv';el.innerHTML=`${pub?'':'<button class="lx" data-a="lclose" title="Exit display">×</button>'}<button class="lx lf" data-a="lfs" title="Fullscreen">⛶</button><div class="lin" id="lin"></div>`;
el.onclick=e=>{const b=e.target.closest('[data-a]');if(!b)return;if(b.dataset.a==='lclose'){el.remove();LV=null}else if(!document.fullscreenElement)el.requestFullscreen&&el.requestFullscreen();else document.exitFullscreen&&document.exitFullscreen()};liveDraw(true)}
/* TDM match centre: big scoreboard for one bracket match */
function matchCenter(b,lv,t){const rd=b.rounds[lv.r],m=rd.matches[lv.m],sa=m.sa||0,sb=m.sb||0,done=!!m.w,fin=lv.r===b.rounds.length-1,lead=sa>sb?'a':sb>sa?'b':'';
const key=lv.r+'-'+lv.m,hit=LS.key===key?{a:LS.sa!==sa,b:LS.sb!==sb}:{};LS={key,sa,sb};
const side=k=>{const w=done&&m.w===k;return`<div class="mt ${k} ${lead===k&&!done?'lead':''} ${w?'lead win':''} ${done&&!w?'out':''} ${hit[k]?'hit':''}"><div class="mtn">${esc(m[k])}</div><div class="mts ${hit[k]?'pop':''}">${k==='a'?sa:sb}</div><div class="mtb">${done?(w?(fin?'🏆 CHAMPION':'WINNER · ADVANCES'):'ELIMINATED'):lead===k?'LEADING':lead?'&nbsp;':'LEVEL'}</div></div>`};
const diff=Math.abs(sa-sb),path=b.rounds.map((r,i)=>`<span class="${i===lv.r?'on':i<lv.r?'dn':''}">${esc(r.name)}</span>`).join('');
const others=rd.matches.map((x,i)=>[x,i]).filter(([x,i])=>i!==lv.m&&x.a&&x.b).map(([x])=>`<div class="mk"><span>${esc(x.a)}</span><b>${x.a==='BYE'||x.b==='BYE'?'BYE':(x.w||x.sa||x.sb)?(x.sa||0)+' – '+(x.sb||0):'vs'}</b><span>${esc(x.b)}</span></div>`).join('');
return{done,stage:(fin?'GRAND FINAL':rd.name.toUpperCase()+' · MATCH '+(lv.m+1)),html:`<div class="mc">${side('a')}<div class="mvs"><b>VS</b><small>${done?'FULL TIME':diff?'+'+diff+' LEAD':'ALL SQUARE'}</small></div>${side('b')}</div><div class="mpath">${path}</div>${others?`<div class="mlab">OTHER MATCHES · ${esc(rd.name.toUpperCase())}</div><div class="mtick">${others}</div>`:''}`}}
function liveDraw(force){const t=LV&&LV();if(!t||!$('#lin'))return;const sig=JSON.stringify(t);if(sig===LK&&!force)return;LK=sig;
const B=t.format==='bracket',b=t.bracket,lv=t.live,empty=m=>`<div class="empty">${m}</div>`;let stage='LIVE',count='',body='',tag='● LIVE',sub=B?'KNOCKOUT BRACKET':'OFFICIAL STANDINGS';
if(B){count=t.slots+' PLAYERS';const mm=b&&lv&&lv.r!=null&&b.rounds[lv.r]&&b.rounds[lv.r].matches[lv.m];
if(mm&&mm.a&&mm.b){const c=matchCenter(b,lv,t);stage=c.stage;body=c.html;sub='LIVE MATCH CENTER';if(c.done)tag='■ FULL TIME'}
else if(b){const cur=b.rounds.find(r=>r.matches.some(m=>!m.w&&m.a&&m.b&&m.a!=='BYE'&&m.b!=='BYE')),f=b.rounds[b.rounds.length-1].matches[0];stage=f.w?'CHAMPION · '+(f.w==='a'?f.a:f.b):(cur?cur.name:'KNOCKOUT');body=wcHtml(trimB(b),null,t.prize)}
else{stage='REGISTRATION OPEN';body=wcHtml(skel({slots:t.slots,taken:t.taken??(t.teams?t.teams.length:0),names:t.slotTeams||(t.teams||[]).map(x=>x.name)}),null,t.prize)}}
else{const R=t.rank||{overall:[],matches:[]},vw=(lv&&lv.view)||'overall',head=h=>`<thead><tr>${h.map(x=>`<th>${x}</th>`).join('')}</tr></thead>`;
if(vw==='slots'){const nm=t.slotTeams||(t.teams||[]).map(x=>x.name);stage='TEAM SLOTS';count=nm.length+' / '+t.slots+' TEAMS';sub='TEAM SLOTS';body=nm.length?`<div class="lslots">${nm.map((n,i)=>`<div class="ls"><b>${pad(i+1)}</b><span>${esc(n)}</span></div>`).join('')}</div>`:empty('No teams registered yet.')}
else if(vw==='match'&&R.matches.length){const m=R.matches.find(x=>x.id===(lv&&lv.match))||R.matches[R.matches.length-1];stage=(m.label+(m.day?' · DAY '+m.day:'')+(m.map?' · '+m.map:'')).toUpperCase();count=m.rows.length+' TEAMS';sub='MATCH RESULTS';
body=m.rows.length?`<table>${head(['Rank','Team','Place','Elims','Place pts','Points'])}<tbody>${m.rows.map((r,i)=>`<tr><td class="lr">${pad(i+1)}</td><td class="lt">${esc(r.team)}${r.place===1?' <i class="wtag">WINNER</i>':''}</td><td>${r.place||'—'}</td><td>${r.kills}</td><td>${r.pp}</td><td class="lp">${r.pts}</td></tr>`).join('')}</tbody></table>`:empty('No results entered for this match yet.')}
else if(R.overall.length){const ord=R.overall.map(x=>x.team),ck=ord.join('|');if(PR.ck!==ck){PR.prev=PR.cur||null;PR.cur=Object.fromEntries(ord.map((n,i)=>[n,i]));PR.ck=ck}
const mv=n=>{if(!PR.prev||PR.prev[n]==null)return'';const d=PR.prev[n]-PR.cur[n];return d>0?`<i class="mvu">▲${d}</i>`:d<0?`<i class="mvd">▼${-d}</i>`:''};
stage='OVERALL STANDINGS · '+R.matches.length+' MATCH'+(R.matches.length===1?'':'ES');count=R.overall.length+' TEAMS';
body=`<table>${head(['Rank','Team','Played','Wins','Elims','Place pts','Total'])}<tbody>${R.overall.map((r,i)=>`<tr><td class="lr">${pad(i+1)}${mv(r.team)}</td><td class="lt">${esc(r.team)}</td><td>${r.played}</td><td>${r.wins}</td><td>${r.kills}</td><td>${r.pp}</td><td class="lp">${r.total}</td></tr>`).join('')}</tbody></table>`}
else if(t.results&&t.results.length){stage='OFFICIAL RESULTS';count=t.results.length+' TEAMS';body=`<table>${head(['Rank','Team','Kills','Points'])}<tbody>${t.results.map((r,i)=>`<tr><td class="lr">${pad(i+1)}</td><td class="lt">${esc(r.team)}</td><td>${r.kills}</td><td class="lp">${r.points}</td></tr>`).join('')}</tbody></table>`}
else{stage='STANDINGS';count=(t.taken??(t.teams?t.teams.length:0))+' TEAMS';body=empty('Standings will appear once matches are played.')}}
$('#lin').innerHTML=`<div class="ltop"><div class="lbrand">HOST<span>YOUR</span>TOURNAMENT</div><div class="llive">${tag}</div></div><div class="lhero"><div class="eb">${esc((t.game||'OFFICIAL TOURNAMENT').toUpperCase())}</div><h1>${esc(t.name)}</h1><p>${sub}</p></div><div class="lbar"><span>${esc(stage.toUpperCase())}</span><span>${count}</span></div><div class="lbox">${body}</div><div class="lfoot"><span>${esc(fmt(t.starts_at).toUpperCase())}</span><span>POWERED BY HOSTYOURTOURNAMENT</span></div>`;
requestAnimationFrame(()=>requestAnimationFrame(liveFit))}
window.addEventListener('resize',liveFit);
function hostsView(now){return`<div class="card"><h2>Add a host login</h2><p>Create credentials and choose how long they stay valid.</p><form id="hf" class="stack"><div class="g2"><input name="u" placeholder="Username" maxlength="30" autocomplete="off" required><input name="p" placeholder="Password (6+ chars)" maxlength="100" autocomplete="off" required></div><div class="row"><select name="d"><option value="7">Valid 7 days</option><option value="30" selected>Valid 30 days</option><option value="90">Valid 90 days</option><option value="365">Valid 1 year</option></select><button>Create login</button></div></form></div>
${S.hosts.length?S.hosts.map(h=>{const ex=h.expires_at<now,left=Math.ceil((h.expires_at-now)/864e5);return`<div class="card"><div class="th" style="cursor:default"><div><h3>${esc(h.username)} ${h.suspended?'<span class="badge r">SUSPENDED</span>':ex?'<span class="badge r">EXPIRED</span>':'<span class="badge">ACTIVE</span>'}</h3><small>${ex?'Expired '+esc(fmt(h.expires_at)):left+' day'+(left===1?'':'s')+' left · until '+esc(fmt(h.expires_at))} · ${h.tournaments} tournament${h.tournaments===1?'':'s'}</small></div></div><div class="acts" style="margin:14px 0 0"><select data-days="${h.id}" style="width:auto"><option value="7">7 days</option><option value="30" selected>30 days</option><option value="90">90 days</option><option value="365">1 year</option></select><button class="sm gold" data-a="renew" data-id="${h.id}">${ex?'Renew':'Extend'}</button>${ex?'':`<button class="sm sec" data-a="hsusp" data-id="${h.id}" data-v="${h.suspended?0:1}">${h.suspended?'Unsuspend':'Suspend'}</button>`}<button class="sm dng" data-a="hdel" data-id="${h.id}" data-n="${esc(h.username)}">Delete permanently</button></div></div>`}).join(''):'<div class="card empty">No hosts yet. Create the first login above.</div>'}`}

/* ---------------- actions ---------------- */
const run=async(b,f,ok)=>{try{await busy(b,f);ok&&toast(ok);if(await load())draw()}catch(x){toast(x.message,1)}};
document.addEventListener('focusout',()=>setTimeout(async()=>{if(S.dirty&&S.me&&!/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)){S.dirty=false;try{if(await load())draw()}catch{}}},150));
const sget=(id,d)=>{const g=k=>document.querySelector(`[data-e="ms:${id}:${d.r}-${d.m}:${k}"]`);return[+g('a').value||0,+g('b').value||0]};
const sapi=(id,d,sa,sb)=>api('/manage/tournaments/'+id+'/bracket/score','POST',{r:+d.r,m:+d.m,sa,sb}).then(()=>clrEd('ms:'+id+':'+d.r+'-'+d.m));
app.addEventListener('click',async e=>{const b=e.target.closest('[data-a]');if(!b)return;const d=b.dataset,id=d.id;
const M={
pedit:()=>{S.pe[id]=true;S.pr[id]=0;draw()},
prnd:()=>{S.pr[id]=+d.r;clrEd('pp:'+id+':');draw()},
pecancel:()=>{S.pe[id]=false;clrEd('pp:'+id+':');draw()},
pesave:async()=>{const T=tOf(id),sel=[...document.querySelectorAll(`[data-e^="pp:${id}:"]`)].map(x=>x.value),pairs=[];const r=S.pr[id]||0;if(r){run(b,()=>api('/manage/tournaments/'+id+'/bracket/pairings','POST',{r,order:sel.map(Number)}).then(()=>{S.pe[id]=false;clrEd('pp:'+id+':')}),'Pairings saved');return}
for(let i=0;i<sel.length;i+=2)pairs.push([sel[i],sel[i+1]]);
const real=sel.filter(x=>x!=='BYE');if(new Set(real).size!==real.length)return toast('A player is placed twice',1);
const played=T.bracket.rounds.some(rd=>rd.matches.some(m=>m.w&&m.a!=='BYE'&&m.b!=='BYE'));if(played&&!await ask('Changing pairings resets all match results.','Save pairings'))return;
run(b,()=>api('/manage/tournaments/'+id+'/bracket/pairings','POST',{pairs}).then(()=>{S.pe[id]=false;clrEd('pp:'+id+':')}),'Pairings saved')},
sub:()=>{S.sub[id]=d.k;draw()},
scadd:()=>{const T=tOf(id);S.scN[id]=Math.min(30,(S.scN[id]??T.scoring.placement.length)+1);draw()},
scdel:()=>{const T=tOf(id);S.scN[id]=Math.max(1,(S.scN[id]??T.scoring.placement.length)-1);draw()},
scsave:()=>{const T=tOf(id),N=S.scN[id]??T.scoring.placement.length,g=k=>document.querySelector(`[data-e="sc:${id}:${k}"]`);const pl=Array.from({length:N},(_,i)=>+g('p'+i).value||0);
run(b,()=>api('/manage/tournaments/'+id+'/scoring','PUT',{kill:+g('kill').value||0,placement:pl}).then(()=>{clrEd('sc:'+id+':');delete S.scN[id]}),'Scoring saved')},
mrsave:()=>{const res={};document.querySelectorAll(`.mres[data-mt="${d.m}"] tr[data-tid]`).forEach(tr=>{const v=tr.querySelectorAll('input');res[tr.dataset.tid]={place:+v[0].value||0,kills:+v[1].value||0}});
run(b,()=>api('/manage/tournaments/'+id+'/matches/'+d.m,'PUT',{results:res}).then(()=>clrEd('mr:'+id+':'+d.m+':')),'Match results saved')},
mdel:async()=>{if(await ask('Delete this match and its results?','Delete'))run(b,()=>api('/manage/tournaments/'+id+'/matches/'+d.m,'DELETE').then(()=>{clrEd('mr:'+id+':'+d.m+':');delete S.msel[id]}),'Match deleted')},
lvpush:()=>{const g=k=>document.querySelector(`[data-e="lv:${id}:${k}"]`);run(b,()=>api('/manage/tournaments/'+id+'/live','PUT',{view:g('view').value,match:g('match').value||null}).then(()=>clrEd('lv:'+id+':')),'Display updated')},
sbump:()=>{const [sa,sb]=sget(id,d);run(b,()=>sapi(id,d,d.s==='a'?Math.max(0,sa+ +d.d):sa,d.s==='b'?Math.max(0,sb+ +d.d):sb))},
supd:()=>{const [sa,sb]=sget(id,d);run(b,()=>sapi(id,d,sa,sb),'Score updated')},
sgo:async()=>{const [sa,sb]=sget(id,d);try{await busy(b,async()=>{await sapi(id,d,sa,sb);await api('/manage/tournaments/'+id+'/live','PUT',{r:+d.r,m:+d.m})});if(await load())draw();liveOpen(()=>tOf(id));toast('Match is live on the display')}catch(x){toast(x.message,1)}},
sfin:()=>{const [sa,sb]=sget(id,d);if(sa===sb)return toast('Scores are tied. A knockout match needs a winner.',1);
run(b,()=>api('/manage/tournaments/'+id+'/bracket/match','POST',{r:+d.r,m:+d.m,winner:sa>sb?'a':'b',sa,sb}).then(()=>clrEd('ms:'+id+':'+d.r+'-'+d.m)),'Match finished')},
sundo:()=>run(b,()=>api('/manage/tournaments/'+id+'/bracket/match','POST',{r:+d.r,m:+d.m,winner:null}),'Result undone'),
sstop:()=>run(b,()=>api('/manage/tournaments/'+id+'/live','PUT',{r:null}),'Display switched back to the bracket'),
out:async()=>{await api('/logout','POST').catch(()=>{});S.me=null;home()},
live:()=>liveOpen(()=>S.ts.find(x=>String(x.id)===id)),
dlink:async()=>{const u=location.origin+'/?live='+d.v;try{await navigator.clipboard.writeText(u);toast('Display link copied')}catch{toast(u)}},
draw:async()=>{if(d.has==='1'&&!await ask('Redraw the bracket? Current match results will be lost.','Redraw'))return;run(b,()=>api('/manage/tournaments/'+id+'/bracket','POST',{action:'draw'}),'Bracket drawn')},
bpub:()=>run(b,()=>api('/manage/tournaments/'+id+'/bracket','POST',{action:'pub',pub:d.v==='1'}),d.v==='1'?'Bracket visible to players':'Bracket hidden'),
win:()=>{const sc={a:0,b:0};b.closest('.bm').querySelectorAll('[data-bs]').forEach(x=>sc[x.dataset.bs]=+x.value||0);run(b,()=>api('/manage/tournaments/'+id+'/bracket/match','POST',{r:+d.r,m:+d.m,winner:d.w||null,sa:sc.a,sb:sc.b}))},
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
app.addEventListener('submit',async e=>{const f=e.target;
if(f.classList.contains('rgf')){e.preventDefault();const v=Object.fromEntries(new FormData(f)),id=f.dataset.id,T=tOf(id),B=T.format==='bracket';
const body=B?{team:v.team}:{team:v.team,players:[v.p1,v.p2,v.p3,v.p4],subs:[v.s1,v.s2,v.s3].filter(Boolean)};
try{const r=await busy(f.querySelector('button'),()=>api('/manage/tournaments/'+id+'/teams','POST',body));clrEd('rg:'+id+':');toast(B?'Player registered':'Team registered');if(r.redraw)toast('Redraw the bracket to include the new player');if(await load())draw()}catch(x){toast(x.message,1)}return}
if(f.classList.contains('mkf')){e.preventDefault();const v=Object.fromEntries(new FormData(f)),id=f.dataset.id;
try{const r=await busy(f.querySelector('button'),()=>api('/manage/tournaments/'+id+'/matches','POST',{label:v.label,day:+v.day||1,map:v.map}));S.msel[id]=r.id;clrEd('mk:'+id+':');toast('Match created');if(await load())draw()}catch(x){toast(x.message,1)}return}if(f.id==='hf'){e.preventDefault();const v=Object.fromEntries(new FormData(f));try{await busy(f.querySelector('button'),()=>api('/admin/hosts','POST',{username:v.u,password:v.p,days:+v.d}));f.reset();toast('Host login created');if(await load())draw()}catch(x){toast(x.message,1)}}
if(f.id==='nf'){e.preventDefault();const v=Object.fromEntries(new FormData(f));try{await busy(f.querySelector('button'),()=>api('/manage/tournaments','POST',{name:v.name,game:v.game,slots:+v.slots,starts_at:v.starts?new Date(v.starts).getTime():null,prize:v.prize,info:v.info}));S.newOpen=false;toast('Tournament created');if(await load())draw()}catch(x){toast(x.message,1)}}});

app.addEventListener('input',e=>{const f=e.target.form;if(!f||f.id!=='nf')return;const T=/^\s*tdm/i.test(f.elements['name'].value),sl=f.elements['slots'],h=$('#fh'),n=+sl.value;sl.placeholder=T?'How many players? (2-64)':'Number of slots';h.hidden=!T;if(T)h.innerHTML='🏆 <b>Knockout bracket</b> · '+(n>=2&&n<=64?bNames(n).join(' → ')+' · '+n+' players':'enter how many players (2-64) to preview the rounds')});
(async()=>{const lc=(new URLSearchParams(location.search).get('live')||'').toUpperCase();
if(/^[A-Z0-9]{8}$/.test(lc)){try{PD=await api('/t/'+lc)}catch{document.body.textContent='Display not available';return}liveOpen(()=>PD,true);setInterval(async()=>{try{PD=await api('/t/'+lc);liveDraw()}catch{}},2500);return}
try{S.me=await api('/me');S.tab=S.me.role==='admin'?'hosts':'tourn';dash()}catch{home()}})();

/* keep typed values, live-update match points, handle the match pickers */
app.addEventListener('input',e=>{const el=e.target,k=el.dataset&&el.dataset.e;if(k)S.ed[k]=el.value;const tr=el.closest&&el.closest('.mres tr[data-tid]');if(tr)recalc(tr)});
app.addEventListener('change',e=>{const el=e.target,a=el.dataset&&el.dataset.a;if(a==='msel'){S.msel[el.dataset.id]=el.value;draw()}else if(a==='ssel'){S.sel[el.dataset.id]=el.value;draw()}
else if(el.dataset&&el.dataset.pp){const old=el.dataset.prev,nv=el.value;if(nv!=='BYE'){const o=[...document.querySelectorAll('[data-pp]')].find(x=>x!==el&&x.value===nv);if(o){o.value=old;o.dataset.prev=old;S.ed[o.dataset.e]=old}}el.dataset.prev=nv;S.ed[el.dataset.e]=nv}});
