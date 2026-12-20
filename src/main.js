import {FaceLandmarker, PoseLandmarker, FilesetResolver} from './vendor/vision_bundle.mjs';
import {settings} from './settings.js';
import {audio, play, speak, SOUNDS} from './audio.js';
{
const $=id=>document.getElementById(id);
const vid=$('vid'),ov=$('ov'),octx=ov.getContext('2d'),msg=$('msg'),stage=$('stage');
const L_EYE=[33,160,158,133,153,144],R_EYE=[362,385,387,263,373,380];
const SENS=[{closed:.38,perclos:.2,yaw:38,down:30,drop:.62,ny:.4},{closed:.45,perclos:.15,yaw:30,down:25,drop:.7,ny:.3},{closed:.52,perclos:.1,yaw:24,down:20,drop:.78,ny:.22}];
let pl=null,lastPose=0,lastPoseTs=0,lastDet=0,wl=null,fl=null,stream=null,src=null,running=false,lastVT=-1,lastTs=0,ack=false,lastBeep=0;
let S;
function reset(){S={cal:[],base:null,hist:[],closedSince:null,blinkStart:null,blinks:[],yawnSince:null,yawns:[],downSince:null,nods:[],awaySince:null,noFaceSince:null,lastFace:0,poseCal:[],pose:null,headDownSince:null,dropBeforeLoss:false,status:'',lastLog:{},jaw:0}}
reset();

function setMsg(t,s){msg.replaceChildren();if(t){const b=document.createElement('b');b.textContent=t;msg.append(b);if(s){const p=document.createElement('span');p.textContent=s;msg.append(p)}}msg.style.display=t?'flex':'none'}
const IDLE=()=>setMsg('Camera đang tắt','Nhấn Bật camera bên dưới để bắt đầu giám sát, hoặc mở một tệp video quay tài xế.');
function now(){return src==='file'?vid.currentTime*1000:performance.now()}
function clock(){const d=new Date();return d.toTimeString().slice(0,8)}

async function init(){
  try{
    const fs=await FilesetResolver.forVisionTasks(new URL('./vendor/wasm',location.href).href.replace(/\/$/,''));
    const b64=(await import(/* @vite-ignore */ new URL('models/face_landmarker.js',document.baseURI).href)).default,bin=atob(b64),buf=new Uint8Array(bin.length);for(let i=0;i<bin.length;i++)buf[i]=bin.charCodeAt(i);
    const opts=d=>({baseOptions:{modelAssetBuffer:buf,delegate:d},runningMode:'VIDEO',numFaces:1,outputFaceBlendshapes:true,outputFacialTransformationMatrixes:true});
    try{fl=await FaceLandmarker.createFromOptions(fs,opts('GPU'))}catch(e){fl=await FaceLandmarker.createFromOptions(fs,opts('CPU'))}
    try{const pb64=(await import(/* @vite-ignore */ new URL('models/pose_landmarker_lite.js',document.baseURI).href)).default,pbin=atob(pb64),pbuf=new Uint8Array(pbin.length);for(let i=0;i<pbin.length;i++)pbuf[i]=pbin.charCodeAt(i);
      const popts=d=>({baseOptions:{modelAssetBuffer:pbuf,delegate:d},runningMode:'VIDEO',numPoses:1});
      try{pl=await PoseLandmarker.createFromOptions(fs,popts('GPU'))}catch(e){pl=await PoseLandmarker.createFromOptions(fs,popts('CPU'))}}catch(e){console.warn('Không tải được mô hình tư thế',e)}
    IDLE();
    $('bCam').disabled=false;$('fVid').disabled=false;
  }catch(e){setMsg('Không tải được mô hình: '+e.message);console.error(e)}
}

const STATE_SOUND={'NGỦ GẬT!':'microsleep','Buồn ngủ':'drowsy','Mất tập trung':'distracted','Không thấy tài xế':'noface','Nghi suy giảm':'impaired','Mất camera':'camlost'};
let lastPlay={},lastSay={},camTimer=null;
function alertTick(key){const S_=SOUNDS[key],n=performance.now();if(!S_||ack)return;
  if(!lastPlay[key]||n-lastPlay[key]>=S_.every){play(key);lastPlay[key]=n}
  if(S_.say&&(!lastSay[key]||n-lastSay[key]>=S_.sayEvery)){lastSay[key]=n;speak(S_.say,true)}}
function beep(){play('event')}

async function startCam(){
  audio();stop();
  try{
    stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:'user',width:{ideal:640},height:{ideal:480}},audio:false});
  }catch(e){setMsg('Không mở được camera ('+e.name+'). Nếu đang xem trong khung Claude, trình duyệt chặn camera: hãy dùng "Mở tệp video" hoặc chạy bản cục bộ.');return}
  src='camera';vid.srcObject=stream;vid.loop=false;await vid.play();begin();
}
function startFile(f){
  if(!f)return;audio();stop();src='file';vid.srcObject=null;vid.src=URL.createObjectURL(f);vid.loop=false;
  vid.onloadeddata=()=>{vid.play();begin()};
}
function begin(){endDemo();reset();running=true;lockWake();if(stream)stream.getVideoTracks()[0].onended=()=>{log('bad','Camera bị ngắt. Kiểm tra lại thiết bị.');setState('bad','Mất camera','Camera bị ngắt hoặc bị ứng dụng khác chiếm.');ack=false;lastPlay={};lastSay={};stage.classList.add('alarm');clearInterval(camTimer);camTimer=setInterval(()=>alertTick('camlost'),500)};lastVT=-1;setMsg('');applyMirror();['bStop','bCal','bAck','bDrive'].forEach(i=>$(i).disabled=false);log('info','Bắt đầu phân tích ('+(src==='camera'?'camera':'tệp video')+'). Đang hiệu chuẩn…');loop()}
function stop(){running=false;clearInterval(camTimer);unlockWake();exitDrive();$('bDrive').disabled=true;if(stream){stream.getTracks().forEach(t=>t.stop());stream=null}if(vid.src&&vid.src.startsWith('blob:'))URL.revokeObjectURL(vid.src);vid.removeAttribute('src');vid.srcObject=null;vid.load();stage.classList.remove('alarm');octx.clearRect(0,0,ov.width,ov.height);$('bStop').disabled=true;$('bCal').disabled=true;$('bAck').disabled=true;if(src)setState('','Đã dừng','Chọn camera hoặc tệp video để chạy lại.');src=null;if(!$('bCam').disabled)IDLE()}
function applyMirror(){const m=src==='camera'&&settings.mir;vid.classList.toggle('mirror',m);ov.classList.toggle('mirror',m)}

