const SUPABASE_URL = 'https://osfgsawgctbsgibcablh.supabase.co';
const SUPABASE_KEY = 'sb_publishable_fM_SOH9z-J1V6tPGgVxrgA_CdTj3v0i';
const DAY_NAMES = ['อาทิตย์', 'จันทร์', 'อังคาร', 'พุธ', 'พฤหัสบดี', 'ศุกร์', 'เสาร์'];

const db = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY);

let currentUser = null;
let currentUid = null;
let pinMode = 'gateway';
let enteredPin = '';
let logoutTimer = null;
let confirmCb = null;
let authCb = null;
let lastReceiptText = '';
let lastReceiptDataUrl = '';

let state = {
  staff: [],
  clients: [],
  loans: [],
  payments: [],
  adminPeriod: 'month',
  curPay: null,
  dailyFine: 100
};

window.onload = () => {
  const saved = sessionStorage.getItem('fintechAuthData');
  if (saved) {
    try {
      currentUser = JSON.parse(saved);
      enterApp();
      return;
    } catch {
      sessionStorage.removeItem('fintechAuthData');
    }
  }

  showView('viewLogin', true);
  const params = new URLSearchParams(window.location.search);
  currentUid = params.get('uid');
  if (currentUid) {
    pinMode = 'nfc';
    document.getElementById('pinHeaderBadge').className = 'badge bg-success bg-opacity-10 text-success px-3 py-2 rounded-pill fs-6 mt-2';
    document.getElementById('pinHeaderBadge').innerText = `✅ พนักงาน: ${currentUid.toUpperCase()}`;
    document.getElementById('pinSubText').innerText = 'กดรหัส PIN 4 หลักเพื่อเข้าสู่ระบบทันที';
    window.history.replaceState({}, document.title, window.location.pathname);
  }
};

function showView(id, isFlex = false) {
  document.querySelectorAll('.app-view').forEach(v => v.classList.remove('active', 'active-flex'));
  document.getElementById(id).classList.add(isFlex ? 'active-flex' : 'active');
}

function toggleL(show) {
  document.getElementById('loader').style.display = show ? 'flex' : 'none';
}

function openModal(id) {
  document.getElementById(id).style.display = 'flex';
}

function closeModal(id) {
  document.getElementById(id).style.display = 'none';
}

function showAlert(msg, isError = false) {
  document.getElementById('alertIcon').innerText = isError ? '❌' : '✅';
  document.getElementById('alertTitle').innerText = isError ? 'แจ้งเตือน' : 'สำเร็จ';
  document.getElementById('alertTitle').className = isError ? 'fw-bold text-danger mt-2 mb-2' : 'fw-bold text-primary mt-2 mb-2';
  document.getElementById('alertMsg').innerText = msg;
  document.getElementById('alertBtn').className = isError ? 'btn-tap bg-danger text-white w-100' : 'btn-tap bg-primary text-white w-100';
  openModal('modalAlert');
}

function showConfirm(msg, cb) {
  document.getElementById('confirmMsg').innerText = msg;
  confirmCb = cb;
  openModal('modalConfirm');
}

async function executeConfirm() {
  closeModal('modalConfirm');
  if (confirmCb) await confirmCb();
  confirmCb = null;
}

function closeConfirm() {
  closeModal('modalConfirm');
  confirmCb = null;
}

function promptAuth(cb) {
  authCb = cb;
  document.getElementById('authSecretInput').value = '';
  openModal('modalPinAuth');
}

async function confirmPinAuth() {
  const val = document.getElementById('authSecretInput').value.trim();
  const realSecret = decodeURIComponent(escape(atob(currentUser.token)));
  if (val === realSecret) {
    closeModal('modalPinAuth');
    if (authCb) await authCb();
    authCb = null;
  } else {
    showAlert('รหัสยืนยันไม่ถูกต้อง', true);
  }
}

function zoomImage(url) {
  if (!url) return;
  document.getElementById('fullImg').src = url;
  document.getElementById('imgViewer').style.display = 'flex';
}

function markFileSelected(input, labelId, text) {
  const lbl = document.getElementById(labelId);
  if (input.files && input.files[0]) {
    lbl.classList.add('has-file');
    lbl.querySelector('span').innerText = text;
  }
}

function cleanPhone(phone) {
  return String(phone || '').replace(/[^0-9+]/g, '');
}

function copyText(text, successMsg = 'คัดลอกเรียบร้อยแล้ว') {
  if (navigator.clipboard && window.isSecureContext) {
    navigator.clipboard.writeText(text).then(() => showAlert(successMsg)).catch(() => fallbackCopy(text, successMsg));
  } else {
    fallbackCopy(text, successMsg);
  }
}

function fallbackCopy(text, successMsg) {
  const ta = document.createElement('textarea');
  ta.value = text;
  ta.style.position = 'fixed';
  ta.style.left = '-9999px';
  document.body.appendChild(ta);
  ta.select();
  try {
    document.execCommand('copy');
    showAlert(successMsg);
  } catch {
    prompt('คัดลอกข้อความด้านล่าง:', text);
  }
  ta.remove();
}

function buildReceiptText(clientName, loanId, instNo, totalPaid, remainPrin, nextDue, payDate, isClosed) {
  const instLabel = Number(instNo) === 0 ? 'หักดอกเบี้ยล่วงหน้า' : `งวดที่ ${instNo}`;
  const dueText = isClosed ? 'ปิดยอดเรียบร้อยแล้ว ✅' : formatThaiDate(nextDue);
  return [
    '🧾 ใบเสร็จรับชำระเงิน',
    '━━━━━━━━━━━━━━━',
    `👤 ลูกค้า: ${clientName}`,
    `🏷️ รหัสสัญญา: ${loanId}`,
    `📅 วันที่: ${formatThaiDate(payDate)}`,
    `🔢 รายการ: ${instLabel}`,
    `💰 ยอดชำระ: ฿${Math.round(Number(totalPaid)).toLocaleString()}`,
    `📉 เงินต้นคงเหลือ: ฿${Math.round(Number(remainPrin)).toLocaleString()}`,
    `📆 กำหนดชำระถัดไป: ${dueText}`,
    '━━━━━━━━━━━━━━━',
    'ขอบคุณครับ 🙏'
  ].join('\n');
}

function showReceiptModal(text, data = null) {
  lastReceiptText = text;
  const previewBox = document.getElementById('receiptPreview');
  const imgEl = document.getElementById('receiptImgPreview');
  previewBox.innerText = text;

  if (data) {
    lastReceiptDataUrl = generateReceiptSlipImage(data);
    imgEl.src = lastReceiptDataUrl;
    imgEl.style.display = 'block';
    previewBox.style.display = 'none';
  } else {
    lastReceiptDataUrl = '';
    imgEl.style.display = 'none';
    previewBox.style.display = 'block';
  }
  openModal('modalReceipt');
}

function generateReceiptSlipImage(d) {
  const canvas = document.createElement('canvas');
  canvas.width = 720;
  canvas.height = 900;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  const grad = ctx.createLinearGradient(0, 0, 720, 210);
  grad.addColorStop(0, '#0f172a');
  grad.addColorStop(1, '#1d4ed8');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 720, 210);

  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 38px Prompt, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('Fintech Pro', 360, 88);

  ctx.fillStyle = '#bbf7d0';
  ctx.font = 'bold 28px Prompt, sans-serif';
  ctx.fillText('✔ ใบเสร็จรับชำระเงิน', 360, 145);

  ctx.fillStyle = '#eff6ff';
  ctx.fillRect(48, 245, 624, 130);
  ctx.fillStyle = '#64748b';
  ctx.font = '24px Prompt, sans-serif';
  ctx.fillText('ยอดชำระสุทธิ', 360, 290);
  ctx.fillStyle = '#1d4ed8';
  ctx.font = 'bold 54px Prompt, sans-serif';
  ctx.fillText(`฿${d.totalPaid}`, 360, 355);

  const rows = [
    ['ลูกค้า', d.clientName],
    ['รหัสสัญญา', d.loanId],
    ['วันที่ชำระ', d.payDate],
    ['รายการ', d.instLabel],
    ['เงินต้นคงเหลือ', `฿${d.remainPrin}`],
    ['กำหนดชำระถัดไป', d.dueText],
    ['ผู้รับเงิน', d.receiver]
  ];

  let y = 440;
  rows.forEach(([label, val]) => {
    ctx.textAlign = 'left';
    ctx.fillStyle = '#64748b';
    ctx.font = '24px Prompt, sans-serif';
    ctx.fillText(label, 52, y);

    ctx.textAlign = 'right';
    ctx.fillStyle = '#0f172a';
    ctx.font = 'bold 24px Prompt, sans-serif';
    ctx.fillText(String(val || '-'), 668, y);

    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(52, y + 18);
    ctx.lineTo(668, y + 18);
    ctx.stroke();
    y += 58;
  });

  ctx.textAlign = 'center';
  ctx.fillStyle = '#94a3b8';
  ctx.font = '20px Prompt, sans-serif';
  ctx.fillText('ขอบคุณที่ใช้บริการครับ', 360, 865);

  return canvas.toDataURL('image/png');
}

async function shareOrDownloadReceipt() {
  if (!lastReceiptDataUrl) return showAlert('ไม่พบรูปสลิป', true);
  try {
    const res = await fetch(lastReceiptDataUrl);
    const blob = await res.blob();
    const file = new File([blob], `receipt_${Date.now()}.png`, { type: 'image/png' });

    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      await navigator.share({ files: [file], title: 'ใบเสร็จรับชำระเงิน' });
      return;
    }
  } catch (e) {
    if (e.name === 'AbortError') return;
  }

  const a = document.createElement('a');
  a.href = lastReceiptDataUrl;
  a.download = `receipt_${Date.now()}.png`;
  a.click();
  showAlert('บันทึกรูปสลิปเรียบร้อยแล้ว');
}

