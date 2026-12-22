// ===== 공통 유틸 (밴드전용 지원 통합) =====

const _pathName = location.pathname.split('/').pop().replace('.html','') || 'index';
const _isIndex = (_pathName === '' || _pathName === 'index');
const _isAdmin = (_pathName === 'admin' || _pathName === 'edit');
const _isDark = !_isIndex && !_isAdmin;

if (_isDark) document.documentElement.style.background = '#0a0a0a';

// ⭐ 등급별 할인율
const GRADE_DISCOUNT = { '일반회원': 0, '도매회원': 50, 'VIP회원': 30 };
const GRADE_SHIPPING = {
  '도매회원': { method: '해운', fee: '착불' },
  'VIP회원': { method: '택배', fee: '무료' },
};

// ============================================================
// 카카오 우편번호(주소 검색) 연동
// ============================================================
function loadKakaoPostcode(cb) {
  if (window.kakao && window.kakao.Postcode) return cb();
  const s = document.createElement('script');
  s.src = '//t1.kakaocdn.net/mapjsapi/bundle/postcode/prod/postcode.v2.js';
  s.onload = cb;
  document.head.appendChild(s);
}

function openAddressSearch(postcodeSelector, addressSelector, detailSelector) {
  loadKakaoPostcode(function () {
    new kakao.Postcode({
      oncomplete: function (data) {
        const postcodeEl = document.querySelector(postcodeSelector);
        const addressEl = document.querySelector(addressSelector);
        const detailEl = document.querySelector(detailSelector);

        if (postcodeEl) postcodeEl.value = data.zonecode;
        if (addressEl) addressEl.value = data.userSelectedType === 'R' ? data.roadAddress : data.jibunAddress;
        if (detailEl) detailEl.focus();
      }
    }).open();
  });
}

