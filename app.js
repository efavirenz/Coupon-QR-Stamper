'use strict';
const $=id=>document.getElementById(id);
const VERSION='1.5';
const THEME_KEY='qr-stamper.theme';
const MAX=20,MAXLEN=100,EC='M',MAX_PIXELS=16*1024*1024,PREVIEW_MAX=1000;
// Reference layout measured from Blank.png / Example.png (1029x1491)
const REF={W:1029,H:1491,x:279,y:963,w:473,h:495,qr:378,qTop:33,fs:45.6,tBottom:31};
const hasOwn=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
if(qrcode.stringToBytesFuncs['UTF-8'])qrcode.stringToBytes=qrcode.stringToBytesFuncs['UTF-8'];
let tpl=null,files=[],urls=[];
let isGenerating=false,runId=0,loadSeq=0,appliedSeq=0,resultsEpoch=0,pvRaf=0,lastZipUrl=null,zipTimer=0,lastIssuesKey='';

const num=(id,min)=>{const n=Number($(id).value);return Number.isFinite(n)?Math.max(min,Math.trunc(n)):min};
const box=()=>({x:num('bx',0),y:num('by',0),w:num('bw',1),h:num('bh',1)});
const setBox=b=>{$('bx').value=Math.round(b.x);$('by').value=Math.round(b.y);$('bw').value=Math.round(b.w);$('bh').value=Math.round(b.h)};

function cancelPreview(){if(pvRaf){cancelAnimationFrame(pvRaf);pvRaf=0}}
function clearTpl(){
  cancelPreview();
  const prev=tpl;tpl=null;
  if(prev&&prev.close)prev.close();
  const pv=$('pv');pv.width=pv.height=0;
  $('tplname').textContent='';$('pverr').textContent='';
}
function resetResults(){
  resultsEpoch++;
  if(urls.length||files.length||!$('results').hidden){
    urls.forEach(URL.revokeObjectURL);urls=[];files=[];
    $('out').innerHTML='';$('results').hidden=true;
  }
  if(!isGenerating)$('status').textContent='';
}
function invalidate(){
  if(isGenerating){
    runId++;isGenerating=false;
    $('showQrText').disabled=false;
    $('status').setAttribute('aria-live','polite');
    $('status').textContent='';
  }
  resetResults();
}

