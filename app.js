const STORAGE_KEY = window.YORISOI_STORAGE_KEY || 'yorisoi-carte-data-v1';
const today = new Date();
const dateKey = (date) => { const d = new Date(date); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`; };
const displayDate = (key, options = {}) => new Intl.DateTimeFormat('ja-JP', { year:'numeric', month:'long', day:'numeric', weekday:'short', ...options }).format(new Date(`${key}T12:00:00`));
const emptyData = () => ({ profile:{}, records:{}, medicines:[], appointments:[], visitRecords:[], consultNote:'' });
let data = loadData();
let selectedDate = dateKey(today);
let calendarDate = new Date(today.getFullYear(), today.getMonth(), 1);
let activeMetric = 'temperature';
let reminderTimer;

function loadData() { try { return { ...emptyData(), ...JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}') }; } catch (error) { return emptyData(); } }
function saveData() { localStorage.setItem(STORAGE_KEY, JSON.stringify(data)); }
function showToast(message) { const toast = document.getElementById('toast'); toast.textContent = message; toast.classList.add('show'); setTimeout(() => toast.classList.remove('show'), 2500); }
function formatTime(value) { return value ? value.slice(0,5) : ''; }
function formatDateTime(value) { return value ? new Intl.DateTimeFormat('ja-JP',{month:'numeric',day:'numeric',weekday:'short',hour:'2-digit',minute:'2-digit'}).format(new Date(value)) : ''; }
function formatDateShort(value) { return value ? new Intl.DateTimeFormat('ja-JP',{month:'short',day:'numeric'}).format(new Date(`${value}T12:00:00`)) : ''; }
function recordFor(key) { return data.records[key] || { wellness:{}, symptoms:[], medications:{} }; }
async function saveDailyRecordToCloud(recordDate, record) {
  const { data: userData, error: userError } =
    await supabaseClient.auth.getUser();

  if (userError || !userData.user) {
    showToast('ログイン状態を確認できません');
    return;
  }

  const wellness = record.wellness || {};

  const payload = {
    user_id: userData.user.id,
    record_date: recordDate,
    bedtime: wellness.bedtime || null,
    wake_time: wellness.wakeTime || null,
    sleep_hours: wellness.sleepHours ? Number(wellness.sleepHours) : null,
    temperature: wellness.temperature ? Number(wellness.temperature) : null,
    fatigue: wellness.fatigue ? Number(wellness.fatigue) : null,
    note: wellness.note || null
  };

  const { data: existing, error: findError } =
    await supabaseClient
      .from('daily_records')
      .select('id')
      .eq('user_id', userData.user.id)
      .eq('record_date', recordDate)
      .maybeSingle();

  if (findError) {
    showToast('クラウド保存に失敗しました');
    return;
  }

  let result;

  if (existing) {
    result = await supabaseClient
      .from('daily_records')
      .update(payload)
      .eq('id', existing.id);
  } else {
    result = await supabaseClient
      .from('daily_records')
      .insert(payload);
  }

  if (result.error) {
    showToast('クラウド保存に失敗しました');
    return;
  }

  showToast('健康記録をクラウドに保存しました');
}
function hasRecord(record) { return Boolean(record.wellness && Object.values(record.wellness).some(Boolean) || record.symptoms?.length || Object.values(record.medications || {}).some(Boolean)); }

function showPage(page) { document.querySelectorAll('.page').forEach(section => section.classList.toggle('active-page', section.id === `page-${page}`)); document.querySelectorAll('.nav-item').forEach(item => item.classList.toggle('active', item.dataset.page === page)); const titles = {home:'ホーム',calendar:'カレンダー',medicines:'薬の管理',appointments:'病院・診察',consultation:'診察モード',history:'グラフ・履歴',profile:'基本情報'}; document.getElementById('page-title').textContent = titles[page]; if (page === 'calendar') renderCalendar(); if (page === 'history') renderHistory(); if (page === 'consultation') renderConsultation(); }
document.addEventListener('click', event => { const pageButton = event.target.closest('[data-page]'); if (pageButton) showPage(pageButton.dataset.page); });

function renderHome() { const key = dateKey(today); const record = recordFor(key); document.getElementById('home-date').textContent = displayDate(key); const wellness = record.wellness || {}; document.getElementById('home-wellness').innerHTML = wellness.temperature || wellness.fatigue ? `<div class="metric-value">${wellness.temperature || '--'}<small>℃　疲労感 ${wellness.fatigue || '--'} / 5</small></div>` : 'まだ記録がありません'; document.getElementById('home-symptoms').innerHTML = record.symptoms?.length ? `<strong>${record.symptoms.map(item => item.name).join('、')}</strong><small>${record.symptoms.length}件の症状を記録</small>` : '症状の記録はありません'; const meds = data.medicines.filter(medicine => !medicine.endDate || medicine.endDate >= key); document.getElementById('home-medications').innerHTML = meds.length ? `<strong>${meds.length}種類を登録中</strong><small>${Object.values(record.medications || {}).filter(Boolean).length}件を服用済みにしました</small>` : '薬を登録するとここに表示されます'; const next = data.appointments.filter(item => item.date && new Date(item.date) >= new Date()).sort((a,b) => new Date(a.date)-new Date(b.date))[0]; document.getElementById('home-appointment').innerHTML = next ? `<strong>${formatDateTime(next.date)}</strong><small>${next.hospital} ${next.department || ''}</small>` : '予定はありません'; }

function renderCalendar() { document.getElementById('calendar-month').textContent = new Intl.DateTimeFormat('ja-JP',{year:'numeric',month:'long'}).format(calendarDate); const grid = document.getElementById('calendar-grid'); grid.innerHTML = ''; const firstDay = new Date(calendarDate.getFullYear(),calendarDate.getMonth(),1).getDay(); const daysInMonth = new Date(calendarDate.getFullYear(),calendarDate.getMonth()+1,0).getDate(); for (let i=0;i<firstDay;i++) grid.appendChild(document.createElement('div')); for (let day=1;day<=daysInMonth;day++) { const key = dateKey(new Date(calendarDate.getFullYear(),calendarDate.getMonth(),day)); const record = recordFor(key); const button = document.createElement('button'); button.className = `calendar-day ${key === selectedDate ? 'selected' : ''} ${key === dateKey(today) ? 'today' : ''}`; button.innerHTML = `<span class="day-number">${day}</span><div class="day-markers">${record.wellness && Object.values(record.wellness).some(Boolean) ? '<i class="dot wellness"></i>' : ''}${record.symptoms?.length ? '<i class="dot symptom"></i>' : ''}${Object.values(record.medications || {}).some(Boolean) ? '<i class="dot medication"></i>' : ''}</div>`; button.addEventListener('click', () => { selectedDate = key; renderCalendar(); renderDailyForm(); }); grid.appendChild(button); } renderDailyForm(); }
function renderDailyForm() { const record = recordFor(selectedDate); const wellness = record.wellness || {}; document.getElementById('selected-date-label').textContent = displayDate(selectedDate); const status = document.getElementById('selected-day-status'); const saved = hasRecord(record); status.textContent = saved ? '記録あり' : '未記録'; status.classList.toggle('has-data', saved); const form = document.getElementById('daily-form'); Object.entries(wellness).forEach(([name,value]) => { const input = form.elements[name]; if (input) input.value = value; }); form.elements.temperature.value = wellness.temperature || 35; form.elements.fatigue.value = wellness.fatigue || 3; document.getElementById('fatigue-value').textContent = form.elements.fatigue.value; renderSymptoms(record.symptoms || []); renderDailyMedications(record.medications || {}); }
function renderSymptoms(symptoms) { const list = document.getElementById('symptoms-list'); list.innerHTML = ''; (symptoms.length ? symptoms : [{}]).forEach(symptom => addSymptomEntry(symptom)); }
function addSymptomEntry(symptom = {}) { const list = document.getElementById('symptoms-list'); const entry = document.createElement('div'); entry.className = 'symptom-entry'; entry.innerHTML = `<button type="button" class="remove-symptom" aria-label="症状を削除">×</button><div class="form-grid two"><label>症状名<input name="symptomName" value="${escapeHtml(symptom.name || '')}" placeholder="例：頭痛"></label><label>強さ <output>${symptom.strength || 3}</output><input type="range" name="symptomStrength" min="1" max="5" value="${symptom.strength || 3}"></label><label>発生時間<input type="time" name="symptomTime" value="${symptom.time || ''}"></label><label>継続時間<input name="symptomDuration" value="${escapeHtml(symptom.duration || '')}" placeholder="例：2時間"></label></div><label>日常生活への影響<textarea name="symptomImpact" rows="1" placeholder="例：仕事を休んだ">${escapeHtml(symptom.impact || '')}</textarea></label><label>その他メモ<textarea name="symptomNote" rows="1">${escapeHtml(symptom.note || '')}</textarea></label>`; list.appendChild(entry); entry.querySelector('.remove-symptom').addEventListener('click', () => { if (list.children.length > 1) entry.remove(); else entry.querySelectorAll('input,textarea').forEach(input => input.value = ''); }); entry.querySelector('[name=symptomStrength]').addEventListener('input', event => { entry.querySelector('output').textContent = event.target.value; }); }
function renderDailyMedications(checked) { const list = document.getElementById('daily-medications'); const medicines = data.medicines.filter(medicine => !medicine.endDate || medicine.endDate >= selectedDate); list.innerHTML = medicines.length ? medicines.map(medicine => `<div class="daily-medication"><div><strong>${escapeHtml(medicine.name)}</strong><small>${escapeHtml(medicine.dose || '')} ${escapeHtml(medicine.timing || '')}</small></div><label class="med-check"><input type="checkbox" data-medication-id="${medicine.id}" ${checked[medicine.id] ? 'checked' : ''}> 服用済み</label></div>`).join('') : '<p class="metric-placeholder">薬の管理から薬を登録してください。</p>'; }
document.getElementById('daily-form').addEventListener('submit', async event => { event.preventDefault(); const form = event.currentTarget; const values = Object.fromEntries(new FormData(form)); const symptoms = [...document.querySelectorAll('.symptom-entry')].map(entry => Object.fromEntries([...entry.querySelectorAll('input,textarea')].map(input => [input.name, input.value]))).filter(item => item.symptomName).map(item => ({ name:item.symptomName, strength:item.symptomStrength, time:item.symptomTime, duration:item.symptomDuration, impact:item.symptomImpact, note:item.symptomNote })); const medications = {}; document.querySelectorAll('[data-medication-id]').forEach(input => { medications[input.dataset.medicationId] = input.checked; }); data.records[selectedDate] = { wellness:{ bedtime:values.bedtime, wakeTime:values.wakeTime, sleepHours:values.sleepHours, temperature:values.temperature, fatigue:values.fatigue, note:values.wellnessNote }, symptoms, medications }; saveData(); renderCalendar(); renderHome(); showToast(`${displayDate(selectedDate,{year:'numeric'})}の記録を保存しました`);
  await saveDailyRecordToCloud(selectedDate, data.records[selectedDate]);
});
document.getElementById('add-symptom').addEventListener('click', () => addSymptomEntry()); document.querySelector('[name=fatigue]').addEventListener('input', event => { document.getElementById('fatigue-value').textContent = event.target.value; }); document.getElementById('prev-month').addEventListener('click', () => { calendarDate.setMonth(calendarDate.getMonth()-1); renderCalendar(); }); document.getElementById('next-month').addEventListener('click', () => { calendarDate.setMonth(calendarDate.getMonth()+1); renderCalendar(); }); document.getElementById('today-button').addEventListener('click', () => { selectedDate = dateKey(today); calendarDate = new Date(today.getFullYear(),today.getMonth(),1); showPage('calendar'); });

function renderMedicines() { const list = document.getElementById('medicine-list'); document.getElementById('medicine-empty').classList.toggle('hidden', data.medicines.length > 0); list.innerHTML = data.medicines.map(medicine => `<div class="list-item"><div><h4>${escapeHtml(medicine.name)} <span class="status-chip">${escapeHtml(medicine.dose || '用量未設定')}</span></h4><p>${escapeHtml(medicine.frequency || '')}　${escapeHtml(medicine.timing || '')}<br>開始 ${formatDateShort(medicine.startDate)}${medicine.endDate ? `　終了 ${formatDateShort(medicine.endDate)}` : ''}</p></div><div class="list-actions"><button class="mini-button" data-edit-medicine="${medicine.id}">編集</button><button class="mini-button danger" data-delete-medicine="${medicine.id}">削除</button></div></div>`).join(''); renderReminders(); }
function renderReminders() { const list = document.getElementById('reminder-list'); const reminders = data.medicines.filter(item => item.reminder); list.innerHTML = reminders.length ? reminders.map(item => `<div class="list-item"><div><h4>${escapeHtml(item.name)}</h4><p>${escapeHtml(item.reminder)}　${escapeHtml(item.timing || '')}</p></div><span class="status-chip">予定</span></div>`).join('') : '<div class="empty-state">薬の編集画面で服用時間を設定すると、ここに予定が表示されます。</div>'; }
function openMedicineForm(medicine = {}) { document.getElementById('medicine-form-wrap').classList.remove('hidden'); document.getElementById('medicine-form-title').textContent = medicine.id ? '薬を編集' : '薬を追加'; const form = document.getElementById('medicine-form'); Object.entries(medicine).forEach(([key,value]) => { if (form.elements[key]) form.elements[key].value = value; }); document.getElementById('medicine-form-wrap').scrollIntoView({behavior:'smooth',block:'center'}); }
document.getElementById('new-medicine').addEventListener('click', () => { document.getElementById('medicine-form').reset(); openMedicineForm(); }); document.getElementById('cancel-medicine').addEventListener('click', () => document.getElementById('medicine-form-wrap').classList.add('hidden')); document.getElementById('medicine-form').addEventListener('submit', event => { event.preventDefault(); const values = Object.fromEntries(new FormData(event.currentTarget)); const medicine = { ...values, id:values.id || crypto.randomUUID(), reminder:values.reminder || values.timing }; const index = data.medicines.findIndex(item => item.id === medicine.id); if (index >= 0) data.medicines[index] = medicine; else data.medicines.push(medicine); saveData(); renderMedicines(); renderHome(); event.currentTarget.reset(); document.getElementById('medicine-form-wrap').classList.add('hidden'); showToast('薬の情報を保存しました'); }); document.getElementById('medicine-list').addEventListener('click', event => { const id = event.target.dataset.editMedicine || event.target.dataset.deleteMedicine; if (!id) return; const medicine = data.medicines.find(item => item.id === id); if (event.target.dataset.editMedicine) openMedicineForm(medicine); else if (confirm(`${medicine.name}を削除しますか？`)) { data.medicines = data.medicines.filter(item => item.id !== id); saveData(); renderMedicines(); renderHome(); } });

function renderAppointments() { const list = document.getElementById('appointment-list'); const sorted = [...data.appointments].sort((a,b) => new Date(a.date)-new Date(b.date)); document.getElementById('appointment-count').textContent = `${data.appointments.length}件`; document.getElementById('appointment-empty').classList.toggle('hidden', data.appointments.length > 0); list.innerHTML = sorted.map(item => `<div class="list-item"><div><h4>${escapeHtml(item.hospital)} <span class="status-chip">${escapeHtml(item.department || '診察')}</span></h4><p>${formatDateTime(item.date)}${item.doctor ? `　${escapeHtml(item.doctor)}先生` : ''}<br>${escapeHtml(item.note || '')}</p></div><button class="mini-button danger" data-delete-appointment="${item.id}">削除</button></div>`).join(''); const records = document.getElementById('visit-record-list'); document.getElementById('visit-record-empty').classList.toggle('hidden', data.visitRecords.length > 0); records.innerHTML = data.visitRecords.sort((a,b) => b.date.localeCompare(a.date)).map(item => `<div class="list-item"><div><h4>${formatDateShort(item.date)}</h4><p>${escapeHtml(item.doctorAdvice || 'メモなし')}<br>次回：${formatDateShort(item.nextDate) || '未定'}</p></div></div>`).join(''); }
document.getElementById('new-appointment').addEventListener('click', () => { document.getElementById('appointment-form-wrap').classList.remove('hidden'); document.getElementById('appointment-form').reset(); }); document.getElementById('cancel-appointment').addEventListener('click', () => document.getElementById('appointment-form-wrap').classList.add('hidden')); document.getElementById('appointment-form').addEventListener('submit', event => { event.preventDefault(); data.appointments.push({ ...Object.fromEntries(new FormData(event.currentTarget)), id:crypto.randomUUID() }); saveData(); renderAppointments(); renderHome(); event.currentTarget.reset(); document.getElementById('appointment-form-wrap').classList.add('hidden'); showToast('診察予定を保存しました'); }); document.getElementById('appointment-list').addEventListener('click', event => { const id = event.target.dataset.deleteAppointment; if (id && confirm('この診察予定を削除しますか？')) { data.appointments = data.appointments.filter(item => item.id !== id); saveData(); renderAppointments(); renderHome(); } }); document.getElementById('new-visit-record').addEventListener('click', () => document.getElementById('visit-record-form-wrap').classList.remove('hidden')); document.getElementById('cancel-visit-record').addEventListener('click', () => document.getElementById('visit-record-form-wrap').classList.add('hidden')); document.getElementById('visit-record-form').addEventListener('submit', event => { event.preventDefault(); data.visitRecords.push({ ...Object.fromEntries(new FormData(event.currentTarget)), id:crypto.randomUUID() }); saveData(); renderAppointments(); event.currentTarget.reset(); document.getElementById('visit-record-form-wrap').classList.add('hidden'); showToast('診察記録を保存しました'); });

function defaultConsultDates() { const end = dateKey(today); const startDate = new Date(today); startDate.setDate(startDate.getDate()-30); return { start:dateKey(startDate), end }; }
function renderConsultation() { const defaults = defaultConsultDates(); const start = document.getElementById('consult-start'); const end = document.getElementById('consult-end'); if (!start.value) start.value = defaults.start; if (!end.value) end.value = defaults.end; document.getElementById('consult-note').value = data.consultNote || ''; updateConsultation(); }
function updateConsultation() { const start = document.getElementById('consult-start').value; const end = document.getElementById('consult-end').value; if (!start || !end) return; const entries = Object.entries(data.records).filter(([key]) => key >= start && key <= end).sort(([a],[b]) => a.localeCompare(b)); const values = entries.map(([,record]) => record); const temperatures = values.map(item => Number(item.wellness?.temperature)).filter(Boolean); const fatigue = values.map(item => Number(item.wellness?.fatigue)).filter(Boolean); const sleep = values.map(item => Number(item.wellness?.sleepHours)).filter(Boolean); document.getElementById('consult-summary').innerHTML = summaryCard('記録日数', `${entries.length}日`) + summaryCard('平均体温', temperatures.length ? `${(temperatures.reduce((a,b)=>a+b,0)/temperatures.length).toFixed(1)}℃` : '--') + summaryCard('平均疲労感', fatigue.length ? `${(fatigue.reduce((a,b)=>a+b,0)/fatigue.length).toFixed(1)} / 5` : '--') + summaryCard('症状のあった日', `${values.filter(item => item.symptoms?.length).length}日`); document.getElementById('consult-range-label').textContent = `${formatDateShort(start)} - ${formatDateShort(end)}`; const grid = document.getElementById('consult-calendar-grid'); grid.innerHTML = entries.length ? entries.map(([key,record]) => `<button class="consult-day ${record.symptoms?.length ? 'has-symptom' : ''}" data-consult-day="${key}"><strong>${formatDateShort(key)}</strong><small>${record.symptoms?.length ? `症状 ${record.symptoms.length}件` : record.wellness?.temperature ? `体温 ${record.wellness.temperature}℃` : '記録あり'}</small></button>`).join('') : '<div class="empty-state">この期間の記録はありません。</div>'; }
function summaryCard(label,value) { return `<div class="summary-card"><small>${label}</small><strong>${value}</strong></div>`; }
document.getElementById('update-consultation').addEventListener('click', () => { data.consultNote = document.getElementById('consult-note').value; saveData(); updateConsultation(); showToast('診察モードを更新しました'); }); document.getElementById('consult-calendar-grid').addEventListener('click', event => { const button = event.target.closest('[data-consult-day]'); if (!button) return; const record = recordFor(button.dataset.consultDay); const detail = document.getElementById('consult-day-detail'); detail.classList.remove('hidden'); detail.innerHTML = `<h3>${displayDate(button.dataset.consultDay)}</h3><div class="detail-grid"><div class="detail-item"><small>体温</small><strong>${record.wellness?.temperature || '--'} ℃</strong></div><div class="detail-item"><small>疲労感</small><strong>${record.wellness?.fatigue || '--'} / 5</strong></div><div class="detail-item"><small>睡眠時間</small><strong>${record.wellness?.sleepHours || '--'} 時間</strong></div></div><p>${record.symptoms?.map(item => `${escapeHtml(item.name)}（強さ ${item.strength}/5、${escapeHtml(item.duration || '時間不明')}）`).join('<br>') || '症状の記録はありません。'}</p>`; }); document.getElementById('print-summary').addEventListener('click', () => window.print());

function renderHistory() { const defaults = defaultConsultDates(); const start = document.getElementById('history-start'); const end = document.getElementById('history-end'); if (!start.value) start.value = defaults.start; if (!end.value) end.value = defaults.end; renderChart(); renderSearch(); }
function renderChart() { const start = document.getElementById('history-start').value; const end = document.getElementById('history-end').value; const entries = Object.entries(data.records).filter(([key,record]) => key >= start && key <= end && record.wellness?.[activeMetric]).sort(([a],[b]) => a.localeCompare(b)).slice(-14); const numbers = entries.map(([,record]) => Number(record.wellness[activeMetric])); const max = activeMetric === 'temperature' ? 40 : activeMetric === 'fatigue' ? 5 : 10; document.getElementById('chart').innerHTML = entries.length ? entries.map(([,record]) => `<div class="bar-wrap"><span class="bar-value">${record.wellness[activeMetric]}</span><div class="bar" style="height:${Math.max(3,Number(record.wellness[activeMetric])/max*145)}px"></div></div>`).join('') : '<div class="empty-state">この期間に表示できる記録がありません。</div>'; document.getElementById('chart-labels').innerHTML = entries.map(([key]) => `<span>${formatDateShort(key)}</span>`).join(''); }
function renderSearch() { const query = document.getElementById('symptom-search').value.trim().toLowerCase(); const results = []; Object.entries(data.records).forEach(([key,record]) => (record.symptoms || []).forEach(symptom => { if (!query || symptom.name.toLowerCase().includes(query)) results.push({key,symptom}); })); document.getElementById('search-results').innerHTML = results.length ? results.sort((a,b) => b.key.localeCompare(a.key)).map(item => `<div class="search-results-item"><strong>${formatDateShort(item.key)}</strong><span>${escapeHtml(item.symptom.name)}　強さ ${item.symptom.strength}/5　${escapeHtml(item.symptom.duration || '継続時間未入力')}</span><p>${escapeHtml(item.symptom.impact || item.symptom.note || '')}</p></div>`).join('') : '<div class="empty-state">該当する症状の記録はありません。</div>'; }
document.querySelectorAll('.chart-tab').forEach(tab => tab.addEventListener('click', () => { activeMetric = tab.dataset.metric; document.querySelectorAll('.chart-tab').forEach(item => item.classList.toggle('active', item === tab)); renderChart(); })); document.getElementById('history-start').addEventListener('change', renderChart); document.getElementById('history-end').addEventListener('change', renderChart); document.getElementById('symptom-search').addEventListener('input', renderSearch);

document.getElementById('profile-form').addEventListener('submit', async event => {
  event.preventDefault();
  data.profile = Object.fromEntries(new FormData(event.currentTarget));
  saveData();
  await saveProfileToCloud(data.profile);
});
function renderProfile() { const form = document.getElementById('profile-form'); Object.entries(data.profile).forEach(([name,value]) => { if (form.elements[name]) form.elements[name].value = value; }); }
async function loadProfileFromCloud() {
  const { data: userData, error: userError } =
    await supabaseClient.auth.getUser();

  if (userError || !userData.user) return;

  const { data: profile, error } = await supabaseClient
    .from('profiles')
    .select('name,birth_date,gender,height,weight,note')
    .eq('user_id', userData.user.id)
    .maybeSingle();

  if (error) {
    showToast('基本情報の読み込みに失敗しました');
    return;
  }

  if (!profile) return;

  data.profile = {
    name: profile.name || '',
    birthDate: profile.birth_date || '',
    gender: profile.gender || '',
    height: profile.height ?? '',
    weight: profile.weight ?? '',
    note: profile.note || ''
  };

  saveData();
  renderProfile();
}

async function saveProfileToCloud(profile) {
  const { data: userData, error: userError } =
    await supabaseClient.auth.getUser();

  if (userError || !userData.user) {
    showToast('ログイン状態を確認できません');
    return;
  }

  const { error } = await supabaseClient
    .from('profiles')
    .upsert({
      user_id: userData.user.id,
      name: profile.name || null,
      birth_date: profile.birthDate || null,
      gender: profile.gender || null,
      height: profile.height ? Number(profile.height) : null,
      weight: profile.weight ? Number(profile.weight) : null,
      note: profile.note || null
    }, { onConflict: 'user_id' });

  if (error) {
    showToast('クラウド保存に失敗しました');
    return;
  }

  showToast('基本情報をクラウドに保存しました');
}
function escapeHtml(value) { return String(value || '').replace(/[&<>'"]/g, character => ({'&':'&amp;','<':'&lt;','>':'&gt;',"'":'&#39;','"':'&quot;'}[character])); }
function checkReminders() { const now = new Date(); const current = `${String(now.getHours()).padStart(2,'0')}:${String(now.getMinutes()).padStart(2,'0')}`; const medicine = data.medicines.find(item => item.reminder === current); if (medicine && !document.getElementById('notification-banner').classList.contains('hidden')) return; if (medicine) { document.getElementById('notification-title').textContent = `${medicine.name}の服薬時間です`; document.getElementById('notification-text').textContent = `${medicine.dose || ''} ${medicine.timing || ''}`; document.getElementById('notification-banner').classList.remove('hidden'); if ('Notification' in window && Notification.permission === 'granted') new Notification('服薬の時間です', { body:medicine.name }); } }
document.getElementById('notification-done').addEventListener('click', () => { const banner = document.getElementById('notification-banner'); banner.classList.add('hidden'); selectedDate = dateKey(today); const record = recordFor(selectedDate); const medicine = data.medicines.find(item => `${item.name}の服薬時間です` === document.getElementById('notification-title').textContent); if (medicine) { record.medications[medicine.id] = true; data.records[selectedDate] = record; saveData(); } }); document.getElementById('notification-later').addEventListener('click', () => document.getElementById('notification-banner').classList.add('hidden'));
function init() { renderHome(); renderCalendar(); renderMedicines(); renderAppointments(); renderProfile(); renderConsultation(); if ('Notification' in window && Notification.permission === 'default') Notification.requestPermission().catch(() => {}); reminderTimer = setInterval(checkReminders, 30000); }
init();
loadProfileFromCloud();