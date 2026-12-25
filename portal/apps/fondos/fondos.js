const $=id=>document.getElementById(id);
const view=$('view'),stage=$('stage'),msg=$('msg'),ccv=$('ccv');
const PDFJS='../../librerias/pdfjs/';
const ZIPJS='../../librerias/jszip/jszip.min.js';
let src=null,srcCv=null,out=null,autoBg=null,extra=[],pdf=null,page=1,base='plano',timer=0,mask=null,maskOf=null,auto=null,pasoSolo=false,isSample=true;
const S={tipo:'color',tab:'bg',mode:'white',bg:'dark',tol:30,soft:70,gain:1};
const C={shape:'rect',amts:{round:20,chamfer:15,star:60},ratio:'img',fw:16,fh:10,zoom:1,rot:0,flip:false,px:0,py:0,bw:0,bc:'#ffffff',llena:true,toco:false};
try{Object.assign(S,JSON.parse(localStorage.getItem('qf-set')||'{}'))}catch(e){}
const save=()=>{try{localStorage.setItem('qf-set',JSON.stringify(pasoSolo?{...S,tipo:'color'}:S));}catch(e){}};

function loadScript(u){return new Promise((ok,ko)=>{const s=document.createElement('script');s.src=u;s.onload=ok;s.onerror=()=>ko(new Error('No se pudo cargar '+u));document.head.appendChild(s)})}
const hex=c=>c.t?'transparente':'#'+[c.r,c.g,c.b].map(v=>v.toString(16).padStart(2,'0')).join('');

