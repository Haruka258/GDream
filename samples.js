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
const sampleKeys=Array.from($('voice').options,o=>o.value);
const sampleKey=name=>name.toLowerCase().replace(/\.[^.]+$/,'');
let localSamples=[];
function sampleBusy(busy){
  for(const id of ['pick','clearVoice','sampleRefresh','sampleFile','voice','sampleList'])$(id).disabled=busy;
  $('sampleApply').disabled=$('sampleBatch').disabled=busy||!localSamples.length;
}
async function scanSamples(){
  const list=$('sampleList');
  localSamples=[];list.textContent='';sampleBusy(true);
  sampleInfo('正在读取本机目录 · ');
  try{
    const files=await (await window.gdreamFetch('local/hitsounds')).json();
    localSamples=files.map((name,i)=>({name,arrayBuffer:async()=>(await window.gdreamFetch('local/hitsounds/'+(i+1))).arrayBuffer()}));
    localSamples.forEach(({name},i)=>el('option',name,list).value=i);
    const match=localSamples.findIndex(f=>sampleKey(f.name)===$('voice').value);
    if(match>=0)list.selectedIndex=match;
    if(!files.length)el('option','未找到音效，请放入文件后刷新',list);
    sampleInfo(files.length?'找到 '+files.length+' 个文件 · ':'目录为空 · ');
  }catch(e){sampleInfo('无法读取本机音效目录，请检查模组版本 · ')}
  finally{sampleBusy(false)}
}
$('pick').onclick=()=>{
  if(!window.gdreamFetch)return $('samples').click();
  $('samplePicker').hidden=!$('samplePicker').hidden;
  $('pick').textContent=$('samplePicker').hidden?'导入音效':'收起导入';
  if(!$('samplePicker').hidden){
    scanSamples();
    $('samplePicker').scrollIntoView({block:'nearest'});
  }
};
$('sampleRefresh').onclick=scanSamples;
$('sampleFile').onclick=()=>$('samples').click();
$('sampleApply').onclick=()=>importSamples([localSamples[$('sampleList').selectedIndex]]);
$('sampleBatch').onclick=()=>importSamples(localSamples,true);
$('clearVoice').onclick=async()=>{
  const key=$('voice').value;
  await enableAudio();
  delete bank[key];sounds.clips[key]=sounds.original[key];
  await saveSamples('已恢复 · ');
};
$('samples').onchange=()=>{
  const files=Array.from($('samples').files);
  $('samples').value='';
  return importSamples(files,files.length>1);
};
async function importSamples(files,batch=false){
  if(!files.length)return;
  const selected=$('voice').value,done=new Set();
  sampleBusy(true);
  try{
    await enableAudio();
    for(const file of files){
      const key=batch?sampleKey(file.name):selected;
      if(!sampleKeys.includes(key)||done.has(key)||file.size>4194304)continue;
      try{
        const bytes=await file.arrayBuffer();
        if(!bytes.byteLength||bytes.byteLength>4194304)continue;
        const clip=await decodeSample(bytes);
        if(clip.duration>5)continue;
        bank[key]={name:file.name,bytes};sounds.clips[key]=clip;
        done.add(key);
      }catch(e){/* A failed import never replaces a working clip. */}
    }
    await saveSamples('导入 '+done.size+'/'+files.length+' · '+(done.size<files.length?'未导入的文件请检查名称、格式、大小和时长 · ':''));
  }catch(e){sampleInfo('无法启动音频，请重试 · ')}
  finally{sampleBusy(false)}
}
