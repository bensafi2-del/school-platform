// Smart grade import UI and review flow.
// This module intentionally keeps OCR files in the browser until upload; the service is configured separately.
S.gradeImport = {
  processing: false,
  rows: [],
  documents: [],
  roster: [],
  groupId: '',
  subjectId: '',
  status: '',
  errors: [],
  progress: 0
};
function gradeImportSelection() {
  if (S.role === 'teacher') {
    const select = $('gi_assign');
    const selected = select ? select.value : (S.ta.key || '');
    const a = S.assigns.find(x => akey(x) === selected) || S.assigns[0] || null;
    return a ? {schoolId:a.a_school, groupId:a.a_group, subjectId:a.a_subject} : null;
  }
  const groupId = $('gi_group') ? $('gi_group').value : (S.gradeImport.groupId || S.gid || (S.groups[0] && S.groups[0].id));
  const group = S.groups.find(g => g.id === groupId);
  const subjects = S.subjects.filter(s => !group || s.levels.includes(group.level));
  const subjectId = $('gi_subject') ? $('gi_subject').value : (S.gradeImport.subjectId || (subjects[0] && subjects[0].id));
  return S.school && groupId && subjectId ? {schoolId:S.school.id, groupId, subjectId} : null;
}

function gradeImportRoster(groupId) {
  if (S.role === 'teacher') return (S.gradeImport.roster || []).map(s => ({
    id:s.r_student || s.student_id || s.id,
    no:s.r_no || s.list_number,
    first:s.r_first || s.first_name,
    last:s.r_last || s.last_name
  }));
  return S.students.filter(s => s.group_id === groupId && s.status === 'مسجل')
    .map(s => ({id:s.id, no:s.list_number, first:s.first_name, last:s.last_name}));
}