// ============================================================
// 다중 플랫폼 영상 임베드 URL 변환
// ============================================================
function getVideoEmbedUrl(url) {
  if (!url) return '';
  const s = String(url).trim();
  if (!s) return '';

  if (/\/embed\//i.test(s) || /player\.vimeo\.com/i.test(s)) return s;

  let m = s.match(/(?:youtube\.com\/(?:watch\?v=|shorts\/|live\/|embed\/)|youtu\.be\/)([A-Za-z0-9_-]{6,})/);
  if (m) return `https://www.youtube.com/embed/${m[1]}?rel=0`;

  m = s.match(/vimeo\.com\/(?:video\/)?(\d+)/);
  if (m) return `https://player.vimeo.com/video/${m[1]}`;

  m = s.match(/dailymotion\.com\/video\/([A-Za-z0-9]+)/);
  if (m) return `https://www.dailymotion.com/embed/video/${m[1]}`;

  m = s.match(/tv\.naver\.com\/v\/(\d+)/);
  if (m) return `https://tv.naver.com/embed/${m[1]}`;

  m = s.match(/tv\.kakao\.com\/v\/(\w+)/);
  if (m) return `https://tv.kakao.com/embed/player/cliplink/${m[1]}`;

  if (/facebook\.com\/.+\/videos\//.test(s) || /fb\.watch\//.test(s)) {
    return `https://www.facebook.com/plugins/video.php?href=${encodeURIComponent(s)}`;
  }

  m = s.match(/instagram\.com\/(?:reel|p)\/([A-Za-z0-9_-]+)/);
  if (m) return `https://www.instagram.com/p/${m[1]}/embed`;

  m = s.match(/tiktok\.com\/.*\/video\/(\d+)/);
  if (m) return `https://www.tiktok.com/embed/v2/${m[1]}`;

  m = s.match(/(?:twitter|x)\.com\/\w+\/status\/(\d+)/);
  if (m) return `https://platform.twitter.com/embed/Tweet.html?id=${m[1]}`;

  return s;
}
function getYouTubeEmbedUrl(url) { return getVideoEmbedUrl(url); }

// ============================================================
// 공통 캐시 + 세션 1회 조회
// ============================================================
const _cache = new Map();
function cachedGet(key, ttl, fetcher) {
  const now = Date.now();
  const hit = _cache.get(key);
  if (hit && now - hit.t < ttl) return Promise.resolve(hit.v);
  return Promise.resolve(fetcher()).then(v => {
    _cache.set(key, { v, t: now });
    return v;
  });
}
function invalidateCache(key) { _cache.delete(key); }

// ⭐ 사용자별 장바구니 키
function getCartKey() {
  const m = getLoggedMember();
  return m?.id ? `cart_${m.id}` : 'cart_guest';
}
function getLocalCart() {
  try { return JSON.parse(localStorage.getItem(getCartKey()) || '[]'); } catch { return []; }
}
function saveLocalCart(cart) {
  try { localStorage.setItem(getCartKey(), JSON.stringify(cart || [])); } catch {}
}

function addToCartWithAuth(item) {
  const m = getLoggedMember();
  if (!m || !m.id) {
    if (confirm('로그인 후 장바구니를 이용할 수 있습니다.\n지금 로그인하시겠어요?')) {
      location.href = 'login.html?redirect=' + encodeURIComponent(location.pathname + location.search);
    }
    return { ok: false, reason: 'not_logged_in' };
  }
  const cart = getLocalCart();
  const dup = cart.findIndex(it =>
    String(it.product_id) === String(item.product_id) &&
    (it.selected_color || null) === (item.selected_color || null) &&
    (it.selected_size || null) === (item.selected_size || null) &&
    (it.selected_hem || null) === (item.selected_hem || null) &&
    (it.selected_other || null) === (item.selected_other || null)
  );
  if (dup >= 0) cart[dup].quantity = Number(cart[dup].quantity || 0) + Number(item.quantity || 1);
  else cart.push(item);
  saveLocalCart(cart);
  if (typeof pushCartToServer === 'function') pushCartToServer(cart);
  return { ok: true, cart };
}

// ⭐ [수정] 밴드전용: 도매회원은 구매 불가 (열람만 가능)
function canAccessWholesale(memberGrade) { return memberGrade === '도매회원'; }
function canAccessVip(memberGrade) { return memberGrade === 'VIP회원'; }
function canPurchaseProduct(memberGrade, targetGrade) {
  const g = memberGrade || '일반회원';
  const tg = targetGrade || 'all';
  if (tg === 'wholesale') return g === '도매회원';
  if (tg === 'vip') return g === 'VIP회원';
  if (tg === 'band') return g !== '도매회원';
  return g === '일반회원' || g === 'VIP회원';
}
function getMemberGrade() {
  try {
    const m = JSON.parse(localStorage.getItem('member') || 'null');
    return m?.grade || '일반회원';
  } catch { return '일반회원'; }
}
function applyGradeDiscount(price) {
  const grade = getMemberGrade();
  const rate = GRADE_DISCOUNT[grade] || 0;
  return Math.round(Number(price) * (100 - rate) / 100);
}
function getLoggedMember() {
  try { return JSON.parse(localStorage.getItem('member') || 'null'); } catch { return null; }
}
function isLoggedInMember() {
  const m = getLoggedMember();
  return !!(m && m.id);
}

// ============================================================
// Supabase 클라이언트 싱글톤
// ============================================================
function getSupabaseClient() {
  if (typeof supabase === 'undefined') return null;
  let client = window.db;
  if (!client) {
    client = supabase.createClient(
      "https://alpdhgcipjeekzrpxlbh.supabase.co",
      "sb_publishable_OVbjUaCErU6bscQ3XSLDgA_p7MtTWya"
    );
    window.db = client;
  }
  return client;
}

// ============================================================
// 서버 장바구니 동기화
// ============================================================
function mapServerCartRow(row) {
  return {
    product_id: row.product_id,
    product_code: row.product_code || '',
    product_name: row.product_name || '',
    original_price: Number(row.original_price ?? 0),
    product_price: Number(row.product_price ?? 0),
    target_grade: row.target_grade || 'all',
    discount_rate: Number(row.discount_rate ?? 0),
    min_qty: Number(row.min_qty ?? 1),
    main_image: row.main_image || '',
    quantity: Number(row.quantity ?? 1),
    selected_color: row.selected_color || null,
    selected_size: row.selected_size || null,
    selected_hem: row.selected_hem || null,
    selected_other: row.selected_other || null,
    _server_id: row.id,
  };
}
async function syncCartFromServer() {
  const m = getLoggedMember();
  if (!m || !m.id) return;
  const client = getSupabaseClient();
  if (!client) return;
  try {
    const { data, error } = await client.from('carts').select('*').eq('member_id', m.id).order('id', { ascending: true });
    if (error) { console.warn('장바구니 서버 로드 실패:', error.message); return; }
    const mapped = (data || []).map(mapServerCartRow);
    saveLocalCart(mapped);
    if (typeof updateBottomNavBadge === 'function') updateBottomNavBadge();
    if (typeof renderHeader === 'function' && document.getElementById('app-header')) {
      const mapPath = {
        'index':'home','login':'login','signup':'signup','cart':'cart','orders':'orders',
        'product':'product','mypage':'mypage','myorders':'myorders',
        'wholesale':'wholesale','vip':'vip','products':'products','products-band':'products-band'
      };
      renderHeader(mapPath[_pathName] || 'home');
    }
  } catch (e) { console.warn('장바구니 서버 로드 오류:', e); }
}
async function pushCartToServer(cartArray) {
  const m = getLoggedMember();
  if (!m || !m.id) return;
  const client = getSupabaseClient();
  if (!client) return;
  try {
    await client.from('carts').delete().eq('member_id', m.id);
    const rows = (cartArray || []).map(it => ({
      member_id: m.id,
      product_id: it.product_id,
      product_code: it.product_code || '',
      product_name: it.product_name || '',
      original_price: Number(it.original_price ?? it.product_price ?? 0),
      product_price: Number(it.product_price ?? 0),
      target_grade: it.target_grade || 'all',
      discount_rate: Number(it.discount_rate ?? 0),
      min_qty: Number(it.min_qty ?? 1),
      main_image: it.main_image || '',
      quantity: Number(it.quantity ?? 1),
      selected_color: it.selected_color || null,
      selected_size: it.selected_size || null,
      selected_hem: it.selected_hem || null,
      selected_other: it.selected_other || null,
      updated_at: new Date().toISOString(),
    }));
    if (rows.length === 0) return;
    const { data, error } = await client.from('carts').insert(rows).select('id');
    if (error) { console.warn('장바구니 서버 저장 실패:', error.message); return; }
    if (Array.isArray(data)) {
      data.forEach((r, i) => { if (cartArray[i]) cartArray[i]._server_id = r.id; });
      saveLocalCart(cartArray);
    }
  } catch (e) { console.warn('장바구니 서버 저장 오류:', e); }
}

(function setupCartServerWatcher() {
  if (window.__cartServerWatcherInstalled) return;
  window.__cartServerWatcherInstalled = true;
  const onLogin = async () => { if (isLoggedInMember()) await syncCartFromServer(); };
  setTimeout(onLogin, 300);
  window.addEventListener('storage', e => { if (e.key === 'member') onLogin(); });
})();

function getCachedLogo() { try { return JSON.parse(localStorage.getItem('logo_cache') || 'null') || {}; } catch { return {}; } }
function setCachedLogo(obj) { try { localStorage.setItem('logo_cache', JSON.stringify(obj)); } catch {} }
function getCachedFooter() { try { return JSON.parse(localStorage.getItem('footer_cache') || 'null') || {}; } catch { return {}; } }
function setCachedFooter(obj) { try { localStorage.setItem('footer_cache', JSON.stringify(obj)); } catch {} }

async function refreshLogoCache() {
  return cachedGet('logo_cache_db', 5*60*1000, async () => {
    const client = getSupabaseClient();
    if (!client) return;
    try {
      const { data } = await client.from('logos').select('*').order('id', { ascending: false }).limit(1).maybeSingle();
      setCachedLogo(data ? { image_url: data.image_url || '', site_name: data.site_name || '' } : { image_url: '', site_name: '' });
    } catch {}
  });
}
async function refreshFooterCache() {
  return cachedGet('footer_cache_db', 5*60*1000, async () => {
    const client = getSupabaseClient();
    if (!client) return;
    try {
      const { data } = await client.from('settings').select('key, value').in('key', [
        'footer_owner','footer_phone','footer_email','footer_address','footer_business','footer_text',
        'footer_instagram','footer_blog','footer_band',
        'account_bank','account_number','account_holder'
      ]);
      const obj = {};
      (data || []).forEach(row => { obj[row.key] = row.value || ''; });
      setCachedFooter(obj);
    } catch {}
  });
}
function getCachedAccount() {
  const f = getCachedFooter();
  return { bank: f.account_bank || '', number: f.account_number || '', holder: f.account_holder || '' };
}

function getOrCreateSessionId() {
  try {
    let sid = localStorage.getItem('visitor_sid');
    if (!sid) {
      sid = 'sid_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 10);
      localStorage.setItem('visitor_sid', sid);
    }
    return sid;
  } catch { return 'sid_anon_' + Math.random().toString(36).slice(2, 10); }
}

// ============================================================
// 스타일 (원본 구조 그대로 - 모든 페이지 동일)
// ============================================================
(function() {
  const style = document.createElement('style');
  style.textContent = `
    html, body { margin:0; padding:0; height:100%!important; overflow:hidden!important; width:100%; -webkit-text-size-adjust:100%; overscroll-behavior:none; }
    .site-wrapper { display:flex; flex-direction:column; height:100vh; height:100dvh; width:100%; overflow:hidden; }
    #app-header { flex-shrink:0; flex-grow:0; position:relative; z-index:99999; background:#fff; width:100%; box-shadow:0 4px 10px rgba(0,0,0,.05); margin-bottom:0!important; }
    body.dark #app-header { background:#0f0f0f; }
    .site-main-scroll { flex:1 1 0; min-height:0; overflow-y:scroll; overflow-x:hidden; width:100%; position:relative; padding-top:0!important; -webkit-overflow-scrolling:touch; overscroll-behavior:contain; scrollbar-width:thin; scrollbar-color:#d1d5db transparent; }
    body.dark .site-main-scroll { scrollbar-color:#333 transparent; }
    .site-main-scroll::-webkit-scrollbar { width:8px; }
    .site-main-scroll::-webkit-scrollbar-track { background:transparent; }
    .site-main-scroll::-webkit-scrollbar-thumb { background:#d1d5db; border-radius:4px; }
    body.dark .site-main-scroll::-webkit-scrollbar-thumb { background:#333; }

    .header-nav-wrap { display:flex; gap:8px; flex-wrap:wrap; align-items:center; justify-content:flex-end; }
    .header-toolbar { display:flex; align-items:center; justify-content:space-between; gap:16px; width:100%; min-width:0; position:relative; }
    .header-product-search { display:flex; align-items:center; gap:6px; width:min(360px,42%); min-width:220px; height:36px; position:relative; flex:0 1 360px; margin-right:auto; z-index:100001; }
    .header-product-search input { width:100%; min-width:0; height:36px; box-sizing:border-box; padding:0 12px; border:none; border-radius:6px; background:#fff; color:#222; font:inherit; font-size:13px; outline:none; transition:box-shadow .16s ease; }
    .header-product-search input:focus { box-shadow:0 0 0 2px rgba(80,80,80,.12); }
    body.dark .header-product-search input { background:#171717; color:#eee; }
    .header-product-search button {
      display:inline-flex; align-items:center; justify-content:center;
      width:36px; min-width:36px; height:36px; padding:0;
      border:1px solid transparent; border-radius:6px;
      background:transparent!important; background-color:transparent!important;
      color:#222; box-shadow:none!important; cursor:pointer; flex-shrink:0;
    }
    .header-product-search button:hover,
    .header-product-search button:focus,
    .header-product-search button:focus-visible,
    .header-product-search button:active {
      background:transparent!important; background-color:transparent!important;
      box-shadow:none!important; outline:none;
    }
    body.dark .header-product-search button,
    body.dark .header-product-search button:hover,
    body.dark .header-product-search button:focus,
    body.dark .header-product-search button:focus-visible,
    body.dark .header-product-search button:active {
      background:transparent!important; background-color:transparent!important;
      color:#eee; box-shadow:none!important;
    }
    .header-product-search button svg { display:block; width:21px; height:21px; fill:none; stroke:currentColor; stroke-width:2; }
    .header-search-popup { display:none; position:absolute; top:calc(100% + 7px); left:0; width:min(520px,calc(100vw - 32px)); max-height:min(440px,65vh); overflow-y:auto; background:#fff; color:#222; border:1px solid #d9eaf2; border-radius:10px; box-shadow:0 10px 30px rgba(0,0,0,.18); z-index:100005; }
    .header-search-popup.open { display:block; }
    body.dark .header-search-popup { background:#171717; color:#eee; border-color:#333; }
    .header-search-result { display:flex; align-items:center; gap:11px; min-height:66px; padding:9px 12px; box-sizing:border-box; color:inherit; text-decoration:none; border-bottom:1px solid #eee; }
    body.dark .header-search-result { border-bottom-color:#2a2a2a; }
    .header-search-result:hover { background:#f0f9fd; }
    body.dark .header-search-result:hover { background:#222; }
    .header-search-result img { width:48px; height:48px; object-fit:cover; border-radius:6px; background:#f2f2f2; flex-shrink:0; }
    .header-search-result .hsr-info { min-width:0; flex:1; }
    .header-search-result .hsr-name { font-size:13px; font-weight:700; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
    .header-search-result .hsr-code { margin-top:4px; font-size:11px; color:#888; }
    .header-search-result .hsr-price { font-size:13px; font-weight:700; color:#e53935; white-space:nowrap; }
    .header-search-message { padding:18px 14px; text-align:center; font-size:13px; color:#888; }

    @media (max-width:768px) {
      .header-toolbar { display:flex; flex-direction:column; gap:8px; margin-top:8px; }
      .header-product-search {
        width:100% !important; min-width:0 !important; max-width:none !important;
        height:40px !important; flex:1 1 auto !important; margin-right:0 !important;
        display:flex !important;
      }
      .header-product-search input { height:40px !important; font-size:14px; }
      .header-product-search button { width:40px !important; min-width:40px !important; height:40px !important; }
      .header-search-popup { width:100%; max-height:55vh; }
      .header-nav-wrap { display:none !important; }
      #app-header header { padding:10px 16px 8px 16px !important; }
      .site-main-scroll { overflow-y:auto; }
    }

    .page-loader { position:fixed; inset:0; background:#0a0a0a; display:flex; align-items:center; justify-content:center; z-index:999999; transition:opacity .2s ease; }
    .page-loader.hide { opacity:0; pointer-events:none; }
    .spinner { width:40px; height:40px; border:3px solid rgba(255,255,255,.1); border-top-color:#e5e7eb; border-radius:50%; animation:spin .8s linear infinite; }
    @keyframes spin { to { transform:rotate(360deg); } }

    img { -webkit-user-drag:none!important; user-drag:none!important; user-select:none!important; -webkit-user-select:none!important; -webkit-touch-callout:none!important; pointer-events:none!important; }
    a img { pointer-events:auto!important; }

    #scroll-btns { position:fixed; right:24px; top:50%; transform:translateY(-50%); display:none; flex-direction:column; gap:10px; z-index:900; pointer-events:none; }
    #scroll-btns button { width:44px; height:44px; border-radius:50%; border:1px solid #ddd; background:rgba(255,255,255,.96); color:#222; font-size:18px; font-weight:700; cursor:pointer; box-shadow:0 2px 8px rgba(0,0,0,.12); display:flex; align-items:center; justify-content:center; padding:0; pointer-events:auto; }
    body.dark #scroll-btns button { border-color:#333; background:rgba(26,26,26,.96); color:#e5e7eb; }
    @media (max-width:768px) { #scroll-btns { display:none!important; } }

    #floating-top-btn {
      position:fixed;
      right:24px;
      bottom:calc(24px + env(safe-area-inset-bottom));
      width:48px;
      height:48px;
      border-radius:50%;
      border:1px solid #ddd;
      background:rgba(255,255,255,.96);
      color:#222;
      cursor:pointer;
      display:flex;
      align-items:center;
      justify-content:center;
      padding:0;
      box-shadow:0 3px 12px rgba(0,0,0,.16);
      z-index:100010;
      opacity:0;
      visibility:hidden;
      transform:translateY(8px);
      transition:opacity .2s ease, transform .2s ease, visibility .2s ease, background .15s ease;
      pointer-events:none;
    }
    body.dark #floating-top-btn { border-color:#333; background:rgba(26,26,26,.96); color:#e5e7eb; box-shadow:0 3px 12px rgba(0,0,0,.5); }
    #floating-top-btn.visible { opacity:1; visibility:visible; transform:translateY(0); pointer-events:auto; }
    #floating-top-btn:hover { background:#222; color:#fff; border-color:#222; }
    body.dark #floating-top-btn:hover { background:#e5e7eb; color:#111; border-color:#e5e7eb; }
    #floating-top-btn svg { display:block; width:22px; height:22px; fill:none; stroke:currentColor; stroke-width:2.2; stroke-linecap:round; stroke-linejoin:round; }

    @media (max-width:768px) {
      #floating-top-btn {
        right:16px;
        bottom:calc(65px + env(safe-area-inset-bottom) + 16px);
        width:44px;
        height:44px;
      }
      #floating-top-btn svg { width:20px; height:20px; }
    }

    #app-footer { margin-top:40px; padding:24px 16px; background:#fafafa; border-top:1px solid #eee; color:#666; font-size:13px; line-height:1.8; }
    body.dark #app-footer { background:#0f0f0f; border-top-color:#1f1f1f; color:#888; }
    #app-footer .footer-inner { max-width:1400px; margin:0 auto; text-align:center; }
    #app-footer .footer-title { font-weight:700; font-size:14px; color:#333; margin-bottom:8px; }
    body.dark #app-footer .footer-title { color:#ccc; }
    #app-footer .footer-row { display:flex; flex-wrap:wrap; gap:6px 16px; justify-content:center; }
    #app-footer .footer-item { color:#666; }
    body.dark #app-footer .footer-item { color:#888; }
    #app-footer .footer-text { margin-top:12px; padding-top:12px; border-top:1px dashed #ddd; font-size:12px; color:#999; white-space:pre-wrap; max-width:800px; margin-left:auto; margin-right:auto; }
    body.dark #app-footer .footer-text { border-top-color:#222; color:#555; }
    #app-footer .footer-sns-row { display:flex; justify-content:center; align-items:center; gap:12px; margin-top:14px; }
    #app-footer .footer-sns-btn, #app-footer .footer-channel-btn {
      display:inline-flex; align-items:center; justify-content:center;
      width:40px; height:40px; box-sizing:border-box; border-radius:50%;
      border:1px solid #e5e7eb; background:#fff; color:#4b5563;
      text-decoration:none; cursor:pointer; padding:0; font:inherit;
    }
    #app-footer .footer-sns-btn:hover, #app-footer .footer-channel-btn:hover {
      background:#111827; color:#fff; border-color:#111827;
    }
    body.dark #app-footer .footer-sns-btn, body.dark #app-footer .footer-channel-btn {
      background:#1a1a1a; border-color:#333; color:#e5e7eb;
    }

    @media (max-width:768px) {
      #app-footer { padding:20px 16px; margin-top:24px; font-size:12px; }
      #app-footer .footer-sns-row { display:flex!important; gap:14px; margin-top:16px; margin-bottom:4px; flex-wrap:wrap; }
      #app-footer .footer-sns-btn, #app-footer .footer-channel-btn { display:inline-flex!important; width:44px; height:44px; }
      .site-main-scroll { padding-bottom:calc(65px + env(safe-area-inset-bottom) + 40px); }
    }
    @media (min-width:769px) {
      #app-footer .footer-channel-btn { display:none!important; }
    }

    #mobile-bottom-nav { display:none; height:65px; flex-shrink:0; background:#fff; border-top:1px solid #eee; z-index:99999; justify-content:space-around; align-items:center; padding-bottom:env(safe-area-inset-bottom); }
    body.dark #mobile-bottom-nav { background:#0f0f0f; border-top-color:#222; }
    .bottom-nav-item { display:flex; flex-direction:column; align-items:center; justify-content:center; gap:3px; text-decoration:none; color:#9ca3af; font-size:10px; font-weight:500; flex:1 1 0; min-width:0; height:100%; border:none; background:none; cursor:pointer; padding:0 2px; white-space:nowrap; position:relative; }
    .bottom-nav-item > span { font-size:10px; line-height:1.1; white-space:nowrap; }
    .bottom-nav-item.active { color:#111827; }
    body.dark .bottom-nav-item.active { color:#fff; }
    .bottom-nav-item .nav-icon { width:20px; height:20px; stroke:currentColor; stroke-width:1.5; fill:none; stroke-linecap:round; stroke-linejoin:round; }
    .bottom-nav-item .cart-badge { position:absolute; top:6px; right:50%; transform:translateX(16px); background:#ef4444; color:#fff; font-size:10px; font-weight:bold; border-radius:10px; padding:2px 5px; line-height:1; }
    @media (max-width:768px) { #mobile-bottom-nav { display:flex; } }
    #mobile-bottom-nav.nav-count-6 .bottom-nav-item { padding:0 1px; gap:2px; }
    #mobile-bottom-nav.nav-count-6 .bottom-nav-item .nav-icon { width:18px; height:18px; }
    #mobile-bottom-nav.nav-count-6 .bottom-nav-item > span { font-size:9px; }
    #mobile-bottom-nav.nav-count-7 .bottom-nav-item { padding:0 1px; gap:2px; }
    #mobile-bottom-nav.nav-count-7 .bottom-nav-item .nav-icon { width:16px; height:16px; }
    #mobile-bottom-nav.nav-count-7 .bottom-nav-item > span { font-size:8px; }
    #mobile-bottom-nav.nav-count-8 .bottom-nav-item { padding:0 1px; gap:2px; }
    #mobile-bottom-nav.nav-count-8 .bottom-nav-item .nav-icon { width:15px; height:15px; }
    #mobile-bottom-nav.nav-count-8 .bottom-nav-item > span { font-size:7px; }
  `;
  document.head.appendChild(style);
})();

document.addEventListener('contextmenu', e => { if (_isAdmin) return; e.preventDefault(); });
document.addEventListener('dragstart', e => { if (_isAdmin) return; if (e.target.tagName === 'IMG') e.preventDefault(); });

document.addEventListener('input', e => {
  const el = e.target;
  if (el.tagName !== 'INPUT') return;
  const isPhone = (el.name && /phone/i.test(el.name)) || (el.id && /phone/i.test(el.id));
  if (!isPhone) return;
  const num = el.value.replace(/[^0-9]/g, '').slice(0, 11);
  if (num.length < 4) el.value = num;
  else if (num.length < 7) el.value = num.slice(0,3) + '-' + num.slice(3);
  else if (num.length < 11) el.value = num.slice(0,3) + '-' + num.slice(3,6) + '-' + num.slice(6);
  else el.value = num.slice(0,3) + '-' + num.slice(3,7) + '-' + num.slice(7);
});
function applyPhoneAttrs() {
  document.querySelectorAll('input[name*="phone" i], input[id*="phone" i]').forEach(el => {
    el.setAttribute('type', 'tel');
    el.setAttribute('inputmode', 'numeric');
    el.setAttribute('autocomplete', 'tel');
  });
}

function createScrollButtons() {
  if (_isAdmin) return;
  if (window.matchMedia('(max-width: 768px)').matches) return;
  if (document.getElementById('scroll-btns')) return;
  const wrap = document.createElement('div');
  wrap.id = 'scroll-btns';
  wrap.innerHTML = `<button id="btn-scroll-top" title="맨 위로">▲</button><button id="btn-scroll-bottom" title="맨 아래로">▼</button>`;
  document.body.appendChild(wrap);
  document.getElementById('btn-scroll-top').onclick = () => {
    const mainScroll = document.querySelector('.site-main-scroll');
    if (mainScroll) mainScroll.scrollTo({ top: 0, behavior: 'smooth' });
    else window.scrollTo({ top: 0, behavior: 'smooth' });
  };
  document.getElementById('btn-scroll-bottom').onclick = () => {
    const mainScroll = document.querySelector('.site-main-scroll');
    if (mainScroll) mainScroll.scrollTo({ top: mainScroll.scrollHeight, behavior: 'smooth' });
    else window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'smooth' });
  };
}

