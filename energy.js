"use strict";
const energy=(()=>{
  const local=!window.gdreamFetch, key='gdream.localEnergy';
  const select=$('boost');
  let account, next=0, pending=0, refreshAt=0, saveTimer;
  const fields={
    cap:['体力上限',1,1000],minutes:['恢复 1 点所需分钟',1,1440],
    rate:['每点体力奖励星石',1,10000],max_cost:['单局消耗上限（0 关闭）',0,10],
    min_accuracy:['最低准确率 %',0,100]
  };
  const standard={cap:10,minutes:30,rate:10,max_cost:3,min_accuracy:0};
  function settings(){
    if(!account)return;
    $('ruleFields').textContent='';
    $('ruleHint').textContent='';
    $('saveRules').hidden=!account.admin;
    $('saveRules').textContent=local?'应用本地规则':'应用全服规则';
    $('ruleInfo').textContent=(local?'仅当前浏览器。':account.admin?'修改会影响全服，已开始的对局沿用原规则。':'仅服主和超级管理员可修改。')+'完整演奏且得分大于 0 时结算。';
    for(const [name,[label,min,max]] of Object.entries(fields)){
      const row=el('label',label,$('ruleFields'));
      const input=el('input','',row);
      Object.assign(input,{id:'rule_'+name,type:'number',min,max,value:account[name],disabled:!account.admin});
    }
  }
  function reply(data){
    if(data.saved===undefined&&!data.error)return;
    clearTimeout(saveTimer);
    $('saveRules').disabled=false;
    $('ruleHint').textContent=data.saved?'规则已保存，下局生效。':'未保存，请检查权限和取值后重试。';
  }
  $('saveRules').onclick=()=>{
    const config={};
    for(const [k,[title,min,max]] of Object.entries(fields)){
      const input=$('rule_'+k),value=input.valueAsNumber;
      if(!Number.isInteger(value)||value<min||value>max){
        $('ruleHint').textContent=title+' 请输入 '+min+'～'+max+' 的整数';return;
      }
      config[k]=value;
    }
    const raw=JSON.stringify(config);
    if(local){
      try{localStorage.setItem(key+'.rules',raw);update(localAccount());reply({saved:true})}
      catch(e){reply({saved:false})}
    }else{
      $('saveRules').disabled=true;
      $('ruleHint').textContent='等待服务器确认…';
      saveTimer=setTimeout(()=>reply({saved:false}),6000);
      window.gdream.board(3,1,0,0,0,false,raw,0);
    }
  };
  const now=()=>Math.floor(Date.now()/1000);
  const refresh=()=>window.gdream.board(3,1,0,0,0,false,'',0);
  window.gdreamEnergyReady=refresh;
  function localAccount(cost=0,score=0){
    const rules=JSON.parse(localStorage.getItem(key+'.rules')||'null')||standard;
    const {cap,minutes,rate,min_accuracy,max_cost}=rules;
    const time=now(),interval=minutes*60;
    const saved=JSON.parse(localStorage.getItem(key)||'null')||{energy:cap,stars:0,anchor:time};
    const ticks=Math.max(0,Math.floor((time-saved.anchor)/interval));
    let energy=Math.max(saved.energy,Math.min(cap,saved.energy+ticks));
    const anchor=energy>=cap?time:saved.anchor+ticks*interval;
    const reason=!cost?'':cost>max_cost?'limit':!score?'miss':score<min_accuracy*10000?'minimum':cost>energy?'low':'';
    const spent=reason?0:cost,earned=spent*rate,stars=saved.stars+earned;
    energy-=spent;
    if(spent)localStorage.setItem(key,JSON.stringify({...saved,energy,stars,anchor}));
    return {...rules,admin:true,interval,energy,stars,spent,earned,reason,wait:energy>=cap?0:anchor+interval-time};
  }
  function eligible(){
    return local||window.gdreamVersus||
      (cfg.source!=='custom'&&cfg.windows.join()===defaults.windows.join());
  }
  let autoLocked=false;
  function setAuto(value){
    autoLocked=value;
    select.disabled=autoLocked||!eligible();
    if(select.disabled)select.value='0';
    select.options[0].textContent=autoLocked?'自动 · 仅免费':select.disabled?'自定义 · 仅免费':'免费演奏';
  }
  function render(){
    if(!account)return;
    const {energy,stars,cap,interval}=account;
    const left=Math.max(0,next-now());
    $('stamina').textContent='ϟ 体力 '+energy+'/'+cap;
    $('stars').textContent='★ 星石 '+stars;
    const clock=[Math.floor(left/60),left%60].map(n=>String(n).padStart(2,'0')).join(':');
    $('regen').textContent=(local?'本地':'本服')+' · '+(energy>=cap?'已满':clock+' 后 +1')+(account.min_accuracy?' · ≥'+account.min_accuracy+'%':'');
    setAuto(autoLocked);
    select.title='每 '+interval/60+' 分钟恢复 1 点，完整演奏且得分大于 0 时结算，每局单独选择';
    if(now()>=refreshAt&&(energy<cap&&!left||!local&&!$('home').hidden)){
      refreshAt=now()+30;
      if(local)update(localAccount());else refresh();
    }
  }
  function update(w,target){
    const label=target&&$(target);
    if(label)label.hidden=true;
    if(w.error){
      if(label){label.hidden=false;label.textContent='未发奖 · 账号或存档不可用'}
      return;
    }
    const first=!account;
    account=w;next=now()+w.wait;refreshAt=now()+Math.min(30,w.wait||30);
    $('energyRules').hidden=false;
    if(first&&!$('prefs').hidden)settings();
    $('power').hidden=false;
    select.options.length=Math.min(w.max_cost,w.cap)+1;
    for(let i=1;i<select.options.length;i++){
      select.options[i].value=String(i);
      select.options[i].textContent=i+' 体力 → '+i*w.rate+' 星石';
      select.options[i].disabled=i>w.energy;
    }
    if(!select.value||+select.value>w.energy)select.value='0';
    render();
    if(label&&(w.spent||w.reason)){
      label.hidden=false;
      const msg={miss:'未得分',low:'体力不足',chart:'谱面未通过校验',limit:'超过单局上限',minimum:'未达到 '+(w.threshold||w.min_accuracy)+'% 准确率'};
      label.textContent=w.spent?'体力 −'+w.spent+'　★ 星石 +'+w.earned+'　余额 '+w.stars:
        msg[w.reason]+'，未消耗体力';
    }
  }
  if(local)try{update(localAccount())}catch(e){/* Private browsing can disable storage. */}
  setInterval(render,1000);
  return {
    update,render,settings,reply,localAccount,key,setAuto,
    restore(){
      select.value=String(pending);
      if(!select.value||select.selectedOptions[0].disabled)select.value='0';
    },
    begin(auto=false){
      $('reward').hidden=true;
      pending=!auto&&eligible()?+select.value:0;
      select.value='0';
      return pending;
    },
    finish(s){
      if(local&&pending&&s.hp>0&&s.total===s.notes.length){
        try{update(localAccount(pending,s.score),'reward')}catch(e){update({error:'db'},'reward')}
      }
      if(s.hp>0&&s.total===s.notes.length)pending=0;
    }
  };
})();
