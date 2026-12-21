"use strict";
// Timeline adapted from the supplied 五星抽卡.aep and its 505-frame export.
// The movie's demo characters and template captions are never shown.
const fiveShow=(()=>{
  const fps=30,end=505,assets=new Map();
  // Attacks in the shipped five.ogg, seconds from the start of the FX stem.
  const starCues=[11.95,12.10,12.25,12.40,13.18];
  const clamp=x=>Math.min(1,Math.max(0,x));
  const ramp=(f,a,b)=>clamp((f-a)/(b-a));
  const ease=x=>x*x*(3-2*x);
  function image(url){
    return new Promise((resolve,reject)=>{
      if(!url)return reject(Error('missing artwork'));
      const im=new Image();
      im.onload=()=>resolve(im);im.onerror=()=>reject(Error('image decode'));im.src=url;
    });
  }
  async function read(name){
    const audio=name.endsWith('.ogg')||name.endsWith('.mp3');
    const url='gdream_arcade/'+(audio?'sound/gdream/':'materials/gdream/five/')+name;
    if(!window.gdreamFetch&&!audio)return image(url);
    if(!window.gdreamFetch&&location.protocol==='file:')return url;
    const r=await (window.gdreamFetch?window.gdreamFetch('local/five/'+name,!audio):fetch(url));
    if(r instanceof Image)return r;
    if(!r.ok)throw Error(name);
    if(audio)return ctx.decodeAudioData(await r.arrayBuffer());
    const bytes=new Uint8Array(await r.arrayBuffer());
    const mime=bytes[0]===0xff&&bytes[1]===0xd8?'image/jpeg':
      bytes[0]===0x89&&bytes[1]===0x50&&bytes[2]===0x4e&&bytes[3]===0x47?'image/png':'image/webp';
    const addr=URL.createObjectURL(new Blob([bytes],{type:mime}));
    try{return await image(addr)}finally{URL.revokeObjectURL(addr)}
  }
  function asset(name){
    if(!assets.has(name))assets.set(name,read(name).catch(()=>{assets.delete(name);return null}));
    return assets.get(name);
  }
  // Only request the text for awarded rare cards. Never confuse the title
  // (prefix) with the actual scouting line (gachaText).
  const lines=new Map(),voices=new Map();
  function line(id){
    if(!lines.has(id)){
      const p=request('/bd/api/cards/'+id+'.json').then(row=>{
        const values=row&&row.gachaText;
        const clean=v=>typeof v==='string'?v.replace(/\r/g,'').trim().slice(0,240):'';
        return Array.isArray(values)?clean(values[3])||clean(values[2]):'';
      }).catch(()=>{lines.delete(id);return ''});
      if(lines.size>=120)lines.delete(lines.keys().next().value);
      lines.set(id,p);
    }
    return lines.get(id);
  }
  // Ignore trailing encoder silence once per cached line, not on every frame.
  // Require quiet across all channels; leave 30 ms after the last audible sample.
  function trimVoice(sound){
    let end=0;
    for(let i=0;i<sound.numberOfChannels;i++){
      const samples=sound.getChannelData(i);
      let n=samples.length;
      while(n>end&&Math.abs(samples[n-1])<.001)n--;
      end=n;
    }
    if(!end||sound.length-end<sound.sampleRate*.08)return sound;
    const length=end+Math.round(sound.sampleRate*.03);
    const clip=ctx.createBuffer(sound.numberOfChannels,length,sound.sampleRate);
    for(let i=0;i<sound.numberOfChannels;i++)
      clip.getChannelData(i).set(sound.getChannelData(i).subarray(0,length));
    return clip;
  }
  async function localVoice(id){
    // Local user-supplied media only. GMod resolves the extension in Lua.
    const paths=window.gdreamFetch?['local/voice/'+id]:
      ['ogg','mp3','wav'].map(ext=>'gdream_arcade/sound/gdream/voice/'+id+'.'+ext);
    for(const path of paths){
      const response=await (window.gdreamFetch?window.gdreamFetch(path):fetch(path));
      if(!response.ok)continue;
      const bytes=await response.arrayBuffer();
      if(!bytes.byteLength||bytes.byteLength>2097152)return null;
      const sound=await ctx.decodeAudioData(bytes);
      return sound.duration>0&&sound.duration<15?trimVoice(sound):null;
    }
    return null;
  }
  function voice(id){
    if(!cfg.sfxEnabled||!cfg.sfx||!ctx||(!window.gdreamFetch&&location.protocol==='file:'))return null;
    if(!voices.has(id)){
      if(voices.size>=10)voices.delete(voices.keys().next().value);
      voices.set(id,localVoice(id).catch(()=>null));
    }
    return voices.get(id);
  }
  function warm(items){
    if(items.some(item=>item.star===5)){
      for(const name of ['opening.webp','badge.png','spark.png','shine.png'])asset(name);
    }
    for(const item of items)if(item.star>=3)line(item.id);
    if(cfg.sfxEnabled&&cfg.sfx&&ctx&&items.some(item=>item.star===5))asset('five.ogg');
    for(const item of items)if(item.star===5)voice(item.id);
  }
  function music(speech,when){
    if(!cfg.sfxEnabled||!cfg.sfx||!ctx||!speech)return ()=>{};
    const src=ctx.createBufferSource(),level=ctx.createGain();
    src.buffer=speech;level.gain.value=clamp(cfg.sfx/100);
    src.connect(level);level.connect(sounds.output);
    src.start(when??(ctx.currentTime+.2));
    let ended=false;
    const stop=()=>{if(ended)return;ended=true;try{src.stop()}catch(e){}src.disconnect();level.disconnect()};
    return stop;
  }
  function subtitle(c,meta,W,H){
    if(!meta.line)return;
    const size=Math.max(36,Math.min(60,W/21)),width=W*.86;
    c.font='700 '+size+'px "Microsoft YaHei",sans-serif';
    c.textAlign='center';c.textBaseline='middle';
    let rows=meta.rows;
    if(!rows||meta.wrapWidth!==width||meta.wrapped!==meta.line){
    meta.wrapWidth=width;meta.wrapped=meta.line;
    rows=meta.rows=[];
    for(const raw of meta.line.split('\n')){
      let row='';
      for(const ch of raw.trim()){
        if(row&&c.measureText(row+ch).width>width){rows.push(row);row=''}
        row+=ch;
      }
      if(row)rows.push(row);
    }
    }
    const gap=size*1.35;
    c.translate(W/2,H/2);
    const scale=Math.min(1,H*.64/(gap*rows.length));
    c.scale(scale,scale);
    c.fillStyle='#fff';c.shadowColor='#ff5229';c.shadowBlur=15;
    rows.forEach((s,i)=>c.fillText(s,0,(i-(rows.length-1)/2)*gap,width));
  }
  // Coordinates are in 1920x1080 composition space. Width adapts to the viewport.
  function draw(c,f,art,meta,item,[bg,atlas,spark,shine],cueTime){
    const W=1080*c.canvas.width/c.canvas.height,H=1080,Y=540;

    c.setTransform(c.canvas.height/H,0,0,c.canvas.height/H,0,0);
    if(f<315){c.fillStyle='#050409';c.fillRect(0,0,W,H)}
    const label=(text,size,x,y,max,align='center')=>{
      c.fillStyle='#fff';c.textAlign=align;c.textBaseline='middle';
      c.font='900 '+size+'px "Microsoft YaHei",sans-serif';
      c.shadowBlur=8;c.shadowColor='#6d0c2a99';
      c.fillText(text,x,y,max);c.shadowBlur=0;
    };
    if(f>=315){
      // Cache the final crop at actual canvas resolution, not the animated zoom.
      const layer=meta.still||(meta.still=document.createElement('canvas'));
      const {width,height}=c.canvas;
      if(!meta.cached||layer.width!==width||layer.height!==height){
        layer.width=width;layer.height=height;
        const g=layer.getContext('2d',{alpha:false});
        const s=Math.max(width/art.width,height/art.height);
        g.fillStyle='#050409';g.fillRect(0,0,width,height);
        g.drawImage(art,(width-art.width*s)/2,(height-art.height*s)/2,art.width*s,art.height*s);
        meta.cached=true;
      }
      c.save();c.resetTransform();c.drawImage(layer,0,0);c.restore();
    }else{
    if(f<145){
      const i=Math.min(57,Math.floor(f/2));
      c.drawImage(bg,i%6*480,Math.floor(i/6)*270,480,270,0,0,W,H);
      c.save();
      c.globalAlpha=ramp(f,3,12)*(1-ramp(f,127,142));
      subtitle(c,meta,W,H);
      c.restore();
    }
    if(f>=105&&f<145){
      c.save();
      c.globalAlpha=ramp(f,105,121)*(1-ramp(f,132,145));
      c.shadowColor='#ff6817';c.shadowBlur=22;
      const span=W*ease(ramp(f,105,127));
      c.fillStyle='#fffbe3';c.fillRect((W-span)/2,Y-3,span,6);
      c.restore();
    }
    if(f<116)return;
    // Master matte scale Y: 0 / 2 / 55 / 55 / 100 percent.
    const aperture=f<132?.02*ramp(f,116,132):f<145?.02+.53*ease(ramp(f,132,145)):
      .55+.45*ease(ramp(f,266,295));
    c.save();c.beginPath();c.rect(0,Y-Y*aperture,W,H*aperture);c.clip();
    function photo(zoom,x,y,opacity=1){
      const s=Math.max(W/art.width,H/art.height)*zoom;
      const w=art.width*s,h=art.height*s;
      c.globalAlpha=clamp(opacity);
      c.drawImage(art,(W-w)*x,(H-h)*y,w,h);
      c.globalAlpha=1;
    }
    // The three close-ups are the *same* awarded card. Track its center,
    // upper-left and upper-right areas, then zoom back to the whole scene.
    if(f<204){
      const p=ease(ramp(f,139,190));photo(1.72-.25*p,.56-.18*p,.46-.12*p);
    }else if(f<257){
      const p=ease(ramp(f,204,257));photo(1.84-.27*p,.18+.24*p,.26);
    }else{
      const z=2.18-.30*ease(ramp(f,257,293))-.88*ease(ramp(f,293,301));
      photo(z,.74-.24*ramp(f,268,301),.25+.25*ramp(f,268,301));
      if(f>=300&&f<315)photo(1+.30*ramp(f,300,315),.5,.5,.5*(1-ramp(f,300,315)));
    }
    for(const cut of [204,257,300]){
      const t=Math.abs(f-cut);
      if(t<6){
        c.globalAlpha=.34*(1-t/6);
        c.fillStyle='#fff';c.fillRect(0,0,W,H);
        c.globalAlpha=1;
      }
    }
    c.restore();
    }
    if(f<300)return;
    c.save();c.globalCompositeOperation='screen';
    for(let i=0;i<(window.gdream?18:34);i++){
      const phase=(f/47+i*.371)%1,sz=(i%4+1)*20*Math.sin(phase*Math.PI);
      const x=W*((i*61%101)/100),y=(i*283%1160)-phase*95;
      c.globalAlpha=.86*Math.sin(phase*Math.PI);
      c.drawImage(spark,x-sz/2,y-sz/2,sz,sz);
    }
    c.restore();
    if(f<319)return;
    // Label comp is 24 fps. Its red ribbon and the attribute/star glyphs
    // are cropped from the user's GachaSpin atlas, without replacement art.
    const enter=ease(ramp(f,319,332));
    const scale=Math.min(1.08,W/820);
    c.save();
    c.translate(W-395*scale+(1-enter)*W*.92,866-(1-enter)*130);
    c.rotate(-.105);c.scale(scale,scale);
    c.drawImage(atlas,0,0,640,170,-320,-85,640,170);
    if(f>=326){
      c.save();c.globalAlpha=ramp(f,326,334);
      const symbol=['happy','powerful','cool','pure'].indexOf(meta.attribute);
      if(symbol>=0)c.drawImage(atlas,(2+symbol)*96,184,96,96,-270,-69,54,54);
      label(meta.prefix||'#'+item.id,34,-205,-41,445,'left');
      label(meta.name||'#'+item.id,73,0,29,505);
      if(item.dup===undefined)c.drawImage(atlas,96,184,96,96,210,-152,94,94);
      const tag=[item.up?'UP':'',item.dup===undefined?'':'兑换券 +'+item.dup].filter(Boolean).join('  ');
      if(tag)label(tag,28,244,-181,185);
      c.restore();
    }
    for(let j=0;j<5;j++){
      const age=(cueTime-starCues[j])*fps;
      if(age<0)continue;
      const x=-201+j*79,y=-90,sz=84+96*(1-ease(ramp(age,0,7)));
      c.drawImage(atlas,0,184,96,96,x-sz/2,y-sz/2,sz,sz);
      if(age<12){
        c.save();c.globalCompositeOperation='screen';c.globalAlpha=1-age/12;
        c.drawImage(shine,x-135,y-135,270,270);c.restore();
      }
    }
    c.restore();
  }
  function start(shot,item,region,artURL,onStart,onFail){
    let stopped=false,raf,stops=[];
    const info={};
    const textReady=line(item.id).then(value=>{info.line=value});
    const speech=voice(item.id);
    const cue=cfg.sfxEnabled&&cfg.sfx&&ctx?asset('five.ogg'):null;
    // Keep an unavailable service or slow local decoder from stalling a roll.
    const deadline=new Promise(resolve=>setTimeout(()=>resolve(null),1100));
    const ready=Promise.all([Promise.race([speech,deadline]),Promise.race([textReady,deadline]),Promise.race([cue,deadline])]);
    bestPools.details(item.id,region).then(x=>{if(x)Object.assign(info,x)});
    const timeout=setTimeout(fail,1900);
    function cancel(){
      stopped=true;clearTimeout(timeout);cancelAnimationFrame(raf);for(const stop of stops.splice(0))stop();
    }
    function fail(){
      if(stopped)return;
      cancel();onFail();
    }
    const images=['opening.webp','badge.png','spark.png','shine.png'].map(asset);
    Promise.all([artURL.then(image),Promise.all(images),ready]).then(([art,kit,[clip,,fanfare]])=>{
      if(stopped||!shot.isConnected)return;
      if(kit.some(x=>!x))return fail();
      clearTimeout(timeout);
      const surface=document.createElement('canvas');
      surface.style.position='absolute';surface.className='sc-five';
      surface.setAttribute('aria-label','五星卡片 #'+item.id);
      const c=surface.getContext('2d',{alpha:false});
      if(!c)return fail();
      shot.appendChild(surface);
      const start=performance.now();
      let last=-1;
      let cueStart=null,nextStar=0;
      const lead=.2+(clip?clip.duration:0);
      // Only silent captions need a reading timer. A voiced card opens on
      // the first presented frame after the final sample of its line.
      const openAt=clip||!info.line?0:Math.min(3.4,1.2+info.line.length*.075);
      try{
        // One Web Audio clock: no frame dependency or gap after speech.
        const when=ctx?ctx.currentTime+.2:0;
        if(clip){
          stops.push(music(clip,when));
          cueStart=when+clip.duration;
        }
        if(fanfare){
          const at=when+(clip?clip.duration:0);
          stops.push(music(fanfare,at));
          cueStart=at;
        }
      }catch(e){/* keep the animation running without audio */}
      function frame(stamp){
        if(stopped||!shot.isConnected)return;
        const cueTime=cueStart===null?(stamp-start)/1000-lead:ctx.currentTime-cueStart;
        // Wind up the light streak in the last 120 ms, skip the almost
        // closed slit, then rejoin the original timeline before the stars.
        const since=cueTime-openAt;
        let frameNo;
        if(since<0){
          const elapsed=Math.max(0,cueTime+lead);
          const intro=lead+openAt-.12;
          const fade=Math.min(.4,intro*.5);
          frameNo=since>=-.12?105+11*ramp(since,-.12,0):
            elapsed<fade?12*elapsed/fade:12+93*ramp(elapsed,fade,intro);
        }else if(since<.4)frameNo=133+30*since;
        else if(cueTime<7.15)frameNo=145+112*ramp(cueTime,openAt+.4,7.15);
        else if(cueTime<10)frameNo=257+43*ramp(cueTime,7.15,10);
        else frameNo=cueTime*fps;
        const n=Math.min(end-1,Math.floor(frameNo));
        // An attack can fall between two 30 fps frames. Paint immediately
        // and catch up all crossed cues after a slow frame.
        const attack=nextStar<starCues.length&&cueTime>=starCues[nextStar];
        while(nextStar<starCues.length&&cueTime>=starCues[nextStar])nextStar++;
        // The middle of the opening uses one atlas tile per two frames.
        if(attack||n!==last&&!(n>12&&n<105&&n%2===1&&last===n-1&&info.lastLine===info.line)){
          info.lastLine=info.line;
          // Keep GMod's CEF canvas cheaper to composite; browser preview keeps
          // full resolution. This only affects decorative reveal artwork.
          const cap=window.gdream&&n<end-1?720:1080;
          const scale=Math.min(1,(cap*16/9)/innerWidth,cap/innerHeight);
          const w=Math.max(1,Math.round(innerWidth*scale)),h=Math.max(1,Math.round(innerHeight*scale));
          if(surface.width!==w||surface.height!==h){surface.width=w;surface.height=h}
          draw(c,n,art,info,item,kit,cueTime);last=n;
          surface.dataset.frame=n;
        }
        if(n<end-1)raf=requestAnimationFrame(frame);
      }
      frame(start);onStart((end/fps+lead)*1000,clip?lead*1000:0);
    }).catch(fail);
    return cancel;
  }
  // Keep voice and caption on the same clock; a missing line never stalls a draw.
  function dialogue(item,node,begin){
    let cancelled=false,stop=()=>{},timer;
    const limit=new Promise(resolve=>{timer=setTimeout(()=>resolve([]),900)});
    Promise.race([Promise.all([line(item.id),voice(item.id)]),limit]).then(([text,clip])=>{
      clearTimeout(timer);
      if(cancelled||!node.isConnected)return;
      node.textContent=text||'';
      if(clip)try{stop=music(clip)}catch(e){}
      begin(clip?(clip.duration+.2)*1000:text?3800:1100);
    });
    return ()=>{cancelled=true;clearTimeout(timer);stop()};
  }
  // The local recording is shared, but its playback belongs to one receipt.
  function preload(){
    if(cfg.sfxEnabled&&cfg.volume&&ctx)asset('scout.ogg');
  }
  // Repeat lengths measured on the supplied audio decoded at 48 kHz.
  const repeats={'select.mp3':2633144,'pool.mp3':1385866,'result.mp3':1800000,'scout.ogg':1503237};
  let menu,menuName,selectOffset=0;
  $('menuVolume').oninput=syncMenu;
  function syncMenu(){
    const value=$('prefs').hidden?cfg.menuVolume:+$('menuVolume').value;
    const name=$('home').hidden||$('rcShow')||!ctx||previewSource?null:
      !$('recruitDialog').hidden?($('rcReplay')?'result.mp3':'pool.mp3'):'select.mp3';
    if(name===menuName){if(menu)menu.adjust(value);return}
    if(menu){
      selectOffset=previewSource&&menuName==='select.mp3'?menu.position():0;
      menu.stop();
    }
    menuName=name;
    menu=name?loop(name,value,name==='select.mp3'?selectOffset:0):null;
    if(name||$('home').hidden)selectOffset=0;
  }
  function unlock(){
    if($('home').hidden)return;
    enableAudio().then(syncMenu).catch(()=>{});
    if(ctx){
      document.removeEventListener('click',unlock);
      document.removeEventListener('keydown',unlock);
    }
  }
  document.addEventListener('click',unlock);
  document.addEventListener('keydown',unlock);
  const watcher=new MutationObserver(syncMenu);
  for(const id of ['home','prefs','recruitDialog'])watcher.observe($(id),{attributes:true,attributeFilter:['hidden']});
  watcher.observe($('rcBody'),{childList:true});
  function soundtrack(){
    syncMenu();
    return loop('scout.ogg');
  }
  function loop(name,value=cfg.volume,offset=0){
    let began;
    let stopped=false,quiet=false,source,level,player;
    let volume=clamp(value/100);
    function duck(on){
      quiet=on;
      const target=volume*(quiet ? .38 : 1);
      if(level)level.gain.setTargetAtTime(target,ctx.currentTime,.09);
      if(player)player.volume=target;
    }
    if(ctx&&(name!=='scout.ogg'||(volume&&cfg.sfxEnabled)))asset(name).then(track=>{
      if(stopped||!track)return;
      if(typeof track==='string'){
        player=new Audio(track);player.loop=true;if(offset)player.currentTime=offset;duck(quiet);
        player.play().catch(()=>{});return;
      }
      source=ctx.createBufferSource();
      source.buffer=track;source.loop=true;
      source.loopStart=name==='scout.ogg'?6:3;
      source.loopEnd=source.loopStart+repeats[name]/48000;
      level=ctx.createGain();level.gain.value=volume*(quiet ? .38 : 1);
      source.connect(level);level.connect(ctx.destination);began=ctx.currentTime;source.start(began,offset);
    });
    return {position(){
      if(player)return player.currentTime;
      if(!source)return offset;
      const t=offset+ctx.currentTime-began;
      return t<source.loopEnd?t:source.loopStart+(t-source.loopStart)%(source.loopEnd-source.loopStart);
    },duck,adjust(v){volume=clamp(v/100);duck(quiet)},stop(){
      stopped=true;
      if(player)player.pause();
      if(source){source.stop();source.disconnect();level.disconnect()}
    }};
  }
  return {warm,start,dialogue,soundtrack,preload,syncMenu};
})();