function loop(){
  if(!running)return;
  const pn=performance.now();
  if(vid.readyState>=2&&vid.currentTime!==lastVT&&!vid.paused&&(src==='file'||pn-lastDet>=1000/+settings.fps-4)){
    lastVT=vid.currentTime;lastDet=pn;
    let ts=performance.now();if(ts<=lastTs)ts=lastTs+1;lastTs=ts;
    let r=null;try{r=fl.detectForVideo(vid,ts)}catch(e){console.error(e)}
    if(r){const noFace=!(r.faceLandmarks&&r.faceLandmarks[0]);
      if(pl&&(noFace||pn-lastPose>300)){lastPose=pn;let pts=ts;if(pts<=lastPoseTs)pts=lastPoseTs+1;lastPoseTs=pts;try{S.pose=poseInfo(pl.detectForVideo(vid,pts),now())}catch(e){console.error(e)}}
      analyze(r,now())}
  }
  if(src==='file'&&vid.ended){running=false;log('info','Hết video.');stage.classList.remove('alarm');return}
  vid.requestVideoFrameCallback?vid.requestVideoFrameCallback(loop):requestAnimationFrame(loop);
}
vid.addEventListener('seeked',()=>{if(src==='file'){const b=S.base;reset();S.base=b}});

const d2=(a,b,w,h)=>Math.hypot((a.x-b.x)*w,(a.y-b.y)*h);
function ear(lm,ix,w,h){const p=ix.map(i=>lm[i]);return(d2(p[1],p[5],w,h)+d2(p[2],p[4],w,h))/(2*d2(p[0],p[3],w,h))}
function pose(m){const R=(r,c)=>m[c*4+r],D=180/Math.PI;return{pitch:Math.asin(Math.max(-1,Math.min(1,R(1,2))))*D,yaw:Math.asin(Math.max(-1,Math.min(1,R(0,2))))*D,roll:Math.atan2(R(1,0),R(1,1))*D}}
const med=a=>{const s=[...a].sort((x,y)=>x-y);return s.length?s[s.length>>1]:0};
const sd=a=>{if(a.length<2)return 0;const m=a.reduce((x,y)=>x+y,0)/a.length;return Math.sqrt(a.reduce((x,y)=>x+(y-m)**2,0)/a.length)};

