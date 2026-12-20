// ============================================================
// auth.js — 로그인/세션/탭 전환
// ============================================================

const loginScreen = document.getElementById('login-screen');
const adminScreen = document.getElementById('admin-screen');
const loginForm   = document.getElementById('login-form');
const loginMsg    = document.getElementById('login-msg');

async function checkSession() {
  const { data: { session } } = await db.auth.getSession();
  if (session) showAdmin(); else showLogin();
}

function showLogin() {
  loginScreen.style.display = 'block';
  adminScreen.style.display = 'none';
  document.body.classList.add('login-mode');
}

function showAdmin() {
  loginScreen.style.display = 'none';
  // ⭐ flex 레이아웃 유지 (block으로 덮어쓰지 않음)
  adminScreen.style.display = 'flex';
  adminScreen.style.flexDirection = 'column';
  adminScreen.style.height = '100vh';
  adminScreen.style.overflow = 'hidden';

  document.body.classList.remove('login-mode');

  // body 스크롤 완전 차단 (혹시 모를 잔여 스크롤 방지)
  document.body.style.overflow = 'hidden';
  document.documentElement.style.overflow = 'hidden';

  // 상단 고정 요소 강제 유지
  const header = document.querySelector('.admin-header');
  const tabbar = document.querySelector('.admin-tabbar');
  if (header) { header.style.flexShrink = '0'; header.style.position = 'relative'; header.style.zIndex = '100'; }
  if (tabbar) { tabbar.style.flexShrink = '0'; tabbar.style.position = 'relative'; tabbar.style.zIndex = '99'; }

  // 콘텐츠 영역만 스크롤
  const layout = document.querySelector('.admin-layout');
  if (layout) {
    layout.style.flex = '1 1 auto';
    layout.style.minHeight = '0';
    layout.style.overflowY = 'auto';
    layout.style.overflowX = 'hidden';
  }

  loadAdminList();
  loadGlobalDetailImages();
  loadVisitorStats();
}

// ============ 탭 전환 ============
document.querySelectorAll('.admin-tabbar .nav-item').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.admin-tabbar .nav-item').forEach(b => b.classList.remove('active'));
    document.querySelectorAll('.admin-section').forEach(s => s.classList.remove('active'));
    btn.classList.add('active');
    document.getElementById('tab-' + btn.dataset.tab).classList.add('active');
    document.querySelector('.admin-layout').scrollTop = 0;

    const tab = btn.dataset.tab;
    if (tab === 'orders')   loadOrders();
    if (tab === 'members')  loadMembers();
    if (tab === 'coupons')  loadCouponsAndMembers();
    if (tab === 'notices')  { loadNoticeAdminList(); loadBoardAdminList(); }
    if (tab === 'settings' && !window.__settingsLoaded) {
      document.getElementById('settings-loading').style.display = 'block';
      document.getElementById('settings-content').style.display = 'none';
      Promise.all([
        loadLogo(), loadFooter(), loadBanner(), loadHeroBg(),
        loadShippingSetting(), loadSnsLinks(), loadPromoVideo(),
        loadSignupCouponSetting(), loadAccountSetting(),
        typeof loadAdsenseSettings === 'function' ? loadAdsenseSettings() : Promise.resolve()
      ]).finally(() => {
        document.getElementById('settings-loading').style.display = 'none';
        document.getElementById('settings-content').style.display = '';
        window.__settingsLoaded = true;
      });
    }
  });
});

// ============ 로그인 ============
loginForm.addEventListener('submit', async e => {
  e.preventDefault();
  loginMsg.textContent = '로그인 중...';
  loginMsg.className = 'msg';
  const { error } = await db.auth.signInWithPassword({
    email: loginForm.email.value.trim(),
    password: loginForm.password.value
  });
  if (error) {
    loginMsg.className = 'msg error';
    loginMsg.textContent = error.message;
  } else {
    loginMsg.textContent = '';
    showAdmin();
  }
});

document.getElementById('logout-btn').addEventListener('click', async () => {
  await db.auth.signOut();
  showLogin();
});