/* ---------- Quitar fondo ---------- */
function detectBg(d,w,h){
  const m=new Map(),add=i=>{const a=d[i+3];const k=a<20?'t':((d[i]>>4)<<8|(d[i+1]>>4)<<4|(d[i+2]>>4));let e=m.get(k);if(!e){e={n:0,r:0,g:0,b:0};m.set(k,e)}e.n++;e.r+=d[i];e.g+=d[i+1];e.b+=d[i+2]};
  const st=Math.max(1,Math.floor((w+h)/1500));
  for(let x=0;x<w;x+=st){add(x*4);add(((h-1)*w+x)*4)}
  for(let y=0;y<h;y+=st){add(y*w*4);add((y*w+w-1)*4)}
  let bk=null,bv=null;for(const [k,v] of m)if(!bv||v.n>bv.n){bk=k;bv=v}
  if(bk==='t')return{t:true};
  return{r:Math.round(bv.r/bv.n),g:Math.round(bv.g/bv.n),b:Math.round(bv.b/bv.n)};
}
function processImage(s,bgA,ex){
  const {w,h,d}=s,o=new ImageData(w,h),od=o.data;
  const bgs=[bgA,...ex].filter(c=>!c.t),n=bgs.length;
  const tol=S.tol,soft=Math.max(1,S.soft),gain=S.gain,mode=S.mode;
  const br=bgs.map(c=>c.r),bg=bgs.map(c=>c.g),bb=bgs.map(c=>c.b);
  for(let i=0;i<d.length;i+=4){
    const a=d[i+3];if(a===0)continue;
    const r=d[i],g=d[i+1],b=d[i+2];
    let ac=1,bi=-1;
    if(n){let dm=1e9;for(let k=0;k<n;k++){const x=r-br[k],y=g-bg[k],z=b-bb[k],q=x*x+y*y+z*z;if(q<dm){dm=q;bi=k}}
      ac=(Math.sqrt(dm)-tol)/soft;if(ac<=0)continue;if(ac>1)ac=1}
    let al=ac*a/255*gain;if(al>1)al=1;
    if(mode==='white'){od[i]=od[i+1]=od[i+2]=255}
    else if(mode==='black'){od[i]=od[i+1]=od[i+2]=0}
    else if(bi>=0&&ac<1){const f=1/ac;od[i]=br[bi]+(r-br[bi])*f;od[i+1]=bg[bi]+(g-bg[bi])*f;od[i+2]=bb[bi]+(b-bb[bi])*f}
    else{od[i]=r;od[i+1]=g;od[i+2]=b}
    od[i+3]=al*255;
  }
  return o;
}
/* ---------- Fotos: persona u objeto ---------- */
function applyMask(s,m){
  const o=new ImageData(new Uint8ClampedArray(s.d),s.w,s.h),d=o.data;
  for(let i=0;i<m.length;i++)d[i*4+3]=d[i*4+3]*m[i]/255;
  return o;
}
function show(){
  view.width=out.width;view.height=out.height;
  view.getContext('2d').putImageData(out,0,0);
  drawCrop();
}
let photoBusy=false;
async function runPhoto(download){
  clearTimeout(timer);
  if(maskOf!==srcCv){mask=new Uint8ClampedArray(src.w*src.h).fill(255);maskOf=srcCv;auto=null;Retoque.empezar()}
  out=applyMask(src,mask);show();Retoque.refrescar();
  const say=t=>{$('photomsg').textContent=t};
  const st=await Recorte.estado().catch(()=>({auto:false,toques:false,mb:78}));
  if(S.tipo!=='foto')return;
  $('falta').hidden=isSample||!st.mb;
  if(!photoBusy)$('getmodel').textContent='Descargar ('+st.mb+' MB)';
  $('faltatxt').textContent=st.auto?'Hay una mejora: tocar en la foto lo que querés dejar o sacar.':'Para sacar el fondo de una foto, primero hay que descargar esta función. Es una sola vez; mejor con wifi.';
  if(photoBusy)return;
  if(!photoBusy)stage.classList.remove('working');
  if(isSample)return;
  if(!st.auto&&!download||auto&&!download)return;
  photoBusy=true;$('getmodel').disabled=true;
  try{
    if(st.mb&&download){await Recorte.descargar(p=>{$('getmodel').textContent='Descargando… '+p+' %'});$('falta').hidden=true;say('Descarga completa. Ya podés tocar en la foto lo que querés dejar o sacar.')}
    while(S.tipo==='foto'&&!auto&&!isSample){
      const cv=srcCv;stage.classList.add('working');
      say('Sacando el fondo… En un celular puede tardar un minuto o más.');
      const m=await Recorte.mascara(cv);
      if(cv!==srcCv||maskOf!==cv)continue;
      auto=m;
      // Si ya se había retocado a mano, no se pisa: queda a mano el botón «Automático».
      if(!Retoque.tocado()){mask.set(m);out=applyMask(src,mask);show()}
      say('Listo. ¿Sobra o falta algo? Marcalo con las herramientas. Si quedó confuso, tocá «Todo borrado» y después a quien querés dejar.');
    }
    if((await Recorte.estado()).toques&&S.tipo==='foto')Recorte.mirar(srcCv).catch(()=>{});
  }catch(e){
    say(navigator.onLine||st.auto&&!download?'No se pudo sacar el fondo: '+e.message+'. Probá de nuevo o con una foto más chica.':'Sin conexión: para la descarga hace falta internet.');
  }
  photoBusy=false;$('getmodel').disabled=false;stage.classList.remove('working');
  if(S.tipo==='foto'){Retoque.refrescar();const q=await Recorte.estado().catch(()=>null);if(q)$('getmodel').textContent='Descargar ('+q.mb+' MB)'}
}
$('getmodel').onclick=()=>runPhoto(true);
// Una foto tiene muchísimos colores; un plano, un logo o una firma, muy pocos.
function pareceFoto(cv){
  const c=document.createElement('canvas');c.width=c.height=128;const x=c.getContext('2d',{willReadFrequently:true});
  x.fillStyle='#fff';x.fillRect(0,0,128,128);x.drawImage(cv,0,0,128,128);
  const d=x.getImageData(0,0,128,128).data,m=new Map();
  for(let i=0;i<d.length;i+=4){const k=(d[i]>>4)<<8|(d[i+1]>>4)<<4|d[i+2]>>4;m.set(k,(m.get(k)||0)+1)}
  let n=0,sum=0;for(const v of [...m.values()].sort((a,b)=>b-a)){n++;sum+=v;if(sum>=16384*.9)break}
  return n>=40;
}
function setTipo(t){
  S.tipo=t;document.querySelectorAll('#tipos button').forEach(b=>b.setAttribute('aria-pressed',b.dataset.k===t));
  $('c-color').hidden=t!=='color';$('c-foto').hidden=t!=='foto';
  $('dlall').hidden=t!=='color'||!pdf||pdf.numPages<2;
  $('zoom').hidden=t==='foto'||S.tab!=='bg';
  if(t==='nada')stage.classList.remove('picking');
  if(t==='foto'){setBg('check');stage.classList.remove('picking');$('eye').setAttribute('aria-pressed','false');if(stage.classList.contains('full'))$('zoom').click()}
  else{$('falta').hidden=true;Retoque.refrescar()}
  run();
}
function run(){
  if(!src)return;
  if(S.tipo==='foto'){runPhoto();return}
  if(S.tipo==='nada'){clearTimeout(timer);out=new ImageData(new Uint8ClampedArray(src.d),src.w,src.h);stage.classList.remove('working');show();return}
  stage.classList.add('working');
  clearTimeout(timer);
  timer=setTimeout(()=>{
    if(S.tipo!=='color')return;
    out=processImage(src,autoBg,extra);
    stage.classList.remove('working');show();
  },60);
}
function setSource(cv,espera){
  const ctx=cv.getContext('2d',{willReadFrequently:true});
  src={w:cv.width,h:cv.height,d:ctx.getImageData(0,0,cv.width,cv.height).data};srcCv=cv;
  autoBg=detectBg(src.d,src.w,src.h);
  sinRecorte();Armado.empezar();syncCrop();
  renderChips();if(!espera)run();drawCrop();
  msg.textContent=src.w+' × '+src.h+' px';
}
function renderChips(){
  const c=$('chips');c.textContent='';
  const mk=(col,label,i)=>{const e=document.createElement('span');e.className='chip';const sw=document.createElement('i');
    sw.style.background=col.t?'repeating-conic-gradient(#ccc 0 25%,#fff 0 50%) 0 0/8px 8px':hex(col);e.append(sw,document.createTextNode(label));
    if(i>=0){const x=document.createElement('button');x.type='button';x.textContent='×';x.setAttribute('aria-label','Quitar este color de la lista');x.onclick=()=>{extra.splice(i,1);renderChips();run()};e.append(x)}else e.style.paddingRight='10px';
    c.append(e)};
  if(autoBg)mk(autoBg,'Fondo: '+hex(autoBg),-1);
  extra.forEach((col,i)=>mk(col,hex(col),i));
}