function gradeImportHtml() {
  const a = S.gradeImport;
  let choose = '';
  if (S.role === 'teacher') {
    if (!S.assigns.length) {
      choose = '<div class="warnbox">لا توجد تعيينات نشطة. اطلب من المدير تعيينك على مادة وفوج أولًا.</div>';
    } else {
      const selectedAssignment = S.assigns.find(x => akey(x) === S.ta.key) || S.assigns[0];
      const active = akey(selectedAssignment);
      choose = '<label class="f">المادة والفوج المسند<select id="gi_assign" onchange="S.ta.key=this.value;S.gradeImport.rows=[];S.gradeImport.documents=[];render()">';
      S.assigns.forEach(x => {
        choose += '<option value="' + esc(akey(x)) + '"' + (akey(x) === active ? ' selected' : '') + '>' +
          esc(x.a_subject_name) + ' — ' + esc(x.a_group_name) + '</option>';
      });
      choose += '</select></label>';
    }
  } else {
    const groupId = a.groupId || S.gid || (S.groups[0] && S.groups[0].id) || '';
    const group = S.groups.find(g => g.id === groupId);
    const subjects = S.subjects.filter(s => !group || s.levels.includes(group.level));
    const subjectId = a.subjectId || (subjects[0] && subjects[0].id) || '';
    choose = '<label class="f">الفوج<select id="gi_group" onchange="S.gradeImport.groupId=this.value;S.gradeImport.subjectId=\'\';S.gradeImport.rows=[];render()">';
    S.groups.forEach(g => {
      choose += '<option value="' + esc(g.id) + '"' + (g.id === groupId ? ' selected' : '') + '>' + esc(g.name) + '</option>';
    });
    choose += '</select></label><label class="f">المادة<select id="gi_subject" onchange="S.gradeImport.subjectId=this.value">';
    subjects.forEach(s => {
      choose += '<option value="' + esc(s.id) + '"' + (s.id === subjectId ? ' selected' : '') + '>' + esc(s.name) + '</option>';
    });
    choose += '</select></label>';
  }

  let summaries = '';
  a.documents.forEach(d => {
    const c = d.classification || {};
    summaries += '<div class="notice"><span><b>' + esc(d.filename) + '</b> — ' +
      (c.is_grade_sheet ? 'مؤشرات كشف نقاط' : 'تعذر تأكيد أنه كشف نقاط') +
      ' · مؤشر مبدئي ' + Math.round((c.confidence || 0) * 100) + '%<br>' +
      esc((c.reasons || []).join(' ')) + '</span></div>';
  });
  const status = a.status ? '<div class="notice">' + esc(a.status) + '</div>' : '';
  const errors = a.errors.length ? '<div class="warnbox">' + a.errors.map(esc).join('<br>') + '</div>' : '';
  const rows = a.rows.length ? gradeImportRowsHtml() :
    '<div class="empty"><b>لم تُحلل صور بعد</b>التقط صورة واضحة لكشف النقاط أو اختر صورة من جهازك.</div>';
  const requiresDocumentConfirmation = a.documents.some(d =>
    !d.classification || !d.classification.is_grade_sheet || d.classification.review_required
  );
  const documentConfirmation = requiresDocumentConfirmation && a.rows.length
    ? '<div class="warnbox"><label class="row"><input id="gi_confirm_document" class="gi-check" type="checkbox">راجعت الصورة وأؤكد أنها كشف علامات صالح للاستيراد.</label></div>'
    : '';

  return '<div class="card"><h3>' + ic('camera') + 'استيراد العلامات بالتصوير</h3>' +
    '<p class="note">اختر الفوج والمادة، ثم صوّر كشف النقاط أو ارفع صورة له. تتم قراءة الصورة داخل المتصفح على جهازك؛ لا تُرفع صورة التلاميذ إلى خادم OCR. في أول استعمال يحتاج الجهاز إلى تنزيل محرك القراءة ونماذج العربية والفرنسية والإنجليزية.</p>' +
    '<div class="gi-controls">' + choose + '</div>' +
    '<div class="gi-drop" style="margin-top:14px"><div class="gi-controls">' +
    '<label class="f">التقاط صورة بالكاميرا<input id="gi_camera" type="file" accept="image/*" capture="environment" multiple></label>' +
    '<label class="f">اختيار صور من الجهاز<input id="gi_files" type="file" accept="image/*" multiple></label></div>' +
    '<p class="note">يدعم هذا المسار الصور JPG وPNG وWebP وغيرها من صور الهاتف. ارفع صورة مستقيمة وواضحة، مع ظهور الجدول كاملًا. ملفات PDF وWord وExcel ليست ضمن مسار المعالجة المحلي الحالي.</p>' +
    '<div id="gi_progress_wrap" class="' + (a.processing ? '' : 'hidden') + '" style="margin-top:10px"><div id="gi_progress_text" class="note">' + esc(a.status || 'جارٍ تجهيز محرك القراءة…') + '</div><progress id="gi_progress_bar" max="100" value="' + Number(a.progress || 0) + '" style="width:100%"></progress></div>' +
    '<button class="btn" style="margin-top:8px" onclick="previewGradeImport()" ' + (a.processing ? 'disabled' : '') + '>' +
    (a.processing ? 'جارٍ قراءة الصور على جهازك…' : 'قراءة الصور وعرض المعاينة') + '</button></div>' + status + errors + summaries + '</div>' +
    '<div class="card"><div class="row sb"><h3>' + ic('edit') + 'مراجعة العلامات المستخرجة</h3><div class="row">' +
    '<span class="tag">' + a.rows.length + ' صف</span><button class="btn gold sm" onclick="commitGradeImport()" ' +
    (a.processing || !a.rows.length ? 'disabled' : '') + '>اعتماد وحفظ المحدد</button></div></div>' +
    (a.rows.length ? '<div class="notice">طابق كل صف مع التلميذ الصحيح، راجع العلامات ومصدرها، ثم حدد الصفوف التي توافق على حفظها. لا يُحفظ شيء تلقائيًا. قد يتم حفظ الصفوف السابقة إذا تعذر حفظ صف لاحق لأن النظام الحالي يحفظ كل حقل باستدعاء مستقل.</div>' : '') +
    documentConfirmation + '<div class="gi-preview">' + rows + '</div></div>';
}

