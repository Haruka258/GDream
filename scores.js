"use strict";
// The standalone player and diagnostic window never submit scores.
const scores=(()=>{
  let ready=false, serial=Math.floor(Math.random()*1e9), game, queryId, mode=false;
  let boardTimer, finishTimer;
  const errors={
    db:'服务器成绩库不可用', disabled:'本服已关闭排行榜',
    cabinet:'请靠近机台后重新打开', session:'本局未登记，请重新演奏',
    chart:'服务器未能校验谱面', identity:'无法确认 Steam 身份',
    invalid:'成绩未通过服务器校验', timeout:'服务器未响应', busy:'操作过快，请稍后重试'
  };
  const explain=code=>errors[code]||'本服排行暂不可用';
  const type=()=>song===community?2:cfg.source==='custom'?-1:1;
  const reason=()=>type()<0?'自定义谱面不参与排名':
    !cfg.windows.every((v,i)=>v===defaults.windows[i])?'自定义判定不参与排名':'';
  const rankLabel=(rank,row)=>String(rank)+(Number(row.strict_lanes)===1?'⭐':'');
  const pretty=value=>Number(value).toLocaleString('en-US');
  const inputNames=['未记录','键盘','鼠标','键盘+鼠标','触屏','键盘+触屏','鼠标+触屏','键盘+鼠标+触屏'];
  const inputName=row=>inputNames[Number(row.input_mask)]||inputNames[0];
  function send(action,id,practice,trace=''){
    try{
      window.gdream.board(action,id,type(),Number(song.id),diff,practice,trace,action===1?game.cost:0,action===2?game.inputs:0,action===1&&game.strict);
    }catch(e){reply(id,{error:'timeout'})}
  }
  function render(data){
    const body=$('rankRows');body.textContent='';
    if(data.error){$('rankMine').textContent=explain(data.error);return}
    const rows=Array.isArray(data.rows)?data.rows:[];
    $('rankMine').textContent=data.mine?
      '我的排名 #'+rankLabel(data.mine.rank,data.mine)+'　个人最佳 '+pretty(data.mine.score)+' 分　·　'+inputName(data.mine):
      rows.length?'你还没有上榜':'暂无成绩，来拿下本服第一名吧！';
    rows.forEach((row,i)=>{
      const tr=el('tr','',body);
      if(+row.mine)tr.className='mine';
      el('td',rankLabel(i+1,row),tr);
      const player=el('td','',tr);
      el('span',row.nickname,player).className='rankNick';
      const tag=el('span',inputName(row),player);
      tag.className='rankInput';tag.dataset.mask=Number(row.input_mask)||0;
      for(const text of [pretty(row.score),(row.score/10000).toFixed(2)+'%',row.combo])el('td',text,tr);
    });
  }
  function show(practice){
    if(!song)return;
    mode=practice;
    $('ranks').hidden=false;
    $('rankSong').textContent=song.title+'　/　'+diffs[diff]+'　/　TOP 10';
    $('standardRank').classList.toggle('primary',!mode);
    $('practiceRank').classList.toggle('primary',mode);
    $('rankRule').textContent=(reason()||'默认时间判定下记录个人最高分，同分按最大连击、首次达成时间排序。')+'　⭐ 表示未开启邻轨判定。';
    $('rankRows').textContent='';
    clearTimeout(boardTimer);
    queryId=++serial;
    if(type()<0){$('rankMine').textContent='本地谱面暂无服务器排行';return}
    $('rankMine').textContent='正在查询服务器…';
    boardTimer=setTimeout(()=>render({error:'timeout'}),8000);
    send(0,queryId,mode);
  }
  function reply(id,data){
    if(data.wallet)energy.update(data.wallet,game&&game.id===id?'reward':null);
    if(id===0){energy.reply(data);return}
    if(id===queryId){
      clearTimeout(boardTimer);render(data);return;
    }
    if(!game||game.id!==id)return;
    if(data.started)return;
    if(data.error)game.error=data.error;
    if(!game.finished)return;
    clearTimeout(finishTimer);
    $('rankNotice').textContent=data.error?'未提交 · '+explain(data.error)+(game.cost&&!data.wallet&&['invalid','chart','session','cabinet'].includes(data.error)?'，未消耗体力':''):
      (data.improved?'刷新个人最佳':'已结算')+'　'+(game.practice?'无限生命榜':'普通生命榜')+
      ' #'+rankLabel(data.mine.rank,data.mine)+'　最佳 '+pretty(data.mine.score)+' · '+inputName(data.mine);
  }
  window.gdreamBoardReady=()=>{
    ready=true;$('openRanks').hidden=false;
  };
  window.gdreamBoardReply=(id,encoded)=>{
    try{
      const bytes=Uint8Array.from(atob(encoded),c=>c.charCodeAt(0));
      reply(id,JSON.parse(new TextDecoder().decode(bytes)));
    }catch(e){reply(id,{error:'db'})}
  };
  $('openRanks').onclick=$('resultRanks').onclick=()=>show(cfg.infiniteLife);
  $('standardRank').onclick=()=>show(false);
  $('practiceRank').onclick=()=>show(true);
  $('refreshRank').onclick=()=>show(mode);
  $('closeRanks').onclick=()=>{$('ranks').hidden=true;queryId=null;clearTimeout(boardTimer)};
  document.addEventListener('keydown',e=>{
    if(!$('ranks').hidden&&e.code==='Escape')$('closeRanks').click();
  });
  return {
    begin(auto=false){
      const cost=energy.begin(auto);
      clearTimeout(finishTimer);
      $('rankNotice').hidden=$('resultRanks').hidden=true;
      game=null;
      if(auto)return;
      if(!ready){
        if(cost&&window.gdreamFetch)game={reason:'服务器未就绪，未消耗体力'};
        return;
      }
      game={id:++serial,practice:cfg.infiniteLife,trace:[],inputs:0,strict:cfg.adjacent===false,reason:reason(),cost};
      if(!game.reason)send(1,game.id,game.practice);
    },
    used(bit){if(game&&!game.reason)game.inputs|=bit},
    record(grade){if(game&&!game.reason)game.trace.push(grade)},
    finish(s){
      if(s.auto)return;
      energy.finish(s);
      if(!game)return;
      const msg=$('rankNotice');
      msg.hidden=false;$('resultRanks').hidden=type()<0;
      if(game.reason){msg.textContent=game.reason;return}
      if(s.hp<=0||s.total!==s.notes.length){msg.textContent='未完成整曲，本局不上榜';return}
      if(game.error){msg.textContent='未提交 · '+explain(game.error)+(game.cost?'，未消耗体力':'');return}
      game.finished=true;
      msg.textContent='正在提交本服成绩…';
      finishTimer=setTimeout(()=>{msg.textContent='尚未收到确认，请刷新本服排行'},8000);
      send(2,game.id,game.practice,game.trace.join(''));
    }
  };
})();
