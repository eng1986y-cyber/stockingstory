// ============================================================
// members.js — 회원 목록 / 상세 / 등급·상태 / 쿠폰 발급 / 비밀번호 변경
// 의존: utils.js (esc, formatKST, downloadCSV, printHTML), config.js
// ============================================================

let allMembers = [];
let filteredMembers = [];
let memberPage = 1;
const MEMBER_PER_PAGE = 10;
let selectedMemberIds = new Set();

// ⭐ 비밀번호 SHA-256 해시 (signup.html과 동일 로직)
async function sha256(text) {
  if (!window.crypto || !window.crypto.subtle) {
    let h = 0;
    for (let i = 0; i < text.length; i++) { h = ((h << 5) - h) + text.charCodeAt(i); h |= 0; }
    return 'weak_' + Math.abs(h).toString(16) + '_' + text.length;
  }
  const data = new TextEncoder().encode(text);
  const buf = await crypto.subtle.digest('SHA-256', data);
  return 'sha256$' + Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, '0')).join('');
}

async function loadMembers() {
  const listEl = document.getElementById('member-list');
  listEl.innerHTML = '<div class="tab-loading">회원 목록 로딩 중...</div>';
  const { data, error } = await db.from('members').select('*').order('created_at', { ascending: false });
  if (error) {
    listEl.innerHTML = '<p style="color:#dc2626;">' + error.message + '</p>';
    return;
  }
  allMembers = data || [];
  selectedMemberIds.clear();
  const checkAll = document.getElementById('member-check-all');
  if (checkAll) checkAll.checked = false;
  applyMemberSearch(document.getElementById('member-search').value.trim());
}

function applyMemberSearch(text) {
  const k = text.toLowerCase().trim();
  if (!k) filteredMembers = [...allMembers];
  else filteredMembers = allMembers.filter(m => {
    return [m.name, m.email, m.phone, m.id, m.user_id, m.username,
      m.receiver_name, m.recipient_name, m.postcode, m.address, m.address_detail,
      m.customs_number, m.customs_code, m.status, m.grade
    ].some(v => String(v || '').toLowerCase().includes(k));
  });
  memberPage = 1;
  renderMembers();
}

function renderMembers() {
  const listEl = document.getElementById('member-list');
  const total = filteredMembers.length;
  const totalPages = Math.ceil(total / MEMBER_PER_PAGE) || 1;
  const start = (memberPage - 1) * MEMBER_PER_PAGE;
  const items = filteredMembers.slice(start, start + MEMBER_PER_PAGE);

  if (items.length === 0) {
    listEl.innerHTML = '<p style="text-align:center;color:#9ca3af;padding:20px;">회원이 없습니다.</p>';
    document.getElementById('member-pagination').innerHTML = '';
    return;
  }

  listEl.innerHTML = items.map(m => `
    <div class="row-item">
      <input type="checkbox" class="row-check member-check" data-id="${m.id}" ${selectedMemberIds.has(String(m.id)) ? 'checked' : ''}>
      <div style="flex:1; min-width:200px;">
        <div style="display:flex; align-items:center; gap:8px; margin-bottom:4px;">
          <span class="row-strong">${esc(m.name || '이름없음')}</span>
          <span class="badge grade-${m.grade || '일반회원'}">${m.grade || '일반회원'}</span>
        </div>
        <div style="font-size:12px; color:#6b7280; line-height:1.5;">
          아이디: ${esc(m.user_id || m.username || '-')} | 이름: ${esc(m.name || '-')}<br>
          연락처: ${esc(m.phone || '-')} | 이메일: ${esc(m.email || '-')}<br>
          통관번호: ${esc(m.customs_number || m.customs_code || m.personal_customs_code || '-')}
        </div>
      </div>
      <div class="row-actions">
        <button class="btn btn-success btn-sm issue-coupon-btn" data-id="${m.id}">쿠폰 발급</button>
        <button class="btn btn-secondary btn-sm member-detail-btn" data-id="${m.id}">상세보기</button>
        <button class="btn btn-danger btn-sm del-member-btn" data-id="${m.id}">삭제</button>
      </div>
    </div>
  `).join('');

  // 개별 체크박스 이벤트
  listEl.querySelectorAll('.member-check').forEach(cb => {
    cb.onchange = () => {
      const id = String(cb.dataset.id);
      cb.checked ? selectedMemberIds.add(id) : selectedMemberIds.delete(id);
      syncMemberCheckAll();
    };
  });

  listEl.querySelectorAll('.issue-coupon-btn').forEach(btn => {
    btn.onclick = () => openCouponIssueModal(btn.dataset.id);
  });
  listEl.querySelectorAll('.member-detail-btn').forEach(btn => {
    btn.onclick = () => openMemberDetailModal(btn.dataset.id);
  });
  listEl.querySelectorAll('.del-member-btn').forEach(btn => {
    btn.onclick = async () => {
      if (!confirm('정말 삭제할까요?')) return;
      const { error } = await db.from('members').delete().eq('id', btn.dataset.id);
      if (error) alert('삭제 실패: ' + error.message);
      else loadMembers();
    };
  });

  syncMemberCheckAll();
  renderMemberPagination(totalPages);
}