function giNormalizeDigits(value) {
  return String(value == null ? '' : value)
    .replace(/[٠-٩]/g, digit => String('٠١٢٣٤٥٦٧٨٩'.indexOf(digit)))
    .replace(/[۰-۹]/g, digit => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(digit)))
    .replace(/[٫٬،]/g, '.');
}

function giNormalizeText(value) {
  return String(value || '').normalize('NFKD').toLowerCase()
    .replace(/[\u064B-\u065F\u0670]/g, '')
    .replace(/ـ/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/[ى]/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim().replace(/\s+/g, ' ');
}

function giFieldHits(text) {
  const value = giNormalizeText(text);
  const patterns = {
    cc: ['التقويم المستمر', 'المراقبه المستمره', 'مراقبه مستمره', 'controle continu', 'continuous assessment'],
    f1: ['الفرض الاول', 'الفرض 1', 'فرض 1', 'devoir 1', '1er devoir', 'premier devoir', 'controle 1'],
    f2: ['الفرض الثاني', 'الفرض 2', 'فرض 2', 'devoir 2', '2eme devoir', 'deuxieme devoir', 'controle 2'],
    ex: ['الاختبار', 'الامتحان', 'اختبار', 'امتحان', 'examen', 'epreuve', 'composition', 'test final']
  };
  const hits = [];
  Object.keys(patterns).forEach(field => {
    const positions = patterns[field].map(term => value.indexOf(giNormalizeText(term))).filter(n => n >= 0);
    const abbreviation = new RegExp('(^| )' + field + '( |$)').exec(value);
    if (positions.length || abbreviation) hits.push({field, index: positions.length ? Math.min(...positions) : abbreviation.index});
  });
  return hits.sort((a, b) => a.index - b.index).map(hit => hit.field);
}

function giExtractNumbers(line) {
  const normalized = giNormalizeDigits(line);
  const matches = normalized.match(/\d{1,2}(?:[.,]\d{1,2})?/g) || [];
  return matches.map(token => Number(token.replace(',', '.'))).filter(n => Number.isFinite(n) && n >= 0 && n <= 20);
}

function giParseOcrText(text, filename, imageConfidence) {
  const lines = String(text || '').split(/\r?\n/).map(line => line.trim()).filter(Boolean);
  const headerStart = lines.findIndex(line => giFieldHits(line).length > 0);
  const fields = [];
  let headerEnd = -1;
  if (headerStart >= 0) {
    for (let i = headerStart; i < Math.min(lines.length, headerStart + 8); i++) {
      const hits = giFieldHits(lines[i]);
      if (hits.length) {
        hits.forEach(field => { if (!fields.includes(field)) fields.push(field); });
        headerEnd = i;
      } else if (headerEnd >= 0 && giExtractNumbers(lines[i]).length >= 2) {
        break;
      }
    }
  }

  const rows = [];
  const startAt = headerEnd >= 0 ? headerEnd + 1 : 0;
  for (let i = startAt; i < lines.length; i++) {
    const line = lines[i];
    if (headerEnd < 0 && giFieldHits(line).length) continue;
    const originalValues = giExtractNumbers(line);
    if (originalValues.length < 2) continue;

    const grades = {cc:null, f1:null, f2:null, ex:null};
    const values = originalValues.slice();
    let listNumber = null;
    if (fields.length && values.length > fields.length) {
      const first = values[0];
      if (Number.isInteger(first) && first >= 1 && first <= 200) {
        listNumber = first;
        values.shift();
      }
      if (values.length > fields.length) values.splice(0, values.length - fields.length);
    } else if (!fields.length && values.length >= 3) {
      const first = values[0];
      if (Number.isInteger(first) && first >= 1 && first <= 200) listNumber = first;
    }

    if (fields.length) {
      const selected = values.slice(-fields.length);
      fields.forEach((field, index) => {
        const value = selected[index];
        if (Number.isFinite(value) && value >= 0 && value <= 20) grades[field] = value;
      });
    }

    const rawName = giNormalizeDigits(line)
      .replace(/\d{1,2}(?:[.,]\d{1,2})?/g, ' ')
      .replace(/[|:;،؛._-]+/g, ' ')
      .replace(/\s+/g, ' ').trim();
    if (!rawName && listNumber == null) continue;
    const warnings = [];
    if (!fields.length) warnings.push('لم تُكتشف عناوين الأعمدة؛ أدخل العلامات يدويًا بعد اختيار التلميذ.');
    else if (fields.some(field => grades[field] == null)) warnings.push('لم تُقرأ كل العلامات في هذا الصف؛ راجع الصورة وأكمل القيم يدويًا.');
    rows.push({
      rawName,
      listNumber,
      grades,
      sources:Object.fromEntries((fields.length ? fields : ['cc','f1','f2','ex']).map(field => [field, {
        file:filename, type:'browser_ocr', page:1, line:i + 1
      }])),
      confidence:Number.isFinite(imageConfidence) && imageConfidence > 0 ? Math.min(0.99, imageConfidence / 100) : 0.45,
      source:{file:filename, type:'browser_ocr', page:1, line:i + 1},
      warnings,
      matchReasons:[],
      matchStatus:'unmatched',
      studentId:'',
      selected:false
    });
  }

  const classificationScore = fields.length
    ? Math.min(0.92, 0.35 + fields.length * 0.12 + (rows.length ? 0.18 : 0))
    : 0.22;
  return {
    rows,
    fields,
    text:lines.join('\n'),
    classification:{
      is_grade_sheet:rows.length > 0 && fields.length > 0,
      confidence:classificationScore,
      review_required:true,
      reasons:fields.length
        ? ['تم التعرف على بعض عناوين العلامات؛ راجع ترتيب الأعمدة والقيم يدويًا.']
        : ['لم يتم التعرف على عناوين الأعمدة؛ أُنشئت صفوف للمراجعة اليدوية فقط.']
    }
  };
}

function giMatchRows(rows, roster) {
  const norm = value => giNormalizeText(value);
  rows.forEach(row => {
    const name = norm(row.rawName);
    const byName = name ? roster.filter(student => {
      const first = student.first || '';
      const last = student.last || '';
      return norm(first + ' ' + last) === name || norm(last + ' ' + first) === name;
    }) : [];
    const byNumber = row.listNumber == null ? [] : roster.filter(student => Number(student.no) === Number(row.listNumber));
    if (name && row.listNumber != null) {
      const intersection = byName.filter(student => byNumber.some(numberStudent => numberStudent.id === student.id));
      if (intersection.length === 1) {
        row.studentId = intersection[0].id;
        row.matchStatus = 'exact_name_and_number';
      } else {
        row.matchStatus = byName.length || byNumber.length ? 'conflict' : 'unmatched';
        row.matchReasons.push('لم تتطابق هوية الاسم ورقم الترتيب بشكل فريد؛ اختر التلميذ يدويًا.');
      }
    } else if (name && byName.length === 1 && row.listNumber == null) {
      row.studentId = byName[0].id;
      row.matchStatus = 'exact_name';
    } else {
      row.matchStatus = 'needs_review';
      row.matchReasons.push('تحتاج مطابقة هذا الصف يدويًا مع قائمة التلاميذ.');
    }
  });
}

function giSetProgress(message, percent) {
  const text = document.getElementById('gi_progress_text');
  const bar = document.getElementById('gi_progress_bar');
  if (text && message) text.textContent = message;
  if (bar && Number.isFinite(percent)) bar.value = Math.max(0, Math.min(100, percent));
}

function giLoadTesseract() {
  if (window.Tesseract && window.Tesseract.createWorker) return Promise.resolve(window.Tesseract);
  if (window.__tmvTesseractPromise) return window.__tmvTesseractPromise;
  window.__tmvTesseractPromise = new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = 'https://cdn.jsdelivr.net/npm/tesseract.js@7.0.0/dist/tesseract.min.js';
    script.async = true;
    script.onload = () => window.Tesseract && window.Tesseract.createWorker
      ? resolve(window.Tesseract)
      : reject(new Error('تعذر تحميل محرك قراءة الصور.'));
    script.onerror = () => reject(new Error('تعذر تحميل محرك القراءة من شبكة الإنترنت. تحقق من الاتصال ثم أعد المحاولة.'));
    document.head.appendChild(script);
  }).catch(error => {
    window.__tmvTesseractPromise = null;
    throw error;
  });
  return window.__tmvTesseractPromise;
}

