"use strict";
// One browser-local collection, independent of the chart and music sources.
let bank={},storeDB,loadedSamples;
const loadBank=new Promise((resolve,reject)=>{
  const open=indexedDB.open('phase07-sounds',1);
  open.onupgradeneeded=()=>open.result.createObjectStore('samples');
  open.onerror=reject;
  open.onsuccess=()=>{
    storeDB=open.result;
    const read=storeDB.transaction('samples').objectStore('samples').get('bank');
    read.onsuccess=()=>{bank=read.result||{};resolve()};
    read.onerror=reject;
  };
}).catch(()=>{storeDB=null});
function sampleInfo(message=''){
  const entry=bank[$('voice').value];
  $('sampleInfo').textContent=message+(entry?entry.name:'内置合成音')+(storeDB?'':' · 仅本次使用');
}
loadBank.then(()=>sampleInfo());
$('voice').onchange=()=>sampleInfo();
function decodeSample(bytes){
  return new Promise((resolve,reject)=>ctx.decodeAudioData(bytes.slice(0),resolve,reject));
}
function restoreSamples(){
  if(!loadedSamples)loadedSamples=loadBank.then(async()=>{
    for(const key of Object.keys(bank)){
      try{sounds.clips[key]=await decodeSample(bank[key].bytes)}
      catch(e){delete bank[key];sampleInfo('解码失败，已回退 · ')}
    }
  });
  return loadedSamples;
}
async function saveSamples(message){
  if(storeDB){
    try{
      await new Promise((resolve,reject)=>{
        const tx=storeDB.transaction('samples','readwrite');
        tx.oncomplete=resolve;tx.onabort=reject;
        tx.objectStore('samples').put(bank,'bank');
      });
    }catch(e){storeDB=null}
  }
  sampleInfo(message);
}
$('pick').onclick=()=>$('samples').click();
$('clearVoice').onclick=async()=>{
  const key=$('voice').value;
  await enableAudio();
  delete bank[key];sounds.clips[key]=sounds.original[key];
  await saveSamples('已恢复 · ');
};
$('samples').onchange=async()=>{
  const files=Array.from($('samples').files),selected=$('voice').value;
  $('samples').value='';
  if(!files.length)return;
  await enableAudio();
  let count=0;
  for(const file of files){
    const key=files.length===1?selected:file.name.toLowerCase().replace(/\.[^.]+$/,'');
    if(!Object.prototype.hasOwnProperty.call(sounds.original,key)||file.size>4*1024*1024)continue;
    try{
      const bytes=await file.arrayBuffer(),clip=await decodeSample(bytes);
      if(clip.duration>5)continue;
      bank[key]={name:file.name,bytes};sounds.clips[key]=clip;
      count++;
    }catch(e){/* Keep the previous sound if decoding fails. */}
  }
  await saveSamples('导入 '+count+'/'+files.length+' · '+(count<files.length?'请检查名称、格式和大小 · ':''));
};
