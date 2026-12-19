// Development only. Run after bundle.py with Playwright and Edge available.
const {chromium}=require('playwright'),assert=require('node:assert/strict');
(async()=>{
  const browser=await chromium.launch({channel:'msedge',headless:true});
  try{
    const page=await browser.newPage({viewport:{width:1366,height:768}});
    page.setDefaultTimeout(4000);
    const errors=[];
    page.on('pageerror',e=>{console.error(e);errors.push(e)});
    await page.setContent(require('./test_page')());
    await require('./test_page').loadTrack(page);
    await page.click('#go');await page.click('#preStart');
    await page.waitForSelector('canvas:visible');
    await page.evaluate(()=>window.gdreamKey('Space',true,false));
    assert.equal(await page.evaluate(()=>session.down.has(3)),true);
    await page.evaluate(()=>window.gdreamKey('Space',false,false));
    assert.equal(await page.evaluate(()=>session.down.has(3)),false);
    await page.keyboard.down('Space');
    assert.equal(await page.evaluate(()=>session.down.has(3)),true);
    await page.keyboard.up('Space');
    assert.equal(await page.evaluate(()=>session.down.has(3)),false);
    await page.evaluate(()=>$('back').click());
    await page.click('#settings');
    await page.click('#keys button:nth-child(1)');
    await page.evaluate(()=>window.gdreamKey('Comma',true,false));
    assert.equal(await page.evaluate(()=>draft[0]),'Comma');
    assert.equal(await page.evaluate(()=>binding),-1);
    await page.click('#cancel');
    await page.evaluate(()=>{$('settings').click();document.querySelector('#keys button:nth-child(1)').click()});
    await page.evaluate(()=>window.gdreamKey('Period',true,true));
    assert.equal(await page.evaluate(()=>draft[0]),'Period');
    assert.equal(await page.evaluate(()=>binding),-1);
    assert.equal(errors.length,0);
    console.log('PASS: GMod key bridge, binding, native fallback');
  } finally {await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
