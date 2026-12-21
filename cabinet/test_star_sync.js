// Use the bundled player and record the first atlas draw of each star.
// The virtual audio clock lets long voice clips and slow frames run instantly.
const vm=require('node:vm'),assert=require('node:assert/strict');
const src=require('./test_page')().split('const fiveShow=(()=>{')[1].split('function dialogue(')[0];
const cues=[11.95,12.10,12.25,12.40,13.18];
async function test(duration,hz){
 const blank=()=>{},image={width:960,height:540},starts=[],stars=[];
 let firstArt,raf,ms=0,elapsed=0,starCount=0;
 const ctx={get currentTime(){return 18+ms/1000},createGain:()=>({gain:{},connect:blank}),
   createBufferSource:()=>({connect:blank,disconnect:blank,start(t){starts.push(t)},stop:blank})};
 const paint=new Proxy({drawImage(_,x,y,w,h){
   if(arguments.length===5&&firstArt===undefined)firstArt=ctx.currentTime-starts.at(-1);
   if(x===0&&y===184&&w===96&&h===96&&++starCount>stars.length)stars.push(ctx.currentTime-starts.at(-1));
 }},{get:(a,k)=>a[k]??blank});
 const doc={createElement:()=>({style:{},dataset:{},setAttribute:blank,getContext(){paint.canvas=this;return paint}})};
 const env={window:{gdream:{}},document:doc,ctx,cfg:{sfxEnabled:true,sfx:80},sounds:{},innerWidth:960,innerHeight:540,
   performance:{now:()=>ms},requestAnimationFrame:fn=>{raf=fn},cancelAnimationFrame:blank,setTimeout:blank,clearTimeout:blank,
   bestPools:{details:async()=>null},img:image,duration};
 const start=vm.runInNewContext('(()=>{'+src+
  'asset=async name=>name==="five.ogg"?{duration:505/30}:img;line=async()=>"";voice=()=>duration?Promise.resolve({duration}):null;image=async()=>img;return start;})()',env);
 start({isConnected:true,appendChild:blank},{id:1,star:5},0,Promise.resolve('art'),d=>elapsed=d,()=>{throw Error('start failed')});
 await new Promise(r=>setImmediate(r));
 assert.equal(starts.length,duration?2:1);
 assert(Math.abs(starts.at(-1)-18.2-duration)<1e-6);
 for(let i=1;raf&&i<4000;i++){
   ms=i*1000/hz;const cb=raf;raf=null;starCount=0;cb(ms);
 }
 const errors=stars.map((t,i)=>Math.round((t-cues[i])*1000));
 console.log({duration,hz,firstArtMs:Math.round(firstArt*1000),errorsMs:errors});
 assert(firstArt>=0&&firstArt<=1/hz+.0001,'first card frame must follow speech immediately');
 assert.equal(stars.length,5);assert(errors.every(x=>x>=-1&&x<=Math.ceil(1000/hz)+1));
 assert(ms<=elapsed+1000/hz);
}
(async()=>{for(const d of [0,1.75,5.4])for(const hz of [60,24])await test(d,hz)})().catch(e=>{console.error(e);process.exitCode=1});