/* ---------- Archivos y PDF ---------- */
async function loadFile(f){
  if(!f)return;
  base=f.name.replace(/\.[^.]+$/,'')||'plano';
  $('fname').textContent=f.name;$('aviso').textContent='';extra=[];isSample=false;
  stage.classList.add('working');
  try{
    if(f.type==='application/pdf'||/\.pdf$/i.test(f.name)){
      msg.textContent='Cargando el lector de PDF…';
      if(!window.pdfjsLib){await loadScript(PDFJS+'pdf.min.js');await loadScript(PDFJS+'pdf.worker.min.js');}
      pdf=await pdfjsLib.getDocument({data:new Uint8Array(await f.arrayBuffer()),isEvalSupported:false}).promise;
      page=1;$('pdfbox').hidden=false;$('dlall').hidden=pdf.numPages<2||S.tipo!=='color';
      await showPage();
    }else{
      pdf=null;$('pdfbox').hidden=true;$('dlall').hidden=true;
      const bmp=await createImageBitmap(f);
      const cv=document.createElement('canvas');cv.width=bmp.width;cv.height=bmp.height;cv.getContext('2d').drawImage(bmp,0,0);
      if(pasoSolo){S.tipo='color';pasoSolo=false}
      const foto=S.tipo==='color'&&pareceFoto(cv);if(foto){S.tipo='foto';pasoSolo=true}
      setSource(cv,true);setTipo(S.tipo);scrollTo(0,0); // en el celular, la foto queda arriba
      if(foto)$('aviso').textContent='Parece una foto, así que elegí esta opción. Si no lo es, tocá «Plano, logo o firma».'
    }
  }catch(e){stage.classList.remove('working');msg.textContent='No se pudo abrir el archivo: '+e.message}
}
async function renderPage(n){
  const p=await pdf.getPage(n);
  let sc=(+$('dpi').value)/72,vp=p.getViewport({scale:sc});
  const max=36e6;if(vp.width*vp.height>max){sc*=Math.sqrt(max/(vp.width*vp.height));vp=p.getViewport({scale:sc})}
  const cv=document.createElement('canvas');cv.width=Math.floor(vp.width);cv.height=Math.floor(vp.height);
  const ctx=cv.getContext('2d',{willReadFrequently:true});ctx.fillStyle='#fff';ctx.fillRect(0,0,cv.width,cv.height);
  await p.render({canvasContext:ctx,viewport:vp}).promise;
  return cv;
}
async function showPage(){
  stage.classList.add('working');
  $('pginfo').textContent='página '+page+' de '+pdf.numPages;
  $('prev').disabled=page<=1;$('next').disabled=page>=pdf.numPages;
  setSource(await renderPage(page));
}

