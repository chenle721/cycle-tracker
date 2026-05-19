// ============================================================
// Data layer
// ============================================================
const STORAGE_KEY = 'cycle_tracker_v3';
const CYCLE_LEN = 30;

function loadData() {
  const raw = localStorage.getItem(STORAGE_KEY);
  if (raw) { try { return JSON.parse(raw); } catch (e) { /* ignore */ } }
  return {
    dailyRecords: {},           // { 'YYYY-MM-DD': { isPeriod, mood, physical, note } }
    predictionsEnabled: false,  // true after a period completes or manual entry
    predictionBaseStart: null,  // most recent completed period start
    predictionBaseEnd: null,    // most recent completed period end
  };
}

function saveData() { localStorage.setItem(STORAGE_KEY, JSON.stringify(appData)); }
let appData = loadData();

// ============================================================
// Date helpers
// ============================================================
function parseDate(s) { const [y,m,d]=s.split('-').map(Number); return new Date(y,m-1,d); }
function formatDate(d) { return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`; }
function addDays(ds, n) { const d=parseDate(ds); d.setDate(d.getDate()+n); return formatDate(d); }
function daysBetween(a,b) { return Math.round((parseDate(b)-parseDate(a))/86400000); }
function todayStr() { return formatDate(new Date()); }

// ============================================================
// Period history derived from dailyRecords
// ============================================================
function buildPeriodHistory() {
  const dates = Object.keys(appData.dailyRecords).sort();
  const periods = [];
  let cur = null;
  for (const d of dates) {
    if (appData.dailyRecords[d].isPeriod) {
      if (!cur) cur = { start: d, end: d };
      else cur.end = d;
    } else {
      if (cur) { periods.push(cur); cur = null; }
    }
  }
  if (cur) periods.push(cur);
  return periods;
}

function getLastCompletedPeriod() {
  const h = buildPeriodHistory();
  // Look for a period that has ended (isPeriod=false right after it)
  // Or just the last period in history
  return h.length > 0 ? h[h.length - 1] : null;
}

function isCurrentlyInPeriod() {
  const records = Object.entries(appData.dailyRecords)
    .filter(([, r]) => r.isPeriod === true)
    .map(([d]) => d)
    .sort();
  if (records.length === 0) return false;
  const lastDay = records[records.length - 1];
  // Within 7 days = likely still in period (handles skipped days)
  return daysBetween(lastDay, todayStr()) <= 7;
}

// ============================================================
// Prediction
// ============================================================
function getPredictedZone(dateStr) {
  if (!appData.predictionsEnabled) return null;
  const bs = appData.predictionBaseStart;
  const be = appData.predictionBaseEnd;
  if (!bs || !be) return null;

  // Single cycle from period start, covering through the predicted next period
  const pLen = daysBetween(bs, be) + 1;
  const nextStart = addDays(bs, CYCLE_LEN);
  const nextEnd = addDays(nextStart, pLen - 1);
  const cycleEnd = nextEnd; // window: period start → end of predicted next period

  if (dateStr < bs || dateStr > cycleEnd) return null;

  // Actual recorded period days → no prediction overlay
  if (isRecordedPeriod(dateStr)) return null;

  // Predicted next period
  if (dateStr >= nextStart && dateStr <= nextEnd) {
    return 'period-predicted';
  }

  // Ovulation = next period start - 14 days
  const ovulation = addDays(nextStart, -14);
  const fertileStart = addDays(ovulation, -5);
  if (dateStr >= fertileStart && dateStr <= ovulation) {
    return 'fertile-predicted';
  }

  // Remaining days in the 30-day window → safe
  return 'safe-predicted';
}

function isRecordedPeriod(dateStr) {
  return buildPeriodHistory().some(p => dateStr >= p.start && dateStr <= p.end);
}

// ============================================================
// DOM refs
// ============================================================
const calendarGrid    = document.getElementById('calendarGrid');
const monthLabel      = document.getElementById('monthLabel');
const prevBtn         = document.getElementById('prevMonth');
const nextBtn         = document.getElementById('nextMonth');
const checkinBanner   = document.getElementById('checkinBanner');
const bannerInitial   = document.getElementById('bannerInitial');
const bannerAskDays   = document.getElementById('bannerAskDays');
const bannerBleeding  = document.getElementById('bannerBleeding');
const checkinYes      = document.getElementById('checkinYes');
const checkinNo       = document.getElementById('checkinNo');
const manualLink      = document.getElementById('manualEntryLink');
const daysBtns        = document.getElementById('daysButtons');
const bleedingYes     = document.getElementById('bleedingYes');
const bleedingNo      = document.getElementById('bleedingNo');
const recordPanel     = document.getElementById('recordPanel');
const panelDate       = document.getElementById('panelDate');
const panelPeriodTag  = document.getElementById('panelPeriodTag');
const moodSelect      = document.getElementById('moodSelect');
const physicalSelect  = document.getElementById('physicalSelect');
const noteInput       = document.getElementById('noteInput');
const saveRecord      = document.getElementById('saveRecord');
const recordHint      = document.getElementById('recordHint');
const manualModal     = document.getElementById('manualModal');
const manualStart     = document.getElementById('manualStartDate');
const manualEnd       = document.getElementById('manualEndDate');
const manualConfirm   = document.getElementById('manualConfirm');
const manualCancel    = document.getElementById('manualCancel');
const manualError     = document.getElementById('manualError');
const dayModal        = document.getElementById('dayModal');
const dayModalTitle   = document.getElementById('dayModalTitle');
const dayModalContent = document.getElementById('dayModalContent');
const dayModalActions = document.getElementById('dayModalActions');
const dayModalClose   = document.getElementById('dayModalClose');

// ============================================================
// Calendar state & rendering
// ============================================================
const today = new Date();
const todayDateStr = formatDate(today);
let viewYear = today.getFullYear();
let viewMonth = today.getMonth() + 1;

function renderCalendar() {
  monthLabel.textContent = `${viewYear}年 ${viewMonth}月`;
  calendarGrid.innerHTML = '';

  const firstDay = new Date(viewYear, viewMonth - 1, 1);
  const totalDays = new Date(viewYear, viewMonth, 0).getDate();
  const startDow = firstDay.getDay();
  const startOffset = startDow === 0 ? 6 : startDow - 1;
  const prevLast = new Date(viewYear, viewMonth - 1, 0).getDate();

  const cells = [];

  for (let i = startOffset - 1; i >= 0; i--) {
    cells.push({ day: prevLast - i, dateStr: formatDate(new Date(viewYear, viewMonth - 2, prevLast - i)), otherMonth: true });
  }
  for (let d = 1; d <= totalDays; d++) {
    cells.push({ day: d, dateStr: formatDate(new Date(viewYear, viewMonth - 1, d)), otherMonth: false });
  }
  let nd = 1;
  while (cells.length < 42) {
    cells.push({ day: nd, dateStr: formatDate(new Date(viewYear, viewMonth, nd)), otherMonth: true });
    nd++;
  }

  for (const cell of cells) {
    const el = document.createElement('div');
    el.className = 'calendar-day';

    if (cell.otherMonth) {
      el.classList.add('other-month');
    } else {
      const rec = appData.dailyRecords[cell.dateStr];
      const isPeriod = (rec && rec.isPeriod) || isRecordedPeriod(cell.dateStr);

      if (isPeriod) {
        el.classList.add('period');
      } else if (appData.predictionsEnabled) {
        const pred = getPredictedZone(cell.dateStr);
        if (pred) el.classList.add(pred);
      }

      if (cell.dateStr === todayDateStr) {
        el.classList.add('today');
      }
      if (rec && (rec.mood || rec.physical || rec.note)) {
        el.classList.add('recorded');
      }

      el.addEventListener('click', () => openDayModal(cell.dateStr));
    }

    const numSpan = document.createElement('span');
    numSpan.className = 'day-num';
    numSpan.textContent = cell.day;
    el.appendChild(numSpan);
    calendarGrid.appendChild(el);
  }
}

// ============================================================
// Check-in banner — state machine
// ============================================================
function renderCheckinBanner() {
  const rec = appData.dailyRecords[todayDateStr];

  // Already checked in today → show record panel, hide banner
  if (rec && rec.isPeriod !== undefined) {
    hideAllBannerStates();
    checkinBanner.classList.add('hidden');
    renderRecordPanel();
    return;
  }

  // Not checked in yet → determine which state to show
  checkinBanner.classList.remove('hidden');
  recordPanel.classList.add('hidden');

  if (isCurrentlyInPeriod()) {
    // Still in period → ask if still bleeding
    hideAllBannerStates();
    bannerBleeding.classList.remove('hidden');
  } else if (buildPeriodHistory().length === 0) {
    // First time ever → ask if period has come
    hideAllBannerStates();
    bannerInitial.classList.remove('hidden');
  } else {
    // Not in period, has history → ask if period has come
    hideAllBannerStates();
    bannerInitial.classList.remove('hidden');
  }
}

function hideAllBannerStates() {
  bannerInitial.classList.add('hidden');
  bannerAskDays.classList.add('hidden');
  bannerBleeding.classList.add('hidden');
}

// --- Initial: "今天来经期了吗？" → "是，来了" ---
checkinYes.addEventListener('click', () => {
  if (buildPeriodHistory().length === 0) {
    // First time: ask how many days
    hideAllBannerStates();
    bannerAskDays.classList.remove('hidden');
  } else {
    // Not first time: just mark today as period
    setPeriodToday(true);
  }
});

// --- Initial: "还没来" ---
checkinNo.addEventListener('click', () => {
  setPeriodToday(false);
});

function setPeriodToday(isPeriod) {
  if (!appData.dailyRecords[todayDateStr]) appData.dailyRecords[todayDateStr] = {};
  appData.dailyRecords[todayDateStr].isPeriod = isPeriod;
  saveData();

  // If period just ended (was in period, now not), enable predictions
  if (!isPeriod) {
    const lp = getLastCompletedPeriod();
    if (lp) {
      appData.predictionsEnabled = true;
      appData.predictionBaseStart = lp.start;
      appData.predictionBaseEnd = lp.end;
      saveData();
    }
  }

  hideAllBannerStates();
  checkinBanner.classList.add('hidden');
  renderCalendar();
  renderRecordPanel();
}

// --- Ask days: "来了几天了？" ---
daysBtns.addEventListener('click', (e) => {
  const btn = e.target.closest('.day-btn');
  if (!btn) return;
  const days = parseInt(btn.dataset.days);

  // Backfill: today and previous (days-1) days are period days
  for (let i = 0; i < days; i++) {
    const d = addDays(todayDateStr, -i);
    if (!appData.dailyRecords[d]) appData.dailyRecords[d] = {};
    appData.dailyRecords[d].isPeriod = true;
  }
  saveData();

  hideAllBannerStates();
  checkinBanner.classList.add('hidden');
  renderCalendar();
  renderRecordPanel();
});

// --- Bleeding: "今天还在流血吗？" → "还在" ---
bleedingYes.addEventListener('click', () => {
  setPeriodToday(true);
});

// --- Bleeding: "没来，结束了" ---
bleedingNo.addEventListener('click', () => {
  setPeriodToday(false);
});

// --- Manual entry link ---
manualLink.addEventListener('click', () => {
  manualModal.classList.remove('hidden');
  const defStart = addDays(todayDateStr, -14);
  const defEnd = addDays(defStart, 4);
  manualStart.value = defStart;
  manualEnd.value = defEnd;
  manualError.classList.add('hidden');
});

manualCancel.addEventListener('click', () => {
  manualModal.classList.add('hidden');
});

manualConfirm.addEventListener('click', () => {
  const start = manualStart.value;
  const end = manualEnd.value;
  if (!start || !end) { manualError.textContent='请填写日期'; manualError.classList.remove('hidden'); return; }
  if (end < start) { manualError.textContent='结束日期不能早于开始'; manualError.classList.remove('hidden'); return; }
  if (daysBetween(start, end) > 9) { manualError.textContent='经期天数似乎过长，请确认'; manualError.classList.remove('hidden'); return; }

  // Record period days
  let d = start;
  while (d <= end) {
    if (!appData.dailyRecords[d]) appData.dailyRecords[d] = {};
    appData.dailyRecords[d].isPeriod = true;
    d = addDays(d, 1);
  }

  // Enable predictions based on this period
  appData.predictionsEnabled = true;
  appData.predictionBaseStart = start;
  appData.predictionBaseEnd = end;
  saveData();

  manualModal.classList.add('hidden');
  renderAll();
});

manualModal.addEventListener('click', (e) => {
  if (e.target === manualModal) manualModal.classList.add('hidden');
});

// ============================================================
// Daily record panel
// ============================================================
function renderRecordPanel() {
  const rec = appData.dailyRecords[todayDateStr];
  if (!rec || rec.isPeriod === undefined) {
    recordPanel.classList.add('hidden');
    return;
  }

  recordPanel.classList.remove('hidden');
  panelDate.textContent = todayDateStr;
  panelPeriodTag.textContent = rec.isPeriod ? '经期中' : '非经期';
  panelPeriodTag.className = 'period-tag ' + (rec.isPeriod ? 'yes' : 'no');

  moodSelect.querySelectorAll('.chip').forEach(c =>
    c.classList.toggle('selected', c.dataset.value === rec.mood)
  );
  physicalSelect.querySelectorAll('.chip').forEach(c =>
    c.classList.toggle('selected', c.dataset.value === rec.physical)
  );
  noteInput.value = rec.note || '';
  recordHint.textContent = '';
}

moodSelect.addEventListener('click', e => {
  if (!e.target.classList.contains('chip')) return;
  moodSelect.querySelectorAll('.chip').forEach(c => c.classList.remove('selected'));
  e.target.classList.add('selected');
});

physicalSelect.addEventListener('click', e => {
  if (!e.target.classList.contains('chip')) return;
  physicalSelect.querySelectorAll('.chip').forEach(c => c.classList.remove('selected'));
  e.target.classList.add('selected');
});

saveRecord.addEventListener('click', () => {
  const moodChip = moodSelect.querySelector('.chip.selected');
  const physChip = physicalSelect.querySelector('.chip.selected');
  if (!moodChip || !physChip) {
    recordHint.textContent = '请选择情绪和生理状态';
    recordHint.style.color = '#E53935';
    setTimeout(() => { recordHint.style.color = '#bbb'; recordHint.textContent = ''; }, 1500);
    return;
  }
  if (!appData.dailyRecords[todayDateStr]) appData.dailyRecords[todayDateStr] = {};
  appData.dailyRecords[todayDateStr].mood = moodChip.dataset.value;
  appData.dailyRecords[todayDateStr].physical = physChip.dataset.value;
  appData.dailyRecords[todayDateStr].note = noteInput.value.trim();
  saveData();
  renderCalendar();
  recordHint.textContent = '已保存 ✓';
  recordHint.style.color = '#07C160';
  setTimeout(() => { recordHint.style.color = '#bbb'; recordHint.textContent = ''; }, 1500);
});

// ============================================================
// Day modal — view & edit
// ============================================================
const MOOD_MAP = { happy:'😊 开心', neutral:'😐 一般', sad:'😢 低落', irritable:'😤 烦躁' };
const PHYS_MAP = { none:'无异常', cramps:'痛经', backache:'腰酸', breast:'乳房胀痛', fatigue:'疲劳', headache:'头痛', discharge:'分泌物增多' };

function openDayModal(dateStr) {
  dayModalTitle.textContent = dateStr;
  const rec = appData.dailyRecords[dateStr];
  const isPast = dateStr <= todayDateStr;
  const isPeriod = (rec && rec.isPeriod) || isRecordedPeriod(dateStr);

  let html = '<div class="day-info">';
  if (isPeriod) {
    html += '<p>经期状态：<span style="color:#C62828">经期中</span></p>';
  } else if (rec && rec.isPeriod === false) {
    html += '<p>经期状态：<span>非经期</span></p>';
  } else {
    html += '<p>经期状态：<span style="color:#999">无记录</span></p>';
  }
  if (rec) {
    if (rec.mood) html += `<p>情绪：<span>${MOOD_MAP[rec.mood]||rec.mood}</span></p>`;
    if (rec.physical) html += `<p>生理：<span>${PHYS_MAP[rec.physical]||rec.physical}</span></p>`;
    if (rec.note) html += `<p>备注：<span>${rec.note}</span></p>`;
  }
  html += '</div>';
  dayModalContent.innerHTML = html;

  dayModalActions.innerHTML = '';
  if (isPast) {
    if (isPeriod) {
      const btn = document.createElement('button');
      btn.className = 'btn-danger';
      btn.textContent = '取消经期标记';
      btn.addEventListener('click', () => {
        appData.dailyRecords[dateStr].isPeriod = false;
        // Recalculate prediction base if needed
        recalcPredictions();
        saveData();
        renderAll();
        dayModal.classList.add('hidden');
      });
      dayModalActions.appendChild(btn);
    } else {
      const btn = document.createElement('button');
      btn.className = 'btn-primary';
      btn.style.cssText = 'background:#E91E63;';
      btn.textContent = '标记为经期';
      btn.addEventListener('click', () => {
        if (!appData.dailyRecords[dateStr]) appData.dailyRecords[dateStr] = {};
        appData.dailyRecords[dateStr].isPeriod = true;
        recalcPredictions();
        saveData();
        renderAll();
        dayModal.classList.add('hidden');
      });
      dayModalActions.appendChild(btn);
    }
  }

  dayModal.classList.remove('hidden');
}

dayModalClose.addEventListener('click', () => dayModal.classList.add('hidden'));
dayModal.addEventListener('click', e => { if (e.target === dayModal) dayModal.classList.add('hidden'); });

function recalcPredictions() {
  const lp = getLastCompletedPeriod();
  if (lp) {
    appData.predictionsEnabled = true;
    appData.predictionBaseStart = lp.start;
    appData.predictionBaseEnd = lp.end;
  }
}

// ============================================================
// Month navigation
// ============================================================
prevBtn.addEventListener('click', () => {
  if (viewMonth === 1) { viewYear--; viewMonth = 12; }
  else viewMonth--;
  renderAll();
});
nextBtn.addEventListener('click', () => {
  if (viewMonth === 12) { viewYear++; viewMonth = 1; }
  else viewMonth++;
  renderAll();
});

let touchX = 0;
calendarGrid.addEventListener('touchstart', e => { touchX = e.touches[0].clientX; });
calendarGrid.addEventListener('touchend', e => {
  const dx = e.changedTouches[0].clientX - touchX;
  if (Math.abs(dx) > 60) { if (dx < 0) nextBtn.click(); else prevBtn.click(); }
});

// ============================================================
// Reset
// ============================================================
document.getElementById('resetBtn').addEventListener('click', () => {
  if (confirm('确定要清除所有数据吗？')) {
    localStorage.removeItem(STORAGE_KEY);
    appData = loadData();
    recordPanel.classList.add('hidden');
    checkinBanner.classList.add('hidden');
    renderCalendar();
    // Re-render to show initial banner
    renderCheckinBanner();
  }
});

// ============================================================
// Master render
// ============================================================
function renderAll() {
  renderCalendar();
  renderCheckinBanner();
}

// ============================================================
// Init
// ============================================================
renderAll();
