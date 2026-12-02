// Shared navbar, auth guard, toast notifications, and formatting helpers

const AUTH_TOKEN_KEY = 'canteen_token';
const AUTH_USER_KEY = 'canteen_user';
const CART_STORAGE_KEY = 'canteen_cart';
let navbarNotifPollTimer = null;

function normalizeRole(role) {
  return String(role || '').trim().toLowerCase();
}

function getCart() {
  try {
    const raw = localStorage.getItem(CART_STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveCart(items) {
  localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(Array.isArray(items) ? items : []));
}

function clearCart() {
  localStorage.removeItem(CART_STORAGE_KEY);
}

function getFrontendBasePath() {
  const path = window.location.pathname.replace(/\\/g, '/');
  if (path.includes('/student/') || path.includes('/manager/')) {
    return '../';
  }
  return './';
}

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function getCurrentUser() {
  try {
    const raw = localStorage.getItem(AUTH_USER_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function saveAuthSession(token, user) {
  localStorage.setItem(AUTH_TOKEN_KEY, token);
  localStorage.setItem(AUTH_USER_KEY, JSON.stringify(user));
}

function clearAuthSession() {
  localStorage.removeItem(AUTH_TOKEN_KEY);
  localStorage.removeItem(AUTH_USER_KEY);
}

async function logout() {
  if (typeof api !== 'undefined' && typeof USE_MOCK !== 'undefined' && !USE_MOCK) {
    try { await api.request('/auth/logout', { method: 'POST' }); } catch { /* Clear the local session even if the server is offline. */ }
  }
  clearAuthSession();
  const base = getFrontendBasePath();
  window.location.href = `${base}login.html`;
}

function requireAuth(role) {
  const token = localStorage.getItem(AUTH_TOKEN_KEY);
  const user = getCurrentUser();
  const base = getFrontendBasePath();

  if (!token || !user || !user.role) {
    clearAuthSession();
    window.location.replace(`${base}login.html`);
    return null;
  }

  const expectedRole = normalizeRole(role);
  const actualRole = normalizeRole(user.role);

  if (expectedRole && actualRole !== expectedRole) {
    const target =
      actualRole === 'manager'
        ? `${base}manager/dashboard.html`
        : `${base}student/menu.html`;
    window.location.replace(target);
    return null;
  }

  return user;
}

function setNavbarUnreadCount(count) {
  const safeCount = Math.max(0, Number(count) || 0);
  const user = getCurrentUser();
  if (user) {
    user.unreadNotifications = safeCount;
    localStorage.setItem(AUTH_USER_KEY, JSON.stringify(user));
  }

  const bellLink = document.querySelector('#navbar .notif-link');
  if (!bellLink) return;

  let badge = bellLink.querySelector('.notif-badge');
  if (safeCount > 0) {
    if (!badge) {
      badge = document.createElement('span');
      badge.className = 'notif-badge';
      bellLink.appendChild(badge);
    }
    badge.textContent = safeCount > 99 ? '99+' : String(safeCount);
  } else if (badge) {
    badge.remove();
  }
}

async function refreshNavbarUnreadCount() {
  if (typeof api === 'undefined') return;
  const user = getCurrentUser();
  const role = normalizeRole(user?.role);

  try {
    if (role === 'manager' && typeof api.getManagerOrders === 'function') {
      const placedOrders = await api.getManagerOrders('PLACED');
      if (Array.isArray(placedOrders)) {
        setNavbarUnreadCount(placedOrders.length);
      }
      return;
    }
    if (typeof api.getNotifications === 'function') {
      const data = await api.getNotifications({ silent: true });
      if (typeof data?.unreadCount === 'number') {
        setNavbarUnreadCount(data.unreadCount);
      }
    }
  } catch {
    // Keep last known unread count if background poll fails
  }
}

function renderNavbar(role) {
  const user = getCurrentUser();
  const base = getFrontendBasePath();
  const currentFile = window.location.pathname.split('/').pop() || '';
  const activeRole = normalizeRole(role || user?.role || 'student');

  const navConfig = {
    student: [
      { label: 'Menu', href: `${base}student/menu.html`, file: 'menu.html' },
      { label: 'My Cart', href: `${base}student/cart.html`, file: 'cart.html' },
      { label: 'My Orders', href: `${base}student/my-orders.html`, file: 'my-orders.html' },
      { label: 'Queue', href: `${base}student/queue.html`, file: 'queue.html' },
      { label: 'Notifications', href: `${base}student/notifications.html`, file: 'notifications.html' },
    ],
    manager: [
      { label: 'Dashboard', href: `${base}manager/dashboard.html`, file: 'dashboard.html' },
      { label: 'Orders', href: `${base}manager/orders.html`, file: 'orders.html' },
      { label: 'Manage Menu', href: `${base}manager/menu-manage.html`, file: 'menu-manage.html' },
      { label: 'Time Slots', href: `${base}manager/slots.html`, file: 'slots.html' },
      { label: 'Reports', href: `${base}manager/reports.html`, file: 'reports.html' },
    ],
  };

  const tabs = navConfig[activeRole] || navConfig.student;
  const homeHref =
    activeRole === 'manager'
      ? `${base}manager/dashboard.html`
      : `${base}student/menu.html`;
  const bellHref =
    activeRole === 'manager'
      ? `${base}manager/orders.html`
      : `${base}student/notifications.html`;
  const unreadCount = Number(user?.unreadNotifications || 0);
  const displayName = escapeHtml(user?.name || 'Guest');
  const roleLabel = activeRole === 'manager' ? 'Manager' : 'Student';

  const tabsHtml = tabs
    .map((tab) => {
      const isActive = currentFile === tab.file ? 'active' : '';
      return `<a href="${tab.href}" class="tab-item ${isActive}">${escapeHtml(tab.label)}</a>`;
    })
    .join('');

  const navbarHtml = `
    <div class="navbar">
      <div class="navbar-inner">
        <div class="navbar-top">
          <a href="${homeHref}" class="navbar-brand">
            <img src="${base}assets/qskip-logo.svg" alt="QSkip" class="qskip-logo" />
          </a>

          <div class="navbar-right">
            <div class="navbar-user">
              <span class="navbar-user-name-label">${roleLabel}:</span>
              <span class="navbar-user-name">${displayName}</span>
            </div>

            <a href="${bellHref}" class="notif-link" aria-label="Notifications" title="Notifications">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9"></path>
                <path d="M13.73 21a2 2 0 0 1-3.46 0"></path>
              </svg>
              ${unreadCount > 0 ? `<span class="notif-badge">${unreadCount > 99 ? '99+' : unreadCount}</span>` : ''}
            </a>

            <button type="button" id="navbar-logout-btn" class="btn btn-outline btn-sm">Logout</button>
          </div>
        </div>

        <nav class="tabs" aria-label="Primary Navigation">
          ${tabsHtml}
        </nav>
      </div>
    </div>
  `;

  let container = document.getElementById('navbar');
  if (!container) {
    container = document.createElement('header');
    container.id = 'navbar';
    document.body.prepend(container);
  }
  container.innerHTML = navbarHtml;

  const logoutBtn = document.getElementById('navbar-logout-btn');
  if (logoutBtn) {
    logoutBtn.addEventListener('click', logout);
  }

  if (activeRole === 'student' || activeRole === 'manager') {
    refreshNavbarUnreadCount();
    if (navbarNotifPollTimer) {
      window.clearInterval(navbarNotifPollTimer);
    }
    navbarNotifPollTimer = window.setInterval(refreshNavbarUnreadCount, 5000);
  }
}

function showToast(msg, type = 'info') {
  const allowedTypes = ['success', 'error', 'warning', 'info'];
  const safeType = allowedTypes.includes(type) ? type : 'info';

  let container = document.getElementById('toast-container');
  if (!container) {
    container = document.createElement('div');
    container.id = 'toast-container';
    container.className = 'toast-container';
    document.body.appendChild(container);
  }

  const toast = document.createElement('div');
  toast.className = `toast toast-${safeType}`;
  toast.setAttribute('role', 'status');

  const textSpan = document.createElement('span');
  textSpan.textContent = msg;

  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = 'toast-close';
  closeBtn.setAttribute('aria-label', 'Dismiss notification');
  closeBtn.textContent = '×';

  const removeToast = () => {
    if (toast.parentNode) {
      toast.parentNode.removeChild(toast);
    }
  };

  closeBtn.addEventListener('click', removeToast);
  toast.appendChild(textSpan);
  toast.appendChild(closeBtn);
  container.appendChild(toast);

  window.setTimeout(removeToast, 3600);
}

function formatTime12h(timeValue) {
  if (!timeValue) return '';

  const raw = String(timeValue).trim();
  const timeMatch = raw.match(/(\d{1,2}):(\d{2})(?::\d{2})?/);

  let hours;
  let minutes;

  if (timeMatch && !raw.includes('T')) {
    hours = parseInt(timeMatch[1], 10);
    minutes = parseInt(timeMatch[2], 10);
  } else {
    const parsed = new Date(raw);
    if (Number.isNaN(parsed.getTime())) return raw;
    hours = parsed.getHours();
    minutes = parsed.getMinutes();
  }

  if (Number.isNaN(hours) || Number.isNaN(minutes)) return raw;

  const period = hours >= 12 ? 'PM' : 'AM';
  const hour12 = hours % 12 || 12;
  const paddedMin = String(minutes).padStart(2, '0');
  return `${hour12}:${paddedMin} ${period}`;
}

function formatINR(amount) {
  const num = Number(amount);
  if (Number.isNaN(num)) return '₹0';

  const isWhole = Math.abs(num - Math.round(num)) < 1e-9;
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: isWhole ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(num);
}

function statusBadge(status) {
  const normalized = String(status || '').trim().toUpperCase();
  const statusMap = {
    PLACED: { className: 'badge-placed', label: 'PLACED' },
    COUNTER_OFFERED: { className: 'badge-counter-offered', label: 'COUNTER OFFERED' },
    ACCEPTED: { className: 'badge-accepted', label: 'ACCEPTED' },
    PAID: { className: 'badge-paid', label: 'PAID' },
    PREPARING: { className: 'badge-preparing', label: 'PREPARING' },
    READY: { className: 'badge-ready', label: 'READY' },
    COLLECTED: { className: 'badge-collected', label: 'COLLECTED' },
    REJECTED: { className: 'badge-rejected', label: 'REJECTED' },
    CANCELLED: { className: 'badge-cancelled', label: 'CANCELLED' },
    NO_SHOW: { className: 'badge-no-show', label: 'NO SHOW' },
  };

  const entry = statusMap[normalized] || {
    className: 'badge-collected',
    label: normalized || 'UNKNOWN',
  };

  return `<span class="badge ${entry.className}"><span class="status-dot"></span>${escapeHtml(entry.label)}</span>`;
}
