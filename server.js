'use strict';
// STANDOFFЕР VS ТИМА — онлайн-сервер. Запуск: node server.js  (Node 18+, без зависимостей)
// Сервер авторитарный: комнаты, пароли, лимит 5 комнат, выбор догоняющего, поимка, артефакты, награды.
const http=require('http'),fs=require('fs'),path=require('path'),cr=require('crypto');
const PORT=+process.env.PORT||8080,MAXR=5,DRAW=5000,GRACE=60000,OFF=15000,TS=+process.env.TSCALE||1;
const R=n=>cr.randomInt(n),now=Date.now,J=JSON.stringify;
// t — секунд на раунд, s — старт убегающих, e — старт догоняющего, pt — безопасные точки (артефакты)
const LV=[{t:30,W:800,s:[60,400],e:[700,185],pt:[[700,300],[450,290],[250,300],[70,300],[300,415],[520,415],[720,420]]},
{t:45,W:800,s:[60,400],e:[730,190],pt:[[700,200],[600,330],[420,285],[250,330],[100,240],[400,410],[650,410]]},
{t:60,W:1400,s:[60,380],e:[1320,300],pt:[[1250,250],[1050,230],[820,300],[620,240],[400,240],[250,300],[540,345],[850,410]]},
{t:110,W:1000,s:[60,300],e:[900,330],pt:[[800,330],[640,320],[330,240],[250,400],[130,300],[560,420],[800,420]]}];
LV.forEach(l=>l.t*=TS);
const rooms=new Map(),toks=new Map();let seq=0;
// ---- сохранение: аккаунты (по хешу токена) и рейтинг побед. DATA_DIR должен быть на постоянном диске ----
const FILE=path.join(process.env.DATA_DIR||__dirname,'data.json'),DAY=+process.env.DAY_MS||86400000,DR=[50,75,100,125,150,200,300],SKN=['d','g','s','f','b','ice','lava','mint','gold','royal','shadow','candy','forest','ocean','storm'];
let db={acc:{},st:{}},dirty=0;try{db=JSON.parse(fs.readFileSync(FILE,'utf8'))}catch(e){}db.acc=db.acc||{};db.st=db.st||{};
const save=()=>{dirty=1},flush=()=>{try{fs.writeFileSync(FILE+'.tmp',JSON.stringify(db));fs.renameSync(FILE+'.tmp',FILE)}catch(e){console.error(e)}};
setInterval(()=>{if(dirty){dirty=0;flush()}},2000);for(const g of['SIGTERM','SIGINT'])process.on(g,()=>{flush();process.exit(0)});
const aidOf=t=>cr.createHash('sha256').update(String(t)).digest('hex').slice(0,12);
const mkp=tok=>({id:'p'+(++seq),tok,aid:aidOf(tok),w:null,room:null,bad:0,ping:0,streak:0,off:0,name:'Игрок',skin:'d'});
const acct=p=>{const a=db.acc[p.aid]||(db.acc[p.aid]={n:p.name,d:{t:0,n:0},b:[]});a.n=p.name;save();return a};
const dgStat=p=>{const a=db.acc[p.aid],t=now(),alive=a.d.t&&t-a.d.t<2*DAY;return{t:'dg',day:alive?a.d.n%7+1:1,wait:Math.max(0,a.d.t?a.d.t+DAY-t:0),rw:DR}};
const gch=[];
// ===== МАТЧМЕЙКИНГ 2x2: Light (STANDOFFERS) ищут печеньки, Dark (TIMA) прячут. Всё решает сервер =====
const SP=[[[750,300,"у правой стены"],[30,200,"возле скамейки"],[370,420,"возле стола"],[490,160,"возле стола"],[270,220,"возле стола"],[170,400,"возле стола"],[570,400,"возле стола"],[410,280,"возле стола"],[130,280,"возле стола"],[610,280,"возле стола"],[710,420,"возле стола"],[150,160,"возле стола"],[270,340,"возле стола"],[370,160,"возле стола"],[510,260,"возле стола"],[590,180,"возле стола"]],[[750,380,"возле мата"],[30,160,"у левой стены"],[350,420,"возле тренажёра"],[470,160,"возле тренажёра"],[250,220,"возле козла"],[550,360,"возле тренажёра"],[170,400,"возле мата"],[610,200,"возле козла"],[390,280,"возле мата"],[110,260,"возле мата"],[350,160,"возле тренажёра"],[270,340,"возле тренажёра"],[150,160,"возле козла"],[510,260,"возле козла"],[650,420,"возле мата"],[450,400,"возле козла"]],[[1350,420,"у правой стены"],[30,160,"у левой стены"],[670,420,"возле лавки"],[1010,160,"возле автомата"],[290,420,"в центре"],[450,160,"возле автомата"],[950,420,"в центре"],[1270,160,"возле автомата"],[790,220,"возле шкафчиков"],[1150,340,"возле лавки"],[230,220,"возле шкафчиков"],[470,360,"возле шкафчиков"],[610,240,"возле шкафчиков"],[810,380,"возле стенда"],[930,280,"возле шкафчиков"],[110,280,"у левой стены"]],[[830,160,"возле вентилятора"],[30,420,"возле вентиляции"],[390,160,"возле вентилятора"],[610,420,"в центре"],[110,160,"у левой стены"],[310,420,"возле вентиляции"],[830,420,"у правой стены"],[590,200,"возле вентиляции"],[170,320,"возле вентилятора"],[450,320,"возле вентилятора"],[250,200,"возле вентилятора"],[670,300,"возле вентилятора"],[330,280,"возле вентиляции"],[730,200,"возле вентиляции"],[190,420,"возле вентиляции"],[490,180,"возле вентилятора"]]],DK=[0,0,1,0],HIDE=+process.env.HIDE_S||30,MATCH=+process.env.MATCH_S||120,PX=20,
 SHOP={l:{sh:50,sn:250,nv:100},d:{jm:275,ne:125}},LIM={sh:1,sn:6,nv:1,jm:3,ne:3},Q={rk:[],cs:[]},
 RANK=[[0,'Новичок','🌱'],[800,'Бронза','🥉'],[1000,'Серебро','🥈'],[1200,'Золото','🥇'],[1400,'Феникс','🔥'],[1600,'Страж','🛡️'],[1800,'Чемпион','🏆'],[2000,'Легенда','👑']];
