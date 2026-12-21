const {chromium}=require('playwright'),fs=require('fs'),assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({channel:'msedge',args:['--autoplay-policy=no-user-gesture-required']});
 try{
 const p=await browser.newPage({viewport:{width:960,height:540}});
 await p.setContent(require('./test_page')());
 const data={};
 for(const name of ['opening.webp','badge.png','shine.png','spark.png','five.ogg','1285.mp3','1015.mp3']){
  const dir=name.endsWith('mp3')?'sound/gdream/voice/':name.endsWith('ogg')?'sound/gdream/':'materials/gdream/five/';
  data[name]=fs.readFileSync('gdream_arcade/'+dir+name,'base64');
 }
 const results=await p.evaluate(async files=>{
  const bytes=k=>Uint8Array.from(atob(files[k]),c=>c.charCodeAt(0));
  window.gdreamFetch=async path=>{
   if(path.startsWith('local/voice/'))return new Response(bytes(path.split('/').pop()+'.mp3'));
   if(path.startsWith('local/five/'))return new Response(bytes(path.split('/').pop()));
   return Response.json({gachaText:['','','','测试台词']});
  };
  cfg.sfxEnabled=true;cfg.sfx=80;await enableAudio();
  const results=[];
  const proto=AudioBufferSourceNode.prototype,orig=proto.start;
  let voiceEnd,fxStart;
  proto.start=function(t,...args){
   if(this.buffer.duration>15)fxStart=t;else voiceEnd=t+this.buffer.duration;
   return orig.call(this,t,...args);
  };
  for(const id of [1285,1015]){
   const shot=document.createElement('div');document.body.appendChild(shot);
   const raw=await ctx.decodeAudioData(bytes(id+'.mp3').buffer);
   let trimmed,stop;
   await new Promise((ok,fail)=>{
    stop=fiveShow.start(shot,{id,star:5},0,Promise.resolve('data:image/png;base64,'+files['badge.png']),(dur,ms)=>{
     trimmed=ms-200;
     function check(){
      const n=+shot.firstChild.dataset.frame;
      if(n>=133){results.push({id,raw:raw.duration*1000,trimmed,fxDelay:(fxStart-voiceEnd)*1000,cardDelay:(ctx.currentTime-voiceEnd)*1000});ok()}
      else requestAnimationFrame(check);
     }
     check();
    },()=>fail(Error('failed to launch')));
   });
   stop();shot.remove();
  }
  return results;
 },data);
 console.log(results);assert(results[0].raw-results[0].trimmed>200);
 assert(Math.abs(results[1].raw-results[1].trimmed)<1);
 for(const x of results){assert(Math.abs(x.fxDelay)<.01);assert(x.cardDelay>=0&&x.cardDelay<100)}
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
