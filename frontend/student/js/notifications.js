// Student notifications logic
document.addEventListener('DOMContentLoaded', () => {
  const user = requireAuth('STUDENT');
  if (!user) return;
  renderNavbar('STUDENT');

  const loadingEl = document.getElementById('notif-loading');
  const emptyEl = document.getElementById('notif-empty');
  const listEl = document.getElementById('notif-list');
  const markAllBtn = document.getElementById('mark-all-read-btn');

  let notifications = [];

  function renderNotifications(data) {
    notifications = data?.notifications || [];
    const unreadCount = Number(data?.unreadCount ?? notifications.filter((n) => !n.is_read).length);
    setNavbarUnreadCount(unreadCount);

    markAllBtn.disabled = unreadCount === 0;

    if (notifications.length === 0) {
      listEl.classList.add('hidden');
      emptyEl.classList.remove('hidden');
      return;
    }

    emptyEl.classList.add('hidden');
    listEl.classList.remove('hidden');

    listEl.innerHTML = notifications
      .map((notif) => {
        const unreadClass = notif.is_read
          ? 'bg-white border-borderline'
          : 'bg-[#FDF9F3] border-primary border-l-[3px]';

        const stateLabel = notif.is_read
          ? `<span class="text-[11px] text-[#6B665E]">Read</span>`
          : `<span class="badge badge-placed"><span class="status-dot"></span>Unread</span>`;

        const markBtn = !notif.is_read
          ? `<button type="button" class="btn btn-outline btn-sm" data-mark-read="${notif.id}">Mark read</button>`
          : '';

        return `
          <article class="card p-4 ${unreadClass} flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div class="space-y-1">
              <div class="flex flex-wrap items-center gap-2">
                ${stateLabel}
                <h2 class="text-sm font-semibold text-ink">${escapeHtml(notif.title)}</h2>
                <span class="text-xs text-[#6B665E]">&bull; ${escapeHtml(notif.created_at)}</span>
              </div>
              <p class="text-xs sm:text-sm text-[#6B665E]">${escapeHtml(notif.message)}</p>
            </div>

            ${markBtn ? `<div class="shrink-0">${markBtn}</div>` : ''}
          </article>
        `;
      })
      .join('');

    listEl.querySelectorAll('[data-mark-read]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const id = Number(btn.getAttribute('data-mark-read'));
        btn.disabled = true;
        try {
          const updated = await api.markNotificationRead(id);
          renderNotifications(updated);
        } catch (error) {
          showToast(error.message || 'Could not update notification.', 'error');
          btn.disabled = false;
        }
      });
    });
  }

  async function loadNotifications(silent = false) {
    try {
      const data = await api.getNotifications({ silent });
      loadingEl.classList.add('hidden');
      renderNotifications(data);
    } catch (error) {
      loadingEl.classList.add('hidden');
      if (!silent) {
        showToast(error.message || 'Unable to load notifications.', 'error');
      }
    }
  }

  markAllBtn.addEventListener('click', async () => {
    markAllBtn.disabled = true;
    try {
      const updated = await api.markAllNotificationsRead();
      renderNotifications(updated);
      showToast('All notifications marked as read.', 'success');
    } catch (error) {
      showToast(error.message || 'Failed to mark all read.', 'error');
      markAllBtn.disabled = false;
    }
  });

  loadNotifications();
  window.setInterval(() => loadNotifications(true), 5000);
});