function copyCurrentReceipt() {
  copyText(lastReceiptText, 'คัดลอกใบเสร็จแล้ว นำไปวางส่งใน LINE ได้เลยครับ');
}

function openPayReceiptSlip(payId) {
  const p = state.payments.find(x => x.id === payId);
  if (!p) return;
  const c = getClient(p.client_id);
  const l = state.loans.find(x => x.id === p.loan_id);
  const remain = l ? l.remaining_principal : 0;
  const nextDue = l ? l.next_due_date : '';
  const isClosed = l ? l.status === 'Closed' : false;
  const text = buildReceiptText(c.name, p.loan_id, p.installment_no, p.total_paid, remain, nextDue, p.paid_at, isClosed);
  showReceiptModal(text, {
    clientName: c.name,
    loanId: p.loan_id,
    instLabel: Number(p.installment_no) === 0 ? 'หักดอกเบี้ยล่วงหน้า' : `งวดที่ ${p.installment_no}`,
    totalPaid: Math.round(Number(p.total_paid)).toLocaleString(),
    remainPrin: Math.round(Number(remain)).toLocaleString(),
    dueText: isClosed ? 'ปิดยอดเรียบร้อยแล้ว' : formatThaiDate(nextDue),
    payDate: formatThaiDate(p.paid_at),
    receiver: p.receiver_name || '-'
  });
}

function getTodayISO() {
  const d = new Date();
  d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
  return d.toISOString().split('T')[0];
}

function formatThaiDate(dateStr) {
  if (!dateStr) return '-';
  const d = new Date(String(dateStr).includes('T') ? dateStr : String(dateStr).replace(/-/g, '/'));
  if (isNaN(d.getTime())) return '-';
  return DAY_NAMES[d.getDay()] + ' ' + d.toLocaleDateString('th-TH');
}

function daysBetween(dateStr) {
  const target = new Date(String(dateStr).replace(/-/g, '/'));
  const today = new Date();
  target.setHours(0, 0, 0, 0);
  today.setHours(0, 0, 0, 0);
  return Math.ceil((target.getTime() - today.getTime()) / 86400000);
}

async function writeLog(action, details) {
  try {
    await db.from('logs').insert([{ user_id: currentUser ? currentUser.userId : 'system', action, details }]);
  } catch {}
}

function compressImageToBlob(file, maxWidth = 800) {
  return new Promise(resolve => {
    if (!file) return resolve(null);
    const reader = new FileReader();
    reader.readAsDataURL(file);
    reader.onload = e => {
      const img = new Image();
      img.src = e.target.result;
      img.onload = () => {
        const canvas = document.createElement('canvas');
        const scale = Math.min(1, maxWidth / img.width);
        canvas.width = img.width * scale;
        canvas.height = img.height * scale;
        canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
        canvas.toBlob(blob => resolve(blob), 'image/jpeg', 0.7);
      };
    };
  });
}

async function uploadImage(file, folder, prefix) {
  if (!file) return '';
  const blob = await compressImageToBlob(file);
  if (!blob) return '';
  const path = `${folder}/${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}.jpg`;
  const { error } = await db.storage.from('fintech-files').upload(path, blob, { contentType: 'image/jpeg', upsert: true });
  if (error) return '';
  return db.storage.from('fintech-files').getPublicUrl(path).data.publicUrl;
}

function pressPin(num) {
  if (enteredPin.length >= 4) return;
  enteredPin += num;
  updatePinDots();
  if (enteredPin.length === 4) {
    setTimeout(() => pinMode === 'gateway' ? checkGatewayPin() : submitNfcLogin(), 120);
  }
}

function deletePin() {
  enteredPin = enteredPin.slice(0, -1);
  updatePinDots();
}

function clearPin() {
  enteredPin = '';
  updatePinDots();
}

function updatePinDots(isError = false) {
  document.querySelectorAll('#pinDots .pin-dot').forEach((d, i) => {
    d.classList.remove('filled', 'error');
    if (isError) d.classList.add('error');
    else if (i < enteredPin.length) d.classList.add('filled');
  });
}

function triggerPinError(msg) {
  updatePinDots(true);
  const card = document.getElementById('loginCard');
  card.classList.remove('shake');
  void card.offsetWidth;
  card.classList.add('shake');
  setTimeout(() => {
    enteredPin = '';
    updatePinDots(false);
    if (msg) showAlert(msg, true);
  }, 400);
}

async function checkGatewayPin() {
  toggleL(true);
  try {
    const { data, error } = await db.rpc('verify_gateway_pin', { p_pin: enteredPin });
    if (error) throw error;
    if (data === true) {
      document.getElementById('stepPinPad').style.display = 'none';
      document.getElementById('stepManualLogin').style.display = 'block';
      setTimeout(() => document.getElementById('loginUserId').focus(), 200);
    } else {
      triggerPinError('รหัสปลดล็อคไม่ถูกต้อง');
    }
  } catch (err) {
    triggerPinError('ตรวจสอบรหัสไม่ได้: ' + err.message);
  } finally {
    toggleL(false);
  }
}

function togglePass() {
  const inp = document.getElementById('loginPassword');
  inp.type = inp.type === 'password' ? 'text' : 'password';
}

async function submitNfcLogin() {
  toggleL(true);
  try {
    const { data, error } = await db.rpc('login_nfc', { p_uid: currentUid.trim(), p_pin: enteredPin });
    if (error) throw error;
    const user = data && data[0];
    if (!user || user.status !== 'Active') {
      toggleL(false);
      return triggerPinError('รหัส PIN ไม่ถูกต้อง หรือบัญชีถูกระงับ');
    }
    saveSession(user.id, user.name, user.role, user.group_name, enteredPin);
    await writeLog('Login (NFC)', `${user.name} เข้าสู่ระบบผ่าน NFC`);
    enterApp();
  } catch (err) {
    toggleL(false);
    triggerPinError('เชื่อมต่อไม่ได้: ' + err.message);
  }
}

async function submitLogin() {
  const u = document.getElementById('loginUserId').value.trim();
  const p = document.getElementById('loginPassword').value.trim();
  toggleL(true);
  try {
    const { data, error } = await db.rpc('login_manual', { p_uid: u, p_pass: p });
    if (error) throw error;
    const user = data && data[0];
    if (!user) {
      toggleL(false);
      return showAlert('รหัสผู้ใช้งานหรือรหัสผ่านไม่ถูกต้อง', true);
    }
    if (user.status !== 'Active') {
      toggleL(false);
      return showAlert('บัญชีถูกระงับการใช้งาน', true);
    }
    saveSession(user.id, user.name, user.role, user.group_name, p);
    await writeLog('Login', `${user.role === 'Client' ? 'ลูกค้า ' : ''}${user.name} เข้าสู่ระบบ`);
    enterApp();
  } catch (err) {
    toggleL(false);
    showAlert('เชื่อมต่อไม่ได้: ' + err.message, true);
  }
}

function saveSession(userId, name, role, groupName, secret) {
  currentUser = { userId, name, role, groupName: groupName || '', token: btoa(unescape(encodeURIComponent(secret))) };
  sessionStorage.setItem('fintechAuthData', JSON.stringify(currentUser));
}

function resetTimer() {
  clearTimeout(logoutTimer);
  if (currentUser) logoutTimer = setTimeout(logout, 3600000);
}

function logout() {
  clearTimeout(logoutTimer);
  sessionStorage.removeItem('fintechAuthData');
  window.location.reload();
}

async function enterApp() {
  ['click', 'touchstart', 'keypress'].forEach(e => document.addEventListener(e, resetTimer));
  resetTimer();
  const today = getTodayISO();
  if (currentUser.role === 'Client') {
    showView('viewClient');
    await loadClientData();
  } else if (currentUser.role === 'User') {
    showView('viewUser');
    document.getElementById('uNavName').innerText = 'คุณ ' + currentUser.name;
    document.getElementById('uNavGroup').innerText = 'สาย: ' + (currentUser.groupName || '-');
    document.getElementById('uFilterDueDate').value = today;
    await loadAllData();
  } else {
    showView('viewAdmin');
    document.getElementById('aFilterDueDate').value = today;
    await loadAllData();
  }
}

async function loadClientData() {
  toggleL(true);
  try {
    const [{ data: cli }, { data: loans }, { data: pays }] = await Promise.all([
      db.from('clients').select('*').eq('id', currentUser.userId).single(),
      db.from('loans').select('*').eq('client_id', currentUser.userId).neq('status', 'Deleted').order('start_date', { ascending: false }),
      db.from('payments').select('*').eq('client_id', currentUser.userId).order('paid_at', { ascending: false })
    ]);

    document.getElementById('cliName').innerText = `${cli.name} ${cli.nickname ? `(${cli.nickname})` : ''}`;
    document.getElementById('cliPhone').innerText = cli.phone || '-';
    if (cli.photo_url) {
      document.getElementById('cliPhotoBox').innerHTML = `<img src="${cli.photo_url}" style="width:100%;height:100%;object-fit:cover;">`;
    }

    document.getElementById('cliLoansList').innerHTML = (loans || []).map(l => `
      <div class="item-card">
        <div class="d-flex justify-content-between mb-1">
          <b>${l.id}</b>
          <span class="badge ${l.status === 'Active' ? 'bg-success' : 'bg-secondary'}">${l.status === 'Active' ? 'กำลังกู้' : 'ปิดยอดแล้ว'}</span>
        </div>
        <div class="d-flex justify-content-between mt-2">
          <div><div class="small text-muted">ยอดกู้</div><b>฿${Math.round(l.original_principal).toLocaleString()}</b></div>
          <div class="text-end"><div class="small text-muted">คงเหลือ</div><b class="text-danger fs-5">฿${Math.round(l.remaining_principal).toLocaleString()}</b></div>
        </div>
        <div class="small text-muted mt-2 pt-2 border-top d-flex justify-content-between">
          <span>เริ่ม: ${formatThaiDate(l.start_date)}</span>
          <span>ดิว: ${l.status === 'Active' ? formatThaiDate(l.next_due_date) : '-'}</span>
        </div>
      </div>
    `).join('') || '<div class="pro-card text-center text-muted">ไม่มีข้อมูลสัญญา</div>';

    document.getElementById('cliPaysList').innerHTML = (pays || []).map(p => `
      <div class="item-card" style="border-left-color: var(--success);">
        <div class="d-flex justify-content-between align-items-center">
          <div>
            <b>${p.installment_no === 0 ? 'หักดอกล่วงหน้า' : 'งวดที่ ' + p.installment_no}</b>
            <div class="small text-muted">${formatThaiDate(p.paid_at)}</div>
          </div>
          <b class="text-success fs-5">+฿${Math.round(p.total_paid).toLocaleString()}</b>
        </div>
      </div>
    `).join('') || '<div class="pro-card text-center text-muted">ยังไม่มีประวัติการชำระ</div>';
  } finally {
    toggleL(false);
  }
}

