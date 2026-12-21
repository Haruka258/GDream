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
          const jpg=path.join('GMPublisher/gdream_arcade/materials/banners',name.replace(/\.webp$/i,'.jpg'));
          const source=fs.existsSync(jpg)?jpg:path.join('gdream_arcade/materials/banners',name);
          return fs.readFileSync(source).toString('base64');
        });
        await p.exposeFunction('readCard',(name,small)=>{
          const jpg=name.replace(/\.webp$/i,'.jpg');
          const png=name.replace(/\.webp$/i,'.png');
          const candidates=[
            path.join('cabinet/build/qol/acceptance-20261218/hd-png-stage',png),
            path.join('GMPublisher/gdream_cards_hd/materials/gdream/cards_hd',jpg),
            path.join('GMPublisher/gdream_arcade/materials/cards',jpg),
            path.join('gdream_arcade/materials/cards',name)
          ];
          const source=(small?candidates.slice(2):candidates).find(fs.existsSync);
          assert(source,'missing card asset in all package layers: '+name);
          return fs.readFileSync(source).toString('base64');
        });
        await p.exposeFunction('readFive',name=>{
          assert(['opening.webp','shine.png','spark.png','badge.png','five.ogg','scout.ogg','select.mp3','pool.mp3','result.mp3'].includes(name));
          if(name==='opening.webp'){
            const png='GMPublisher/gdream_arcade/materials/gdream/five/opening.png';
            if(fs.existsSync(png))return fs.readFileSync(png).toString('base64');
          }
          const dir=/\.(ogg|mp3)$/.test(name)?'sound/gdream':'materials/gdream/five';
          const publisher=path.join('GMPublisher/gdream_arcade',dir,name);
          const source=fs.existsSync(publisher)?publisher:path.join('gdream_arcade',dir,name);
          return fs.readFileSync(source).toString('base64');
        });
        await p.exposeFunction('readHit',index=>{
          const files=['118.mp3','2106.mp3'];
          if(index===-1)return JSON.stringify(['tap.mp3','flick.mp3']);
          const source=path.join('gdream_arcade/sound/gdream/voice',files[index-1]);
          return fs.readFileSync(source).toString('base64');
        });
        await p.setContent(require('./test_page')());
        await p.evaluate(()=>{
          window.gdream={recruit:sendDraw,board(action){if(action!==3)throw Error('unexpected board request')}};
          window.gdreamFetch=async path=>{
            if(path.startsWith('local/banners/'))return new Response(Uint8Array.from(atob(await readBanner(path.slice(14))),c=>c.charCodeAt(0)));
            if(path==='local/hitsounds')return new Response(await readHit(-1));
            if(/^local\/hitsounds\//.test(path)){
              const bytes=Uint8Array.from(atob(await readHit(+path.split('/').pop())),c=>c.charCodeAt(0));
              return new Response(bytes);
            }
            if(path.startsWith('local/voice/'))return new Response(Uint8Array.from(atob(await readHit(1)),c=>c.charCodeAt(0)));
            if(/^api\/cards\/\d/.test(path))return new Response(null,{status:404});
            if(path.startsWith('local/five/'))return new Response(Uint8Array.from(atob(await readFive(path.slice(11))),c=>c.charCodeAt(0)));
            if(path.startsWith('local/thumbs/'))return new Response(Uint8Array.from(atob(await readCard(path.slice(13),true)),c=>c.charCodeAt(0)));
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
      if(process.argv.includes('--picker')){
        await click('#recruit');await p.waitForSelector('#rcDraw10');await click('[data-tab="rules"]');
        const rows=p.locator('.bd-pool');
        await p.waitForSelector('#bdList option:nth-child(2)',{state:'attached'});
        await select('region',0);await p.fill('#bdSearch','2004');await p.selectOption('#bdList','2004');
        assert.equal(await rows.count(),1);
        assert.match(await rows.first().innerText(),/国服 #1762/);
        const a=await p.locator('#bdAdd').boundingBox(),b=await p.locator('#bdList').boundingBox();
        assert(a.x>=b.x+b.width&&Math.abs(a.y-b.y)<6);
        await click('#bdAdd');assert(await p.isDisabled('#bdAdd'));
        assert.equal(await rows.count(),2);assert.match(await rows.last().innerText(),/日服 #2004/);
        await shot(p,embedded?'picker-lua':'picker-web');
        await rows.last().getByText('移除').click();assert.equal(await rows.count(),1);
        await click('#bdAdd');await rows.last().getByText('设为主池').click();
        assert.match(await rows.first().innerText(),/#2004/);
        await rows.last().getByText('设为主池').click();
        await select('region',3);assert(await p.isDisabled('#bdAdd'));
        await save();await pool();
        await p.waitForSelector('#rcDraw10-1');
        assert.equal(await p.locator('.rc-pool-tabs').count(),0);
        const entries=p.locator('.rc-pool-row');
        assert.deepEqual(await entries.evaluateAll(rows=>rows.map(r=>r.dataset.pool)),['3:1762','0:2004']);
        assert(await entries.evaluateAll(([a,b])=>a.getBoundingClientRect().bottom<=b.getBoundingClientRect().top));
        if(embedded){
          await p.setViewportSize({width:1100,height:1420});
          await shot(p,'stacked');
          await p.setViewportSize({width:1366,height:768});
        }
        await click('#rcDraw10-1');assert.match(await p.innerText('.rc-confirm b'),/#2004/);
        await click('#rcCancel');await click('#rcDraw1');assert.match(await p.innerText('.rc-confirm b'),/#1762/);
        await click('#rcCancel');
        await click('#rcPoolList-1');await p.waitForSelector('#rcBook_current');
        await pool();await p.emulateMedia({reducedMotion:'reduce'});
        await click('#rcDraw1-1');await click('#rcConfirm');await p.waitForSelector('#rcReplay');
        await click('[data-tab="history"]');
        await p.waitForFunction(()=>document.querySelector('#rcBody').textContent.includes('#2004'));
        await click('[data-tab="rules"]');await save();
        assert.equal(await rows.count(),2);assert.match(await rows.first().innerText(),/#1762/);
        await p.setViewportSize({width:640,height:720});
        assert(await p.locator('.bd-chooser').evaluate(e=>e.scrollWidth<=e.clientWidth));
        await click('#rcReset');assert.equal(await rows.count(),1);
        await click('#rcClose');
        if(embedded){
          await p.click('#settings');await p.click('#pick');
          assert.equal(await p.locator('#samplePicker').isVisible(),true);
          assert.match(await p.innerText('#sampleInfo'),/内置合成音/);
        }
        await p.close();console.log(embedded?'DHTML/Lua':'Web','PASS: add/remove, default, duplicate, region, persist, stacked pools, reset and layout');
        continue;
      }
      await p.emulateMedia({reducedMotion:'no-preference'});
      const effect=fs.readFileSync('gdream_arcade/sound/gdream/five.ogg');
      assert.equal(require('node:crypto').createHash('sha256').update(effect).digest('hex'),
        'd85435f11504e3028ec17e9717a2bb48d3261eb111c69ee94517d8db76b1b827','unexpected five-star audio fixture');
      await p.evaluate(fanfare=>{
        window.fiveFrameTimes=[];
        const request=window.requestAnimationFrame.bind(window);
        window.requestAnimationFrame=callback=>request(time=>{
          const active=!!document.querySelector('canvas.sc-five'),started=performance.now();
          callback(time);
          if(active)fiveFrameTimes.push(performance.now()-started);
        });
        window.fullscreenLog=[];
        window.bgm=[];window.activeBgm=null;window.fxLog=[];window.sfxLog=[];
        const tracks={120:'select',85:'result',68:'pool',38:'scout'};
        // The current isolated stinger and the obsolete mixed soundtrack
        // are BOTH 505/30 s. Tag buffers by the actual shipped bytes, not length.
        const cue=Uint8Array.from(atob(fanfare),c=>c.charCodeAt(0)),effects=new WeakSet();
        const decode=BaseAudioContext.prototype.decodeAudioData;
        BaseAudioContext.prototype.decodeAudioData=function(bytes,...args){
          const a=new Uint8Array(bytes),match=a.length===cue.length&&a.every((x,i)=>x===cue[i]);
          const result=decode.call(this,bytes,...args);
          if(match)result.then(buffer=>effects.add(buffer));
          return result;
        };
        const draw=CanvasRenderingContext2D.prototype.drawImage;
        CanvasRenderingContext2D.prototype.drawImage=function(...a){
          if(this.canvas.className==='sc-five'&&a[1]===0&&a[2]===184&&a[3]===96){
            const j=Math.round((a[5]+a[7]/2+201)/79),event=sfxLog.at(-1);
            if(event?.key==='start'&&event.stars[j]===undefined)event.stars[j]=ctx.currentTime-event.when;
          }
          return draw.apply(this,a);
        };
        const proto=AudioBufferSourceNode.prototype;
        for(const key of ['start','stop']){
          const original=proto[key];
          proto[key]=function(...args){
            if(!this.loop&&effects.has(this.buffer))sfxLog.push({key,stars:[],when:args[0],voiceEnd:window.voiceEnd,delay:args[0]-this.context.currentTime});
            else if(key==='start'&&!this.loop&&this.buffer&&this.buffer.duration<15&&document.querySelector('.sc-five'))window.voiceEnd=args[0]+this.buffer.duration;
            else if(!this.loop&&this.buffer&&this.buffer.duration>=15)fxLog.push(key);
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
        if(window.gdream)window.gdream.immersive=active=>fullscreenLog.push(active);
        else new MutationObserver(()=>fullscreenLog.push(document.body.classList.contains('rc-immersive')))
          .observe(document.body,{attributes:true,attributeFilter:['class']});
      },effect.toString('base64'));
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
      if(embedded)assert(await p.locator('.bd-banner .bd-poster').evaluate(img=>img.src.startsWith('blob:')&&img.naturalWidth>0));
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
      await p.waitForSelector('#rcOwned',{state:'attached'});
      assert.equal(await p.locator('.bd-card.star5').count(),2);
      assert.equal(await p.locator('.bd-card .bd-record').count(),10);
      assert.equal(await p.locator('.bd-card img').count(),0);
      const ids=await p.locator('.bd-card').evaluateAll(xs=>xs.map(x=>x.dataset.id));
      const funds=await p.textContent('#rcFunds');
      await checkTicket(false);
      assert.equal(await p.innerText('.sc-pass .sc-logo'),'GiRLS BAND PARTY!');
      assert.equal(await p.getAttribute('#rcAuto','aria-pressed'),'false');
      if(embedded){await p.waitForTimeout(950);await shot(p,'intro');
        await p.mouse.click(640,360);
        assert.equal(await p.getAttribute('#rcShow','data-phase'),'cut');
        await p.waitForTimeout(1200);await shot(p,'stage')}
      else await p.click('#rcShow');
      for(let i=0;i<10;i++){
        if(i===0&&embedded)await p.evaluate(()=>gdreamKey('Space',true,false));
        else if(i===1)await p.keyboard.press('ArrowRight');
        else await click('#rcNext');
        assert.deepEqual(await p.evaluate(()=>bgm),['start']);
        assert.equal(await p.getAttribute('.sc-shot','data-id'),ids[i]);
        if(i===3||i===7){
          await p.waitForSelector('.sc-five');
          assert.equal(await p.getAttribute('.sc-five','aria-label'),'五星卡片 #'+ids[i]);
          const at=async(n,name)=>{
            await p.waitForFunction(n=>Number(document.querySelector('.sc-five').dataset.frame)>=n,n,{timeout:20000});
            if(name&&embedded&&i===3)await shot(p,name);
          };
          if(embedded&&i===3){
            await at(36,'line');await at(175,'strip');await at(308,'art');
          }
          await at(410);
          const starts=await p.evaluate(()=>sfxLog.filter(x=>x.key==='start'));
          assert.equal(starts.length,i===3?1:2);
          const times=starts.at(-1).stars;
          console.log('star draw minus FX start (s)',times);
          assert.equal(times.length,5);
          [11.95,12.10,12.25,12.40,13.18].forEach((t,j)=>assert(times[j]>=t&&times[j]-t<.1));
          if(embedded)assert(starts.every(x=>Math.abs(x.when-x.voiceEnd)<.001),'cue must start at end of speech');
          else assert(starts.every(x=>x.delay<=.21),'missing voice should not wait for card art');
          assert.deepEqual(await p.evaluate(()=>fxLog),[]); // Never start any other long, non-looping track.
          if(embedded&&i===3){await at(410,'five');await at(504,'final')}
        }else assert.equal(await p.locator('.sc-stars div').count(),2);
      }
      await click('#rcNext');
      assert.equal(await p.locator('#rcShow').count(),0);
      await expectTrack('result');
      assert.deepEqual(await p.evaluate(()=>fxLog),[]);
      assert.deepEqual(await p.evaluate(()=>sfxLog.map(x=>x.key)),['start','stop','start','stop']);
      await click('#rcReplay');await expectTrack('scout');
      if(embedded){
        await p.evaluate(()=>gdreamShowClick(-1,0,1920,1080));
        assert.equal(await p.getAttribute('#rcShow','data-phase'),'opening');
        await p.evaluate(()=>gdreamShowClick(1920,1080,3840,2160));
        assert.equal(await p.getAttribute('#rcShow','data-phase'),'cut');
        await p.evaluate(()=>{
          const rect=$('rcSkip').getBoundingClientRect();
          gdreamShowClick((rect.left+rect.width/2)*2,(rect.top+rect.height/2)*2,innerWidth*2,innerHeight*2);
        });
      }else await click('#rcSkip');
      await expectTrack('result');
      assert.equal(await p.locator('#rcShow').count(),0);
      assert.deepEqual(await p.evaluate(()=>bgm),['start','stop','start','stop']);
      assert.equal(await p.textContent('#rcFunds'),funds);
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
      assert.match(await p.textContent('#rcFunds'),/2100/);
      await click('[data-tab="album"]');
      await click('#rcBook_owned');
      await p.waitForSelector('.bd-entry');
      await click('.bd-card');
      await p.waitForFunction(()=>!document.querySelector('#rcViewerImage').hidden);
      if(embedded){
        await p.waitForFunction(()=>document.querySelector('#rcViewerImage').naturalWidth>0);
        assert.match(await p.locator('#rcViewerImage').evaluate(async img=>(await fetch(img.src)).headers.get('content-type')),/^image\/(?:png|jpeg)$/);
        assert.equal(await p.locator('#rcViewerImage').evaluate(img=>img.naturalWidth),1334);
      }
      await p.keyboard.press('Escape');
      await pool();
      await click('[data-tab="rules"]');
      if(embedded)await p.evaluate(()=>{
        const read=window.gdreamFetch;
        window.gdreamFetch=async path=>/^api\/cards\/\d/.test(path)
          ?new Response(JSON.stringify({gachaText:[null,null,null,'灯光亮起来了。\n一起走上舞台吧！']})):read(path);
      });
      await select('native',0);
      await p.fill('#rc_p4','100');await p.fill('#rc_p3','0');await p.fill('#rc_pity','0');
      await save();await pool();
      await click('#rcDraw1');await click('#rcConfirm');
      await checkTicket(true);
      await p.waitForTimeout(700);await shot(p,embedded?'white-lua':'white-web');
      assert.equal(await p.getAttribute('#rcAuto','aria-pressed'),'false');
      await p.click('#rcShow');
      await p.waitForSelector('[data-phase=cut]');
      await p.waitForTimeout(1950);
      assert.equal(await p.getAttribute('#rcShow','data-phase'),'cut');
      await click('#rcNext');
      await p.waitForSelector('.sc-shot');
      assert.equal(await p.locator('.sc-ticket').count(),0);
      assert(await p.locator('.star4 .sc-gate').count());
      if(embedded){
        await p.waitForSelector('.sc-line:not(:empty)');
        await p.waitForTimeout(1450);await shot(p,'dialogue');
        await p.waitForTimeout(4250);await shot(p,'four');
      }
      await p.waitForSelector('.sc-frame');
      await click('#rcNext');
      await p.waitForSelector('#rcShow',{state:'detached',timeout:10000});
      assert.match(await p.textContent('#rcFunds'),/2000/);
      await click('#rcReplay');
      await p.evaluate(()=>{document.querySelector('#recruitDialog').hidden=true;gdreamCloseCardViewer()});
      assert.equal(await p.locator('#rcShow,body.rc-immersive').count(),0);
      if(!embedded){
        await click('#recruit');await pool();
        await click('[data-tab="rules"]');
        await p.waitForSelector('#bdList option:nth-child(2)',{state:'attached'});
        await select('region',0);await p.fill('#bdSearch','2004');
        await p.selectOption('#bdList','2004');await click('#bdAdd');
        await save();await pool();
        await p.waitForSelector('#rcDraw1-1');
        assert.equal(await p.locator('.rc-pool-row .rc-progress').count(),2);
        assert.match(await p.innerText('.rc-pool-row:nth-child(2) .bd-info b'),/#2004/);
        await click('#rcClose');
      }
      await p.emulateMedia({reducedMotion:'reduce'});
      await click('#recruit');await click('#rcDraw1');await click('#rcConfirm');
      await p.waitForSelector('#rcReplay');
      assert.equal(await p.locator('#rcShow').count(),0);
      assert.match(await p.textContent('#rcFunds'),/1900/);
      await p.emulateMedia({reducedMotion:'no-preference'});
      await click('[data-tab="rules"]');
      await p.fill('#rc_p4','0');await p.fill('#rc_p3','100');await p.fill('#rc_pity','0');
      await save();await pool();
      await click('#rcDraw1');await click('#rcConfirm');
      await p.waitForSelector('#rcNext');
      await checkTicket(true);
      await click('#rcNext');
      await p.waitForSelector('[data-phase=cut]');
      await click('#rcNext');
      await p.waitForSelector('.sc-stars div',{state:'attached'});
      assert.equal(await p.locator('.sc-stars div').count(),3);
      await p.keyboard.press('Escape');
      assert.equal(await p.locator('#rcShow').count(),0);
      assert.match(await p.textContent('#rcFunds'),/1800/);
      await click('[data-tab="rules"]');await p.fill('#rc_pity','1');
      await save();await pool();
      await p.evaluate(()=>{fxLog.length=0});
      await click('#rcDraw1');await click('#rcConfirm');
      await p.waitForSelector('.sc-ticket');
      await click('#rcNext');
      await p.waitForSelector('[data-phase=cut]');
      await click('#rcNext');
      await p.waitForSelector('.sc-five');
      assert.match(await p.textContent('#rcFunds'),/1700/);
      await click('#rcSkip');
      assert.deepEqual(await p.evaluate(()=>fxLog),[]);
      await p.evaluate(()=>{cfg.sfxEnabled=false});
      const history=await p.evaluate(()=>bgm.slice());
      await click('#rcReplay');await p.waitForSelector('.sc-ticket');await click('#rcNext');await p.waitForSelector('[data-phase=cut]');await click('#rcNext');
      await p.waitForSelector('.sc-five');
      assert.deepEqual(await p.evaluate(()=>bgm),history);
      await p.evaluate(()=>{document.querySelector('#recruitDialog').hidden=true;gdreamCloseCardViewer()});
      assert.deepEqual(await p.evaluate(()=>fxLog),[]);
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
       const frameStats=await p.evaluate(()=>{
         const xs=fiveFrameTimes.slice().sort((a,b)=>a-b);
         return {frames:xs.length,mean:+(xs.reduce((a,b)=>a+b,0)/Math.max(1,xs.length)).toFixed(2),p95:+(xs[Math.floor(xs.length*.95)]||0).toFixed(2),max:+(xs.at(-1)||0).toFixed(2)};
       });
       assert(frameStats.frames>0&&frameStats.p95<33.3,'AE reveal canvas exceeds its 30 FPS frame budget');
       console.log((embedded?'embedded':'web')+' AE Canvas callback ms:',JSON.stringify(frameStats));
      console.log('PASS: menu, pool, scout, result, gameplay transitions; exclusive BGM and five-star FX');
      console.log('PASS: white single + ten, red five, manual ticket tear by default');
      if(embedded){
        await click('#settings');await click('#pick');
        await p.waitForFunction(()=>document.querySelector('#sampleInfo').textContent.includes('找到 2 个文件'));
        await p.waitForFunction(()=>document.querySelector('#sampleList').options.length>0);
        assert.equal(await p.locator('#sampleList option').count(),2);
        await p.selectOption('#voice','tap');await p.selectOption('#sampleList','0');await p.click('#sampleApply');
        await p.waitForFunction(()=>document.querySelector('#sampleInfo').textContent.includes('tap.mp3'));
        await p.selectOption('#sampleList','1');await p.click('#sampleApply');
        await p.waitForFunction(()=>document.querySelector('#sampleInfo').textContent.includes('flick.mp3'));
        await p.click('#sampleBatch');
        await p.waitForFunction(()=>document.querySelector('#sampleInfo').textContent.includes('导入 2/2'));
        await p.click('#clearVoice');await p.waitForFunction(()=>document.querySelector('#sampleInfo').textContent.includes('内置合成音'));
        console.log('DHTML sound folder read and sounds import/restore pass');
      }
      await p.close();
      console.log(embedded?'DHTML/Lua':'browser','PASS: ten reveals, manual progression, replay/skip, responsive full-screen viewer, reduced motion, AE 5-star canvas, single 5 skip and DUO cleanup');
    }
    assert.equal(errors.length,0);
    console.log('PASS: real catalog, preview, native/custom rates, 24-card pages, pity in 10x, history, album and card art');
  }finally{server.kill();await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