function poseInfo(res,t){
  const L=res&&res.landmarks&&res.landmarks[0];if(!L)return{t,person:false};
  const a=L[11],b=L[12];const vis=q=>q.visibility??1;
  if(vis(a)<.5||vis(b)<.5)return{t,person:false};
  const w=vid.videoWidth,h=vid.videoHeight,sw=Math.hypot((a.x-b.x)*w,(a.y-b.y)*h)||1,shY=(a.y+b.y)/2*h;
  const head=[0,2,5,7,8].map(i=>L[i]),hy=head.reduce((s,q)=>s+q.y,0)/head.length*h,hx=head.reduce((s,q)=>s+q.x,0)/head.length*w;
  return{t,person:true,ratio:(shY-hy)/sw,hx,hy,a:{x:a.x*w,y:a.y*h},b:{x:b.x*w,y:b.y*h}};
}
function preLossDrop(t,cfg){
  const win=S.hist.filter(x=>t-x.t<=1500);if(win.length<3)return false;
  const maxDown=Math.max(...win.map(x=>x.down)),nyGain=win[win.length-1].ny-Math.min(...win.map(x=>x.ny));
  return maxDown>cfg.down*.6||nyGain>cfg.ny||(closedFrac(t,1500)>.5&&(maxDown>cfg.down*.3||nyGain>cfg.ny*.5));
}
function drawPose(P,w,h,down){if(!P.person)return;const c=octx;c.strokeStyle=down?'#e4002b':'#ffc23d';c.fillStyle=c.strokeStyle;c.lineWidth=Math.max(3,w/200);
  c.beginPath();c.moveTo(P.a.x,P.a.y);c.lineTo(P.b.x,P.b.y);c.stroke();const mx=(P.a.x+P.b.x)/2,my=(P.a.y+P.b.y)/2;c.beginPath();c.moveTo(mx,my);c.lineTo(P.hx,P.hy);c.stroke();c.beginPath();c.arc(P.hx,P.hy,Math.max(6,w/60),0,7);c.fill()}
