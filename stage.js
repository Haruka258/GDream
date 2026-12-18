"use strict";
const canvas=$('stage'),pen=canvas.getContext('2d');
let session,buffer,source,zero,playing=false,paused=false,fx=[],judge,frame;
let mouseHeld=-1,mouseLane=-1,mouseButton=false;
const colors=['#ffed84','#ff83cf','#60f7da','#b699ff','#ff567b'];
function now(){return ctx.currentTime-zero-cfg.offset/1000}
function start(buf,delay){
  cancelAnimationFrame(frame);
  if(source)source.stop();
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
$('retry').onclick=()=>start(buffer);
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
  const t=now();session.tick(t);draw(t);
  if(session.hp<=0||t>chart.end+.85)finish();
  else frame=requestAnimationFrame(loop);
}
function poly(points,fill,stroke,width=1){
  pen.beginPath();points.forEach(([x,y],i)=>i?pen.lineTo(x,y):pen.moveTo(x,y));
  if(fill){pen.closePath();pen.fillStyle=fill;pen.fill()}
  if(stroke){pen.strokeStyle=stroke;pen.lineWidth=width;pen.stroke()}
}
function label(str,x,y,size,color='white',align='center'){
  pen.fillStyle=color;pen.textAlign=align;pen.font='bold '+size+'px Arial, sans-serif';pen.fillText(str,x,y);
}
function draw(t){
  const w=innerWidth,h=innerHeight,r=Math.min(devicePixelRatio||1,2);
  if(canvas.width!==Math.round(w*r)||canvas.height!==Math.round(h*r)){
    canvas.width=Math.round(w*r);canvas.height=Math.round(h*r);
  }
  pen.setTransform(r,0,0,r,0,0);
  const u=Math.min(w/8,h*.18),cx=w/2,line=h*.84,top=h*.14;
  const bg=pen.createLinearGradient(0,0,0,h);
  bg.addColorStop(0,'#10112a');bg.addColorStop(.4,'#402562');bg.addColorStop(1,'#100c20');
  pen.fillStyle=bg;pen.fillRect(0,0,w,h);
  for(let i=0;i<80;i++){
    pen.fillStyle=i%3?'#f5c2ff66':'#95dcff88';pen.fillRect((i*591.31)%w,(i*123.4+h+t*16)%h,2,2);
  }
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
  for(const hold of session.holds){
    const a=hold.path;
    for(let i=1;i<a.length;i++){
      let m=a[i-1],n=a[i];
      if(n.t<t||m.t>t+cfg.travel)continue;
      function edge(time,side){
        const f=(time-m.t)/(n.t-m.t||1);
        return project({lane:m.lane+f*(n.lane-m.lane)+side,t:time});
      }
      const lo=Math.max(t,m.t),hi=Math.min(t+cfg.travel,n.t);
      poly([edge(lo,-.32),edge(lo,.32),edge(hi,.32),edge(hi,-.32)],hold.active?'#45ffbcbb':'#39f2ac66','#67ffbd',2);
    }
  }
  let prev;
  for(const n of session.notes){
    if(n.done||n.t<t-.55)continue;
    if(n.t>t+cfg.travel)break;
    if(prev&&Math.abs(prev.t-n.t)<.001)poly([project(prev),project(n)],null,'white',2);
    prev=n;
  }
  for(let i=session.notes.length-1;i>=0;i--){
    const n=session.notes[i];if(n.done||n.t>t+cfg.travel)continue;
    const [x,y]=project(n),a=u*(.25+.75*(y-top)/(line-top))*(n.kind==='mid'?.24:.42);
    const col=n.flick?'#ff385f':n.hold?'#18e999':'#319bff';
    pen.shadowBlur=13;pen.shadowColor=col;
    pen.beginPath();pen.ellipse(x,y,a,a*.27,0,0,Math.PI*2);pen.fillStyle=col;pen.fill();
    pen.shadowBlur=0;pen.lineWidth=2;pen.strokeStyle='white';pen.stroke();
    poly([[x-a*.66,y-1],[x+a*.66,y-1]],null,'#ffffffbc',3);
    if(n.flick)poly([[x-a*.6,y-a*.35],[x,y-a*.87],[x+a*.6,y-a*.35]],null,col,6);
  }
  fx=fx.filter(f=>t-f.t<.32);
  for(const f of fx){
    const p=(t-f.t)/.32,[x,y]=pos(f.n.lane,1);
    pen.globalAlpha=1-p;pen.fillStyle='#fcffaf';
    for(let i=0;i<12;i++)pen.fillRect(x+Math.cos(i*2.4)*u*p,y-u*p*(.4+i/7),5,5);
  }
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