async function loadTpl(src){
  const seq=++loadSeq;
  let blob;
  if(src instanceof Blob){blob=src}
  else{
    const res=await fetch(src);
    if(!res.ok)throw new Error('HTTP '+res.status);
    blob=await res.blob();
  }
  let img;
  try{img=await createImageBitmap(blob,{imageOrientation:'from-image'})}catch(e){img=await createImageBitmap(blob)}
  if(img.width*img.height>MAX_PIXELS){
    const msg='The image is too large ('+img.width+'×'+img.height+'). Use an image up to 16 megapixels.';
    if(img.close)img.close();
    throw new Error(msg);
  }
  if(seq<appliedSeq){
    if(img.close)img.close();
    return false;
  }
  appliedSeq=seq;
  const prev=tpl;tpl=img;
  if(prev&&prev.close)prev.close();
  runDetect(false);
  return true;
}
function largestBox(d,W,H,w,h,thr){
  const m=new Uint8Array(w*h);
  for(let p=0;p<w*h;p++){const k=p*4;m[p]=Math.min(d[k],d[k+1],d[k+2])>=thr?1:0}
  const seen=new Uint8Array(w*h),st=new Int32Array(w*h);let best=null;
  for(let p=0;p<w*h;p++){
    if(!m[p]||seen[p])continue;
    let sp=0,n=0,x0=w,y0=h,x1=0,y1=0;st[sp++]=p;seen[p]=1;
    while(sp){
      const q=st[--sp],qx=q%w,qy=(q/w)|0;n++;
      if(qx<x0)x0=qx;if(qx>x1)x1=qx;if(qy<y0)y0=qy;if(qy>y1)y1=qy;
      const nb=[qx>0?q-1:-1,qx<w-1?q+1:-1,qy>0?q-w:-1,qy<h-1?q+w:-1];
      for(const r of nb)if(r>=0&&m[r]&&!seen[r]){seen[r]=1;st[sp++]=r}
    }
    const bw=x1-x0+1,bh=y1-y0+1;
    if(n/(bw*bh)>.85&&bw<w*.9&&bh<h*.9&&n>w*h*.03&&(!best||n>best.n)){
      const x=Math.max(0,Math.round(x0*W/w)),y=Math.max(0,Math.round(y0*H/h));
      best={n,x,y,w:Math.min(W-x,Math.round(bw*W/w)),h:Math.min(H-y,Math.round(bh*H/h)),thr};
    }
  }
  return best;
}
function refineBox(img,b,thr,s){
  const W=img.width,H=img.height,pad=s+1;
  let x0=b.x,y0=b.y,x1=b.x+b.w-1,y1=b.y+b.h-1;
  const c=document.createElement('canvas'),g=c.getContext('2d',{willReadFrequently:true});
  const grab=(sx,sy,sw,sh)=>{
    c.width=sw;c.height=sh;
    g.fillStyle='#fff';g.fillRect(0,0,sw,sh);g.drawImage(img,sx,sy,sw,sh,0,0,sw,sh);
    return g.getImageData(0,0,sw,sh).data;
  };
  const rowOk=(d,w,row)=>{
    let cnt=0,off=row*w*4;
    for(let x=0;x<w;x++,off+=4)if(Math.min(d[off],d[off+1],d[off+2])>=thr)cnt++;
    return cnt/w>.85;
  };
  const colOk=(d,w,h,col)=>{
    let cnt=0,off=col*4,stride=w*4;
    for(let y=0;y<h;y++,off+=stride)if(Math.min(d[off],d[off+1],d[off+2])>=thr)cnt++;
    return cnt/h>.85;
  };
  const inX=Math.min(pad,(x1-x0)>>2),ix0=x0+inX,rw=x1-inX-ix0+1;
  {
    const sy=Math.max(0,y0-pad),ey=Math.min(H-1,y0+pad),sh=ey-sy+1,d=grab(ix0,sy,rw,sh);
    let cur=y0-sy;
    if(rowOk(d,rw,cur)){while(cur>0&&rowOk(d,rw,cur-1))cur--}
    else{while(cur<sh-1&&!rowOk(d,rw,cur))cur++}
    if(rowOk(d,rw,cur))y0=sy+cur;
  }
  {
    const sy=Math.max(0,y1-pad),ey=Math.min(H-1,y1+pad),sh=ey-sy+1,d=grab(ix0,sy,rw,sh);
    let cur=y1-sy;
    if(rowOk(d,rw,cur)){while(cur<sh-1&&rowOk(d,rw,cur+1))cur++}
    else{while(cur>0&&!rowOk(d,rw,cur))cur--}
    if(rowOk(d,rw,cur))y1=sy+cur;
  }
  const inY=Math.min(pad,(y1-y0)>>2),iy0=y0+inY,rh=y1-inY-iy0+1;
  {
    const sx=Math.max(0,x0-pad),ex=Math.min(W-1,x0+pad),sw=ex-sx+1,d=grab(sx,iy0,sw,rh);
    let cur=x0-sx;
    if(colOk(d,sw,rh,cur)){while(cur>0&&colOk(d,sw,rh,cur-1))cur--}
    else{while(cur<sw-1&&!colOk(d,sw,rh,cur))cur++}
    if(colOk(d,sw,rh,cur))x0=sx+cur;
  }
  {
    const sx=Math.max(0,x1-pad),ex=Math.min(W-1,x1+pad),sw=ex-sx+1,d=grab(sx,iy0,sw,rh);
    let cur=x1-sx;
    if(colOk(d,sw,rh,cur)){while(cur<sw-1&&colOk(d,sw,rh,cur+1))cur++}
    else{while(cur>0&&!colOk(d,sw,rh,cur))cur--}
    if(colOk(d,sw,rh,cur))x1=sx+cur;
  }
  c.width=c.height=0;
  return{n:b.n,x:x0,y:y0,w:Math.max(1,x1-x0+1),h:Math.max(1,y1-y0+1)};
}
function runDetect(doPreview=true){
  if(!tpl)return;
  const W=tpl.width,H=tpl.height,s=Math.max(2,Math.ceil(Math.max(W,H)/1000));
  const w=Math.max(1,(W/s)|0),h=Math.max(1,(H/s)|0);
  const c=document.createElement('canvas');c.width=w;c.height=h;
  const g=c.getContext('2d',{willReadFrequently:true});
  g.imageSmoothingEnabled=false;
  g.fillStyle='#fff';g.fillRect(0,0,w,h);g.drawImage(tpl,0,0,w,h);
  const d=g.getImageData(0,0,w,h).data;
  c.width=c.height=0;
  // Pass 1 (>=245) tolerates JPEG noise; pass 2 (>=253) separates pure white boxes from light gradients.
  const best=largestBox(d,W,H,w,h,245)||largestBox(d,W,H,w,h,253);
  if(best){setBox(refineBox(tpl,best,best.thr,s));$('detmsg').textContent='White box detected. Check the preview and adjust if needed.'}
  else{const f=W/REF.W,fy=H/REF.H;setBox({x:REF.x*f,y:REF.y*fy,w:REF.w*f,h:REF.h*fy});
    $('detmsg').textContent='No white box found. Reference position scaled to this image; adjust it manually.'}
  if(doPreview)preview();
}