/* ---------- Descargas ---------- */
function toBlob(cv){return new Promise(r=>cv.toBlob(r,'image/png'))}
async function offer(name,blob){
  const u=URL.createObjectURL(blob),a=document.createElement('a');a.href=u;a.download=name;document.body.append(a);a.click();a.remove();
  setTimeout(()=>URL.revokeObjectURL(u),60000);msg.textContent='Descargado: '+name;
}
const pgSfx=()=>pdf&&pdf.numPages>1?'_p'+page:'';
$('dl').onclick=async()=>{
  if(!out)return;
  Armado.aplicar(); // lo que esté a medio enderezar o recortar también va
  const fin=S.tipo==='nada'?(Armado.hayFondo()?'_con_fondo':'_editada'):Armado.hayFondo()?'_con_fondo':'_sin_fondo';
  await offer(base+pgSfx()+fin+'.png',await toBlob(Armado.componer()));
};
$('dlall').onclick=async()=>{
  if(!pdf)return;const b=$('dlall');b.disabled=true;
  try{
    if(!window.JSZip)await loadScript(ZIPJS);
    const z=new JSZip();
    for(let n=1;n<=pdf.numPages;n++){
      msg.textContent='Procesando página '+n+' de '+pdf.numPages+'…';
      const cv=await renderPage(n),d=cv.getContext('2d').getImageData(0,0,cv.width,cv.height).data;
      const s={w:cv.width,h:cv.height,d},o=processImage(s,detectBg(d,s.w,s.h),extra);
      cv.getContext('2d').putImageData(o,0,0);
      z.file(base+'_p'+n+'_sin_fondo.png',await toBlob(Armado.conFondo(cv)));
    }
    msg.textContent='Armando el ZIP…';
    await offer(base+'_sin_fondo.zip',await z.generateAsync({type:'blob'}));
  }catch(e){msg.textContent='Error: '+e.message}
  b.disabled=false;
};