async function loadAllData() {
  toggleL(true);
  try {
    const isUser = currentUser.role === 'User';
    let clientQuery = db.from('clients').select('*').neq('status', 'Deleted').order('created_at', { ascending: false });
    if (isUser) clientQuery = clientQuery.eq('group_name', currentUser.groupName);

    const [{ data: staff }, { data: clients }, { data: loans }, { data: pays }, fineRes] = await Promise.all([
      db.from('system_users').select('*').neq('status', 'Deleted'),
      clientQuery,
      db.from('loans').select('*').neq('status', 'Deleted').order('next_due_date', { ascending: true }),
      db.from('payments').select('*').order('paid_at', { ascending: false }).limit(500),
      db.rpc('get_daily_fine').then(r => r, () => ({ data: 100 }))
    ]);

    state.staff = staff || [];
    state.clients = clients || [];
    const clientIds = new Set(state.clients.map(c => c.id));
    state.loans = (loans || []).filter(l => !isUser || clientIds.has(l.client_id));
    state.payments = (pays || []).filter(p => !isUser || clientIds.has(p.client_id));
    state.dailyFine = Number(fineRes && fineRes.data) || 100;

    if (isUser) {
      renderUserDash();
      renderUserLoans();
      renderUserClients();
      renderUserPays();
    } else {
      populateAdminFilters();
      renderAdminDash();
      renderAdminStaff();
      renderAdminClients();
      renderAdminLoans();
      renderAdminPays();
    }
  } catch (err) {
    showAlert('โหลดข้อมูลไม่สำเร็จ: ' + err.message, true);
  } finally {
    toggleL(false);
  }
}

function getClient(id) {
  return state.clients.find(c => c.id === id) || { name: 'ไม่ระบุ', nickname: '', phone: '', group_name: '-' };
}

function getStaff(id) {
  return state.staff.find(s => s.id === id) || { name: 'ไม่ระบุ' };
}

function getLoanCalc(loan) {
  const paidCount = state.payments.filter(p => p.loan_id === loan.id && p.installment_no !== 0).length;
  const remInst = Math.max(1, loan.installments - paidCount);
  const remPrin = Number(loan.remaining_principal);
  const expPrin = remPrin / remInst;
  const expInt = remPrin * (Number(loan.rate) / 100);
  return {
    paidCount,
    currentInst: Math.min(paidCount + 1, loan.installments),
    remInst,
    expPrin,
    expInt,
    expTotal: expPrin + expInt
  };
}

function switchUserTab(tab) {
  ['Dash', 'Loans', 'Clients', 'Pays'].forEach(t => {
    document.getElementById('uTab' + t).style.display = t === tab ? 'block' : 'none';
    document.getElementById('uNav' + t).classList.toggle('active', t === tab);
  });
}

function renderUserDash() {
  const activeLoans = state.loans.filter(l => l.status === 'Active');
  const totalLoan = activeLoans.reduce((s, l) => s + Number(l.original_principal), 0);
  const totalRemain = activeLoans.reduce((s, l) => s + Number(l.remaining_principal), 0);
  const activeClients = new Set(activeLoans.map(l => l.client_id)).size;

  document.getElementById('uTotalLoan').innerText = Math.round(totalLoan).toLocaleString();
  document.getElementById('uTotalRemain').innerText = Math.round(totalRemain).toLocaleString();
  document.getElementById('uTotalClients').innerText = activeClients;

  const alerts = activeLoans.filter(l => daysBetween(l.next_due_date) <= 3);
  document.getElementById('uAlertsList').innerHTML = alerts.map(l => {
    const c = getClient(l.client_id);
    const tel = cleanPhone(c.phone);
    const dLeft = daysBetween(l.next_due_date);
    const calc = getLoanCalc(l);
    const badge = dLeft < 0 ? `<span class="badge bg-danger">เกิน ${Math.abs(dLeft)} วัน</span>` : (dLeft === 0 ? `<span class="badge bg-warning text-dark">ครบวันนี้</span>` : `<span class="badge bg-success">อีก ${dLeft} วัน</span>`);
    return `
      <div class="item-card" style="border-left-color: var(--danger);" onclick="openLoanDetail('${l.id}')">
        <div class="d-flex justify-content-between align-items-center mb-2">
          <b class="fs-6 text-truncate">👤 ${c.name} ${c.nickname ? `(${c.nickname})` : ''}</b>
          ${badge}
        </div>
        <div class="d-flex justify-content-between mb-2">
          <div><div class="small text-muted">คงค้าง</div><b class="text-primary">฿${Math.round(l.remaining_principal).toLocaleString()}</b></div>
          <div class="text-end"><div class="small text-muted">ค่างวด (${calc.currentInst}/${l.installments})</div><b class="text-success">฿${Math.round(calc.expTotal).toLocaleString()}</b></div>
        </div>
        <div class="d-flex gap-2">
          ${tel ? `<a href="tel:${tel}" class="btn-tap bg-success text-white px-3" onclick="event.stopPropagation()">📞 โทร</a>` : ''}
          <button class="btn-tap bg-primary text-white flex-fill" onclick="event.stopPropagation(); openPayModal('${l.id}')">💸 รับชำระเงิน</button>
        </div>
      </div>`;
  }).join('') || '<div class="pro-card text-center text-muted">ไม่มีรายการค้างชำระ / ใกล้ครบกำหนด</div>';
}

function renderUserLoans() {
  const q = document.getElementById('uSearchLoan').value.toLowerCase();
  const cy = document.getElementById('uFilterCycle').value;
  const st = document.getElementById('uFilterStatus').value;

  const list = state.loans.filter(l => {
    const c = getClient(l.client_id);
    const matchQ = (c.name + c.nickname + l.id).toLowerCase().includes(q);
    const matchCy = cy === 'all' || String(l.cycle_days) === cy;
    const matchSt = st === 'all' || l.status === st;
    return matchQ && matchCy && matchSt;
  });

  document.getElementById('uLoansList').innerHTML = list.map(l => {
    const c = getClient(l.client_id);
    return `
      <div class="item-card" onclick="openLoanDetail('${l.id}')">
        <div class="d-flex justify-content-between align-items-center mb-1">
          <b>👤 ${c.name} ${c.nickname ? `(${c.nickname})` : ''}</b>
          <span class="badge ${l.status === 'Active' ? 'bg-success' : 'bg-secondary'}">${l.status === 'Active' ? 'กำลังกู้' : 'ปิดยอด'}</span>
        </div>
        <div class="small text-muted mb-2">🏷️ ${l.id} | รอบ ${l.cycle_days} วัน | ดิว ${formatThaiDate(l.next_due_date)}</div>
        <div class="d-flex justify-content-between align-items-center">
          <div><span class="small text-muted">คงเหลือ: </span><b class="text-danger fs-5">฿${Math.round(l.remaining_principal).toLocaleString()}</b></div>
          ${l.status === 'Active' ? `<button class="btn btn-primary fw-bold rounded-pill px-3" onclick="event.stopPropagation(); openPayModal('${l.id}')">รับเงิน</button>` : ''}
        </div>
      </div>`;
  }).join('') || '<div class="pro-card text-center text-muted">ไม่พบข้อมูลสัญญา</div>';
}

function renderUserClients() {
  const q = document.getElementById('uSearchClient').value.toLowerCase();
  const list = state.clients.filter(c => (c.name + c.nickname + c.phone).toLowerCase().includes(q));
  document.getElementById('uClientsList').innerHTML = list.map(c => {
    const tel = cleanPhone(c.phone);
    const photo = c.photo_url ? `<img src="${c.photo_url}" class="avatar-sm">` : `<div class="avatar-sm d-flex align-items-center justify-content-center fs-4">👤</div>`;
    return `
      <div class="item-card d-flex align-items-center gap-3" onclick="openClientProfile('${c.id}')">
        ${photo}
        <div class="flex-grow-1 text-truncate">
          <b class="d-block text-truncate">${c.name} ${c.nickname ? `(${c.nickname})` : ''}</b>
          <div class="small text-muted">📞 ${c.phone || '-'}</div>
        </div>
        ${tel ? `<a href="tel:${tel}" class="btn btn-success fw-bold rounded-pill px-3" onclick="event.stopPropagation()">📞 โทร</a>` : ''}
      </div>`;
  }).join('') || '<div class="pro-card text-center text-muted">ไม่มีข้อมูลลูกค้า</div>';
}

