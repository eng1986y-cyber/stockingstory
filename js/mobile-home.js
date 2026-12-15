// ============================================================
// mobile-home.js — 모바일 홈 대시보드 (방문자/주문/쿠폰/공지)
// ============================================================

(function () {
  'use strict';

  const isMobile = () => window.matchMedia('(max-width: 768px)').matches;
  let mobileHomeLoaded = false;

  function kstDateStr(offsetDays = 0) {
    const now = new Date();
    now.setDate(now.getDate() + offsetDays);
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Seoul',
      year: 'numeric', month: '2-digit', day: '2-digit',
    }).formatToParts(now);
    const get = (t) => parts.find(p => p.type === t)?.value || '00';
    return `${get('year')}-${get('month')}-${get('day')}`;
  }

  function esc(s) {
    if (window.esc) return window.esc(s);
    return String(s ?? '').replace(/[&<>"']/g, m => ({
      '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'
    }[m]));
  }
  function setText(id, v) {
    const el = document.getElementById(id);
    if (el) el.textContent = v;
  }

  async function loadMobileVisitors() {
    const c = window.db || window.supabaseClient;
    if (!c) return;
    const today = kstDateStr(0);
    const yest = kstDateStr(-1);
    try {
      const [r1, r2, r3] = await Promise.all([
        c.from('visitor_logs').select('*', { count: 'exact', head: true }).eq('visit_date', today),
        c.from('visitor_logs').select('*', { count: 'exact', head: true }).eq('visit_date', yest),
        c.from('visitor_logs').select('*', { count: 'exact', head: true }),
      ]);
      setText('m-stat-today', (r1.count ?? 0).toLocaleString());
      setText('m-stat-yesterday', (r2.count ?? 0).toLocaleString());
      setText('m-stat-total', (r3.count ?? 0).toLocaleString());
    } catch (e) {
      console.error('[mobile-home] visitor error:', e);
    }
  }

  async function loadMobileOrders() {
    const el = document.getElementById('m-recent-orders');
    if (!el) return;
    el.innerHTML = '<div class="m-empty">로딩중...</div>';
    const c = window.db || window.supabaseClient;
    if (!c) { el.innerHTML = '<div class="m-empty">DB 연결 실패</div>'; return; }
    try {
      const { data, error } = await c.from('orders')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(20);
      if (error) throw error;
      if (!data || !data.length) {
        el.innerHTML = '<div class="m-empty">신규 주문이 없습니다.</div>';
        return;
      }
      const groups = new Map();
      data.forEach(o => {
        const key = o.order_number || `single_${o.id}`;
        if (!groups.has(key)) {
          groups.set(key, {
            orderNumber: key, first: o,
            totalPrice: 0, totalQty: 0, itemCount: 0, isDeleted: false,
          });
        }
        const g = groups.get(key);
        g.totalPrice += Number(o.total_price || 0);
        g.totalQty += Number(o.quantity || 0);
        g.itemCount += 1;
        if (o.is_deleted) g.isDeleted = true;
      });
      const list = Array.from(groups.values()).slice(0, 5);
      el.innerHTML = list.map(g => {
        const f = g.first;
        const name = esc(f.customer_name || '이름없음');
        const price = window.won ? window.won(g.totalPrice) : g.totalPrice.toLocaleString() + '원';
        const status = esc(f.status || '주문접수');
        const time = window.formatKST ? window.formatKST(f.created_at) : '';
        return `
          <div class="m-item m-order">
            <div class="m-item-main">
              <div class="m-item-title">${esc(g.orderNumber)} · ${name}</div>
              <div class="m-item-sub">${status} · 총 ${g.totalQty}개 · ${price}</div>
              <div class="m-item-sub">${esc(time)}</div>
            </div>
            ${g.isDeleted ? '<span class="m-item-badge red">삭제됨</span>' : ''}
          </div>`;
      }).join('');
    } catch (e) {
      console.error('[mobile-home] orders error:', e);
      el.innerHTML = '<div class="m-empty">주문 로드 실패</div>';
    }
  }

  async function loadMobileCoupons() {
    const el = document.getElementById('m-recent-coupons');
    if (!el) return;
    el.innerHTML = '<div class="m-empty">로딩중...</div>';
    const c = window.db || window.supabaseClient;
    if (!c) { el.innerHTML = '<div class="m-empty">DB 연결 실패</div>'; return; }
    try {
      const { data, error } = await c.from('coupons')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(5);
      if (error) throw error;
      if (!data || !data.length) {
        el.innerHTML = '<div class="m-empty">발급된 쿠폰이 없습니다.</div>';
        return;
      }
      el.innerHTML = data.map(c2 => {
        const label = c2.type === 'percent'
          ? `${c2.discount_value}% 할인`
          : `${Number(c2.discount_value).toLocaleString()}원 할인`;
        const used = c2.is_used;
        return `
          <div class="m-item m-coupon">
            <div class="m-item-main">
              <div class="m-item-title">${esc(c2.name || '이름없음')}</div>
              <div class="m-item-sub">${esc(label)} · ${esc(c2.code || '')}</div>
            </div>
            <span class="m-item-badge ${used ? 'red' : 'green'}">
              ${used ? '사용됨' : '사용가능'}
            </span>
          </div>`;
      }).join('');
    } catch (e) {
      console.error('[mobile-home] coupons error:', e);
      el.innerHTML = '<div class="m-empty">쿠폰 로드 실패</div>';
    }
  }

  async function loadMobileNotices() {
    const el = document.getElementById('m-recent-notices');
    if (!el) return;
    el.innerHTML = '<div class="m-empty">로딩중...</div>';
    const c = window.db || window.supabaseClient;
    if (!c) { el.innerHTML = '<div class="m-empty">DB 연결 실패</div>'; return; }
    try {
      let rows = null;
      for (const t of ['notices', 'notice']) {
        const r = await c.from(t).select('*').order('created_at', { ascending: false }).limit(5);
        if (!r.error) { rows = r.data || []; break; }
      }
      if (!rows || !rows.length) {
        el.innerHTML = '<div class="m-empty">등록된 공지가 없습니다.</div>';
        return;
      }
      el.innerHTML = rows.map(n => {
        const title = esc(n.title || '제목 없음');
        const time = window.formatKST ? window.formatKST(n.created_at) : '';
        return `
          <div class="m-item m-notice">
            <div class="m-item-main">
              <div class="m-item-title">${title}</div>
              <div class="m-item-sub">${esc(time)}</div>
            </div>
            <span class="m-item-badge blue">공지</span>
          </div>`;
      }).join('');
    } catch (e) {
      console.error('[mobile-home] notices error:', e);
      el.innerHTML = '<div class="m-empty">공지 로드 실패</div>';
    }
  }

  async function loadMobileHome() {
    await Promise.all([
      loadMobileVisitors(),
      loadMobileOrders(),
      loadMobileCoupons(),
      loadMobileNotices(),
    ]);
    mobileHomeLoaded = true;
  }

  function bindMoreButtons() {
    document.querySelectorAll('.m-more-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const targetTab = btn.dataset.gotoTab;
        if (!targetTab) return;
        const tabBtn = document.querySelector(`.admin-tabbar .nav-item[data-tab="${targetTab}"]`);
        if (tabBtn) tabBtn.click();
      });
    });
  }

  function boot() {
    bindMoreButtons();

    const adminScreen = document.getElementById('admin-screen');
    if (!adminScreen) return;

    // 로그인 후 admin-screen 보이면 모바일 홈 로드
    const observer = new MutationObserver(() => {
      if (adminScreen.style.display !== 'none' && isMobile() && !mobileHomeLoaded) {
        loadMobileHome();
      }
    });
    observer.observe(adminScreen, { attributes: true, attributeFilter: ['style'] });

    // 이미 로그인된 상태
    if (adminScreen.style.display !== 'none' && isMobile()) {
      loadMobileHome();
    }

    // 홈 탭 클릭 시 새로고침
    document.querySelectorAll('.admin-tabbar .nav-item').forEach(btn => {
      btn.addEventListener('click', () => {
        if (btn.dataset.tab === 'mobile-home' && isMobile()) {
          loadMobileHome();
        }
      });
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }

  window.loadMobileHome = loadMobileHome;
})();