function createFloatingTopButton() {
  if (_isAdmin) return;
  if (document.getElementById('floating-top-btn')) return;

  const btn = document.createElement('button');
  btn.id = 'floating-top-btn';
  btn.type = 'button';
  btn.setAttribute('aria-label', '맨 위로');
  btn.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 19V5"/><path d="M5 12l7-7 7 7"/></svg>`;
  document.body.appendChild(btn);

  const getScroller = () => document.querySelector('.site-main-scroll');

  const updateVisibility = () => {
    const scroller = getScroller();
    const scrollTop = scroller ? scroller.scrollTop : (window.scrollY || document.documentElement.scrollTop || 0);
    if (scrollTop > 300) btn.classList.add('visible');
    else btn.classList.remove('visible');
  };

  document.addEventListener('scroll', (e) => {
    const scroller = getScroller();
    if (scroller && (e.target === scroller || scroller.contains(e.target))) {
      updateVisibility();
    } else if (!scroller && (e.target === document || e.target === window)) {
      updateVisibility();
    }
  }, true);

  window.addEventListener('scroll', updateVisibility, { passive: true });

  btn.addEventListener('click', () => {
    const scroller = getScroller();
    if (scroller) scroller.scrollTo({ top: 0, behavior: 'smooth' });
    else window.scrollTo({ top: 0, behavior: 'smooth' });
  });

  requestAnimationFrame(updateVisibility);
  setTimeout(updateVisibility, 400);
}

