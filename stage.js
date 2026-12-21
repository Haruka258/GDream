"use strict";
const canvas=$('stage'),pen=canvas.getContext('2d',{alpha:false});
let session,buffer,source,zero,playing=false,paused=false,fx=[],judge,frame,holdSegments=[],maxHoldSegmentDuration=0;
let mouseLane=-1;
const contacts=new Map(),laneOwners=new Uint8Array(7);
function resetContacts(){
  contacts.clear();laneOwners.fill(0);mouseLane=-1;
}
// Multiple fingers (or a keyboard and a finger) may share a lane. Only
// the first press and last release should reach the judgement engine.
function contact(id,lane,touch=false,cancel=false){
  if(session.auto)return;
  const old=contacts.get(id)??-1;
  if(lane===null)contacts.delete(id);else contacts.set(id,lane);
  if(old===lane)return;
  const t=now();
  if(lane!==null&&lane>=0&&laneOwners[lane]++===0){
    const grade=session.input(lane,true,t,touch);
    if(grade<4&&!duo.active)scores.used(touch?4:id==='mouse'?2:1);
    if(cfg.sfxEnabled&&grade===4)sounds.play('empty',0,cfg.sfx);
  }
  if(old>=0&&--laneOwners[old]===0){
    if(cancel)session.down.delete(old);
    else if(session.input(old,false,t,touch)<4&&!duo.active)scores.used(touch?4:id==='mouse'?2:1);
  }
}
// CEF off-screen rendering pays for dirty pixels after JS has returned. Keep a
// 1:1 copy of the static board, and erase only last frame's moving content.
let board,stageQuality=1,lastRafStart=0,stageChecks=0,stageMissed=0,stageResizes=0;
const stagePerfCapacity=2400,stagePerfGap=new Float64Array(stagePerfCapacity);
const stagePerfCpu=new Float64Array(stagePerfCapacity);
let stagePerfIndex=0,stagePerfCount=0;
const colors=['#ffed84','#ff83cf','#60f7da','#b699ff','#ff567b'];
function now(){return ctx.currentTime-zero-cfg.offset/1000}
// A native viewport cap is opt-in. A mouse or touch playfield always stays 1:1.
let stageSerial=0;
const cabinetInput={presses:0,onLane:0,releases:0};
$('stagePause').onclick=()=>{if(!duo.active)pause()};
window.gdreamStagePause=id=>{if(id===stageSerial&&playing&&!duo.active)pause()};
window.gdreamStageTouch=(id,phase,x,y,w,h)=>{
  if(id!==stageSerial||!playing||cfg.control!=='touch'||w<=0||h<=0)return;
  if(phase===0){cabinetInput.releases++;contact('cabinet',null,true);return}
  if(phase===2&&!contacts.has('cabinet'))return;
  const lane=laneAt(x*innerWidth/w,y*innerHeight/h);
  if(phase===1){cabinetInput.presses++;if(lane>=0)cabinetInput.onLane++}
  contact('cabinet',lane,true);
};
function stageLive(active){
  stageSerial++;
  const native=typeof window.gdream?.stage==='function';
  $('stagePause').hidden=!active||duo.active||native;
  const embedded=!!window.gdream;
  if(!embedded)return;
  document.body.classList.toggle('gd-stage',active);
  if(native)window.gdream.stage(active&&cfg.control==='keyboard',active,active&&cfg.control==='touch',stageSerial);
}
function start(buf,delay,auto=false){
  auto=auto===true&&!duo.active;
  cancelAnimationFrame(frame);
  if(source)source.stop();
  stagePerfIndex=stagePerfCount=0;
  stageQuality=1;stageChecks=stageMissed=stageResizes=lastRafStart=0;
  if(board){board.score=null;board.idle=false}
  buffer=buf;fx=[];judge=null;resetContacts();
  if(!duo.active)scores.begin(auto);
  const config=duo.active?{...cfg,infiniteLife:true,flick:'tap',windows:defaults.windows}:{...cfg,...(cfg.control!=='keyboard'?{flick:'tap'}:{})};
  session=new Session(chart,config,(n,g,dt)=>{
    if(duo.active)duo.hit(n,g,dt);else if(!auto)scores.record(g);
    const t=now();
    if(auto&&t-n.t>.12)return; // don't replay a burst of stale sounds after a hitch
    judge={t,g,dt};
    if(g<4){
      fx.push({n,t});
      if(cfg.sfxEnabled)sounds.play(n.flick?'flick':n.kind,g,cfg.sfx);
    }
  });
  session.auto=auto;
  if(auto)session.litUntil=new Float64Array(7).fill(-Infinity);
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
  playing=true;paused=false;stageLive(true);ctx.resume();
  source=ctx.createBufferSource();source.buffer=buf;source.connect(gain);
  zero=ctx.currentTime+(duo.active?delay:Math.max(1.6,cfg.travel-chart.notes[0].t-cfg.offset/1000));
  source.start(zero);loop();
}
function pause(){
  if(!playing)return;
  resetContacts();
  if(duo.active){session.down.clear();session.shift=false;return}
  cancelAnimationFrame(frame);playing=false;paused=true;stageLive(false);ctx.suspend();
  session.down.clear();session.shift=false;
  $('heading').textContent=session.auto?'自动演奏暂停':'演奏暂停';$('report').textContent=song.title+'\n'+diffs[diff]+'　·　'+session.score;
  $('overlay').hidden=$('resume').hidden=false;
}
$('resume').onclick=()=>{
  if(!paused)return;
  lastRafStart=0;paused=false;playing=true;stageLive(true);$('overlay').hidden=true;ctx.resume();loop();
};
$('retry').onclick=async()=>{
  const mode=await readyPanel.ask(paused||session.hp<=0);
  if(mode)start(buffer,undefined,mode==='auto');
};
$('back').onclick=()=>{
  cancelAnimationFrame(frame);if(source)source.stop();source=null;buffer=null;ctx.resume();
  resetContacts();
  playing=paused=false;stageLive(false);canvas.hidden=$('overlay').hidden=true;$('home').hidden=false;
};
function finish(){
  stageLive(false);
  resetContacts();
  if(duo.active){playing=false;source.stop();duo.finish();return}
  playing=false;source.stop();$('overlay').hidden=false;$('resume').hidden=true;
  if(session.auto){
    $('heading').textContent='自动演奏结束';
    $('report').textContent=song.title+' · '+diffs[diff]+'\nAUTO　·　'+session.total+' NOTES\n不计入排行榜，不消耗体力，未获得星石';
    return;
  }
  scores.finish(session);
  $('heading').textContent=session.hp<=0?'生命耗尽':session.max===session.notes.length?'FULL COMBO':'演奏完成';
  $('report').textContent=[song.title+' · '+diffs[diff],session.score+' 分　'+(session.accuracy*100).toFixed(2)+'%',
    '最大连击 '+session.max+'　'+(cfg.infiniteLife?'无限生命':'生命 '+lifePoints(session.hp)+'/1000'),...grades.map((g,i)=>g+'　'+session.counts[i])].join('\n');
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
  if(!e.repeat)contact(e.code,press?lane:null);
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
// Handle real touch in every mode. In touch mode also accept mouse-only
// hosts that translate touchscreen input before it reaches the web view.
function mouseDown(e){
  if(!playing||cfg.control==='keyboard'||e.button!==0||e.target!==canvas||
     contacts.has('mouse')||e.sourceCapabilities?.firesTouchEvents)return;
  e.preventDefault();mouseLane=laneAt(e.clientX,e.clientY);
  contact('mouse',mouseLane);
}
function mouseMove(e){
  if(!playing||cfg.control==='keyboard'||e.sourceCapabilities?.firesTouchEvents)return;
  mouseLane=laneAt(e.clientX,e.clientY);
  if(contacts.has('mouse'))contact('mouse',mouseLane);
}
function mouseUp(e){
  if(!playing||e.button!==0||!contacts.has('mouse')||e.sourceCapabilities?.firesTouchEvents)return;
  contact('mouse',null);mouseLane=laneAt(e.clientX,e.clientY);
}
canvas.addEventListener('mousedown',mouseDown);
window.addEventListener('mousemove',mouseMove);
window.addEventListener('mouseup',mouseUp);
canvas.addEventListener('contextmenu',e=>{if(playing)e.preventDefault()});
if(window.PointerEvent){
  canvas.addEventListener('pointerdown',e=>{
    if(!playing||e.pointerType==='mouse')return;
    e.preventDefault();
    contact(e.pointerId,laneAt(e.clientX,e.clientY),true);
    try{canvas.setPointerCapture(e.pointerId)}catch(err){}
  });
  canvas.addEventListener('pointermove',e=>{
    if(playing&&contacts.has(e.pointerId))contact(e.pointerId,laneAt(e.clientX,e.clientY),true);
  });
  for(const type of ['pointerup','pointercancel','lostpointercapture']){
    canvas.addEventListener(type,e=>{
      if(playing&&contacts.has(e.pointerId))contact(e.pointerId,null,true,type!=='pointerup');
    });
  }
}else{
  for(const type of ['touchstart','touchmove','touchend','touchcancel']){
    canvas.addEventListener(type,e=>{
      if(!playing)return;
      if(e.cancelable)e.preventDefault();
      for(let i=0;i<e.changedTouches.length;i++){
        const f=e.changedTouches[i];
        if(type!=='touchstart'&&!contacts.has(f.identifier))continue;
        const up=type==='touchend'||type==='touchcancel';
        contact(f.identifier,up?null:laneAt(f.clientX,f.clientY),true,type==='touchcancel');
      }
    },{passive:false});
  }
}
// Advance through the sorted chart once, not through the manual MISS window.
function playAutomatic(t){
  const s=session;
  s.down.clear();
  while(s.noteCursor<s.notes.length&&s.notes[s.noteCursor].t<=t){
    const n=s.notes[s.noteCursor++];
    s.hit(n,0);
    s.litUntil[n.lane]=n.t+.085;
  }
  for(const hold of s.activeHolds)s.down.add(hold.lane);
  for(let lane=0;lane<7;lane++)if(s.litUntil[lane]>t)s.down.add(lane);
}
function loop(){
  if(!playing)return;
  const rafStart=performance.now(),gap=lastRafStart?rafStart-lastRafStart:0;
  lastRafStart=rafStart;
  // Do not reallocate both canvases on a single hitch, pause, or every few
  // seconds on a slow machine. Allow one step down per song under sustained load.
  if(window.gdream&&stageQuality===1&&gap>0){
    // A steady 30 Hz host is not a performance collapse.
    if(gap>40)stageMissed++;
    if(++stageChecks===60){
      if(stageMissed>=12&&canvas.width*canvas.height>640000)stageQuality=.8;
      stageChecks=stageMissed=0;
    }
  }
  const t=now();
  if(session.auto)playAutomatic(t);else session.tick(t);
  draw(t);
  stagePerfGap[stagePerfIndex]=gap;
  stagePerfCpu[stagePerfIndex]=performance.now()-rafStart;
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
    if(i&&stagePerfGap[k])raf.push(stagePerfGap[k]);
    cpu.push(stagePerfCpu[k]);
  }
  const windowMs=Math.round(raf.reduce((a,b)=>a+b,0));
  return {playing,paused,visibility:document.visibilityState,windowMs,frames:stagePerfCount,
    rafP50:stagePercentile(raf,.5),rafP95:stagePercentile(raf,.95),rafMax:stagePercentile(raf,1),
    over25:raf.filter(x=>x>25).length,over50:raf.filter(x=>x>50).length,
    jsP95:stagePercentile(cpu,.95),jsMax:stagePercentile(cpu,1),canvas:canvas.width+'x'+canvas.height,
    dpr:Math.min(devicePixelRatio||1,1),viewport:innerWidth+'x'+innerHeight,resizes:stageResizes,quality:stageQuality,songTime:playing?+now().toFixed(3):null};
};
window.gdreamPerfReport=()=>{
  const snapshot=window.gdreamPerfSnapshot();
  snapshot.input={mode:cfg.control,...cabinetInput};
  if(typeof window.gdreamGachaPerfSnapshot==='function')snapshot.gacha=window.gdreamGachaPerfSnapshot();
  if(typeof window.gdreamBridgeStats==='function')snapshot.bridge=window.gdreamBridgeStats();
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
// Display tenths of the 100-point engine gauge. Keep scoring and KO unchanged.
function lifePoints(value){return Math.max(0,Math.min(1000,Math.round(value*10)))}
function paintLife(b,hp){
  const {w,h,sx,sy}=b,infinite=cfg.infiniteLife;
  const reserve=$('stagePause').hidden?0:(w<=600?52:92);
  // Stay above the rail repaint boundary, including at the 540px CEF cap.
  const available=w*(w<520?.56:.39)-reserve;
  const scale=Math.max(.25,Math.min(Math.max(1,h/780),(h*.14-17)/54,available/220));
  const width=Math.max(1,Math.round(220*scale*sx)),height=Math.max(1,Math.round(54*scale*sy));
  const x=Math.round((w*.975-reserve)*sx)-width;
  const y=Math.max(Math.ceil(7*sy),Math.round(h*.072*sy-height/2));
  const key=[width,height,hp,infinite].join(':');
  const tile=b.life||(b.life=document.createElement('canvas'));
  if(b.lifeKey!==key){
    b.lifeKey=key;
    tile.width=width;tile.height=height;
    const g=tile.getContext('2d');
    g.scale(width/220,height/54);
    // One continuous silhouette, with a sloping inset for the counter.
    g.beginPath();g.moveTo(5,1);g.lineTo(215,1);g.quadraticCurveTo(219,1,219,5);
    g.lineTo(219,48);g.quadraticCurveTo(219,53,214,53);g.lineTo(110,53);
    g.quadraticCurveTo(105,53,104,49);g.lineTo(101,35);g.quadraticCurveTo(100,32,97,32);
    g.lineTo(5,32);g.quadraticCurveTo(1,32,1,28);g.lineTo(1,5);g.quadraticCurveTo(1,1,5,1);
    g.closePath();g.fillStyle='#fff';g.fill();g.strokeStyle='#cdd4e4';g.lineWidth=1.25;g.stroke();
    const heart=g.createLinearGradient(10,7,19,24);
    heart.addColorStop(0,'#abff58');heart.addColorStop(.5,'#33ee16');heart.addColorStop(1,'#09bc0c');
    g.fillStyle=heart;g.beginPath();g.moveTo(15.5,25);
    g.bezierCurveTo(12,22,5,17,6,11);g.bezierCurveTo(7,5,13,6,15.5,10);
    g.bezierCurveTo(19,5,25,6,25,12);g.bezierCurveTo(25,17,20,22,15.5,25);g.fill();
    g.beginPath();g.moveTo(33,5.5);g.lineTo(209,5.5);g.arcTo(213,5.5,213,10,4);
    g.lineTo(213,22);g.arcTo(213,26,209,26,4);g.lineTo(33,26);
    g.arcTo(29,26,29,22,4);g.lineTo(29,10);g.arcTo(29,5.5,33,5.5,4);g.closePath();
    g.fillStyle='#e1e6ea';g.fill();g.save();g.clip();
    const filled=infinite?184:184*hp/1000;
    g.fillStyle='#1eb624';g.fillRect(29,5,filled,22);
    g.fillStyle='#3cff39';g.fillRect(29,5,filled,11);
    g.fillStyle='#92ff80';g.fillRect(29,6,filled,1.5);
    g.restore();g.strokeStyle='#368542';g.lineWidth=1.6;g.stroke();
    g.textAlign='right';g.textBaseline='middle';g.fillStyle='#12bb14';
    if(infinite){g.font='bold 25px Arial';g.fillText('∞',212,42)}
    else{
      g.font='bold 15px Arial';g.fillText('1000',212,42);
      const slash=211-g.measureText('1000').width;
      g.fillStyle='#77838e';g.fillText('/',slash,42);
      g.fillStyle='#12bb14';g.fillText(String(hp),slash-5,42);
    }
  }
  pen.save();pen.setTransform(1,0,0,1,0,0);pen.drawImage(tile,x,y);pen.restore();
}
function paintLane(g,b,i,down,hover){
  const {cx,u,top,line,h}=b;
  const a=i-3.5,base=top+(line-top)*1.25;
  g.beginPath();
  g.moveTo(cx+u*.25*a,top);g.lineTo(cx+u*.25*(a+1),top);
  g.lineTo(cx+u*1.1875*(a+1),base);g.lineTo(cx+u*1.1875*a,base);
  g.closePath();
  g.fillStyle=down?'#625493':hover?'#c4ff5122':i%2?'#191633ed':'#100f24ed';
  g.fill();g.lineWidth=hover?2:1;g.strokeStyle=hover?'#c4ff51':'#68618c';g.stroke();
  const x=cx+(i-3)*u;
  g.beginPath();g.ellipse(x,line,u*.41,u*.125,0,0,Math.PI*2);
  g.strokeStyle=down?'#caff5b':'#afa9ff';g.lineWidth=3;g.stroke();
  g.fillStyle=down?'#caff5b':'#bdbad9';g.textAlign='center';
  g.font='bold '+Math.min(18*b.fontScale,u*.22)+'px Arial, sans-serif';
  g.fillText(b.names[i],x,line+h*.09);
}
function paintLine(g,b,first,last){
  g.beginPath();g.moveTo(b.cx+(first-3.5)*b.u,b.line);g.lineTo(b.cx+(last-2.5)*b.u,b.line);
  g.strokeStyle='#faf9ff';g.lineWidth=2;g.stroke();
}
function prepareBoard(w,h){
  const r=window.gdream?Math.min(1,Math.sqrt(921600/(w*h)))*stageQuality:Math.min(devicePixelRatio||1,1);
  const width=Math.max(1,Math.round(w*r)),height=Math.max(1,Math.round(h*r));
  if(board&&board.w===w&&board.h===h&&board.image.width===width&&board.image.height===height&&
     board.control===cfg.control&&board.keys.every((k,i)=>k===cfg.keys[i]))return board;
  if(canvas.width!==width||canvas.height!==height){
    canvas.width=width;canvas.height=height;stageResizes++;
  }
  const image=board?board.image:document.createElement('canvas');
  image.width=width;image.height=height;
  const g=image.getContext('2d',{alpha:false});
  const b=board={image,w,h,sx:width/w,sy:height/h,fontScale:window.gdream?Math.max(1,h/1080):1,u:Math.min(w/8,h*.18),cx:w/2,line:h*.84,top:h*.14,
    control:cfg.control,keys:cfg.keys.slice(),names:cfg.keys.map((k,i)=>cfg.control!=='keyboard'?String(i+1):keyName(k)),
    left:0,right:w,bottom:h,score:null,progress:-1};
  g.setTransform(b.sx,0,0,b.sy,0,0);
  const gradient=g.createLinearGradient(0,0,0,h);
  gradient.addColorStop(0,'#10112a');gradient.addColorStop(.4,'#402562');gradient.addColorStop(1,'#100c20');
  g.fillStyle=gradient;g.fillRect(0,0,w,h);
  for(let i=0;i<80;i++){
    g.fillStyle=i%3?'#f5c2ff66':'#95dcff88';
    g.fillRect((i*591.31)%w,(i*123.4)%h,2,2);
  }
  for(let i=0;i<7;i++)paintLane(g,b,i,false,false);
  paintLine(g,b,0,6);
  return b;
}
function restoreBoard(b,x,y,right,bottom){
  // Use integer source and destination pixels. A fractional resample of a
  // large cached background is surprisingly expensive in CEF's CPU path.
  const l=Math.max(0,Math.floor(x*b.sx)-2),t=Math.max(0,Math.floor(y*b.sy)-2);
  const w=Math.min(canvas.width,Math.ceil(right*b.sx)+2)-l,h=Math.min(canvas.height,Math.ceil(bottom*b.sy)+2)-t;
  if(w>0&&h>0)pen.drawImage(b.image,l,t,w,h,l,t,w,h);
}
function draw(t){
  const w=innerWidth,h=innerHeight;
  if(!w||!h)return;
  const b=prepareBoard(w,h),{u,cx,line,top}=b;
  const firstHold=holdSegmentLowerBound(t-maxHoldSegmentDuration),lastHold=holdSegmentUpperBound(t+cfg.travel);
  const visibleStart=noteLowerBound(session.notes,t-.55),visibleEnd=noteUpperBound(session.notes,t+cfg.travel);
  const full=duo.active||h<400||w<600;
  const accuracy=session.accuracy,hp=lifePoints(session.hp);
  const hud=full||b.score!==session.score||b.accuracy!==accuracy||b.hp!==hp||b.infinite!==cfg.infiniteLife;
  const progress=Math.min(canvas.width,Math.floor(canvas.width*Math.max(0,t)/Math.max(.1,chart.end)));
  const active=full||session.down.size||(cfg.control==='mouse'&&mouseLane>=0)||fx.length||
    (judge&&t-judge.t<.42)||visibleStart<visibleEnd||firstHold<lastHold;
  const field=active||!b.idle||b.combo!==session.combo;
  // During the lead-in and long rests keep ticking the audio clock and the
  // judgement engine without submitting unchanged frames to the DHTML texture.
  if(!field&&!hud&&b.progress===progress)return;
  pen.setTransform(1,0,0,1,0,0);
  if(full||b.score===null)pen.drawImage(b.image,0,0);
  else{
    if(field)restoreBoard(b,b.left,top-3,b.right,b.bottom);
    if(hud)restoreBoard(b,0,0,w,top-6);
  }
  pen.setTransform(b.sx,0,0,b.sy,0,0);
  if(field){
    b.idle=!active;b.combo=session.combo;
    // Combo and judgement text share the middle of the moving strip. Bounds
    // below also cover the two endpoints of a chord or a long slide.
    b.left=cx-u*1.2;b.right=cx+u*1.2;b.bottom=h*.71+24;
    function dirty(x,r,y){
      b.left=Math.min(b.left,x-r);b.right=Math.max(b.right,x+r);b.bottom=Math.max(b.bottom,y);
    }
    for(let i=0;i<7;i++){
      const down=session.down.has(i),hover=!down&&cfg.control==='mouse'&&mouseLane===i;
      if(!down&&!hover)continue;
      paintLane(pen,b,i,down,hover);paintLine(pen,b,i,i);
      dirty(cx+(i-3)*u,u*1.2+4,h);
      dirty(cx+(i-3)*u*.25,u*.125+4,h);
    }
    function project(lane,time){
      const q=1-(time-t)/cfg.travel,p=q/(1.8-.8*Math.min(1,q));
      return [cx+(lane-3)*u*(.25+.75*p),top+(line-top)*p];
    }
    pen.save();pen.beginPath();pen.rect(0,top,w,h-top);pen.clip();
    for(let i=firstHold;i<lastHold;i++){
      const {hold,from:m,to:n}=holdSegments[i];
      if(n.t<t)continue;
      function edge(time,side){
        const f=(time-m.t)/(n.t-m.t||1);
        const pt=project(m.lane+f*(n.lane-m.lane)+side,time);
        dirty(pt[0],3,pt[1]+3);
        return pt;
      }
      const lo=Math.max(t,m.t),hi=Math.min(t+cfg.travel,n.t);
      poly([edge(lo,-.32),edge(lo,.32),edge(hi,.32),edge(hi,-.32)],hold.active?'#45ffbcbb':'#39f2ac66','#67ffbd',2);
    }
    let prev;
    for(let i=visibleStart;i<visibleEnd;i++){
      const n=session.notes[i];if(n.done)continue;
      if(prev&&Math.abs(prev.t-n.t)<.001)poly([project(prev.lane,prev.t),project(n.lane,n.t)],null,'white',2);
      prev=n;
    }
    for(let i=visibleEnd-1;i>=visibleStart;i--){
      const n=session.notes[i];if(n.done)continue;
      const [x,y]=project(n.lane,n.t),a=u*(.25+.75*(y-top)/(line-top))*(n.kind==='mid'?.24:.42);
      const col=n.flick?'#ff385f':n.hold?'#18e999':'#319bff';
      dirty(x,a+4,y+a*.27+4);
      pen.beginPath();pen.ellipse(x,y,a,a*.27,0,0,Math.PI*2);pen.fillStyle=col;pen.fill();
      pen.lineWidth=2;pen.strokeStyle='white';pen.stroke();
      pen.beginPath();pen.moveTo(x-a*.66,y-1);pen.lineTo(x+a*.66,y-1);
      pen.strokeStyle='#ffffffbc';pen.lineWidth=3;pen.stroke();
      if(n.flick)poly([[x-a*.6,y-a*.35],[x,y-a*.87],[x+a*.6,y-a*.35]],null,col,6);
    }
    let write=0;
    for(let i=0;i<fx.length;i++)if(t-fx[i].t<.32)fx[write++]=fx[i];
    fx.length=write;
    for(const f of fx){
      const p=(t-f.t)/.32,x=cx+(f.n.lane-3)*u,y=line;
      dirty(x,u+6,y+6);
      pen.globalAlpha=1-p;pen.fillStyle='#fcffaf';
      for(let i=0;i<12;i++)pen.fillRect(x+Math.cos(i*2.4)*u*p,y-u*p*(.4+i/7),5,5);
    }
    pen.globalAlpha=1;
    pen.restore();
    if(judge&&t-judge.t<.42){
      label(grades[judge.g],cx,h*.66,u*.33,colors[judge.g]);
      if(Math.abs(judge.dt)>.02&&judge.g!==4)label(judge.dt<0?'FAST':'LATE',cx,h*.7,16*b.fontScale,judge.dt<0?'#61dfff':'#ff82c5');
    }
    label(session.combo,cx,h*.43,u*.58);label('COMBO',cx,h*.43+22*b.fontScale,14*b.fontScale,'#c4ff51');
  }
  if(hud){
    b.score=session.score;b.accuracy=accuracy;b.hp=hp;b.infinite=cfg.infiniteLife;
    const compact=!duo.active&&w<520;
    const size=compact?Math.max(10,w/36):Math.min(22*b.fontScale,w/48);
    label(session.auto?(compact?'AUTO':'AUTO · 自动演奏'):String(session.score).padStart(7,'0'),w*.04,h*.075,size,session.auto?'#c4ff51':'white','left');
    label((accuracy*100).toFixed(2)+'%',compact?w*.31:cx,h*.075,size);
    if(duo.active)duo.hud(w,h,size,zero-ctx.currentTime);
    else paintLife(b,hp);
  }
  if(hud||progress!==b.progress){
    const x=hud||b.progress>progress?0:b.progress;
    // Physical pixel edges keep successive partial fills seam-free.
    pen.setTransform(1,0,0,1,0,0);
    const height=Math.max(1,Math.round(5*b.sy));
    if(!x){pen.fillStyle='#52476b';pen.fillRect(0,0,canvas.width,height)}
    pen.fillStyle='#c4ff51';pen.fillRect(x,0,progress-x,height);b.progress=progress;
  }
}