function giPrepareImage(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => {
      try {
        const longest = Math.max(image.naturalWidth, image.naturalHeight);
        const scale = Math.min(1.5, 2600 / longest);
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
        canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
        const ctx = canvas.getContext('2d', {willReadFrequently:false});
        if (!ctx) throw new Error('تعذر تجهيز الصورة على هذا الجهاز.');
        ctx.filter = 'grayscale(1) contrast(1.12)';
        ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
        ctx.filter = 'none';
        URL.revokeObjectURL(url);
        resolve(canvas);
      } catch (error) {
        URL.revokeObjectURL(url);
        reject(error);
      }
    };
    image.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('تعذر فتح الصورة ' + file.name + '.'));
    };
    image.src = url;
  });
}

async function previewGradeImport() {
  const selection = gradeImportSelection();
  if (!selection) return say('اختر المؤسسة والفوج والمادة أو تعيين الأستاذ أولًا.', false);
  const chosen = [
    ...Array.from(($('gi_files') && $('gi_files').files) || []),
    ...Array.from(($('gi_camera') && $('gi_camera').files) || [])
  ];
  if (!chosen.length) return say('التقط صورة أو اختر صورة أولًا.', false);
  if (chosen.length > 5) return say('الحد الأقصى خمس صور في المرة الواحدة.', false);
  if (chosen.some(file => !String(file.type || '').startsWith('image/')))
    return say('هذا المسار يعالج الصور فقط. اختر صورة JPG أو PNG أو صورة من الكاميرا.', false);
  if (chosen.some(file => file.size > 15 * 1024 * 1024))
    return say('حجم الصورة الواحدة يجب ألا يتجاوز 15 ميغابايت.', false);
  if (chosen.reduce((sum, file) => sum + file.size, 0) > 30 * 1024 * 1024)
    return say('مجموع الصور يجب ألا يتجاوز 30 ميغابايت.', false);

  S.gradeImport.processing = true;
  S.gradeImport.errors = [];
  S.gradeImport.rows = [];
  S.gradeImport.documents = [];
  S.gradeImport.status = 'جارٍ تجهيز محرك القراءة على جهازك…';
  S.gradeImport.progress = 0;
  render();

  let worker = null;
  try {
    const T = await giLoadTesseract();
    worker = await T.createWorker('ara+fra+eng', 1, {
      workerPath:'https://cdn.jsdelivr.net/npm/tesseract.js@7.0.0/dist/worker.min.js',
      langPath:'https://tessdata.projectnaptha.com/4.0.0',
      logger:message => {
        const label = ({
          'loading tesseract core':'تحميل محرك القراءة',
          'initializing tesseract':'تهيئة محرك القراءة',
          'loading language traineddata':'تحميل نماذج اللغات',
          'initializing api':'تهيئة العربية والفرنسية والإنجليزية',
          'recognizing text':'قراءة النص من الصورة'
        })[message.status] || 'معالجة الصورة';
        const percent = Math.round((Number(message.progress) || 0) * 100);
        giSetProgress(label + (Number.isFinite(percent) ? ' — ' + percent + '%' : ''), percent);
      }
    });
    await worker.setParameters({preserve_interword_spaces:'1', tessedit_pageseg_mode:'6'});

    let roster = [];
    if (S.role === 'teacher') {
      const result = await sb.rpc('teacher_group_roster', {p_group:selection.groupId});
      if (result.error) throw new Error('تعذر تحميل قائمة التلاميذ: ' + result.error.message);
      roster = rowsOf(result.data).map(student => ({
        id:student.r_student, no:student.r_no, first:student.r_first, last:student.r_last
      }));
    } else {
      roster = gradeImportRoster(selection.groupId);
    }
    S.gradeImport.roster = roster.map(student => ({
      r_student:student.id, r_no:student.no, r_first:student.first, r_last:student.last
    }));
    S.gradeImport.groupId = selection.groupId;
    S.gradeImport.subjectId = selection.subjectId;

    const allRows = [];
    for (let index = 0; index < chosen.length; index++) {
      const file = chosen[index];
      S.gradeImport.status = 'قراءة الصورة ' + (index + 1) + ' من ' + chosen.length + ': ' + file.name;
      giSetProgress(S.gradeImport.status, 0);
      const canvas = await giPrepareImage(file);
      const result = await worker.recognize(canvas);
      const parsed = giParseOcrText(result.data.text || '', file.name, result.data.confidence);
      giMatchRows(parsed.rows, roster);
      allRows.push(...parsed.rows);
      S.gradeImport.documents.push({
        filename:file.name,
        classification:parsed.classification,
        warnings:parsed.rows.flatMap(row => row.warnings)
      });
      canvas.width = 1;
      canvas.height = 1;
    }

    S.gradeImport.rows = allRows;
    if (S.role === 'teacher') {
      S.ta.key = selection.groupId + '|' + selection.subjectId;
      S.ta.roster = roster.map(student => ({
        r_student:student.id, r_no:student.no, r_first:student.first, r_last:student.last
      }));
      const old = await sb.rpc('teacher_group_grades', {p_group:selection.groupId, p_subject:selection.subjectId});
      if (old.error) throw new Error('تعذر قراءة العلامات الحالية للمقارنة: ' + old.error.message);
      S.ta.grades = {};
      rowsOf(old.data).forEach(x => {
        S.ta.grades[x.g_student] = {cc:n(x.g_cc), f1:n(x.g_f1), f2:n(x.g_f2), ex:n(x.g_ex), note:x.g_note || ''};
      });
    }
    S.gradeImport.status = 'اكتملت القراءة داخل جهازك: ' + chosen.length + ' صورة و' + allRows.length + ' صفًا مرشحًا. لم تُرفع الصور ولم تُحفظ أي علامة.';
    if (!allRows.length) S.gradeImport.errors.push('لم تُستخرج صفوف واضحة. جرّب تصوير الورقة كاملة بإضاءة جيدة، أو أدخل العلامات يدويًا.');
  } catch (error) {
    S.gradeImport.status = '';
    S.gradeImport.errors = [error.message || String(error)];
  } finally {
    if (worker) {
      try { await worker.terminate(); } catch (error) {}
    }
    S.gradeImport.processing = false;
    render();
  }
}
function gradeImportRowsHtml() {
  const rows = S.gradeImport.rows;
  const selection = gradeImportSelection();
  const groupId = S.gradeImport.groupId || (selection && selection.groupId);
  const roster = gradeImportRoster(groupId);
  let out = '<div class="tw"><table><tr><th>اعتماد</th><th>المصدر</th><th>الاسم المستخرج</th><th>الرقم</th><th>مطابقة التلميذ</th>';
  CC.forEach(k => { out += '<th>' + CCN[k] + '</th>'; });
  out += '<th>الثقة</th><th>التحذير</th></tr>';
  rows.forEach((r, i) => {
    const status = r.matchStatus === 'exact_name_and_number' || r.matchStatus === 'exact_name' ? 'مطابقة حرفية مقترحة' :
      (r.matchStatus === 'duplicate_in_import' ? 'مكرر في الملفات' : (r.matchStatus === 'conflict' ? 'تعارض في الاسم/الرقم' : 'تأكيد يدوي'));
    const source = [r.source && r.source.file, r.source && (r.source.location || ('صفحة ' + (r.source.page || '—'))),
      r.source && (r.source.cell || ('سطر ' + (r.source.row || r.source.line || '—')))].filter(Boolean).join(' · ');
    out += '<tr class="' + (r.studentId ? '' : 'gi-row-low') + '">' +
      '<td><input class="gi-check" type="checkbox" ' + (r.selected ? 'checked' : '') +
      ' onchange="giSelectRow(' + i + ',this.checked)" aria-label="اعتماد هذا الصف"></td>' +
      '<td><div class="gi-source">' + esc(source) + '</div></td>' +
      '<td><b>' + esc(r.rawName || '—') + '</b></td><td>' + (r.listNumber == null ? '—' : esc(r.listNumber)) + '</td>' +
      '<td><select style="min-width:200px" onchange="giSetStudent(' + i + ',this.value)"><option value="">اختر التلميذ…</option>';
    roster.forEach(s => {
      out += '<option value="' + esc(s.id) + '"' + (s.id === r.studentId ? ' selected' : '') + '>' +
        esc(s.no) + ' — ' + esc(s.first) + ' ' + esc(s.last) + '</option>';
    });
    out += '</select><div class="gi-status ' + (r.studentId ? 'ok' : 'warn') + '">' + status + '</div></td>';
    CC.forEach(k => {
      const fieldSource = r.sources && r.sources[k] ? r.sources[k] : {};
      const cellSource = fieldSource.cell || (fieldSource.page ? ('صفحة ' + fieldSource.page + '، سطر ' + (fieldSource.line || '—')) : '');
      out += '<td><input class="gi-number" type="number" min="0" max="20" step="0.01" value="' +
        (r.grades[k] == null ? '' : esc(r.grades[k])) + '" onchange="giSetGrade(' + i + ',\'' + k + '\',this.value)" aria-label="' + CCN[k] + '">' +
        '<div class="gi-source">' + esc(cellSource) + '</div></td>';
    });
    out += '<td><span class="gi-confidence">' + Math.round((r.confidence || 0) * 100) + '%</span></td>' +
      '<td><span class="gi-source">' + esc([...(r.matchReasons || []), ...(r.warnings || [])].join(' ')) + '</span></td></tr>';
  });
  return out + '</table></div>';
}

