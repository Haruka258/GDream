"use strict";
const canvas=$('stage'),pen=canvas.getContext('2d');
let session,buffer,source,zero,playing=false,paused=false,fx=[],judge,frame,holdSegments=[],maxHoldSegmentDuration=0;
let mouseHeld=-1,mouseLane=-1,mouseButton=false,drawGradient,drawW=0,drawH=0;
// GMod's embedded Chromium can fall back to a software canvas path.  Keep the
// game logic at full precision, but render the playfield at a smaller backing
// resolution and adapt down only when the host is missing frames.  Normal
// browsers retain the previous DPR=1 behaviour.
let stageQuality=1,stageSlowFrames=0,stageFastFrames=0,lastRafStart=0;
let backgroundLayer,backgroundLayerW=0,backgroundLayerH=0,backgroundLayerR=0;
const stagePerfCapacity=2400,stagePerfAt=new Float64Array(stagePerfCapacity);
const stagePerfRaf=new Float64Array(stagePerfCapacity),stagePerfCpu=new Float64Array(stagePerfCapacity);
let stagePerfIndex=0,stagePerfCount=0;
const colors=['#ffed84','#ff83cf','#60f7da','#b699ff','#ff567b'];
function now(){return ctx.currentTime-zero-cfg.offset/1000}
function start(buf,delay){
  cancelAnimationFrame(frame);
  if(source)source.stop();
  stagePerfIndex=stagePerfCount=0;
  stageQuality=1;stageSlowFrames=0;stageFastFrames=0;lastRafStart=0;
  buffer=buf;fx=[];judge=null;mouseHeld=-1;mouseLane=-1;mouseButton=false;
  if(!duo.active)scores.begin();
  const config=duo.active?{...cfg,infiniteLife:true,flick:'tap',windows:defaults.windows}:{...cfg,...(cfg.control==='mouse'?{flick:'tap'}:{})};
  session=new Session(chart,config,(n,g,dt)=>{
    if(duo.active)duo.hit(n,g,dt);else scores.record(g);
    const t=now();
    judge={t,g,dt};
    if(g<4){
      fx.push({n,t});
      if(cfg.sfxEnabled)sounds.play(n.flick?'flick':n.kind,g,cfg.sfx);
    }
  });
  holdSegments=[];maxHoldSegmentDuration=0;
  for(const hold of session.holds){
    for(let i=1;i<hold.path.length;i++){
      const from=hold.path[i-1],to=hold.path[i];
      holdSegments.push({hold,from,to});
      maxHoldSegmentDuration=Math.max(maxHoldSegmentDuration,to.t-from.t);
    }
  }
  holdSegments.sort((a,b)=>a.from.t-b.from.t);
  $('overlay').hidden=true;$('home').hidden=true;canvas.hidden=false;
  canvas.style.cursor=cfg.control==='mouse'?'pointer':'default';
  playing=true;paused=false;ctx.resume();
  source=ctx.createBufferSource();source.buffer=buf;source.connect(gain);
  zero=ctx.currentTime+(duo.active?delay:Math.max(1.6,cfg.travel-chart.notes[0].t-cfg.offset/1000));
  source.start(zero);loop();
}
function pause(){
  if(!playing)return;
  mouseHeld=-1;mouseLane=-1;mouseButton=false;
  if(duo.active){session.down.clear();session.shift=false;return}
  playing=false;paused=true;ctx.suspend();
  session.down.clear();session.shift=false;
  $('heading').textContent='演奏暂停';$('report').textContent=song.title+'\n'+diffs[diff]+'　·　'+session.score;
  $('overlay').hidden=$('resume').hidden=false;
}
$('resume').onclick=()=>{
  if(!paused)return;
  paused=false;playing=true;$('overlay').hidden=true;ctx.resume();loop();
};
$('retry').onclick=async()=>{if(await readyPanel.ask(paused||session.hp<=0))start(buffer)};
$('back').onclick=()=>{
  if(source)source.stop();source=null;buffer=null;ctx.resume();
  mouseHeld=-1;mouseLane=-1;mouseButton=false;
  playing=paused=false;canvas.hidden=$('overlay').hidden=true;$('home').hidden=false;
};
function finish(){
  mouseHeld=-1;mouseLane=-1;mouseButton=false;
  if(duo.active){playing=false;source.stop();duo.finish();return}
  playing=false;source.stop();$('overlay').hidden=false;$('resume').hidden=true;
  scores.finish(session);
  $('heading').textContent=session.hp<=0?'生命耗尽':session.max===session.notes.length?'FULL COMBO':'演奏完成';
  $('report').textContent=[song.title+' · '+diffs[diff],session.score+' 分　'+(session.accuracy*100).toFixed(2)+'%',
    '最大连击 '+session.max+'　'+(cfg.infiniteLife?'无限生命':'生命 '+Math.round(session.hp)),...grades.map((g,i)=>g+'　'+session.counts[i])].join('\n');
}
function keyboard(e){
  if(!playing&&!paused)return;
  const press=e.type==='keydown';
  if(e.code==='Escape'&&press&&!e.repeat){e.preventDefault();if(paused)$('resume').onclick();else pause();return}
  if(!playing)return;
  session.shift=e.shiftKey;
  const lane=cfg.keys.indexOf(e.code);
  if(lane<0)return;
  e.preventDefault();
  if(e.repeat||session.down.has(lane)===press)return;
  const grade=session.input(lane,press,now());
  if(cfg.sfxEnabled&&press&&grade===4)sounds.play('empty',0,cfg.sfx);
}
window.addEventListener('keydown',keyboard);window.addEventListener('keyup',keyboard);
window.addEventListener('blur',pause);
document.addEventListener('visibilitychange',()=>{if(document.hidden)pause()});
function laneAt(x,y){
  const w=innerWidth,h=innerHeight,u=Math.min(w/8,h*.18),cx=w/2,line=h*.84,top=h*.14;
  const p=Math.max(0,Math.min(1.25,(y-top)/(line-top)));
  const lane=Math.floor((x-cx)/(u*(.25+.75*p))+3.5);
  return lane>=0&&lane<7?lane:-1;
}
function mouseDown(e){
  if(!playing||cfg.control!=='mouse'||e.button!==0||e.target!==canvas||mouseButton)return;
  e.preventDefault();mouseButton=true;
  const lane=laneAt(e.clientX,e.clientY);mouseLane=lane;
  if(lane<0)return;
  mouseHeld=lane;
  const grade=session.input(lane,true,now());
  if(cfg.sfxEnabled&&grade===4)sounds.play('empty',0,cfg.sfx);
}
function mouseMove(e){
  if(!playing||cfg.control!=='mouse')return;
  const lane=laneAt(e.clientX,e.clientY);mouseLane=lane;
  if(!mouseButton||lane===mouseHeld)return;
  if(lane>=0){
    const grade=session.input(lane,true,now());
    if(cfg.sfxEnabled&&grade===4)sounds.play('empty',0,cfg.sfx);
  }
  if(mouseHeld>=0)session.input(mouseHeld,false,now());
  mouseHeld=lane;
}
function mouseUp(e){
  if(!playing||cfg.control!=='mouse'||e.button!==0||!mouseButton)return;
  mouseButton=false;
  if(mouseHeld>=0)session.input(mouseHeld,false,now());
  mouseHeld=-1;mouseLane=laneAt(e.clientX,e.clientY);
}
canvas.addEventListener('mousedown',mouseDown);
window.addEventListener('mousemove',mouseMove);
window.addEventListener('mouseup',mouseUp);
canvas.addEventListener('contextmenu',e=>{if(playing&&cfg.control==='mouse')e.preventDefault()});
function loop(){
  cancelAnimationFrame(frame);
  if(!playing)return;
  const rafStart=performance.now();
  if(window.gdream&&lastRafStart){
    const gap=rafStart-lastRafStart;
    if(gap>28){stageSlowFrames++;stageFastFrames=0}
    else if(gap<20){stageFastFrames++;stageSlowFrames=Math.max(0,stageSlowFrames-1)}
    if(stageSlowFrames>=3)stageQuality=.72;
    if(stageFastFrames>=120)stageQuality=1;
  }
  lastRafStart=rafStart;
  const t=now();session.tick(t);draw(t);
  const completed=performance.now();
  stagePerfAt[stagePerfIndex]=completed;
  stagePerfRaf[stagePerfIndex]=rafStart;
  stagePerfCpu[stagePerfIndex]=completed-rafStart;
  stagePerfIndex=(stagePerfIndex+1)%stagePerfCapacity;
  stagePerfCount=Math.min(stagePerfCount+1,stagePerfCapacity);
  if(session.hp<=0||t>chart.end+.85)finish();
  else frame=requestAnimationFrame(loop);
}
function stagePercentile(values,p){
  if(!values.length)return 0;
  const sorted=values.slice().sort((a,b)=>a-b);
  return +sorted[Math.min(sorted.length-1,Math.floor((sorted.length-1)*p))].toFixed(2);
}
window.gdreamPerfSnapshot=()=>{
  const start=stagePerfCount===stagePerfCapacity?stagePerfIndex:0,raf=[],cpu=[];
  for(let i=0;i<stagePerfCount;i++){
    const k=(start+i)%stagePerfCapacity;
    if(i)raf.push(stagePerfRaf[k]-stagePerfRaf[(k+stagePerfCapacity-1)%stagePerfCapacity]);
    cpu.push(stagePerfCpu[k]);
  }
  const windowMs=stagePerfCount>1?Math.round(stagePerfAt[(start+stagePerfCount-1)%stagePerfCapacity]-stagePerfAt[start]):0;
  return {playing,paused,visibility:document.visibilityState,windowMs,frames:stagePerfCount,
    rafP50:stagePercentile(raf,.5),rafP95:stagePercentile(raf,.95),rafMax:stagePercentile(raf,1),
    over25:raf.filter(x=>x>25).length,over50:raf.filter(x=>x>50).length,
    jsP95:stagePercentile(cpu,.95),jsMax:stagePercentile(cpu,1),canvas:canvas.width+'x'+canvas.height,
    dpr:Math.min(devicePixelRatio||1,1),quality:stageQuality,songTime:playing?+now().toFixed(3):null};
};
window.gdreamPerfReport=()=>{
  const snapshot=window.gdreamPerfSnapshot();
  if(typeof window.gdreamGachaPerfSnapshot==='function')snapshot.gacha=window.gdreamGachaPerfSnapshot();
  const report=JSON.stringify(snapshot);
  if(window.gdream&&typeof window.gdream.perf==='function')window.gdream.perf(report);
  else console.info('[GDream perf]',report);
  return report;
};
function poly(points,fill,stroke,width=1){
  pen.beginPath();points.forEach(([x,y],i)=>i?pen.lineTo(x,y):pen.moveTo(x,y));
  if(fill){pen.closePath();pen.fillStyle=fill;pen.fill()}
  if(stroke){pen.strokeStyle=stroke;pen.lineWidth=width;pen.stroke()}
}
function holdSegmentLowerBound(time){
  let lo=0,hi=holdSegments.length;
  while(lo<hi){const mid=(lo+hi)>>>1;if(holdSegments[mid].from.t<time)lo=mid+1;else hi=mid}
  return lo;
}
function holdSegmentUpperBound(time){
  let lo=0,hi=holdSegments.length;
  while(lo<hi){const mid=(lo+hi)>>>1;if(holdSegments[mid].from.t<=time)lo=mid+1;else hi=mid}
  return lo;
}
function label(str,x,y,size,color='white',align='center'){
  pen.fillStyle=color;pen.textAlign=align;pen.font='bold '+size+'px Arial, sans-serif';pen.fillText(str,x,y);
}
function draw(t){
  // DHTML can run at 1.5x on a scaled 1440p desktop; a full-resolution
  // backing canvas then costs 2.25x the pixels per frame for little visible
  // benefit in the perspective playfield. Keep rendering at CSS resolution.
  const w=innerWidth,h=innerHeight;
  const hostScale=window.gdream?(stageQuality<1?.72: .82):1;
  const r=Math.min(devicePixelRatio||1,1)*hostScale;
  if(canvas.width!==Math.round(w*r)||canvas.height!==Math.round(h*r)){
    canvas.width=Math.round(w*r);canvas.height=Math.round(h*r);
  }
  pen.setTransform(r,0,0,r,0,0);
  const u=Math.min(w/8,h*.18),cx=w/2,line=h*.84,top=h*.14;
  if(!backgroundLayer||backgroundLayerW!==w||backgroundLayerH!==h||backgroundLayerR!==r){
    backgroundLayer=document.createElement('canvas');
    backgroundLayer.width=Math.round(w*r);backgroundLayer.height=Math.round(h*r);
    const bgPen=backgroundLayer.getContext('2d');
    bgPen.setTransform(r,0,0,r,0,0);
    drawGradient=bgPen.createLinearGradient(0,0,0,h);
    drawGradient.addColorStop(0,'#10112a');drawGradient.addColorStop(.4,'#402562');drawGradient.addColorStop(1,'#100c20');
    bgPen.fillStyle=drawGradient;bgPen.fillRect(0,0,w,h);
    for(let i=0;i<80;i++){
      bgPen.fillStyle=i%3?'#f5c2ff66':'#95dcff88';
      bgPen.fillRect((i*591.31)%w,(i*123.4)%h,2,2);
    }
    backgroundLayerW=w;backgroundLayerH=h;backgroundLayerR=r;drawW=w;drawH=h;
  }
  pen.drawImage(backgroundLayer,0,0,w,h);
  function pos(l,p){return [cx+(l-3)*u*(.25+.75*p),top+(line-top)*p]}
  function project(n){
    let q=1-(n.t-t)/cfg.travel;
    const p=q/(1.8-.8*Math.min(1,q));
    return pos(n.lane,p);
  }
  for(let i=0;i<7;i++){
    const l=i-.5;
    poly([pos(l,0),pos(l+1,0),pos(l+1,1.25),pos(l,1.25)],session.down.has(i)?'#625493':i%2?'#191633ed':'#100f24ed','#68618c');
    if(cfg.control==='mouse'&&mouseLane===i&&!session.down.has(i))poly([pos(l,0),pos(l+1,0),pos(l+1,1.25),pos(l,1.25)],'#c4ff5122','#c4ff51',2);
    const [x,y]=pos(i,1);
    pen.beginPath();pen.ellipse(x,y,u*.41,u*.125,0,0,Math.PI*2);
    pen.strokeStyle=session.down.has(i)?'#caff5b':'#afa9ff';pen.lineWidth=3;pen.stroke();
    label(cfg.control==='mouse'?String(i+1):keyName(cfg.keys[i]),x,y+h*.09,Math.min(18,u*.22),session.down.has(i)?'#caff5b':'#bdbad9');
  }
  poly([pos(-.5,1),pos(6.5,1)],null,'#faf9ff',2);
  pen.save();pen.beginPath();pen.rect(0,top,w,h-top);pen.clip();
  const firstHold=holdSegmentLowerBound(t-maxHoldSegmentDuration),lastHold=holdSegmentUpperBound(t+cfg.travel);
  for(let i=firstHold;i<lastHold;i++){
    const {hold,from:m,to:n}=holdSegments[i];
    if(n.t<t)continue;
    function edge(time,side){
      const f=(time-m.t)/(n.t-m.t||1);
      return project({lane:m.lane+f*(n.lane-m.lane)+side,t:time});
    }
    const lo=Math.max(t,m.t),hi=Math.min(t+cfg.travel,n.t);
    poly([edge(lo,-.32),edge(lo,.32),edge(hi,.32),edge(hi,-.32)],hold.active?'#45ffbcbb':'#39f2ac66','#67ffbd',2);
  }
  let prev;
  const visibleStart=noteLowerBound(session.notes,t-.55),visibleEnd=noteUpperBound(session.notes,t+cfg.travel);
  for(let i=visibleStart;i<visibleEnd;i++){
    const n=session.notes[i];if(n.done)continue;
    if(prev&&Math.abs(prev.t-n.t)<.001&&stageQuality>.7)poly([project(prev),project(n)],null,'white',2);
    prev=n;
  }
  for(let i=visibleEnd-1;i>=visibleStart;i--){
    const n=session.notes[i];if(n.done||n.t>t+cfg.travel)continue;
    const [x,y]=project(n),a=u*(.25+.75*(y-top)/(line-top))*(n.kind==='mid'?.24:.42);
    const col=n.flick?'#ff385f':n.hold?'#18e999':'#319bff';
    pen.shadowBlur=0;pen.shadowColor=col;
    pen.beginPath();pen.ellipse(x,y,a,a*.27,0,0,Math.PI*2);pen.fillStyle=col;pen.fill();
    pen.shadowBlur=0;pen.lineWidth=2;pen.strokeStyle='white';pen.stroke();
    poly([[x-a*.66,y-1],[x+a*.66,y-1]],null,'#ffffffbc',3);
    if(n.flick)poly([[x-a*.6,y-a*.35],[x,y-a*.87],[x+a*.6,y-a*.35]],null,col,6);
  }
  let write=0;
  for(let i=0;i<fx.length;i++)if(t-fx[i].t<.32)fx[write++]=fx[i];
  fx.length=write;
  if(stageQuality>.7)for(const f of fx){
    const p=(t-f.t)/.32,[x,y]=pos(f.n.lane,1);
    pen.globalAlpha=1-p;pen.fillStyle='#fcffaf';
    for(let i=0;i<12;i++)pen.fillRect(x+Math.cos(i*2.4)*u*p,y-u*p*(.4+i/7),5,5);
  }
  pen.globalAlpha=1;
  pen.restore();
  if(judge&&t-judge.t<.42){
    label(grades[judge.g],cx,h*.66,u*.33,colors[judge.g]);
    if(Math.abs(judge.dt)>.02&&judge.g!==4)label(judge.dt<0?'FAST':'LATE',cx,h*.7,16,judge.dt<0?'#61dfff':'#ff82c5');
  }
  label(session.combo,cx,h*.43,u*.58);label('COMBO',cx,h*.43+22,14,'#c4ff51');
  const size=Math.min(22,w/48);
  label(String(session.score).padStart(7,'0'),w*.04,h*.075,size,'white','left');
  label((session.accuracy*100).toFixed(2)+'%',cx,h*.075,size);
  if(duo.active)duo.hud(w,h,size,zero-ctx.currentTime);
  else label('LIFE '+(cfg.infiniteLife?'∞':Math.ceil(session.hp))+'　 ESC Ⅱ',w*.96,h*.075,size,'#c4ff51','right');
  pen.fillStyle='#52476b';pen.fillRect(0,0,w,5);pen.fillStyle='#c4ff51';pen.fillRect(0,0,w*Math.max(0,t)/Math.max(.1,chart.end),5);
}
