// Run after bundle.py with Playwright and Edge available.
const {chromium}=require('playwright'),fs=require('fs'),assert=require('node:assert/strict');
const path=require('path');
(async()=>{
  const browser=await chromium.launch({channel:'msedge',headless:true});
  try{
    const page=await browser.newPage({viewport:{width:1366,height:768}});
    const errors=[];
    page.on('pageerror',e=>{console.error(e);errors.push(e)});
    page.setDefaultTimeout(4000);
    await page.goto(require('url').pathToFileURL(path.resolve('index.html')).href);
    await require('./test_page').loadTrack(page);
    assert.equal(await page.locator('#prefs #infiniteLife').count(),0);
    await page.check('#powerSlot #infiniteLife');
    assert(await page.evaluate(()=>cfg.infiniteLife&&JSON.parse(localStorage.phase07).infiniteLife));
    await page.click('#settings');
    await page.fill('#menuVolume','17');
    await page.click('#prefsX');
    assert.equal(await page.evaluate(()=>cfg.menuVolume),65);
    await page.click('#settings');await page.click('summary');
    await page.fill('#rule_rate','25');
    await page.fill('#rule_max_cost','5');
    await page.click('#saveRules');
    assert.match(await page.innerText('#ruleHint'),/保存/);
    await page.click('#cancel');
    await page.selectOption('#boost','5');
    await page.click('#go');
    assert.equal(await page.inputValue('#prePower #boost'),'5');
    assert(await page.isChecked('#prePower #infiniteLife'));
    await page.uncheck('#prePower #infiniteLife');
    await page.click('#preClose');
    assert(!await page.isChecked('#powerSlot #infiniteLife'));
    assert.equal(await page.inputValue('#powerSlot #boost'),'5');
    await page.click('#go');await page.click('#preStart');
    await page.waitForSelector('canvas:visible');
    await page.evaluate(()=>pause());
    await page.click('#retry');
    assert.equal(await page.inputValue('#prePower #boost'),'5');
    await page.check('#prePower #infiniteLife');
    await page.click('#preStart');
    await page.waitForFunction(()=>playing&&session.config.infiniteLife);
    await page.evaluate(()=>{
      session.notes.forEach(n=>session.hit(n,0));
      zero=ctx.currentTime-40;
    });
    await page.waitForSelector('#reward:visible');
    assert.match(await page.innerText('#reward'),/星石 \+125/);
    await page.reload();
    assert.match(await page.innerText('#stars'),/125/);
    assert.match(await page.innerText('#stamina'),/5\/10/);
    assert.equal(await page.inputValue('#boost'),'0');
    const g=await browser.newPage({viewport:{width:1366,height:768}});
    g.setDefaultTimeout(4000);
    g.on('pageerror',e=>{console.error(e);errors.push(e)});
    await g.setContent(require('./test_page')());
    await require('./test_page').loadTrack(g);
    await g.evaluate(()=>{
      const wallet={cap:10,energy:10,stars:0,rate:10,max_cost:3,minutes:30,interval:1800,min_accuracy:0,wait:0,admin:true};
      window.gdream={board(op,id,k,s,d,practice,trace,cost){
        let response={wallet};
        if(op===3){
          id=0;
          if(trace){Object.assign(wallet,JSON.parse(trace));response.saved=true}
        }else if(op===1){
          window.spent=cost;response={started:true};
        }else if(op===2){
          const earned=window.spent*wallet.rate;
          Object.assign(wallet,{spent:window.spent,energy:10-window.spent,earned,stars:earned,wait:1800});
          response.mine={rank:1,score:1000000};
        }
        gdreamBoardReply(id,btoa(JSON.stringify(response)));
      }};
      gdreamBoardReady();gdreamEnergyReady();
    });
    await g.click('#settings');await g.click('summary');
    for(const [k,v] of [['minutes','0.5'],['minutes','1.5'],['rate','2.9'],['cap','10.5'],['max_cost','0.5'],['min_accuracy','95.5']]){
      const input=g.locator('#rule_'+k);
      const original=await input.inputValue();
      await input.fill(v);await g.click('#saveRules');
      const msg=await g.innerText('#ruleHint');
      assert.match(msg,/整数/);
      console.log(k,v,msg);
      await input.fill(original);
    }
    await g.fill('#rule_rate','2.0');await g.click('#saveRules');
    assert.match(await g.innerText('#ruleHint'),/保存/);
    console.log('rate 2.0 accepted');
    await g.fill('#rule_rate','0');await g.click('#saveRules');
    assert.match(await g.innerText('#ruleHint'),/整数/);
    await g.fill('#rule_rate','20');await g.click('#saveRules');
    assert.match(await g.innerText('#ruleHint'),/保存/);
    await g.screenshot({path:path.join(process.env.TEMP,'gdream-admin.png')});
    await g.click('#cancel');await g.selectOption('#boost','2');
    await g.screenshot({path:path.join(process.env.TEMP,'gdream-power.png')});
    await g.click('#go');
    await g.selectOption('#prePower #boost','1');
    await g.click('#preStart');await g.waitForSelector('canvas:visible');
    await g.evaluate(()=>{session.notes.forEach(n=>session.hit(n,0));zero=ctx.currentTime-40});
    await g.waitForSelector('#reward:visible');
    assert.match(await g.innerText('#reward'),/星石 \+20/);
    assert.equal(errors.length,0);
    console.log('PASS: local rule and balance persistence, embedded server settings and payout UI');
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