function fitQR(text,b,showText){
  const q=qrcode(0,EC);q.addData(text,/^[0-9]+$/.test(text)?'Numeric':'Byte');q.make();
  const n=q.getModuleCount();
  const qs=b.w*REF.qr/REF.w;
  const qTop=b.h*REF.qTop/REF.h;
  const tBottom=b.h*REF.tBottom/REF.h;
  const scale=Math.min(b.w/REF.w,b.h/REF.h);
  const fsBase=Math.max(10,scale*REF.fs);
  const availH=showText?(b.h-tBottom-fsBase-qTop):(b.h-2*qTop);
  const cell=Math.min(Math.floor(qs/n),Math.floor(Math.max(0,availH)/n));
  if(cell<2)throw new Error('Entry is too long for the QR area; use fewer characters or a larger box.');
  const sz=cell*n,qx=Math.round(b.x+(b.w-sz)/2),qy=Math.round(b.y+qTop);
  return{q,n,cell,sz,qx,qy,fsBase,tBottom};
}
function hasLoneSurrogate(s){
  for(let i=0;i<s.length;i++){
    const c=s.charCodeAt(i);
    if(c>=0xD800&&c<=0xDBFF){
      const n=i+1<s.length?s.charCodeAt(i+1):0;
      if(n>=0xDC00&&n<=0xDFFF)i++;else return true;
    }else if(c>=0xDC00&&c<=0xDFFF){return true}
  }
  return false;
}
function paintQR(g,text,b,fit,showText){
  g.fillStyle='#fff';g.fillRect(b.x,b.y,b.w,b.h);
  g.fillStyle='#000';
  for(let r=0;r<fit.n;r++)for(let k=0;k<fit.n;k++)if(fit.q.isDark(r,k))g.fillRect(fit.qx+k*fit.cell,fit.qy+r*fit.cell,fit.cell,fit.cell);
  if(showText){
    let fs=fit.fsBase;
    g.textAlign='center';g.textBaseline='alphabetic';
    do{g.font=fs+'px Helvetica,Arial,sans-serif';fs--}while(g.measureText(text).width>b.w*.9&&fs>=10);
    g.fillText(text,b.x+b.w/2,b.y+b.h-fit.tBottom,b.w*.9);
  }
}
function render(text,showText=$('showQrText').checked){
  const c=document.createElement('canvas');c.width=tpl.width;c.height=tpl.height;
  const g=c.getContext('2d');g.fillStyle='#fff';g.fillRect(0,0,c.width,c.height);g.drawImage(tpl,0,0);
  const b=box(),fit=fitQR(text,b,showText);
  paintQR(g,text,b,fit,showText);
  return c;
}
function preview(r,deferDraw=false){
  if(!tpl)return;
  const first=(r||check()).L[0],b=box(),showText=$('showQrText').checked;
  const text=first?first.v:'0000000000000000';
  let fit=null,errMsg='';
  if(b.x+b.w>tpl.width||b.y+b.h>tpl.height){
    errMsg='White box extends outside the template image dimensions.';
  }else if(first&&first.v.length>MAXLEN){
    errMsg='Line 1 is longer than '+MAXLEN+' characters.';
  }else if(first&&hasLoneSurrogate(first.v)){
    errMsg='Line 1 contains invalid Unicode characters.';
  }else{
    try{fit=fitQR(text,b,showText)}
    catch(e){errMsg=e&&e.message?e.message:String(e)}
  }
  $('pverr').textContent=errMsg;
  const draw=()=>{
    if(!tpl)return;
    const pv=$('pv'),scale=Math.min(1,PREVIEW_MAX/Math.max(tpl.width,tpl.height));
    const pw=Math.max(1,Math.round(tpl.width*scale)),ph=Math.max(1,Math.round(tpl.height*scale));
    if(pv.width!==pw||pv.height!==ph){pv.width=pw;pv.height=ph}
    const g=pv.getContext('2d');
    g.setTransform(pw/tpl.width,0,0,ph/tpl.height,0,0);
    g.fillStyle='#fff';g.fillRect(0,0,tpl.width,tpl.height);g.drawImage(tpl,0,0);
    if(fit)paintQR(g,text,b,fit,showText);
    g.setTransform(1,0,0,1,0,0);
  };
  cancelPreview();
  if(deferDraw)pvRaf=requestAnimationFrame(()=>{pvRaf=0;draw()});
  else draw();
}