// ⭐ 현재 페이지의 개별 체크 상태에 맞춰 전체선택 체크박스 동기화
function syncMemberCheckAll() {
  const checkAll = document.getElementById('member-check-all');
  if (!checkAll) return;
  const boxes = [...document.querySelectorAll('.member-check')];
  const checkedCount = boxes.filter(b => b.checked).length;
  checkAll.checked = boxes.length > 0 && checkedCount === boxes.length;
  checkAll.indeterminate = checkedCount > 0 && checkedCount < boxes.length;
}

function renderMemberPagination(totalPages) {
  const el = document.getElementById('member-pagination');
  if (totalPages <= 1) { el.innerHTML = ''; return; }
  let html = '';
  for (let i = 1; i <= totalPages; i++) {
    html += `<button class="btn ${i === memberPage ? 'btn-primary' : 'btn-secondary'} btn-sm" data-page="${i}">${i}</button>`;
  }
  el.innerHTML = html;
  el.querySelectorAll('button').forEach(b => b.onclick = () => {
    memberPage = Number(b.dataset.page);
    renderMembers();
  });
}

// ============ 쿠폰 발급 모달 ============
function openCouponIssueModal(memberId) {
  const member = allMembers.find(x => String(x.id) === String(memberId));
  if (!member) return alert('회원 정보를 찾을 수 없습니다. 목록을 새로고침해 주세요.');
  const modal = document.createElement('div');
  modal.className = 'modal-backdrop';
  modal.innerHTML = `<div class="modal-box" style="max-width:520px;border-radius:4px;">
    <h2>회원 쿠폰 발급</h2>
    <p style="font-size:13px;color:#64748b;margin:-5px 0 12px;">${esc(member.name)} / ${esc(member.email)}</p>
    <form id="member-coupon-form" class="modal-form">
      <label>쿠폰명</label><input name="name" placeholder="예: 감사 쿠폰">
      <label>할인 유형</label><select name="type"><option value="percent">퍼센트 할인</option><option value="amount">금액 할인</option></select>
      <label>할인값</label><input name="value" type="number" min="1" value="10" required>
      <label>유효기간 (일)</label><input name="days" type="number" min="1" value="30" required>
      <div id="member-coupon-msg" class="msg"></div>
      <div class="modal-actions">
        <button type="submit" class="btn btn-success">쿠폰 발급</button>
        <button type="button" id="close-member-coupon" class="btn btn-secondary">닫기</button>
      </div>
    </form>
  </div>`;
  document.body.appendChild(modal);
  modal.querySelector('#close-member-coupon').onclick = () => modal.remove();
  modal.querySelector('#member-coupon-form').onsubmit = async e => {
    e.preventDefault();
    const f = e.target;
    const msg = modal.querySelector('#member-coupon-msg');
    const value = Number(f.value.value);
    const days = Number(f.days.value);
    if (!(value > 0) || !(days > 0)) {
      msg.className = 'msg error';
      msg.textContent = '할인값과 유효기간을 확인하세요.';
      return;
    }
    const code = 'CP-' + Math.random().toString(36).substring(2, 8).toUpperCase();
    const expiry = new Date();
    expiry.setDate(expiry.getDate() + days);
    msg.className = 'msg';
    msg.textContent = '발급 중...';
    const { error } = await db.from('coupons').insert({
      member_id: member.id, code,
      name: f.name.value.trim() || '관리자 발급 쿠폰',
      type: f.type.value, discount_value: value,
      expires_at: expiry.toISOString(), is_used: false
    });
    if (error) {
      msg.className = 'msg error';
      msg.textContent = '발급 실패: ' + error.message;
    } else {
      msg.className = 'msg success';
      msg.textContent = '발급 완료! 쿠폰 코드: ' + code;
      f.querySelector('button[type="submit"]').disabled = true;
      if (document.getElementById('tab-coupons').classList.contains('active')) loadCouponsAndMembers();
    }
  };
}

