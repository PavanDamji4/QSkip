// Manager dashboard logic
document.addEventListener('DOMContentLoaded', () => {
  const user = requireAuth('MANAGER');
  if (!user) return;
  renderNavbar('MANAGER');

  const loadingEl = document.getElementById('dashboard-loading');
  const contentEl = document.getElementById('dashboard-content');
  const refreshBtn = document.getElementById('refresh-dashboard-btn');

  const statPending = document.getElementById('stat-pending');
  const statPreparing = document.getElementById('stat-preparing');
  const statReady = document.getElementById('stat-ready');
  const statCollected = document.getElementById('stat-collected');
  const statSales = document.getElementById('stat-sales');

  const slotWindowEl = document.getElementById('current-slot-window');
  const slotStatusEl = document.getElementById('current-slot-status');
  const slotUnitsEl = document.getElementById('current-slot-units');
  const slotBarEl = document.getElementById('current-slot-bar');
  const slotPctEl = document.getElementById('current-slot-pct');

  const upcomingEmptyEl = document.getElementById('upcoming-empty');
  const upcomingWrapEl = document.getElementById('upcoming-table-wrap');
  const upcomingBodyEl = document.getElementById('upcoming-table-body');

  function formatItemsSummary(items) {
    return (items || [])
      .map((i) => `${escapeHtml(i.name)} × ${Number(i.quantity)}`)
      .join(', ');
  }

  function renderSlotLoad(slot, isSimulatedClock, nowLabel) {
    if (!slot) {
      slotWindowEl.textContent = 'No slots configured for today.';
      slotUnitsEl.textContent = '0 / 0 units';
      slotBarEl.style.width = '0%';
      slotPctEl.textContent = '0% capacity utilized';
      slotStatusEl.innerHTML = '';
      return;
    }

    const used = Number(slot.current_load || 0);
    const cap = Math.max(1, Number(slot.max_load || 1));
    const pct = Math.min(100, Math.round((used / cap) * 100));

    const clockNote = isSimulatedClock ? ` (Demo clock: ${formatTime12h(nowLabel)})` : '';
    slotWindowEl.textContent = `${formatTime12h(slot.start_time)} – ${formatTime12h(slot.end_time)}${clockNote}`;
    slotUnitsEl.textContent = `${used} / ${cap} units`;
    slotBarEl.style.width = `${pct}%`;
    slotBarEl.className = 'progress-fill';
    if (pct >= 100 || slot.status === 'FULL') {
      slotBarEl.classList.add('full');
    } else if (pct >= 75) {
      slotBarEl.classList.add('high');
    } else {
      slotBarEl.classList.add('ok');
    }

    slotPctEl.textContent = `${pct}% capacity utilized`;

    const badgeMap = {
      OPEN: '<span class="badge badge-accepted"><span class="status-dot"></span>OPEN</span>',
      FULL: '<span class="badge badge-counter-offered"><span class="status-dot"></span>FULL</span>',
      CLOSED: '<span class="badge badge-rejected"><span class="status-dot"></span>CLOSED</span>',
    };
    slotStatusEl.innerHTML = badgeMap[slot.status] || '';
  }

  function renderDashboard(data) {
    const { stats, currentSlot, isSimulatedClock, nowLabel, upcomingOrders = [] } = data;

    statPending.textContent = String(stats.pending ?? 0);
    statPreparing.textContent = String(stats.preparing ?? 0);
    statReady.textContent = String(stats.ready ?? 0);
    statCollected.textContent = String(stats.collectedToday ?? 0);
    statSales.textContent = formatINR(stats.totalSalesToday ?? 0);

    renderSlotLoad(currentSlot, isSimulatedClock, nowLabel);

    if (upcomingOrders.length === 0) {
      upcomingWrapEl.classList.add('hidden');
      upcomingEmptyEl.classList.remove('hidden');
      return;
    }

    upcomingEmptyEl.classList.add('hidden');
    upcomingWrapEl.classList.remove('hidden');

    upcomingBodyEl.innerHTML = upcomingOrders
      .map((order) => {
        const tokenText = order.token_number
          ? `<span class="font-semibold text-ink">#${order.token_number}</span> <span class="text-xs text-[#6B665E]">(Order #${order.id})</span>`
          : `<span class="font-medium text-ink">Order #${order.id}</span>`;

        return `
          <tr>
            <td class="whitespace-nowrap">${tokenText}</td>
            <td class="whitespace-nowrap">${escapeHtml(order.student_name || 'Student')}</td>
            <td class="text-xs whitespace-nowrap">${formatTime12h(order.slot_start)} – ${formatTime12h(order.slot_end)}</td>
            <td class="text-xs max-w-[260px] truncate" title="${formatItemsSummary(order.items)}">${formatItemsSummary(order.items)}</td>
            <td class="font-semibold whitespace-nowrap">${formatINR(order.total_amount)}</td>
            <td>${statusBadge(order.status)}</td>
          </tr>
        `;
      })
      .join('');
  }

  async function loadDashboard() {
    try {
      const data = await api.getManagerDashboard();
      loadingEl.classList.add('hidden');
      contentEl.classList.remove('hidden');
      renderDashboard(data);
    } catch (error) {
      loadingEl.classList.add('hidden');
      showToast(error.message || 'Failed to load dashboard.', 'error');
    }
  }

  refreshBtn.addEventListener('click', loadDashboard);
  loadDashboard();
});