function check(){
  const L=$('list').value.split(/\r\n?|\n/).map((v,i)=>({v:v.trim(),n:i+1})).filter(o=>o.v);
  const errs=[],seen=new Map(),dups=[],badUni=new Set();
  if(L.length>MAX)errs.push(`Too many entries: ${L.length}. The maximum is ${MAX}.`);
  L.forEach(o=>{
    if(o.v.length>MAXLEN)errs.push(`Line ${o.n}: longer than ${MAXLEN} characters.`);
    if(hasLoneSurrogate(o.v)){badUni.add(o.n);errs.push(`Line ${o.n}: contains invalid Unicode characters.`)}
    if(seen.has(o.v)){dups.push(o);errs.push(`Line ${o.n}: duplicate of line ${seen.get(o.v)}.`)}else seen.set(o.v,o.n);
  });
  const bad=$('numonly').checked?L.filter(o=>!/^\d+$/.test(o.v)):[];
  return{L,errs,dups,bad,badUni};
}
function update(deferPreview=false){
  if(isGenerating)return;
  const r=check(),all=[...r.errs,...r.bad.map(o=>`Line ${o.n}: contains characters other than digits.`)];
  let boxErr=false,fitErr=false;
  if(tpl){
    const b=box();
    if(b.x+b.w>tpl.width||b.y+b.h>tpl.height){
      all.push('White box extends outside the template image dimensions.');
      boxErr=true;
    }else if(r.L.length<=MAX){
      const badSet=new Set(r.bad.map(o=>o.n)),showText=$('showQrText').checked;
      for(const o of r.L){
        if(o.v.length>MAXLEN||r.badUni.has(o.n)||badSet.has(o.n))continue;
        try{fitQR(o.v,b,showText)}
        catch(e){all.push(`Line ${o.n}: too long for the current QR box.`);fitErr=true}
      }
    }
  }
  $('count').textContent=`${r.L.length} of ${MAX} entries`;
  const key=all.join('\n');
  if(key!==lastIssuesKey){
    lastIssuesKey=key;
    $('issues').innerHTML='';
    all.forEach(t=>{const li=document.createElement('li');li.textContent=t;$('issues').append(li)});
  }
  $('detect').disabled=!tpl;
  $('dedupe').disabled=!r.dups.length;
  $('go').disabled=!tpl||!r.L.length||r.errs.length>0||r.bad.length>0||boxErr||fitErr;
  preview(r,deferPreview);
}