/* ---------- Recortar ---------- */
const SHAPES=[['rect','Rectángulo'],['round','Redondeado'],['chamfer','Chanfle'],['pill','Cápsula'],['circle','Círculo'],['ellipse','Óvalo'],['hex','Hexágono'],['oct','Octógono'],['diamond','Rombo'],['tri','Triángulo'],['star','Estrella'],['heart','Corazón']];
const AMT={round:'Redondeo de las puntas',chamfer:'Tamaño del chanfle',star:'Profundidad de las puntas'};
const POLY={hex:[[0,.5],[.25,0],[.75,0],[1,.5],[.75,1],[.25,1]],oct:[[.29,0],[.71,0],[1,.29],[1,.71],[.71,1],[.29,1],[0,.71],[0,.29]],diamond:[[.5,0],[1,.5],[.5,1],[0,.5]],tri:[[.5,0],[1,1],[0,1]]};
function shapePath(c,x,y,w,h,shape,amt){
  const m=Math.min(w,h),a=amt/100;c.beginPath();
  const poly=p=>{p.forEach(([u,v],i)=>i?c.lineTo(x+u*w,y+v*h):c.moveTo(x+u*w,y+v*h));c.closePath()};
  const rr=r=>{r=Math.min(r,m/2);c.moveTo(x+r,y);c.arcTo(x+w,y,x+w,y+h,r);c.arcTo(x+w,y+h,x,y+h,r);c.arcTo(x,y+h,x,y,r);c.arcTo(x,y,x+w,y,r);c.closePath()};
  switch(shape){
    case 'rect':c.rect(x,y,w,h);break;
    case 'round':rr(Math.max(.01,a*m/2));break;
    case 'pill':rr(m/2);break;
    case 'chamfer':{const k=a*m/2;poly([[k/w,0],[1-k/w,0],[1,k/h],[1,1-k/h],[1-k/w,1],[k/w,1],[0,1-k/h],[0,k/h]]);break}
    case 'circle':case 'ellipse':c.ellipse(x+w/2,y+h/2,w/2,h/2,0,0,Math.PI*2);break;
    case 'star':{const inn=Math.max(.08,1-a*.9),p=[];for(let i=0;i<10;i++){const ang=-Math.PI/2+i*Math.PI/5,r=i%2?inn*.5:.5;p.push([.5+r*Math.cos(ang),.53+r*Math.sin(ang)])}poly(p);break}
    case 'heart':{const X=u=>x+u*w,Y=v=>y+v*h;c.moveTo(X(.5),Y(.28));c.bezierCurveTo(X(.5),Y(.08),X(.1),Y(-.02),X(.04),Y(.3));c.bezierCurveTo(X(0),Y(.56),X(.3),Y(.76),X(.5),Y(1));c.bezierCurveTo(X(.7),Y(.76),X(1),Y(.56),X(.96),Y(.3));c.bezierCurveTo(X(.9),Y(-.02),X(.5),Y(.08),X(.5),Y(.28));c.closePath();break}
    default:poly(POLY[shape]);
  }
}
const amtOf=s=>C.amts[s]!=null?C.amts[s]:0;
$('shapes').innerHTML=SHAPES.map(([k,l])=>`<button type="button" data-s="${k}" aria-pressed="false"><canvas width="60" height="60"></canvas>${l}</button>`).join('');
function drawIcons(){
  document.querySelectorAll('#shapes button').forEach(b=>{const cv=b.querySelector('canvas'),c=cv.getContext('2d'),s=b.dataset.s;b.setAttribute('aria-pressed',s===C.shape);
    c.clearRect(0,0,60,60);const w=s==='circle'?44:52,h=s==='circle'||s==='hex'||s==='oct'||s==='star'||s==='heart'?44:36;
    shapePath(c,30-w/2,30-h/2,w,h,s,amtOf(s)||(s==='round'?40:s==='chamfer'?40:60));c.fillStyle=getComputedStyle(b).color;c.fill()})
}
function sinRecorte(){Object.assign(C,{shape:'rect',ratio:'img',zoom:1,rot:0,px:0,py:0,flip:false,bw:0,toco:false})}
function ratio(){
  if(C.shape==='circle')return 1;
  if(C.ratio==='free')return Math.max(.01,C.fw)/Math.max(.01,C.fh);
  if(C.ratio==='img'){if(!srcCv)return 1;const q=Math.abs(((C.rot%180)+180)%180-90)<45;return q?srcCv.height/srcCv.width:srcCv.width/srcCv.height}
  const [a,b]=C.ratio.split(':').map(Number);return a/b;
}
function frame(){
  const w=ccv.clientWidth,h=ccv.clientHeight,m=Math.max(24,Math.min(w,h)*.07),R=ratio();
  let fw=Math.min(w-2*m,(h-2*m)*R),fh=fw/R;return{x:(w-fw)/2,y:(h-fh)/2,w:fw,h:fh};
}
// Dónde y de qué tamaño va la imagen. Con «Sin esquinas vacías» se agranda y se corre lo justo para tapar el marco.
function pose(img,f){
  const iw=img.width,ih=img.height,b=Math.max(f.w/iw,f.h/ih);let s=b*C.zoom,x=C.px*f.w,y=C.py*f.h;
  if(C.llena){
    const a=C.rot*Math.PI/180,co=Math.cos(a),se=Math.sin(a);
    const ex=(f.w*Math.abs(co)+f.h*Math.abs(se))/2,ey=(f.w*Math.abs(se)+f.h*Math.abs(co))/2;
    s=Math.max(s,2*ex/iw,2*ey/ih);
    const lx=Math.max(0,iw*s/2-ex),ly=Math.max(0,ih*s/2-ey);
    const u=Math.max(-lx,Math.min(lx,x*co+y*se)),v=Math.max(-ly,Math.min(ly,y*co-x*se));
    x=u*co-v*se;y=u*se+v*co;
  }
  return{s,x,y,zoom:s/b};
}
// Antes de mover con el dedo se parte de donde la imagen está de verdad.
function fijarPose(){if(!out)return;const f=frame(),p=pose(view,f);C.zoom=p.zoom;C.px=p.x/f.w;C.py=p.y/f.h}
function paintImage(c,img,f){
  const iw=img.width,ih=img.height,{s,x,y}=pose(img,f);
  c.save();c.translate(f.x+f.w/2+x,f.y+f.h/2+y);c.rotate(C.rot*Math.PI/180);if(C.flip)c.scale(-1,1);
  c.imageSmoothingQuality='high';c.drawImage(img,-iw*s/2,-ih*s/2,iw*s,ih*s);c.restore();return s;
}
function paintCrop(c,img,f,bscale,color=C.bc,fondo){
  c.save();shapePath(c,f.x,f.y,f.w,f.h,C.shape,amtOf(C.shape));c.clip();if(fondo)Armado.pintarFondo(c,f.x,f.y,f.w,f.h);paintImage(c,img,f);
  if(C.bw>0){c.lineWidth=C.bw*2*bscale;c.strokeStyle=color;c.lineJoin='round';shapePath(c,f.x,f.y,f.w,f.h,C.shape,amtOf(C.shape));c.stroke()}
  c.restore();
}
function drawCrop(){
  if(S.tab!=='crop'||!srcCv||!out)return;
  const dpr=window.devicePixelRatio||1,W=ccv.clientWidth,H=ccv.clientHeight;if(!W||!H)return;
  if(ccv.width!==Math.round(W*dpr)||ccv.height!==Math.round(H*dpr)){ccv.width=Math.round(W*dpr);ccv.height=Math.round(H*dpr)}
  const c=ccv.getContext('2d'),img=view,f=frame();
  c.setTransform(dpr,0,0,dpr,0,0);c.clearRect(0,0,W,H);
  c.globalAlpha=.28;const s=paintImage(c,img,f);c.globalAlpha=1;
  paintCrop(c,img,f,1,C.bc,true);
  // Líneas de guía para enderezar.
  c.save();c.lineWidth=1;for(const[col,d]of[['#0006',1],['#fff9',0]]){c.strokeStyle=col;c.beginPath();for(const t of[1/3,2/3]){c.moveTo(f.x+f.w*t+d,f.y);c.lineTo(f.x+f.w*t+d,f.y+f.h);c.moveTo(f.x,f.y+f.h*t+d);c.lineTo(f.x+f.w,f.y+f.h*t+d)}c.stroke()}c.restore();
  c.save();c.setLineDash([]);c.lineWidth=3;c.strokeStyle='#000a';shapePath(c,f.x,f.y,f.w,f.h,C.shape,amtOf(C.shape));c.stroke();
  c.setLineDash([7,6]);c.lineWidth=1.5;c.strokeStyle='#fff';c.stroke();
  if(!['rect','round','chamfer','pill'].includes(C.shape)){c.setLineDash([2,5]);c.strokeStyle='#ffffff80';c.strokeRect(f.x,f.y,f.w,f.h)}
  c.restore();
  let ow=f.w/s,oh=f.h/s;const k=Math.min(1,6000/Math.max(ow,oh));ow=Math.round(ow*k);oh=Math.round(oh*k);
  $('csize').textContent='Queda de '+ow+' × '+oh+' px.';
  return{f,s,ow,oh};
}
function syncCrop(){
  $('zoom2').value=C.zoom;$('zoomv').textContent=Math.round(C.zoom*100)+'%';
  if(document.activeElement!==$('rot')||Math.abs(C.rot-cuarto)>45)cuarto=Math.round(C.rot/90)*90;
  $('rot').value=C.rot-cuarto;$('rotv').textContent=(Math.round((C.rot-cuarto)*10)/10).toLocaleString('es-AR')+'°';
  $('aplicar').disabled=$('center').disabled=!C.toco;$('llena').checked=C.llena;Armado.refrescar();
  $('flip').setAttribute('aria-pressed',C.flip);
  const has=AMT[C.shape];$('amtbox').hidden=!has;if(has){$('amtl').textContent=AMT[C.shape];$('amt').value=amtOf(C.shape);$('amtv').textContent=amtOf(C.shape)+'%'}
  $('ratio').value=C.ratio;$('ratio').disabled=C.shape==='circle';$('freebox').hidden=C.ratio!=='free'||C.shape==='circle';$('fw').value=C.fw;$('fh').value=C.fh;
  $('bw').value=C.bw;$('bwv').textContent=C.bw?C.bw+' px':'sin borde';$('bc').value=C.bc;
  drawIcons();
}
let cuarto=0; // los giros de a 90 grados van aparte del giro fino
const upd=()=>{C.toco=true;syncCrop();drawCrop();save()};
$('shapes').addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;C.shape=b.dataset.s;upd()});
$('amt').oninput=e=>{C.amts[C.shape]=+e.target.value;upd()};
$('ratio').onchange=e=>{C.ratio=e.target.value;upd()};
$('fw').oninput=e=>{C.fw=+e.target.value||1;upd()};$('fh').oninput=e=>{C.fh=+e.target.value||1;upd()};
$('zoom2').oninput=e=>{C.zoom=+e.target.value;upd()};
$('rot').oninput=e=>{C.rot=wrap(cuarto+ +e.target.value);upd()};
$('menosg').onclick=()=>{C.rot=wrap(C.rot-.5);upd()};$('masg').onclick=()=>{C.rot=wrap(C.rot+.5);upd()};
const wrap=a=>((a+180)%360+360)%360-180;
$('rl').onclick=()=>{C.rot=wrap(C.rot-90);upd()};$('rr').onclick=()=>{C.rot=wrap(C.rot+90);upd()};
$('flip').onclick=()=>{C.flip=!C.flip;upd()};
$('center').onclick=()=>{sinRecorte();syncCrop();drawCrop()};
$('bw').oninput=e=>{C.bw=+e.target.value;upd()};$('bc').oninput=e=>{C.bc=e.target.value;upd()};
$('llena').onchange=e=>{C.llena=e.target.checked;upd()};

