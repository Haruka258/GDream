// DHTML registers the native callback after the document has loaded.
(()=>{
  const pending=new Map();
  let serial=0;
  // DHTML can load mounted images directly. The client resolver, not the
  // page, selects an exact GAME path. Retry once via the old binary transport
  // on hosts that do not expose that asset type to CEF.
  let directFailures=0,materials=0,chunks=0,bytesReceived=0;
  window.gdreamBridgeStats=()=>({pending:pending.size,materials,directFailures,chunks,bytesReceived});
  window.gdreamAsset=(id,path)=>{
    const item=pending.get(id);
    if(!item||!item.direct||item.image)return;
    const image=item.image=new Image();
    function retry(){
      if(!pending.has(id)||!item.direct)return;
      image.onload=image.onerror=null;clearTimeout(item.wait);
      item.direct=false;directFailures++;item.send(0);
    }
    if(!/^materials\/(cards|banners|gdream\/(cards_hd|five))\/[a-z0-9_]+\.(jpg|png|webp)$/.test(path))return retry();
    image.onload=()=>{
      if(!pending.has(id)||!item.direct)return;
      image.onload=image.onerror=null;clearTimeout(item.wait);clearTimeout(item.timer);
      materials++;pending.delete(id);item.resolve(image);
    };
    image.onerror=retry;item.wait=setTimeout(retry,750);
    image.src='asset://garrysmod/'+path;
  };
  window.gdreamReceive=(id,chunk,state)=>{
    const item=pending.get(id);
    if(!item)return;
    if(state<0)return item.fail('Bestdori 请求失败 '+(-state));
    try{
      if(chunk){
        const raw=atob(chunk),bytes=new Uint8Array(raw.length);
        for(let i=0;i<raw.length;i++)bytes[i]=raw.charCodeAt(i);
        item.parts.push(bytes);chunks++;bytesReceived+=bytes.length;
      }
      if(state===1){
        const response=new Response(new Blob(item.parts));
        clearTimeout(item.timer);pending.delete(id);
        item.resolve(response);
      }
    }catch(e){item.fail('数据解码失败')}
  };
  window.gdreamFetch=(path,material=false)=>new Promise((resolve,reject)=>{
    const id=++serial;
    function fail(message){
      clearTimeout(item.wait);clearTimeout(item.timer);pending.delete(id);reject(Error(message));
    }
    const item={resolve,fail,send,parts:[],direct:material===true&&directFailures<2,
      timer:setTimeout(()=>fail('Bestdori 连接超时'),60000)};
    pending.set(id,item);
    function send(attempt){
      if(!pending.has(id))return;
      if(window.gdream&&typeof window.gdream.request==='function'){
        try{window.gdream.request(id,path,item.direct)}catch(e){fail('GMod 网络接口不可用')}
      }else if(attempt<200)setTimeout(()=>send(attempt+1),50);
      else fail('GMod 网络接口未就绪');
    }
    send(0);
  });
})();
// GMod's embedded browser does not reliably deliver Space and symbol keys to
// DOM keydown/keyup. Client Lua polls those keys and replays them with the DOM
// codes the page listens for.
window.gdreamKey=(code,down,shift)=>{
  if(typeof code!=='string'||!code)return;
  document.dispatchEvent(new KeyboardEvent(down?'keydown':'keyup',{
    code,key:'',bubbles:true,cancelable:true,shiftKey:!!shift
  }));
};