function renderUserPays() {
  document.getElementById('uPaysList').innerHTML = state.payments.map(p => {
    const c = getClient(p.client_id);
    return `
      <div class="item-card" style="border-left-color: var(--success);">
        <div class="d-flex justify-content-between align-items-center">
          <div>
            <b>👤 ${c.name}</b>
            <div class="small text-muted">${formatThaiDate(p.paid_at)} | งวดที่ ${p.installment_no}</div>
            <div class="small text-primary">รับโดย: ${p.receiver_name || '-'}</div>
          </div>
          <div class="text-end">
            <b class="text-success fs-5 d-block">+฿${Math.round(p.total_paid).toLocaleString()}</b>
            <div class="d-flex gap-1 justify-content-end mt-1">
              <button class="btn btn-sm btn-outline-success fw-bold" onclick="openPayReceiptSlip('${p.id}')">🧾 สลิป</button>
              ${p.slip_url ? `<button class="btn btn-sm btn-outline-primary" onclick="zoomImage('${p.slip_url}')">📷</button>` : ''}
            </div>
          </div>
        </div>
      </div>`;
  }).join('') || '<div class="pro-card text-center text-muted">ยังไม่มีประวัติรับเงิน</div>';
}

function switchAdminTab(tab) {
  ['Dash', 'Staff', 'Clients', 'Loans', 'Pays'].forEach(t => {
    document.getElementById('aTab' + t).style.display = t === tab ? 'block' : 'none';
    document.getElementById('aNav' + t).classList.toggle('active', t === tab);
  });
}

function setAdminPeriod(p) {
  state.adminPeriod = p;
  document.getElementById('aChipToday').classList.toggle('active', p === 'today');
  document.getElementById('aChipMonth').classList.toggle('active', p === 'month');
  document.getElementById('aChipAll').classList.toggle('active', p === 'all');
  renderAdminDash();
}

function populateAdminFilters() {
  const groups = [...new Set([...state.clients.map(c => c.group_name), ...state.staff.map(s => s.group_name)].filter(Boolean))];
  const gOpt = '<option value="all">ทุกสายงาน</option>' + groups.map(g => `<option value="${g}">สาย: ${g}</option>`).join('');
  document.getElementById('aFilterGroup').innerHTML = gOpt;
  document.getElementById('aLoanGroup').innerHTML = gOpt;
  document.getElementById('aFilterStaff').innerHTML = '<option value="all">พนักงานทุกคน</option>' + state.staff.map(s => `<option value="${s.id}">${s.name}</option>`).join('');
}

function renderAdminDash() {
  const gFilter = document.getElementById('aFilterGroup').value;
  const sFilter = document.getElementById('aFilterStaff').value;
  const today = getTodayISO();
  const thisMonth = today.slice(0, 7);

  let totalLoan = 0, totalRemain = 0, totalCollected = 0, totalProfit = 0;
  const activeClients = new Set();
  const groupSum = {};

  state.loans.forEach(l => {
    if (l.status !== 'Active') return;
    const c = getClient(l.client_id);
    if (gFilter !== 'all' && c.group_name !== gFilter) return;
    if (sFilter !== 'all' && l.operator_id !== sFilter) return;
    if (state.adminPeriod === 'today' && l.start_date !== today) return;
    if (state.adminPeriod === 'month' && !String(l.start_date).startsWith(thisMonth)) return;

    totalLoan += Number(l.original_principal);
    totalRemain += Number(l.remaining_principal);
    activeClients.add(l.client_id);

    const g = c.group_name || 'ไม่ระบุสาย';
    if (!groupSum[g]) groupSum[g] = { loan: 0, remain: 0 };
    groupSum[g].loan += Number(l.original_principal);
    groupSum[g].remain += Number(l.remaining_principal);
  });

  state.payments.forEach(p => {
    const c = getClient(p.client_id);
    const l = state.loans.find(x => x.id === p.loan_id);
    if (gFilter !== 'all' && c.group_name !== gFilter) return;
    if (sFilter !== 'all' && (!l || l.operator_id !== sFilter)) return;
    const paidDate = String(p.paid_at || '').slice(0, 10);
    if (state.adminPeriod === 'today' && paidDate !== today) return;
    if (state.adminPeriod === 'month' && !paidDate.startsWith(thisMonth)) return;

    totalCollected += Number(p.total_paid) || 0;
    totalProfit += (Number(p.int_paid) || 0) + (Number(p.fine_paid) || 0);
  });

  document.getElementById('aTotalLoan').innerText = Math.round(totalLoan).toLocaleString();
  document.getElementById('aTotalRemain').innerText = Math.round(totalRemain).toLocaleString();
  document.getElementById('aTotalCollected').innerText = Math.round(totalCollected).toLocaleString();
  document.getElementById('aTotalProfit').innerText = Math.round(totalProfit).toLocaleString();
  document.getElementById('aTotalClients').innerText = activeClients.size;
  document.getElementById('aTotalStaff').innerText = state.staff.length;

  document.getElementById('aGroupSummary').innerHTML = Object.entries(groupSum).map(([g, v]) => `
    <div class="pro-card d-flex justify-content-between align-items-center mb-2">
      <div><b>🗂️ ${g}</b><div class="small text-muted">ปล่อย: ฿${Math.round(v.loan).toLocaleString()}</div></div>
      <b class="text-warning fs-5">ค้าง ฿${Math.round(v.remain).toLocaleString()}</b>
    </div>
  `).join('') || '<div class="pro-card text-center text-muted">ไม่มีข้อมูลตามเงื่อนไขที่เลือก</div>';
}

function renderAdminStaff() {
  document.getElementById('aStaffList').innerHTML = state.staff.filter(s => s.role !== 'SuperAdmin').map(s => `
    <div class="item-card">
      <div class="d-flex justify-content-between align-items-center mb-1">
        <b>👔 ${s.name} (${s.id})</b>
        <span class="badge ${s.status === 'Active' ? 'bg-success' : 'bg-secondary'}">${s.status}</span>
      </div>
      <div class="small text-muted mb-2">ตำแหน่ง: ${s.role} | สาย: ${s.group_name || '-'}</div>
      <div class="d-flex gap-2">
        <button class="btn btn-sm btn-outline-primary flex-fill fw-bold" onclick="copyNfcLink('${s.id}')">🔗 ลิงก์ NFC</button>
        <button class="btn btn-sm btn-outline-secondary flex-fill fw-bold" onclick="openStaffModal('${s.id}')">✏️ แก้ไข</button>
        <button class="btn btn-sm btn-outline-danger fw-bold" onclick="deleteStaff('${s.id}', '${s.name}')">🗑️</button>
      </div>
    </div>
  `).join('') || '<div class="pro-card text-center text-muted">ยังไม่มีพนักงาน</div>';
}

function renderAdminClients() {
  const q = document.getElementById('aSearchClient').value.toLowerCase();
  const list = state.clients.filter(c => (c.name + c.nickname + c.phone + c.id).toLowerCase().includes(q));
  document.getElementById('aClientsList').innerHTML = list.map(c => {
    const tel = cleanPhone(c.phone);
    const activeRemain = state.loans.filter(l => l.client_id === c.id && l.status === 'Active').reduce((s, l) => s + Number(l.remaining_principal), 0);
    const photo = c.photo_url ? `<img src="${c.photo_url}" class="avatar-sm">` : `<div class="avatar-sm d-flex align-items-center justify-content-center fs-4">👤</div>`;
    return `
      <div class="item-card d-flex align-items-center gap-3" onclick="openClientProfile('${c.id}')">
        ${photo}
        <div class="flex-grow-1 text-truncate">
          <b class="d-block text-truncate">${c.name} ${c.nickname ? `(${c.nickname})` : ''}</b>
          <div class="small text-muted">📞 ${c.phone || '-'} | สาย: ${c.group_name || '-'}</div>
        </div>
        <div class="text-end">
          <b class="d-block ${activeRemain > 0 ? 'text-danger' : 'text-muted'}">฿${Math.round(activeRemain).toLocaleString()}</b>
          ${tel ? `<a href="tel:${tel}" class="btn btn-sm btn-outline-success fw-bold mt-1" onclick="event.stopPropagation()">📞 โทร</a>` : ''}
        </div>
      </div>`;
  }).join('') || '<div class="pro-card text-center text-muted">ไม่พบข้อมูลลูกค้า</div>';
}

function renderAdminLoans() {
  const q = document.getElementById('aSearchLoan').value.toLowerCase();
  const st = document.getElementById('aLoanStatus').value;
  const g = document.getElementById('aLoanGroup').value;

  const list = state.loans.filter(l => {
    const c = getClient(l.client_id);
    return (c.name + c.nickname + l.id).toLowerCase().includes(q)
      && (st === 'all' || l.status === st)
      && (g === 'all' || c.group_name === g);
  });

  document.getElementById('aLoansList').innerHTML = list.map(l => {
    const c = getClient(l.client_id);
    const op = getStaff(l.operator_id);
    return `
      <div class="item-card" onclick="openLoanDetail('${l.id}')">
        <div class="d-flex justify-content-between mb-1">
          <b>👤 ${c.name}</b>
          <span class="badge ${l.status === 'Active' ? 'bg-success' : 'bg-secondary'}">${l.status === 'Active' ? 'กำลังกู้' : 'ปิดยอด'}</span>
        </div>
        <div class="small text-muted mb-1">🏷️ ${l.id} | 👔 ${op.name} | ดิว ${formatThaiDate(l.next_due_date)}</div>
        <div class="d-flex justify-content-between">
          <span class="small">ต้น: ฿${Math.round(l.original_principal).toLocaleString()}</span>
          <b class="text-danger">ค้าง: ฿${Math.round(l.remaining_principal).toLocaleString()}</b>
        </div>
      </div>`;
  }).join('') || '<div class="pro-card text-center text-muted">ไม่พบข้อมูลสัญญา</div>';
}

