// Shape a quiet stereo bed from white noise, independent of the remote song URLs.
export function createSpaceAmbience(){
  let context:AudioContext;
  try{context=new AudioContext();}catch{return;}
  const buffer=context.createBuffer(2,context.sampleRate*6,context.sampleRate);
  const left=buffer.getChannelData(0),right=buffer.getChannelData(1);
  for(let i=0;i<left.length;i++){
    const shared=.7*(2*Math.random()-1);
    left[i]=shared+.3*(2*Math.random()-1);
    right[i]=shared+.3*(2*Math.random()-1);
  }

  const source=context.createBufferSource();
  source.buffer=buffer;
  source.loop=true;
  const filter=context.createBiquadFilter();
  filter.type="lowpass";
  filter.frequency.value=1450;
  filter.Q.value=.6;
  const gain=context.createGain();
  gain.gain.value=0;
  source.connect(filter).connect(gain).connect(context.destination);

  let audible=false;
  function setAudible(value:boolean){
    if(audible===value)return;
    audible=value;
    // A shorter release makes room for a song; a slower attack softens pauses.
    gain.gain.setTargetAtTime(value ? .16 : 0,context.currentTime,value ? .36 : .075);
  }
  function resume(){
    if(context.state!=="running" && context.state!=="closed")void context.resume().catch(()=>{});
  }
  // Browsers with autoplay restrictions can unlock audio on the first gesture.
  const gestures=["pointerup","keydown","click"] as const;
  for(const event of gestures)window.addEventListener(event,resume,true);
  source.start();
  setAudible(true);
  if(navigator.userActivation?.hasBeenActive)resume();

  return {setAudible,dispose(){
    for(const event of gestures)window.removeEventListener(event,resume,true);
    source.stop();
    source.disconnect();filter.disconnect();gain.disconnect();
    void context.close().catch(()=>{});
  }};
}
