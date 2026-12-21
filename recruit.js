"use strict";
// This JSON block is also embedded into the Lua addon by cabinet/bundle.py.
// Entries are [default, minimum, maximum, label, decimal places].
const recruitSpec={
  "announceTemplate":"[GDream] {玩家} 招募到了 ★★★★★ {卡名}",
  "fields":{
    "region":[3,0,4,"Bestdori 区服"],
    "gacha":[1762,1,9999999,"Bestdori 卡池 ID"],
    "native":[1,0,1,"星级概率来源"],
    "up":[100,1,10000,"UP 卡权重 %（100 原值）"],
    "enabled":[1,0,1,"开放招募与兑换"],
    "single":[100,1,1000000,"单抽星石"],
    "ten":[900,1,10000000,"十连星石"],
    "p5":[3,0,100,"五星概率 %",2],
    "p4":[8.5,0,100,"四星概率 %",2],
    "p3":[20,0,100,"三星概率 %",2],
    "floor":[3,2,5,"十连最低星级（2 关闭）"],
    "pity":[60,0,10000,"五星保底抽数（0 关闭）"],
    "dup2":[1,0,10000,"二星重复券"],
    "dup3":[5,0,10000,"三星重复券"],
    "dup4":[20,0,10000,"四星重复券"],
    "dup5":[100,0,10000,"五星重复券"],
    "exchange":[300,0,100000,"自选五星用券（0 关闭）"],
    "announce":[1,0,1,"五星全服播报"]
  }
};

