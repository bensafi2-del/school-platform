// Local student-list import: camera/photos, PDF and Excel. No OCR server or database migration.
S.studentImport = {busy:false, rows:[], status:'', errors:[], files:[]};

function studentListImportHtml(){
  const x=S.studentImport;
  let panel='<div class="card"><h3>استيراد قائمة التلاميذ من صورة أو ملف</h3>'+
    '<p class="note">يدعم صورة من الهاتف أو الكاميرا أو PDF أو Excel. تتم القراءة داخل المتصفح، ولا يُحفظ أي تلميذ قبل مراجعة الجدول والموافقة.</p>'+
    '<div class="gi-drop"><div class="fgrid">'+
    '<label class="f">اختيار صورة أو PDF أو Excel<input id="si_files" type="file" multiple accept="image/*,.pdf,.xlsx,.xls,.csv"></label>'+
    '<label class="f">التقاط صورة بالكاميرا<input id="si_camera" type="file" accept="image/*" capture="environment"></label>'+
    '</div><div class="row" style="margin-top:12px"><button class="btn" '+(x.busy?'disabled':'')+' onclick="processStudentListImport()">قراءة القائمة ومعاينتها</button>'+
    '<span class="note">حتى 5 ملفات، 15 ميغابايت لكل ملف.</span></div></div>';
  if(x.status) panel+='<div class="notice" style="margin-top:12px">'+esc(x.status)+'</div>';
  if(x.errors.length) panel+='<div class="warnbox">'+x.errors.map(esc).join('<br>')+'</div>';
  if(x.busy) panel+='<div class="notice"><span class="spin"></span> جارٍ تجهيز الملفات وقراءتها على جهازك…</div>';
  if(x.rows.length) panel+=studentListPreviewHtml();
  return panel+'</div>';
}
function siNorm(s){
  return String(s||'').toLowerCase().normalize('NFKC').replace(/[أإآٱ]/g,'ا').replace(/ى/g,'ي').replace(/[ًٌٍَُِّْـ]/g,'').replace(/[٠-٩]/g,d=>String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))).replace(/\s+/g,' ').trim();
}
function siDate(v){
  if(v==null||v==='') return '';
  if(v instanceof Date && !isNaN(v)) return v.toISOString().slice(0,10);
  if(typeof v==='number' && v>15000 && v<90000){
    const d=new Date(Date.UTC(1899,11,30)+v*86400000);
    return d.toISOString().slice(0,10);
  }
  const s=String(v).trim();
  let m=s.match(/^(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{4})$/);
  if(m){let a=+m[1],b=+m[2],y=+m[3];let day=a>12?a:b>12?b:a,month=a>12?b:b>12?a:b;return y+'-'+String(month).padStart(2,'0')+'-'+String(day).padStart(2,'0');}
  m=s.match(/^(\d{4})[\/.\-](\d{1,2})[\/.\-](\d{1,2})$/);
  if(m)return m[1]+'-'+String(+m[2]).padStart(2,'0')+'-'+String(+m[3]).padStart(2,'0');
  return '';
}
function siSex(v){
  const s=siNorm(v);
  if(/^(ذكر|ولد|ذكرى|m|male|garcon|garçon)$/.test(s)) return 'ذكر';
  if(/^(انثي|انثى|بنت|f|female|fille)$/.test(s)) return 'أنثى';
  return '';
}
function siRow(last,first,birth,sex,source){
  return {last_name:String(last||'').trim(),first_name:String(first||'').trim(),birth_date:siDate(birth),sex:siSex(sex),source:source||'',selected:true};
}
function siLoadScript(src, test){
  if(test()) return Promise.resolve();
  const key='__si_'+src;
  if(window[key]) return window[key];
  window[key]=new Promise((resolve,reject)=>{
    const s=document.createElement('script');s.src=src;s.async=true;
    s.onload=()=>test()?resolve():reject(new Error('تعذر تهيئة مكتبة قراءة الملف.'));
    s.onerror=()=>reject(new Error('تعذر تحميل مكتبة القراءة. تحقق من اتصال الإنترنت ثم أعد المحاولة.'));
    document.head.appendChild(s);
  }).catch(e=>{window[key]=null;throw e;});
  return window[key];
}
async function siLoadXlsx(){
  await siLoadScript('https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js',()=>!!window.XLSX);
}
async function siLoadPdf(){
  await siLoadScript('https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js',()=>!!window.pdfjsLib);
  window.pdfjsLib.GlobalWorkerOptions.workerSrc='https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
}
async function siLoadOcr(){
  await siLoadScript('https://cdn.jsdelivr.net/npm/tesseract.js@7.0.0/dist/tesseract.min.js',()=>!!(window.Tesseract&&window.Tesseract.createWorker));
}
function siHeaderMap(headers){
  const h=headers.map(v=>siNorm(v));
  const find=tests=>h.findIndex(v=>tests.some(t=>v.includes(t)));
  return {last:find(['اللقب','اللقب العائلي','nom','surname','family']),first:find(['الاسم','الاسم الشخصي','prenom','prénom','first name','given']),birth:find(['تاريخ الميلاد','تاريخ الازدياد','date de naissance','birth']),sex:find(['الجنس','النوع','sexe','sex']),no:find(['الرقم','رقم','رقم الترتيب','n°','num'])};
}
async function siReadExcel(file){
  await siLoadXlsx();
  const data=new Uint8Array(await file.arrayBuffer());
  const wb=XLSX.read(data,{type:'array',cellDates:true});
  const rows=[];
  wb.SheetNames.forEach(sheet=>{
    const matrix=XLSX.utils.sheet_to_json(wb.Sheets[sheet],{header:1,defval:'',raw:true});
    let headerAt=-1,map=null;
    for(let i=0;i<Math.min(matrix.length,15);i++){
      const m=siHeaderMap(matrix[i]);
      if(m.last>=0&&m.first>=0){headerAt=i;map=m;break;}
    }
    if(headerAt<0) throw new Error('لم أجد في ورقة Excel عمودَي «اللقب» و«الاسم». أضف عناوين الأعمدة ثم أعد الاستيراد.');
    for(let i=headerAt+1;i<matrix.length;i++){
      const r=matrix[i];const last=r[map.last],first=r[map.first];
      if(!String(last||'').trim()&&!String(first||'').trim()) continue;
      rows.push(siRow(last,first,map.birth>=0?r[map.birth]:'',map.sex>=0?r[map.sex]:'',file.name+' — '+sheet+' — صف '+(i+1)));
    }
  });
  return rows;
}
function siEnhanceCanvas(source){
  const scale=Math.min(2.5,3200/Math.max(source.width,source.height));
  const canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(source.width*scale));canvas.height=Math.max(1,Math.round(source.height*scale));
  const ctx=canvas.getContext('2d',{willReadFrequently:true});ctx.drawImage(source,0,0,canvas.width,canvas.height);
  const im=ctx.getImageData(0,0,canvas.width,canvas.height),d=im.data;let total=0;for(let i=0;i<d.length;i+=16)total+=(d[i]+d[i+1]+d[i+2])/3;
  const dark=total/(d.length/16)<118;
  for(let i=0;i<d.length;i+=4){let y=.299*d[i]+.587*d[i+1]+.114*d[i+2];if(dark)y=255-y;y=y<128?Math.max(0,y*.72):Math.min(255,128+(y-128)*1.35);d[i]=d[i+1]=d[i+2]=y;}
  ctx.putImageData(im,0,0);return canvas;
}
async function siCanvasFromImage(file){
  const url=URL.createObjectURL(file);
  try{const img=new Image();await new Promise((res,rej)=>{img.onload=res;img.onerror=()=>rej(new Error('تعذر فتح الصورة '+file.name));img.src=url;});
    const source=document.createElement('canvas');source.width=img.naturalWidth;source.height=img.naturalHeight;source.getContext('2d').drawImage(img,0,0);return siEnhanceCanvas(source);
  }finally{URL.revokeObjectURL(url);}
}
async function siPdfCanvases(file){
  await siLoadPdf();
  const pdf=await pdfjsLib.getDocument({data:new Uint8Array(await file.arrayBuffer())}).promise;
  if(pdf.numPages>10) throw new Error('ملف PDF يتجاوز 10 صفحات. قسّمه إلى ملفات أصغر.');
  const out=[];
  for(let p=1;p<=pdf.numPages;p++){
    const page=await pdf.getPage(p),viewport=page.getViewport({scale:2});
    const canvas=document.createElement('canvas');canvas.width=Math.ceil(viewport.width);canvas.height=Math.ceil(viewport.height);
    await page.render({canvasContext:canvas.getContext('2d'),viewport}).promise;out.push({canvas,page:p});
  }
  return out;
}
function siOcrRows(data,filename,page){
  const words=(data.words||[]).filter(w=>String(w.text||'').trim()&&(!Number.isFinite(w.confidence)||w.confidence>8)&&w.bbox);
  const median=a=>{if(!a.length)return 18;const s=a.slice().sort((x,y)=>x-y);return s[Math.floor(s.length/2)];};
  const lineH=median(words.map(w=>Math.max(8,w.bbox.y1-w.bbox.y0))),lines=[];
  words.slice().sort((a,b)=>((a.bbox.y0+a.bbox.y1)-(b.bbox.y0+b.bbox.y1))||b.bbox.x0-a.bbox.x0).forEach(w=>{
    const y=(w.bbox.y0+w.bbox.y1)/2;let line=lines.filter(l=>Math.abs(l.y-y)<lineH*1.15).sort((a,b)=>Math.abs(a.y-y)-Math.abs(b.y-y))[0];
    if(!line){line={y,words:[]};lines.push(line);}line.words.push(w);line.y=line.words.reduce((n,q)=>n+(q.bbox.y0+q.bbox.y1)/2,0)/line.words.length;
  });
  lines.sort((a,b)=>a.y-b.y);
  const header=lines.find(l=>l.words.some(w=>/اللقب|surname|nom/i.test(w.text))&&l.words.some(w=>/الاسم|prenom|prénom|first/i.test(w.text)));
  let lastX=null,firstX=null;
  if(header)header.words.forEach(w=>{const t=siNorm(w.text),x=(w.bbox.x0+w.bbox.x1)/2;if(/اللقب|surname|nom/.test(t))lastX=x;if(/الاسم|prenom|first/.test(t))firstX=x;});
  const result=[];
  lines.forEach((line,idx)=>{
    if(line===header)return;
    const ws=line.words.slice().sort((a,b)=>b.bbox.x0-a.bbox.x0),textWords=ws.filter(w=>!/^\d{1,4}$/.test(String(w.text).trim())&&!/^[-|:؛،.]+$/.test(String(w.text).trim()));
    if(!textWords.length)return;
    let last='',first='',birth='',sex='';
    ws.forEach(w=>{const t=String(w.text||'').trim();if(/^(ذكر|أنثى|انثى|ولد|بنت|m|f|male|female)$/i.test(t))sex+=' '+t;const dm=t.match(/\d{1,2}[/.\\-]\d{1,2}[/.\\-]\d{2,4}/);if(dm)birth+=' '+dm[0];});
    if(lastX!==null&&firstX!==null){textWords.forEach(w=>{const x=(w.bbox.x0+w.bbox.x1)/2;if(Math.abs(x-lastX)<=Math.abs(x-firstX))last+=' '+w.text;else first+=' '+w.text;});}
    else{
      const clusters=[];
      textWords.forEach(w=>{const x0=w.bbox.x0,x1=w.bbox.x1;let cl=clusters.find(q=>Math.min(Math.abs(x1-q.minX),Math.abs(x0-q.maxX),Math.abs(x0-q.minX))<Math.max(18,lineH*1.05));if(!cl){cl={words:[],minX:x0,maxX:x1};clusters.push(cl);}cl.words.push(w);cl.minX=Math.min(cl.minX,x0);cl.maxX=Math.max(cl.maxX,x1);});
      clusters.sort((a,b)=>b.maxX-a.maxX);
      if(clusters.length>=2){last=clusters[0].words.sort((a,b)=>b.bbox.x0-a.bbox.x0).map(w=>w.text).join(' ');first=clusters.slice(1).sort((a,b)=>a.maxX-b.maxX).map(q=>q.words.sort((a,b)=>b.bbox.x0-a.bbox.x0).map(w=>w.text).join(' ')).join(' ');}
      else{const t=textWords.map(w=>w.text);if(t.length>=2){last=t[0];first=t.slice(1).join(' ');}}
    }
    last=last.trim();first=first.trim();if(!last&&!first)return;
    if(/^(اللقب|الاسم|رقم|الجنس|تاريخ)$/.test(siNorm(last+' '+first)))return;
    result.push(siRow(last,first,birth,sex,filename+' — صفحة '+page+' — سطر '+(idx+1)));
  });
  if(result.length)return result;
  return String(data.text||'').split(/\r?\n/).map((line,i)=>{const s=line.trim().replace(/^\d{1,4}[.)、-]?\s*/,'');const t=s.split(/\s+/).filter(Boolean);if(t.length<2||/اللقب|الاسم|رقم|الجنس/.test(siNorm(s)))return null;return siRow(t[0],t.slice(1).join(' '),'','',filename+' — صفحة '+page+' — سطر '+(i+1));}).filter(Boolean);
}
async function processStudentListImport(){
  const files=[...Array.from(($('si_files')&&$('si_files').files)||[]),...Array.from(($('si_camera')&&$('si_camera').files)||[])];
  if(!files.length)return say('اختر صورة أو PDF أو ملف Excel أولًا.',false);
  if(files.length>5)return say('الحد الأقصى خمسة ملفات في المرة الواحدة.',false);
  if(files.some(f=>f.size>15*1024*1024))return say('حجم الملف الواحد يجب ألا يتجاوز 15 ميغابايت.',false);
  const g=curG();if(!g)return say('اختر فوجًا أولًا.',false);
  S.studentImport={busy:true,rows:[],status:'جارٍ تجهيز القراءة محليًا…',errors:[],files:files.map(f=>f.name)};render();
  let worker=null;const collected=[];
  try{
    for(const file of files){
      const ext=(file.name.split('.').pop()||'').toLowerCase();
      if(['xlsx','xls','csv'].includes(ext)){collected.push(...await siReadExcel(file));continue;}
      await siLoadOcr();
      if(ext==='pdf'||file.type==='application/pdf'){
        const pages=await siPdfCanvases(file);
        if(!worker)worker=await Tesseract.createWorker('ara+fra+eng',1,{workerPath:'https://cdn.jsdelivr.net/npm/tesseract.js@7.0.0/dist/worker.min.js',langPath:'https://tessdata.projectnaptha.com/4.0.0'});
        await worker.setParameters({preserve_interword_spaces:'1',tessedit_pageseg_mode:'6',user_defined_dpi:'300'});
        for(const item of pages){const result=await worker.recognize(item.canvas);collected.push(...siOcrRows(result.data,file.name,item.page));item.canvas.width=1;item.canvas.height=1;}
      }else if(file.type.startsWith('image/')){
        const canvas=await siCanvasFromImage(file);
        if(!worker)worker=await Tesseract.createWorker('ara+fra+eng',1,{workerPath:'https://cdn.jsdelivr.net/npm/tesseract.js@7.0.0/dist/worker.min.js',langPath:'https://tessdata.projectnaptha.com/4.0.0'});
        await worker.setParameters({preserve_interword_spaces:'1',tessedit_pageseg_mode:'6',user_defined_dpi:'300'});
        const result=await worker.recognize(canvas);collected.push(...siOcrRows(result.data,file.name,1));canvas.width=1;canvas.height=1;
      }else throw new Error('نوع الملف غير مدعوم: '+file.name);
    }
    const seen=new Set();
    collected.forEach(r=>{
      const key=siNorm(r.last_name)+'|'+siNorm(r.first_name);
      r.duplicate=seen.has(key)||S.students.some(s=>s.group_id===g.id&&siNorm(s.last_name)+'|'+siNorm(s.first_name)===key);
      seen.add(key);
    });
    S.studentImport.rows=collected;
    S.studentImport.status='اكتملت القراءة. راجع اللقب والاسم والتاريخ والجنس وصحح أي خطأ. لم يُحفظ أي تلميذ.';
    if(!collected.length)S.studentImport.errors=['لم تُستخرج أسماء واضحة. جرّب صورة أوضح، أو استخدم ملف Excel بعناوين «اللقب» و«الاسم».'];
  }catch(e){S.studentImport.errors=[e.message||String(e)];S.studentImport.status='لم تكتمل القراءة.';}
  finally{if(worker)try{await worker.terminate();}catch(e){}S.studentImport.busy=false;render();}
}
function studentListPreviewHtml(){
  const rows=S.studentImport.rows;
  let out='<div style="margin-top:14px"><div class="row sb"><b>معاينة التلاميذ ('+rows.length+')</b><span class="note">يمكنك تعديل البيانات أو حذف أي صف.</span></div><div class="tw gi-preview"><table><tr><th>اعتماد</th><th>اللقب</th><th>الاسم</th><th>تاريخ الميلاد</th><th>الجنس</th><th>المصدر والتنبيه</th><th></th></tr>';
  rows.forEach((r,i)=>{
    out+='<tr class="'+(r.duplicate?'gi-row-low':'')+'"><td><input class="gi-check" type="checkbox" '+(r.selected?'checked':'')+' onchange="siEdit('+i+',\'selected\',this.checked)"></td>'+
      '<td><input class="wide" value="'+esc(r.last_name)+'" onchange="siEdit('+i+',\'last_name\',this.value)"></td>'+
      '<td><input class="wide" value="'+esc(r.first_name)+'" onchange="siEdit('+i+',\'first_name\',this.value)"></td>'+
      '<td><input type="date" value="'+esc(r.birth_date)+'" onchange="siEdit('+i+',\'birth_date\',this.value)"></td>'+
      '<td><select onchange="siEdit('+i+',\'sex\',this.value)"><option value="">غير محدد</option><option '+(r.sex==='ذكر'?'selected':'')+'>ذكر</option><option '+(r.sex==='أنثى'?'selected':'')+'>أنثى</option></select></td>'+
      '<td><span class="gi-source">'+esc(r.source)+(r.duplicate?' — اسم مكرر، تحقق منه':'')+'</span></td>'+
      '<td><button class="btn danger sm" onclick="siRemove('+i+')">حذف</button></td></tr>';
  });
  out+='</table></div><div class="row" style="margin-top:12px"><button class="btn" onclick="saveStudentListImport()">حفظ التلاميذ المعتمدين</button><button class="btn ghost" onclick="S.studentImport.rows=[];S.studentImport.status=\'تم إلغاء المعاينة.\';render()">إلغاء المعاينة</button></div><p class="note">تاريخ الميلاد والجنس مطلوبان في قاعدة البيانات الحالية؛ أكمل الحقول الناقصة قبل الحفظ. الأسماء المتشابهة لا تُدمج تلقائيًا.</p></div>';
  return out;
}
function siEdit(i,k,v){const r=S.studentImport.rows[i];if(!r)return;r[k]=k==='birth_date'?v:k==='selected'?!!v:k==='sex'?v:String(v);if(k==='last_name'||k==='first_name'){const g=curG();const key=siNorm(r.last_name)+'|'+siNorm(r.first_name);r.duplicate=S.students.some(s=>s.group_id===g.id&&siNorm(s.last_name)+'|'+siNorm(s.first_name)===key)||S.studentImport.rows.some((x,j)=>j!==i&&siNorm(x.last_name)+'|'+siNorm(x.first_name)===key);}}
function siRemove(i){S.studentImport.rows.splice(i,1);render();}
async function saveStudentListImport(){
  const g=curG();if(!g)return say('اختر فوجًا أولًا.',false);
  const rows=S.studentImport.rows.filter(r=>r.selected);
  if(!rows.length)return say('حدد تلميذًا واحدًا على الأقل.',false);
  for(const r of rows){
    if(!r.last_name.trim()||!r.first_name.trim())return say('أكمل اللقب والاسم في كل الصفوف المعتمدة.',false);
    if(!r.birth_date)return say('أكمل تاريخ الميلاد في كل الصفوف المعتمدة؛ فهو حقل مطلوب.',false);
    if(!['ذكر','أنثى'].includes(r.sex))return say('حدد الجنس في كل الصفوف المعتمدة.',false);
    if(r.birth_date>new Date().toISOString().slice(0,10))return say('يوجد تاريخ ميلاد في المستقبل؛ صححه قبل الحفظ.',false);
  }
  const duplicateRows=rows.filter(r=>r.duplicate);
  if(duplicateRows.length&&!confirm('يوجد '+duplicateRows.length+' اسم متشابه أو مكرر. قد يكونون تلاميذ مختلفين. هل راجعتهم وتريد المتابعة؟'))return;
  if(!confirm('سيتم إضافة '+rows.length+' تلميذًا إلى الفوج «'+g.name+'». لن يتم تعديل التلاميذ الموجودين. هل تؤكد الحفظ؟'))return;
  S.studentImport.busy=true;S.studentImport.status='جارٍ حفظ التلاميذ…';render();
  try{
    let number=Math.max(0,...S.students.filter(s=>s.group_id===g.id).map(s=>Number(s.list_number)||0))+1;
    const payload=rows.map(r=>({school_id:S.school.id,group_id:g.id,list_number:number++,first_name:r.first_name.trim(),last_name:r.last_name.trim(),birth_date:r.birth_date,sex:r.sex}));
    const {data,error}=await sb.from('students').insert(payload).select();
    if(error)throw error;
    S.students.push(...(data||[]));S._dirty=true;
    S.studentImport.rows=[];S.studentImport.status='تمت إضافة '+(data||[]).length+' تلميذًا بنجاح.';S.studentImport.errors=[];
    say('تم استيراد '+(data||[]).length+' تلميذًا بنجاح.');render();
  }catch(e){S.studentImport.errors=['تعذر حفظ القائمة: '+(e.message||String(e))];S.studentImport.status='لم يتم تأكيد اكتمال الحفظ؛ راجع الرسالة وحاول مجددًا.';S.studentImport.busy=false;render();}
}