function analyze(r,t){
  const w=vid.videoWidth,h=vid.videoHeight,cfg=SENS[+settings.sens];
  if(ov.width!==w||ov.height!==h){ov.width=w;ov.height=h}
  octx.clearRect(0,0,w,h);
  const lm=r.faceLandmarks&&r.faceLandmarks[0];
  if(!lm){
    if(S.noFaceSince===null){S.noFaceSince=t;S.dropBeforeLoss=S.base?preLossDrop(t,cfg):false}
    S.closedSince=null;S.downSince=null;S.awaySince=null;
    const lost=t-S.noFaceSince,P=S.pose&&t-S.pose.t<1000?S.pose:null;
    const ratio=P&&P.person&&S.base&&S.base.pr?P.ratio/S.base.pr:null;
    const headDown=ratio!==null&&ratio<cfg.drop,headUp=ratio!==null&&!headDown;
    if(headDown){if(S.headDownSince===null)S.headDownSince=t}else S.headDownSince=null;
    if(P)drawPose(P,w,h,headDown);
    if(!S.base){if(lost>3000)decide(t,{noFace:true,cfg});return}
    S.faceBack=null;
    if(headDown&&t-S.headDownSince>=700)S.latch='Đầu gục xuống gần vai, không thấy mặt.';
    else if(!S.latch&&S.dropBeforeLoss&&lost>=800&&(pl?(ratio!==null&&ratio<.9):true))S.latch='Đầu cúi dần rồi mất mặt.';
    if(S.latch)decide(t,{headDrop:true,cfg,why:S.latch,ratio});
    else if(headUp&&lost>3000)decide(t,{faceAway:true,cfg,lost,ratio});
    else if(lost>3000)decide(t,{noFace:true,cfg});
    return;
  }
  if(S.latch){if(S.faceBack==null)S.faceBack=t;if(t-S.faceBack<700){decide(t,{headDrop:true,cfg,why:S.latch});return}S.latch=null;S.faceBack=null}
  S.noFaceSince=null;S.headDownSince=null;S.dropBeforeLoss=false;
  const e=(ear(lm,L_EYE,w,h)+ear(lm,R_EYE,w,h))/2;
  const bs={};(r.faceBlendshapes?.[0]?.categories||[]).forEach(c=>bs[c.categoryName]=c.score);
  const jaw=bs.jawOpen??0,blinkBS=((bs.eyeBlinkLeft??0)+(bs.eyeBlinkRight??0))/2;
  const p=r.facialTransformationMatrixes?.[0]?pose(r.facialTransformationMatrixes[0].data):{pitch:0,yaw:0,roll:0};
  const fh=d2(lm[10],lm[152],w,h)||1,ny=lm[1].y*h/fh;
  if(S.pose&&S.pose.person&&t-S.pose.t<400&&blinkBS<.4&&(!S.base||Math.abs(p.pitch-S.base.pitch)<8)&&S.poseCal.length<200){S.poseCal.push(S.pose.ratio);if(S.base&&!S.base.pr&&S.poseCal.length>=8)S.base.pr=med(S.poseCal)}
  if(!S.base){
    if(!S.calT0)S.calT0=t;if(blinkBS<.4&&jaw<.3)S.cal.push({e,pitch:p.pitch,yaw:p.yaw,ny});
    const calP=Math.min(S.cal.length/20,(t-S.calT0)/3000,1);setState('','Hiệu chuẩn','Nhìn thẳng về phía trước ('+Math.round(calP*100)+'%)');
    if(calP>=1){S.base={e:med(S.cal.map(c=>c.e)),pitch:med(S.cal.map(c=>c.pitch)),yaw:med(S.cal.map(c=>c.yaw)),ny:med(S.cal.map(c=>c.ny)),pr:S.poseCal.length>=8?med(S.poseCal):null};log('info','Hiệu chuẩn xong. Độ mở mắt chuẩn '+S.base.e.toFixed(3)+(S.base.pr?', đã ghi nhận tư thế đầu–vai.':', chưa thấy vai (đặt camera thấy cả vai để phát hiện gục đầu).'))}
    draw(lm,w,h,p,false);return;
  }
  const open=Math.max(0,Math.min(1.3,e/S.base.e));
  const closed=open<cfg.closed||blinkBS>.75;
  const dYaw=p.yaw-S.base.yaw,down=-(p.pitch-S.base.pitch);
  S.hist.push({t,open,closed,jaw,yaw:dYaw,roll:p.roll,down,ny:ny-S.base.ny});
  while(S.hist.length&&t-S.hist[0].t>60000)S.hist.shift();
  // blinks / microsleep
  if(closed){if(S.closedSince===null)S.closedSince=t}
  else if(S.closedSince!==null){const dur=t-S.closedSince;if(dur>=60&&dur<1000)S.blinks.push({t,dur});S.closedSince=null}
  S.blinks=S.blinks.filter(b=>t-b.t<60000);
  // yawns
  if(jaw>.55){if(S.yawnSince===null)S.yawnSince=t}
  else{if(S.yawnSince!==null&&t-S.yawnSince>1200){S.yawns.push(t);beep();log('warn','Ngáp ('+((t-S.yawnSince)/1000).toFixed(1)+' giây).')}S.yawnSince=null}
  S.yawns=S.yawns.filter(x=>t-x<300000);
  // head drop (nod)
  if(down>cfg.down){if(S.downSince===null)S.downSince=t}
  else{if(S.downSince!==null&&t-S.downSince>400&&t-S.downSince<3000&&closedFrac(t,1500)>.3){S.nods.push(t);beep();log('warn','Gật đầu kèm mắt nhắm (dấu hiệu ngủ gật).')}S.downSince=null}
  S.nods=S.nods.filter(x=>t-x<300000);
  // looking away
  const away=Math.abs(dYaw)>cfg.yaw||down>cfg.down;
  if(away){if(S.awaySince===null)S.awaySince=t}else S.awaySince=null;
  decide(t,{open,dYaw,down,cfg});
  draw(lm,w,h,p,closed);
}
function closedFrac(t,win){const a=S.hist.filter(x=>t-x.t<=win);return a.length?a.filter(x=>x.closed).length/a.length:0}

