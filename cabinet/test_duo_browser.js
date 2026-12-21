// Development only. Run after bundle.py with Playwright, Edge and lupa available.
const {chromium}=require('playwright'),fs=require('fs'),assert=require('node:assert/strict');
const {spawn}=require('child_process'),readline=require('readline');
const path=require('path');
(async()=>{
  const browser=await chromium.launch({channel:'msedge',headless:true});
  const server=spawn('python',['cabinet/test_duo.py','--stdio'],{windowsHide:true,stdio:['pipe','pipe','inherit']});
  const input=readline.createInterface({input:server.stdout})[Symbol.asyncIterator]();
  try{
    const html=require('./test_page')();
    const pages=[],errors=[];
    for(let i=0;i<2;i++){
      const p=await browser.newPage({viewport:{width:1366,height:768}});
      p.setDefaultTimeout(4500);
      p.on('pageerror',e=>{console.error(e);errors.push(e)});
      await p.setContent(html);
      await require('./test_page').loadTrack(p);
      await p.evaluate(()=>{
        window.messages=[];
        window.gdream={duo(...msg){messages.push(msg)}};
        energy.update({cap:10,energy:10,stars:0,rate:10,max_cost:3,minutes:30,interval:1800,min_accuracy:0,wait:0});
      });
      pages.push(p);
    }
    const [a,b]=pages;
    async function exchange(side,clock,command){
      const message=command||await pages[side-1].evaluate(()=>messages.shift());
      assert.ok(message);
      server.stdin.write(JSON.stringify([side,...message,clock])+'\n');
      const packets=JSON.parse((await input.next()).value);
      await Promise.all(pages.map((p,i)=>p.evaluate(([text,delay])=>window.gdreamDuo(text,delay),
        [Buffer.from(JSON.stringify(packets[i])).toString('base64'),packets[i].start-clock])));
      return packets[0];
    }
    await exchange(1,0,['hello',0,'']);
    assert(await b.isDisabled('#go'));
    await a.click('#levels button:nth-child(4)');
    await a.selectOption('#boost','1');
    await a.click('#go');await a.click('#preStart');
    await a.waitForFunction(()=>messages.length);
    assert.equal((await exchange(1,1)).phase,'offer');
    await b.selectOption('#dPower #boost','3');
    assert(await b.isChecked('#dPower #infiniteLife'));
    assert(await b.isDisabled('#dPower #infiniteLife'));
    await b.click('#dAccept');await b.click('#preStart');
    await b.waitForFunction(()=>messages.length);
    assert.equal((await exchange(2,2)).phase,'playing');
    for(const p of pages){
      assert(await p.evaluate(()=>playing&&session.notes.length===112&&session.config.infiniteLife));
    }
    for(let i=0;i<2;i++){
      await pages[i].evaluate(i=>{
        session.notes.forEach((note,j)=>session.hit(note,j%(i?6:13)===1?.09:i?.05:.02));
        zero=ctx.currentTime-40;
      },i);
      await pages[i].waitForFunction(()=>messages.length);
      await exchange(i+1,40);
    }
    assert.equal(await a.innerText('#dTitle'),'胜利！');
    assert.equal(await b.innerText('#dTitle'),'惜败');
    assert.match(await a.innerText('#duoReward'),/星石 \+10/);
    assert.match(await b.innerText('#duoReward'),/星石 \+30/);
    assert.equal(await a.innerText('#dSync'),await b.innerText('#dSync'));
    console.log(await a.innerText('#dSync'));
    await a.screenshot({path:path.join(process.env.TEMP,'gdream-duo-result.png')});
    await a.click('#dReturn');
    await exchange(1,41);
    assert(await a.isEnabled('#go'));assert(await b.isDisabled('#go'));
    await a.selectOption('#dMode','coop');
    await a.selectOption('#boost','2');
    await a.click('#go');await a.click('#preStart');
    await a.waitForFunction(()=>messages.length);
    assert.equal((await exchange(1,42)).track.coop,true);
    await b.waitForSelector('#dAccept:visible');
    assert.match(await b.innerText('#dTitle'),/协奏/);
    await b.selectOption('#dPower #boost','1');
    await b.click('#dAccept');await b.click('#preStart');
    await b.waitForFunction(()=>messages.length);
    assert.equal((await exchange(2,43)).phase,'playing');
    for(const p of pages){
      await p.evaluate(()=>session.notes.slice(0,chart.fever[1]+1).forEach(n=>session.hit(n,.01)));
      await p.waitForFunction(()=>messages.length);
    }
    await exchange(1,61);
    const live=await exchange(2,61);
    assert.equal(live.meter.fever,true);
    assert.equal(live.meter.done,62);
    await a.evaluate(()=>{
      zero=ctx.currentTime-session.notes[62].t+.35;
      judge=null;fx=[];
      draw(now());
    });
    await a.screenshot({path:path.join(process.env.TEMP,'gdream-coop-live.png')});
    for(let i=0;i<2;i++){
      const p=pages[i];
      await p.evaluate(()=>{
        session.notes.filter(n=>!n.done).forEach(n=>session.hit(n,.01));
        zero=ctx.currentTime-40;
      });
      await p.waitForFunction(()=>messages.some(m=>m[0]==='finish'));
      while(await p.evaluate(()=>messages.length>0))await exchange(i+1,81);
    }
    assert.equal(await a.innerText('#dTitle'),await b.innerText('#dTitle'));
    assert.match(await a.innerText('#dTitle'),/团队 SS.*2,205,357/);
    assert.match(await a.innerText('#dDetail'),/FEVER \+205,357/);
    assert.doesNotMatch(await b.innerText('#dPair'),/WIN/);
    assert.match(await a.innerText('#duoReward'),/星石 \+20/);
    assert.match(await b.innerText('#duoReward'),/星石 \+10/);
    await a.screenshot({path:path.join(process.env.TEMP,'gdream-coop-result.png')});
    await b.click('#dReturn');
    await exchange(2,82);
    assert(await a.isEnabled('#dMode'));
    assert(await b.isHidden('#dMode'));
    assert.equal(errors.length,0);
    console.log('PASS: two embedded pages / real LuaJIT match / result and rematch');
  }finally{server.kill();await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
