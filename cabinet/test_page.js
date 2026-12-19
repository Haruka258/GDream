// Reassemble the AddCSLuaFile payloads for the test browser.
module.exports=()=>['offline','offline_tail','recruit_page','recruit_logic','recruit_five'].map(name=>require('fs')
  .readFileSync('gdream_arcade/lua/gdream/'+name+'.lua','utf8')
  .split('[===[')[1].split(']===]')[0]).join('');

// Isolate gameplay tests from external HTTP and codec availability.
module.exports.loadTrack=async(page,{mockDecode=true}={})=>{
  await page.evaluate(async mockDecode=>{
    const transport=async path=>{
      if(path.endsWith('bands/all.1.json'))return Response.json({});
      if(path.endsWith('songs/all.5.json'))return Response.json({1:{
        musicTitle:['Test'],bandId:1,jacketImage:[],publishedAt:[0],
        difficulty:Array.from({length:5},()=>({playLevel:1}))
      }});
      if(path.includes('/charts/1/'))return Response.json([{type:'BPM',beat:0,bpm:120},
        ...Array.from({length:112},(_,i)=>({type:'Single',lane:i%7,beat:2+i/2}))]);
      throw Error(path);
    };
    if(window.gdreamFetch)window.gdreamFetch=transport;
    else window.fetch=transport;
    if(mockDecode)decodeSong=async()=>{await enableAudio();return ctx.createBuffer(1,ctx.sampleRate*35,ctx.sampleRate)};
    await catalog();
  },mockDecode);
  await page.waitForFunction(()=>song&&song.id===1&&chart&&chart.notes.length===112);
};
