"use strict";
const readyPanel=(()=>{
  const box=el('div','',document.body);
  box.id='preflight';box.hidden=true;
  box.innerHTML=`<div class="panel" role="dialog" aria-modal="true" aria-labelledby="preTitle">
    <button class="menuX" id="preClose" aria-label="取消开始">×</button>
    <b>GDREAM　/　LIVE</b><h2 id="preTitle"></h2>
    <p id="preTrack"></p><div id="prePower"></div>
    <label id="preAutoRow">自动演奏<input type="checkbox" role="switch" id="preAuto"></label>
    <p id="preHint"></p>
    <button id="preCancel">取消</button>
    <button id="preStart" class="primary">确认开始　▶</button></div>`;
  let done,previous,manualCost;
  function updateMode(){
    const auto=!duo.active&&$('preAuto').checked;
    const boost=$('boost');
    if(auto){
      manualCost=boost.value;
      boost.value='0';
    }else if(manualCost!==undefined){
      boost.value=manualCost;
      if(!boost.value||boost.selectedOptions[0].disabled)boost.value='0';
      manualCost=undefined;
    }
    energy.setAuto(auto);
    $('preHint').textContent=auto?'仅供观赏 · 不计入排行榜，不消耗体力，不获得星石。':'完整演奏并达到奖励条件才会扣除体力。';
    $('preStart').textContent=duo.active?'确认准备':auto?'开始自动演奏　▶':'确认开始　▶';
  }
  $('preAuto').onchange=updateMode;
  function close(ok=false){
    if(!done)return;
    const finish=done;done=null;
    const auto=ok&&!duo.active&&$('preAuto').checked;
    if(auto)manualCost=undefined;
    $('preAuto').checked=false;updateMode();
    $('powerSlot').appendChild($('power'));
    box.hidden=true;
    for(const node of previous)node.inert=false;
    finish(auto?'auto':ok);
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
    $('preAutoRow').hidden=duo.active;
    $('preAuto').checked=false;updateMode();
    previous=[...document.body.children].filter(n=>n!==box&&!n.inert&&n.tagName!=='SCRIPT');
    for(const node of previous)node.inert=true;
    box.hidden=false;$('preStart').focus();
    return new Promise(resolve=>{done=resolve});
  }
  return {ask,close};
})();