let _footerRenderCount = 0;
function renderFooter() {
  let wrap = document.getElementById('app-footer');
  if (!wrap) {
    wrap = document.createElement('div');
    wrap.id = 'app-footer';
    const mainScroll = document.querySelector('.site-main-scroll');
    if (mainScroll) mainScroll.appendChild(wrap);
    else document.body.appendChild(wrap);
  }
  const f = getCachedFooter();
  const owner = f.footer_owner || '', phone = f.footer_phone || '', email = f.footer_email || '';
  const address = f.footer_address || '', business = f.footer_business || '', text = f.footer_text || '';
  const instagram = f.footer_instagram || '', blog = f.footer_blog || '', band = f.footer_band || '';
  const hasSns = instagram || blog || band;
  if (!owner && !phone && !email && !address && !business && !text && !hasSns) {
    if (_footerRenderCount < 2) { _footerRenderCount++; refreshFooterCache().then(() => renderFooter()); return; }
  }
  _footerRenderCount = 0;
  wrap.style.display = 'block';

  const items = [];
  if (phone) items.push(`<span class="footer-item">연락처: ${phone}</span>`);
  if (email) items.push(`<span class="footer-item">이메일: ${email}</span>`);
  if (business) items.push(`<span class="footer-item">사업자번호: ${business}</span>`);

  const snsLinks = [];
  if (instagram) snsLinks.push(`<a href="${instagram}" target="_blank" rel="noopener noreferrer" class="footer-sns-btn" style="width:auto; padding:0 12px; border-radius:20px; font-size:12px;">인스타그램</a>`);
  if (blog) snsLinks.push(`<a href="${blog}" target="_blank" rel="noopener noreferrer" class="footer-sns-btn" style="width:auto; padding:0 12px; border-radius:20px; font-size:12px;">블로그</a>`);
  if (band) snsLinks.push(`<a href="${band}" target="_blank" rel="noopener noreferrer" class="footer-sns-btn" style="width:auto; padding:0 12px; border-radius:20px; font-size:12px;">밴드</a>`);

  snsLinks.push(`<button type="button" class="footer-channel-btn" style="width:auto; padding:0 12px; border-radius:20px; font-size:12px;" onclick="if(window.ChannelIO) window.ChannelIO('showMessenger')">채널톡 문의</button>`);

  wrap.innerHTML = `
    <div class="footer-inner">
      ${owner ? `<div class="footer-title">${owner}</div>` : ''}
      ${address ? `<div class="footer-item" style="margin-bottom:6px;">${address}</div>` : ''}
      ${items.length ? `<div class="footer-row">${items.join('')}</div>` : ''}
      <div class="footer-sns-row">${snsLinks.join('')}</div>
      ${text ? `<div class="footer-text">${text}</div>` : ''}
    </div>
  `;
}

