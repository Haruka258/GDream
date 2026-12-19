"use strict";
// The browser can browse metadata. GMod never accepts a client's pool or rolls.
const bestPools=(()=>{
  const regions=['日服','国际服','台服','国服','韩服'];
  const get=key=>request('/bd/api/'+key+'.json');
  const field=(values,region)=>values&&(values[region]||values[3]||values.find(Boolean));
  const localized=(row,region)=>field(row.gachaName,region)||'Bestdori';
  let metadata;
  function details(id,region){
    if(!metadata)metadata=Promise.all([get('cards/all.3'),get('characters/main.2')]);
    return metadata.then(([cards,characters])=>{
      const card=cards[id];
      if(!card)return;
      const name=field((characters[card.characterId]||{}).characterName,region)||'';
      const prefix=field(card.prefix,region)||'';
      return {name,prefix,attribute:card.attribute};
    }).catch(()=>{metadata=null});
  }
  function describe(node,id,region,short=false){
    node.textContent='#'+id;
    details(id,region).then(info=>{
      if(!info)return;
      const {name,prefix}=info;
      node.textContent=short?(name||'#'+id):[name,prefix].filter(Boolean).join(' · ')||'#'+id;
      node.title='#'+id+'　'+name+'　'+prefix;
    });
  }
  async function browse(elements){
    const {search,select,info,region,choose,ready}=elements;
    info.textContent='读取 Bestdori 招募目录…';
    try{
      const all=await get('gacha/all.3');
      ready(p=>all[p.gacha]?localized(all[p.gacha],p.region):'');
      const update=()=>{
        const index=+region.value,term=search.value.trim().toLowerCase();
        const rows=Object.entries(all).filter(([key,v])=>v.publishedAt[index]&&
          (!term||key.includes(term)||v.gachaName.join(' ').toLowerCase().includes(term)))
          .sort((a,b)=>b[1].publishedAt[index]-a[1].publishedAt[index]);
        select.textContent='';
        el('option',regions[index]+' · '+rows.length+' 个池，选择卡池',select).value='';
        for(const [key,row] of rows.slice(0,120)){
          const day=new Date(+row.publishedAt[index]).toISOString().slice(0,10);
          el('option',day+'　#'+key+'　'+localized(row,index),select).value=key;
        }
        choose('');
        info.textContent=rows.length>120?'显示最近 120 项，可按名称或编号搜索历史招募。':'选择卡池后可预览概率。';
      };
      search.oninput=region.onchange=update;
      select.onchange=()=>choose(select.value);
      update();
    }catch(e){info.textContent='目录不可用，可手动输入卡池 ID。网页版请通过 start.cmd 打开。'}
  }
  async function load(r,refresh=false){
    if(refresh)cache.delete('j/bd/api/gacha/'+r.gacha+'.json');
    const raw=await get('gacha/'+r.gacha);
    const details=raw.details[r.region],tiers=raw.rates[r.region];
    if(!details||!tiers)throw Error('unsupported');
    const entries=[],rates=[],sums=[0,0,0,0];
    for(const [key,c] of Object.entries(details)){
      const s=c.rarityIndex,w=c.weight;
      if(!Number.isInteger(+key)||+key<1||+key>9999999||!Number.isInteger(s)||s<2||s>5||
        !Number.isInteger(w)||w<0||w>1e8)throw Error('unsupported');
      if(w){entries.push([+key,s,w,c.pickup===true?1:0]);sums[s-2]+=w}
    }
    for(let i=0;i<4;i++){
      const row=tiers[i+2]||{rate:0,weightTotal:0};
      if(!Number.isFinite(row.rate)||row.rate<0||row.rate>100||row.weightTotal!==sums[i]||
        row.rate&&!sums[i])throw Error('unsupported');
      rates.push(row.rate);
    }
    if(!entries.length||entries.length>10000||Math.abs(rates.reduce((x,y)=>x+y)-100)>1e-6)throw Error('unsupported');
    entries.sort((a,b)=>b[1]-a[1]||b[3]-a[3]||a[0]-b[0]);
    return {entries,rates,name:localized(raw,r.region),id:r.gacha,region:r.region};
  }
  function build(snap,r,custom){
    if(!snap||snap.id!==r.gacha||snap.region!==r.region)throw Error('unsupported');
    const rates=r.native?snap.rates:custom.map(v=>v/100);
    const entries=snap.entries.map(([id,star,w,up])=>({id,star,up:!!up,weight:w*(up?r.up:100)}));
    const sums=[0,0,0,0];
    for(const c of entries)sums[c.star-2]+=c.weight;
    if(r.floor>entries[0].star||rates.some((v,i)=>v>0&&!sums[i]))throw Error('missing');
    const meta={name:snap.name,rates,up:entries.filter(x=>x.up).length,count:entries.length,five:sums[3]>0};
    function pick(min){
      const sum=rates.slice(min-2).reduce((a,b)=>a+b,0);
      let p=Math.random()*sum;
      let tier=sums.findIndex((w,i)=>w>0&&i>=min-2);
      for(let i=3;i>=min-2;i--)if((p-=rates[i])<0){tier=i;break}
      let target=Math.random()*sums[tier];
      return entries.find(c=>c.star===tier+2&&(target-=c.weight)<0);
    }
    return {entries,meta,pick,sums};
  }
  function collection(cards,pool,req){
    const lookup=new Map(pool?pool.entries.map(c=>[c.id,c]):[]);
    const list=req.current?[...lookup.values()]:Object.entries(cards)
      .map(([k,v])=>({id:+k.slice(1),star:v[0]})).sort((a,b)=>b.id-a.id);
    const filtered=list.filter(c=>!req.star||req.star===c.star);
    const items=filtered.slice((req.page-1)*24,req.page*24).map(({id,star})=>{
      const c=lookup.get(id),n=cards['b'+id];
      return {id,star,n:n?n[1]:0,up:c&&c.up,chance:c&&pool.meta.rates[star-2]*c.weight/pool.sums[star-2]};
    });
    return {items,count:filtered.length};
  }
  return {load,build,collection,regions,describe,browse,details};
})();
