const SVG_EDIT = `<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>`;
const SVG_TRASH = `<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14H6L5 6"/><path d="M10 11v6M14 11v6"/><path d="M9 6V4h6v2"/></svg>`;

const studentId = new URLSearchParams(location.search).get('id');

// 每位學員各自保留最近一次完整資料，進頁可先畫快取、再背景更新。
const bundleCacheKey = `sa_bundle_${studentId}`;

// 將日期轉為本地 YYYY-MM-DD，避免 UTC 時區差 -1 天
function localDate(val) {
  const d = new Date(val);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

// 解析課程內容：每個動作獨立一行，左邊名稱、右邊 setting（若有）
function formatContent(content) {
  if (!content) return '-';

  function parseItem(raw) {
    raw = raw.trim();
    const m = raw.match(/^(.+?)\s+\((.+)\)$/);
    return m ? { name: m[1].trim(), setting: m[2].trim() } : { name: raw, setting: '' };
  }

  function renderRow(raw) {
    const { name, setting } = parseItem(raw);
    return `<div class="content-ex-row">
      <span class="content-ex-name">${escHtml(name)}</span>
      ${setting ? `<span class="content-ex-setting">${escHtml(setting)}</span>` : ''}
    </div>`;
  }

  // Pilates 含初級/中級分組
  if (content.includes('初級：') || content.includes('中級：')) {
    return content.split('｜').map(section => {
      section = section.trim();
      let label = '', items = section;
      if (section.startsWith('初級：')) { label = '初級'; items = section.slice(3); }
      else if (section.startsWith('中級：')) { label = '中級'; items = section.slice(3); }
      const rows = items.split(' / ').map(renderRow).join('');
      const badge = `<span class="level-label level-beginner">${label}</span>`;
      return label ? `<div class="content-level-header">${badge}</div>${rows}` : rows;
    }).join('');
  }

  // 一般動作清單（/ 分隔）
  if (content.includes(' / ')) {
    return content.split(' / ').map(renderRow).join('');
  }

  // 純文字單行
  return renderRow(content);
}

function escHtml(s) {
  return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
}

// 單次費率（分場地）：key = single_rate_<id>_<venue>。舊版未分場地的 single_rate_<id>
// 載入時遷移到該生「預設地點」的分場地鍵、遷移後刪舊鍵（避免武士空窗時誤套柔力費率）。
function scopedRateKey(id, venue) { return 'single_rate_' + id + '_' + venue; }
function migrateSingleRate(id, primaryVenue) {
  try {
    const old = localStorage.getItem('single_rate_' + id);
    if (old === null) return;
    if (primaryVenue && localStorage.getItem(scopedRateKey(id, primaryVenue)) === null) {
      localStorage.setItem(scopedRateKey(id, primaryVenue), old);
    }
    localStorage.removeItem('single_rate_' + id);
  } catch (_) {}
}
function getSingleRateScoped(id, venue) {
  try { return localStorage.getItem(scopedRateKey(id, venue)) || ''; } catch (_) { return ''; }
}

// 課程項目的 CSS 類別（依類型加顏色）
function classTypeClass(type) {
  if (!type) return '';
  if (type === '重訓+Pilates' || type === '重訓＋Pilates') return 'type-重訓Pilates';
  if (type === 'Pilates') return 'type-Pilates';
  return 'type-重訓';
}

function goAddClass() {
  const v = currentStudent?.venue || '';
  location.href = `add-class.html?id=${studentId}${v ? '&venue=' + encodeURIComponent(v) : ''}&v=53`;
}
function goAddPayment() {
  const v = currentStudent?.venue || '';
  location.href = `add-payment.html?id=${studentId}${v ? '&venue=' + encodeURIComponent(v) : ''}`;
}

function toggleDualView() {
  const dual = document.getElementById('dual-classes');
  const single = document.getElementById('classes-card');
  const btn = document.getElementById('toggle-view-btn');
  const isDualShown = !dual.classList.contains('hidden');
  if (isDualShown) {
    dual.classList.add('hidden');
    single.classList.remove('hidden');
    btn.textContent = '分欄';
  } else {
    dual.classList.remove('hidden');
    single.classList.add('hidden');
    btn.textContent = '單欄';
  }
}

let currentStudent = null;
let allStudents = [];

function getPartnerName() {
  const me = allStudents.find(s => s.id === studentId);
  const pid = me && me.partner_id;
  if (!pid) return null;
  const p = allStudents.find(s => s.id === pid);
  return p ? p.name : null;
}

function renderInfoView(s) {
  const ledClass = s.status === 'active' ? 'led-green' : 'led-red';
  const partnerName = getPartnerName();
  const screeningOn = s.signed_screening === 'yes';
  const contractOn = s.signed_contract === 'yes';
  return `
    <div style="display:flex;align-items:center;gap:12px;padding:12px 16px;flex-wrap:wrap">
      <span class="status-led ${ledClass}"></span>
      <span style="font-size:15px;font-weight:500">${s.venue || '-'}</span>
      <span style="color:#8e8e93;font-size:14px">共課夥伴：<span style="color:#1c1c1e">${partnerName || '-'}</span></span>
      <span style="color:#8e8e93;font-size:14px">備註：<span style="color:#1c1c1e">${s.notes || '-'}</span></span>
      <button onclick="editInfo()" style="margin-left:auto;background:none;border:none;color:#4A90D9;font-size:14px;cursor:pointer;font-weight:600">編輯</button>
    </div>
    <div style="display:flex;align-items:center;gap:20px;padding:10px 16px;border-top:1px solid #f2f2f7;flex-wrap:wrap">
      <span style="color:#8e8e93;font-size:13px;flex-shrink:0">簽署</span>
      <label class="signoff-check">
        <input type="checkbox" ${screeningOn ? 'checked' : ''} onchange="toggleSignoff('signed_screening', this.checked)">
        <span>健康篩檢表</span>
      </label>
      <label class="signoff-check">
        <input type="checkbox" ${contractOn ? 'checked' : ''} onchange="toggleSignoff('signed_contract', this.checked)">
        <span>合約</span>
      </label>
    </div>
  `;
}

// 勾選簽署狀態：點一下就存（樂觀更新本機快取，再背景寫後端；失敗則回復並提示）
async function toggleSignoff(field, checked) {
  const val = checked ? 'yes' : '';
  const prev = currentStudent[field];
  currentStudent[field] = val;               // 樂觀更新
  const meInList = allStudents.find(s => s.id === studentId);
  if (meInList) meInList[field] = val;
  setDetailSync('更新中…');
  try {
    const r = await API.apiPost('updateStudent', { id: studentId, [field]: val });
    if (!r || r.error) throw new Error(r && r.error || 'save failed');
    setDetailSync('');
    // 寫回快取，讓下次秒開顯示正確勾選
    try {
      const cached = JSON.parse(localStorage.getItem(bundleCacheKey) || 'null');
      if (cached && cached.students) {
        const cs = cached.students.find(s => s.id === studentId);
        if (cs) { cs[field] = val; localStorage.setItem(bundleCacheKey, JSON.stringify(cached)); }
      }
    } catch (_) {}
  } catch (e) {
    // 失敗：回復狀態＋重畫，讓勾勾跳回原樣，不讓人誤以為已存
    currentStudent[field] = prev;
    if (meInList) meInList[field] = prev;
    document.getElementById('info-card').innerHTML = renderInfoView(currentStudent);
    setDetailSync('簽署狀態存檔失敗，請重試', 'error');
  }
}

function renderInfoEdit(s) {
  const currentPartnerId = (currentStudent && currentStudent.partner_id) || '';
  const partnerOptions = allStudents
    .filter(p => p.id !== studentId && p.status === 'active')
    .sort((a, b) => a.name.localeCompare(b.name, 'zh-TW'))
    .map(p => `<option value="${p.id}" ${p.id === currentPartnerId ? 'selected' : ''}>${p.name}</option>`)
    .join('');
  return `
    <div class="card-row">
      <span class="card-label" style="flex-shrink:0">狀態</span>
      <select id="edit-status" class="edit-select">
        <option value="active" ${s.status === 'active' ? 'selected' : ''}>在線</option>
        <option value="inactive" ${s.status !== 'active' ? 'selected' : ''}>離線</option>
      </select>
    </div>
    <div class="card-row">
      <span class="card-label" style="flex-shrink:0">預設地點</span>
      <select id="edit-venue" class="edit-select">
        <option value="武士" ${s.venue === '武士' ? 'selected' : ''}>武士</option>
        <option value="柔力" ${s.venue === '柔力' ? 'selected' : ''}>柔力</option>
      </select>
    </div>
    <div class="card-row">
      <span class="card-label" style="flex-shrink:0">單次費率</span>
      <div style="display:flex;gap:8px;flex:1;justify-content:flex-end;align-items:center">
        <span style="font-size:13px;color:#B85060;font-weight:600">武</span>
        <input id="edit-rate-wushi" value="${getSingleRateScoped(studentId,'武士')}" class="edit-input" placeholder="無" style="text-align:right;width:68px" inputmode="numeric">
        <span style="font-size:13px;color:#C4A07C;font-weight:600">柔</span>
        <input id="edit-rate-rouli" value="${getSingleRateScoped(studentId,'柔力')}" class="edit-input" placeholder="無" style="text-align:right;width:68px" inputmode="numeric">
      </div>
    </div>
    <div class="card-row">
      <span class="card-label" style="flex-shrink:0">共課夥伴</span>
      <select id="edit-partner" class="edit-select">
        <option value="">無</option>
        ${partnerOptions}
      </select>
    </div>
    <div style="padding:12px 16px;border-bottom:1px solid #f2f2f7">
      <div class="card-label" style="margin-bottom:6px">備註</div>
      <textarea id="edit-notes" class="edit-textarea">${s.notes || ''}</textarea>
    </div>
    <div class="card-row" style="justify-content:flex-end;border-bottom:none;gap:16px">
      <button onclick="cancelEdit()" style="background:none;border:none;color:#8e8e93;font-size:14px;cursor:pointer">取消</button>
      <button onclick="saveInfo()" style="background:none;border:none;color:#4A90D9;font-size:14px;cursor:pointer;font-weight:600">儲存</button>
    </div>
  `;
}

function editInfo() {
  document.getElementById('info-card').innerHTML = renderInfoEdit(currentStudent);
}

function cancelEdit() {
  document.getElementById('info-card').innerHTML = renderInfoView(currentStudent);
}

async function saveInfo() {
  const saveBtn = document.querySelector('[onclick="saveInfo()"]');
  if (saveBtn) saveBtn.textContent = '儲存中…';
  const rateWushi = document.getElementById('edit-rate-wushi')?.value.trim();
  const rateRouli = document.getElementById('edit-rate-rouli')?.value.trim();
  try {
    [['武士', rateWushi], ['柔力', rateRouli]].forEach(([v, val]) => {
      if (val) localStorage.setItem(scopedRateKey(studentId, v), val);
      else localStorage.removeItem(scopedRateKey(studentId, v));
    });
  } catch (_) {}
  const partnerVal = document.getElementById('edit-partner')?.value;
  if (partnerVal !== undefined) {
    await API.apiPost('setPartner', { student_id: studentId, partner_id: partnerVal || '' });
    // 同步本機快取，讓下面 renderInfoView 立刻顯示正確夥伴名
    currentStudent.partner_id = partnerVal || '';
    const meInList = allStudents.find(s => s.id === studentId);
    if (meInList) meInList.partner_id = partnerVal || '';
  }
  const data = {
    id: currentStudent.id,
    venue: document.getElementById('edit-venue').value,
    status: document.getElementById('edit-status').value,
    notes: document.getElementById('edit-notes').value
  };
  await API.apiPost('updateStudent', data);
  currentStudent = { ...currentStudent, ...data };
  document.getElementById('info-card').innerHTML = renderInfoView(currentStudent);
}

function sessionLabel(cls, payments) {
  if (!cls.payment_id) return '';
  const p = payments.find(p => p.id === cls.payment_id);
  if (!p) return '';
  return p;
}

// 快取與 API 回傳皆走同一套渲染，確保畫面與計算邏輯完全一致。
function renderAll(b) {
  const students = b.students;
  const classes = b.classes;
  const payments = b.payments;
  const partnerClasses = b.partnerClasses || [];
  const partnerPayments = b.partnerPayments || [];
  try {
  allStudents = students;
  const s = students.find(s => s.id === studentId);
  if (!s) { document.body.innerHTML = '<div class="empty">找不到學員</div>'; return; }
  currentStudent = s;
  migrateSingleRate(studentId, s.venue);   // 舊版單次費率遷移到分場地鍵（idempotent）

  document.getElementById('student-name').textContent = s.name;
  document.getElementById('info-card').innerHTML = renderInfoView(s);

  const usedCount = {};
  const classesAsc = [...classes].sort((a, b) => String(a.date).localeCompare(String(b.date)));
  classesAsc.forEach(c => {
    if (c.payment_id) {
      usedCount[c.payment_id] = (usedCount[c.payment_id] || 0) + 1;
      c._session_number = usedCount[c.payment_id];
    }
  });

  function renderClassItem(c, payments) {
    const p = c.payment_id ? payments.find(p => p.id === c.payment_id) : null;
    // 未連結＝沒對應到預收付款包，一律「待收款」；extra_charge 是額外加收、與此無關。
    const sessionInfo = !c.payment_id
      ? `<span class="unlink-tag due" onclick="openLinkModal('${c.id}', '${c.venue || ''}')">未連結 · 待收款 · 連結▸</span>`
      : p
        ? `<span class="header-session">第${c._session_number}堂／${p.period_sessions}堂</span>`
        : `<span class="header-session">已連結（共用）</span>`;
    const extraTag = Number(c.extra_charge) > 0
      ? `<span class="extra-charge-tag">+$${Number(c.extra_charge).toLocaleString()}</span>` : '';
    const dateStr = localDate(c.date);
    const typeClass = c.type === 'Pilates' ? 'type-Pilates' : 'type-重訓';
    return `<div class="class-item ${typeClass}">
      <div class="class-header">
        <span class="header-date">${dateStr}${c.notes ? ' · ' + escHtml(c.notes) : ''}</span>
        <span style="display:flex;align-items:center;gap:6px">
          ${sessionInfo}${extraTag}
          <button onclick="editClassItem('${c.id}')" style="background:none;border:none;color:#8e8e93;cursor:pointer;padding:0;line-height:1" title="編輯">${SVG_EDIT}</button>
          <button onclick="deleteClassItem('${c.id}')" style="background:none;border:none;color:#c7c7cc;cursor:pointer;padding:0;line-height:1" title="刪除">${SVG_TRASH}</button>
        </span>
      </div>
      <div class="class-body"><div class="class-content">${formatContent(c.content)}</div></div>
    </div>`;
  }

  // 最新在最上：日期降冪排列
  const classesDesc = [...classes].sort((a, b) => String(b.date).localeCompare(String(a.date)));

  // 按月份分組渲染，最新月份展開，其餘收合
  function renderByMonth(classList, pmts) {
    if (!classList.length) return '<div class="empty">尚無上課記錄</div>';
    const groups = {};
    classList.forEach(c => {
      const key = localDate(c.date).slice(0, 7); // YYYY-MM
      if (!groups[key]) groups[key] = [];
      groups[key].push(c);
    });
    const months = Object.keys(groups).sort((a, b) => b.localeCompare(a));
    return months.map((month, idx) => {
      const [y, m] = month.split('-');
      const label = `${y}年${Number(m)}月`;
      const count = groups[month].length;
      const isOpen = idx === 0;
      const mid = 'mg_' + month + '_' + Math.random().toString(36).slice(2, 6);
      return `<div class="month-group">
        <div class="month-header" onclick="toggleMonth('${mid}')">
          <span class="month-arrow">${isOpen ? '▼' : '▶'}</span>
          <span>${label}（${count}堂）</span>
        </div>
        <div id="${mid}"${isOpen ? '' : ' class="hidden"'}>
          ${groups[month].map(c => renderClassItem(c, pmts)).join('')}
        </div>
      </div>`;
    }).join('');
  }

  // 判斷是否有雙場地資料（重訓 + Pilates 在不同地點）
  const wushuClasses = classesDesc.filter(c => c.venue === '武士');
  const rouliClasses = classesDesc.filter(c => c.venue === '柔力');
  const isDual = wushuClasses.length > 0 && rouliClasses.length > 0;

  // 單欄卡片（縱向或只有單場地）
  document.getElementById('classes-card').innerHTML = renderByMonth(classesDesc, payments);

  // 雙欄分頁（橫向 iPad）
  const dualEl = document.getElementById('dual-classes');
  const singleCard = document.getElementById('classes-card');
  const toggleBtn = document.getElementById('toggle-view-btn');

  if (isDual && dualEl) {
    const firstIsRouli = s.venue === '柔力';
    dualEl.innerHTML = firstIsRouli ? `
      <div class="dual-view-col">
        ${rouliClasses.length ? renderByMonth(rouliClasses, payments) : '<div class="empty">-</div>'}
      </div>
      <div class="dual-view-col">
        ${wushuClasses.length ? renderByMonth(wushuClasses, payments) : '<div class="empty">-</div>'}
      </div>` : `
      <div class="dual-view-col">
        ${wushuClasses.length ? renderByMonth(wushuClasses, payments) : '<div class="empty">-</div>'}
      </div>
      <div class="dual-view-col">
        ${rouliClasses.length ? renderByMonth(rouliClasses, payments) : '<div class="empty">-</div>'}
      </div>`;
    // 預設：雙欄顯示、單欄隱藏
    dualEl.classList.remove('hidden');
    singleCard.classList.add('hidden');
    if (toggleBtn) toggleBtn.style.display = 'inline-block';
  } else if (dualEl) {
    dualEl.classList.add('hidden');
    singleCard.classList.remove('hidden');
    if (toggleBtn) toggleBtn.style.display = 'none';
  }

  function renderPaymentItem(p) {
    const selfUsed = classes.filter(c => c.payment_id === p.id).length;
    const partnerUsed = (partnerClasses || []).filter(c => c.payment_id === p.id).length;
    const totalUsed = selfUsed + partnerUsed;
    const total = Number(p.period_sessions);
    const partnerName = partnerUsed > 0 ? getPartnerName() : '';
    const usedLabel = partnerUsed > 0
      ? `${selfUsed}＋${partnerUsed}（${partnerName}）＝${totalUsed}／${total} 堂`
      : `${totalUsed}／${total} 堂`;
    const ringColor = p.venue === '柔力' ? '#C4A07C' : '#B85060';
    const circ = 125.7;
    const dash = (Math.min(totalUsed / total, 1) * circ).toFixed(1);
    return `<div class="payment-period venue-${p.venue || ''}">
      <div style="display:flex;align-items:center;gap:12px">
        <div style="flex:1">
          <div class="card-value" style="display:flex;justify-content:space-between;align-items:baseline">
            <span>${localDate(p.date)}</span>
            <span style="margin-right:8px">$${Number(p.total_amount).toLocaleString()}</span>
          </div>
          <div class="card-label">${p.package_name || ''} · ${usedLabel}</div>
        </div>
        <div style="display:flex;align-items:center;gap:6px">
          <svg width="48" height="48" viewBox="0 0 48 48">
            <circle cx="24" cy="24" r="20" fill="none" stroke="#e5e5ea" stroke-width="4"/>
            <circle cx="24" cy="24" r="20" fill="none" stroke="${ringColor}" stroke-width="4"
              stroke-dasharray="${dash} ${circ}" stroke-dashoffset="0" stroke-linecap="round" transform="rotate(-90 24 24)"/>
            <text x="24" y="28" text-anchor="middle" font-size="10" font-weight="700" fill="#1c1c1e">${totalUsed}/${total}</text>
          </svg>
          <button onclick="editPaymentItem('${p.id}')" style="background:none;border:none;color:#4A90D9;cursor:pointer;padding:0;line-height:1" title="編輯">${SVG_EDIT}</button>
        </div>
      </div>
    </div>`;
  }

  function renderPaymentsByMonth(paymentList) {
    if (!paymentList.length) return '<div class="empty">尚無收款記錄</div>';
    const groups = {};
    paymentList.forEach(p => {
      const key = localDate(p.date).slice(0, 7);
      if (!groups[key]) groups[key] = [];
      groups[key].push(p);
    });
    const months = Object.keys(groups).sort((a, b) => b.localeCompare(a));
    return months.map((month, idx) => {
      const [y, m] = month.split('-');
      const label = `${y}年${Number(m)}月`;
      const isOpen = idx === 0;
      const mid = 'pm_' + month + '_' + Math.random().toString(36).slice(2, 6);
      return `<div class="month-group">
        <div class="month-header" onclick="toggleMonth('${mid}')">
          <span class="month-arrow">${isOpen ? '▼' : '▶'}</span>
          <span>${label}（${groups[month].length}筆）</span>
        </div>
        <div id="${mid}"${isOpen ? '' : ' class="hidden"'}>
          ${groups[month].map(renderPaymentItem).join('')}
        </div>
      </div>`;
    }).join('');
  }

  const sortedPayments = [...payments].sort((a, b) => String(b.date).localeCompare(String(a.date)));
  const wushuPayments = sortedPayments.filter(p => p.venue === '武士');
  const rouliPayments = sortedPayments.filter(p => p.venue === '柔力');
  const hasBoth = wushuPayments.length > 0 && rouliPayments.length > 0;

  if (hasBoth) {
    document.getElementById('payments-card').classList.add('hidden');
    const dual = document.getElementById('dual-payments');
    dual.classList.remove('hidden');
    const firstIsRouli = s.venue === '柔力';
    dual.innerHTML = firstIsRouli ? `
      <div class="dual-view-col">
        ${renderPaymentsByMonth(rouliPayments)}
      </div>
      <div class="dual-view-col">
        ${renderPaymentsByMonth(wushuPayments)}
      </div>` : `
      <div class="dual-view-col">
        ${renderPaymentsByMonth(wushuPayments)}
      </div>
      <div class="dual-view-col">
        ${renderPaymentsByMonth(rouliPayments)}
      </div>`;
  } else {
    document.getElementById('dual-payments').classList.add('hidden');
    document.getElementById('payments-card').classList.remove('hidden');
    document.getElementById('payments-card').innerHTML = renderPaymentsByMonth(sortedPayments);
  }
  // 共用付款：夥伴的付款中，找出自己的課程有用到的
  const usedPaymentIds = new Set(classes.filter(c => c.payment_id).map(c => c.payment_id));
  const sharedPayments = (partnerPayments || [])
    .filter(p => usedPaymentIds.has(p.id))
    .sort((a, b) => String(b.date).localeCompare(String(a.date)));
  const sharedSection = document.getElementById('shared-payments-section');
  const sharedCard = document.getElementById('shared-payments-card');
  if (sharedCard && sharedSection) {
    if (sharedPayments.length > 0) {
      const partnerName = getPartnerName() || '夥伴';
      sharedCard.innerHTML = sharedPayments.map(p => {
        const selfUsed = classes.filter(c => c.payment_id === p.id).length;
        const partnerUsed = (partnerClasses || []).filter(c => c.payment_id === p.id).length;
        const totalUsed = selfUsed + partnerUsed;
        const total = Number(p.period_sessions);
        const usedLabel = `${selfUsed}＋${partnerUsed}（${partnerName}）＝${totalUsed}／${total} 堂`;
        const ringColor = p.venue === '柔力' ? '#C4A07C' : '#B85060';
        const circ = 125.7;
        const dash = (Math.min(totalUsed / total, 1) * circ).toFixed(1);
        return `<div class="payment-period venue-${p.venue || ''}">
          <div style="display:flex;align-items:center;gap:12px">
            <div style="flex:1">
              <div class="card-value" style="display:flex;justify-content:space-between;align-items:baseline">
                <span>${localDate(p.date)} <span style="font-size:11px;font-weight:400;color:#8e8e93">${partnerName} 的付款</span></span>
                <span style="margin-right:8px">$${Number(p.total_amount).toLocaleString()}</span>
              </div>
              <div class="card-label">${p.package_name || ''} · ${usedLabel}</div>
            </div>
            <svg width="48" height="48" viewBox="0 0 48 48">
              <circle cx="24" cy="24" r="20" fill="none" stroke="#e5e5ea" stroke-width="4"/>
              <circle cx="24" cy="24" r="20" fill="none" stroke="${ringColor}" stroke-width="4"
                stroke-dasharray="${dash} ${circ}" stroke-dashoffset="0" stroke-linecap="round" transform="rotate(-90 24 24)"/>
              <text x="24" y="28" text-anchor="middle" font-size="10" font-weight="700" fill="#1c1c1e">${totalUsed}/${total}</text>
            </svg>
          </div>
        </div>`;
      }).join('');
      sharedSection.classList.remove('hidden');
      sharedCard.classList.remove('hidden');
    } else {
      sharedSection.classList.add('hidden');
      sharedCard.classList.add('hidden');
    }
  }
  } catch(e) {
    ['info-card', 'classes-card', 'payments-card'].forEach(id => {
      const el = document.getElementById(id);
      if (el) { el.innerHTML = `<div class="empty">錯誤：${e.message}</div>`; el.classList.remove('hidden'); }
    });
  }
}

// 標題列右側同步狀態小字（更新中／更新失敗），沿用首頁 students.js 的做法，
// 避免「先畫舊快取」在背景更新失敗時看起來像最新資料（莊琬琦看不到最新課事件）。
function setDetailSync(text, kind) {
  const el = document.getElementById('detail-sync');
  if (!el) return;
  el.textContent = text || '';
  el.style.color = kind === 'error' ? '#ffd2cc' : 'rgba(255,255,255,0.8)';
  el.style.display = text ? '' : 'none';
}

// 進頁流程：先用本機快取「秒開」，再背景抓 getBundle 更新並回寫快取。
// 沿用 overview.js / students.js 已驗證的「快取先畫」策略，解決冷啟動時整頁空白等 1~10 秒的問題。
async function load() {
  // 1. 有快取就先畫，畫面秒開（無痕模式讀取會丟例外，用 try/catch 包住）
  let hadCache = false;
  try {
    const cached = JSON.parse(localStorage.getItem(bundleCacheKey) || 'null');
    if (cached && cached.students) { renderAll(cached); hadCache = true; }
  } catch (_) {}

  // 2. 背景抓最新資料（getBundle：一趟撈回學員清單＋本人與夥伴的課/付款）
  setDetailSync('更新中…');
  let b;
  try {
    b = await API.apiGet('getBundle', { studentId });
    if (!b || !b.students) throw new Error('bundle failed');
  } catch (e) {
    // 更新失敗要明講，不能靜默沿用舊快取讓人誤以為是最新（否則新加的課不會出現卻無感）
    if (hadCache) {
      setDetailSync('更新失敗，顯示的是上次資料', 'error');
    } else {
      setDetailSync('更新失敗', 'error');
      ['info-card', 'classes-card', 'payments-card'].forEach(id => {
        const el = document.getElementById(id);
        if (el) { el.innerHTML = `<div class="empty">載入失敗，請重新整理</div>`; el.classList.remove('hidden'); }
      });
    }
    return;
  }

  // 3. 用最新資料重畫並回寫快取
  renderAll(b);
  setDetailSync('');   // 更新成功，清掉狀態
  try { localStorage.setItem(bundleCacheKey, JSON.stringify(b)); } catch (_) {}
}

load();

// bfcache 恢復時（iOS Safari PWA history.back()）重新載入資料
window.addEventListener('pageshow', (e) => { if (e.persisted) load(); });

// ── 連結付款 modal ────────────────────────────────────
let linkingClassId = null;
let linkingClassVenue = '';   // 該堂課的場地，連結視窗只列同場地的付款包（避免柔力課誤連武士包）

function openLinkModal(classId, classVenue) {
  linkingClassId = classId;
  linkingClassVenue = classVenue || '';
  const modal = document.getElementById('link-modal');
  modal.classList.remove('hidden');
  const partnerId = (allStudents.find(s => s.id === studentId) || {}).partner_id || '';
  const sel = document.getElementById('link-student-sel');
  const self = allStudents.find(s => s.id === studentId);
  const others = allStudents
    .filter(s => s.status === 'active' && s.id !== studentId)
    .sort((a, b) => a.name.localeCompare(b.name, 'zh-TW'));
  const allOpts = self ? [self, ...others] : others;
  sel.innerHTML = allOpts
    .map(s => `<option value="${s.id}" ${s.id === (partnerId || studentId) ? 'selected' : ''}>${s.name}${s.id === studentId ? '（本人）' : ''}</option>`)
    .join('');
  loadLinkPayments();
}

async function loadLinkPayments() {
  const targetId = document.getElementById('link-student-sel').value;
  const list = document.getElementById('link-payments-list');
  if (!targetId) { list.innerHTML = ''; return; }
  list.innerHTML = '<div class="empty">載入中…</div>';
  // 共用付款：夫妻/夥伴輪流上課會消耗同一批預收款，
  // 已用堂數必須同時計入 targetId 本人與其夥伴的課程，否則剩餘堂數會高估、
  // 讓早已用滿的付款包仍被列為可連結（曾把靖宜的 6 堂包誤顯示成剩 2 堂）。
  const partnerOfTarget = (allStudents.find(s => s.id === targetId) || {}).partner_id || '';
  const classSourceIds = [targetId, partnerOfTarget].filter(Boolean);
  const [payments, ...classLists] = await Promise.all([
    API.apiGet('getPayments', { studentId: targetId }),
    ...classSourceIds.map(id => API.apiGet('getClasses', { studentId: id }))
  ]);
  if (!payments.length) { list.innerHTML = '<div class="empty">無收款記錄</div>'; return; }

  const usedMap = {};
  classLists.flat().forEach(c => { if (c.payment_id) usedMap[c.payment_id] = (usedMap[c.payment_id] || 0) + 1; });

  // 只列「同場地」的付款包：柔力課只能連柔力包、武士課只能連武士包。
  // 漏掉這層過濾會把該學員所有未用完的包都列出（武士空窗時柔力課會誤連到武士套餐）。
  const active = payments
    .filter(p => (!linkingClassVenue || p.venue === linkingClassVenue) &&
                 (usedMap[p.id] || 0) < Number(p.period_sessions))
    .sort((a, b) => String(b.date).localeCompare(String(a.date)));

  if (!active.length) {
    const vtxt = linkingClassVenue ? linkingClassVenue + ' ' : '';
    list.innerHTML = `<div class="empty">無${vtxt}未完成的付款週期</div>`;
    return;
  }

  list.innerHTML = active.map((p, i) => {
    const remaining = Number(p.period_sessions) - (usedMap[p.id] || 0);
    return `<label class="link-payment-row">
      <input type="radio" name="link-payment" value="${p.id}" ${i === 0 ? 'checked' : ''}>
      <div>
        <div class="card-value">${localDate(p.date)} ${p.package_name || ''}</div>
        <div class="card-label">剩 ${remaining}/${p.period_sessions} 堂 · $${Number(p.paid_amount).toLocaleString()}</div>
      </div>
    </label>`;
  }).join('');
}

function closeLinkModal() {
  document.getElementById('link-modal').classList.add('hidden');
  linkingClassId = null;
  linkingClassVenue = '';
}

async function confirmLink() {
  const paymentId = document.querySelector('#link-payments-list input[name=link-payment]:checked')?.value;
  if (!paymentId || !linkingClassId) return;
  await API.apiPost('updateClass', { id: linkingClassId, payment_id: paymentId });
  closeLinkModal();
  load();
}

function toggleMonth(id) {
  const body = document.getElementById(id);
  if (!body) return;
  const isHidden = body.classList.toggle("hidden");
  const arrow = body.previousElementSibling.querySelector(".month-arrow");
  if (arrow) arrow.textContent = isHidden ? "▶" : "▼";
}

async function deleteClassItem(classId) {
  if (!confirm('確定刪除這筆上課記錄？')) return;
  await API.apiPost('deleteClass', { id: classId });
  load();
}

function editClassItem(classId) {
  location.href = `add-class.html?edit=${classId}&id=${studentId}&v=53`;
}

function editPaymentItem(paymentId) {
  location.href = `add-payment.html?edit=${paymentId}&id=${studentId}`;
}
