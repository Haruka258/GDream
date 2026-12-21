const {chromium}=require('playwright'),assert=require('node:assert/strict');
(async()=>{
 const b=await chromium.launch({channel:'msedge',headless:true});
 try{
 const p=await b.newPage();await p.setContent(require('./test_page')());
 await require('./test_page').loadTrack(p);
 await p.evaluate(()=>{
 $('home').hidden=true;canvas.hidden=false;cfg.infiniteLife=false;
 session=new Session(chart,cfg,()=>{});window.values=[];
 const proto=CanvasRenderingContext2D.prototype,text=proto.fillText;proto.fillText=function(s,...args){values.push(String(s));return text.call(this,s,...args)};
 });
 const original=process.argv.includes('--baseline');
 for(const [w,h,native] of [[1366,726,true],[1280,540,true],[1920,1038,true],[640,400,false],[390,844,false],[320,568,false]]){
 await p.setViewportSize({width:w,height:h});
 for(const hp of [100,68.2,0,-1]){
 const texts=await p.evaluate(([hp,native])=>{
 $('stagePause').hidden=native;cfg.infiniteLife=hp<0;session.hp=Math.max(hp,0);values.length=0;
 draw(1.2);return values;
 },[hp,native]);
 if(!original)assert(texts.includes(hp<0?'∞':Math.round(hp*10)+'/1000')||texts.includes(hp<0?'∞':String(Math.round(hp*10))),JSON.stringify(texts));
 if(w===1366||hp===100)await p.screenshot({path:process.env.SCOUT_EVIDENCE+'/'+(original?'old-':'')+w+'-'+hp+'.png',clip:{x:Math.max(0,w-430),y:0,width:Math.min(w,430),height:Math.ceil(h*.15)}});
 }
 console.log('PASS',w,h);
 }
 }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1});

