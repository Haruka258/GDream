"use strict";
class StrikeSounds {
  constructor(context){
    this.ctx=context;
    this.output=context.createGain();
    this.output.connect(context.destination);
    this.clips={};
    // Frequency, ring time, noise, level. Render once before the first note.
    const voices={
      empty:[480,.045,.15,.23],tap:[1240,.105,.22,.72],
      head:[940,.15,.18,.68],mid:[1750,.06,.12,.36],
      tail:[1480,.16,.14,.56],flick:[830,.19,.33,.72],
      fever:[660,.54,0,.66]
    };
    for(const [name,[hz,duration,noise,level]] of Object.entries(voices)){
      const sr=context.sampleRate;
      const clip=context.createBuffer(1,Math.ceil(duration*sr),sr);
      const pcm=clip.getChannelData(0);
      let phase=0,prev=0;
      for(let i=0;i<pcm.length;i++){
        const t=i/sr,x=t/duration;
        const pitch=name==='fever'?hz*[1,1.25,1.5,2][Math.min(3,Math.floor(t/.06))]:
          hz*(1+.5*Math.exp(-t*500)+(name==='flick'?2.2*x:0));
        phase+=2*Math.PI*pitch/sr;
        const random=Math.random()*2-1;
        const click=(random-prev)*noise*Math.exp(-t*240);
        const body=.46*Math.sin(phase)+.16*Math.sin(2.03*phase);
        const swish=name==='flick'?random*.28*Math.sin(Math.PI*x)**2:0;
        pcm[i]=level*Math.min(1,i/16)*(click+body*Math.exp(-6*x)+swish);
        prev=random;
      }
      this.clips[name]=clip;
    }
    this.original={...this.clips};
  }
  play(name,grade,volume){
    if(!volume)return;
    const src=this.ctx.createBufferSource(),level=this.ctx.createGain();
    src.buffer=this.clips[name];
    if(src.buffer===this.original[name])src.playbackRate.value=[1,.92,.77,.54][grade];
    level.gain.value=volume/100*[1,.93,.83,.68][grade];
    src.connect(level);level.connect(this.output);
    src.start();
  }
}