function renderAdminPays() {
  document.getElementById('aPaysList').innerHTML = state.payments.map(p => {
    const c = getClient(p.client_id);
    return `
      <div class="item-card" style="border-left-color: var(--success);">
        <div class="d-flex justify-content-between align-items-center">
          <div>
            <b>👤 ${c.name}</b>
            <div class="small text-muted">${formatThaiDate(p.paid_at)} | งวด ${p.installment_no}</div>
            <div class="small text-primary">รับโดย: ${p.receiver_name || '-'}</div>
          </div>
          <div class="text-end">
            <b class="text-success fs-5 d-block">+฿${Math.round(p.total_paid).toLocaleString()}</b>
            <div class="d-flex gap-1 justify-content-end mt-1">
              <button class="btn btn-sm btn-outline-success fw-bold" onclick="openPayReceiptSlip('${p.id}')">🧾 สลิป</button>
              ${p.slip_url ? `<button class="btn btn-sm btn-outline-primary" onclick="zoomImage('${p.slip_url}')">📷</button>` : ''}
              <button class="btn btn-sm btn-outline-danger" onclick="deletePayment('${p.id}', '${p.loan_id}')">🗑️</button>
            </div>
          </div>
        </div>
      </div>`;
  }).join('') || '<div class="pro-card text-center text-muted">ยังไม่มีประวัติรับเงิน</div>';
}

function openOverdueModal() {
  const alerts = state.loans
    .filter(l => l.status === 'Active' && daysBetween(l.next_due_date) <= 3)
    .sort((a, b) => daysBetween(a.next_due_date) - daysBetween(b.next_due_date));

  document.getElementById('overdueListBody').innerHTML = alerts.map(l => {
    const c = getClient(l.client_id);
    const op = getStaff(l.operator_id);
    const tel = cleanPhone(c.phone);
    const dLeft = daysBetween(l.next_due_date);
    const calc = getLoanCalc(l);
    const badge = dLeft < 0 ? `<span class="badge bg-danger">เกิน ${Math.abs(dLeft)} วัน</span>` : (dLeft === 0 ? `<span class="badge bg-warning text-dark">ครบวันนี้</span>` : `<span class="badge bg-success">อีก ${dLeft} วัน</span>`);
    return `
      <div class="item-card" style="border-left-color: var(--danger);" onclick="closeModal('modalOverdue'); openLoanDetail('${l.id}')">
        <div class="d-flex justify-content-between align-items-center mb-1">
          <b class="text-truncate">👤 ${c.name} ${c.nickname ? `(${c.nickname})` : ''}</b>
          ${badge}
        </div>
        <div class="small text-muted mb-2">สาย: ${c.group_name || '-'} | 👔 ${op.name}</div>
        <div class="d-flex justify-content-between align-items-center">
          <div><span class="small text-muted">ค่างวด: </span><b class="text-danger">฿${Math.round(calc.expTotal).toLocaleString()}</b></div>
          ${tel ? `<a href="tel:${tel}" class="btn btn-sm btn-success fw-bold rounded-pill px-3" onclick="event.stopPropagation()">📞 โทร</a>` : ''}
        </div>
      </div>`;
  }).join('') || '<div class="pro-card text-center text-muted">ไม่มีรายการค้างชำระ / ใกล้ครบกำหนด</div>';

  openModal('modalOverdue');
}

function openSettingsModal() {
  document.getElementById('setDailyFine').value = state.dailyFine;
  document.getElementById('setGatewayPin').value = '';
  openModal('modalSettings');
}

async function saveSettings() {
  const fine = document.getElementById('setDailyFine').value.trim();
  const pin = document.getElementById('setGatewayPin').value.trim();
  if (!fine || Number(fine) < 0) return showAlert('กรุณาระบุค่าปรับให้ถูกต้อง', true);
  if (pin && pin.length !== 4) return showAlert('รหัส PIN ปลดล็อคต้องเป็นตัวเลข 4 หลัก', true);

  toggleL(true);
  try {
    const { error } = await db.rpc('update_app_settings', { p_gateway_pin: pin || null, p_daily_fine: fine });
    if (error) throw error;
    state.dailyFine = Number(fine);
    await writeLog('Update Settings', `ตั้งค่าปรับ ${fine} บ./วัน${pin ? ' และเปลี่ยน PIN ปลดล็อค' : ''}`);
    closeModal('modalSettings');
    showAlert('บันทึกการตั้งค่าเรียบร้อยแล้ว');
  } catch (err) {
    showAlert('บันทึกไม่สำเร็จ: ' + err.message, true);
  } finally {
    toggleL(false);
  }
}

function showDueByDate(role) {
  const dateVal = document.getElementById(role === 'user' ? 'uFilterDueDate' : 'aFilterDueDate').value;
  if (!dateVal) return showAlert('กรุณาเลือกวันที่', true);
  const targets = state.loans.filter(l => l.status === 'Active' && l.next_due_date === dateVal);
  let sum = 0;
  const html = targets.map(l => {
    const c = getClient(l.client_id);
    const calc = getLoanCalc(l);
    sum += calc.expTotal;
    const action = role === 'user' ? `closeModal('modalDue'); openPayModal('${l.id}')` : `closeModal('modalDue'); openLoanDetail('${l.id}')`;
    return `
      <div class="item-card d-flex justify-content-between align-items-center" onclick="${action}">
        <div><b>👤 ${c.name}</b><div class="small text-muted">${l.id}</div></div>
        <b class="text-success fs-5">฿${Math.round(calc.expTotal).toLocaleString()}</b>
      </div>`;
  }).join('');

  document.getElementById('dueDateTitle').innerText = formatThaiDate(dateVal);
  document.getElementById('dueTotalAmount').innerText = '฿' + Math.round(sum).toLocaleString();
  document.getElementById('dueListBody').innerHTML = html || '<div class="pro-card text-center text-muted">ไม่มีรายการครบกำหนดในวันนี้</div>';
  openModal('modalDue');
}

function openPayModal(loanId = '') {
  const active = state.loans.filter(l => l.status === 'Active');
  document.getElementById('payLoanSelect').innerHTML = '<option value="">-- แตะเพื่อเลือกลูกค้า --</option>' +
    active.map(l => {
      const c = getClient(l.client_id);
      return `<option value="${l.id}">${c.name} (${l.id}) - ค้าง ฿${Math.round(l.remaining_principal).toLocaleString()}</option>`;
    }).join('');
  document.getElementById('pDateInput').value = getTodayISO();
  document.getElementById('pSlipFile').value = '';
  document.getElementById('pSlipLabel').classList.remove('has-file');
  document.getElementById('pSlipLabel').querySelector('span').innerText = '📷 แตะเพื่อถ่ายรูป / แนบสลิป';

  if (loanId) {
    document.getElementById('payLoanSelect').value = loanId;
    loadPayPreview(loanId);
  } else {
    document.getElementById('payFormBody').style.display = 'none';
  }
  openModal('modalPay');
}

function loadPayPreview(loanId) {
  const loan = state.loans.find(l => l.id === loanId);
  if (!loan) { document.getElementById('payFormBody').style.display = 'none'; return; }
  const c = getClient(loan.client_id);
  state.curPay = { loan, client: c };
  document.getElementById('pClientName').innerText = `👤 ${c.name} (${loan.id})`;
  document.getElementById('pWaiveFine').checked = false;
  document.getElementById('payFormBody').style.display = 'block';
  recalcPay();
}

function recalcPay() {
  if (!state.curPay) return;
  const { loan } = state.curPay;
  const calc = getLoanCalc(loan);
  const payDate = new Date(document.getElementById('pDateInput').value.replace(/-/g, '/'));
  const dueDate = new Date(String(loan.next_due_date).replace(/-/g, '/'));
  payDate.setHours(0, 0, 0, 0);
  dueDate.setHours(0, 0, 0, 0);

  const daysLate = Math.ceil((payDate.getTime() - dueDate.getTime()) / 86400000);
  const cycle = Math.max(1, Number(loan.cycle_days));
  let missed = daysLate > 0 ? 1 + Math.floor(daysLate / cycle) : 1;
  missed = Math.min(missed, calc.remInst);

  const expPrin = Math.min(calc.expPrin * missed, Number(loan.remaining_principal));
  const expInt = calc.expInt * missed;
  const fine = daysLate > 0 ? daysLate * state.dailyFine : 0;

  state.curPay.calc = { missed, expPrin, expInt, fine, nextNo: calc.paidCount + 1 };

  document.getElementById('pRemainPrin').innerText = Math.round(loan.remaining_principal).toLocaleString();
  document.getElementById('pExpInt').innerText = Math.round(expInt).toLocaleString();
  document.getElementById('pExpFine').innerText = Math.round(fine).toLocaleString();

  const warn = document.getElementById('payWarnBadge');
  warn.style.display = missed > 1 ? 'block' : 'none';
  warn.innerText = `⚠️ ทบยอดค้างชำระ ${missed} รอบบิล`;

  toggleWaiveFine();
}

function toggleWaiveFine() {
  if (!state.curPay) return;
  const waive = document.getElementById('pWaiveFine').checked;
  const fineInp = document.getElementById('pFineInput');
  fineInp.value = waive ? 0 : Math.round(state.curPay.calc.fine);
  fineInp.disabled = waive;
  syncPayTotal();
}

function syncPayTotal() {
  if (!state.curPay) return;
  const { expPrin, expInt } = state.curPay.calc;
  const fine = Number(document.getElementById('pFineInput').value) || 0;
  document.getElementById('pTotalInput').value = Math.round(expPrin + expInt + fine);
}

function setPayQuick(mode) {
  if (!state.curPay) return;
  const { loan, calc } = state.curPay;
  const fine = Number(document.getElementById('pFineInput').value) || 0;
  if (mode === 'full') document.getElementById('pTotalInput').value = Math.round(calc.expPrin + calc.expInt + fine);
  if (mode === 'interest') document.getElementById('pTotalInput').value = Math.round(calc.expInt + fine);
  if (mode === 'payoff') document.getElementById('pTotalInput').value = Math.round(Number(loan.remaining_principal) + calc.expInt + fine);
}