// ============ 회원 상세 모달 ============
function openMemberDetailModal(memberId) {
  const m = allMembers.find(x => String(x.id) === String(memberId));
  if (!m) return;
  const modal = document.createElement('div');
  modal.className = 'modal-backdrop';
  const display = (v) => v === null || v === undefined || v === ''
    ? '-' : (typeof v === 'object' ? JSON.stringify(v) : String(v));

  const formatMemberCreatedAt = (value) => {
    if (!value) return '-';
    const d = new Date(value);
    if (Number.isNaN(d.getTime())) return display(value);
    const parts = new Intl.DateTimeFormat('ko-KR', {
      timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', hour12: false
    }).formatToParts(d);
    const part = type => parts.find(x => x.type === type)?.value || '';
    return `${part('year')}/${part('month')}/${part('day')} ${part('hour')}:${part('minute')}`;
  };

  const fields = [
    ['회원가입 날짜', formatMemberCreatedAt(m.created_at)],
    ['아이디', display(m.user_id || m.username)],
    ['이름', m.name],
    ['수취인', display(m.receiver_name || m.recipient_name)],
    ['연락처', m.phone || m.receiver_phone],
    ['개인통관고유부호', display(m.customs_number || m.customs_code || m.personal_customs_code)],
    ['이메일', m.email],
    ['우편번호', m.postcode],
    ['주소', m.address],
    ['상세주소', m.address_detail]
  ];
  const fieldsHtml = fields.map(([label, value]) =>
    `<div class="nav-order-field"><span>${label}</span><b>${esc(display(value))}</b></div>`
  ).join('');

  const status = m.status || '정상';
  const grade = m.grade || '일반회원';

  modal.innerHTML = `<div class="modal-box modal-lg" style="border-radius:4px;max-width:900px;">
    <h2>회원 상세 및 관리</h2>
    <div class="member-detail-card">
      <div class="member-detail-grid">${fieldsHtml}</div>
      <div class="member-detail-actions">
        <label>회원 상태
          <select id="member-status-select">
            <option value="정상" ${status==='정상'?'selected':''}>정상</option>
            <option value="정지" ${status==='정지'?'selected':''}>정지</option>
            <option value="탈퇴" ${status==='탈퇴'?'selected':''}>탈퇴</option>
          </select>
        </label>
        <label>회원 등급
          <select id="member-grade-select">
            <option value="일반회원" ${grade==='일반회원'?'selected':''}>일반회원</option>
            <option value="도매회원" ${grade==='도매회원'?'selected':''}>도매회원</option>
            <option value="VIP회원" ${grade==='VIP회원'?'selected':''}>VIP회원</option>
          </select>
        </label>
      </div>

      <div style="margin-top:14px; padding:14px; background:#f9fafb; border:1px dashed #d1d5db; border-radius:8px;">
        <div style="font-size:13px; font-weight:700; color:#111827; margin-bottom:10px;">🔑 비밀번호 변경</div>
        <div style="display:flex; gap:8px; flex-wrap:wrap; align-items:flex-end;">
          <label style="flex:1; min-width:180px; display:flex; flex-direction:column; gap:5px; font-size:11px; font-weight:700; color:#475569;">
            새 비밀번호
            <input id="member-new-password" type="password" placeholder="6자 이상 (비우면 유지)" autocomplete="new-password"
              style="padding:9px 10px; border:1px solid #dce2e8; border-radius:6px; font-size:12px; color:#1f2937; background:#fff;">
          </label>
          <label style="flex:1; min-width:180px; display:flex; flex-direction:column; gap:5px; font-size:11px; font-weight:700; color:#475569;">
            새 비밀번호 확인
            <input id="member-confirm-password" type="password" placeholder="한 번 더 입력" autocomplete="new-password"
              style="padding:9px 10px; border:1px solid #dce2e8; border-radius:6px; font-size:12px; color:#1f2937; background:#fff;">
          </label>
        </div>
        <div style="font-size:11px; color:#9ca3af; margin-top:6px;">※ 비밀번호를 변경하지 않으려면 비워두세요.</div>
      </div>
    </div>
    <div class="modal-actions">
      <button class="btn btn-primary" id="member-detail-save">관리 내용 저장</button>
      <button class="btn btn-secondary" id="member-detail-close">닫기</button>
    </div>
  </div>`;
  document.body.appendChild(modal);
  modal.querySelector('#member-detail-close').onclick = () => modal.remove();

  modal.querySelector('#member-detail-save').onclick = async () => {
    const statusValue = modal.querySelector('#member-status-select').value;
    const gradeValue = modal.querySelector('#member-grade-select').value;

    const newPw = modal.querySelector('#member-new-password').value;
    const confirmPw = modal.querySelector('#member-confirm-password').value;

    if (newPw || confirmPw) {
      if (newPw.length < 6) {
        alert('❌ 비밀번호는 6자 이상이어야 합니다.');
        return;
      }
      if (newPw !== confirmPw) {
        alert('❌ 비밀번호와 비밀번호 확인이 일치하지 않습니다.');
        return;
      }
    }

    const payload = { status: statusValue, grade: gradeValue };

    if (newPw) {
      try {
        payload.password = await sha256(newPw);
      } catch {
        alert('❌ 비밀번호 처리 중 오류가 발생했습니다.');
        return;
      }
    }

    const btn = modal.querySelector('#member-detail-save');
    btn.disabled = true;
    btn.textContent = '저장 중...';

    const { error } = await db.from('members').update(payload).eq('id', m.id);
    btn.disabled = false;
    btn.textContent = '관리 내용 저장';

    if (error) {
      alert('저장 실패: ' + error.message);
    } else {
      alert('회원 관리 정보가 저장되었습니다.' + (newPw ? '\n(비밀번호 변경됨)' : ''));
      modal.remove();
      loadMembers();
    }
  };
}

