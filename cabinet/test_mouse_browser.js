// Development only. Run after bundle.py with Playwright and Edge available.
const {chromium}=require('playwright'),assert=require('node:assert/strict'),path=require('path');
const {pathToFileURL}=require('url');
(async()=>{
  const browser=await chromium.launch({channel:'msedge',headless:true,args:['--autoplay-policy=no-user-gesture-required']});
  try{
    for(const embedded of [false,true]){
      const page=await browser.newPage({viewport:{width:1366,height:768}});
      page.setDefaultTimeout(4000);
      const errors=[];
      page.on('pageerror',e=>{console.error(e);errors.push(e)});
      if(embedded){
        await page.setContent(require('./test_page')());
      }else{
        await page.goto(pathToFileURL(path.resolve('index.html')).href);
      }
      await require('./test_page').loadTrack(page);
      await page.click('#settings');
      await page.selectOption('#control','mouse');
      assert.equal(await page.isVisible('#mouseHint'),true);
      await page.click('#form > button.primary');
      await page.waitForFunction(()=>cfg.control==='mouse');
      await page.evaluate(()=>applySource());
      await page.evaluate(()=>{cfg.windows=[500,500,500,500,500];});
      assert.match(await page.innerText('#mapping'),/鼠标/);

      // Tap: click the lane at the judgment line.
      const coords=await page.evaluate(async()=>{
        chart=parseChart([{type:'BPM',beat:0,bpm:120},{type:'Single',beat:2,lane:3}]);
        const buf=await decodeSong('mouse-test');
        start(buf);
        zero=ctx.currentTime-session.notes[0].t+0.03;
        const u=Math.min(innerWidth/8,innerHeight*.18);
        return {x:innerWidth/2,y:innerHeight*.84};
      });
      await page.mouse.move(coords.x,coords.y);
      await page.mouse.down();
      await page.waitForFunction(()=>session.notes[0].done);
      assert.ok(await page.evaluate(()=>session.counts.slice(0,3).reduce((a,b)=>a+b,0)>0),'mouse tap should not miss');
      await page.mouse.up();
      assert.equal(await page.evaluate(()=>session.down.size),0);

      // Flick: mouse mode always uses a click even when the saved flick mode is Shift.
      await page.evaluate(async()=>{
        cfg.flick='shift';
        chart=parseChart([{type:'BPM',beat:0,bpm:120},{type:'Single',beat:2,lane:1,flick:true}]);
        const buf=await decodeSong('mouse-test');
        start(buf);
        zero=ctx.currentTime-session.notes[0].t+0.03;
      });
      const lane=await page.evaluate(()=>{
        const u=Math.min(innerWidth/8,innerHeight*.18);
        return {x:innerWidth/2+(1-3)*u,y:innerHeight*.84};
      });
      await page.mouse.move(lane.x,lane.y);
      await page.mouse.down();
      await page.waitForFunction(()=>session.notes[0].done);
      assert.ok(await page.evaluate(()=>session.counts.slice(0,3).reduce((a,b)=>a+b,0)>0),'mouse flick should not miss');
      await page.mouse.up();

      // Hold/slide: hold the left button, press the new lane then release the old one, and release at the tail.
      await page.evaluate(async()=>{
        cfg.flick='tap';
        chart=parseChart([
          {type:'BPM',beat:0,bpm:120},
          {type:'Long',beat:4,lane:0,connections:[
            {beat:4,lane:0},{beat:6,lane:0},{beat:8,lane:1},{beat:10,lane:2},{beat:12,lane:2}
          ]}
        ]);
        const buf=await decodeSong('mouse-test');
        start(buf);
        zero=ctx.currentTime-session.notes[0].t+0.02;
      });
      const lanes=await page.evaluate(()=>{
        const u=Math.min(innerWidth/8,innerHeight*.18);
        return {cx:innerWidth/2,u,y:innerHeight*.84};
      });
      const laneX=i=>lanes.cx+(i-3)*lanes.u;
      await page.mouse.move(laneX(0),lanes.y);
      await page.mouse.down();
      await page.waitForFunction(()=>session.holds[0].active);
      await page.evaluate(()=>{zero=ctx.currentTime-3;session.tick(now());});
      await page.evaluate(()=>{zero=ctx.currentTime-4;});
      await page.mouse.move(laneX(1),lanes.y);
      await page.evaluate(()=>{zero=ctx.currentTime-5;});
      await page.mouse.move(laneX(2),lanes.y);
      await page.evaluate(()=>{zero=ctx.currentTime-6;});
      await page.mouse.up();
      assert.equal(await page.evaluate(()=>session.holds[0].active),false);
      assert.ok(await page.evaluate(()=>session.notes.every(n=>n.done)),'slide nodes should be judged');
      assert.equal(await page.evaluate(()=>session.counts[4]),0,`slide should not miss; counts=${await page.evaluate(()=>session.counts)}`);
      await page.close();
      assert.equal(errors.length,0);
    }
    console.log('PASS: mouse mode setting, tap, flick, hold drag and release');
  } finally {await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