$('go').onclick=async()=>{
  if(isGenerating)return;
  if(!tpl){alert('No template image is loaded. Reload the app and try again.');return}
  const r=check();
  if(r.bad.length||r.errs.length||!r.L.length)return;
  const b=box();
  if(b.x+b.w>tpl.width||b.y+b.h>tpl.height)return;
  resetResults();
  const showText=$('showQrText').checked;
  isGenerating=true;
  $('go').disabled=true;
  $('showQrText').disabled=true;
  const thisRun=++runId;
  let cur=null;
  try{
    $('status').setAttribute('aria-live','off');
    for(let i=0;i<r.L.length;i++){
      if(thisRun!==runId)return;
      cur=r.L[i];
      $('status').textContent=`Creating image ${i+1} of ${r.L.length}…`;
      const c=render(cur.v,showText);
      let blob,thumb;
      try{
        blob=await new Promise(res=>c.toBlob(res,'image/jpeg',.95));
        if(thisRun!==runId)return;
        if(!blob)throw new Error('The image could not be encoded. Try a smaller template.');
        const f=new File([blob],String(i+1).padStart(2,'0')+'.jpg',{type:'image/jpeg'});files.push(f);
        const t=document.createElement('canvas');
        try{
          const k=Math.min(1,440/c.width);
          t.width=Math.max(1,Math.round(c.width*k));t.height=Math.max(1,Math.round(c.height*k));
          t.getContext('2d').drawImage(c,0,0,t.width,t.height);
          c.width=c.height=0;
          thumb=await new Promise(res=>t.toBlob(res,'image/jpeg',.8));
        }finally{t.width=t.height=0}
        if(thisRun!==runId)return;
        const u=URL.createObjectURL(thumb||blob);urls.push(u);
        const fig=document.createElement('figure'),im=new Image();im.src=u;im.alt='';
        const cap=document.createElement('figcaption');cap.textContent=f.name;fig.append(im,cap);$('out').append(fig);
      }finally{c.width=c.height=0}
      await new Promise(x=>setTimeout(x));
    }
    if(thisRun===runId){
      $('status').setAttribute('aria-live','polite');
      $('status').textContent=`Done. ${files.length} image${files.length>1?'s':''} created.`;
      $('results').hidden=false;
    }
  }catch(e){
    if(thisRun===runId){
      resetResults();
      $('status').setAttribute('aria-live','polite');
      $('status').textContent='';
      alert('Generation stopped'+(cur?' at line '+cur.n:'')+': '+(e&&e.message?e.message:String(e)));
    }
  }finally{
    if(thisRun===runId){
      isGenerating=false;
      $('showQrText').disabled=false;
      $('status').setAttribute('aria-live','polite');
      update();
    }
  }
};
$('dedupe').onclick=()=>{const s=new Set();$('list').value=check().L.filter(o=>!s.has(o.v)&&s.add(o.v)).map(o=>o.v).join('\n');invalidate();update()};
$('save').onclick=async()=>{
  if(!files.length||$('save').disabled)return;
  if(navigator.canShare&&navigator.canShare({files})){
    $('save').disabled=true;
    try{await navigator.share({files})}catch(e){if(e.name!=='AbortError')alert('Sharing failed: '+e.message)}
    finally{$('save').disabled=false}
  }else alert('Sharing images is not supported here. Use Download .zip instead.');
};
function clearZipUrl(){clearTimeout(zipTimer);if(lastZipUrl){URL.revokeObjectURL(lastZipUrl);lastZipUrl=null}}
$('zip').onclick=async()=>{
  if(!files.length||$('zip').disabled)return;
  const epoch=resultsEpoch;
  $('zip').disabled=true;
  try{
    const z=new JSZip();files.forEach(f=>z.file(f.name,f));
    const blob=await z.generateAsync({type:'blob'});
    if(epoch!==resultsEpoch||!files.length||$('results').hidden)return;
    clearZipUrl();
    const u=URL.createObjectURL(blob);lastZipUrl=u;
    const a=document.createElement('a');
    a.href=u;a.download='coupons.zip';
    document.body.append(a);a.click();a.remove();
    zipTimer=setTimeout(clearZipUrl,60000);
  }catch(e){if(epoch===resultsEpoch)alert('Could not create zip archive: '+e.message)}
  finally{$('zip').disabled=false}
};
addEventListener('pagehide',clearZipUrl);
$('file').onchange=async e=>{
  const f=e.target.files[0];
  if(!f)return;
  try{
    $('pverr').textContent='';
    const ok=await loadTpl(f);
    if(ok){
      $('tplname').textContent='Template: '+f.name;
      invalidate();
      update();
    }
  }catch(err){
    $('pverr').textContent='Failed to load template image: '+err.message;
  }finally{
    e.target.value='';
  }
};
$('detect').onclick=()=>{runDetect(false);invalidate();update()};
['bx','by','bw','bh'].forEach(id=>$(id).addEventListener('input',()=>{invalidate();update(true)}));
$('list').addEventListener('input',()=>{invalidate();update(true)});
$('numonly').addEventListener('change',()=>{invalidate();update()});
$('showQrText').addEventListener('change',()=>{invalidate();update()});