// ============================================================
// 헤더 상품검색
// ============================================================
let _headerSearchProducts = null;
let _headerSearchLoading = false;
let _headerSearchCacheTime = 0;

function escapeHeaderSearchHtml(v) {
  return String(v ?? '').replace(/[&<>"']/g, ch => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[ch]));
}
async function getHeaderSearchProducts() {
  const now = Date.now();
  if (_headerSearchProducts && now - _headerSearchCacheTime < 60*1000) return _headerSearchProducts;
  if (_headerSearchLoading) {
    while (_headerSearchLoading) await new Promise(r => setTimeout(r, 80));
    return _headerSearchProducts || [];
  }
  _headerSearchLoading = true;
  try {
    const client = getSupabaseClient();
    if (!client) throw new Error('상품 검색 연결 실패');
    const { data, error } = await client.from('products')
      .select('id,name,product_code,main_image,price,target_grade,created_at')
      .order('created_at', { ascending: false });
    if (error) throw error;
    _headerSearchProducts = data || [];
    _headerSearchCacheTime = now;
    return _headerSearchProducts;
  } finally { _headerSearchLoading = false; }
}

function bindHeaderProductSearch() {
  const form = document.getElementById('header-product-search');
  const input = document.getElementById('header-product-search-input');
  const popup = document.getElementById('header-search-popup');
  if (!form || !input || !popup || form.dataset.bound === '1') return;
  form.dataset.bound = '1';
  const closePopup = () => { popup.classList.remove('open'); popup.innerHTML = ''; };
  const showMessage = msg => { popup.innerHTML = `<div class="header-search-message">${escapeHeaderSearchHtml(msg)}</div>`; popup.classList.add('open'); };

  const runSearch = async () => {
    const keyword = String(input.value || '').normalize('NFKC').toLocaleLowerCase().trim();
    if (!keyword) { closePopup(); return; }
    showMessage('상품을 검색하고 있습니다...');
    try {
      const products = await getHeaderSearchProducts();
      const matches = products.filter(p => {
        const name = String(p.name || '').normalize('NFKC').toLocaleLowerCase();
        const code = String(p.product_code || '').normalize('NFKC').toLocaleLowerCase();
        return name.includes(keyword) || code.includes(keyword);
      }).slice(0, 30);
      if (!matches.length) { showMessage('검색 결과가 없습니다.'); return; }

      popup.innerHTML = matches.map(p => {
        const id = encodeURIComponent(p.id);
        const name = escapeHeaderSearchHtml(p.name || '상품명 없음');
        const code = escapeHeaderSearchHtml(p.product_code || '');
        const price = Number(p.price || 0).toLocaleString();
        const img = p.main_image ? `<img src="${p.main_image}" alt="${name}" loading="lazy">` : '';
        return `<a class="header-search-result" href="product.html?id=${id}">
          ${img}
          <div class="hsr-info">
            <div class="hsr-name">${name}</div>
            <div class="hsr-code">${code ? '코드: ' + code : ''}</div>
          </div>
          <div class="hsr-price">₩ ${price}</div>
        </a>`;
      }).join('');
      popup.classList.add('open');
    } catch (err) {
      showMessage('검색 중 오류가 발생했습니다.');
    }
  };

  form.addEventListener('submit', e => { e.preventDefault(); runSearch(); });
  input.addEventListener('focus', () => { if (popup.innerHTML.trim()) popup.classList.add('open'); });
  document.addEventListener('click', e => {
    if (!form.contains(e.target) && !popup.contains(e.target)) closePopup();
  });
}

// ============================================================
// 헤더/하단 네비 렌더링 + 초기화 (원본 누락분 복원)
// ============================================================
function buildHeaderHTML(active) {
  const m = getLoggedMember();
  const cartCount = getLocalCart().reduce((s, it) => s + Number(it.quantity || 0), 0);
  const navItems = [
    { key: 'home', href: 'index.html', label: '홈' },
    { key: 'products', href: 'products.html', label: '상품' },
    { key: 'wholesale', href: 'wholesale.html', label: '도매' },
    { key: 'vip', href: 'vip.html', label: 'VIP' },
    { key: 'orders', href: 'orders.html', label: '주문조회' },
    { key: 'cart', href: 'cart.html', label: '장바구니' },
  ];
  if (m && m.id) navItems.push({ key: 'mypage', href: 'mypage.html', label: '마이페이지' });
  else navItems.push({ key: 'login', href: 'login.html', label: '로그인' });

  return `<header>
    <div class="header-toolbar">
      <a href="index.html" style="font-size:18px;font-weight:800;text-decoration:none;color:inherit;white-space:nowrap;">StockingStory</a>
      <form id="header-product-search" class="header-product-search" autocomplete="off">
        <input id="header-product-search-input" type="text" placeholder="상품명 또는 코드 검색">
        <button type="submit" aria-label="검색"><svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg></button>
        <div id="header-search-popup" class="header-search-popup"></div>
      </form>
      <div class="header-nav-wrap">
        ${navItems.map(n => `<a href="${n.href}" style="padding:6px 10px;border-radius:6px;text-decoration:none;font-size:13px;font-weight:600;color:${active===n.key?'#111':'#666'};">${n.label}${n.key==='cart'&&cartCount>0?` (${cartCount})`:''}</a>`).join('')}
      </div>
    </div>
  </header>`;
}

function renderHeader(active) {
  const el = document.getElementById('app-header');
  if (!el) return;
  el.innerHTML = buildHeaderHTML(active || 'home');
  bindHeaderProductSearch();
}

function updateBottomNavBadge() {
  const badge = document.querySelector('#mobile-bottom-nav .cart-badge');
  const count = getLocalCart().reduce((s, it) => s + Number(it.quantity || 0), 0);
  if (badge) { badge.textContent = count > 0 ? String(count) : ''; badge.style.display = count > 0 ? 'block' : 'none'; }
}

function renderBottomNav(active) {
  if (document.getElementById('mobile-bottom-nav')) return;
  const m = getLoggedMember();
  const cartCount = getLocalCart().reduce((s, it) => s + Number(it.quantity || 0), 0);
  const nav = document.createElement('nav');
  nav.id = 'mobile-bottom-nav';
  const items = [
    { key: 'home', href: 'index.html', label: '홈', icon: '<path d="M3 10.5L12 3l9 7.5"/><path d="M5 9.5V21h14V9.5"/>' },
    { key: 'products', href: 'products.html', label: '상품', icon: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 10h18"/>' },
    { key: 'wholesale', href: 'wholesale.html', label: '도매', icon: '<path d="M4 7h16v13H4z"/><path d="M8 7V5a4 4 0 018 0v2"/>' },
    { key: 'cart', href: 'cart.html', label: '장바구니', icon: '<circle cx="9" cy="20" r="1.5"/><circle cx="17" cy="20" r="1.5"/><path d="M3 4h2l2.4 11h10.2L20 7H7"/>', badge: true },
    { key: 'mypage', href: m && m.id ? 'mypage.html' : 'login.html', label: m && m.id ? '마이' : '로그인', icon: '<circle cx="12" cy="8" r="4"/><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6"/>' },
  ];
  nav.innerHTML = items.map(it => `<a class="bottom-nav-item ${active===it.key?'active':''}" href="${it.href}">
    <svg class="nav-icon" viewBox="0 0 24 24">${it.icon}</svg>
    <span>${it.label}</span>
    ${it.badge && cartCount > 0 ? `<span class="cart-badge">${cartCount}</span>` : ''}
  </a>`).join('');
  document.body.appendChild(nav);
}

function setupPageShell(active) {
  if (_isAdmin) return;
  const header = document.getElementById('app-header');
  let main = document.querySelector('.site-main-scroll');
  if (header && !main) {
    main = document.createElement('div');
    main.className = 'site-main-scroll';
    // 기존 body 자식 중 헤더/스크립트/하단네비 제외한 것을 main으로 이동
    const moveTargets = [];
    Array.from(document.body.children).forEach(ch => {
      if (ch === header) return;
      if (ch.tagName === 'SCRIPT' || ch.tagName === 'STYLE') return;
      if (ch.id === 'mobile-bottom-nav' || ch.id === 'floating-top-btn' || ch.id === 'product-scroll-btns') return;
      moveTargets.push(ch);
    });
    moveTargets.forEach(ch => main.appendChild(ch));
    const wrapper = document.createElement('div');
    wrapper.className = 'site-wrapper';
    header.parentNode.insertBefore(wrapper, header);
    wrapper.appendChild(header);
    wrapper.appendChild(main);
  }
  renderHeader(active);
  renderFooter();
  renderBottomNav(active);
  createScrollButtons();
  createFloatingTopButton();
}

window.addEventListener('DOMContentLoaded', () => {
  const activeMap = {
    'index':'home','login':'login','signup':'signup','cart':'cart','orders':'orders',
    'product':'product','mypage':'mypage','myorders':'myorders',
    'wholesale':'wholesale','vip':'vip','products':'products','products-band':'products-band'
  };
  setupPageShell(activeMap[_pathName] || 'home');
  applyPhoneAttrs();
});