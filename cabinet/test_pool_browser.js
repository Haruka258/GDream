// Uses read-only public fixture JSON, GMod transport shims and the real Lua service.
const {chromium}=require('playwright'),path=require('path'),fs=require('fs'),assert=require('node:assert/strict');
const {spawn}=require('child_process'),readline=require('readline');

(async()=>{
  const browser=await chromium.launch({channel:'msedge',headless:true});
  const server=spawn('python',['cabinet/test_recruit.py','--stdio'],{windowsHide:true,stdio:['pipe','pipe','inherit']});
  const input=readline.createInterface({input:server.stdout})[Symbol.asyncIterator]();
  const errors=[];
  const fixture=key=>fs.readFileSync(path.join(process.env.GDREAM_POOLS,key.replace('/','_')),'utf8');
  const shot=(p,name)=>p.screenshot({path:path.join(process.env.SCOUT_EVIDENCE||process.env.TEMP,'gdream-bd-'+name+'.png')});
  try{
    for(const embedded of [false,true]){
      const p=await browser.newPage({viewport:{width:1366,height:768}});
      p.setDefaultTimeout(5500);
      p.on('pageerror',e=>{console.error(e);errors.push(e)});
      if(embedded){
        await p.exposeFunction('sendDraw',async(id,msg)=>{
          server.stdin.write(msg+'\n');
          const response=(await input.next()).value;
          await p.evaluate(([id,data])=>gdreamRecruitReply(id,data),[id,Buffer.from(response).toString('base64')]);
        });
        await p.exposeFunction('readBD',fixture);
        await p.exposeFunction('readBanner',name=>{
          assert(/^banner_gacha[1-9]\d{0,6}\.webp$/.test(name));
          return fs.readFileSync(path.join('gdream_arcade/materials/banners',name)).toString('base64');
        });
        await p.exposeFunction('readCard',name=>fs.readFileSync(path.join('gdream_arcade/materials/cards',name)).toString('base64'));
        await p.exposeFunction('readFive',name=>{
          assert(['opening.webp','shine.png','spark.png','badge.png','five.ogg','scout.ogg','select.mp3','pool.mp3','result.mp3'].includes(name));
          const dir=/\.(ogg|mp3)$/.test(name)?'sound/gdream':'materials/gdream/five';
          return fs.readFileSync(path.join('gdream_arcade',dir,name)).toString('base64');
        });
        await p.setContent(require('./test_page')());
        await p.evaluate(()=>{
          window.gdream={recruit:sendDraw};
          window.gdreamFetch=async path=>{
            if(path.startsWith('local/banners/'))return new Response(Uint8Array.from(atob(await readBanner(path.slice(14))),c=>c.charCodeAt(0)));
            if(path.startsWith('local/voice/')||/^api\/cards\/\d/.test(path))return new Response(null,{status:404});
            if(path.startsWith('local/five/'))return new Response(Uint8Array.from(atob(await readFive(path.slice(11))),c=>c.charCodeAt(0)));
            if(path.startsWith('local/cards/'))return new Response(Uint8Array.from(atob(await readCard(path.slice(12))),c=>c.charCodeAt(0)));
            return new Response(await readBD(path.slice(4)));
          };
          gdreamRecruitReady();
        });
      }else{
        await p.route('**/bd/api/**',route=>{
          const key=route.request().url().split('/bd/api/')[1];
          if(/^cards\/\d/.test(key))return route.fulfill({status:404});
          if(!/^(cards|gacha|characters)\//.test(key))return route.abort();
          return route.fulfill({body:fixture(key),contentType:'application/json'});
        });
        await p.route('http://127.0.0.1:8765/**',route=>{
          const file=new URL(route.request().url()).pathname.slice(1);
          if(file.startsWith('bd/'))return route.fallback();
          if(!/^(?:[a-z]+\.(?:js|css|html)|gdream_arcade\/[a-z_0-9/.]+)$/.test(file)||file.includes('..')||!fs.existsSync(file))return route.abort();
          return route.fulfill({path:file});
        });
        await p.goto('http://127.0.0.1:8765/index.html');
        await p.evaluate(()=>localStorage.setItem(energy.key,JSON.stringify({energy:10,stars:3000,anchor:Math.floor(Date.now()/1000)})));
      }
      const click=q=>p.click(q),select=(k,v)=>p.selectOption('#rc_'+k,String(v));
      const checkTicket=async white=>{
        await p.waitForSelector('[data-phase=opening] .sc-ticket');
        assert.equal(await p.locator('.sc-ticket').count(),1);
        const [color,image]=await p.locator('.sc-pass').evaluate(el=>{
          const css=getComputedStyle(el);
          return [css.backgroundColor,css.backgroundImage];
        });
        if(white)assert.deepEqual([color,image],['rgb(255, 255, 255)','none']);
        else assert.match(image,/linear-gradient/);
      };
      const save=async()=>{
        await click('#rcSave');
        await p.waitForFunction(()=>document.querySelector('#rcNote').textContent.includes('已保存'));
      };
      const pool=async()=>{
        await click('[data-tab="pool"]');
        await p.waitForSelector('#rcPoolList');
        await p.waitForFunction(()=>document.querySelector('#rcNote').textContent==='');
      };
      await p.emulateMedia({reducedMotion:'no-preference'});
      await p.evaluate(()=>{
        window.fullscreenLog=[];
        window.bgm=[];window.activeBgm=null;window.fxLog=[];
        const tracks={120:'select',85:'result',68:'pool',38:'scout'};
        const proto=AudioBufferSourceNode.prototype;
        for(const key of ['start','stop']){
          const original=proto[key];
          proto[key]=function(...args){
            if(!this.loop&&this.buffer&&Math.abs(this.buffer.duration-505/30)<.01)fxLog.push(key);
            if(this.loop){
              const track=tracks[Math.round(this.buffer.duration)];
              if(!track||key==='start'&&activeBgm||key==='stop'&&activeBgm!==track)throw Error('BGM overlap or unknown track');
              activeBgm=key==='start'?track:null;
              if(track!=='scout'){
                if(this.loopStart!==3||this.loopEnd>=this.buffer.duration||this.loopEnd<=3)throw Error('bad menu loop');
                return original.apply(this,args);
              }
              if(Math.abs(this.buffer.duration-38)>.01||this.loopStart!==6||
                 Math.abs(this.loopEnd-37.3174375)>.0001)throw Error('wrong BGM');
              const pcm=this.buffer.getChannelData(0);
              if(!pcm.some(x=>Math.abs(x)>.01))throw Error('silent loop');
              bgm.push(key);
            }
            return original.apply(this,args);
          };
        }
        window.gdream=window.gdream||{};
        window.gdream.immersive=active=>fullscreenLog.push(active);
      });
      const expectTrack=name=>p.waitForFunction(name=>activeBgm===name,name);
      await p.click('#settings');await click('#cancel');await expectTrack('select');
      await click('#recruit');await expectTrack('pool');
      await p.waitForSelector('#rcDraw10');
      await click('[data-tab="rules"]');
      assert.equal(await p.locator('#rc_source').count(),0);
      await p.waitForFunction(()=>document.querySelectorAll('#bdList option').length>1);
      await p.fill('#bdSearch','1762');
      await p.selectOption('#bdList','1762');
      await p.waitForFunction(()=>document.querySelector('.bd-chooser p').textContent.includes('704'));
      await save();
      await pool();
      assert.equal(await p.innerText('.bd-info h2'),"特别纪念Poppin'Party招募");
      assert.match(await p.innerText('.rc-odds'),/84.5%/);
      await p.waitForSelector('.bd-banner .bd-poster');
      assert.equal(await p.locator('.bd-poster').evaluate(img=>img.naturalWidth),420);
      assert.equal(await p.locator('.bd-banner .bd-record').count(),0);
      console.log('PASS: built-in banner 1762');
      if(embedded)await shot(p,'pool');
      await click('#rcPoolList');
      await p.waitForSelector('.bd-entry');
      assert.equal(await p.locator('.bd-entry').count(),24);
      await p.waitForFunction(()=>document.querySelector('.bd-entry p').textContent.includes('·'));
      if(embedded)await shot(p,'list');
      await click('#bdNext');
      await p.waitForFunction(()=>document.querySelector('#rcBody').innerText.includes('2 / 30'));
      await click('[data-tab="rules"]');
      await select('native',0);
      for(const key of ['p3','p4','p5'])await p.fill('#rc_'+key,'0');
      await p.fill('#rc_pity','4');
      await save();await pool();
      await click('#rcDraw10');await click('#rcConfirm');
      await p.waitForSelector('#rcOwned');
      assert.equal(await p.locator('.bd-card.star5').count(),2);
      assert.equal(await p.locator('.bd-card .bd-record').count(),10);
      assert.equal(await p.locator('.bd-card img').count(),0);
      const ids=await p.locator('.bd-card').evaluateAll(xs=>xs.map(x=>x.dataset.id));
      const funds=await p.innerText('#rcFunds');
      await checkTicket(false);
      assert.equal(await p.innerText('.sc-pass .sc-logo'),'GiRLS BAND PARTY!');
      await click('#rcAuto');
      if(embedded){await p.waitForTimeout(950);await shot(p,'intro');
        await p.mouse.click(640,360);
        assert.equal(await p.getAttribute('#rcShow','data-phase'),'cut');
        await p.waitForTimeout(1200);await shot(p,'stage')}
      for(let i=0;i<10;i++){
        if(i===0&&embedded)await p.evaluate(()=>gdreamKey('Space',true,false));
        else if(i===1)await p.keyboard.press('ArrowRight');
        else await click('#rcNext');
        assert.deepEqual(await p.evaluate(()=>bgm),['start']);
        assert.equal(await p.getAttribute('.sc-shot','data-id'),ids[i]);
        if(i===3||i===7){
          await p.waitForSelector('.sc-five');
          assert.equal(await p.getAttribute('.sc-five','aria-label'),'五星卡片 #'+ids[i]);
          assert.deepEqual(await p.evaluate(()=>fxLog),i===3?['start']:['start','stop','start']);
          if(embedded&&i===3){
            const at=async(n,name)=>{
              await p.waitForFunction(n=>Number(document.querySelector('.sc-five').dataset.frame)>=n,n,{timeout:10000});
              await shot(p,name);
            };
            await at(36,'line');await at(175,'strip');await at(308,'art');await at(410,'five');
            await at(504,'final');
          }
        }else assert.equal(await p.locator('.sc-stars div').count(),2);
      }
      await click('#rcNext');
      assert.equal(await p.locator('#rcShow').count(),0);
      await expectTrack('result');
      assert.deepEqual(await p.evaluate(()=>fxLog),['start','stop','start','stop']);
      await click('#rcReplay');await expectTrack('scout');await click('#rcSkip');await expectTrack('result');
      assert.equal(await p.locator('#rcShow').count(),0);
      assert.deepEqual(await p.evaluate(()=>bgm),['start','stop','start','stop']);
      assert.equal(await p.innerText('#rcFunds'),funds);
      assert.deepEqual(await p.evaluate(()=>fullscreenLog),[true,false,true,false]);
      await p.waitForFunction(()=>!document.querySelector('.bd-card div:last-of-type').textContent.startsWith('#'));
      await p.waitForFunction(()=>[...document.querySelectorAll('.bd-card')].every(c=>c.classList.contains('has-art')));
      await p.click('.bd-card.star5');
      await p.waitForSelector('#rcViewer:not([hidden])');
      await p.waitForFunction(()=>document.querySelector('#rcViewerImage').naturalWidth>0);
      assert.match(await p.innerText('#rcViewerTabs'),/特训前/);
      assert.match(await p.innerText('#rcViewerTabs'),/特训后/);
      async function fit(width,height){
        await p.setViewportSize({width,height});
        const bounds=await p.locator('#rcViewerImage').boundingBox();
        assert.deepEqual(bounds,{x:0,y:0,width,height});
        assert.equal(await p.locator('#rcViewerImage').evaluate(img=>getComputedStyle(img).objectFit),'contain');
      }
      await fit(390,844);await fit(1366,768);
      await click('#rcViewerImage');
      assert(await p.locator('#rcViewer.clean').count());
      if(embedded){await p.waitForTimeout(250);await shot(p,'fullscreen')}
      await click('#rcViewerImage');
      const before=await p.getAttribute('#rcViewerImage','src');
      await p.click('#rcViewerTabs button:nth-child(2)');
      await p.waitForFunction(prev=>document.querySelector('#rcViewerImage').src!==prev,before);
      await p.keyboard.press('ArrowLeft');
      assert.equal(await p.getAttribute('#rcViewerImage','src'),before);
      if(embedded)await p.click('#rcViewerClose');else await p.keyboard.press('Escape');
      assert.deepEqual(await p.evaluate(()=>fullscreenLog.slice(-2)),[true,false]);
      await p.waitForSelector('#rcViewer',{state:'hidden'});
      if(embedded)await shot(p,'ten');
      await click('#rcOwned');
      await p.waitForSelector('.bd-entry');
      await click('[data-tab="history"]');
      await p.waitForSelector('.rc-log');
      assert.match(await p.innerText('.rc-log'),/1762/);
      await pool();
      assert.match(await p.innerText('#rcFunds'),/2100/);
      await click('[data-tab="album"]');
      await click('#rcBook_owned');
      await p.waitForSelector('.bd-entry');
      await click('.bd-card');
      await p.waitForFunction(()=>!document.querySelector('#rcViewerImage').hidden);
      await p.keyboard.press('Escape');
      await pool();
      await click('[data-tab="rules"]');
      if(embedded)await p.evaluate(()=>{
        const read=window.gdreamFetch;
        window.gdreamFetch=async path=>/^api\/cards\/\d/.test(path)
          ?new Response(JSON.stringify({gachaText:[null,null,null,'灯光亮起来了。\n一起走上舞台吧！']})):read(path);
      });
      await p.fill('#rc_p4','100');
      await save();await pool();
      await click('#rcDraw1');await click('#rcConfirm');
      await checkTicket(true);
      await p.waitForTimeout(700);await shot(p,embedded?'white-lua':'white-web');
      await p.waitForSelector('[data-phase=cut]');
      await p.waitForSelector('.sc-shot'); // automatic sequence
      assert.equal(await p.locator('.sc-ticket').count(),0);
      assert(await p.locator('.star4 .sc-gate').count());
      if(embedded){
        await p.waitForSelector('.sc-line:not(:empty)');
        await p.waitForTimeout(1450);await shot(p,'dialogue');
        await p.waitForTimeout(4250);await shot(p,'four');
      }
      await p.waitForSelector('#rcShow',{state:'detached',timeout:10000});
      assert.match(await p.innerText('#rcFunds'),/2000/);
      await click('#rcReplay');
      await p.evaluate(()=>{document.querySelector('#recruitDialog').hidden=true;gdreamCloseCardViewer()});
      assert.equal(await p.locator('#rcShow,body.rc-immersive').count(),0);
      await p.emulateMedia({reducedMotion:'reduce'});
      await click('#recruit');await click('#rcDraw1');await click('#rcConfirm');
      await p.waitForSelector('#rcReplay');
      assert.equal(await p.locator('#rcShow').count(),0);
      assert.match(await p.innerText('#rcFunds'),/1900/);
      await p.emulateMedia({reducedMotion:'no-preference'});
      await click('[data-tab="rules"]');
      await p.fill('#rc_p4','0');await p.fill('#rc_p3','100');await p.fill('#rc_pity','0');
      await save();await pool();
      await click('#rcDraw1');await click('#rcConfirm');
      await p.waitForSelector('#rcNext');
      await checkTicket(true);
      await click('#rcNext');
      await p.waitForSelector('.sc-stars div',{state:'attached'});
      assert.equal(await p.locator('.sc-stars div').count(),3);
      await p.keyboard.press('Escape');
      assert.equal(await p.locator('#rcShow').count(),0);
      assert.match(await p.innerText('#rcFunds'),/1800/);
      await click('[data-tab="rules"]');await p.fill('#rc_pity','1');
      await save();await pool();
      await p.evaluate(()=>{fxLog.length=0});
      await click('#rcDraw1');await click('#rcConfirm');
      await p.waitForSelector('.sc-ticket');
      await click('#rcNext');
      await p.waitForSelector('.sc-five');
      assert.match(await p.innerText('#rcFunds'),/1700/);
      await click('#rcSkip');
      assert.deepEqual(await p.evaluate(()=>fxLog),['start','stop']);
      await p.evaluate(()=>{cfg.sfxEnabled=false});
      const history=await p.evaluate(()=>bgm.slice());
      await click('#rcReplay');await p.waitForSelector('.sc-ticket');await click('#rcNext');
      await p.waitForSelector('.sc-five');
      assert.deepEqual(await p.evaluate(()=>bgm),history);
      await p.evaluate(()=>{document.querySelector('#recruitDialog').hidden=true;gdreamCloseCardViewer()});
      assert.deepEqual(await p.evaluate(()=>fxLog),['start','stop']);
      assert.equal(await p.locator('body.rc-immersive,.sc-five').count(),0);
      await click('#recruit');await click('[data-tab="rules"]');
      await p.fill('#rc_pity','0');await p.fill('#rc_p3','0');
      await save();await pool();
      await click('#rcDraw10');await click('#rcConfirm');
      await checkTicket(true);
      await p.mouse.click(640,360);
      assert.equal(await p.getAttribute('#rcShow','data-phase'),'cut');
      await click('#rcSkip');
      assert.equal(await p.locator('#rcShow').count(),0);
      await expectTrack('result');await click('#rcAgain');await expectTrack('pool');
      await click('#rcClose');await expectTrack('select');
      await p.evaluate(()=>{$('home').hidden=true});await expectTrack(null);
      await p.evaluate(()=>{$('home').hidden=false});await expectTrack('select');
      console.log('PASS: menu, pool, scout, result, gameplay transitions; exclusive BGM and five-star FX');
      console.log('PASS: white single + ten, red five, auto and manual cuts');
      await p.close();
      console.log(embedded?'DHTML/Lua':'browser','PASS: ten reveals in receipt order, replay, skip, 390x844 + 1366x768 viewer, automatic single, DUO cleanup, reduced motion, 2/3/4/5 stars with AE canvas, single 5 skip + muted replay + DUO interruption');
    }
    assert.equal(errors.length,0);
    console.log('PASS: real catalog, preview, native/custom rates, 24-card pages, pity in 10x, history, album and card art');
  }finally{server.kill();await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
