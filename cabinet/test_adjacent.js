const assert=require('node:assert/strict');
const {Session,parseChart}=require('../engine');
const tap=(lane,beat=2)=>({type:'Single',lane,beat});
function play(notes,adjacent=true){
  return new Session(parseChart([{type:'BPM',beat:0,bpm:120},...notes]),
    {adjacent,windows:[65,105,145,180,210]},()=>{});
}
for(const lane of [2,4]){
  assert.equal(play([tap(3)]).input(lane,true,1),0);
  const strict=play([tap(3)],false);
  assert.equal(strict.input(lane,true,1),4);
  assert.equal(strict.input(3,true,1),0);
}
assert.equal(play([tap(0)]).input(6,true,1),4);
assert.equal(play([tap(3)]).input(1,true,1),4);
const near=play([tap(3,1.8),tap(2)]);
assert.equal(near.input(3,true,1,true),0);
assert.deepEqual(near.notes.map(n=>n.done),[false,true]);
const pair=play([tap(2),tap(3)]);
pair.input(3,true,1);
assert.deepEqual(pair.notes.map(n=>n.done),[false,true]);
pair.input(1,true,1);
assert.equal(pair.total,2);
const hold=play([{type:'Slide',connections:[{beat:2,lane:2},{beat:3,lane:3},{beat:4,lane:3}]}]);
hold.input(2,true,1);
hold.tick(1.5);hold.tick(1.8);
hold.input(2,false,2);
assert.equal(hold.counts[0],3);
console.log('PASS: both neighbors, strict, edges, timing, chord, slide');