const ptr=new Map();let last=null;
const gesture=()=>{const p=[...ptr.values()];if(p.length<2)return null;const dx=p[1].x-p[0].x,dy=p[1].y-p[0].y;return{d:Math.hypot(dx,dy),a:Math.atan2(dy,dx),cx:(p[0].x+p[1].x)/2,cy:(p[0].y+p[1].y)/2}};
function zoomAt(mx,my,r){
  const f=frame(),nz=Math.min(8,Math.max(.1,C.zoom*r));r=nz/C.zoom;
  const px=mx-(f.x+f.w/2),py=my-(f.y+f.h/2);
  C.px=(px-(px-C.px*f.w)*r)/f.w;C.py=(py-(py-C.py*f.h)*r)/f.h;C.zoom=nz;
}
ccv.addEventListener('pointerdown',e=>{fijarPose();ccv.setPointerCapture(e.pointerId);const r=ccv.getBoundingClientRect();ptr.set(e.pointerId,{x:e.clientX-r.left,y:e.clientY-r.top});last=gesture()});
ccv.addEventListener('pointermove',e=>{
  if(!ptr.has(e.pointerId))return;const r=ccv.getBoundingClientRect(),p={x:e.clientX-r.left,y:e.clientY-r.top},o=ptr.get(e.pointerId),f=frame();
  if(ptr.size===1){C.px+=(p.x-o.x)/f.w;C.py+=(p.y-o.y)/f.h;ptr.set(e.pointerId,p)}
  else{ptr.set(e.pointerId,p);const g=gesture();if(last&&g){zoomAt(g.cx,g.cy,g.d/last.d);C.px+=(g.cx-last.cx)/f.w;C.py+=(g.cy-last.cy)/f.h;C.rot=wrap(C.rot+(g.a-last.a)*180/Math.PI)}last=g}
  C.toco=true;syncCrop();drawCrop();
});
const endPtr=e=>{ptr.delete(e.pointerId);last=gesture()};
ccv.addEventListener('pointerup',endPtr);ccv.addEventListener('pointercancel',endPtr);
ccv.addEventListener('wheel',e=>{e.preventDefault();fijarPose();C.toco=true;const r=ccv.getBoundingClientRect();zoomAt(e.clientX-r.left,e.clientY-r.top,Math.exp(-e.deltaY*.0015));syncCrop();drawCrop()},{passive:false});
ccv.addEventListener('keydown',e=>{fijarPose();const f=frame(),st=e.shiftKey?40:8,mv={ArrowLeft:[-st,0],ArrowRight:[st,0],ArrowUp:[0,-st],ArrowDown:[0,st]}[e.key];
  if(mv){e.preventDefault();C.px+=mv[0]/f.w;C.py+=mv[1]/f.h;upd()}else if(e.key==='+'||e.key==='-'){zoomAt(f.x+f.w/2,f.y+f.h/2,e.key==='+'?1.1:1/1.1);upd()}});
