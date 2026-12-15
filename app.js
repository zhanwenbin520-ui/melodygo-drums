'use strict';
const $ = id=>document.getElementById(id);
const map=[57,42,37,50,56,47,45,39,41,77,42,75,57,46,54,55,35,38,36,42,36,38,38,57,51,46];
const names={35:'重底鼓',36:'底鼓',37:'边击',38:'军鼓',39:'拍手',41:'落地鼓',42:'闭踩镲',45:'低通鼓',46:'开踩镲',47:'中通鼓',50:'高通鼓',51:'叮叮镲',54:'铃鼓',55:'水镲',56:'牛铃',57:'吊镲',75:'响棒',77:'木鱼'};
const short={35:'重底',41:'落地',42:'闭镲',45:'低通',46:'开镲',47:'中通',50:'高通',51:'叮镲'};
const service='03b80e5a-ede8-4b33-a751-6ce34ec4c700', midi='7772e5db-3868-4112-a1a9-f2669d106bf3';
const native=window.Melody, keys={}, timers={}, active=new Map();
let state='off', count=0, preview=[], device, ch, wake, installEvent, chain=Promise.resolve(), generation=0;
for(const height of [8,15,21,30,19,12,24,34,22,13,19,26,14,8]){
 const bar=document.createElement('i'); bar.style.height=height+'px';document.querySelector('.meter').append(bar);
}
for(const row of [[61,63,66,68,70],[59,60,62,64,65,67,69,71],[73,75,78,80,82],[72,74,76,77,79,81,83,84]]){
 const line=document.createElement('div'); $('board').append(line);
 row.forEach((key,i)=>{
  const small=row.length===5, note=map[key-59], label=small?['♯1','♯2','♯4','♯5','♯6'][i]:(key<72?['低7',1,2,3,4,5,6,7]:[1,2,3,4,5,6,7,'高1'])[i];
  const pad=keys[key]=document.createElement('button');
  pad.className='key '+(small?'mini ':'')+([42,46].includes(note)?'hat':[35,36].includes(note)?'kick':note===38?'snare':'');
  if(small)pad.style.gridColumn=[2,3,5,6,7][i];
  pad.innerHTML='<em>'+label+'</em>'+(short[note]||names[note]);
  pad.setAttribute('aria-label',(key<=71?'上排':'下排')+label+' '+names[note]);
  pad.onpointerdown=e=>{if(!e.button)tap(key)};
  pad.onclick=e=>{if(!e.detail)tap(key)};
  line.append(pad);
 });
}
function displayHit(key,velocity){
 if(!keys[key])return;
 $('last').textContent=names[map[key-59]];$('velocity').textContent=velocity;
 $('count').textContent=(++count)+' 次敲击';
 keys[key].classList.add('flash');clearTimeout(timers[key]);
 timers[key]=setTimeout(()=>keys[key].classList.remove('flash'),146);
 const bars=document.querySelectorAll('.meter i');
 bars.forEach((b,i)=>b.classList.toggle('pulse',i<velocity/127*bars.length));
 clearTimeout(timers.bars);timers.bars=setTimeout(()=>bars.forEach(b=>b.classList.remove('pulse')),150);
}
function stateChange(s,message){
 state=s; const on=s==='on';
 document.body.classList.toggle('on',on);
 $('badge').textContent=on?'已连接':s==='wait'?'连接中':'未连接';
 $('connect').querySelector('span').textContent=on?'断开连接':s==='wait'?'取消连接':'连接小蓝琴';
 $('msg').textContent=message;
 $('test').disabled=!on;
 if(!on){preview.forEach(clearTimeout);preview=[]}
}
function tap(key){
 if(state!=='on'){$('msg').textContent='请先连接小蓝琴，连好后由琴上的喇叭发声。';return}
 if(native)native.tap(key);else strike(key,127);
}
$('test').onclick=()=>{
 preview.forEach(clearTimeout);
 preview=[76,77,79,81].map((k,i)=>setTimeout(()=>tap(k),410*i));
};
function send(status,n,v){
 const output=ch, token=generation;
 chain=chain.then(async()=>{
  if(!output||token!==generation)return;
  const t=Math.floor(performance.now())&8191;
  const bytes=new Uint8Array([128|(t>>7),128|(t&127),status,n,v]);
  if(output.writeValueWithoutResponse)await output.writeValueWithoutResponse(bytes);
  else await output.writeValue(bytes);
 }).catch(()=>{if(token===generation)drop('蓝牙发送失败，请重新连接。')});
}
function release(n){
 if(active.has(n)){clearTimeout(active.get(n));active.delete(n);send(137,n,0)}
}
function strike(key,v){
 const n=map[key-59]; if(!n||state!=='on')return;
 if(n===42)release(46);
 release(n);send(153,n,v);
 active.set(n,setTimeout(()=>release(n),[46,51,55,57].includes(n)?1400:300));
 displayHit(key,v);
}
function incoming(event){
 if(event.target!==ch)return;
 const v=ch.value,d=new Uint8Array(v.buffer,v.byteOffset,v.byteLength);
 if(d.length<5||(d[0]&192)!==128)return;
 let i=1,s=0;
 while(i<d.length){
  if(d[i]&128){i++;if(i>=d.length)return;if(d[i]&128)s=d[i++]}
  if(![128,144].includes(s&240)||i+2>d.length||d[i]>=128||d[i+1]>=128)return;
  const key=d[i++],velocity=d[i++];
  if(s===144&&velocity&&key>=59&&key<=84)strike(key,velocity);
 }
}
async function keepAwake(){
 if(native||!navigator.wakeLock||document.hidden||state!=='on'||wake)return;
 try{wake=await navigator.wakeLock.request('screen');wake.onrelease=()=>wake=null}catch{}
}
function drop(msg){
 generation++;chain=Promise.resolve();
 for(const id of active.values())clearTimeout(id);
 active.clear();
 if(ch)ch.removeEventListener('characteristicvaluechanged',incoming);
 const old=device;ch=null;device=null;
 if(old?.gatt.connected)old.gatt.disconnect();
 if(wake){wake.release().catch(()=>{});wake=null}
 stateChange('off',msg);
}
async function link(){
 if(native){if(state==='off')native.connect();else native.disconnect();return}
 if(state!=='off'){drop('已断开。重新连接后可继续演奏。');return}
 if(!navigator.bluetooth){$('msg').textContent='此浏览器不支持网页蓝牙，请用安卓 Chrome 或已安装的小蓝琴应用。';return}
 const token=++generation;
 stateChange('wait','请选择 SPRINGVOICE_BLE，允许使用附近设备。');
 try{
  const target=await navigator.bluetooth.requestDevice({filters:[{name:'SPRINGVOICE_BLE'}],optionalServices:[service]});
  if(generation!==token)return;
  device=target;
  target.addEventListener('gattserverdisconnected',()=>{if(generation===token)drop('琴已断开，请确认开机并重新连接。')},{once:true});
  const gatt=await target.gatt.connect();
  if(generation!==token){if(device!==target)gatt.disconnect();return}
  const c=await (await gatt.getPrimaryService(service)).getCharacteristic(midi);
  if(generation!==token)return;
  ch=c;ch.addEventListener('characteristicvaluechanged',incoming);
  await c.startNotifications();
  if(generation!==token)return;
  stateChange('on','正在使用琴内鼓声。请保持网页在前台。');keepAwake();
 }catch(e){if(generation===token)drop(e.name==='NotFoundError'?'未选择琴，请确认蓝牙已打开。':'连接失败，请关闭电脑鼓组并检查附近设备权限。')}
}
$('connect').onclick=link;
if(native){
 $('help').textContent='点连接后允许使用附近设备。连接后可锁屏演奏，结束时点断开连接。请勿强制关闭应用。';
 $('foot').textContent='蓝牙 MIDI　·　26 键　·　离线版';
 native.ready();
}else{
 document.addEventListener('visibilitychange',keepAwake);
 window.addEventListener('pagehide',()=>drop('已断开，请重新连接。'));
 if(!navigator.bluetooth)$('msg').textContent='请用安卓 Chrome 打开此页连接蓝牙，或使用已安装的小蓝琴应用。';
 window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();installEvent=e;$('install').hidden=false});
 $('install').onclick=async()=>{if(installEvent){await installEvent.prompt();installEvent=null;$('install').hidden=true}};
 if('serviceWorker' in navigator&&location.protocol!=='file:')navigator.serviceWorker.register('./sw.js').then(()=>navigator.serviceWorker.ready).then(()=>$('foot').textContent='蓝牙 MIDI　·　26 键　·　可离线打开').catch(()=>{});
}
