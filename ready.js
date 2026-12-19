"use strict";
const readyPanel=(()=>{
  const box=el('div','',document.body);
  box.id='preflight';box.hidden=true;
  box.innerHTML=`<div class="panel" role="dialog" aria-modal="true" aria-labelledby="preTitle">
    <button class="menuX" id="preClose" aria-label="取消开始">×</button>
    <b>GDREAM　/　LIVE</b><h2 id="preTitle"></h2>
    <p id="preTrack"></p><div id="prePower"></div>
    <p id="preHint"></p>
    <button id="preCancel">取消</button>
    <button id="preStart" class="primary">确认开始　▶</button></div>`;
  let done,previous;
  function close(ok=false){
    if(!done)return;
    const finish=done;done=null;
    $('powerSlot').appendChild($('power'));
    box.hidden=true;
    for(const node of previous)node.inert=false;
    finish(ok);
  }
  $('preClose').onclick=$('preCancel').onclick=()=>close();
  $('preStart').onclick=()=>close(true);
  window.addEventListener('keydown',e=>{
    if(box.hidden)return;
    e.stopImmediatePropagation();
    if(e.code==='Escape'){e.preventDefault();close()}
  },true);
  function ask(retry=false){
    if(done)return Promise.resolve(false);
    if(retry)energy.restore();
    $('preTitle').textContent=duo.active?'确认准备':'确认开始演奏';
    $('preTrack').textContent=song.title+'　/　'+diffs[diff]+'　·　'+chart.notes.length+' NOTES';
    $('prePower').appendChild($('power'));
    $('preHint').textContent='完整演奏并达到奖励条件才会扣除体力。';
    $('preStart').textContent=duo.active?'确认准备':'确认开始　▶';
    previous=[...document.body.children].filter(n=>n!==box&&!n.inert&&n.tagName!=='SCRIPT');
    for(const node of previous)node.inert=true;
    box.hidden=false;$('preStart').focus();
    return new Promise(resolve=>{done=resolve});
  }
  return {ask,close};
})();