async function submitPayment() {
  if (!state.curPay) return;
  const totalPaid = Number(document.getElementById('pTotalInput').value) || 0;
  if (totalPaid <= 0) return showAlert('กรุณาระบุยอดเงินที่รับจริง', true);

  const { loan, client, calc } = state.curPay;
  const finePaid = Math.min(Number(document.getElementById('pFineInput').value) || 0, totalPaid);
  const netPay = totalPaid - finePaid;
  const intPaid = Math.min(netPay, calc.expInt);
  const prinPaid = netPay - intPaid;
  const newRemain = Math.max(0, Number(loan.remaining_principal) - prinPaid);

  toggleL(true);
  try {
    const slipFile = document.getElementById('pSlipFile').files[0];
    const slipUrl = slipFile ? await uploadImage(slipFile, 'slips', loan.id) : '';
    const payDateStr = document.getElementById('pDateInput').value;
    const payId = 'PAY' + Date.now().toString(36).toUpperCase();

    const { error: pErr } = await db.from('payments').insert([{
      id: payId,
      loan_id: loan.id,
      client_id: loan.client_id,
      installment_no: calc.nextNo,
      prin_paid: prinPaid.toFixed(2),
      int_paid: intPaid.toFixed(2),
      fine_paid: finePaid.toFixed(2),
      total_paid: totalPaid.toFixed(2),
      method: document.getElementById('pMethodInput').value,
      slip_url: slipUrl,
      receiver_name: currentUser.name,
      paid_at: new Date(payDateStr + 'T' + new Date().toTimeString().slice(0, 8)).toISOString()
    }]);
    if (pErr) throw pErr;

    const updates = { remaining_principal: newRemain };
    let nextDueStr = loan.next_due_date;
    if (prinPaid <= 0 && intPaid > 0) updates.installments = Number(loan.installments) + calc.missed;
    if (newRemain <= 0) {
      updates.status = 'Closed';
    } else {
      const nextDue = new Date(String(loan.next_due_date).replace(/-/g, '/'));
      nextDue.setDate(nextDue.getDate() + (Number(loan.cycle_days) * calc.missed));
      nextDue.setMinutes(nextDue.getMinutes() - nextDue.getTimezoneOffset());
      nextDueStr = nextDue.toISOString().split('T')[0];
      updates.next_due_date = nextDueStr;
    }

    const { error: lErr } = await db.from('loans').update(updates).eq('id', loan.id);
    if (lErr) throw lErr;

    await writeLog('Submit Payment', `รับชำระ ${loan.id} ยอด ฿${totalPaid}`);
    closeModal('modalPay');
    await loadAllData();

    const receiptText = buildReceiptText(client.name, loan.id, calc.nextNo, totalPaid, newRemain, nextDueStr, payDateStr, newRemain <= 0);
    showReceiptModal(receiptText, {
      clientName: client.name,
      loanId: loan.id,
      instLabel: Number(calc.nextNo) === 0 ? 'หักดอกเบี้ยล่วงหน้า' : `งวดที่ ${calc.nextNo}`,
      totalPaid: Math.round(Number(totalPaid)).toLocaleString(),
      remainPrin: Math.round(Number(newRemain)).toLocaleString(),
      dueText: newRemain <= 0 ? 'ปิดยอดเรียบร้อยแล้ว' : formatThaiDate(nextDueStr),
      payDate: formatThaiDate(payDateStr),
      receiver: currentUser.name
    });
  } catch (err) {
    showAlert('บันทึกไม่สำเร็จ: ' + err.message, true);
  } finally {
    toggleL(false);
  }
}

function openCreateLoanModal() {
  document.getElementById('clClientSelect').innerHTML = '<option value="NEW">➕ สร้างลูกค้าใหม่</option>' +
    state.clients.map(c => `<option value="${c.id}">👤 ${c.name} ${c.nickname ? `(${c.nickname})` : ''}</option>`).join('');
  ['clName', 'clNick', 'clPhone', 'clDetails', 'clAmount', 'clPhoto', 'clIdCard', 'clHouse', 'clExtra'].forEach(id => document.getElementById(id).value = '');
  document.getElementById('clStartDate').value = getTodayISO();
  document.getElementById('clUpfront').checked = false;
  [
    ['clPhotoLbl', '📷 รูปหน้าตรง'],
    ['clIdLbl', '🪪 บัตร ปชช.'],
    ['clHouseLbl', '🏠 หน้าบ้าน/ร้าน'],
    ['clExtraLbl', '📄 เอกสารอื่นๆ']
  ].forEach(([id, txt]) => {
    const el = document.getElementById(id);
    el.classList.remove('has-file');
    el.querySelector('span').innerText = txt;
  });
  toggleNewClientBox();
  goCreateStep(1);
  setCycleQuick(1);
  openModal('modalCreateLoan');
}

function toggleNewClientBox() {
  document.getElementById('clNewClientBox').style.display = document.getElementById('clClientSelect').value === 'NEW' ? 'block' : 'none';
}

function goCreateStep(step) {
  if (step === 2 && document.getElementById('clClientSelect').value === 'NEW' && !document.getElementById('clName').value.trim()) {
    return showAlert('กรุณากรอกชื่อ-นามสกุลลูกค้า', true);
  }
  document.getElementById('clStep1').style.display = step === 1 ? 'block' : 'none';
  document.getElementById('clStep2').style.display = step === 2 ? 'block' : 'none';
  document.getElementById('clStepText').innerText = `ขั้น ${step}/2`;
  if (step === 2) previewSchedule();
}

function setLoanAmt(amt) {
  document.getElementById('clAmount').value = amt;
  previewSchedule();
}

function setCycleQuick(days) {
  document.getElementById('clCycleDays').value = days;
  [1, 7, 30].forEach(d => document.getElementById('cyChip' + d).classList.toggle('active', d === days));
  previewSchedule();
}

function previewSchedule() {
  const amt = Number(document.getElementById('clAmount').value) || 0;
  const rate = Number(document.getElementById('clRate').value) || 0;
  const inst = Math.max(1, Number(document.getElementById('clInst').value) || 1);
  const cycle = Math.max(1, Number(document.getElementById('clCycleDays').value) || 1);
  const startStr = document.getElementById('clStartDate').value;
  const upfront = document.getElementById('clUpfront').checked;

  if (!amt || !startStr) {
    document.getElementById('clPreviewBox').innerHTML = '<div class="text-center text-muted small">ระบุยอดเงินเพื่อดูตารางงวด</div>';
    return;
  }

  const intPer = amt * (rate / 100);
  const payPer = (amt / inst) + intPer;
  let html = '';
  if (upfront) {
    html += `<div class="d-flex justify-content-between text-danger fw-bold mb-1"><span>หักดอกล่วงหน้า</span><span>฿${Math.round(intPer).toLocaleString()}</span></div>`;
    html += `<div class="d-flex justify-content-between text-success fw-bold mb-2 pb-2 border-bottom"><span>รับเงินสุทธิ</span><span>฿${Math.round(amt - intPer).toLocaleString()}</span></div>`;
  }
  const base = new Date(startStr.replace(/-/g, '/'));
  for (let i = 1; i <= Math.min(inst, 12); i++) {
    const d = new Date(base);
    d.setDate(d.getDate() + (i * cycle));
    html += `<div class="d-flex justify-content-between small py-1 border-bottom"><span>งวด ${i}: ${formatThaiDate(d.toISOString())}</span><b class="text-primary">฿${Math.round(payPer).toLocaleString()}</b></div>`;
  }
  if (inst > 12) html += `<div class="text-center small text-muted mt-1">...และอีก ${inst - 12} งวด</div>`;
  document.getElementById('clPreviewBox').innerHTML = html;
}

async function saveNewLoan() {
  const amt = Number(document.getElementById('clAmount').value) || 0;
  if (amt <= 0) return showAlert('กรุณาระบุยอดเงินต้น', true);

  toggleL(true);
  try {
    let clientId = document.getElementById('clClientSelect').value;
    if (clientId === 'NEW') {
      clientId = 'U' + Date.now().toString(36).toUpperCase();
      const phone = document.getElementById('clPhone').value.trim();
      const [photoUrl, idUrl, houseUrl, extraUrl] = await Promise.all([
        uploadImage(document.getElementById('clPhoto').files[0], 'clients', 'FACE_' + clientId),
        uploadImage(document.getElementById('clIdCard').files[0], 'clients', 'ID_' + clientId),
        uploadImage(document.getElementById('clHouse').files[0], 'clients', 'HOUSE_' + clientId),
        uploadImage(document.getElementById('clExtra').files[0], 'clients', 'EXTRA_' + clientId)
      ]);
      const { error: cErr } = await db.from('clients').insert([{
        id: clientId,
        password: phone || '1234',
        name: document.getElementById('clName').value.trim(),
        nickname: document.getElementById('clNick').value.trim(),
        phone,
        details: document.getElementById('clDetails').value.trim(),
        group_name: currentUser.groupName,
        photo_url: photoUrl,
        id_card_url: idUrl,
        house_url: houseUrl,
        extra_url: extraUrl
      }]);
      if (cErr) throw cErr;
    }

    const cycle = Math.max(1, Number(document.getElementById('clCycleDays').value) || 1);
    const rate = Number(document.getElementById('clRate').value) || 0;
    const inst = Math.max(1, Number(document.getElementById('clInst').value) || 1);
    const startStr = document.getElementById('clStartDate').value;
    const nextDue = new Date(startStr.replace(/-/g, '/'));
    nextDue.setDate(nextDue.getDate() + cycle);
    nextDue.setMinutes(nextDue.getMinutes() - nextDue.getTimezoneOffset());

    const loanId = 'L' + Date.now().toString(36).toUpperCase();
    const { error: lErr } = await db.from('loans').insert([{
      id: loanId,
      client_id: clientId,
      operator_id: currentUser.userId,
      original_principal: amt,
      remaining_principal: amt,
      rate,
      cycle_days: cycle,
      installments: inst,
      start_date: startStr,
      next_due_date: nextDue.toISOString().split('T')[0],
      status: 'Active'
    }]);
    if (lErr) throw lErr;

    if (document.getElementById('clUpfront').checked) {
      const upfrontInt = amt * (rate / 100);
      await db.from('payments').insert([{
        id: 'PAY' + Date.now().toString(36).toUpperCase() + '_UPF',
        loan_id: loanId,
        client_id: clientId,
        installment_no: 0,
        prin_paid: 0,
        int_paid: upfrontInt.toFixed(2),
        fine_paid: 0,
        total_paid: upfrontInt.toFixed(2),
        method: 'หักล่วงหน้า',
        receiver_name: currentUser.name
      }]);
    }

    await writeLog('Open Loan', `เปิดสัญญา ${loanId} ยอด ฿${amt}`);
    closeModal('modalCreateLoan');
    showAlert('เปิดสัญญาใหม่สำเร็จ');
    await loadAllData();
  } catch (err) {
    showAlert('เกิดข้อผิดพลาด: ' + err.message, true);
  } finally {
    toggleL(false);
  }
}

