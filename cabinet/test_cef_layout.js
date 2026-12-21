// Real DHTML payload, with CSS newer than GMod's CEF removed. Fixture
// content stresses long strings, scrollable dialogs and absolute card labels.
const {chromium}=require('playwright'),assert=require('node:assert/strict');
const payload=require('./test_page');
async function audit(resize,shot){
 const failures=[],rounds=[];
 function check(ok,what,detail){if(!ok)failures.push([innerWidth,innerHeight,what,detail])}
 const rect=e=>e.getBoundingClientRect();
 const extent=(el,name)=>check(el.scrollWidth<=el.clientWidth+2,name+' overflow',el.scrollWidth-el.clientWidth);
 const fit=(el,name)=>{
   const r=rect(el);
   check(r.width>=18&&r.height>=18&&r.left>=-1&&r.right<=innerWidth+1&&r.top>=-1&&r.bottom<=innerHeight+1,name, [r.x,r.y,r.width,r.height]);
 };
 function modal(root,box,name){
   const r=rect(root),p=rect(box);
   check(r.x===0&&r.y===0&&r.width===innerWidth&&r.height===innerHeight,name+' mask',[r.x,r.y,r.width,r.height]);
   check(Math.abs(2*p.x+p.width-innerWidth)<=2&&Math.abs(2*p.y+p.height-innerHeight)<=2,name+' center',[p.x,p.y,p.width,p.height]);
   fit(box,name+' bounds');extent(box,name);
   const tools=[...box.querySelectorAll('button')].filter(e=>e.offsetWidth);
   for(const e of [tools[0],tools[tools.length-1]])if(e){
     e.scrollIntoView({block:'nearest'});fit(e,name+' '+e.id);
   }
   box.scrollTop=0;
 }
 const sizes=[[1358,574],[1366,726],[1920,1038],[1280,678],[1024,726],[800,558],[768,390],[640,438],[390,844],[320,526],[854,280],[2560,1398],[3440,1398]];
 gdreamRecruitReady();
 $('openRanks').hidden=false;
 $('power').hidden=false;
 $('stamina').textContent='ϟ 体力 10/10';$('stars').textContent='★ 星石 99999999';$('regen').textContent='本服 · 已满';
 $('boost').innerHTML='<option>消耗 3 点体力</option>';
 for(const [w,h] of sizes){
   await resize(w,h);
   check(innerWidth===w&&innerHeight===h,'viewport',[w,h]);
   scrollTo(0,0);
   extent(document.documentElement,'home');extent($('mapping'),'keys');extent($('levels'),'levels');
   $('duoBar').hidden=false;
   $('dLeft').textContent=$('dRight').textContent='LongPlayer'.repeat(8);
   $('dTip').textContent='等待另一位玩家加入';
   extent($('duoBar'),'duo bar');
   $('duoBar').hidden=true;
   const old=song.title;
   song.title=w===1366?'测试歌曲 · LIVE':'GDreamLongTrack'.repeat(9);
   readyPanel.ask();
   const pre=$('preflight');
   modal(pre,pre.firstElementChild,'preflight');
   const r=rect(pre.firstElementChild);
   rounds.push([w,h,r.x,r.y,r.width,r.height]);
   if(w===1366||w===390)await shot('pre'+w);
   $('preCancel').click();song.title=old;
   $('settings').click();
   $('energyRules').hidden=false;$('energyRules').open=true;
   $('samplePicker').hidden=false;
   modal($('prefs'),$('form'),'prefs');
   $('cancel').click();
   $('heading').textContent='演奏完成';$('report').textContent='曲名'+('LongName'.repeat(14))+'\n'+'分数 1000000\n'.repeat(8);
   $('dTitle').textContent='正在等待另一位玩家';$('dTrack').textContent='DuoLongTrack'.repeat(8);
   $('dPair').innerHTML='<div><h3>玩家 A</h3><strong>1000000</strong></div><div><h3>玩家 B</h3><strong>1000000</strong></div>';
   $('rankRows').innerHTML='<tr><td>100</td><td>PlayerLongName</td><td>1000000</td><td>100.00%</td><td>12345</td></tr>';
   for(const id of ['overlay','duoModal','ranks']){
     const root=$(id);root.hidden=false;
     modal(root,root.firstElementChild,id);
     root.hidden=true;
   }
   $('recruitDialog').hidden=false;
   const body=$('rcBody');
   const tile='<div class="rc-card bd-card star5">'+window.cardSizer+'<div class="bd-record">✦</div><em>#1983</em><small>NEW</small><b>★★★★★</b><div>卡片测试</div></div>';
   body.innerHTML='<div class="rc-stage"><div class="rc-grid">'+tile.repeat(10)+'</div></div><div class="rc-grid rc-album">'+('<div class="bd-entry">'+tile.replace('bd-card','bd-card rc-locked').slice(0,-6)+'<button>兑换</button></div><p>测试</p></div>').repeat(6)+'</div>';
   $('recruitDialog').scrollTop=0;
   extent($('recruitDialog'),'recruit');
   for(const c of body.querySelectorAll('.rc-stage .bd-card')){
     const r=rect(c);check(Math.abs(r.height-4-(r.width-4)*.75)<2,'receipt ratio',[r.width,r.height]);
   }
   for(const sel of ['.rc-stage .bd-card','.rc-album .bd-card']){
     const card=body.querySelector(sel),b=rect(card);
     check(b.width>90&&b.height>=76,sel,[b.width,b.height]);
     const title=rect(card.querySelector('div:last-of-type')),stars=rect(card.querySelector('b'));
     const redeem=card.querySelector('button');
     if(redeem)check(rect(redeem).bottom<=stars.top+1&&rect(redeem).top>=rect(card.querySelector('em')).bottom,'redeem overlap', [rect(redeem).bottom,stars.top]);
     check(stars.bottom<=title.top+1,sel+' stars',stars.bottom-title.top);
   }
   if(w===1366||w===390)await shot('cards'+w);
   body.innerHTML='<div class="rc-grid rc-single">'+tile+'</div>';
   const single=rect(body.querySelector('.rc-card'));
   check(single.height>=76&&Math.abs(single.height-4-(single.width-4)*.75)<2,'single ratio',[single.width,single.height]);
   body.insertAdjacentHTML('beforeend','<div class="rc-check"><div class="rc-confirm"><b>测试卡池</b><h2>消耗 900 星石招募 10 次？</h2><p>星石余额　99999999 → 99999099</p><button>取消</button><button>确认</button></div></div>');
   modal(body.lastElementChild,body.lastElementChild.firstElementChild,'confirm');
   body.innerHTML='<div class="rc-fields"><div class="bd-chooser"><div class="bd-picker"><select id="bdList"><option>测试卡池</option></select><button id="bdAdd">＋ 添加卡池</button></div><div class="bd-pools"><div class="bd-pool"><span>中国大陆服 #1762</span><button>设为主池</button><button>移除</button></div></div></div><div class="rc-template"><label>招募通报模板<input id="rc_announceTemplate"></label></div></div>';
   extent($('recruitDialog'),'rules');
   body.innerHTML='<div class="rc-log"><div class="rc-items"><span>历史招募记录</span><span>★★★★★</span></div></div>';
   extent($('recruitDialog'),'history');
   body.textContent='';$('recruitDialog').hidden=true;
   $('rcViewer').hidden=false;fit($('rcViewer'),'viewer');fit($('rcViewerClose'),'viewer close');$('rcViewer').hidden=true;
 }
 return {rounds,failures};
}
(async()=>{
 const browser=await chromium.launch({channel:'msedge',headless:true});
 try{
   const p=await browser.newPage();
   const errors=[];p.on('pageerror',e=>errors.push(e.message));
   const html=payload().replace(/<style>[\s\S]*?<\/style>/g,s=>s.replace(/([;{])\s*(?:inset|aspect-ratio)\s*:[^;}]+(?=[;}])/g,'$1'));
   await p.setContent(html);
   await p.evaluate(s=>window.cardSizer=s,html.match(/tile\.innerHTML='(<svg class="rc-size"[^']+)'/)[1]);
   await p.addStyleTag({content:'.rc-card:before{display:none!important}'});
   await payload.loadTrack(p);
   await p.exposeFunction('setSize',(width,height)=>p.setViewportSize({width,height}));
   await p.addScriptTag({content:audit.toString()});
   const result=await p.evaluate(()=>audit(setSize,()=>{}));
   console.log(JSON.stringify(result));
   assert.deepEqual(result.failures,[]);
   assert.deepEqual(errors,[]);
   console.log('PASS:',result.rounds.length,'viewports, including 42px title strip, long titles, buttons, cards and modals');
 }finally{await browser.close()}
})().catch(error=>{console.error(error);process.exitCode=1});