(()=>{
  const {fields}=recruitSpec;
  const defaultTemplate=recruitSpec.announceTemplate;
  const tokens=['玩家','卡名','卡池','区服','数量','抽数','星石'];
  function templateError(text){
    if(!text.trim()||text.length>96||/[\x00-\x1f\x7f]/.test(text))return '通报模板请填写 1～96 个字符，不能换行';
    const rest=text.replace(/\{([^{}]+)\}/g,(tag,key)=>tokens.includes(key)?'':tag);
    return /[{}]/.test(rest)?'通报模板中有不支持的字段，请用下方按钮插入':'';
  }
  const local=!window.gdreamFetch;
  const now=()=>Math.floor(Date.now()/1000);
  const rates=r=>[10000- Math.round((r.p3+r.p4+r.p5)*100),...[r.p3,r.p4,r.p5].map(v=>Math.round(v*100))];
  const validate=r=>{
    if(r.announceTemplate!==undefined&&templateError(r.announceTemplate))return templateError(r.announceTemplate);
    for(const [k,[,lo,hi,name,d]] of Object.entries(fields)){
      const n=r[k], scale=d?100:1;
      if(!Number.isFinite(n)||n<lo||n>hi||Math.round(n*scale)/scale!==n)
        return name+' 需在 '+lo+'～'+hi+' 之间，'+(d?'最多两位小数':'只允许整数');
    }
    if(rates(r)[0]<0)return '三星、四星、五星概率之和不能超过 100%';
    if(r.pools!==undefined&&(!Array.isArray(r.pools)||!r.pools.length||r.pools.length>16||r.pools.some(p=>!Number.isInteger(+p.region)||+p.region<0||+p.region>4||!Number.isInteger(+p.gacha)||+p.gacha<1)||new Set(r.pools.map(p=>p.region+':'+p.gacha)).size!==r.pools.length||!r.pools.some(p=>+p.region===+r.region&&+p.gacha===+r.gacha)))return '同时开放卡池格式无效';
    return '';
  };
  const settings=raw=>Object.fromEntries(Object.entries(fields).map(([k,f])=>[k,raw&&k in raw?raw[k]:f[0]]));
  // Browser-only sandbox. No import path exists from here into the Lua service.
  function sandbox(req,snapshot,loadError){
    const w=energy.localAccount(),time=now();
    const saved=JSON.parse(localStorage.getItem(energy.key)||'null')||{energy:w.energy,stars:0,anchor:time};
    const a=saved.album||{rev:0,total:0,tickets:0,logs:[]};
    const r=settings(saved.drawRules),version=saved.drawVersion||0;
    r.announceTemplate=saved.drawRules?.announceTemplate||defaultTemplate;
    const selectedGacha=Number(req.gacha||r.gacha),selectedRegion=Number(req.region??r.region);
    r.pools=saved.drawPools||(saved.drawRules&&saved.drawRules.pools)||[{region:r.region,gacha:r.gacha}];
    const active={...r,gacha:selectedGacha,region:selectedRegion};
    const best=a.best||(a.best={});
    let pool=null;
    const snapshots=saved.poolSnapshots||(saved.poolSnapshots={});
    const poolKey=selectedRegion+':'+selectedGacha;
    if(req.op==='view'&&snapshot&&snapshot.id===selectedGacha&&snapshot.region===selectedRegion){
      snapshots[poolKey]=snapshot;
      if(selectedGacha===r.gacha&&selectedRegion===r.region)saved.bestPool=snapshot;
      localStorage.setItem(energy.key,JSON.stringify(saved));
    }
    const cachedPool=snapshots[poolKey]||(saved.bestPool&&saved.bestPool.id===selectedGacha&&saved.bestPool.region===selectedRegion?saved.bestPool:null);
    if(cachedPool){
      try{pool=bestPools.build(cachedPool,active,rates(active))}
      catch(e){loadError=e.message}
    }
    const pityKey=selectedRegion+':'+selectedGacha;
    if(!a.bdMissesByPool){a.bdMissesByPool={};if(a.bdMisses)a.bdMissesByPool[r.region+':'+r.gacha]=a.bdMisses}
    a.bdMisses=a.bdMissesByPool[pityKey]||0;
    const out={account:a,wallet:w,rules:active,baseRules:r,version,bd:pool&&pool.meta,pools:r.pools};
    const fail=error=>({...out,error});
    if(req.op==='view')return pool?out:fail(loadError||'network');
    if(req.op==='collection')return {...out,collection:bestPools.collection(best,pool,req)};
    if(req.op==='history'){
      const rows=a.logs.filter(x=>x.gacha&&x.rev<req.before);
      return {...out,history:rows.slice(0,8),more:rows.length>8};
    }
    if(req.version!==version)return fail('stale');
    if(req.op==='save'){
      if(validate(req.rules))return fail('invalid');
      const next={...req.rules};next.pools=next.pools||r.pools;
      const keep=snapshot||saved.bestPool;
      bestPools.build(keep,next,rates(next));
      snapshots[next.region+':'+next.gacha]=keep;
      localStorage.setItem(energy.key,JSON.stringify({...saved,bestPool:keep,poolSnapshots:snapshots,drawRules:next,drawPools:next.pools,drawVersion:version+1}));
      return sandbox({op:'view'});
    }
    if(!r.enabled)return fail('disabled');
    if(!pool||req.rev!==a.rev||req.gacha!==selectedGacha)return fail('stale');
    const rec={time,gacha:selectedGacha,region:selectedRegion,items:[],price:0,vouchers:0,rev:a.rev+1,version};
    if(req.op==='exchange'){
      if(!r.exchange||a.tickets<r.exchange)return fail('tickets');
      if(best['b'+req.card]||!pool.entries.some(x=>x.id===req.card&&x.star===5))return fail('invalid');
      best['b'+req.card]=[5,1];
      rec.vouchers=-r.exchange;
      rec.items.push({id:req.card,star:5});
    }else{
      rec.price=req.count===10?r.ten:r.single;
      if(w.stars<rec.price)return fail('low');
      let highest=0;
      for(let i=1;i<=req.count;i++){
        const min=i===10&&highest<r.floor?r.floor:2;
        const misses=a.bdMissesByPool[pityKey]||0;
        const {id,star,up}=pool.pick(pool.meta.five&&r.pity&&misses+1>=r.pity?5:min);
        if(pool.meta.five)a.bdMissesByPool[pityKey]=star===5?0:misses+1;
        highest=Math.max(highest,star);
        const key='b'+id,old=best[key],dup=old?r['dup'+star]:undefined;
        best[key]=[star,(old?old[1]:0)+1];
        rec.items.push({id,star,up,dup});
        rec.vouchers+=dup||0;
      }
      a.total+=req.count;
    }
    a.rev++;a.tickets+=rec.vouchers;
    rec.balance=w.stars-=rec.price;
    a.logs.unshift(rec);a.logs.length=Math.min(100,a.logs.length);
    a.bdMisses=a.bdMissesByPool[pityKey]||0;
    localStorage.setItem(energy.key,JSON.stringify({...saved,stars:w.stars,album:a}));
    return {...out,receipt:rec};
  }

  const dialog=el('div','',document.body);
  dialog.id='recruitDialog';dialog.hidden=true;
  dialog.setAttribute('role','dialog');dialog.setAttribute('aria-modal','true');
  dialog.setAttribute('aria-label','招募中心');
  dialog.innerHTML=`
    <div class="rc-shell">
      <div class="rc-head"><div><b>GDREAM　/　SCOUT</b><h2>招募中心</h2></div>
      <div id="rcFunds"></div><button type="button" class="menuX" id="rcClose" aria-label="关闭招募">×</button></div>
      <div class="rc-nav">
        <button data-tab="pool">卡池</button><button data-tab="album">我的图鉴</button>
        <button data-tab="history">招募记录</button><button data-tab="rules">规则设置</button>
      </div>
      <div id="rcNote" role="status"></div>
      <div id="rcBody"></div>
    </div>`;
  const body=$('rcBody'),note=$('rcNote');
  const errors={network:'Bestdori 请求失败，请检查网络后重试',unsupported:'该区服缺少完整权重，请更换区服或卡池',
    busy:'服务器正在更新卡池，请稍后再试',missing:'此池缺少指定星级，请检查自定义概率和十连保底',
    admin:'仅服主和超级管理员可以修改',invalid:'参数无效，请检查规则和卡片状态',stale:'规则、卡池或存档有更新，已刷新，请重新确认',
    tickets:'兑换券不足',disabled:'招募与兑换已关闭',low:'星石不足，请先演奏获取星石',db:'存档不可用，请稍后刷新记录',
    cabinet:'请靠近机台重新进入',identity:'无法确认 Steam 身份',timeout:'未收到服务器回执，请先查看招募记录再操作'};
  let data,tab,pending,timer,serial=Math.floor(Math.random()*1e9);
  const cursors=[];
  let book='owned',bdStar=0,bdPage=1;
  const regionName=r=>bestPools.regions[r.region]+' #'+r.gacha;
  const streak=()=>data.account.bdMisses||0;
  const button=(parent,name,id,fn)=>{
    const e=el('button',name,parent);if(id)e.id=id;e.onclick=fn;return e;
  };
  const box=(parent,cls,text='')=>{const e=el('div',text,parent);e.className=cls;return e};
  const date=t=>new Date(t*1000).toLocaleString('zh-CN',{hour12:false});
  const viewer=el('div','',document.body);
  viewer.id='rcViewer';viewer.hidden=true;
  viewer.setAttribute('role','dialog');
  viewer.setAttribute('aria-modal','true');
  viewer.setAttribute('aria-label','全屏卡面');
  viewer.innerHTML=`
    <img id="rcViewerImage" alt="" draggable="false" hidden>
    <div id="rcViewerStatus" role="status"></div>
    <div class="rc-viewer-head"><div><b id="rcViewerTitle"></b><small id="rcViewerMeta"></small></div>
      <button id="rcViewerClose">关闭　×</button></div>
    <div id="rcViewerTabs"></div>`;
  const viewerMeta=$('rcViewerMeta'),viewerTabs=$('rcViewerTabs'),viewerImage=$('rcViewerImage'),status=$('rcViewerStatus');
  let viewerToken=0,previousFocus;
  // Cache the material path or Blob, never a second base64 string. Object
  // URLs belong to one visible surface and are released on close/page change.
  const fullArt=new Map(),thumbArt=new Map(),gridURLs=new Map(),viewerURLs=new Map();
  const jobs=[];
  let loadingTiles=0,tileFrame=0;
  function urlFor(value,urls){
    if(!(value instanceof Blob))return value;
    if(!urls.has(value))urls.set(value,URL.createObjectURL(value));
    return urls.get(value);
  }
  function release(urls){
    for(const url of urls.values())URL.revokeObjectURL(url);
    urls.clear();
  }
  function clearGrid(){
    jobs.length=0;release(gridURLs);
    body.textContent='';
  }
  function immersive(active){
    document.body.classList.toggle('rc-immersive',active);
    if(window.gdream&&typeof window.gdream.immersive==='function')window.gdream.immersive(active,active&&!!$('rcShow'));
  }
  function closeViewer(){
    if(viewer.hidden)return;
    viewer.hidden=true;viewerImage.removeAttribute('src');viewerToken++;
    release(viewerURLs);queueTiles();immersive(false);
    if(!dialog.hidden&&previousFocus&&previousFocus.isConnected)previousFocus.focus({preventScroll:true});
  }
  // A DUO invitation supersedes either overlay, even midway through a reveal.
  window.gdreamCloseCardViewer=()=>{closeViewer();stopShow()};
  $('rcViewerClose').onclick=closeViewer;
  viewer.onclick=e=>{
    if(!viewerImage.hidden&&(e.target===viewerImage||e.target===viewer))viewer.classList.toggle('clean');
  };
  function loadCardArt(id,variant,small=false){
    const key=id+'_'+variant,cache=small&&window.gdreamFetch?thumbArt:fullArt;
    if(cache.has(key)){
      const entry=cache.get(key);
      cache.delete(key);cache.set(key,entry);
      return entry;
    }
    const promise=(async()=>{
      if(window.gdreamFetch){
        try{
          const path=small?'local/thumbs/':'local/cards/';
          const response=await window.gdreamFetch(path+key+'.webp',true);
          if(response instanceof Image)return response.src;
          if(!response.ok)return null;
          const bytes=new Uint8Array(await response.arrayBuffer());
          const mime=bytes[0]===0xff&&bytes[1]===0xd8?'image/jpeg':
            bytes[0]===0x89&&bytes[1]===0x50&&bytes[2]===0x4e&&bytes[3]===0x47?'image/png':'image/webp';
          return new Blob([bytes],{type:mime});
        }catch(e){return null}
      }
      return new Promise(resolve=>{
        const image=new Image();
        image.onload=()=>resolve(image.src);
        image.onerror=()=>resolve(null);
        image.src='gdream_arcade/materials/cards/'+key+'.webp';
      });
    })();
    if(cache.size>=(cache===thumbArt?48:12))cache.delete(cache.keys().next().value);
    cache.set(key,promise);
    promise.then(value=>{if(!value&&cache.get(key)===promise)cache.delete(key)});
    return promise;
  }
  async function primaryArt(id,star,small=false){
    const value=await loadCardArt(id,'normal',small);
    return !value&&star>=3?loadCardArt(id,'after_training',small):value;
  }
  // Never decode a page of HD cards behind an opaque reveal. A new page
  // drops pending work; leave the bridge available to the viewer and music.
  function queueTiles(){
    if(tileFrame||!jobs.length||loadingTiles>=2||show||!viewer.hidden||dialog.hidden)return;
    tileFrame=requestAnimationFrame(()=>{
      tileFrame=0;
      if(show||!viewer.hidden||dialog.hidden)return;
      while(loadingTiles<2&&jobs.length){
        const {tile,id,star}=jobs.shift();
        if(!tile.isConnected)continue;
        loadingTiles++;
        primaryArt(id,star,true).then(value=>{
          if(!value||!tile.isConnected)return;
          tile.style.backgroundImage='url("'+urlFor(value,gridURLs)+'")';
          tile.classList.add('has-art');
        }).finally(()=>{loadingTiles--;queueTiles()});
      }
    });
  }
  function openCardViewer(id,star){
    const token=++viewerToken;
    previousFocus=document.activeElement;
    viewer.classList.remove('clean');
    viewer.hidden=false;immersive(true);
    $('rcViewerClose').focus();
    viewerMeta.textContent='#'+id+'　'+'★'.repeat(star);
    status.textContent='载入卡面…';
    viewerImage.onerror=()=>{
      if(token!==viewerToken)return;
      viewerImage.hidden=true;status.textContent='卡面读取失败';
    };
    viewerTabs.textContent='';viewerImage.hidden=true;
    // Replace the name node so an earlier metadata request cannot rename this card.
    const oldTitle=$('rcViewerTitle'),title=oldTitle.cloneNode(false);
    oldTitle.replaceWith(title);
    bestPools.describe(title,id,data.rules.region);
    Promise.all([loadCardArt(id,'normal'),star>=3?loadCardArt(id,'after_training'):null]).then(urls=>{
      if(token!==viewerToken)return;
      status.textContent='卡面未收录';
      urls.forEach((value,i)=>{
        if(!value)return;
        const url=urlFor(value,viewerURLs);
        const label=i?'特训后':'特训前';
        const b=button(viewerTabs,label,'',()=>{
          viewerImage.alt='#'+id+' '+label;
          viewerImage.src=url;viewerImage.hidden=false;
          status.textContent='';
          [...viewerTabs.children].forEach(x=>{
            x.classList.toggle('on',x===b);x.setAttribute('aria-pressed',String(x===b));
          });
        });
        b.dataset.variant=i?'after_training':'normal';
        if(viewerTabs.children.length===1)b.click();
      });
    });
  }
  function card(parent,item,tag){
    const {id,star}=item;
    const tile=box(parent,'rc-card bd-card star'+star);
    // Intrinsic 4:3 height even before the background art loads in DHTML.
    tile.innerHTML='<svg class="rc-size" viewBox="0 0 4 3" aria-hidden="true" focusable="false"></svg>';
    tile.dataset.id=id;tile.dataset.star=star;
    tile.style.setProperty('--hue',(id*137)%360);
    box(tile,'bd-record','✦');
    el('em',(item.up?'UP　':'')+'#'+id,tile);
    if(tag)el('small',tag,tile);
    el('b','★'.repeat(star),tile);
    bestPools.describe(el('div','',tile),id,data.rules.region,true);
    jobs.push({tile,id,star});queueTiles();
    tile.tabIndex=0;
    tile.onkeydown=e=>{if(e.target===tile&&e.key==='Enter')tile.click()};
    tile.onclick=e=>{if(e.target.closest('button'))return;tile.focus({preventScroll:true});openCardViewer(id,star)};
    return tile;
  }
  // GMod accepts one cold Bestdori fetch at a time. Background views must
  // never replace the active account, navigate, or consume a roll reply.
  const poolViews=new Map(),poolMeta=new Map();
  const keyOf=r=>r.region+':'+r.gacha;
  let poolQueue=Promise.resolve(),metaVersion;
  async function readPool(r){
    const req={op:'view',region:r.region,gacha:r.gacha};
    if(local){
      const saved=JSON.parse(localStorage.getItem(energy.key)||'{}');
      const snap=saved.poolSnapshots?.[keyOf(r)]||await bestPools.load(r,false);
      return sandbox(req,snap);
    }
    const id=++serial;
    return new Promise(resolve=>{
      const timeout=setTimeout(()=>{poolViews.delete(id);resolve(null)},32000);
      poolViews.set(id,out=>{clearTimeout(timeout);poolViews.delete(id);resolve(out)});
      window.gdream.recruit(id,JSON.stringify(req));
    });
  }
  function showPool(){
    const {rules,version}=data;
    if(metaVersion!==version){poolMeta.clear();metaVersion=version}
    if(data.bd)poolMeta.set(keyOf(rules),data.bd);
    const list=data.pools||rules.pools||[rules];
    list.forEach((p,i)=>{
      const r={...rules,region:+p.region,gacha:+p.gacha},key=keyOf(r);
      const row=box(body,'rc-pool-row');
      row.dataset.pool=key;
      function paint(bd){
        row.textContent='';
        if(bd){poolMeta.set(key,bd);drawPool(row,r,bd,i);return}
        el('p',regionName(r)+' 暂未加载，请检查卡池设置。',row);
        button(row,'重新加载卡池',i?null:'rcReload',load);
      }
      function load(){
        row.textContent='';
        el('p',regionName(r)+'　加载中…',row);
        poolQueue=poolQueue.then(async()=>{
          if(!row.isConnected)return;
          if(poolMeta.has(key))return paint(poolMeta.get(key));
          let out;
          try{out=await readPool(r)}catch(e){}
          if(row.isConnected)paint(out&&out.version===version&&out.rules&&keyOf(out.rules)===key&&out.bd);
          if(!local)await new Promise(done=>setTimeout(done,130));
        });
      }
      if(poolMeta.has(key)||key===keyOf(rules))paint(poolMeta.get(key));
      else load();
    });
    const {wallet:w}=data,r=rules;
    el('p',!r.enabled?'当前已关闭招募与兑换':w.stars<Math.min(r.single,r.ten)?'星石不足。选曲时消耗体力，完成演奏即可获得星石。':
      '重复卡自动转换为兑换券，可在图鉴自选未收集的五星卡。',body);
  }
  function drawPool(row,r,bd,index){
    const w=data.wallet,suffix=index?'-'+index:'';
    const misses=data.account.bdMissesByPool?.[keyOf(r)]||(keyOf(r)===keyOf(data.rules)?streak():0);
    const banner=box(row,'rc-banner bd-banner');
    const info=box(banner,'bd-info');
    el('b','BESTDORI　/　'+regionName(r),info);
    el('h2',bd.name,info);
    el('p',bd.count+' 张卡　·　UP '+bd.up+' 张　·　UP 权重 '+r.up+'%',info);
    el('small',(r.native?'卡池基础概率':'自定义星级概率')+'　·　GDream 独立保底',info);
    button(info,'查看卡池与单卡概率','rcPoolList'+suffix,()=>{bdStar=0;openBook('current',1,r)});
    const record=box(banner,'bd-record','✦');
    loadBanner(r.gacha,banner,record);
    const ratesRow=box(row,'rc-odds');
    bd.rates.forEach((v,i)=>el('span',(i+2)+'★　'+v+'%',ratesRow).className='star'+(i+2));
    const progress=box(row,'rc-progress');
    const meta=box(progress,'rc-between');
    const frozen=!bd.five;
    el('div',frozen?'本池无五星，五星保底暂停':r.pity?'最多再抽 '+Math.max(1,r.pity-misses)+' 次必得五星':'五星保底已关闭',meta);
    el('small',r.floor>2?'十连至少一张 '+r.floor+'★ 及以上':'十连保底已关闭',meta);
    if(r.pity&&!frozen)box(box(progress,'rc-track'),'rc-fill').style.width=Math.min(100,misses*100/r.pity)+'%';
    const actions=box(row,'rc-actions');
    for(const n of [1,10]){
      const price=n===1?r.single:r.ten;
      const b=button(actions,(n===1?'单抽':'十连')+'　★ '+price,'rcDraw'+n+suffix,()=>confirmCost(n,price,null,r,bd));
      if(n===10)b.className='primary';
      b.disabled=!r.enabled||w.stars<price;
    }
  }
  function confirmCost(n,price,id,r=data.rules,bd=data.bd){
    if(pending||$('rcConfirm'))return;
    const area=box(body,'rc-check');
    const q=box(area,'rc-confirm');
    el('b',regionName(r)+' · '+bd.name,q);
    el('h2',n?'消耗 '+price+' 星石招募 '+n+' 次？':'使用 '+price+' 张券兑换五星「#'+id+'」？',q);
    el('p',n?'星石余额　'+data.wallet.stars+' → '+(data.wallet.stars-price):'兑换不会改变五星保底进度。',q);
    button(q,'取消','rcCancel',()=>area.remove());
    $('rcCancel').focus();
    button(q,'确认','rcConfirm',()=>{
      area.remove();
      if(cfg.sfxEnabled){enableAudio().catch(()=>{});fiveShow.preload()}
      requestDraw(n?{op:'roll',count:n,region:r.region,gacha:r.gacha}:{op:'exchange',card:id});
    }).className='primary';
  }
  // Playback consumes the settled receipt only. No draw, RNG or wallet writes.
  let show;
  // Only used when the client asks Source to upscale the DHTML viewport.
  // Map one click, not every mouse-move, and never dispatch behind the show.
  window.gdreamShowClick=(x,y,w,h)=>{
    if(!show||!(w>0&&h>0)||x<0||y<0||x>=w||y>=h)return;
    const target=document.elementFromPoint(x*innerWidth/w,y*innerHeight/h);
    if(!target||!show.root.contains(target))return;
    const button=target.closest('button');
    if(button)button.focus({preventScroll:true});
    (button||show.root).click();
  };
  const gachaPerfCapacity=360,gachaPerfGap=new Float64Array(gachaPerfCapacity);
  let gachaPerfIndex=0,gachaPerfCount=0;
  // A manual ticket or final card may sit for minutes. Stop sampling
  // when its animations are over; idle time is not a dropped frame.
  function watchGacha(root,duration){
    show.watchUntil=performance.now()+duration;
    if(show.watch)return;
    let previous=0;
    function sample(ts){
      if(!root.isConnected||!show||show.root!==root)return;
      show.watch=0;
      if(ts>show.watchUntil)return;
      gachaPerfGap[gachaPerfIndex]=previous?ts-previous:0;
      previous=ts;gachaPerfIndex=(gachaPerfIndex+1)%gachaPerfCapacity;
      gachaPerfCount=Math.min(gachaPerfCount+1,gachaPerfCapacity);
      show.watch=requestAnimationFrame(sample);
    }
    show.watch=requestAnimationFrame(sample);
  }
  window.gdreamGachaPerfSnapshot=()=>{
    const start=gachaPerfCount===gachaPerfCapacity?gachaPerfIndex:0,gaps=[];
    for(let i=0;i<gachaPerfCount;i++){
      const gap=gachaPerfGap[(start+i)%gachaPerfCapacity];if(gap>0)gaps.push(gap);
    }
    const percentile=p=>{
      if(!gaps.length)return 0;
      const values=gaps.slice().sort((a,b)=>a-b);
      return +values[Math.min(values.length-1,Math.floor((values.length-1)*p))].toFixed(2);
    };
    const windowMs=Math.round(gaps.reduce((a,b)=>a+b,0));
    const five=show&&show.root.querySelector('.sc-five');
    return {active:!!(show&&show.root.isConnected),phase:show?show.root.dataset.phase:'off',
      ...(five?{frame:Number(five.dataset.frame),canvas:five.width+'x'+five.height}:{}),windowMs,frames:gaps.length,
      rafP50:percentile(.5),rafP95:percentile(.95),rafMax:percentile(1),
      over25:gaps.filter(x=>x>25).length,over50:gaps.filter(x=>x>50).length};
  };
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  function stopShow(){
    if(!show)return;
    if(show.cancel)show.cancel();
    cancelAnimationFrame(show.watch);show.music.stop();
    show.timers.forEach(clearTimeout);
    show.root.remove();release(show.urls);show=null;immersive(false);fiveShow.syncMenu();queueTiles();
    if(!dialog.hidden&&$('rcReplay'))$('rcReplay').focus({preventScroll:true});
  }
  function playShow(rec,top){
    if(show||dialog.hidden)return;
    const gmod=!!window.gdream;
    const root=box(document.body,'sc-show star'+top+(gmod?' gd-gmod':''));
    root.id='rcShow';root.setAttribute('role','dialog');root.setAttribute('aria-modal','true');
    root.setAttribute('aria-label','招募演出');
    const timers=new Set(),items=rec.items;
    // 抽卡演出默认手动推进：玩家先点票券撕开，再点“下一张/查看结果”。
    const urls=new Map();
    let index=-1,auto=false,advance,finishAt=0;
    function later(fn,ms){
      const t=setTimeout(()=>{timers.delete(t);fn()},ms);
      timers.add(t);return t;
    }
    function cue(clip,delay){
      later(()=>{if(cfg.sfxEnabled&&sounds)sounds.play(clip,0,cfg.sfx)},delay);
    }
    immersive(true);
    const rig=box(root,'sc-rig');
    rig.setAttribute('aria-hidden','true');
    for(let i=0;i<(gmod?3:6);i++){
      const beam=box(rig,'sc-beam');
      beam.style.left=(gmod?20+i*30:7+i*17)+'%';
      beam.style.animationDelay=(-i*.59)+'s';
    }
    for(const side of ['left','right'])box(rig,'sc-stack '+side);
    box(rig,'sc-deck','★');
    const crowd=box(rig,'sc-crowd');
    for(let i=0;i<(gmod?24:56);i++){
      const glow=box(crowd,'sc-stick');
      glow.style.height=(3+i*31%9)+'vh';
      glow.style.animationDelay=(-i*.39)+'s';
    }
    const scene=box(root,'sc-scene');
    const hud=box(root,'sc-hud');
    const count=box(hud,'sc-count');
    const mode=button(hud,'开启自动播放','rcAuto',()=>{
      auto=!auto;syncAuto();
      mode.textContent=auto?'关闭自动播放':'开启自动播放';
      nextButton.focus({preventScroll:true});
    });
    button(hud,'跳过演出  »','rcSkip',stopShow);
    const progress=box(root,'sc-progress');
    const ticks=items.map(()=>box(progress,''));
    const advanceShow=()=>root.dataset.phase==='opening'?show.tear():next();
    const nextButton=button(root,'','rcNext',advanceShow);
    nextButton.className='sc-next';
    function syncAuto(){
      mode.setAttribute('aria-pressed',String(auto));
      clearTimeout(advance);timers.delete(advance);
      if(auto&&finishAt!==Infinity){
        const delay=finishAt?Math.max(900,finishAt-performance.now()):index<0?1600:2200;
        advance=later(root.dataset.phase==='opening'?show.tear:next,delay);
      }
    }
    function intro(){
      root.dataset.phase='opening';
      count.textContent='GDREAM  /  LIVE';
      const ticket=box(scene,top===5?'sc-ticket':'sc-ticket sc-white');
      const pass=box(ticket,'sc-pass');
      const time='OPEN　17:00　 START　18:00';
      for(const [cls,text] of [['host','LIVE HOUSE CiRCLE presents'],
          ['logo','GiRLS BAND PARTY!'],['venue','at LIVE HOUSE CiRCLE']]){
        box(pass,'sc-'+cls,text);
      }
      box(pass,'sc-row','★ ★ ★ ★ ★ ★ ★ ★');
      box(pass,'sc-time',time);
      const stub=box(ticket,'sc-stub');
      for(const line of pass.children){
        if(line.className==='sc-row')break;
        stub.append(line.cloneNode(true));
      }
      box(stub,'sc-arrow','→');
      box(stub,'sc-time',time);
      box(stub,'sc-seat','ALL STANDING');
      box(scene,'sc-cut','TOUCH TO CUT');
      nextButton.textContent='手动撕票　✂';
      function tear(){
        if(root.dataset.phase!=='opening')return;
        root.dataset.phase='cut';watchGacha(root,1900);
        nextButton.textContent='查看卡片　›';
        cue('flick',0);cue('head',520);cue('tail',1140);
        finishAt=performance.now()+1850;
        syncAuto();
      }
      root.onclick=e=>{
        if(!e.target.closest('button')){
          if(root.dataset.phase==='opening')tear();else next();
        }
      };
      cue('head',0);
      show.tear=tear;
      syncAuto();
    }
    function next(){
      if(show.cancel){show.cancel();show.cancel=null}
      finishAt=0;release(urls);
      timers.forEach(clearTimeout);timers.clear();
      if(++index>=items.length){stopShow();return}
      const item=items[index],{id,star}=item;
      show.music.duck(false);
      watchGacha(root,4600);
      const upcoming=items[index+1];
      if(gmod&&upcoming)later(()=>primaryArt(upcoming.id,upcoming.star),400);

      root.dataset.phase='reveal';root.className='sc-show star'+star+(gmod?' gd-gmod':'');
      count.textContent='LIVE  /  '+String(index+1).padStart(2,'0')+'  /  '+String(items.length).padStart(2,'0');
      ticks[index].className='star'+star;
      scene.textContent='';
      const shot=box(scene,'sc-shot');
      shot.dataset.id=id;
      nextButton.textContent=index===items.length-1?'查看结果　›':'下一张　›';
      if(star===5&&!reduced.matches&&typeof fiveShow!=='undefined'){
        finishAt=Infinity;
        root.dataset.phase='loading';
        show.cancel=fiveShow.start(shot,item,rec.region,primaryArt(id,star).then(value=>shot.isConnected?urlFor(value,urls):null),(duration,speechMs)=>{
          if(speechMs){
            show.music.duck(true);
            later(()=>show.music.duck(false),speechMs);
          }
          root.dataset.phase='five';watchGacha(root,duration+150);
          finishAt=performance.now()+duration;
          syncAuto();
        },()=>{
          root.dataset.phase='reveal';finishAt=0;shot.textContent='';
          standard(shot,item);
        });
        syncAuto();
      }else standard(shot,item);
    }
    function standard(shot,item){
      const {id,star}=item,rare=star>=3;
      let lead=0;
      if(rare&&!reduced.matches){
        const gate=box(shot,'sc-gate');
        const caption=box(gate,'sc-line');
        for(let i=0;i<(gmod?12:24);i++){
          const dust=box(gate,'sc-dust','✦');
          dust.style.cssText='left:'+i*37%100+'%;top:'+i*53%100+'%;animation-delay:-'+i*.19+'s';
        }
        finishAt=Infinity;syncAuto();
        show.cancel=fiveShow.dialogue(item,caption,ms=>{
          show.music.duck(true);
          later(()=>show.music.duck(false),ms);
          lead=ms;
          gate.style.setProperty('--lead',ms+'ms');
          gate.classList.add('playing');
          if(gmod)later(()=>gate.remove(),ms+550);
          finishAt=performance.now()+ms+3000;
          reveal();
        });
      }else reveal();
      function reveal(){
        watchGacha(root,lead+4600);
        shot.style.setProperty('--lead',lead+'ms');
        const cardFrame=box(shot,'sc-frame');
        const art=box(cardFrame,'sc-art');
        box(art,'bd-record','✦');
        primaryArt(id,star).then(value=>{
          if(!art.isConnected)return;
          const url=urlFor(value,urls);
          if(!url){box(art,'sc-missing','卡面未收录');return}
          const image=el('img','',art);
          image.alt='#'+id;image.src=url;
        });
        const sparks=box(shot,'sc-sparks');
        for(let i=0;i<(rare?(gmod?12:32):(gmod?8:12));i++){
          const spark=box(sparks,'','✦');
          spark.style.cssText='left:'+((i*37+7)%100)+'%;top:'+((i*47+3)%98)+'%;animation-delay:'+((gmod?lead/1000:0)+(i%9)*.105)+'s';
        }
        const info=box(shot,'sc-info');
        const stars=box(info,'sc-stars');
        for(let j=0;j<star;j++){
          box(stars,'','★').style.animationDelay=(lead+810+j*210)+'ms';
          cue(j===star-1?(star===5?'fever':rare?'tail':'head'):'mid',lead+810+j*210);
        }
        const name=box(info,'sc-name');
        name.textContent='#'+id;
        bestPools.details(id,rec.region).then(meta=>{
          if(!meta||!name.isConnected)return;
          name.textContent='';
          if(meta.prefix)el('small',meta.prefix,name);
          name.append(meta.name||'#'+id);
        });
        box(info,'sc-tag',(item.dup===undefined?'NEW !':'兑换券 +'+item.dup)+(item.up?'　UP':'')+'　/　#'+id);
        cue(rare?'flick':'tap',lead+60);
        syncAuto();
      }
    }
    show={root,timers,urls,next:advanceShow,music:fiveShow.soundtrack()};
    gachaPerfIndex=gachaPerfCount=0;watchGacha(root,2100);
    nextButton.focus({preventScroll:true});
    if(top>=3&&!reduced.matches&&typeof fiveShow!=='undefined')fiveShow.warm(items);
    if(gmod)primaryArt(items[0].id,items[0].star);
    intro();
  }
  function showReceipt(rec){
    const top=Math.max(...rec.items.map(x=>x.star));
    const stage=box(body,'rc-stage star'+top);
    el('b',rec.price?'LIVE　/　招募完成':'EXCHANGE　/　兑换成功',stage);
    const grid=box(stage,'rc-grid'+(rec.items.length===1?' rc-single':''));
    rec.items.forEach(item=>card(grid,item,item.dup===undefined?'NEW':'券 +'+item.dup));
    const total=box(stage,'rc-picks');
    el('div',rec.price?'星石 −'+rec.price+'　·　兑换券 +'+rec.vouchers:'兑换券 '+rec.vouchers,total);
    button(total,'重播演出','rcReplay',()=>playShow(rec,top));
    const actions=box(stage,'rc-actions');
    button(actions,'查看图鉴','rcOwned',()=>openBook('owned'));
    button(actions,'返回卡池','rcAgain',()=>{tab='pool';render()}).className='primary';
    if(!reduced.matches)playShow(rec,top);
    else if(cfg.sfxEnabled&&sounds)sounds.play(top===5?'fever':top===4?'flick':'head',0,cfg.sfx);
  }

  function openBook(kind,page=1,r=data.rules){
    if(pending)return;
    tab='album';book=kind;bdPage=page;
    requestDraw({op:'collection',region:r.region,gacha:r.gacha,current:kind==='current',page,star:bdStar});
  }
  function showAlbum(){
    const a=data.account,r=data.rules;
    const nav=box(body,'rc-picks');
    for(const [key,label] of [['owned','Bestdori 收藏'],['current','本期卡池']]){
      if(key==='current'&&!data.bd)continue;
      button(nav,label,'rcBook_'+key,()=>{bdStar=0;openBook(key)}).classList.toggle('on',book===key);
    }
    const tools=box(body,'rc-picks');
    function select(id,values,value,change){
      const s=el('select','',tools);s.id=id;
      for(const [k,v] of values)el('option',v,s).value=k;
      s.value=value;s.onchange=()=>change(+s.value);
    }
    const page=data.collection||{count:0},max=Math.max(1,Math.ceil(page.count/24));
    el('b',page.count+' 张　·　'+bdPage+' / '+max,tools);
    select('rcBdStar',[[0,'全部星级'],...[5,4,3,2].map(v=>[v,v+'★'])],bdStar,v=>{bdStar=v;openBook(book)});
    button(tools,'上一页','bdPrev',()=>openBook(book,bdPage-1)).disabled=bdPage<=1;
    button(tools,'下一页','bdNext',()=>openBook(book,bdPage+1)).disabled=bdPage>=max;
    el('p',book==='current'?'单卡基础概率已计入 UP 权重，不含保底。'+(r.exchange?'可用 '+r.exchange+' 券自选本期未拥有的五星。':''):
      '跨区服按卡牌 ID 收藏。换池后仍保留已获得的卡片。',body);
    if(!page.count)el('p','暂无符合条件的卡片',body);
    const grid=box(body,'rc-grid rc-album');
    for(const item of Array.isArray(page.items)?page.items:[]){
      const wrap=box(grid,'bd-entry');
      const tile=card(wrap,item,item.n?'×'+item.n:'未获得');
      if(!item.n)tile.classList.add('rc-locked');
      bestPools.describe(el('p','',wrap),item.id,r.region);
      if(book==='current'){
        el('small',Number(item.chance.toPrecision(5))+'%',wrap);
        if(!item.n&&item.star===5&&r.exchange){
          button(tile,'兑换','bdRedeem'+item.id,()=>confirmCost(0,r.exchange,item.id)).disabled=!r.enabled||a.tickets<r.exchange;
        }
      }
    }
  }
  function showHistory(){
    const logs=Array.isArray(data.history)?data.history:[];
    el('p','累计 '+data.account.total+' 抽　·　'+(local?'本地保留最近 100 条':'本服存档')+'　·　五星保底进度　'+streak(),body);
    if(!logs.length)el('p','暂无记录',body);
    for(const rec of logs){
      const row=box(body,'rc-log');
      const head=box(row,'rc-between');
      el('b','#'+rec.rev+'　'+regionName(rec)+(rec.price?' · '+rec.items.length+' 抽':' · 自选兑换'),head);
      el('small',date(rec.time),head);
      const list=box(row,'rc-items');
      for(const item of rec.items){
        const s=item.star;
        el('span',s+'★ #'+item.id+(item.dup===undefined?' ✦':''),list).className='star'+s;
      }
      el('small','星石 −'+rec.price+'　余额 '+rec.balance+'　兑换券 '+(rec.vouchers>=0?'+':'')+rec.vouchers,row);
    }
    const nav=box(body,'rc-picks');
    if(cursors.length>1)button(nav,'更新的记录','rcNewer',()=>{cursors.pop();history()});
    if(data.more&&logs.length)button(nav,'更早的记录','rcOlder',()=>history(logs[logs.length-1].rev));
  }
  function showRules(){
    const configured=data.baseRules||data.rules;
    const can=data.wallet.admin;
    el('p',local?'本地试玩规则，只保存在当前浏览器。':can?'保存后对全服立即生效，保留原有卡册和保底进度。':'本服招募规则，仅服主或超级管理员可修改。',body);
    const form=box(body,'rc-fields');
    // The first entry is the default. Browsing never edits the saved pool or the draft.
    const same=(a,b)=>+a.region===+b.region&&+a.gacha===+b.gacha;
    const pools=[configured,...(configured.pools||[]).filter(p=>!same(p,configured))]
      .map(p=>({region:+p.region,gacha:+p.gacha}));
    const chooser=box(form,'bd-chooser');chooser.hidden=!can;
    const filters=box(chooser,'bd-filters');
    const region=el('select','',filters);region.id='rc_region';region.setAttribute('aria-label','选池区服');
    bestPools.regions.forEach((name,i)=>el('option',name,region).value=i);
    region.value=configured.region;
    const search=el('input','',filters);search.id='bdSearch';search.placeholder='搜索名称或 ID';
    const picker=box(chooser,'bd-picker');
    const select=el('select','',picker);select.id='bdList';select.setAttribute('aria-label','Bestdori 招募目录');
    const add=button(picker,'＋ 添加卡池','bdAdd',()=>{
      if(add.disabled)return;
      pools.push(candidate());renderPools();preview();
    });
    add.className='primary';
    const info=el('p','',chooser);
    const manual=el('details','',chooser);
    el('summary','手动输入 ID',manual);
    const id=el('input','',manual);Object.assign(id,{id:'rc_gacha',type:'number',min:1,max:9999999,placeholder:'卡池 ID'});
    const candidate=()=>({region:+region.value,gacha:id.valueAsNumber});
    let seq=0,nameOf=()=>'';
    function updateAdd(){
      const p=candidate(),exists=pools.some(x=>same(x,p)),full=pools.length>=16;
      add.disabled=!Number.isInteger(p.gacha)||p.gacha<1||p.gacha>9999999||exists||full;
      add.textContent=exists?'已添加':full?'已满 16 池':'＋ 添加卡池';
    }
    function choose(value){
      id.value=value;seq++;updateAdd();
      if(value)inspect();
      else info.textContent='选择卡池后可预览概率。';
    }
    id.oninput=()=>{select.value='';seq++;updateAdd();info.textContent='点击预览核对所选卡池。'};
    region.onchange=()=>choose('');
    async function inspect(){
      const r=candidate(),token=++seq;
      if(!Number.isInteger(r.gacha)||r.gacha<1||r.gacha>9999999){info.textContent='请先选择卡池。';return}
      info.textContent='读取区服数据…';
      try{
        const snap=await bestPools.load(r);
        if(token!==seq)return;
        info.textContent=snap.name+'　·　'+snap.entries.length+' 张　·　二至五星 '+snap.rates.join('% / ')+'%'+
          (snap.entries[0][1]<5?'　·　无五星，保底暂停':'');
      }catch(e){if(token===seq)info.textContent='该区服数据不完整或无法连接，请更换区服或卡池。'}
    }
    button(chooser,'预览该池','bdPreview',inspect);
    const refresh=el('input','',el('label','保存时重新获取本期数据',chooser));refresh.type='checkbox';
    const remaining=el('p','',body);
    const list=box(form,'bd-pools');list.id='rc_pools';list.setAttribute('aria-live','polite');
    const editor=box(form,'rc-template');
    const label=el('label','五星通报模板',editor);
    const template=el('input','',label);
    Object.assign(template,{id:'rc_announceTemplate',maxLength:96,value:configured.announceTemplate||defaultTemplate});
    const tools=box(editor,'rc-tags');
    for(const key of tokens)button(tools,'{'+key+'}',null,()=>{
      template.setRangeText('{'+key+'}',template.selectionStart,template.selectionEnd,'end');
      template.focus();preview();
    });
    button(tools,'恢复默认模板','rcDefaultTemplate',()=>{template.value=defaultTemplate;preview()});
    const sample=el('small','',editor);
    template.oninput=preview;
    function renderPools(){
      list.textContent='';
      el('b','开放卡池　'+pools.length+' / 16'+(can?'　·　保存规则后生效':''),list);
      pools.forEach((p,i)=>{
        const row=box(list,'bd-pool');
        el('span',regionName(p)+'　'+nameOf(p),row);
        if(!i)el('strong','主池',row);
        else if(can)button(row,'设为主池',null,()=>{
          pools.unshift(...pools.splice(i,1));renderPools();preview();
        });
        if(can&&pools.length>1)button(row,'移除',null,()=>{
          pools.splice(i,1);renderPools();preview();
        });
      });
      updateAdd();
    }
    function read(){
      const r={...pools[0],pools,announceTemplate:template.value.trim()};
      for(const k in fields){
        if(k==='region'||k==='gacha')continue;
        const e=$('rc_'+k);
        r[k]=e.type==='number'?e.valueAsNumber:+e.value;
      }
      return r;
    }
    function preview(){
      const r=read(),error=validate(r);
      editor.hidden=!can;
      const example={玩家:'玩家昵称',卡名:'「五星卡名」',卡池:nameOf(r)||regionName(r),区服:bestPools.regions[r.region],数量:1,抽数:10,星石:r.ten};
      sample.textContent=templateError(r.announceTemplate)||('预览（十连出 1 张五星） · '+r.announceTemplate.replace(/\{([^{}]+)\}/g,(_,key)=>example[key]));
      sample.classList.toggle('rc-error',!!templateError(r.announceTemplate));
      const native=r.native;
      for(const k of ['p5','p4','p3'])$('rc_'+k).parentElement.hidden=!!native;
      remaining.textContent=error||(native?'星级概率采用所选区服的卡池数据。':'二星概率自动补足至 100%　·　当前 '+rates(r)[0]/100+'%');
      remaining.classList.toggle('rc-error',!!error);
    }
    for(const [k,[,min,max,label,d]] of Object.entries(fields)){
      if(k==='region'||k==='gacha')continue;
      const row=el('label',label,form);
      const choices=k==='native'?['自定义','按卡池数据']:max===1?['关','开']:null;
      const e=el(choices?'select':'input','',row);
      e.id='rc_'+k;e.disabled=!can;
      if(choices)choices.forEach((name,i)=>el('option',name,e).value=i);
      else Object.assign(e,{type:'number',step:d?.01:1,min,max});
      e.value=configured[k];
      e.oninput=preview;
    }
    form.appendChild(editor);
    renderPools();preview();
    if(can)bestPools.browse({search,select,info,region,choose,ready:lookup=>{nameOf=lookup;renderPools();if(form.isConnected)preview()}});
    el('p','自定义概率最多两位小数。Bestdori 同星级按单卡权重抽取，UP 填 200 即将 UP 卡权重翻倍后重新分配。历史池持续开放到管理员换池。',body);
    el('p','十连前九抽未达标时末抽按达标星级重新分配，权重全零则给最低可用达标星级。无五星池暂停五星保底。',body);
    if(can){
      const actions=box(body,'rc-actions');
      button(actions,'填入默认值','rcReset',()=>{
        const original=data.rules,base=data.baseRules;data.rules=settings();data.baseRules=data.rules;clearGrid();showRules();data.rules=original;data.baseRules=base;
      });
      button(actions,local?'保存本地规则':'保存全服规则','rcSave',()=>{
        const rules=read();
        if(validate(rules)){preview();return}
        requestDraw({op:'save',rules,refresh:refresh.checked});
      }).className='primary';
    }
  }
  function render(){
    clearGrid();note.textContent='';dialog.scrollTop=0;
    const {account,wallet}=data;
    $('rcFunds').textContent=(local?'本地试玩':'本服')+'　★ '+wallet.stars+' 星石　·　'+account.tickets+' 券';
    dialog.querySelectorAll('[data-tab]').forEach(b=>b.classList.toggle('on',b.dataset.tab===tab));
    ({pool:showPool,album:showAlbum,history:showHistory,rules:showRules,result:()=>showReceipt(data.receipt)})[tab]();
  }
  function reply(id,out){
    if(poolViews.has(id))return poolViews.get(id)(out);
    if(!pending||pending.id!==id)return;
    const op=pending.op;
    pending=null;clearTimeout(timer);
    dialog.classList.remove('rc-busy');
    if(out.wallet)energy.update(out.wallet);
    if(dialog.hidden)return;
    if(!out.account){
      note.textContent=errors[out.error]||errors.db;
      clearGrid();
      button(body,'重新查询','rcReload',()=>open('pool'));
      return;
    }
    data=out;
    if(out.receipt)tab='result';
    if(out.error&&tab!=='rules')tab='pool';
    render();
    if(out.error)note.textContent=errors[out.error]||errors.db;
    else if(op==='save')note.textContent=local?'本地规则已保存':'全服规则已保存';
  }
  window.gdreamRecruitReply=(id,raw)=>reply(id,JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(raw),c=>c.charCodeAt(0)))));
  async function requestDraw(req){
    if(pending)return;
    if(data)Object.assign(req,{rev:data.account.rev,version:data.version,gacha:req.gacha??data.rules.gacha,region:req.region??data.rules.region});
    const id=++serial;
    pending={op:req.op,id};
    dialog.classList.add('rc-busy');note.textContent=local?'读取存档…':'等待服务器确认…';
    if(local){
      let result;
      try{
        let snap,loadError;
        if(req.op==='save'||req.op==='view'){
          const saved=JSON.parse(localStorage.getItem(energy.key)||'{}');
          const r=req.rules||settings(saved.drawRules),cached=saved.bestPool;
          if(req.op==='view'){r.gacha=Number(req.gacha||r.gacha);r.region=Number(req.region??r.region)}
          if(req.refresh||!cached||cached.id!==r.gacha||cached.region!==r.region){
            try{snap=await bestPools.load(r,req.refresh)}
            catch(e){
              loadError=e.message==='unsupported'?'unsupported':'network';
              if(req.op==='save')throw Error(loadError);
            }
          }
        }
        result=sandbox(req,snap,loadError);
      }catch(e){result={...data,error:errors[e.message]?e.message:'db'}}
      reply(id,result);
    }else{
      timer=setTimeout(()=>reply(id,{error:'timeout'}),req.op==='save'||req.op==='view'?32000:8000);
      window.gdream.recruit(id,JSON.stringify(req));
    }
  }
  function history(value){
    if(value)cursors.push(value);
    requestDraw({op:'history',before:cursors[cursors.length-1]});
  }
  function open(next){
    if(playing||loading||pending)return;
    closeViewer();stopShow();
    binding=-1;dialog.hidden=false;tab=next;
    $('rcClose').focus();
    clearGrid();$('rcFunds').textContent='';
    requestDraw({op:'view'});
  }
  dialog.querySelectorAll('[data-tab]').forEach(btn=>btn.onclick=()=>{
    if(!data||pending||$('rcConfirm'))return;
    tab=btn.dataset.tab;
    if(tab==='history'){cursors.length=0;history(data.account.rev+1)}
    else if(tab==='album'){bdStar=0;openBook('owned')}
    else requestDraw({op:'view'});
  });
  $('rcClose').onclick=()=>{closeViewer();stopShow();dialog.hidden=true;clearGrid()};
  $('recruit').onclick=()=>open('pool');
  $('openDrawRules').onclick=()=>open('rules');
  window.gdreamRecruitReady=()=>{
    $('recruit').hidden=$('openDrawRules').hidden=false;
  };
  if(local)window.gdreamRecruitReady();
  document.addEventListener('keydown',e=>{
    if(dialog.hidden)return;
    if(show){
      if(e.key==='Escape'){e.preventDefault();if(!e.repeat)stopShow();return}
      if(e.code==='Space'||e.key==='ArrowRight'||(e.key==='Enter'&&document.activeElement===$('rcNext'))){
        e.preventDefault();if(!e.repeat)show.next();return;
      }
      if(e.key!=='Tab')return;
    }else if(!viewer.hidden){
      if(e.key==='Escape'){closeViewer();e.preventDefault();return}
      if(e.key==='ArrowLeft'||e.key==='ArrowRight'){
        const b=e.key==='ArrowLeft'?viewerTabs.firstElementChild:viewerTabs.lastElementChild;
        if(b)b.click();
        e.preventDefault();return;
      }
      if(e.key!=='Tab')return;
      viewer.classList.remove('clean');
    }else if(e.key==='Escape'){
      if($('rcCancel'))$('rcCancel').click();
      else $('rcClose').click();
      e.preventDefault();
    }
    if(e.key==='Tab'){
      const root=show?show.root:!viewer.hidden?viewer:dialog.querySelector('.rc-check:not([hidden])')||dialog;
      const focus=[...root.querySelectorAll('input:enabled,select:enabled,button:enabled,[tabindex="0"]')].filter(e=>e.getClientRects().length);
      const i=focus.indexOf(document.activeElement);
      if(i<0||e.shiftKey&&i===0||!e.shiftKey&&i===focus.length-1){
        e.preventDefault();if(focus.length)focus[e.shiftKey?focus.length-1:0].focus();
      }
    }
  });
})();