const ro=new ResizeObserver(()=>drawCrop());ro.observe(ccv);

/* ---------- Controles generales ---------- */
$('pick').onclick=()=>{$('file').value='';$('file').click()}; // así se puede volver a elegir la misma foto
$('file').onchange=e=>loadFile(e.target.files[0]);
['dragenter','dragover'].forEach(t=>stage.addEventListener(t,e=>{e.preventDefault();stage.classList.add('over')}));
['dragleave','drop'].forEach(t=>stage.addEventListener(t,e=>{e.preventDefault();stage.classList.remove('over')}));
stage.addEventListener('drop',e=>loadFile(e.dataTransfer.files[0]));
document.addEventListener('paste',e=>{const it=[...(e.clipboardData||{}).items||[]].find(i=>i.type.startsWith('image/'));if(it)loadFile(new File([it.getAsFile()],'imagen_pegada.png',{type:it.type}))});
$('prev').onclick=()=>{if(pdf&&page>1){page--;showPage()}};
$('next').onclick=()=>{if(pdf&&page<pdf.numPages){page++;showPage()}};
$('dpi').onchange=()=>{if(pdf)showPage()};

function setTab(t){
  if(t!=='crop')Armado.aplicar();
  S.tab=t;document.querySelectorAll('.tabs button').forEach(b=>b.setAttribute('aria-selected',b.dataset.t===t));
  $('p-bg').hidden=t!=='bg';$('p-crop').hidden=t!=='crop';view.hidden=t==='crop';ccv.hidden=t!=='crop';$('zoom').hidden=t!=='bg'||S.tipo==='foto';$('falta').classList.toggle('no',t!=='bg');
  if(stage.classList.contains('full'))$('zoom').click();stage.classList.remove('picking');$('eye').setAttribute('aria-pressed','false');
  $('ver').hidden=t!=='bg';Retoque.refrescar();Armado.refrescar();
  save();if(t==='crop'){syncCrop();requestAnimationFrame(drawCrop)}
}
document.querySelectorAll('.tabs button').forEach(b=>b.onclick=()=>setTab(b.dataset.t));
const setMode=m=>{S.mode=m;document.querySelectorAll('#modes button').forEach(b=>b.setAttribute('aria-pressed',b.dataset.m===m));setBg(m==='white'?'dark':m==='black'?'light':'check');save();run()};
const setBg=b=>{S.bg=b;stage.classList.remove('dark','light','check');stage.classList.add(b);document.querySelectorAll('#bgs [data-b]').forEach(x=>x.setAttribute('aria-pressed',x.dataset.b===b));save()};
document.querySelectorAll('#modes button').forEach(b=>b.onclick=()=>setMode(b.dataset.m));
document.querySelectorAll('#bgs [data-b]').forEach(b=>b.onclick=()=>setBg(b.dataset.b));
$('zoom').onclick=()=>{const on=stage.classList.toggle('full');$('zoom').setAttribute('aria-pressed',on)};
[['tol',v=>v],['soft',v=>v],['gain',v=>(+v).toFixed(1)+'×']].forEach(([k,f])=>{
  const el=$(k),o=$(k+'v');el.value=S[k];o.textContent=f(S[k]);
  el.oninput=()=>{S[k]=+el.value;o.textContent=f(el.value);save();run()};
});
$('eye').onclick=()=>{const on=stage.classList.toggle('picking');$('eye').setAttribute('aria-pressed',on);msg.textContent=on?'Tocá el color que querés quitar en la vista previa.':''};
$('reset').onclick=()=>{extra=[];S.tol=30;S.soft=70;S.gain=1;['tol','soft','gain'].forEach(k=>{$(k).value=S[k];$(k).oninput()});renderChips();run()};
view.addEventListener('click',e=>{
  if(!stage.classList.contains('picking')||!src)return;
  const r=view.getBoundingClientRect(),sc=Math.min(r.width/src.w,r.height/src.h),ox=(r.width-src.w*sc)/2,oy=(r.height-src.h*sc)/2;
  const x=Math.floor((e.clientX-r.left-ox)/sc),y=Math.floor((e.clientY-r.top-oy)/sc);
  if(x<0||y<0||x>=src.w||y>=src.h)return;
  const i=(y*src.w+x)*4;extra.push({r:src.d[i],g:src.d[i+1],b:src.d[i+2]});
  stage.classList.remove('picking');$('eye').setAttribute('aria-pressed','false');msg.textContent='Color agregado.';
  renderChips();run();
});