function openLoanDetail(loanId) {
  const loan = state.loans.find(l => l.id === loanId);
  if (!loan) return;
  const c = getClient(loan.client_id);
  const op = getStaff(loan.operator_id);
  const pays = state.payments.filter(p => p.loan_id === loanId);
  const totalPaid = pays.reduce((s, p) => s + Number(p.total_paid), 0);
  const calc = getLoanCalc(loan);

  document.getElementById('ldName').innerText = `👤 ${c.name} ${c.nickname ? `(${c.nickname})` : ''}`;
  document.getElementById('ldMeta').innerText = `🏷️ ${loan.id} | 👔 ${op.name} | เริ่ม ${formatThaiDate(loan.start_date)}`;
  document.getElementById('ldPrin').innerText = '฿' + Math.round(loan.original_principal).toLocaleString();
  document.getElementById('ldPaid').innerText = '฿' + Math.round(totalPaid).toLocaleString();
  document.getElementById('ldRemain').innerText = '฿' + Math.round(loan.remaining_principal).toLocaleString();

  let actHtml = `<button class="btn-tap bg-light border text-primary flex-fill" onclick="closeModal('modalLoanDetail'); openClientProfile('${c.id}')">📂 แฟ้มลูกค้า</button>`;
  if (currentUser.role === 'User' && loan.status === 'Active') {
    actHtml = `<button class="btn-tap bg-success text-white flex-fill" onclick="closeModal('modalLoanDetail'); openPayModal('${loan.id}')">💸 รับเงิน</button>` + actHtml;
  }
  if (currentUser.role !== 'User') {
    actHtml += `<button class="btn-tap bg-danger text-white flex-fill" onclick="deleteLoan('${loan.id}')">🗑️ ลบสัญญา</button>`;
  }
  document.getElementById('ldActions').innerHTML = actHtml;

  document.getElementById('ldHistory').innerHTML = pays.map(p => `
    <div class="pro-card p-3 mb-2 d-flex justify-content-between align-items-center">
      <div>
        <b>${p.installment_no === 0 ? 'หักดอกล่วงหน้า' : 'งวดที่ ' + p.installment_no}</b>
        <div class="small text-muted">${formatThaiDate(p.paid_at)} | รับโดย ${p.receiver_name || '-'}</div>
      </div>
      <div class="text-end">
        <b class="text-success d-block">฿${Math.round(p.total_paid).toLocaleString()}</b>
        <div class="d-flex gap-1 justify-content-end mt-1">
          <button class="btn btn-sm btn-outline-success fw-bold" onclick="openPayReceiptSlip('${p.id}')">🧾 สลิป</button>
          ${p.slip_url ? `<button class="btn btn-sm btn-outline-primary" onclick="zoomImage('${p.slip_url}')">📷</button>` : ''}
        </div>
      </div>
    </div>
  `).join('') || '<div class="text-center text-muted py-3">ยังไม่มีประวัติชำระ</div>';

  let sHtml = '';
  const base = new Date(String(loan.next_due_date).replace(/-/g, '/'));
  for (let i = 0; i < calc.remInst; i++) {
    const d = new Date(base);
    d.setDate(d.getDate() + (i * Number(loan.cycle_days)));
    sHtml += `<div class="d-flex justify-content-between py-2 border-bottom"><span>งวดที่ ${calc.paidCount + i + 1}: ${formatThaiDate(d.toISOString())}</span><b class="text-primary">฿${Math.round(calc.expTotal).toLocaleString()}</b></div>`;
  }
  document.getElementById('ldSchedule').innerHTML = sHtml;
  switchLdTab('H');
  openModal('modalLoanDetail');
}

function switchLdTab(t) {
  document.getElementById('ldTabHBtn').classList.toggle('active', t === 'H');
  document.getElementById('ldTabSBtn').classList.toggle('active', t === 'S');
  document.getElementById('ldHistory').style.display = t === 'H' ? 'block' : 'none';
  document.getElementById('ldSchedule').style.display = t === 'S' ? 'block' : 'none';
}

function openClientProfile(clientId) {
  const c = getClient(clientId);
  const tel = cleanPhone(c.phone);
  const imgItems = [
    [c.photo_url, 'หน้าตรง'],
    [c.id_card_url, 'บัตร ปชช.'],
    [c.house_url, 'หน้าบ้าน/ร้าน'],
    [c.extra_url, 'เอกสารอื่นๆ']
  ].filter(([url]) => url).map(([url, label]) => `
    <div class="text-center" style="cursor:pointer;" onclick="zoomImage('${url}')">
      <img src="${url}" class="avatar-sm" style="width:70px;height:70px;">
      <div style="font-size:0.72rem;" class="text-muted mt-1">${label}</div>
    </div>
  `).join('');

  document.getElementById('cpBody').innerHTML = `
    <div class="pro-card text-center">
      ${imgItems ? `<div class="d-flex justify-content-center flex-wrap gap-2 mb-3">${imgItems}</div>` : ''}
      <h5 class="fw-bold text-primary mb-1">${c.name} ${c.nickname ? `(${c.nickname})` : ''}</h5>
      <div class="mb-1">📞 ${c.phone || '-'} | สาย: ${c.group_name || '-'}</div>
      <div class="small text-muted">${c.details || 'ไม่มีรายละเอียดเพิ่มเติม'}</div>
    </div>`;

  let act = tel ? `<a href="tel:${tel}" class="btn-tap bg-success text-white flex-fill">📞 โทรออก</a>` : '';
  act += `<button class="btn-tap bg-primary text-white flex-fill" onclick="closeModal('modalClientProfile'); openClientModal('${c.id}')">✏️ แก้ไข</button>`;
  if (currentUser.role !== 'User') {
    act += `<button class="btn-tap bg-danger text-white flex-fill" onclick="deleteClient('${c.id}')">🗑️ ลบ</button>`;
  }
  document.getElementById('cpActions').innerHTML = act;

  const cLoans = state.loans.filter(l => l.client_id === clientId);
  document.getElementById('cpLoans').innerHTML = cLoans.map(l => `
    <div class="item-card d-flex justify-content-between align-items-center" onclick="closeModal('modalClientProfile'); openLoanDetail('${l.id}')">
      <div><b>${l.id}</b><div class="small text-muted">ต้น ฿${Math.round(l.original_principal).toLocaleString()}</div></div>
      <div class="text-end">
        <span class="badge ${l.status === 'Active' ? 'bg-success' : 'bg-secondary'}">${l.status === 'Active' ? 'กำลังกู้' : 'ปิดยอด'}</span>
        <div class="fw-bold text-danger">ค้าง ฿${Math.round(l.remaining_principal).toLocaleString()}</div>
      </div>
    </div>
  `).join('') || '<div class="text-center text-muted py-3">ยังไม่มีสัญญา</div>';

  openModal('modalClientProfile');
}

function openClientModal(clientId = '') {
  const c = clientId ? getClient(clientId) : null;
  document.getElementById('cfTitle').innerText = c ? '✏️ แก้ไขข้อมูลลูกค้า' : '➕ เพิ่มลูกค้าใหม่';
  document.getElementById('cfId').value = c ? c.id : '';
  document.getElementById('cfName').value = c ? c.name : '';
  document.getElementById('cfNick').value = c ? c.nickname : '';
  document.getElementById('cfPhone').value = c ? c.phone : '';
  document.getElementById('cfDetails').value = c ? c.details : '';
  document.getElementById('cfGroup').value = c ? c.group_name : currentUser.groupName;
  ['cfPhoto', 'cfIdCard', 'cfHouse', 'cfExtra'].forEach(id => document.getElementById(id).value = '');
  [
    ['cfPhotoLbl', '📷 หน้าตรง'],
    ['cfIdLbl', '🪪 บัตร ปชช.'],
    ['cfHouseLbl', '🏠 หน้าบ้าน/ร้าน'],
    ['cfExtraLbl', '📄 เอกสารอื่นๆ']
  ].forEach(([id, txt]) => {
    const el = document.getElementById(id);
    el.classList.remove('has-file');
    el.querySelector('span').innerText = txt;
  });
  openModal('modalClientForm');
}

