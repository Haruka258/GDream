const {chromium}=require('playwright'),assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({channel:'msedge',args:['--autoplay-policy=no-user-gesture-required']});
 try{
  for(const mode of ['web','embedded','legacy']){
   const p=await browser.newPage({hasTouch:true,viewport:{width:1200,height:700}});
   const errors=[];p.on('pageerror',e=>errors.push(e.message));
   if(mode==='web')await p.goto(require('url').pathToFileURL(require('path').resolve('index.html')).href);
   else{
    if(mode==='legacy')await p.evaluate(()=>window.PointerEvent=undefined);
    await p.setContent(require('./test_page')());
   }
   await require('./test_page').loadTrack(p);
   const client=await p.context().newCDPSession(p);
   const point=(id,lane)=>({id,x:600+(lane-3)*126,y:588});
   const touch=(type,...touchPoints)=>client.send('Input.dispatchTouchEvent',{type:'touch'+type,touchPoints});
   const down=()=>p.evaluate(()=>[...session.down].sort());
   async function play(notes){
    await p.evaluate(async notes=>{
     cfg.windows=[500,500,500,500,500];cfg.flick='shift';cfg.sfxEnabled=false;
     chart=parseChart([{type:'BPM',beat:0,bpm:120},...notes,{type:'Single',beat:48,lane:6}]);
     start(await decodeSong('test'));zero=ctx.currentTime-2;
     window.calls=[];const input=session.input.bind(session);
     session.input=(...args)=>{calls.push(args.slice(0,2));return input(...args)};
    },notes);
   }
   const single=lane=>({type:'Single',beat:4,lane});
   await play([single(3)]);
   await touch('Start',point(1,3));
   assert.deepEqual(await down(),[3],mode+' first finger must hit before release');
   assert(await p.evaluate(()=>session.notes[0].done));
   await touch('End');assert.deepEqual(await down(),[]);
   await p.evaluate(()=>{pause();cfg.windows=defaults.windows.slice()});await p.click('#back');
   await p.click('#settings');await p.selectOption('#control','touch');await p.click('#form > button.primary');
   await p.waitForFunction(()=>cfg.control==='touch'&&!!chart);
   await play([{...single(0),flick:true},single(6)]);
   await touch('Start',point(1,0),point(2,6));
   assert.deepEqual(await down(),[0,6]);assert(await p.evaluate(()=>session.notes.slice(0,2).every(n=>n.done)));
   await touch('End');assert.deepEqual(await down(),[]);
   await play([single(3)]);await p.touchscreen.tap(600,588);
   assert.deepEqual(await p.evaluate(()=>calls),[[3,true],[3,false]]);
   await play([{type:'Long',beat:4,lane:1,connections:[{beat:4,lane:1},{beat:6,lane:2},{beat:8,lane:2}]}]);
   await touch('Start',point(1,1));await p.evaluate(()=>zero=ctx.currentTime-3);
   await touch('Move',point(1,2));await p.waitForFunction(()=>session.down.has(2),null,{timeout:1000});
   await p.evaluate(()=>zero=ctx.currentTime-4);await touch('End');
   assert(await p.evaluate(()=>session.notes.slice(0,3).every(n=>n.done)&&session.counts[4]===0));
   await play([single(3)]);await touch('Start',point(1,3));await touch('Cancel');
   assert.deepEqual(await down(),[]);
   await touch('Start',point(1,3));await p.evaluate(()=>pause());await touch('End');
   assert.deepEqual(await down(),[]);assert.deepEqual(errors,[]);
   await play([single(3)]);
   await p.tap('#stagePause');await p.waitForSelector('#resume');
   assert(await p.evaluate(()=>paused&&!playing&&calls.length===0));
   await p.click('#resume');
   if(mode==='embedded'){
     await p.evaluate(()=>{window.gdream={stage:(keys,active,touch,id)=>window.lastStage={keys,active,touch,id}}});
     await play([single(3)]);
     assert(await p.evaluate(()=>lastStage.active&&lastStage.touch&&!lastStage.keys&&document.getElementById('stagePause').hidden));
     await p.evaluate(()=>gdreamStageTouch(lastStage.id,1,600,588,1200,700));
     assert.deepEqual(await down(),[3]);assert(await p.evaluate(()=>session.notes[0].done));
     await p.evaluate(()=>gdreamStageTouch(lastStage.id,2,726,588,1200,700));assert.deepEqual(await down(),[4]);
     await p.evaluate(()=>gdreamStageTouch(lastStage.id,0,726,588,1200,700));assert.deepEqual(await down(),[]);
     const stale=await p.evaluate(()=>lastStage.id);
     await p.evaluate(()=>gdreamStagePause(lastStage.id));assert(await p.evaluate(()=>paused&&!lastStage.active));
     await p.click('#resume');
     await p.evaluate(id=>{gdreamStagePause(id);gdreamStageTouch(id,1,600,588,1200,700)},stale);
     assert(await p.evaluate(()=>playing&&!paused&&!session.down.size));
   }
   assert.deepEqual(errors,[]);
   console.log(mode,'PASS: pause, first contact, chord, flick, no ghost tap, slide, cancel, pause');await p.close();
  }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
