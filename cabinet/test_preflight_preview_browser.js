const {chromium}=require('playwright'),assert=require('node:assert/strict'),path=require('path');
async function mockAudioProxy(page){
 await page.evaluate(async()=>{
  window.previewLog=[];window.menuEvents=[];window.previewFetch=[];
  window.menuGainTargets=[];
  window.gdreamFetch=async path=>{previewFetch.push(path);return new Response(new Uint8Array([1,2,3]))};
  await enableAudio();
  ctx.decodeAudioData=(_bytes,ok)=>{const buffer=ctx.createBuffer(1,ctx.sampleRate*35,ctx.sampleRate);if(ok)ok(buffer);return Promise.resolve(buffer)};
  const createGain=ctx.createGain.bind(ctx);
  ctx.createGain=()=>{const node=createGain(),set=node.gain.setTargetAtTime.bind(node.gain);node.gain.setTargetAtTime=(value,...args)=>{menuGainTargets.push(value);return set(value,...args)};return node};
  const create=ctx.createBufferSource.bind(ctx);
  ctx.createBufferSource=()=>{
   const source=create(),start=source.start.bind(source),stop=source.stop.bind(source);let isPreview=false;
   source.start=(...args)=>{if(source.loop)menuEvents.push(['start',args[1]]);if(source===previewSource){window.previewDuration=args[2];isPreview=true;previewLog.push(['play',songAudioUrl()])}return start(...args)};
   source.stop=(...args)=>{if(source.loop)menuEvents.push(['stop']);if(isPreview)previewLog.push(['pause',songAudioUrl()]);return stop(...args)};
   return source;
  };
 });
}
(async()=>{
 const browser=await chromium.launch({channel:'msedge',headless:true});
 try{
  const page=await browser.newPage({viewport:{width:1366,height:768}}),errors=[];
  page.on('pageerror',e=>{errors.push(e);console.error(e)});page.setDefaultTimeout(5000);
  const closeInside=async(selector)=>page.evaluate(selector=>{
    const x=document.querySelector(selector),panel=x.closest('.panel');
    const a=x.getBoundingClientRect(),b=panel.getBoundingClientRect();
    return a.left>=b.left&&a.right<=b.right&&a.top>=b.top&&a.bottom<=b.bottom;
  },selector);
  await page.goto(require('url').pathToFileURL(path.resolve('index.html')).href);
  await require('./test_page').loadTrack(page,{mockDecode:false});
  await mockAudioProxy(page);
  await page.evaluate(()=>fiveShow.syncMenu());
  await page.waitForFunction(()=>menuEvents.some(e=>e[0]==='start'));
  await page.click('#listenSong');
  await page.waitForFunction(()=>window.previewDuration===30);
  assert.equal(await page.evaluate(()=>menuEvents.at(-1)[0]),'stop');
  await page.waitForFunction(()=>previewLog.some(x=>x[0]==='play'&&x[1].includes('bgm001')));
  assert.deepEqual(await page.evaluate(()=>previewFetch.filter(x=>x.includes('bgm001'))),['assets/jp/sound/bgm001_rip/bgm001.mp3?preview=0-479999']);
  assert.match(await page.innerText('#listenSong'),/停止试听/);
  await page.click('#listenSong');
  await page.waitForFunction(()=>menuEvents.at(-1)[0]==='start'&&menuEvents.at(-1)[1]>0);
  assert.equal(await page.evaluate(()=>previewLog.filter(x=>x[1].includes('bgm001')).at(-1)[0]),'pause');
  await page.click('#listenSong');
  await page.waitForFunction(()=>previewLog.filter(x=>x[0]==='play'&&x[1].includes('bgm001')).length===2);
  // Let Web Audio fire onended without waiting 30 seconds in the test.
  await page.evaluate(()=>{previewSource.playbackRate.value=64});
  await page.waitForFunction(()=>!previewSource&&menuEvents.at(-1)[0]==='start'&&menuEvents.at(-1)[1]>0);
  await page.click('#listenSong');
  await page.waitForFunction(()=>!!previewSource);
  await page.selectOption('#boost','2');
  await page.click('#go');await page.waitForSelector('#preflight');
  assert.equal(await closeInside('#preClose'),true,'preflight close must sit inside the modal');
  assert.equal(await page.inputValue('#prePower #boost'),'2');
  await page.selectOption('#prePower #boost','1');
  await page.click('#preStart');await page.waitForSelector('canvas:visible');
  assert.equal(await page.evaluate(()=>previewLog.filter(x=>x[1].includes('bgm001')).at(-1)[0]),'pause');
  assert.deepEqual(await page.evaluate(()=>previewFetch.filter(x=>x.includes('bgm001'))),['assets/jp/sound/bgm001_rip/bgm001.mp3?preview=0-479999','assets/jp/sound/bgm001_rip/bgm001.mp3']);
  assert.equal(await page.inputValue('#boost'),'0');
  await page.evaluate(()=>$('back').click());
  await page.click('#settings');assert.equal(await closeInside('#prefsX'),true,'settings close must sit inside the modal');await page.fill('#menuVolume','23');
  await page.waitForFunction(()=>menuGainTargets.at(-1)===.23);
  await page.locator('#form > button.primary').click();
  assert.equal(await page.evaluate(()=>cfg.menuVolume),23);
  assert.equal(await page.evaluate(()=>JSON.parse(localStorage.phase07).menuVolume),23);
  await page.click('#settings');await page.fill('#menuVolume','71');await page.click('#cancel');
  assert.equal(await page.evaluate(()=>cfg.menuVolume),23);
  assert.equal(await page.evaluate(()=>menuGainTargets.at(-1)),.23);
  assert.equal(errors.length,0);
  const embedded=await browser.newPage({viewport:{width:1366,height:768}});embedded.setDefaultTimeout(5000);
  embedded.on('pageerror',e=>{errors.push(e);console.error(e)});
  // Simulate a DHTML renderer ignoring the CSS inset shorthand.
  await embedded.setContent(require('./test_page')().replace(/inset:0;/g,''));
  await require('./test_page').loadTrack(embedded,{mockDecode:false});
  await mockAudioProxy(embedded);
  await embedded.click('#go');
  await embedded.waitForSelector('#preflight');
  for(const [width,height] of [[2540,1400],[1024,576],[1366,768]]){
    await embedded.setViewportSize({width,height});
    const mask=await embedded.locator('#preflight').boundingBox();
    assert.deepEqual(mask,{x:0,y:0,width,height});
    const {x,y,width:w,height:h}=await embedded.locator('#preflight .panel').boundingBox();
    assert(Math.abs(2*x+w-width)<2&&Math.abs(2*y+h-height)<2,'preflight must be centered');
    assert(x>=0&&y>=0,'preflight must fit inside the viewport');
  }
  await embedded.click('#preCancel');
  await embedded.click('#listenSong');
  await embedded.waitForFunction(()=>previewLog.some(x=>x[0]==='play'&&x[1].includes('bgm001')));
  assert.deepEqual(await embedded.evaluate(()=>previewFetch.filter(x=>x.includes('bgm001'))),['assets/jp/sound/bgm001_rip/bgm001.mp3']);
  await embedded.click('#listenSong');
  assert.equal(await embedded.evaluate(()=>previewLog.filter(x=>x[1].includes('bgm001')).at(-1)[0]),'pause');
  assert.equal(errors.length,0);
  console.log('PASS: proxy-backed audition/reuse/stop in standalone + embedded pages; preflight energy, modal close placement, and menu-volume persistence');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