function sample(){
  const cv=document.createElement('canvas'),w=1100,h=620;cv.width=w;cv.height=h;const c=cv.getContext('2d');
  c.fillStyle='#fff';c.fillRect(0,0,w,h);c.strokeStyle='#000';c.fillStyle='#000';c.lineWidth=3;
  c.strokeRect(90,80,820,440);c.strokeRect(90,80,180,440);c.strokeRect(910,80,120,200);
  c.fillStyle='#1d9bf0';c.fillRect(300,110,580,380);c.strokeRect(300,110,580,380);c.fillStyle='#000';
  c.lineWidth=1.5;for(let y=150;y<470;y+=28)for(let x=330;x<860;x+=26)c.strokeRect(x,y,16,14);
  c.lineWidth=2;c.beginPath();c.moveTo(90,560);c.lineTo(910,560);c.moveTo(90,550);c.lineTo(90,570);c.moveTo(910,550);c.lineTo(910,570);c.stroke();
  c.font='600 22px Inter,sans-serif';c.textAlign='center';c.fillText('47,00 m',500,552);c.fillText('Plataforma',180,300);c.fillText('Baños',970,185);
  c.font='700 26px Inter,sans-serif';c.fillStyle='#fff';c.fillText('AUDITORIO',590,305);
  c.fillStyle='#000';c.font='500 18px Inter,sans-serif';c.textAlign='left';c.fillText('Plano de ejemplo',90,60);
  setSource(cv);$('fname').textContent='Mostrando un plano de ejemplo. Elegí tu archivo, arrastralo acá o pegalo.';
}

// Se llama al final de la página, cuando ya cargó retoque.js.
function arrancar(){
  {const bg=S.bg;setMode(S.mode);setBg(bg)}
  sample();setTipo(S.tipo);
  document.querySelectorAll('#tipos button').forEach(b=>b.onclick=()=>{pasoSolo=false;$('aviso').textContent='';setTipo(b.dataset.k);save()});
  setTab('bg');
}