const rankOf=e=>RANK.filter(x=>e>=x[0]).pop();
const st=p=>{const e=db.st[p.aid]||(db.st[p.aid]={n:p.name,w:0,g:0,s:p.skin});if(e.e==null){e.e=1000;e.rw=0;e.rl=0;e.h=[]}return e};
// ===== ИИ-БОТЫ для быстрого матча =====
// копия препятствий клиентских карт [x,y,w,h] — боты не проходят сквозь мебель
const BOBS=[
 [[120,215,110,34],[345,215,110,34],[570,215,110,34],[120,340,110,34],[345,340,110,34],[570,340,110,34],[30,160,28,24],[742,160,28,24]],
 [[150,225,84,40],[566,225,84,40],[358,325,84,40],[250,170,64,16],[486,170,64,16],[250,395,64,16],[486,395,64,16],[40,290,100,56],[660,290,100,56],[350,225,100,36]],
 [[230,160,120,26],[700,160,150,26],[1120,160,120,26],[480,160,46,30],[940,160,46,30],[1290,160,46,30],[470,290,110,26],[1000,290,110,26],[360,350,34,12],[840,350,34,12],[600,370,110,18],[1160,370,110,18],[150,400,28,24],[1230,400,28,24]],
 [[170,240,80,50],[430,200,80,50],[700,265,80,50],[430,370,80,50],[860,175,80,50],[300,310,80,50],[620,155,90,50],[90,380,80,40]]
];
// порядок точек «максимально далеко друг от друга»: боты не кладут печеньки кучей
const SPORD=SP.map(S=>{const out=[],used=new Set();let cur=0;while(out.length<S.length){out.push(cur);used.add(cur);let bi=-1,bd=-1;for(let i=0;i<S.length;i++){if(used.has(i))continue;let md=1e9;for(const j of out)md=Math.min(md,Math.hypot(S[i][0]-S[j][0],S[i][1]-S[j][1]));if(md>bd){bd=md;bi=i}}cur=bi}return out});
const BOTN=[['🤖 Бот Макс','ice'],['🤖 Бот Лиза','mint'],['🤖 Бот Дима','shadow']];
const botps=BOTN.map(([n,s],i)=>{const b=mkp('bot:'+i);b.name=n;b.skin=s;b.bot=1;b.off=0;b.w={send(){}};return b});
function botFill(q,t){ // добираем быстрый матч ботами, чтобы не ждать живых игроков
 const hu=q.filter(x=>!x.p.bot);
 if(!hu.length){for(let i=q.length-1;i>=0;i--)if(q[i].p.bot)q.splice(i,1);return}
 if(q.length>=4||t-Math.min(...hu.map(x=>x.t))<1500)return;
 for(const b of botps){if(q.length>=4)break;if(b.room||b.inq)continue;b.inq='cs';q.push({p:b,t})}
}
const bHit=(m,x,y)=>x<10||x>LV[m].W-10||y<158||y>438||BOBS[m].some(o=>x>o[0]-9&&x<o[0]+o[2]+9&&y>o[1]-9&&y<o[1]+o[3]+9);
function bMv(b,r,tx,ty,dt){
 const ai=b.ai||{},t=now(),dx=tx-b.x,dy=ty-b.y,d=Math.hypot(dx,dy);
 if(d<2){b.mv=0;b.vx=(b.vx||0)*.7;b.vy=(b.vy||0)*.7;return 1}
 if(t<(ai.pause||0)){b.mv=0;b.vx=(b.vx||0)*.86;b.vy=(b.vy||0)*.86;return 0} // человек остановился осмотреться
 const wob=Math.sin(t/650+(ai.wob||0))*(ai.wobAmp||.07),a=Math.atan2(dy,dx)+wob;
 const sp=(b.chase?158:126)*(ai.spd||1),tvx=Math.cos(a)*sp,tvy=Math.sin(a)*sp,acc=Math.min(1,dt*(ai.acc||8));
 b.vx=(b.vx||0)+(tvx-(b.vx||0))*acc;b.vy=(b.vy||0)+(tvy-(b.vy||0))*acc;
 const vx=b.vx*dt,vy=b.vy*dt,nx=b.x+vx,ny=b.y+vy;b.fx=Math.cos(a)<0?-1:1;
 if(!bHit(r.map,nx,ny)){b.x=nx;b.y=ny;b.mv=Math.hypot(b.vx,b.vy)>18;return d<6}
 if(!bHit(r.map,b.x+vx,b.y)){b.x+=vx;b.mv=1}
 if(!bHit(r.map,b.x,b.y+vy)){b.y+=vy;b.mv=1}
 // плавно обходим мебель, как живой игрок, а не телепортируемся
 const st=Math.max(Math.hypot(b.vx,b.vy),55)*dt;
 for(const o of[.55,-.55,1,-1,1.6,-1.6,2.4,-2.4]){const c=Math.cos(a+o),s=Math.sin(a+o);
  if(!bHit(r.map,b.x+c*st*2.6,b.y+s*st*2.6)){b.x+=c*st;b.y+=s*st;b.vx=c*sp;b.vy=s*sp;b.mv=1;b.fx=c<0?-1:1;return 0}}
 b.vx*=.45;b.vy*=.45;b.mv=0;
 if(!ai.stuck||t-ai.stuck>1100){ai.stuck=t;ai.pause=t+150+Math.random()*220}
 return 0
}
function botSeek(b,r,t,ai,S,dt){
 if(!ai.sh&&t>ai.t0+400){on(b,{t:'cbuy',i:'sh'});ai.sh=1}
 // как живой игрок: покупает датчик, когда хватает монет
 if((b.it.sn||0)===0&&b.si>=250&&t>(ai.buyCd||0)){on(b,{t:'cbuy',i:'sn'});ai.buyCd=t+4000}
 if(b.dg)return;
 if(t>ai.chk){
  ai.chk=t+1600;
  if(Math.hypot(b.x-(ai.lx==null?b.x:ai.lx),b.y-(ai.ly==null?b.y:ai.ly))<8){
   if(ai.tgt!=null){ai.tgt=null;b.tg=null}
   ai.wp=(ai.wp||0)+1;ai.wpWait=t+500;
  }
  ai.lx=b.x;ai.ly=b.y;
 }
 const taken=new Set();for(const q of r.ps)if(q!==b&&q.role=='l'&&q.tg&&q.tg.u>t)taken.add(q.tg.s);
 let c=ai.tgt;
 if(c!=null&&(r.cks[c].f||taken.has(r.cks[c].s)))c=null;
 // рядом увидели печеньку — можно копать без датчика
 if(c==null){
  const vis=DK[r.map]?45:90;let bd=vis;
  r.cks.forEach((k,i)=>{if(k.f||taken.has(k.s))return;const sp=S[k.s],d=Math.hypot(b.x-sp[0],b.y-sp[1]);if(d<bd){bd=d;c=i}});
  if(c!=null){ai.tgt=c;b.tg={s:r.cks[c].s,u:t+12000}}
 }
 // датчик показывает ближайшую свободную печеньку (цели напарника сервер не отдаёт)
 if(c==null&&(b.it.sn||0)>0&&t>=ai.snCd&&t>ai.t0+900){
  b.tg=null;on(b,{t:'cuse',i:'sn'});ai.snCd=t+9000;
  if(b.tg&&b.tg.u>t){const ci=r.cks.findIndex(k=>k.s===b.tg.s);if(ci>=0){c=ci;ai.tgt=c}}
 }
 if(c==null){ // не знаем где — обходим ориентиры карты, у каждого бота свой маршрут
   if(!ai.route){
    const ls=r.ps.filter(q=>q.role=='l'),ln=ls.length||1,li=Math.max(0,ls.indexOf(b));
    const seq=SPORD[r.map],off=(r.rid*5+li*3)%seq.length,ord=[...seq.slice(off),...seq.slice(0,off)];
    ai.route=ord.filter((_,k)=>k%ln===li);ai.wp=Math.floor(t/1000)%ai.route.length;ai.wpWait=0;
   }
   if(t>=ai.wpWait){
    const sp=S[ai.route[ai.wp%ai.route.length]];b.chase=0;
    if(bMv(b,r,sp[0],sp[1],dt)){ai.wp++;ai.wpWait=t+450+Math.random()*850}
   }
   return;
  }
  if(!b.tg||b.tg.s!==r.cks[c].s||b.tg.u<=t)b.tg={s:r.cks[c].s,u:t+15000};
  const sp=S[r.cks[c].s];b.chase=1;
  if(bMv(b,r,sp[0],sp[1],dt)&&t>(ai.dgTry||0)){ai.dgTry=t+700;if(b.it.sh)on(b,{t:'cdig'})}
}
function botHide(b,r,t,ai,S,dt){
 if(!ai.neB&&t>ai.t0+600&&b.si>=125){on(b,{t:'cbuy',i:'ne'});ai.neB=1}
 if(!ai.jmB&&t>ai.t0+9000&&b.si>=275){on(b,{t:'cbuy',i:'jm'});ai.jmB=1}
 const mine=r.cks.filter(c=>c.by==b.id&&!c.f);
 if(!mine.length){b.chase=0;bMv(b,r,LV[r.map].W/2,300,dt);return}
 let c=mine[0],cd=1e9;for(const q of mine){const sp=S[q.s],d=Math.hypot(b.x-sp[0],b.y-sp[1]);if(d<cd){cd=d;c=q}}
 const sp=S[c.s];b.chase=0;bMv(b,r,sp[0],sp[1],dt);
 let near=1e9;for(const q of r.ps)if(q.role=='l')near=Math.min(near,Math.hypot(q.x-sp[0],q.y-sp[1]));
 if(near<150&&b.it.ne>0&&!c.ne)on(b,{t:'cuse',i:'ne'});
 if(near<210&&b.it.jm>0&&r.jam<=t)on(b,{t:'cuse',i:'jm'});
}
function botTick(t){
 for(const b of botps){
  const r=b.room;if(!r||!r.ck||!r.on||r.done)continue;
  let ai=b.ai;
  if(!ai||ai.rid!=r.rid){
   const ds=r.ps.filter(q=>q.role=='d'),dn=ds.length||1,di=ds.indexOf(b);
   const seq=SPORD[r.map],off=(r.rid*3)%seq.length,ord=[...seq.slice(off),...seq.slice(0,off)];
   ai=b.ai={rid:r.rid,t0:t,lt:t,tgt:null,sh:0,neB:0,jmB:0,chk:0,dgTry:0,lx:b.x,ly:b.y,
    snCd:0,buyCd:0,route:null,wp:null,wpWait:0,pause:0,wob:Math.random()*6.28,wobAmp:.05+Math.random()*.07,
    spd:.84+Math.random()*.3,acc:6+Math.random()*4,stuck:0,
    hidePlan:ord.filter((_,k)=>k%dn===di).slice(0,3),nextHide:t+2500+Math.max(0,di)*900};
  }
  const dt=Math.min(.12,Math.max(.03,(t-ai.lt)/1000));ai.lt=t;
  const S=SP[r.map];
  if(r.ph=='h'){
   if(b.role=='d'&&r.cks.filter(c=>c.by==b.id).length<3&&t>=ai.nextHide){
    const used=new Set(r.cks.map(c=>c.s));let idx=ai.hidePlan.find(i=>!used.has(i));
    if(idx==null)for(const i of SPORD[r.map])if(!used.has(i)){idx=i;break}
    if(idx!=null){on(b,{t:'chide',s:idx});ai.nextHide=t+800}else ai.nextHide=t+2000;
   }
   continue;
  }
  if(r.ph=='s')b.role=='l'?botSeek(b,r,t,ai,S,dt):botHide(b,r,t,ai,S,dt);
 }
}
function mmTick(){const t=now();for(const k of['rk','cs']){const q=Q[k];for(let i=q.length-1;i>=0;i--)if(!q[i].p.w||q[i].p.room)q.splice(i,1);
   if(k=='cs')botFill(q,t);
  let g=null;if(q.length>=4){if(k=='cs')g=q.slice(0,4);else{const a=q[0],win=100+25*((t-a.t)/1000|0),c=q.slice(1).sort((x,y)=>Math.abs(st(x.p).e-st(a.p).e)-Math.abs(st(y.p).e-st(a.p).e)).slice(0,3);
   if(c.length==3&&c.every(x=>Math.abs(st(x.p).e-st(a.p).e)<=win))g=[a,...c]}} // окно по Elo растёт с ожиданием
  if(g){g.forEach(x=>q.splice(q.indexOf(x),1));g.forEach(x=>x.p.inq=0);startMM(k,g.map(x=>x.p))}else q.forEach(x=>tell(x.p,{t:'mmq',n:q.length,mode:k,w:(t-x.t)/1000|0}))}}