// Clear buttons
const clearEntries=()=>{invalidate();$('list').value='';$('status').textContent='';update()};
$('clrEntries').onclick=()=>{if(confirm('Clear all entries?'))clearEntries()};
$('clrAll').onclick=()=>{
  if(!confirm('Clear all entries and generated images?'))return;
  clearEntries();
};

// Toast
let tt,tt2;
function toast(m){
  const t=$('toast');
  clearTimeout(tt);clearTimeout(tt2);
  t.textContent=m;t.classList.add('show');
  tt=setTimeout(()=>{t.classList.remove('show');tt2=setTimeout(()=>{t.textContent=''},350)},4700);
}

// Themes: name, mode, bg, card, ink, muted, line, accent
const THEMES={
ocean:['Blue Ocean','l','#e8f2fb','#ffffff','#10263b','#4f6a82','#798da0','#0a66b2'],
mint:['Mint Garden','l','#e9f5ef','#ffffff','#12261c','#4d6b5b','#799184','#0b6b47'],
coral:['Sunset Coral','l','#fdeee9','#ffffff','#2e1713','#7a5249','#a3847d','#b3392a'],
lav:['Lavender','l','#f0ecfa','#ffffff','#1f1836','#5f5782','#8a82a1','#5b3fb5'],
sand:['Sand Gold','l','#f8f1e0','#fffdf7','#2b2412','#766a4a','#94896f','#8a5a00'],
night:['Midnight Blue','d','#0d1621','#15212f','#e5eef8','#93a8bd','#5d6d7c','#5fb0f5'],
forest:['Forest Night','d','#0f1a14','#16251c','#e3f1e8','#8fae9c','#5f7065','#4cc38a'],
ember:['Ember','d','#1c1210','#271915','#f6e7e2','#b99a91','#76655f','#ff8a6b'],
violet:['Violet Night','d','#15111f','#1f1930','#ebe5fa','#a99fc8','#6c6383','#a78bfa'],
graph:['Graphite','d','#121314','#1b1d1f','#ececec','#a0a4a8','#67696b','#e2b34a']};
function applyTheme(id){
  const safeId=hasOwn(THEMES,id)?id:'ocean',t=THEMES[safeId],r=document.documentElement.style,dark=t[1]==='d';
  ['bg','card','ink','mut','line','acc'].forEach((k,i)=>r.setProperty('--'+k,t[i+2]));
  r.setProperty('--accink',dark?t[2]:'#fff');r.setProperty('--err',dark?'#ff8f7a':'#a3321f');r.colorScheme=dark?'dark':'light';
  document.querySelector('meta[name=theme-color]').content=t[2];
  document.querySelectorAll('#themes button').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.id===safeId)));
  try{localStorage.setItem(THEME_KEY,safeId)}catch(e){}
}
['l','d'].forEach(m=>{
  const h=document.createElement('p');h.className='menu-head';h.textContent=m==='l'?'Bright themes':'Dark themes';$('themes').append(h);
  Object.keys(THEMES).filter(k=>THEMES[k][1]===m).forEach(k=>{
    const b=document.createElement('button'),t=THEMES[k],sw=document.createElement('span');
    b.type='button';b.dataset.id=k;b.setAttribute('aria-pressed','false');
    sw.className='sw';sw.style.background='linear-gradient(135deg,'+t[2]+' 50%,'+t[7]+' 50%)';
    b.append(sw,t[0]);
    b.onclick=()=>{applyTheme(k);setMenu(false);$('menuBtn').focus()};
    $('themes').append(b);
  });
});
const setMenu=o=>{
  $('menu').hidden=!o;
  $('menuBtn').setAttribute('aria-expanded',String(o));
  if(o){
    const active=$('themes').querySelector('button[aria-pressed=true]')||$('themes').querySelector('button');
    if(active)active.focus();
  }
};
$('menuBtn').onclick=()=>setMenu($('menu').hidden);
// Prevent pinch-to-zoom gestures on iOS Safari.
const preventGestureZoom=e=>e.preventDefault();
document.addEventListener('gesturestart',preventGestureZoom,{passive:false});
document.addEventListener('gesturechange',preventGestureZoom,{passive:false});
let menuPointerDown=false;
const endMenuPtr=()=>{menuPointerDown=false};
$('menu').addEventListener('pointerdown',()=>{menuPointerDown=true});
document.addEventListener('pointerup',endMenuPtr);
document.addEventListener('pointercancel',endMenuPtr);
document.addEventListener('pointerdown',e=>{if(!$('menu').hidden&&!$('menu').contains(e.target)&&!$('menuBtn').contains(e.target))setMenu(false)});
$('menu').addEventListener('focusout',e=>{
  if(e.relatedTarget&&($('menu').contains(e.relatedTarget)||e.relatedTarget===$('menuBtn')))return;
  if(menuPointerDown)return;
  setTimeout(()=>{if(!menuPointerDown&&!$('menu').hidden&&!$('menu').contains(document.activeElement)&&document.activeElement!==$('menuBtn'))setMenu(false)},0);
});
document.addEventListener('keydown',e=>{
  if(e.key==='Escape'&&!$('menu').hidden){
    setMenu(false);
    $('menuBtn').focus();
  }
});
$('themes').addEventListener('keydown',e=>{
  const btns=Array.from($('themes').querySelectorAll('button'));
  const idx=btns.indexOf(document.activeElement);
  if(idx===-1)return;
  if(e.key==='ArrowDown'||e.key==='ArrowRight'){
    e.preventDefault();
    btns[(idx+1)%btns.length].focus();
  }else if(e.key==='ArrowUp'||e.key==='ArrowLeft'){
    e.preventDefault();
    btns[(idx-1+btns.length)%btns.length].focus();
  }else if(e.key==='Home'){
    e.preventDefault();
    btns[0].focus();
  }else if(e.key==='End'){
    e.preventDefault();
    btns[btns.length-1].focus();
  }
});
let saved=null;
try{
  saved=localStorage.getItem(THEME_KEY);
  if(!saved){
    const legacy=localStorage.getItem('theme');
    if(legacy&&hasOwn(THEMES,legacy))saved=legacy;
  }
}catch(e){}
applyTheme(saved&&hasOwn(THEMES,saved)?saved:'ocean');

