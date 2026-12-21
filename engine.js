"use strict";
const grades=['PERFECT','GREAT','GOOD','BAD','MISS'];
function noteLowerBound(notes,time){
  let lo=0,hi=notes.length;
  while(lo<hi){const mid=(lo+hi)>>>1;if(notes[mid].t<time)lo=mid+1;else hi=mid}
  return lo;
}
function noteUpperBound(notes,time){
  let lo=0,hi=notes.length;
  while(lo<hi){const mid=(lo+hi)>>>1;if(notes[mid].t<=time)lo=mid+1;else hi=mid}
  return lo;
}
function parseChart(raw){
  if(!Array.isArray(raw)) throw Error('需要 Bestdori 事件数组');
  const changes=raw.filter(e=>e.type==='BPM').sort((a,b)=>a.beat-b.beat);
  if(!changes.length) throw Error('缺少 BPM');
  let last={beat:0,time:0,bpm:changes[0].bpm};
  for(const c of changes){
    if(!Number.isFinite(c.bpm)||c.bpm<=0||!Number.isFinite(c.beat)) throw Error('BPM 无效');
    c.time=last.time+(c.beat-last.beat)*60/last.bpm;
    last=c;
  }
  function seconds(beat){
    let c=changes[0];
    for(const change of changes){if(change.beat>beat)break;c=change}
    return c.time+(beat-c.beat)*60/c.bpm;
  }
  const bgm=raw.find(e=>e.type==='System'&&/bgm.*\.(wav|mp3|ogg)$/i.test(e.data));
  const origin=bgm?seconds(bgm.beat):0;
  const notes=[],holds=[];
  function point(e,kind,hold){
    if(!Number.isFinite(e.beat)||!Number.isFinite(e.lane)||e.lane<0||e.lane>6||(!e.hidden&&!Number.isInteger(e.lane)))throw Error('音符坐标无效');
    const n={t:seconds(e.beat)-origin,lane:e.lane,flick:!!e.flick,kind,hold};
    if(!e.hidden)notes.push(n);
    return n;
  }
  for(const e of raw){
    if(e.type==='Directional')point({...e,flick:true},'tap'); else if(e.type==='Single')point(e,'tap');
    else if(e.type==='Slide'||e.type==='Long'){
      const h={active:false}, a=e.connections;
      if(!a||a.length<2||a[0].hidden||a[a.length-1].hidden)throw Error('长条端点无效');
      h.path=a.map((p,i)=>point(p,!i?'head':i===a.length-1?'tail':'mid',h));
      if(h.path.some((p,i)=>i&&p.t<h.path[i-1].t))throw Error('长条顺序无效');
      holds.push(h);
    }else if(!['System','BPM'].includes(e.type))throw Error('不支持的事件 '+e.type);
  }
  notes.sort((a,b)=>a.t-b.t);
  if(!notes.length)throw Error('空谱面');
  const markers=['ready','start','end'].map(key=>{
    const cue=raw.find(e=>e.type==='System'&&e.data==='cmd_fever_'+key+'.wav');
    if(!cue||!Number.isFinite(cue.beat))return -1;
    const time=seconds(cue.beat)-origin-1e-6;
    const index=notes.findIndex(n=>n.t>=time);
    return index<0?notes.length:index;
  });
  const [a,b,c]=markers;
  const fever=a>=0&&a<b&&b<c?markers:[.35,.55,.75].map(f=>Math.floor(notes.length*f));
  return {notes,holds,seconds,fever,end:notes[notes.length-1].t};
}
class Session{
  constructor(chart,config,feedback){
    Object.assign(this,chart,{config,feedback,combo:0,max:0,hp:100,points:0,total:0,counts:[0,0,0,0,0],down:new Set(),shift:false});
    this.limit=config.windows[4]/1000;this.noteCursor=0;this.activeHolds=new Set();
    for(const n of this.notes)n.done=false;
    for(const h of this.holds)h.active=false;
  }
  get accuracy(){return this.total?this.points/this.total:1}
  get score(){return Math.round(1000000*this.points/this.notes.length)}
  hit(n,delta,miss=false){
    const index=this.config.windows.findIndex(w=>Math.abs(delta*1000)<=w+1e-7);
    const g=miss||index<0?4:index;
    n.done=true;
    this.counts[g]++;this.total++;
    this.points+=[1,.8,.5,.2,0][g];
    this.combo=g<3?this.combo+1:0;
    this.max=Math.max(this.max,this.combo);
    if(!this.config.infiniteLife)this.hp=Math.min(100,Math.max(0,this.hp+[.5,.2,0,-5,-10][g]));
    if(n.hold){
      n.hold.active=g<4&&n.kind!=='tail';
      if(n.hold.active)this.activeHolds.add(n.hold);else this.activeHolds.delete(n.hold);
      n.hold.lane=n.lane;
      n.hold.lost=null;
    }
    this.feedback(n,g,delta);
    return g;
  }
  held(lane){
    return this.down.has(lane)||(this.config.adjacent&&(this.down.has(lane-1)||this.down.has(lane+1)));
  }
  input(lane,press,t,touch=false){
    this.tick(t);
    if(press)this.down.add(lane);else this.down.delete(lane);
    let best,distance=Infinity;
    const from=noteLowerBound(this.notes,t-this.limit),to=noteUpperBound(this.notes,t+this.limit);
    for(let i=from;i<to;i++){
      const n=this.notes[i];
      if(n.done||Math.abs(n.lane-lane)>(this.config.adjacent?1:0)||press===(n.kind==='tail'))continue;
      if(n.hold&&n.kind!=='head'&&!n.hold.active)continue;
      if(n.flick&&this.config.flick==='shift'&&!this.shift&&!touch)continue;
      const dt=Math.abs(t-n.t);
      // Only break a timing tie by lane, so simultaneous chords keep their own keys.
      if(dt<distance||(dt===distance&&n.lane===lane&&best.lane!==lane)){
        best=n;distance=dt;
      }
    }
    const grade=best?this.hit(best,t-best.t):4;
    this.tick(t);
    return grade;
  }
  tick(t){
    for(const h of this.activeHolds){
      if(!h.active)continue;
      if(this.held(h.lane))h.lost=null;
      else if(h.lost==null)h.lost=t;
      else if(t-h.lost>.11){h.active=false;this.activeHolds.delete(h)}
    }
    const from=noteLowerBound(this.notes,t-this.limit),to=noteUpperBound(this.notes,t+this.limit);
    for(let i=this.noteCursor;i<from;i++){
      const n=this.notes[i];if(!n.done)this.hit(n,t-n.t,true);
    }
    this.noteCursor=Math.max(this.noteCursor,from);
    for(let i=from;i<to;i++){
      const n=this.notes[i];
      if(n.done)continue;
      const h=n.hold;
      if(h&&h.active&&n.kind!=='head'){
        if(h.active&&n.kind==='mid'&&this.held(n.lane)&&t>=n.t&&t-n.t<=this.limit)this.hit(n,0);
      }
      if(!n.done&&t-n.t>this.limit)this.hit(n,t-n.t,true);
    }
  }
}
if(typeof module!=='undefined')module.exports={parseChart,Session};
