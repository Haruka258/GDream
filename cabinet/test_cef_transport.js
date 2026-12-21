// Exercise the shipped bridge, including fallback from the asset:// scheme.
// Playwright does not mount GMAs: substitute only the test image's source.
const {chromium}=require('playwright');
const fs=require('node:fs'),assert=require('node:assert/strict');
(async()=>{
  const browser=await chromium.launch({channel:'msedge',headless:true});
  try{
    const page=await browser.newPage();
    await page.addScriptTag({path:'cabinet/bridge.js'});
    const png=fs.readFileSync('gdream_arcade/materials/gdream/five/badge.png');
    const result=await page.evaluate(async data=>{
      const directURL='asset://garrysmod/materials/gdream/five/badge.png';
      const real=Object.getOwnPropertyDescriptor(HTMLImageElement.prototype,'src');
      const attempts=[],requests=[];
      Object.defineProperty(HTMLImageElement.prototype,'src',{
        ...real,set(url){
          attempts.push(url);
          if(url===directURL)real.set.call(this,'data:image/png;base64,'+data);
          else if(!url.endsWith('slow.png'))real.set.call(this,'data:image/png;base64,AA==');
        }
      });
      const bytes='A'.repeat(24576)+'B'.repeat(24576)+'\u0000\u00ffZ';
      window.gdream={request(id,path,direct){
        requests.push([path,direct]);
        if(direct)return window.gdreamAsset(id,path);
        if(path==='denied')return window.gdreamReceive(id,'',-403);
        if(path==='bad-data')return window.gdreamReceive(id,'@@',1);
        if(path==='empty')return window.gdreamReceive(id,'',1);
        for(let n=0;n<bytes.length;n+=24576)
          window.gdreamReceive(id,btoa(bytes.slice(n,n+24576)),n+24576>=bytes.length?1:0);
        window.gdreamReceive(id,'',1); // late data cannot resolve another request
      }};
      const read=async(path,material)=>{
        const res=await window.gdreamFetch(path,material);
        const bin=new Uint8Array(await res.arrayBuffer());
        return bin.length===bytes.length&&bin.every((v,i)=>v===bytes.charCodeAt(i));
      };
      const image=await window.gdreamFetch('materials/gdream/five/badge.png',true);
      const direct=[image.naturalWidth,image.naturalHeight,window.gdreamBridgeStats()];
      const good=await Promise.all([read('materials/gdream/five/missing.png',true),
        read('materials/gdream/five/slow.png',true),read('binary',false)]);
      // After two failures this page skips asset:// instead of waiting on every card.
      good.push(await read('materials/cards/42_normal.jpg',true));
      const failures=await Promise.all(['denied','bad-data'].map(async path=>{
        try{await window.gdreamFetch(path);return false}catch(e){return true}
      }));
      const empty=await (await window.gdreamFetch('empty')).arrayBuffer();
      return {attempts,requests,direct,good,failures,empty:empty.byteLength,final:window.gdreamBridgeStats()};
    },png.toString('base64'));
    assert.deepEqual(result.direct.slice(0,2),[640,288]);
    assert.equal(result.direct[2].materials,1);
    assert.equal(result.direct[2].bytesReceived,0);
    assert.equal(result.attempts.length,3);
    assert(result.good.every(Boolean)&&result.failures.every(Boolean));
    assert.equal(result.empty,0);
    assert.deepEqual(result.final,{pending:0,materials:1,directFailures:2,chunks:12,bytesReceived:196620});
    console.log('PASS: mounted image simulation, legacy bytes, decode error, timeout, late response and cleanup',result.final);
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
