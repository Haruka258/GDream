const {chromium}=require('playwright'),assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({channel:'msedge',args:['--autoplay-policy=no-user-gesture-required']});
 try{
 const p=await browser.newPage({viewport:{width:1366,height:768}});
 const errors=[];p.on('pageerror',e=>errors.push(e.message));
 await p.setContent(require('./test_page')());await require('./test_page').loadTrack(p);
 const actual=await p.evaluate(async()=>{
  const recorded=[];
  window.gdream={board(op,id,k,s,d,practice,trace,cost,inputs,strict){
   if(op===1&&strict!==(recorded.length===0))throw Error("strict flag");
   if(op===3)return;
   if(op===2)recorded.push(inputs);
   const mine={rank:1,score:1000000,input_mask:1,strict_lanes:1};
   const rows=[1,2,4,3,0,7].map((mask,i)=>({nickname:['Astra','Haruka','Player 03','长昵称测试ABCDEFG123456','Old','Guest'][i],
     mine:+!i,strict_lanes:i?undefined:"1",score:1000000-i*1234,combo:112-i,input_mask:String(mask)}));
   const out=op===1?{started:true}:{mine,rows};
   gdreamBoardReply(id,btoa(Array.from(new TextEncoder().encode(JSON.stringify(out)),c=>String.fromCharCode(c)).join('')));
  }};
  gdreamBoardReady();cfg.control='mouse';cfg.infiniteLife=true;cfg.sfxEnabled=false;
  const buf=await decodeSong('test');
  for(const inputs of [['KeyD'],['mouse'],['cabinet'],['KeyD','mouse'],[42,'mouse','KeyF']]){
   cfg.adjacent=recorded.length!==0;start(buf);
   inputs.forEach((id,i)=>{
    zero=ctx.currentTime-session.notes[i].t;
    const touch=id==='cabinet'||typeof id==='number';
    contact(id,i,touch);contact(id,null,touch);
   });
   session.notes.forEach(n=>{if(!n.done)session.hit(n,0)});
   cancelAnimationFrame(frame);finish();$('back').click();
  }
  $('openRanks').click();return recorded;
 });
 assert.deepEqual(actual,[1,2,4,3,7]);
 assert.deepEqual(await p.locator('.rankInput').allTextContents(),['键盘','鼠标','触屏','键盘+鼠标','未记录','键盘+鼠标+触屏']);
 assert.match(await p.innerText('#rankMine'),/#1⭐.*键盘/);
 assert.deepEqual(await p.locator('#rankRows td:first-child').allTextContents(),['1⭐','2','3','4','5','6']);
 for(const width of [1366,850,640,390,320]){
  await p.setViewportSize({width,height:768});
  const over=await p.evaluate(()=>[...document.querySelectorAll('#ranks .panel,.rankInput')].filter(e=>e.scrollWidth>e.clientWidth+1).map(e=>e.className));
  assert.deepEqual(over,[],String(width));
  if(width===1366)await p.locator('#ranks .panel').screenshot({path:process.env.SCOUT_EVIDENCE+'/rank.png'});
 }
 assert.deepEqual(errors,[]);console.log('PASS: keyboard, mouse, native touch, mixed, legacy, personal best, 5 widths');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
