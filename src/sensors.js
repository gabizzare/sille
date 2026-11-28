export function currentPosition() {
  if(!navigator.geolocation) return Promise.reject(new Error('La localisation n’est pas disponible dans ce navigateur.'));
  return new Promise((resolve,reject)=>navigator.geolocation.getCurrentPosition(resolve,()=>reject(new Error('Localisation indisponible ou refusée. Le lieu reste inconnu.')),{enableHighAccuracy:false,timeout:10000,maximumAge:60000}));
}
export function distanceMeters(a,b) {
  const rad=x=>x*Math.PI/180,lat=rad(b.latitude-a.latitude),lon=rad(b.longitude-a.longitude);
  const q=Math.sin(lat/2)**2+Math.cos(rad(a.latitude))*Math.cos(rad(b.latitude))*Math.sin(lon/2)**2;
  return 6371000*2*Math.atan2(Math.sqrt(q),Math.sqrt(1-q));
}
export function recognizePlace(coords,places) {
  const matches=places.filter(p=>coords.accuracy<=p.radius&&distanceMeters(coords,p)<=p.radius).sort((a,b)=>distanceMeters(coords,a)-distanceMeters(coords,b));
  if(matches.length>1&&Math.abs(distanceMeters(coords,matches[0])-distanceMeters(coords,matches[1]))<coords.accuracy) return null;
  return matches[0]?.label??null;
}
// Three seconds of local amplitude analysis. No recorder, audio file, server or calibrated dB.
export async function measureSound() {
  if(!navigator.mediaDevices?.getUserMedia) throw new Error('Le microphone nécessite un navigateur compatible et une connexion HTTPS (ou localhost).');
  let stream,context,interval,timeout,abort;
  try {
    stream=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:false,noiseSuppression:false,autoGainControl:false},video:false});
    if(document.hidden) throw new Error('Gardez BébéSuivi ouvert pendant la mesure.');
    context=new (window.AudioContext||window.webkitAudioContext)(); await context.resume();
    const analyser=context.createAnalyser();analyser.fftSize=2048;
    const source=context.createMediaStreamSource(stream);source.connect(analyser);
    const data=new Float32Array(analyser.fftSize);let sum=0,count=0;
    await new Promise((resolve,reject)=>{
      abort=()=>{if(document.hidden)reject(new Error('Mesure interrompue en arrière-plan.'));};document.addEventListener('visibilitychange',abort);
      interval=setInterval(()=>{analyser.getFloatTimeDomainData(data);sum+=Math.sqrt(data.reduce((n,v)=>n+v*v,0)/data.length);count++;},100);
      timeout=setTimeout(resolve,3000);
    });
    if(count<5)throw new Error('Pas assez de signal pour une mesure. Réessayez en gardant l’application ouverte.');
    const rms=sum/count;
    return {bucket:rms<0.02?'faible':rms<0.1?'moyen':'élevé',measuredAt:Date.now()};
  } finally {
    clearInterval(interval);clearTimeout(timeout);if(abort)document.removeEventListener('visibilitychange',abort);
    stream?.getTracks().forEach(t=>t.stop());await context?.close();
  }
}