function decide(t,o){
  let st,cls,sub,alarm=false;
  const span=S.hist.length?t-S.hist[0].t:0;
  const perclos=closedFrac(t,60000);
  const recent=S.hist.filter(x=>t-x.t<20000);
  const sway=sd(recent.map(x=>x.yaw))+sd(recent.map(x=>x.roll));
  const longBlinks=S.blinks.length?S.blinks.filter(b=>b.dur>300).length/S.blinks.length:0;
  const droop=1-med(S.hist.filter(x=>!x.closed).map(x=>x.open));
  const imp=span<15000?0:Math.round(Math.min(100,Math.max(0,(droop-.1)/.25)*40+Math.min(1,longBlinks/.5)*30+Math.max(0,Math.min(1,(sway-4)/8))*30));
  const closedFor=S.closedSince!==null?t-S.closedSince:0,downFor=S.downSince!==null?t-S.downSince:0,awayFor=S.awaySince!==null?t-S.awaySince:0;
  const micro=+settings.micro;
  if(o.headDrop){st='NGỦ GẬT!';cls='bad';sub=o.why+' Dừng xe ngay!';alarm=true;if(S.status!=='NGỦ GẬT!'){S.nods.push(t)}}
  else if(o.faceAway){st='Mất tập trung';cls='warn';sub='Vẫn thấy tài xế nhưng không thấy mặt '+(o.lost/1000).toFixed(1)+' giây (quay đi hoặc che mặt).'}
  else if(o.noFace){st='Không thấy tài xế';cls='warn';sub='Không nhận ra khuôn mặt và cơ thể hơn 3 giây.'}
  else if(closedFor>=micro||(downFor>1000&&closedFrac(t,1000)>.5)){st='NGỦ GẬT!';cls='bad';sub='Mắt nhắm '+(closedFor/1000).toFixed(1)+' giây. Dừng xe nghỉ ngay.';alarm=true}
  else if((span>=20000&&perclos>=o.cfg.perclos)||S.yawns.length>=3||S.nods.length>=2){st='Buồn ngủ';cls='warn';sub='Nên dừng xe nghỉ ngơi 15–20 phút.'}
  else if(awayFor>2500){st='Mất tập trung';cls='warn';sub='Nhìn ra khỏi đường '+(awayFor/1000).toFixed(1)+' giây.'}
  else if(imp>=60){st='Nghi suy giảm';cls='warn';sub='Mí mắt sụp, chớp chậm, đầu lắc lư. Kiểm tra lại tình trạng tài xế.'}
  else{st='Tỉnh táo';cls='ok';sub='Không phát hiện dấu hiệu bất thường.'}
  if(st!==S.status){
    if(st!=='Tỉnh táo'||S.status)log(cls==='ok'?'info':cls,st+': '+sub);
    S.status=st;ack=false;lastPlay={};lastSay={};
    if(cls==='ok')try{speechSynthesis.cancel()}catch(e){}
  }
  if(STATE_SOUND[st])alertTick(STATE_SOUND[st]);
  stage.classList.toggle('alarm',alarm&&!ack);
  setState(cls,st,sub);
  meter('Per',span<20000?0:perclos/0.3,span<20000?'đang thu thập':(perclos*100).toFixed(0)+'%',span<20000?'':perclos>=o.cfg.perclos?'bad':perclos>=o.cfg.perclos*.6?'warn':'');
  if(o.open!==undefined){meter('Eye',o.open,Math.round(o.open*100)+'%',o.open<o.cfg.closed?'bad':o.open<.75?'warn':'');
    const pz=Math.max(Math.abs(o.dYaw)/o.cfg.yaw,Math.max(0,o.down)/o.cfg.down);meter('Pose',pz,'ngang '+Math.round(o.dYaw)+'°, cúi '+Math.round(o.down)+'°',pz>=1?'warn':'')}
  meter('Imp',imp/100,span<15000?'đang thu thập':imp+'/100',imp>=60?'warn':'');
  $('nBlink').textContent=span>10000?Math.round(S.blinks.length*60000/Math.min(60000,span)):'–';
  $('nYawn').textContent=S.yawns.length;$('nNod').textContent=S.nods.length;
}
function setState(cls,t,s){const e=$('state');e.className='state '+cls;$('stTxt').textContent=t;$('stSub').textContent=s;$('hud').className=cls;$('hTxt').textContent=t;$('hSub').textContent=s;$('hPc').textContent='PERCLOS '+$('vPer').textContent}
function meter(k,f,txt,c){const i=$('m'+k);i.style.width=Math.max(0,Math.min(1,f))*100+'%';i.className=c;$('v'+k).textContent=txt}
// Minh hoạ trạng thái: xem giao diện cảnh báo khi chưa bật camera (chỉ hình, không phát âm thanh)
const DEMO={
  ok:['ok','Tỉnh táo','Không phát hiện dấu hiệu bất thường.',[.04,.96,.1,.1],['4%','96%','ngang 3°, cúi 2°','10/100']],
  drowsy:['warn','Buồn ngủ','Nên dừng xe nghỉ ngơi 15–20 phút.',[.55,.7,.3,.3],['17%','70%','ngang 8°, cúi 6°','30/100']],
  micro:['bad','NGỦ GẬT!','Mắt nhắm 1,6 giây. Dừng xe nghỉ ngay.',[.9,.12,.4,.5],['27%','12%','ngang 5°, cúi 20°','50/100']],
  away:['warn','Mất tập trung','Nhìn ra khỏi đường 3,1 giây.',[.1,.9,1,.2],['3%','90%','ngang 34°, cúi 4°','12/100']]
};
let demoT=null,demoOn=false;
function endDemo(){if(!demoOn)return;demoOn=false;clearTimeout(demoT);if(running)return;stage.classList.remove('alarm');setState('','Chưa chạy','Bật camera để bắt đầu giám sát.');['Per','Eye','Pose','Imp'].forEach(k=>meter(k,0,'–',''))}
function demo(k){if(running)return;const d=DEMO[k];clearTimeout(demoT);demoOn=true;
  setState(d[0],d[1],d[2]);stage.classList.toggle('alarm',d[0]==='bad');
  [['Per',d[3][0]/.3*.3,d[4][0],'warn'],['Eye',d[3][1],d[4][1],'warn'],['Pose',d[3][2],d[4][2],'warn'],['Imp',d[3][3],d[4][3],'']].forEach(([m,f,t,c],i)=>meter(m,f,t,d[0]==='ok'?'':d[0]==='bad'&&i<2?'bad':c));
  demoT=setTimeout(endDemo,8000)}