function startMM(k,ps){let id;do id='m'+(1000+R(9000));while(rooms.has(id));
 const so=ps.slice().sort((a,b)=>st(b).e-st(a).e),A=[so[0],so[3]],lightA=R(2)==0,map=R(4),L=LV[map]; // команды уравновешены по Elo, сторона случайная
 const r={id,name:'MM',owner:'',max:4,ps,st:'play',ck:1,rk:k=='rk',map,seen:new Set(),hash:null,done:0,on:0,ph:'h',cks:[],jam:0,inc:0,rid:++seq,
  rn:0,sw:{l:0,d:0},hist:[],maxr:+process.env.ROUNDS||5,best:3,roundOver:0,t0:0};
 rooms.set(id,r);
 ps.forEach(p=>{p.room=r;p.inq=0;p.ready=0;p.vote=-1;p.role=A.includes(p)==lightA?'l':'d';p.si=300;p.it={};p.nv=0;p.fd=0;p.cd=0;p.dg=null;p.tg=null;p.caught=0;p.z=0;p.fx=1;p.mv=0;p.lt=now();p.sf=0;p.sh=0});
 r.dm={t:'mmf',map,rk:r.rk,ps:ps.map(p=>({id:p.id,n:p.name,skin:p.skin,side:p.role,e:st(p).e,ri:rankOf(st(p).e)[2]}))};push(r);cast(r,r.dm);
 setTimeout(()=>{if(rooms.get(id)===r&&!r.done)newRound(r)},4500)
}
function newRound(r){if(!r||r.done||!rooms.has(r.id))return;
 r.rn++;r.ph='h';r.cks=[];r.jam=0;r.inc=0;r.done=0;r.on=1;r.roundOver=0;r.t0=now();r.rid=++seq;
 const L=LV[r.map];let i=0,j=0;
 r.ps.forEach(p=>{p.ready=0;p.si=300;p.it={};p.nv=0;p.fd=0;p.dg=null;p.tg=null;p.cd=0;p.z=0;p.fx=1;p.mv=0;p.lt=now();
  if(p.role=='l'){p.x=L.s[0]+(i++)*18;p.y=L.s[1]}else{p.x=L.e[0]-(j++)*18;p.y=L.e[1]}});
 r.ps.forEach(q=>tell(q,goMsg(r,q)));
 r.ps.forEach(q=>{q.ai=null});
}
function roundEnd(r,w){if(!r||r.done||r.roundOver)return;
 r.on=0;r.roundOver=1;
 const need=Math.ceil(r.cks.length*2/3),found=r.cks.filter(c=>c.f).length;
 w=w=='l'?'l':'d';r.sw[w]++;
 r.hist.push({w,found,n:r.cks.length,rn:r.rn});
 for(const p of r.ps){p.sf=(p.sf||0)+(p.fd||0);p.sh=(p.sh||0)+(p.role=='d'?r.cks.filter(c=>c.by==p.id&&!c.f).length:0)}
 const over=r.sw.l>=r.best||r.sw.d>=r.best||r.rn>=r.maxr;
 if(over)return seriesEnd(r,r.sw.l>r.sw.d?'l':'d');
 cast(r,{t:'cround',w,sw:{...r.sw},rn:r.rn,maxr:r.maxr,found,n:r.cks.length,need,hist:r.hist.slice()});
 const id=r.id;
 setTimeout(()=>{if(rooms.get(id)===r&&!r.done)newRound(r)},5000);
}
function seriesEnd(r,w,left){if(r.done)return;r.done=1;r.on=0;
 const Ls=r.ps.filter(q=>q.role=='l'),Ds=r.ps.filter(q=>q.role=='d'),av=a=>a.reduce((s,q)=>s+st(q).e,0)/(a.length||1);
 const base=32*(1-1/(1+10**((av(Ds)-av(Ls))/400))),dif=Math.abs((r.sw.l||0)-(r.sw.d||0)),margin=1+.12*Math.max(0,2-dif);
 const team=w=='x'?0:Math.round(base*margin*(w=='l'?1:-1));
 const found=r.hist.reduce((s,h)=>s+h.found,0),n=r.hist.reduce((s,h)=>s+h.n,0);
 const res=r.ps.map(p=>{const good=w=='l'||w=='d'?(p.role==w):0,tot=r.ps.filter(q=>q.role==p.role).reduce((s,q)=>s+(p.role=='l'?(q.sf||0):(q.sh||0)),0),sh=tot?(p.role=='l'?(p.sf||0):(p.sh||0))/tot:.5,e=st(p);if(p.bot)e.bot=1;
  let d=0;if(r.rk){if(w=='x')d=p===left?-25:0;else{d=Math.round(team*(p.role=='l'?1:-1)*(.75+.5*sh));if(good)d=Math.max(1,d);else d=Math.min(-1,d)}}
  e.n=p.name;e.s=p.skin;if(w!='x'){e.g++;if(good)e.w++;if(r.rk){good?e.rw++:e.rl++}}
  if(d)e.e=Math.max(0,e.e+d);if(w!='x'||d){e.h.unshift({ts:now(),rk:r.rk?1:0,side:p.role,win:good,d,map:r.map,sw:{...r.sw}});e.h.length=Math.min(e.h.length,10)}
  const rk=rankOf(e.e);return{id:p.id,n:p.name,skin:p.skin,side:p.role,win:+good,d,e:e.e,rank:rk[1],ri:rk[2],fd:p.sf||0,hid:p.sh||0,si:p.si|0}});
 save();cast(r,{t:'cend',w:r.rk?w:'x'===w?'x':w,rk:r.rk?1:0,found,n,res,lv:left?left.id:null,series:{l:r.sw.l||0,d:r.sw.d||0,hist:r.hist.slice()},rn:r.rn});
 r.ps.forEach(p=>{p.room=null;p.role='';p.dg=null;p.ai=null});r.ps=[];rooms.delete(r.id);
}
function ckTick(r,t){if(!r||r.done||!r.on||r.roundOver)return;const el=(t-r.t0)/1000,left=Math.max(0,MATCH-el),S=SP[r.map];
 if(r.ph=='h'&&(el>=HIDE||r.cks.length>=6)){for(const p of r.ps.filter(q=>q.role=='d')){let n=r.cks.filter(c=>c.by==p.id).length;const fr=S.map((_,i)=>i).filter(i=>!r.cks.some(c=>c.s==i));
   while(n<3&&fr.length){r.cks.push({s:fr.splice(R(fr.length),1)[0],by:p.id,f:0,ne:0});n++}}r.ph='s';cast(r,{t:'cev',k:'ph'})} // не успел спрятать — сервер прячет сам
 for(const p of r.ps)if(p.off&&t-p.off>OFF)return seriesEnd(r,'x',p);
 if(t-r.inc>=1000){r.inc=t;r.ps.forEach(p=>p.si+=5)}
 for(const p of r.ps)if(p.dg){const c=r.cks[p.dg.c];if(c.f||Math.hypot(p.x-p.dg.x,p.y-p.dg.y)>14){tell(p,{t:'cev',k:'dgx'});p.dg=null}
  else if(t>=p.dg.until){c.f=1;p.fd++;p.si+=75;p.dg=null;for(const q of r.ps)if(q.tg&&q.tg.s===c.s)q.tg=null;cast(r,{t:'cev',k:'found',by:p.id,x:S[c.s][0],y:S[c.s][1]})}}
 const found=r.cks.filter(c=>c.f).length,need=Math.ceil(r.cks.length*2/3);
 if(r.ph=='s'&&(found>=need||left<=0))return roundEnd(r,found>=need?'l':'d');
 cast(r,{t:'s',T:+left.toFixed(1),p:r.ps.map(q=>[q.id,q.x|0,q.y|0,q.z|0,q.fx,q.mv,0])});
 for(const p of r.ps){const o={t:'cs',ph:r.ph,si:p.si|0,it:p.it,nv:p.nv,f:found,n:r.cks.length,jm:r.jam>t?1:0,rn:r.rn,sw:r.sw,need,dg:p.dg?+(1-(p.dg.until-t)/2000).toFixed(2):0};
  if(p.role=='l'){const vis=DK[r.map]?(p.nv?140:45):90;o.v=[];r.cks.forEach((c,i)=>{const s=S[c.s];if(!c.f&&Math.hypot(p.x-s[0],p.y-s[1])<=vis)o.v.push([i,s[0],s[1]])})} // видно только то, что рядом
  else{o.own=r.cks.map((c,i)=>[i,S[c.s][0],S[c.s][1],c.f,c.ne]);o.hd=r.cks.filter(c=>c.by==p.id).length}tell(p,o)}}
