"use strict";
const $=id=>document.getElementById(id);
const diffs=['Easy','Normal','Hard','Expert','Special'];
const defaults={keys:['KeyD','KeyF','KeyG','Space','KeyH','KeyJ','KeyK'],windows:[65,105,145,180,210],travel:1.55,volume:65,menuVolume:65,offset:0,flick:'tap',control:'keyboard',source:'official',post:'',chart:'charts/{songId}/{difficulty}.json',audio:'/bd/assets/jp/sound/bgm{pad}_rip/bgm{pad}.mp3'};
defaults.sfx=75;
defaults.sfxEnabled=true;
defaults.infiniteLife=false;
defaults.adjacent=true;
let cfg={...defaults};
const nativePrefs=document.head.getAttribute('data-gdream-prefs');
let prefsReady=false,pendingPrefs=null;
window.gdreamPrefsFailed=()=>{
  const toast=el('div','设置已生效，但本机存档写入失败，请检查存储权限或磁盘空间。',document.body);
  toast.setAttribute('role','alert');
  toast.style.cssText='position:fixed;bottom:12px;left:5%;right:5%;padding:12px;background:#561833;color:white;text-align:center;z-index:9999';
  setTimeout(()=>toast.remove(),6000);
};
function savePreferences(){
  const raw=JSON.stringify(cfg);
  try{
    if(nativePrefs===null)localStorage.phase07=raw;
    else if(!prefsReady)pendingPrefs=raw;
    else window.gdream.savePrefs(raw);
  }catch(e){window.gdreamPrefsFailed()}
}
window.gdreamPrefsReady=()=>{
  prefsReady=true;
  if(pendingPrefs!==null){pendingPrefs=null;savePreferences()}
};
try{
  // The browser retains its original store. Only migrate the old unscoped
  // DHTML preferences once, never as the defaults for a second account.
  const raw=nativePrefs?new TextDecoder().decode(Uint8Array.from(atob(nativePrefs),c=>c.charCodeAt(0))):
    nativePrefs===null||!localStorage.gdreamPrefsMigrated?localStorage.phase07:null;
  if(raw){
    const saved=JSON.parse(raw);
    for(const k of Object.keys(defaults))if(Object.prototype.hasOwnProperty.call(saved,k))cfg[k]=saved[k];
    if(nativePrefs===''){savePreferences();localStorage.gdreamPrefsMigrated='1'}
  }
}catch(e){/* DHTML may deny access to browser storage. Native saving still works. */}
$('infiniteLife').checked=cfg.infiniteLife;
$('infiniteLife').onchange=()=>{
  cfg.infiniteLife=$('infiniteLife').checked;
  savePreferences();
};
const localSlot={id:'local',title:'本地曲目',artist:'Local',levels:diffs.map(()=>'?')};
let songs=[],song=null,diff=2,page=0,chart,token=0,loading=false,ctx,gain,community;
let previewClip=null,previewSource=null,previewGain=null,previewToken=0,decodedSong=null;
const cache=new Map();
async function request(url,binary=false){
  if(!url)throw Error('请配置音频路径');
  const k=(binary?'a':'j')+url;
  if(cache.has(k))return cache.get(k);
  const res=window.gdreamFetch&&url.startsWith('/bd/')?await window.gdreamFetch(url.slice(4)):await fetch(url);
  if(!res.ok)throw Error('请求失败 '+res.status);
  const data=binary?await res.arrayBuffer():await res.json();
  // songBuffer owns the decoded song. Do not retain a second copy of every
  // MP3 in the JSON cache in the memory-constrained embedded renderer.
  if(binary&&window.gdreamFetch)return data;
  if(cache.size>=18)cache.delete(cache.keys().next().value);
  cache.set(k,data);
  return data;
}
function path(template){
  return template.replace(/\{(songId|difficulty|pad|postId)\}/g,(_,key)=>({songId:song.id,difficulty:diffs[diff].toLowerCase(),pad:String(song.id).padStart(3,'0'),postId:cfg.post})[key]);
}
function el(tag,text,parent){
  const e=document.createElement(tag);e.textContent=text;parent.appendChild(e);return e;
}
const keyName=k=>k.replace(/^Key|^Digit/,'');
function bands(){
  $('band').innerHTML='<option value="">全部乐队</option>';
  for(const a of new Set(songs.map(s=>s.artist)))el('option',a,$('band'));
  list(true);
}
function imageUrl(url){
  return window.gdreamFetch&&url.startsWith('/bd/')?'https://bestdori.com/'+url.slice(4):url;
}
let reconnect=false;
async function catalog(){
  reconnect=false;list();
  $('online').onclick=null;
  $('online').textContent='连接 Bestdori…';
  try{
    const [all,names]=await Promise.all(['songs/all.5','bands/all.1'].map(x=>request('/bd/api/'+x+'.json')));
    const local=a=>a&&(a[3]||a.find(Boolean));
    const rows=Object.keys(all).map(id=>{
      const s=all[id],group=Math.ceil(id/10)*10,j=((s.jacketImage||[])[0]||'').toLowerCase();
      const levels=s.difficulty||{};
      return {id:+id,title:local(s.musicTitle)||id,artist:local((names[s.bandId]||{}).bandName)||'Band '+s.bandId,
        search:(s.musicTitle||[]).join(' '),date:+(s.publishedAt||[])[0],levels:diffs.map((_,i)=>levels[i]&&levels[i].playLevel),
        cover:j&&'/bd/assets/jp/musicjacket/musicjacket'+group+'_rip/assets-star-forassetbundle-startapp-musicjacket-musicjacket'+group+'-'+j+'-jacket.png'};
    }).filter(s=>s.id>0&&s.levels.some(Boolean));
    if(!rows.length)throw Error('empty');
    $('online').onclick=null;songs.push(...rows);$('online').textContent='●　Bestdori 在线曲库 · '+rows.length+' 首';bands();
    if(!song&&(cfg.source!=='post'||window.gdreamVersus))choose(rows[0],diff);
  }catch(e){
    reconnect=true;$('online').textContent='曲库连接失败 · 点击重连';$('online').onclick=catalog;list();
  }
}
function list(reset){
  if(reset)page=0;
  const q=$('search').value.toLowerCase().trim(),a=$('band').value;
  const rows=songs.filter(s=>(!a||a===s.artist)&&[s.title,s.artist,s.search,s.id].join(' ').toLowerCase().includes(q));
  const sort=$('order').selectedIndex;
  if(sort)rows.sort([null,(x,y)=>x.title.localeCompare(y.title),(x,y)=>(y.levels[diff]||0)-(x.levels[diff]||0),(x,y)=>(y.date||0)-(x.date||0)][sort]);
  $('count').textContent=rows.length+' TRACKS';
  const pages=Math.max(1,Math.ceil(rows.length/12));
  $('pages').textContent=(page+1)+' / '+pages;$('prev').disabled=!page;$('next').disabled=page>=pages-1;
  const box=$('list');box.innerHTML='';
  if(reconnect)el('button','重新连接 Bestdori 曲库',box).onclick=catalog;
  for(const s of rows.slice(page*12,page*12+12)){
    const row=el('button','',box);row.className='row'+(song===s?' selected':'');
    if(s.cover){
      const img=el('img','',row);img.loading='lazy';img.alt='♫';img.src=imageUrl(s.cover);
    }else el('span','♫',row).className='tile';
    const title=el('div',s.title,row);el('small',s.artist,title);
    el('b',s.levels[diff]?'LV '+s.levels[diff]:'—',row);
    row.onclick=()=>choose(s,diff);
  }
  if(reset)box.scrollTop=0;
}
$('search').oninput=$('band').onchange=$('order').onchange=()=>list(true);
$('prev').onclick=()=>{page--;list();$('list').scrollTop=0};
$('next').onclick=()=>{page++;list();$('list').scrollTop=0};
async function choose(s,d){
  if(loading)return;
  stopPreview();
  if(s!==song)decodedSong=previewClip=null;
  const seq=++token;song=s||null;
  $('openRanks').disabled=!song;
  if(s)diff=s.levels[d]?d:s.levels.findIndex(Boolean);
  list();chart=null;$('go').disabled=true;$('listenSong').disabled=true;
  $('levels').innerHTML='';
  const cover=$('cover');
  cover.hidden=true;cover.removeAttribute('src');
  if(!s){
    $('serial').textContent=$('artist').textContent=$('mapping').textContent='';
    $('title').textContent='请选择歌曲';
    $('status').textContent='可在设置中选择社区或本地谱面';
    return;
  }
  $('serial').textContent=s===community?'COMMUNITY #'+cfg.post:'TRACK #'+s.id;
  $('title').textContent=s.title;$('artist').textContent=s.artist;
  if(s.cover){
    cover.onload=()=>{if(seq===token)cover.hidden=false};
    cover.src=imageUrl(s.cover);
  }
  diffs.forEach((name,i)=>{
    const b=el('button',name.toUpperCase(),$('levels'));b.style.setProperty('--c',['#55e8cf','#68bcff','#ffc663','#ff628f','#c492ff'][i]);
    el('strong',s.levels[i]||'—',b);b.disabled=!s.levels[i];b.onclick=()=>choose(s,i);if(i===diff)b.className='selected';
  });
  $('mapping').innerHTML='';if(cfg.control!=='keyboard')el('kbd',cfg.control==='touch'?'触摸屏':'鼠标',$('mapping'));else cfg.keys.forEach(k=>el('kbd',keyName(k),$('mapping')));
  $('status').textContent='读取谱面…';
  try{
    const raw=s===community?s.events:await request(path(cfg.source==='custom'&&!window.gdreamVersus?cfg.chart:'/bd/api/charts/{songId}/{difficulty}.json'));
    if(seq!==token)return;
    chart=parseChart(raw);$('status').textContent=chart.notes.length+' NOTES　 /　 '+Math.ceil(chart.end)+' 秒　 /　 '+(s===community?'社区谱面':cfg.source==='custom'&&!window.gdreamVersus?'自定义谱面':'Bestdori');
    $('go').disabled=false;$('listenSong').disabled=false;
    if(window.gdreamVersus)duo.controls();
  }catch(e){if(seq===token)$('status').textContent='谱面不可用 · '+e.message}
}
let sounds;
async function enableAudio(){
  if(!ctx){
    ctx=new (window.AudioContext||window.webkitAudioContext)({latencyHint:'interactive'});
    gain=ctx.createGain();gain.connect(ctx.destination);
    sounds=new StrikeSounds(ctx);
  }
  await Promise.all([ctx.resume(),restoreSamples()]);
}
$('listen').onclick=async()=>{
  await enableAudio();
  sounds.play($('voice').value,0,+$('sfx').value);
};
async function decodeSong(url){
  await enableAudio();gain.gain.value=cfg.volume/100;
  const bytes=await request(url,true);
  return new Promise((resolve,reject)=>ctx.decodeAudioData(window.gdreamFetch?bytes:bytes.slice(0),resolve,reject));
}
async function songBuffer(url){
  if(decodedSong&&decodedSong.url===url)return decodedSong.pending||decodedSong.buffer;
  previewClip=null;
  const entry={url,pending:decodeSong(url)};decodedSong=entry;
  try{entry.buffer=await entry.pending;entry.pending=null;return entry.buffer}
  catch(e){if(decodedSong===entry)decodedSong=null;throw e}
}
function songAudioUrl(){return song===community&&cfg.audio===defaults.audio?song.audio:path(cfg.audio)}
// Never register a partial MP3 as the gameplay buffer. VBR needs a
// variable number of bytes; use decoded duration to size the next range.
async function audition(url,seq){
  if(decodedSong?.url===url||!/^\/bd\/assets\/jp\/sound\/bgm\d+_rip\/bgm\d+\.mp3$/.test(url))return songBuffer(url);
  if(previewClip?.url===url)return previewClip.buffer;
  await enableAudio();gain.gain.value=cfg.volume/100;
  let bytes=new Uint8Array(0),end=480000,buffer;
  while(seq===previewToken){
    const start=bytes.length,path=url+'?preview='+start+'-'+(end-1);
    const res=window.gdreamFetch?await window.gdreamFetch(path.slice(4)):await fetch(path);
    if(!res.ok)throw Error('请求失败 '+res.status);
    const part=new Uint8Array(await res.arrayBuffer());
    if(seq!==previewToken)return;
    const joined=new Uint8Array(start+part.length);
    joined.set(bytes);joined.set(part,start);bytes=joined;
    buffer=await new Promise((ok,fail)=>ctx.decodeAudioData(bytes.slice().buffer,ok,fail));
    if(buffer.duration>=30||bytes.length<end||end>=1310720)break;
    end=Math.min(1310720,Math.max(end+32768,Math.ceil(end*32.5/buffer.duration)));
  }
  if(seq===previewToken)previewClip={url,buffer};
  return buffer;
}
function stopPreview(){
  previewToken++;
  const source=previewSource,level=previewGain;
  previewSource=previewGain=null;
  if(source){source.onended=null;try{source.stop()}catch(e){}}
  if(level)level.disconnect();
  if(source)fiveShow.syncMenu();
  $('listenSong').textContent='试听歌曲　♪';
}
async function previewSong(){
  if(previewSource){stopPreview();return}
  if(!song||!chart||loading)return;
  const selected=song,url=songAudioUrl(),seq=++previewToken;
  $('listenSong').disabled=true;$('listenSong').textContent='加载试听…';
  try{
    const buffer=await audition(url,seq);
    if(seq!==previewToken||song!==selected||!chart)return;
    const source=ctx.createBufferSource(),level=ctx.createGain();
    source.buffer=buffer;level.gain.value=.72;source.connect(level);level.connect(gain);
    previewSource=source;previewGain=level;
    source.onended=()=>{
      if(previewSource!==source)return;
      previewSource=previewGain=null;level.disconnect();fiveShow.syncMenu();$('listenSong').textContent='试听歌曲　♪';
    };
    fiveShow.syncMenu();
    source.start(0,0,Math.min(30,buffer.duration));$('listenSong').textContent='停止试听 ■';
  }catch(e){if(seq===previewToken){stopPreview();$('listenSong').disabled=false;$('status').textContent='试听失败 · '+e.message;$('listenSong').textContent='试听歌曲　♪'}}
  finally{if(seq===previewToken)$('listenSong').disabled=false}
}
$('listenSong').onclick=previewSong;
$('go').onclick=async()=>{
  if(!chart||loading)return;
  stopPreview();
  if(duo.active){$('listenSong').disabled=true;try{return await duo.prepare()}finally{$('listenSong').disabled=!chart}}
  loading=true;$('go').disabled=$('settings').disabled=true;$('go').textContent='准备音频…';
  $('listenSong').disabled=true;
  try{
    const buf=await songBuffer(songAudioUrl());
    const mode=await readyPanel.ask();
    if(mode)start(buf,undefined,mode==='auto');
  }catch(e){$('status').textContent='音频加载失败 · '+e.message}
  finally{loading=false;$('go').disabled=$('settings').disabled=false;$('go').textContent='开始演奏　▶';$('listenSong').disabled=!chart}
};
let binding=-1,draft;
function keyButtons(){
  $('keys').innerHTML='';
  draft.forEach((k,i)=>el('button',i===binding?'…':keyName(k),$('keys')).onclick=e=>{e.preventDefault();binding=i;keyButtons()});
}
function updateSoundControls(){
  $('listen').disabled=$('sfx').disabled=!$('sfxEnabled').checked;
}
$('sfxEnabled').onchange=updateSoundControls;
$('control').onchange=()=>{
  $('mouseHint').hidden=$('control').value!=='mouse';
  $('touchHint').hidden=$('control').value!=='touch';
};
function prefs(c){
  $('prefs').hidden=false;binding=-1;draft=c.keys.slice();keyButtons();
  energy.settings();
  for(const k in defaults){
    if(k==='infiniteLife')continue;
    if(typeof defaults[k]==='boolean')$(k).checked=c[k];
    else if(!Array.isArray(defaults[k]))$(k).value=c[k];
  }
  $('control').onchange();
  updateSoundControls();
  $('windows').innerHTML='';
  grades.forEach((g,i)=>{
    const input=el('input','',el('div',g,$('windows')));
    Object.assign(input,{type:'number',required:true,min:1,max:500,value:c.windows[i]});
  });
}
$('prefsX').onclick=()=>$('cancel').click();
$('duoX').onclick=()=>$('dReturn').click();
$('overlayX').onclick=()=>$(paused?'resume':'back').click();
$('settings').onclick=()=>prefs(cfg);$('reset').onclick=()=>prefs(defaults);
$('cancel').onclick=()=>{$('prefs').hidden=true;binding=-1};
document.addEventListener('keydown',e=>{
  if(binding<0)return;
  e.preventDefault();
  if(e.code==='Escape')binding=-1;
  else if(e.code&&!/^(Shift|Control|Alt|Meta)/.test(e.code)){
    const j=draft.indexOf(e.code);if(j>=0)draft[j]=draft[binding];
    draft[binding]=e.code;binding=-1;
  }
  keyButtons();
});
$('form').onsubmit=async e=>{
  e.preventDefault();
  const c={keys:draft,windows:Array.from($('windows').querySelectorAll('input'),x=>+x.value)};
  if(c.windows.some((x,i)=>i&&x<=c.windows[i-1]))return alert('判定窗口必须递增');
  for(const k in defaults){
    if(k==='infiniteLife'){c[k]=cfg.infiniteLife;continue}
    if(typeof defaults[k]==='boolean')c[k]=$(k).checked;
    else if(!Array.isArray(defaults[k]))c[k]=typeof defaults[k]==='number'?+$(k).value:$(k).value.trim();
  }
  if(c.source==='post'&&!c.post)return alert('请输入社区帖子 ID');
  cfg=c;savePreferences();
  $('cancel').onclick();applySource();
};
async function applySource(){
  songs=songs.filter(s=>s!==community&&s!==localSlot);community=null;
  const source=window.gdreamVersus?'official':cfg.source;
  if(source==='custom')songs.unshift(localSlot);
  bands();
  if(source!=='post')return choose(songs.includes(song)?song:songs[0],diff);
  choose(null,diff);
  const seq=++token;
  $('status').textContent='读取社区帖子…';$('go').disabled=true;
  try{
    const p=(await request('/bd/api/post/details?id='+cfg.post)).post;
    if(seq!==token)return;
    if(!p||!Array.isArray(p.chart))throw Error('帖子未包含谱面');
    const asset=url=>typeof url==='string'&&/^https:\/\/bestdori\.com\/api\/upload\/file\/[a-f0-9]{40}$/.test(url)?url.replace('https://bestdori.com','/bd'):'';
    const media=p.song||{};
    community={id:cfg.post,title:p.title,artist:p.artists||'Community',levels:diffs.map((_,i)=>i===+p.diff?p.level||'?':null),events:p.chart,audio:asset(media.audio),cover:asset(media.cover)};
    songs.unshift(community);$('search').value='';bands();choose(community,+p.diff);
  }catch(e){if(seq===token){$('status').textContent='社区读取失败 · '+e.message;$('go').disabled=!chart}}
}
applySource();
if(window.gdreamFetch)catalog();
else if(location.protocol==='file:'){
  $('online').textContent='在线曲库请双击 start.cmd 启动';
  if(!song&&cfg.source==='official')$('status').textContent=$('online').textContent;
  $('online').onclick=()=>location.href='http://127.0.0.1:8765/';
}else catalog();