document.querySelectorAll('[data-demo]').forEach(b=>b.onclick=()=>demo(b.dataset.demo));

function draw(lm,w,h,p,closed){
  const c=octx,col=closed?'#e4002b':'#2fd1b0';
  c.lineWidth=Math.max(2,w/400);
  for(const ix of [L_EYE,R_EYE,[61,81,13,311,291,402,14,178]]){c.beginPath();ix.forEach((i,k)=>{const x=lm[i].x*w,y=lm[i].y*h;k?c.lineTo(x,y):c.moveTo(x,y)});c.closePath();c.strokeStyle=ix.length===8?'#7aa7ff':col;c.stroke()}
  c.fillStyle='rgba(255,255,255,.55)';for(let i=0;i<lm.length;i+=6){c.fillRect(lm[i].x*w-1,lm[i].y*h-1,2,2)}
  const n=lm[1],L=w/6,D=Math.PI/180;
  c.beginPath();c.moveTo(n.x*w,n.y*h);c.lineTo(n.x*w+Math.sin(p.yaw*D)*L,n.y*h-Math.sin(p.pitch*D)*L);c.strokeStyle='#ffc23d';c.lineWidth=Math.max(3,w/250);c.stroke();
}

function log(cls,text){
  const ul=$('log');const e=ul.querySelector('.empty');if(e)e.remove();
  const key=cls+text.split(':')[0];const n=performance.now();if(S.lastLog[key]&&n-S.lastLog[key]<1500)return;S.lastLog[key]=n;
  const li=document.createElement('li');const tm=document.createElement('time');tm.textContent=src==='file'?fmt(vid.currentTime):clock();
  const sp=document.createElement('span');sp.className=cls;sp.textContent=text;li.append(tm,sp);ul.prepend(li);
  while(ul.children.length>200)ul.lastChild.remove();
}
const fmt=s=>{s=Math.floor(s);return'video '+String(Math.floor(s/60)).padStart(2,'0')+':'+String(s%60).padStart(2,'0')};

