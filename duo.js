"use strict";
const duo=(()=>{
  let state,prepared,trace,version=0;
  let meter,sent,lastPulse,burstPlayed;
  const coop=()=>$('dMode').value==='coop';
  const mine=()=>state.side===state.host;
  const names=()=>[state.left,state.right];
  const send=(op,payload='')=>window.gdream.duo(op,state.rev,payload);
  const colors=['#52f6ec','#ff699b'];
  const messages={timeout:'等待超时，已返回选曲',invalid:'本局数据异常，请重新选曲',left:'另一位玩家已离开，你可以重新选曲',mismatch:'谱面版本不一致，请重新选曲',reset:'本局已取消'};
  function controls(){
    $('dMode').hidden=!mine();
    $('dMode').disabled=loading||state.phase!=='lobby';
    $('dLink').textContent=coop()?'+':'VS';
    $('go').textContent=mine()?(coop()?'锁定歌曲 · 发起协奏':'锁定歌曲并准备　▶'):'等待对方选曲';
    $('go').disabled=loading||!chart||!mine()||state.phase!=='lobby';
    $('settings').disabled=loading;
  }
  function modal(title,detail){
    $('dBadge').textContent=coop()?'GDREAM　/　协奏 LIVE':'GDREAM　/　DUO';
    $('powerSlot').appendChild($('power'));$('duoReward').hidden=true;
    $('duoModal').hidden=false;
    $('dTitle').textContent=title;
    $('dTrack').textContent=song?song.title+'　/　'+diffs[diff]:'等待选曲';
    $('dDetail').textContent=detail;
    $('dAccept').hidden=true;
    $('dPair').textContent=$('dSync').textContent='';
    $('dReturn').textContent=coop()?'取消协奏':'取消对战';
  }
  function stop(){
    readyPanel.close();
    $('powerSlot').appendChild($('power'));
    version++;prepared=null;loading=false;
    if(playing&&source)source.stop();
    if(playing||paused)stageLive(false);
    playing=paused=false;cancelAnimationFrame(frame);
    canvas.hidden=$('overlay').hidden=$('duoModal').hidden=true;
    $('home').hidden=false;
  }
  function fingerprint(){
    let hash=2166136261;
    for(const n of chart.notes){
      const key=[Math.round(n.t*1000),n.lane,n.kind,+n.flick].join('/')+';';
      for(let i=0;i<key.length;i++)hash=Math.imul(hash^key.charCodeAt(i),16777619);
    }
    const [charge,burst,stop]=chart.fever;
    return JSON.stringify({song:song.id,diff,coop:coop(),charge,burst,stop,count:chart.notes.length,hash:hash>>>0,cost:energy.begin(),
      ms:Math.round(chart.end*1000),lead:Math.max(4,Math.ceil(cfg.travel-chart.notes[0].t-cfg.offset/1000+1))});
  }
  async function prepare(){
    if(loading||!chart)return;
    const ticket=++version;
    loading=true;controls();modal('准备音频','解码后请确认本局体力');
    try{
      const audio=await decodeSong(path(defaults.audio));
      if(ticket!==version)return;
      const accepted=await readyPanel.ask();
      if(ticket!==version)return;
      if(!accepted){$('dReturn').click();return}
      prepared=audio;loading=false;
      modal('已准备','正在等待另一位玩家…');
      send(mine()?'offer':'ready',fingerprint());
    }catch(e){
      if(ticket!==version)return;
      loading=false;
      modal('音频不可用',e.message);
      $('dAccept').textContent='重试';$('dAccept').hidden=false;
    }
  }
  async function follow(track){
    const ticket=++version;
    $('cancel').click();$('prefs').hidden=true;
    modal('对方已选曲','正在读取同一谱面…');
    const target=songs.find(s=>s.id===track.song)||
      {id:track.song,title:'Bestdori #'+track.song,artist:'Bestdori',levels:diffs.map(()=>'?')};
    await choose(target,track.diff);
    if(ticket!==version)return;
    if(!chart){modal('无法读取谱面','请取消并重新选曲');return}
    modal(coop()?'一起协奏？':'接受挑战？',coop()?'蓄力段 70% 的音符双方 GOOD 以上、时差 ≤ 100 ms，触发 FEVER ×1.5':chart.notes.length+' NOTES　·　无限生命　·　默认判定');
    $('dPower').appendChild($('power'));
    $('dAccept').textContent=coop()?'准备协奏':'准备对战';$('dAccept').hidden=false;
  }
  function result(r){
    const team=r.team;
    modal(team?'团队 '+team.rank+'　'+team.total.toLocaleString('en-US')+' 分':!r.winner?'平局':r.winner===state.side?'胜利！':'惜败','');
    if(state.wallet)energy.update(state.wallet,'duoReward');
    [r.a,r.b].forEach((stats,i)=>{
      const card=el('div','',$('dPair'));
      card.style.setProperty('--team',colors[i]);
      el('b','P'+(i+1)+(team?'　个人贡献':r.winner===i+1?'　WIN':'')+(i+1===state.side?'　·　你':''),card);
      el('h3',names()[i],card);
      el('strong',stats.score.toLocaleString('en-US'),card);
      el('p',(stats.score/10000).toFixed(2)+'%　/　'+stats.combo+' 连击',card);
      stats.grades.forEach((n,j)=>{
        const row=el('div',grades[j],card);row.className='line';el('b',n,row);
      });
    });
    $('dSync').textContent='同步率　'+(r.sync/100).toFixed(2)+'%';
    $('dDetail').textContent='同步命中 '+r.together+' / '+r.count+'　·　时差 ≤ 40 ms 满分，≥ 160 ms 或漏键得 0';
    if(team)$('dDetail').textContent='团队最大连击 '+team.best+'　·　蓄力命中 '+team.links+'（目标 '+team.goal+'）　·　'+(team.fever?'FEVER +'+team.bonus.toLocaleString('en-US'):'FEVER 未触发');
    $('dReturn').textContent='返回选曲';
  }
  window.gdreamDuo=(encoded,delay)=>{
    const next=JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(encoded),c=>c.charCodeAt(0))));
    if(next.phase==='meter'){
      if(state&&state.rev===next.rev&&state.phase==='playing'&&meter&&next.meter.done>meter.done)meter=next.meter;
      return;
    }
    if(!state){
      window.gdreamVersus=true;
      $('duoBar').hidden=false;
      document.body.classList.add('duo');
      Object.assign($('infiniteLife'),{checked:true,disabled:true,title:'双人模式固定开启'});
      $('openRanks').hidden=true;
      // Single-player source and judgement overrides must not leak into a match.
      if(cfg.source!=='official')Promise.resolve().then(applySource);
    }
    const previous=state;
    state=next;
    if(next.track)$('dMode').value=next.track.coop?'coop':'pk';
    names().forEach((name,i)=>$(i?'dRight':'dLeft').textContent='P'+(i+1)+'　'+(name||'等待加入')+(state.side===i+1?' · 你':''));
    $('dTip').textContent=messages[state.notice]||(mine()?'你选曲 · 无限生命 · 默认判定':'对方选曲 · 无限生命 · 默认判定');
    if(previous&&previous.rev===state.rev&&previous.phase===state.phase)return;
    if(state.phase==='lobby'){
      stop();controls();
    }else if(state.phase==='offer'){
      if($('recruitDialog'))$('recruitDialog').hidden=true;
      if(window.gdreamCloseCardViewer)window.gdreamCloseCardViewer();
      if(mine())modal('已锁定歌曲',coop()?'等待队友 · 蓄力段 70% 的音符双方 GOOD 以上、时差 ≤ 100 ms，触发 FEVER ×1.5':'等待对方准备，双方就绪后自动开始');
      else follow(state.track);
    }else if(state.phase==='playing'){
      if(!prepared||delay<.1||ctx.state!=='running'){send('reset');return}
      $('duoModal').hidden=true;
      trace=new Array(chart.notes.length).fill('999');
      sent=lastPulse=0;
      burstPlayed=false;
      meter={done:0,total:0,combo:0,links:0,goal:Math.ceil((chart.fever[1]-chart.fever[0])*.7)};
      chart.notes.forEach((n,i)=>n.duoIndex=i);
      start(prepared,delay);
    }else if(state.phase==='result')result(state.result);
  };
  $('dMode').onchange=()=>{
    controls();
    $('dTip').textContent=coop()?'你选曲 · 同步蓄力触发 FEVER ×1.5':'你选曲 · 无限生命 · 默认判定';
  };
  $('dReturn').onclick=()=>send('reset');
  $('dAccept').onclick=prepare;
  return {
    get active(){return !!state},controls,prepare,
    hit(n,g,delta){
      if(g===4)return;
      const ms=Math.sign(delta)*Math.ceil(Math.abs(delta*1000)-1e-7);
      trace[n.duoIndex]=String(180+ms).padStart(3,'0');
    },
    finish(){
      modal('演奏完成','等待双方结算…');
      send('finish',trace.join(''));
    },
    hud(w,h,size,seconds){
      if(coop()){
        if(ctx.currentTime-lastPulse>.2){
          lastPulse=ctx.currentTime;
          let end=sent;
          while(end<trace.length&&end<sent+140&&chart.notes[end].done)end++;
          if(end>sent){
            send('pulse',String(sent).padStart(5,'0')+trace.slice(sent,end).join(''));
            sent=end;
          }
        }
        const [a,b,c]=chart.fever;
        const active=meter.fever&&meter.done>=b&&meter.done<c;
        const text=active?'FEVER ×1.5':meter.done>=b?(meter.fever?'FEVER 完成':'蓄力结束'):meter.done<a?'等待蓄力':meter.fever?'FEVER 就绪':'同步蓄力 '+meter.links+'/'+meter.goal;
        const color=active?'#ffcc54':'#52f6ec';
        label('TEAM '+meter.total.toLocaleString('en-US'),w*.96,h*.075,size,color,'right');
        label(text+'　·　团队连击 '+meter.combo,w*.5,h*.115,size*.72,color);
        pen.fillStyle='#52476b';pen.fillRect(w*.3,h*.126,w*.4,5);
        const fill=active?(c-meter.done)/(c-b):meter.done>=b?0:Math.min(1,meter.links/meter.goal);
        pen.fillStyle=color;pen.fillRect(w*.3,h*.126,w*.4*fill,5);
        if(active){
          if(!burstPlayed){
            burstPlayed=true;
            if(cfg.sfxEnabled)sounds.play('fever',0,cfg.sfx);
          }
          pen.save();
          for(const side of [1,-1]){
            pen.save();
            if(side<0){pen.translate(w,0);pen.scale(-1,1)}
            const glow=pen.createLinearGradient(0,0,w*.17,0);
            glow.addColorStop(0,'#ffab4180');glow.addColorStop(1,'#ffac3800');
            pen.fillStyle=glow;pen.fillRect(0,0,w*.17,h);
            pen.fillStyle=color;pen.fillRect(0,0,5,h);
            for(let i=0;i<22;i++){
              const p=(ctx.currentTime*.42+i*.618)%1;
              pen.globalAlpha=Math.sin(p*Math.PI);
              const x=w*(.015+.115*((i*37)%23)/23),y=h*(1-p);
              poly([[x,y-7],[x+3,y],[x,y+7],[x-3,y]],'#fff0a4');
            }
            pen.restore();
          }
          pen.shadowColor='#ff8a2b';pen.shadowBlur=14;
          label('FEVER',w*.15,h*.31,size*1.5,color);
          label('×1.5',w*.85,h*.31,size*1.5,color);
          pen.restore();
        }
      }else label('P'+state.side+'　DUO　∞',w*.96,h*.075,size,colors[state.side-1],'right');
      if(seconds>0)label(seconds>3?'READY':Math.ceil(seconds),w/2,h*.60,size*2.5,colors[state.side-1]);
    }
  };
})();