function giSelectRow(index, checked) {
  const row = S.gradeImport.rows[index];
  if (row) row.selected = !!checked;
}
function giSetStudent(index, studentId) {
  const row = S.gradeImport.rows[index];
  if (row) { row.studentId = studentId || ''; if (studentId) row.selected = true; }
}
function giSetGrade(index, field, value) {
  const row = S.gradeImport.rows[index];
  if (!row) return;
  if (String(value).trim() === '') { row.grades[field] = null; return; }
  const number = Number(String(value).replace(',', '.'));
  row.grades[field] = Number.isFinite(number) ? number : value;
}


async function commitGradeImport() {
  const rows = S.gradeImport.rows.filter(r => r.selected);
  if (!rows.length) return say('حدد صفًا واحدًا على الأقل للموافقة على حفظه.', false);
  const uncertainDocument = S.gradeImport.documents.some(d =>
    !d.classification || !d.classification.is_grade_sheet || d.classification.review_required
  );
  if (uncertainDocument && !($('gi_confirm_document') && $('gi_confirm_document').checked))
    return say('راجع تصنيف المستند وأكد يدويًا أنه كشف علامات قبل الحفظ.', false);
  const selection = gradeImportSelection() || {
    schoolId:S.school && S.school.id,
    groupId:S.gradeImport.groupId,
    subjectId:S.gradeImport.subjectId
  };
  if (!selection || !selection.groupId || !selection.subjectId) return say('تعذر تحديد الفوج أو المادة؛ أعد اختيار التعيين.', false);
  const roster = gradeImportRoster(selection.groupId);
  const ids = new Set();
  let overwriteCount = 0;

  for (const row of rows) {
    if (!row.studentId || !roster.some(s => s.id === row.studentId))
      return say('يوجد صف بلا تلميذ صحيح. اختر التلميذ يدويًا أولًا.', false);
    if (ids.has(row.studentId)) return say('يوجد تلميذ محدد أكثر من مرة. عالج التكرار قبل الحفظ.', false);
    ids.add(row.studentId);
    if (!CC.some(k => row.grades[k] !== null && row.grades[k] !== '' && row.grades[k] !== undefined))
      return say('يوجد صف بلا علامات قابلة للحفظ.', false);
    for (const k of CC) {
      const value = row.grades[k];
      if (value === null || value === '' || value === undefined) continue;
      if (!Number.isFinite(Number(value)) || Number(value) < 0 || Number(value) > 20)
        return say('توجد علامة غير صالحة؛ يجب أن تكون بين 0 و20.', false);
      const old = S.role === 'teacher'
        ? (S.ta.grades[row.studentId] && S.ta.grades[row.studentId][k])
        : (S.G[row.studentId] && S.G[row.studentId][selection.subjectId] && S.G[row.studentId][selection.subjectId][k]);
      if (old != null && Number(old) !== Number(value)) overwriteCount++;
    }
  }

  const warning = overwriteCount ? '\nتنبيه: ' + overwriteCount + ' حقلًا يحتوي علامة سابقة وسيتم استبدالها.' : '';
  if (!confirm('سيتم اعتماد ' + rows.length + ' صفًا للمادة المختارة.\nسيُستخدم الحفظ الحالي لكل حقل ويُسجّل في سجل التدقيق.' +
    warning + '\nهل توافق؟')) return;

  S.gradeImport.processing = true;
  S.gradeImport.status = 'يجري حفظ العلامات المعتمدة…';
  S.gradeImport.errors = [];
  render();
  let saved = 0;
  const failed = [];
  try {
    for (const row of rows) {
      let rowFailed = false;
      for (const field of CC) {
        const value = row.grades[field];
        if (value === null || value === '' || value === undefined) continue;
        const result = await sb.rpc('save_grade_field', {
          p_student:row.studentId, p_subject:selection.subjectId,
          p_field:field, p_value:Number(value)
        });
        if (result.error) {
          failed.push((row.rawName || row.studentId) + ' — ' + CCN[field] + ': ' + result.error.message);
          rowFailed = true;
          break;
        }
        const savedRow = rowsOf(result.data)[0] || {};
        if (S.role === 'teacher') {
          S.ta.grades[row.studentId] = {
            cc:n(savedRow.g_cc), f1:n(savedRow.g_f1), f2:n(savedRow.g_f2), ex:n(savedRow.g_ex),
            note:savedRow.g_note || ''
          };
        } else {
          applyGradeRow(row.studentId, selection.subjectId, savedRow);
        }
      }
      if (!rowFailed) { saved++; row.selected = false; }
    }
    S.gradeImport.status = 'تم حفظ ' + saved + ' صفًا بنجاح.' + (failed.length ? ' تعذر حفظ بعض الصفوف.' : '');
    S.gradeImport.errors = failed;
    if (saved) S._dirty = true;
  } finally {
    S.gradeImport.processing = false;
    render();
  }
}