// Version badge and update check
$('ver').textContent='v'+VERSION;
const cmp=(a,b)=>{const x=String(a).split('.').map(Number),y=String(b).split('.').map(Number);for(let i=0;i<3;i++){const d=(x[i]||0)-(y[i]||0);if(d)return d}return 0};
function isSafeRelFile(f){
  if(typeof f!=='string'||!f||f.startsWith('/')||f.startsWith('//')||/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(f)||f.includes('..'))return false;
  try{
    const base=new URL('./',location.href),u=new URL(f,base);
    return u.origin===location.origin&&u.pathname.startsWith(base.pathname);
  }catch(e){return false}
}
function waitForWorker(w){
  return new Promise((res,rej)=>{
    const timer=setTimeout(()=>{cleanup();rej(new Error('Update timed out'))},25000);
    const cleanup=()=>{clearTimeout(timer);w.removeEventListener('statechange',onChange)};
    const onChange=()=>{
      if(w.state==='activated'){cleanup();res()}
      else if(w.state==='redundant'){cleanup();rej(new Error('Update install failed'))}
    };
    if(w.state==='activated'){cleanup();res();return}
    if(w.state==='redundant'){cleanup();rej(new Error('Update install failed'));return}
    w.addEventListener('statechange',onChange);
  });
}
$('ver').onclick=async()=>{
  const b=$('ver');b.disabled=true;
  try{
    const r=await fetch('version.json?t='+Date.now(),{cache:'no-store'});if(!r.ok)throw new Error('status '+r.status);
    const v=await r.json();
    if(!v||typeof v!=='object'||typeof v.version!=='string'||!/^\d+(\.\d+){0,2}$/.test(v.version)||!Array.isArray(v.files)||!v.files.every(isSafeRelFile))throw new Error('bad version.json');
    if(cmp(v.version,VERSION)<=0){toast('You are on the latest version (v'+VERSION+').');b.disabled=false;return}
    toast('Update found: v'+v.version+'. Updating…');
    let reg=null;
    if('serviceWorker'in navigator)reg=await navigator.serviceWorker.getRegistration();
    if(reg){
      await reg.update();
      const fresh=reg.installing||reg.waiting||(reg.active&&reg.active.state==='activating'?reg.active:null);
      if(fresh){
        await waitForWorker(fresh);
      }else if('caches'in window){
        const keys=await caches.keys();
        const target='qr-stamper-v'+v.version;
        const cacheName=keys.includes(target)?target:keys.filter(k=>k.startsWith('qr-stamper-')).pop();
        const cached=cacheName?await(await caches.open(cacheName)).match(new URL('app.js',location.href).href):null;
        const text=cached?await cached.text():'';
        if(!text.includes("const VERSION='"+v.version+"';")){
          toast('Update v'+v.version+' is available, but the offline cache is still on v'+VERSION+'. Try again later.');
          b.disabled=false;return;
        }
      }
    }else{
      await Promise.all(v.files.map(async f=>{
        const res=await fetch(f,{cache:'reload'});
        if(!res.ok)throw new Error('Failed to fetch '+f);
      }));
    }
    setTimeout(()=>location.reload(),300);
  }catch(e){
    const msg=e&&(e.message==='Update timed out'||e.message==='Update install failed')
      ?e.message+'. Try again later.'
      :'Could not check for updates. Check your connection and try again.';
    toast(msg);b.disabled=false;
  }
};

// Template is always default-template.png when the app opens
function showDefault(reset=false){
  $('file').value='';$('detmsg').textContent='';
  if(reset){appliedSeq=++loadSeq;clearTpl()}
  const mySeq=loadSeq+1;
  return loadTpl('default-template.png').then(ok=>{
    if(ok){$('tplname').textContent='Template: default-template.png';update()}
  },()=>{
    if(appliedSeq>mySeq)return;
    if(!tpl)$('tplname').textContent='';
    $('detmsg').textContent='The default template could not be loaded. Check your connection and reload the app.';
    update();
  });
}
addEventListener('pageshow',e=>{if(e.persisted){invalidate();showDefault(true)}});
showDefault();
if('serviceWorker'in navigator)navigator.serviceWorker.register('./sw.js').catch(()=>{});