async function saveClientForm() {
  const name = document.getElementById('cfName').value.trim();
  if (!name) return showAlert('กรุณากรอกชื่อลูกค้า', true);

  toggleL(true);
  try {
    const id = document.getElementById('cfId').value || ('U' + Date.now().toString(36).toUpperCase());
    const payload = {
      name,
      nickname: document.getElementById('cfNick').value.trim(),
      phone: document.getElementById('cfPhone').value.trim(),
      details: document.getElementById('cfDetails').value.trim(),
      group_name: document.getElementById('cfGroup').value.trim()
    };
    const [photoUrl, idUrl, houseUrl, extraUrl] = await Promise.all([
      uploadImage(document.getElementById('cfPhoto').files[0], 'clients', 'FACE_' + id),
      uploadImage(document.getElementById('cfIdCard').files[0], 'clients', 'ID_' + id),
      uploadImage(document.getElementById('cfHouse').files[0], 'clients', 'HOUSE_' + id),
      uploadImage(document.getElementById('cfExtra').files[0], 'clients', 'EXTRA_' + id)
    ]);
    if (photoUrl) payload.photo_url = photoUrl;
    if (idUrl) payload.id_card_url = idUrl;
    if (houseUrl) payload.house_url = houseUrl;
    if (extraUrl) payload.extra_url = extraUrl;

    if (document.getElementById('cfId').value) {
      const { error } = await db.from('clients').update(payload).eq('id', id);
      if (error) throw error;
    } else {
      const { error } = await db.from('clients').insert([{ id, password: payload.phone || '1234', ...payload }]);
      if (error) throw error;
    }
    closeModal('modalClientForm');
    showAlert('บันทึกข้อมูลลูกค้าสำเร็จ');
    await loadAllData();
  } catch (err) {
    showAlert('บันทึกไม่สำเร็จ: ' + err.message, true);
  } finally {
    toggleL(false);
  }
}

function openStaffModal(staffId = '') {
  const s = staffId ? state.staff.find(x => x.id === staffId) : null;
  document.getElementById('sfTitle').innerText = s ? '✏️ แก้ไขพนักงาน' : '➕ เพิ่มพนักงานใหม่';
  document.getElementById('sfMode').value = s ? 'edit' : 'create';
  document.getElementById('sfId').value = s ? s.id : '';
  document.getElementById('sfId').disabled = !!s;
  document.getElementById('sfName').value = s ? s.name : '';
  document.getElementById('sfRole').value = s ? s.role : 'User';
  document.getElementById('sfGroup').value = s ? s.group_name : '';
  document.getElementById('sfPin').value = s ? s.pin_code : '';
  document.getElementById('sfPass').value = '';
  document.getElementById('sfStatus').value = s ? s.status : 'Active';
  openModal('modalStaffForm');
}

async function saveStaffForm() {
  const mode = document.getElementById('sfMode').value;
  const id = document.getElementById('sfId').value.trim();
  const name = document.getElementById('sfName').value.trim();
  const pin = document.getElementById('sfPin').value.trim();
  const pass = document.getElementById('sfPass').value.trim();

  if (!id || !name || pin.length !== 4) return showAlert('กรุณากรอก ID, ชื่อ และ PIN 4 หลัก', true);
  if (mode === 'create' && !pass) return showAlert('กรุณากรอกรหัสผ่าน', true);

  toggleL(true);
  try {
    const payload = {
      name,
      role: document.getElementById('sfRole').value,
      group_name: document.getElementById('sfGroup').value.trim(),
      pin_code: pin,
      status: document.getElementById('sfStatus').value
    };
    if (pass) payload.password = pass;

    if (mode === 'create') {
      const { error } = await db.from('system_users').insert([{ id, ...payload }]);
      if (error) throw error;
    } else {
      const { error } = await db.from('system_users').update(payload).eq('id', id);
      if (error) throw error;
    }
    closeModal('modalStaffForm');
    showAlert('บันทึกพนักงานสำเร็จ');
    await loadAllData();
  } catch (err) {
    showAlert('บันทึกไม่สำเร็จ: ' + err.message, true);
  } finally {
    toggleL(false);
  }
}

function copyNfcLink(userId) {
  const url = `${window.location.origin}${window.location.pathname}?uid=${userId}`;
  copyText(url, `คัดลอกลิงก์ NFC แล้ว:\n${url}`);
}

function deleteStaff(id, name) {
  promptAuth(() => showConfirm(`ต้องการลบพนักงาน "${name}" ใช่หรือไม่?`, async () => {
    toggleL(true);
    await db.from('system_users').update({ status: 'Deleted' }).eq('id', id);
    await writeLog('Delete Staff', id);
    showAlert('ลบพนักงานแล้ว');
    await loadAllData();
  }));
}

function deleteClient(id) {
  promptAuth(() => showConfirm('ต้องการลบลูกค้ารายนี้ใช่หรือไม่?', async () => {
    toggleL(true);
    await db.from('clients').update({ status: 'Deleted' }).eq('id', id);
    await writeLog('Delete Client', id);
    closeModal('modalClientProfile');
    showAlert('ลบลูกค้าแล้ว');
    await loadAllData();
  }));
}

function deleteLoan(id) {
  promptAuth(() => showConfirm('ต้องการลบสัญญานี้ถาวรใช่หรือไม่?', async () => {
    toggleL(true);
    await db.from('loans').update({ status: 'Deleted' }).eq('id', id);
    await writeLog('Delete Loan', id);
    closeModal('modalLoanDetail');
    showAlert('ลบสัญญาแล้ว');
    await loadAllData();
  }));
}

function deletePayment(payId, loanId) {
  promptAuth(() => showConfirm('ยกเลิกรายการรับเงินนี้และคืนยอดเข้าสัญญาใช่หรือไม่?', async () => {
    toggleL(true);
    try {
      const pay = state.payments.find(p => p.id === payId);
      const loan = state.loans.find(l => l.id === loanId);
      if (pay && loan) {
        const newRemain = Math.min(Number(loan.remaining_principal) + Number(pay.prin_paid), Number(loan.original_principal));
        const updates = { remaining_principal: newRemain, status: 'Active' };
        if (pay.installment_no !== 0) {
          const d = new Date(String(loan.next_due_date).replace(/-/g, '/'));
          d.setDate(d.getDate() - Math.max(1, Number(loan.cycle_days)));
          d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
          updates.next_due_date = d.toISOString().split('T')[0];
        }
        await db.from('loans').update(updates).eq('id', loanId);
      }
      await db.from('payments').delete().eq('id', payId);
      await writeLog('Delete Payment', payId);
      showAlert('ยกเลิกรายการรับเงินแล้ว');
      await loadAllData();
    } finally {
      toggleL(false);
    }
  }));
}

async function openLogsModal() {
  toggleL(true);
  try {
    const { data, error } = await db
      .from('logs')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(100);
    if (error) throw error;

    document.getElementById('logsListBody').innerHTML = (data || []).map(log => {
      const dt = log.created_at ? new Date(log.created_at).toLocaleString('th-TH') : '-';
      return `
        <div class="pro-card p-3 mb-2">
          <div class="d-flex justify-content-between align-items-center mb-1">
            <span class="badge bg-primary bg-opacity-10 text-primary">${log.action || '-'}</span>
            <span class="small text-muted">${dt}</span>
          </div>
          <div class="small fw-bold text-dark">ผู้ทำรายการ: ${log.user_id || '-'}</div>
          <div class="small text-muted">${log.details || '-'}</div>
        </div>`;
    }).join('') || '<div class="pro-card text-center text-muted">ยังไม่มีประวัติการใช้งาน</div>';

    openModal('modalLogs');
  } catch (err) {
    showAlert('โหลดประวัติระบบไม่สำเร็จ: ' + err.message, true);
  } finally {
    toggleL(false);
  }
}

function openExportModal() {
  openModal('modalExport');
}

function exportCSV(type) {
  let headers = [];
  let rows = [];
  const today = getTodayISO();

  if (type === 'loans') {
    headers = ['รหัสสัญญา', 'ลูกค้า', 'สายงาน', 'พนักงาน', 'เงินต้น', 'คงเหลือ', 'ดอกเบี้ย(%)', 'รอบ(วัน)', 'จำนวนงวด', 'วันเริ่มสัญญา', 'วันครบกำหนดถัดไป', 'สถานะ'];
    rows = state.loans.map(l => {
      const c = getClient(l.client_id);
      const s = getStaff(l.operator_id);
      return [l.id, c.name, c.group_name, s.name, l.original_principal, l.remaining_principal, l.rate, l.cycle_days, l.installments, l.start_date, l.next_due_date, l.status];
    });
  } else if (type === 'payments') {
    headers = ['รหัสรับเงิน', 'รหัสสัญญา', 'ลูกค้า', 'งวดที่', 'ตัดต้น', 'ตัดดอก', 'ค่าปรับ', 'ยอดรวม', 'ช่องทาง', 'ผู้รับเงิน', 'วันที่รับเงิน'];
    rows = state.payments.map(p => {
      const c = getClient(p.client_id);
      return [p.id, p.loan_id, c.name, p.installment_no, p.prin_paid, p.int_paid, p.fine_paid, p.total_paid, p.method, p.receiver_name, p.paid_at];
    });
  } else if (type === 'clients') {
    headers = ['รหัสลูกค้า', 'ชื่อ-นามสกุล', 'ชื่อเล่น', 'เบอร์โทร', 'สายงาน', 'รายละเอียด', 'สถานะ'];
    rows = state.clients.map(c => [c.id, c.name, c.nickname, c.phone, c.group_name, c.details, c.status]);
  }

  const esc = v => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const csvContent = '\uFEFF' + [headers.map(esc).join(','), ...rows.map(r => r.map(esc).join(','))].join('\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `fintech_${type}_${today}.csv`;
  a.click();
  URL.revokeObjectURL(url);
  closeModal('modalExport');
  showAlert(`ส่งออกไฟล์ fintech_${type}_${today}.csv สำเร็จ`);
}

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => navigator.serviceWorker.register('./sw.js').catch(() => {}));
}