async function lockWake(){try{if('wakeLock' in navigator&&!wl){wl=await navigator.wakeLock.request('screen');wl.addEventListener('release',()=>wl=null)}}catch(e){}}
function unlockWake(){try{wl&&wl.release()}catch(e){}wl=null}
function enterDrive(){audio();document.body.classList.add('drive');const el=document.documentElement;try{const r=el.requestFullscreen?el.requestFullscreen({navigationUI:'hide'}):el.webkitRequestFullscreen&&el.webkitRequestFullscreen();r&&r.catch&&r.catch(()=>{})}catch(e){}lockWake()}
function exitDrive(){document.body.classList.remove('drive');try{if(document.fullscreenElement)document.exitFullscreen().catch(()=>{})}catch(e){}}
document.addEventListener('visibilitychange',()=>{if(!running||src!=='camera')return;if(document.hidden)log('bad','Ứng dụng bị ẩn: tạm ngừng giám sát.');else{log('info','Tiếp tục giám sát.');lockWake();if(vid.paused)vid.play().catch(()=>{})}});
const hro=new ResizeObserver(()=>document.body.style.setProperty('--hudh',$('hud').offsetHeight+'px'));hro.observe($('hud'));
$('bDrive').onclick=enterDrive;$('hExit').onclick=exitDrive;$('hAck').onclick=()=>$('bAck').click();
// --- Cài đặt PWA ---
const standalone=matchMedia('(display-mode: standalone)').matches||matchMedia('(display-mode: fullscreen)').matches||navigator.standalone===true;
const isIOS=/iPad|iPhone|iPod/.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
const secure=location.protocol==='https:'||location.hostname==='localhost';
const guides={
  ios:'<ol><li>Mở trang này bằng <b>Safari</b>.</li><li>Bấm nút <b>Chia sẻ</b> (hình vuông có mũi tên lên).</li><li>Chọn <b>Thêm vào MH chính</b> (Add to Home Screen), rồi bấm <b>Thêm</b>.</li><li>Mở ứng dụng từ biểu tượng mới trên màn hình chính.</li></ol>',
  other:'<ol><li>Mở trang bằng <b>Chrome</b> hoặc <b>Edge</b>.</li><li>Bấm menu <b>⋮</b> ở góc trên.</li><li>Chọn <b>Cài đặt ứng dụng</b> hoặc <b>Thêm vào màn hình chính</b>.</li></ol>',
  insecure:'<p>Trang này đang được mở trong khung xem trước nên không cài được. Hãy mở bản đã đưa lên Netlify (địa chỉ <b>https://…netlify.app</b>) trên điện thoại rồi bấm lại nút này.</p>'};
