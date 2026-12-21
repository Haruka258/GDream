const {chromium}=require('playwright'),assert=require('node:assert/strict'),{execFileSync}=require('child_process');
(async()=>{
 const b=await chromium.launch({channel:'msedge',headless:true});
 try{
 const html=require('./test_page')();
 async function open(head){
   const page=await b.newPage();
   page.setDefaultTimeout(4500);
   await page.setContent(html.replace('<head>',head));
   await require('./test_page').loadTrack(page);
   await page.evaluate(()=>{window.saved=[];window.gdream={savePrefs:raw=>saved.push(raw)};gdreamPrefsReady();energy.update({cap:10,energy:10,stars:0,rate:10,max_cost:3,interval:1800,wait:0})});
   return page;
 }
 const p=await open('<head data-gdream-prefs="">');
 await p.click('#settings');assert(await p.isChecked('#adjacent'));await p.uncheck('#adjacent');await p.click('#keys button:first-child');await p.keyboard.press('q');
 await p.selectOption('#control','touch');await p.fill('#travel','1.25');await p.fill('#offset','-65');
 await p.evaluate(()=>{$('volume').value=37;$('menuVolume').value=28;$('sfx').value=19;$('chart').value='音乐/测试</script>'});
 await p.click('#form > button.primary');await p.check('#infiniteLife');
 const raw=await p.evaluate(()=>saved.at(-1));
 const value=JSON.parse(raw);assert.equal(value.keys[0],'KeyQ');assert.equal(value.volume,37);
 assert.equal(value.adjacent,false);assert.equal(value.infiniteLife,true);assert.equal(value.offset,-65);assert.equal(value.travel,1.25);
 await p.close();
 const result=execFileSync('python',['cabinet/test_preferences.py'],{input:raw,encoding:'utf8'});
 const q=await open(result.match(/<head [^>]*>/)[0]);
 assert.deepEqual(await q.evaluate(()=>cfg),value);assert(await q.isChecked('#infiniteLife'));
 await q.click('#settings');assert.equal(await q.inputValue('#control'),'touch');
 assert.equal(await q.innerText('#keys button:first-child'),'Q');
 await q.click('#reset');await q.click('#cancel');assert.deepEqual(await q.evaluate(()=>saved),[]);
 await q.click('#settings');await q.click('#reset');await q.click('#form > button.primary');
 assert.equal(await q.evaluate(()=>JSON.parse(saved[0]).keys[0]),'KeyD');
 console.log('PASS: saved via DHTML, LuaJIT DATA, fresh runtime and page, two accounts, backup, invalid writes, reset/cancel');
 }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