function ckEnd(r,w,lv){seriesEnd(r,w,lv)}
setInterval(mmTick,1000);
const clean=(s,n)=>String(s==null?'':s).replace(/[\u0000-\u001f<>&"'`]/g,'').trim().slice(0,n);
const tell=(p,o)=>p&&p.w&&p.w.send(J(o)),cast=(r,o)=>r.ps.forEach(p=>tell(p,o)),err=(p,c)=>tell(p,{t:'err',c});
const pub=r=>({id:r.id,name:r.name,own:(r.ps.find(p=>p.id==r.owner)||{}).name||'',n:r.ps.length,max:r.max,pw:r.hash?1:0,st:r.st});
const sendList=p=>tell(p,{t:'rooms',rooms:[...rooms.values()].filter(r=>!r.ck).map(pub)});
const bList=()=>toks.forEach(p=>!p.room&&sendList(p));
const push=r=>cast(r,{t:'room',r:{...pub(r),owner:r.owner,votes:[0,1,2,3].map(i=>r.ps.filter(p=>p.vote===i).length),
 ps:r.ps.map(p=>({id:p.id,n:p.name,skin:p.skin,rd:p.ready|0,pg:p.ping|0,off:p.off?1:0}))}});
const sys=(r,m)=>cast(r,{t:'chat',n:'',m,ts:now()});
function setpw(o,pw){pw=String(pw||'').slice(0,32);if(pw){o.salt=cr.randomBytes(8);o.hash=cr.scryptSync(pw,o.salt,32)}else o.hash=o.salt=null}
const okpw=(o,pw)=>{try{return cr.timingSafeEqual(cr.scryptSync(String(pw||'').slice(0,32),o.salt,32),o.hash)}catch(e){return false}};
const goMsg=(r,p)=>({t:'go',map:r.map,seeker:r.seeker,T:+Math.max(0,(r.ck?MATCH:LV[r.map].t)-(now()-r.t0)/1000).toFixed(1),art:r.art||[],p:r.ps.map(q=>[q.id,q.x|0,q.y|0,q.caught?1:0]),
 cm:r.ck?{side:p.role,ph:r.ph,rk:r.rk,sp:p.role=='d'?SP[r.map]:null,teams:Object.fromEntries(r.ps.map(q=>[q.id,q.role])),round:r.rn,sw:r.sw,maxr:r.maxr,need:Math.ceil(6*2/3)}:undefined});

function drop(p,why){const r=p.room;if(!r)return;if(r.ck&&!r.done){ckEnd(r,'x',p);return}r.ps=r.ps.filter(q=>q!==p);p.room=null;p.ready=0;if(why)tell(p,{t:why});
 if(!r.ps.length){rooms.delete(r.id);bList();return}
 if(r.owner==p.id)r.owner=r.ps[0].id;
 sys(r,p.name+' вышел');
 if(r.st=='play'){if(r.seeker==p.id)return fin(r,'x');if(!r.ps.some(q=>q.role=='r'&&!q.caught))return fin(r,'s')}
 push(r);bList()}
function closeRoom(r){r.ps.slice().forEach(p=>{p.room=null;p.ready=0;tell(p,{t:'closed'})});r.ps=[];rooms.delete(r.id);bList()}
// w: 's' поймал всех, 'r' время вышло, 'x' раунд прерван (награды не выдаются)
function fin(r,w){if(r.st!='play'||r.done)return;r.done=1;r.on=0;
 const res=r.ps.map(q=>{const win=w=='s'?q.role=='s':w=='r'?q.role=='r':0;q.streak=win?(q.streak||0)+1:(w=='x'?q.streak||0:0);
  const g=w=='x'?0:win?(q.role=='s'?60+15*q.cc:30+10*q.art+(q.caught?0:20))+Math.min(50,10*(q.streak-1)):5+5*q.art+10*q.cc;
  const xp=w=='x'?0:(win?40:15)+10*q.art+10*q.cc;
  if(w!='x'){const e=db.st[q.aid]||(db.st[q.aid]={n:q.name,w:0,g:0,s:q.skin});e.n=q.name;e.s=q.skin;e.g++;if(win)e.w++;save()}
  return{id:q.id,n:q.name,skin:q.skin,role:q.role,win:+win,esc:+(q.role=='r'&&!q.caught&&w=='r'),caught:q.caught?1:0,art:q.art,cc:q.cc,gold:g,xp,streak:q.streak|0}});
 cast(r,{t:'end',rid:r.rid,w,map:r.map,res});
 r.st='wait';r.seeker=null;r.ps.forEach(q=>{q.ready=0;q.role=''});push(r);bList()}

function on(p,m){const r=p.room;switch(m.t){
case'po':p.ping=Math.max(0,Math.min(999,now()-(+m.ts||0)));break;
case'list':sendList(p);break;
case'lb':{const k=m.by=='g'?'g':m.by=='e'?'e':'w',all=Object.entries(db.st).filter(x=>!x[1].bot&&(k=='e'?x[1].rw+x[1].rl>0:x[1].g>0)).sort((a,b)=>b[1][k]-a[1][k]||b[1].w-a[1].w),i=all.findIndex(x=>x[0]==p.aid);
 tell(p,{t:'lb',by:k,top:all.slice(0,20).map(([a,v])=>({a,n:v.n,s:v.s,w:v.w,g:v.g,e:v.e})),me:i<0?null:{r:i+1,w:all[i][1].w,g:all[i][1].g,e:all[i][1].e}});break}
case'dg':tell(p,dgStat(p));break;
case'dgc':{const a=db.acc[p.aid],t=now(); // время берётся только с сервера, клиентское игнорируется
 if(a.d.t&&t<a.d.t+DAY)return tell(p,{t:'err',c:'early',wait:a.d.t+DAY-t});
 const n=a.d.t&&t-a.d.t<2*DAY?a.d.n+1:1;a.d={t,n};save();tell(p,{t:'dgc',gold:DR[(n-1)%7],day:(n-1)%7+1});tell(p,dgStat(p));break}
case'gc':{const s=clean(m.m,120);if(!s)return;const t=now();p.gq=(p.gq||[]).filter(x=>t-x<30000);
 if(p.gq.length>=8||t-(p.gq[p.gq.length-1]||0)<1500||/(.)\1{7,}/.test(s)||(p.gl===s&&t-p.gt<10000))return err(p,'spam');
 p.gq.push(t);p.gl=s;p.gt=t;const o={a:p.aid,n:p.name,s:p.skin,m:s,ts:t};gch.push(o);if(gch.length>40)gch.shift();
 toks.forEach(q=>{if(q.w&&!db.acc[q.aid].b.includes(p.aid))tell(q,{t:'gc',...o})});break}
case'gh':{const b=db.acc[p.aid].b;tell(p,{t:'gh',h:gch.filter(o=>!b.includes(o.a)),b});break}
case'gb':{const a=db.acc[p.aid],x=String(m.a||'').slice(0,12),i=a.b.indexOf(x);if(!x||x==p.aid)return;
 if(m.v&&i<0&&a.b.length<100)a.b.push(x);if(!m.v&&i>=0)a.b.splice(i,1);save();tell(p,{t:'gb',b:a.b});break}
case'mk':{if(r)return err(p,'inroom');if([...rooms.values()].filter(r=>!r.ck).length>=MAXR)return err(p,'full'); // лимит проверяется только здесь, на сервере
 let id;do id=String(1000+R(9000));while(rooms.has(id));
 const o={id,name:clean(m.name,22)||'Сервер',owner:p.id,max:Math.max(2,Math.min(6,m.max|0||2)),ps:[p],st:'wait',seen:new Set(),hash:null,salt:null};
 setpw(o,m.pw);rooms.set(id,o);p.room=o;p.ready=0;p.vote=-1;push(o);bList();break}
case'jn':{if(r)return err(p,'inroom');const o=rooms.get(String(m.id));if(!o)return err(p,'gone');
 if(o.st!='wait')return err(p,'playing');if(o.ps.length>=o.max)return err(p,'fullroom');
 if(o.hash){if(now()<(p.bl||0))return err(p,'slow');if(!okpw(o,m.pw)){if(++p.bad>=5){p.bl=now()+30000;p.bad=0}return err(p,'pw')}}
 p.bad=0;o.ps.push(p);p.room=o;p.ready=0;p.vote=-1;sys(o,p.name+' вошёл');push(o);bList();break}
case'lv':drop(p);bList();break;
case'rd':if(r&&r.st=='wait'&&r.owner!=p.id){p.ready=m.v?1:0;push(r)}break;
case'sz':if(r&&r.owner==p.id&&r.st=='wait'){const n=Math.max(2,Math.min(6,m.max|0));if(n>=r.ps.length){r.max=n;push(r);bList()}}break;
case'pwd':if(r&&r.owner==p.id&&r.st=='wait'){setpw(r,m.pw);push(r);bList()}break;
case'kk':if(r&&r.owner==p.id&&r.st=='wait'){const q=r.ps.find(x=>x.id==m.id);if(q&&q!==p){drop(q,'kicked');bList()}}break;
case'cl':if(r&&r.owner==p.id)closeRoom(r);break;
case'vt':if(r&&r.st=='wait'){const v=m.m|0;p.vote=m.m!=null&&v>=0&&v<4?v:-1;push(r)}break;
case'ch':{const s=clean(m.m,120);if(!r||!s)return;const t=now();p.cq=(p.cq||[]).filter(x=>t-x<6000);
 if(p.cq.length>=5||t-(p.cq[p.cq.length-1]||0)<600)return err(p,'spam');p.cq.push(t);cast(r,{t:'chat',n:p.name,m:s,ts:t});break}
case'qm':{const i=m.i|0,t=now();if(!r||i<0||i>4||t-(p.qt||0)<1200)return;p.qt=t;cast(r,{t:'qm',id:p.id,i});break}
case'mq':{if(r||p.inq)return err(p,'inroom');const k=m.mode=='rk'?'rk':'cs',t=now();p.mq=(p.mq||[]).filter(x=>t-x<10000);if(p.mq.length>=4)return err(p,'spam');p.mq.push(t);p.inq=k;st(p);Q[k].push({p,t});tell(p,{t:'mmq',n:Q[k].length,mode:k,w:0});break}
case'mqx':if(p.inq){Q[p.inq]=Q[p.inq].filter(x=>x.p!==p);p.inq=0;tell(p,{t:'mmq',n:0,mode:''})}break;
case'mmp':{const e=st(p),rk=rankOf(e.e),nx=RANK.find(x=>x[0]>e.e);tell(p,{t:'mmp',e:e.e,rank:rk[1],ri:rk[2],lo:rk[0],nx:nx?nx[0]:null,nn:nx?nx[1]:null,rw:e.rw,rl:e.rl,g:e.g,w:e.w,h:e.h});break}
case'cbuy':{if(!r||!r.ck||!r.on)return;const pr=SHOP[p.role][m.i];if(!pr||p.si<pr||(p.it[m.i]||0)>=LIM[m.i])return err(p,'buy');p.si-=pr;p.it[m.i]=(p.it[m.i]||0)+1;tell(p,{t:'cev',k:'buy',i:m.i});break}
case'chide':{if(!r||!r.ck||r.ph!='h'||p.role!='d')return;const s=m.s|0,sp=SP[r.map][s];if(!sp||r.cks.some(c=>c.s==s)||r.cks.filter(c=>c.by==p.id).length>=3)return err(p,'hide');r.cks.push({s,by:p.id,f:0,ne:0});tell(p,{t:'cev',k:'hid'});break}
case'cdig':{if(!r||!r.ck||r.ph!='s'||p.role!='l'||p.dg||!p.it.sh)return;let bi=-1,bd=40;r.cks.forEach((c,i)=>{const d=Math.hypot(p.x-SP[r.map][c.s][0],p.y-SP[r.map][c.s][1]);if(!c.f&&d<bd){bd=d;bi=i}});
 if(bi<0)return tell(p,{t:'cev',k:'empty'});p.dg={c:bi,until:now()+2000,x:p.x,y:p.y};break}
case'cuse':{if(!r||!r.ck||!r.on)return;const i=m.i,t=now(),S=SP[r.map];
 if(i=='nv'&&p.role=='l'&&p.it.nv){p.nv=p.nv?0:1;break}
 if(i=='sn'&&p.role=='l'&&p.it.sn>0&&t>=p.cd){p.it.sn--;p.cd=t+4000;if(r.jam>t)return tell(p,{t:'cev',k:'sn',jam:1}); // Заглушка: вместо ориентира — помехи
  // искатели не бегут всем составом за одной печенькой: не берём цель, которую уже выбрал напарник
  const taken=s=>r.ps.some(q=>q!==p&&q.role=='l'&&q.tg&&q.tg.u>t&&q.tg.s===s);
  let bc=null,bd=20*PX,fb=null,fbd=20*PX;r.cks.forEach(c=>{const d=Math.hypot(p.x-S[c.s][0],p.y-S[c.s][1]);if(c.f)return;if(d<fbd){fbd=d;fb=c}if(!taken(c.s)&&d<bd){bd=d;bc=c}});
  bc=bc||fb;
  if(!bc)return tell(p,{t:'cev',k:'sn',none:1});if(bc.ne)return tell(p,{t:'cev',k:'sn',jam:1}); // Неон: помеха у этой печеньки
  p.tg={s:bc.s,u:t+12000};
  tell(p,{t:'cev',k:'sn',a:Math.round(Math.atan2(S[bc.s][1]-p.y,S[bc.s][0]-p.x)/(Math.PI/4)),lm:S[bc.s][2]});break}
 if(i=='jm'&&p.role=='d'&&p.it.jm>0&&r.jam<=t){p.it.jm--;r.jam=t+20000;cast(r,{t:'cev',k:'jm'});break}
 if(i=='ne'&&p.role=='d'&&p.it.ne>0){const c=r.cks.find(c=>!c.f&&!c.ne&&Math.hypot(p.x-S[c.s][0],p.y-S[c.s][1])<45);if(c){c.ne=1;p.it.ne--;tell(p,{t:'cev',k:'neon'})}else err(p,'hide')}break}
case'st':{if(!r||r.owner!=p.id||r.st!='wait')return;if(r.ps.length<2)return err(p,'few');if(r.ps.some(q=>q!==p&&!q.ready))return err(p,'notready');
 const v=[0,0,0,0];r.ps.forEach(q=>q.vote>=0&&v[q.vote]++);const mv=Math.max(...v),c=v.map((x,i)=>x==mv?i:-1).filter(i=>i>=0);r.map=c[R(c.length)]; // ничья -> случайная карта
 let pool=r.ps.filter(q=>!r.seen.has(q.id));if(!pool.length){r.seen.clear();pool=r.ps.slice()} // не повторяем, пока не побывали все
 const sk=pool[R(pool.length)];r.seen.add(sk.id);r.seeker=sk.id;r.st='play';r.done=0;r.on=0;r.rid=++seq;
 const L=LV[r.map],pts=L.pt.slice();r.art=[0,1,2].map(()=>{const a=pts.splice(R(pts.length),1)[0];return[a[0],a[1],0]});
 let i=0;r.ps.forEach(q=>{q.role=q===sk?'s':'r';q.caught=0;q.art=0;q.cc=0;q.vote=-1;
  if(q===sk){q.x=L.e[0];q.y=L.e[1]}else{q.x=L.s[0]+(i%3)*16;q.y=L.s[1]+((i%3)-1)*20-(i>2?30:0);i++}q.z=0;q.fx=1;q.mv=0;q.lt=now()});
 r.dm={t:'draw',seeker:sk.id,map:r.map};cast(r,r.dm);push(r);bList();const id=r.rid;
 setTimeout(()=>{if(rooms.get(r.id)===r&&r.st=='play'&&r.rid==id&&!r.on&&!r.done){r.t0=now();r.on=1;r.ps.forEach(q=>q.lt=now());r.ps.forEach(q=>tell(q,goMsg(r,q)))}},DRAW);break}
case'ps':{if(!r||r.st!='play'||!r.on||p.caught)return; // позиции проверяются: границы + предел скорости
 const L=LV[r.map],t=now(),dt=Math.max(.05,Math.min(1,(t-p.lt)/1000));p.lt=t;let x=+m.x,y=+m.y;if(!isFinite(x)||!isFinite(y))return;
 x=Math.max(10,Math.min(L.W-10,x));y=Math.max(150,Math.min(440,y));const lim=215*dt+14,d=Math.hypot(x-p.x,y-p.y);
 if(d>lim){x=p.x+(x-p.x)*lim/d;y=p.y+(y-p.y)*lim/d;tell(p,{t:'fix',x:x|0,y:y|0})}
 if(r.ck&&r.ph=='h'&&p.role=='l'){const q=LV[r.map].s,dx=x-q[0],dy=y-q[1],dd=Math.hypot(dx,dy);if(dd>70){x=q[0]+dx*70/dd;y=q[1]+dy*70/dd}} // на фазе закладки Light ждёт у старта
 p.x=x;p.y=y;p.z=Math.max(0,Math.min(24,+m.z||0));p.fx=m.fx<0?-1:1;p.mv=m.mv?1:0;break}
}}

setInterval(()=>{const t=now();
 botTick(t);
 for(const [k,q] of toks)if(q.off&&!q.room&&t-q.off>GRACE)toks.delete(k);
 for(const r of [...rooms.values()]){
  for(const q of r.ps.slice())if(q.off&&t-q.off>GRACE){toks.delete(q.tok);drop(q)}
  if(r.ck){if(r.on&&!r.done)ckTick(r,t);continue}
  if(!rooms.has(r.id)||r.st!='play'||!r.on)continue;
  const left=Math.max(0,LV[r.map].t-(t-r.t0)/1000),sk=r.ps.find(q=>q.id==r.seeker);
  if(!sk||(sk.off&&t-sk.off>OFF)){fin(r,'x');continue}
  for(const q of r.ps)if(q.role=='r'&&q.off&&t-q.off>OFF&&!q.caught)q.caught=2; // отвалился — не вешаем матч
  const run=r.ps.filter(q=>q.role=='r'&&!q.caught);
  if(t-r.t0>3000&&!sk.off)for(const q of run)if(Math.hypot(sk.x-q.x,sk.y-q.y)<30){q.caught=1;sk.cc++;cast(r,{t:'ev',k:'c',id:q.id,by:sk.id})}
  r.art.forEach((a,i)=>{if(!a[2])for(const q of run)if(!q.caught&&Math.hypot(a[0]-q.x,a[1]-q.y)<32){a[2]=1;q.art++;cast(r,{t:'ev',k:'a',i,id:q.id});break}});
  if(!r.ps.some(q=>q.role=='r'&&!q.caught)){fin(r,'s');continue}
  if(left<=0){fin(r,'r');continue}
  cast(r,{t:'s',T:+left.toFixed(1),p:r.ps.map(q=>[q.id,q.x|0,q.y|0,q.z|0,q.fx,q.mv,q.caught?1:0])})}
},66);
setInterval(()=>{toks.forEach(p=>tell(p,{t:'pg',ts:now()}));rooms.forEach(r=>r.st=='wait'&&push(r));bList()},2000);

function conn(w){let p=null,win=0,wc=0;
 w.onmsg=raw=>{if(now()-win>1000){win=now();wc=0}if(++wc>60)return w.s.destroy(); // ограничение частоты запросов
  let m;try{m=JSON.parse(raw)}catch(e){return}if(!m||typeof m.t!='string')return;
  if(m.t=='hi'){const tk=m.tok?String(m.tok):'',nm=clean(m.name,14),sk=SKN.includes(m.skin)?m.skin:null;let old=tk&&toks.get(tk);
   if(!old&&tk&&db.acc[aidOf(tk)]){old=mkp(tk);toks.set(tk,old)} // аккаунт восстанавливается после перезапуска сервера
   if(old){if(old.w&&old.w!==w)old.w.s.destroy();const same=old.w===w;p=old;p.w=w;p.off=0;if(nm)p.name=nm;if(sk)p.skin=sk;acct(p);
    tell(p,{t:'hi',id:p.id,tok:p.tok,rm:p.room?1:0,aid:p.aid});
    if(!same&&p.room){push(p.room);if(p.room.st=='play')tell(p,p.room.on?goMsg(p.room,p):p.room.dm)}if(!p.room)sendList(p);return}
   p=mkp(cr.randomBytes(16).toString('hex'));p.w=w;p.name=nm||'Игрок';p.skin=sk||'d';toks.set(p.tok,p);acct(p);tell(p,{t:'hi',id:p.id,tok:p.tok,rm:0,aid:p.aid});sendList(p);return}
  if(p)on(p,m)};
 w.onclose=()=>{if(p&&p.w===w){p.w=null;p.off=now();if(p.room)push(p.room)}}}

// минимальный WebSocket (RFC 6455) без внешних библиотек
function Sock(s){const o={buf:Buffer.alloc(0),s,onmsg(){},onclose(){}};
 o.send=d=>{if(s.destroyed)return;const b=Buffer.from(d),l=b.length;let h;
  if(l<126)h=Buffer.from([0x81,l]);else if(l<65536){h=Buffer.alloc(4);h[0]=0x81;h[1]=126;h.writeUInt16BE(l,2)}else{h=Buffer.alloc(10);h[0]=0x81;h[1]=127;h.writeBigUInt64BE(BigInt(l),2)}
  s.write(Buffer.concat([h,b]))};
 s.on('data',c=>{o.buf=Buffer.concat([o.buf,c]);for(;;){const b=o.buf;if(b.length<2)return;const op=b[0]&15,mk=b[1]&128;let l=b[1]&127,p=2;
  if(l==126){if(b.length<4)return;l=b.readUInt16BE(2);p=4}else if(l==127){if(b.length<10)return;l=Number(b.readBigUInt64BE(2));p=10}
  if(l>65536||!mk)return s.destroy();if(b.length<p+4+l)return;
  const k=b.subarray(p,p+4),d=Buffer.from(b.subarray(p+4,p+4+l));for(let i=0;i<l;i++)d[i]^=k[i&3];o.buf=b.subarray(p+4+l);
  if(op==8){s.end(Buffer.from([0x88,0]));return}if(op==9)s.write(Buffer.concat([Buffer.from([0x8a,d.length&127]),d]));else if(op==1)o.onmsg(d.toString())}});
 s.on('close',()=>o.onclose());s.on('error',()=>s.destroy());return o}

const srv=http.createServer((q,s)=>{if(q.url=='/health'){s.end('ok');return}
 fs.readFile(path.join(__dirname,'index.html'),(e,d)=>{if(e){s.writeHead(404);s.end('index.html не найден');return}s.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});s.end(d)})});
srv.on('upgrade',(q,s)=>{const k=q.headers['sec-websocket-key'];if(!k||String(q.headers.upgrade).toLowerCase()!='websocket')return s.destroy();
 s.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: '+cr.createHash('sha1').update(k+'258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64')+'\r\n\r\n');conn(Sock(s))});
srv.listen(PORT,()=>console.log('STANDOFFER server on :'+PORT));