function showGuide(k){$('iosBody').innerHTML=guides[k];$('iosBox').classList.add('on');$('iosOk').focus()}
$('iosOk').onclick=()=>$('iosBox').classList.remove('on');
$('iosBox').onclick=e=>{if(e.target.id==='iosBox')$('iosBox').classList.remove('on')};
let toastTimer=null;
function toast(text,btn,onBtn,ms){clearTimeout(toastTimer);$('toastT').textContent=text;const b=$('toastB');b.hidden=!btn;if(btn){b.textContent=btn;b.onclick=()=>{hideToast();onBtn()}}$('toast').classList.add('on');if(ms)toastTimer=setTimeout(hideToast,ms)}
function hideToast(){$('toast').classList.remove('on')}
$('toastX').onclick=hideToast;
const inFrame=(()=>{try{return window.self!==window.top}catch(x){return true}})();
function showInstall(){if(!standalone)$('bInstall').hidden=false}
if(window.__bip)showInstall();
document.addEventListener('bip',showInstall);
if(isIOS&&!standalone)showInstall();
$('bInstall').onclick=async()=>{
  if(window.__bip){const e=window.__bip;window.__bip=null;e.prompt();try{const c=await e.userChoice;if(c.outcome==='accepted')$('bInstall').hidden=true}catch(x){}return}
  showGuide(!secure||inFrame?'insecure':isIOS?'ios':'other');
};
addEventListener('appinstalled',()=>{$('bInstall').hidden=true;window.__bip=null;toast('Đã cài ứng dụng. Mở từ biểu tượng "Giám sát TX".',null,null,6000)});
// Service worker kiểu Squoosh: báo khi sẵn sàng offline và khi có bản cập nhật
async function setupSW(){
  const st=$('offState');
  if(import.meta.env.DEV){st.textContent='';return} // không đăng ký service worker khi chạy dev
  if(!('serviceWorker' in navigator)||!secure||inFrame){st.textContent=inFrame?'Bản xem trước: mở bản HTTPS để cài và dùng không cần mạng.':'';return}
  const hadController=!!navigator.serviceWorker.controller;let reloading=false;
  let updating=false;navigator.serviceWorker.addEventListener('controllerchange',()=>{if(!updating||reloading)return;reloading=true;location.reload()});
  navigator.serviceWorker.addEventListener('message',e=>{const d=e.data||{};if(d.type==='status'){const ok=d.cached>=d.total;st.textContent='v'+d.version+(ok?' · chạy được khi không có mạng':' · đang tải dữ liệu offline ('+d.cached+'/'+d.total+')');st.className=ok?'ok':''}});
  const ask=()=>navigator.serviceWorker.controller&&navigator.serviceWorker.controller.postMessage('status');
  let reg;try{reg=await navigator.serviceWorker.register('sw.js')}catch(e){st.textContent='Không bật được chế độ offline.';return}
  const offerUpdate=w=>toast('Đã có phiên bản mới của ứng dụng.','Cập nhật',()=>{if(running){toast('Đang giám sát. Bấm Dừng rồi cập nhật sau.',null,null,5000);setTimeout(()=>offerUpdate(w),60000);return}updating=true;w.postMessage('skip-waiting')});
  if(reg.waiting&&hadController)offerUpdate(reg.waiting);
  reg.addEventListener('updatefound',()=>{const w=reg.installing;if(!w)return;const isUpdate=!!navigator.serviceWorker.controller;w.addEventListener('statechange',()=>{
    if(w.state==='installed'&&isUpdate)offerUpdate(w);
    if(w.state==='activated'&&!isUpdate){toast('Ứng dụng đã sẵn sàng dùng khi không có mạng.',null,null,5000);setTimeout(ask,300)}
  })});
  await navigator.serviceWorker.ready;setTimeout(ask,300);
  navigator.serviceWorker.addEventListener('controllerchange',()=>setTimeout(ask,300));
  setInterval(()=>reg.update().catch(()=>{}),30*60*1000);
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)reg.update().catch(()=>{})});
}
setupSW();

$('bCam').onclick=startCam;
$('fVid').onchange=e=>{startFile(e.target.files[0]);e.target.value=''};
$('bStop').onclick=stop;
$('bCal').onclick=()=>{reset();log('info','Hiệu chuẩn lại. Nhìn thẳng về phía trước.')};
$('bAck').onclick=()=>{ack=true;stage.classList.remove('alarm');try{speechSynthesis.cancel()}catch(e){}};
$('lSet').onclick=e=>{if(running&&!confirm('Đang giám sát. Mở cài đặt sẽ dừng giám sát. Tiếp tục?'))e.preventDefault()};
$('bClr').onclick=()=>{$('log').innerHTML='<li class="empty">Chưa có cảnh báo nào trong chuyến này.</li>'};
$('bCopy').onclick=async()=>{const t=[...$('log').querySelectorAll('li')].map(l=>l.innerText.replace('\n',' ')).join('\n');try{await navigator.clipboard.writeText(t);$('bCopy').textContent='Đã chép'}catch(e){$('bCopy').textContent='Không chép được'}setTimeout(()=>$('bCopy').textContent='Sao chép',1500)};
init();
}
