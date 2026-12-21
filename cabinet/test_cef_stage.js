// Regression for incremental DHTML draws. Compare the retained pixels to a
// clean redraw of the SAME chart/time/input, not a noisy timing threshold.
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const pageHTML=require('./test_page');

(async()=>{
  const browser=await chromium.launch({channel:'msedge',headless:true,args:['--disable-gpu']});
  const errors=[];
  try{
    const p=await browser.newPage({viewport:{width:1920,height:1080}});
    p.on('pageerror',error=>errors.push(error.message));
    await p.setContent(pageHTML());
    await pageHTML.loadTrack(p);
    await p.evaluate(()=>{
      window.gdream={};
      cfg.infiniteLife=true;
      cfg.sfxEnabled=false;
      chart=parseChart([{type:'BPM',beat:0,bpm:120},
        {type:'Slide',connections:[{beat:1,lane:0},{beat:1.6,lane:5},{beat:3,lane:0}]},
        {type:'Long',connections:[{beat:3.5,lane:6},{beat:13,lane:6}]},
        ...Array.from({length:80},(_,i)=>({type:i%3?'Single':'Directional',lane:i*3%7,beat:1+Math.floor(i/2)*.24}))]);
      session=new Session(chart,cfg,()=>{});
      holdSegments=chart.holds.flatMap(hold=>hold.path.slice(1).map((to,i)=>({hold,from:hold.path[i],to})))
        .sort((a,b)=>a.from.t-b.from.t);
      maxHoldSegmentDuration=Math.max(...holdSegments.map(s=>s.to.t-s.from.t));
      window.gdCheck=(seed,control)=>{
        cfg.control=control;
        cfg.keys[0]=seed%2?'KeyQ':'Space';
        const image=()=>new Uint32Array(pen.getImageData(0,0,canvas.width,canvas.height).data.buffer);
        const different=(a,b)=>{
          let first=-1,count=0;
          for(let i=0;i<a.length;i++)if(a[i]!==b[i]){if(first===-1)first=i;count++}
          return count?{first:[first%canvas.width,Math.floor(first/canvas.width)],count}:null;
        };
        const issues=[];
        for(let i=0;i<36;i++){
          const t=i*.25-1;
          stageQuality=i<20?1:.8;
          cfg.infiniteLife=i%9===0;
          session.down.clear();
          if(i%5===1)session.down.add(0);
          if(i%5===2)session.down.add(6);
          if(i%7===4){session.down.add(1);session.down.add(5)}
          mouseLane=i%8-1;
          if(i%4===3){
            session.combo=i*123;session.total++;session.points+=.73;session.hp--;
          }
          if(i%4===0)judge={t,g:(i/4)%5,dt:i%8?-.07:.04};
          if(i%6===0)fx.push({n:{lane:i%12?6:0},t});
          draw(t);
          const retained=image();
          board.score=null;board.idle=false;draw(t);
          const delta=different(retained,image());
          if(delta)issues.push({i,...delta});
        }
        const base=board.image;
        session.down.clear();mouseLane=-1;judge=null;fx=[];
        draw(10);draw(10);
        const idle=image();
        draw(10);
        return {issues,static:base===board.image&&!different(idle,image()),size:[canvas.width,canvas.height]};
      };
    });
    for(const [i,[width,height,control]] of [
      [1920,1080,'keyboard'],[1365,727,'mouse'],[3840,2118,'keyboard'],[660,412,'mouse'],[390,844,'mouse']
    ].entries()){
      await p.setViewportSize({width,height});
      const result=await p.evaluate(([i,control])=>gdCheck(i,control),[i,control]);
      console.log(width,height,control,JSON.stringify(result));
      assert.deepEqual(result.issues,[],'retained pixels did not match the fresh frame');
      assert(result.static);
    }
    const changes=await p.evaluate(async()=>{
      const transitions=[];
      window.gdream.stage=keys=>transitions.push(keys);
      await enableAudio();
      const audio=ctx.createBuffer(1,2*ctx.sampleRate,ctx.sampleRate);
      cfg.control='keyboard';
      start(audio);pause();$('resume').click();$('back').click();
      cfg.control='mouse';
      start(audio);$('back').click();
      return {transitions,active:document.body.classList.contains('gd-stage')};
    });
    assert.deepEqual(changes,{transitions:[true,false,true,false,false,false],active:false});
    assert.deepEqual(errors,[]);
    console.log('PASS: 180 frames, chords, flicks, keys, hover, slides, HUD, rests, resize and quality changes');
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
