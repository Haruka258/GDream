// DHTML registers the native callback after the document has loaded.
(()=>{
  const pending=new Map();
  let serial=0;
  window.gdreamReceive=(id,chunk,state)=>{
    const item=pending.get(id);
    if(!item)return;
    if(state<0)return item.fail('Bestdori 请求失败 '+(-state));
    try{
      if(chunk){
        const raw=atob(chunk),bytes=new Uint8Array(raw.length);
        for(let i=0;i<raw.length;i++)bytes[i]=raw.charCodeAt(i);
        item.parts.push(bytes);
      }
      if(state===1){
        const response=new Response(new Blob(item.parts));
        clearTimeout(item.timer);pending.delete(id);
        item.resolve(response);
      }
    }catch(e){item.fail('数据解码失败')}
  };
  window.gdreamFetch=path=>new Promise((resolve,reject)=>{
    const id=++serial;
    function fail(message){
      clearTimeout(item.timer);pending.delete(id);reject(Error(message));
    }
    const item={resolve,fail,parts:[],timer:setTimeout(()=>fail('Bestdori 连接超时'),60000)};
    pending.set(id,item);
    function send(attempt){
      if(!pending.has(id))return;
      if(window.gdream&&typeof window.gdream.request==='function'){
        try{window.gdream.request(id,path)}catch(e){fail('GMod 网络接口不可用')}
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