// ============ 검색 이벤트 ============
document.getElementById('member-search-btn').onclick = () =>
  applyMemberSearch(document.getElementById('member-search').value.trim());
document.getElementById('member-reset-btn').onclick = () => {
  document.getElementById('member-search').value = '';
  applyMemberSearch('');
};
document.getElementById('member-search').addEventListener('keypress', e => {
  if (e.key === 'Enter') {
    e.preventDefault();
    applyMemberSearch(e.target.value.trim());
  }
});

// ============ ⭐ 전체선택 / 일괄 엑셀·인쇄·삭제 ============
document.getElementById('member-check-all').onchange = e => {
  document.querySelectorAll('.member-check').forEach(cb => {
    cb.checked = e.target.checked;
    const id = String(cb.dataset.id);
    e.target.checked ? selectedMemberIds.add(id) : selectedMemberIds.delete(id);
  });
};

document.getElementById('member-bulk-del-btn').onclick = async () => {
  if (!selectedMemberIds.size) return alert('삭제할 회원을 선택해주세요.');
  if (!confirm(`선택한 ${selectedMemberIds.size}명의 회원을 삭제할까요?`)) return;
  const ids = [...selectedMemberIds];
  const { error } = await db.from('members').delete().in('id', ids);
  if (error) alert('삭제 실패: ' + error.message);
  else {
    alert('삭제 완료');
    selectedMemberIds.clear();
    loadMembers();
  }
};

document.getElementById('member-excel-selected-btn').onclick = () => {
  if (!selectedMemberIds.size) return alert('선택된 회원이 없습니다.');
  const rows = [['가입일','아이디','이름','등급','상태','연락처','이메일','주소','상세주소','통관번호']];
  allMembers.filter(m => selectedMemberIds.has(String(m.id))).forEach(m => {
    rows.push([
      formatKST(m.created_at),
      m.user_id || m.username || '',
      m.name || '',
      m.grade || '',
      m.status || '정상',
      m.phone || '',
      m.email || '',
      m.address || '',
      m.address_detail || '',
      m.customs_number || m.customs_code || ''
    ]);
  });
  downloadCSV(`members_selected_${Date.now()}.csv`, rows);
};

document.getElementById('member-print-selected-btn').onclick = () => {
  if (!selectedMemberIds.size) return alert('선택된 회원이 없습니다.');
  const rows = [['가입일','아이디','이름','등급','상태','연락처','이메일']];
  allMembers.filter(m => selectedMemberIds.has(String(m.id))).forEach(m => {
    rows.push([
      formatKST(m.created_at),
      m.user_id || m.username || '',
      m.name || '',
      m.grade || '',
      m.status || '정상',
      m.phone || '',
      m.email || ''
    ]);
  });
  printHTML(`회원 목록 (${selectedMemberIds.size}명)`, rows);
};