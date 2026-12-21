const {chromium}=require('playwright'),assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({channel:'msedge',args:['--autoplay-policy=no-user-gesture-required']});
 try{
 for(const embedded of [false,true]){
  const p=await browser.newPage({viewport:{width:1366,height:726}});
  p.setDefaultTimeout(4000);
  const errors=[];p.on('pageerror',e=>errors.push(e.message));
  if(embedded)await p.setContent(require('./test_page')());
  else await p.goto(require('url').pathToFileURL(require('path').resolve('index.html')).href);
  await require('./test_page').loadTrack(p);
  const before=await p.evaluate(embedded=>{
   window.sent=[];cfg.sfxEnabled=false;
   if(embedded){
    window.gdream={board(op,...args){if(op!==3)sent.push(op)}};
    gdreamBoardReady();
    energy.update({cap:10,energy:10,stars:15,rate:10,max_cost:3,interval:1800,wait:0});
   }
   chart=parseChart([{type:'BPM',beat:0,bpm:120},{type:'Single',beat:2,lane:2},
    {type:'Directional',beat:2,lane:5},{type:'Slide',connections:[{beat:3,lane:0},{beat:5,lane:1},{beat:7,lane:2}]},
    {type:'Long',connections:[{beat:4,lane:6},{beat:8,lane:6}]}]);
   return embedded?$('stars').textContent:localStorage.getItem(energy.key);
  },embedded);
  await p.selectOption('#boost','2');await p.click('#go');await p.check('#preAuto');
  await p.evaluate(()=>energy.render());
  assert(await p.isDisabled('#boost'));assert.equal(await p.inputValue('#boost'),'0');
  await p.click('#preCancel');assert.equal(await p.inputValue('#boost'),'2');
  await p.click('#go');await p.check('#preAuto');
  if(embedded)await p.locator('#preflight .panel').screenshot({path:process.env.SCOUT_EVIDENCE+'/auto.png'});
  await p.click('#preStart');await p.waitForFunction(()=>playing&&session.auto);
  await p.evaluate(()=>{contact('KeyD',0);zero=ctx.currentTime-2.6});
  await p.waitForFunction(()=>session.total>=5);
  assert(await p.evaluate(()=>session.down.has(1)&&session.down.has(6)&&session.counts[4]===0));
  await p.evaluate(()=>pause());await p.click('#resume');
  await p.evaluate(()=>{zero=ctx.currentTime-10});
  await p.waitForSelector('#overlay:visible');
  assert.match(await p.innerText('#heading'),/自动演奏/);
  assert(await p.evaluate(()=>session.total===7&&session.counts[0]===7&&!session.activeHolds.size&&$('reward').hidden&&$('resultRanks').hidden));
  assert.deepEqual(await p.evaluate(()=>sent),[]);
  assert.equal(await p.evaluate(embedded=>embedded?$('stars').textContent:localStorage.getItem(energy.key),embedded),before);
  await p.click('#retry');assert(!await p.isChecked('#preAuto'));assert(!await p.isDisabled('#boost'));
  await p.selectOption('#boost','1');await p.click('#preStart');
  await p.waitForFunction(()=>playing&&!session.auto);
  if(embedded)assert.deepEqual(await p.evaluate(()=>sent),[1]);
  assert.deepEqual(errors,[]);await p.close();console.log(embedded?'DHTML':'web','PASS: AUTO, no debit/reward/score, holds, flicks, chords, pause, manual retry');
 }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
