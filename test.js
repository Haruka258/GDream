const assert=require('node:assert/strict');
const {parseChart,Session}=require('./engine');
const config={windows:[65,105,145,180,210],flick:'tap'};
const run=(chart,c=config)=>new Session(chart,c,()=>{});
const fixture=[{type:'BPM',beat:0,bpm:120},{type:'BPM',beat:8,bpm:60},
  ...Array.from({length:12},(_,i)=>({type:'Single',beat:4+i,lane:(i+1)%7})),
  {type:'Slide',connections:[{beat:16,lane:1},{beat:17,lane:2},{beat:18,lane:2,flick:true}]}];
{
  const chart=parseChart(fixture),s=run(chart);
  assert.deepEqual(chart.fever,[.35,.55,.75].map(f=>Math.floor(chart.notes.length*f)));
  assert.equal(chart.seconds(10),6);
  const events=[];
  for(const n of chart.notes){
    if(n.kind==='tail')events.push([n.t,n.lane,false]);
    else if(n.kind==='mid'){
      events.push([n.t,-1,false]);const prev=n.hold.path[n.hold.path.indexOf(n)-1];
      if(prev.lane!==n.lane)events.push([n.t,n.lane,true],[n.t+.01,prev.lane,false]);
    }else{
      events.push([n.t,n.lane,true]);
      if(n.kind==='tap')events.push([n.t+.04,n.lane,false]);
    }
  }
  events.sort((a,b)=>a[0]-b[0]);
  for(const [t,l,p] of events)if(l<0)s.tick(t);else s.input(l,p,t);
  s.tick(chart.end+1);
  assert.equal(s.score,1000000);
  assert.equal(s.max,chart.notes.length);
}
const marked=[{type:'BPM',beat:0,bpm:120},{type:'System',data:'bgm.wav',beat:1},
  {type:'BPM',beat:4,bpm:180},...[1,2,2,4,5,6,7,9].map(beat=>({type:'Single',beat,lane:0})),
  ...['ready','start','end'].map((key,i)=>({type:'System',beat:[2,5,10][i],data:'cmd_fever_'+key+'.wav'}))];
assert.deepEqual(parseChart(marked).fever,[1,4,8]);
assert.deepEqual(parseChart(marked.slice(0,-1)).fever,[2,4,6]);
const single=parseChart([{type:'BPM',beat:0,bpm:60},{type:'Single',beat:1,lane:1,flick:true}]);
[0,.08,.12,.16,.2,.3].forEach((dt,i)=>{
  const s=run(single);s.input(1,true,1+dt);s.tick(2);
  assert.equal(s.counts[Math.min(4,i)],1);
});
const shift=run(single,{...config,flick:'shift'});
shift.input(1,true,1);shift.tick(2);assert.equal(shift.hp,90);
const hold=run(parseChart([{type:'BPM',beat:0,bpm:120},{type:'Long',connections:[{beat:0,lane:0},{beat:4,lane:0}]}]));
hold.input(0,true,0);assert.equal(hold.activeHolds.size,1);
hold.input(0,false,.3);hold.tick(1.9);hold.input(0,true,1.95);hold.input(0,false,2);hold.tick(3);
assert.equal(hold.counts[4],1);
assert.equal(hold.activeHolds.size,0);
const dropped=run(parseChart([{type:'BPM',beat:0,bpm:120},{type:'Long',connections:[{beat:0,lane:0},{beat:2,lane:0}]}]));
dropped.input(0,true,0);dropped.input(0,false,.01);dropped.tick(.02);assert.equal(dropped.activeHolds.size,1);
dropped.tick(.14);assert.equal(dropped.activeHolds.size,0);assert.equal(dropped.holds[0].active,false);
for(const infiniteLife of [false,true]){
  const s=run(parseChart(fixture),{...config,infiniteLife});
  s.input(1,true,2);
  s.tick(s.end+1);
  assert.equal(s.hp,infiniteLife?100:0);
  assert.equal(s.counts[4],s.notes.length-1);
  assert.equal(s.combo,0);
  assert.equal(s.score,Math.round(1000000/s.notes.length));
}
console.log('PASS');

