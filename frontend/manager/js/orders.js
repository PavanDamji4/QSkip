// Manager order status management logic
document.addEventListener('DOMContentLoaded', () => {
  const user = requireAuth('MANAGER');
  if (!user) return;
  renderNavbar('MANAGER');

  const statusFilterEl = document.getElementById('order-status-filter');
  const refreshBtn = document.getElementById('refresh-manager-orders-btn');
  const loadingEl = document.getElementById('mgr-orders-loading');
  const emptyEl = document.getElementById('mgr-orders-empty');
  const contentEl = document.getElementById('mgr-orders-content');
  const tableBodyEl = document.getElementById('mgr-orders-table-body');
  const mobileListEl = document.getElementById('mgr-orders-mobile-list');

  // Counter-offer modal
  const coModal = document.getElementById('counter-offer-modal');
  const coForm = document.getElementById('counter-offer-form');
  const closeCoBtn = document.getElementById('close-co-modal-btn');
  const cancelCoBtn = document.getElementById('cancel-co-modal-btn');
  const coOrderMeta = document.getElementById('co-order-meta');
  const coCurrentSlot = document.getElementById('co-current-slot');
  const coSlotsList = document.getElementById('co-slots-list');
  const coSlotError = document.getElementById('co-slot-error');
  const coMessageInput = document.getElementById('co-message-input');
  const sendCoBtn = document.getElementById('send-co-btn');

  // Collect verification modal
  const collectModal = document.getElementById('collect-modal');
  const collectForm = document.getElementById('collect-form');
  const closeCollectBtn = document.getElementById('close-collect-modal-btn');
  const cancelCollectBtn = document.getElementById('cancel-collect-modal-btn');
  const collectOrderMeta = document.getElementById('collect-order-meta');
  const collectMockHint = document.getElementById('collect-mock-hint');
  const collectCodeInput = document.getElementById('collect-code-input');
  const collectCodeError = document.getElementById('collect-code-error');
  const confirmCollectBtn = document.getElementById('confirm-collect-btn');

  let orders = [];
  let activeCoOrder = null;
  let selectedCoSlotId = null;
  let activeCollectOrder = null;

  function formatItemsSummary(items) {
    return (items || [])
      .map((i) => `${escapeHtml(i.name)} ×${Number(i.quantity)}`)
      .join(', ');
  }

  function buildActionsHtml(order) {
    if (order.status === 'PLACED') {
      return `
        <div class="inline-flex flex-wrap items-center justify-end gap-1.5">
          <button type="button" class="btn btn-primary btn-sm" data-mgr-action="accept" data-id="${order.id}">Accept</button>
          <button type="button" class="btn btn-secondary btn-sm" data-mgr-action="counter-offer" data-id="${order.id}">Counter-offer</button>
          <button type="button" class="btn btn-outline btn-sm text-[#A33B33]" data-mgr-action="reject" data-id="${order.id}">Reject</button>
        </div>
      `;
    }
    if (order.status === 'PAID') {
      return `<button type="button" class="btn btn-secondary btn-sm" data-mgr-action="start-prep" data-id="${order.id}">Start Preparing</button>`;
    }
    if (order.status === 'PREPARING') {
      return `<button type="button" class="btn btn-primary btn-sm" data-mgr-action="mark-ready" data-id="${order.id}">Mark Ready</button>`;
    }
    if (order.status === 'READY') {
      return `<button type="button" class="btn btn-primary btn-sm" data-mgr-action="mark-collected" data-id="${order.id}">Mark Collected</button>`;
    }
    return `<span class="text-xs text-[#6B665E]">—</span>`;
  }

  function renderOrders() {
    if (orders.length === 0) {
      contentEl.classList.add('hidden');
      emptyEl.classList.remove('hidden');
      return;
    }

    emptyEl.classList.add('hidden');
    contentEl.classList.remove('hidden');

    tableBodyEl.innerHTML = orders
      .map((order) => {
        const idCol = order.token_number
          ? `<div class="font-semibold text-ink">Token #${order.token_number}</div><div class="text-[11px] text-[#6B665E]">Order #${order.id}</div>`
          : `<div class="font-semibold text-ink">Order #${order.id}</div><div class="text-[11px] text-[#6B665E]">No token yet</div>`;

        const slotText = `${formatTime12h(order.slot_start)} – ${formatTime12h(order.slot_end)}`;
        const loadUnits = Number(order.total_load || 0);
        const pickupCode = order.pickup_code && ['PAID', 'PREPARING', 'READY'].includes(order.status)
          ? `<div class="text-[11px] text-[#6B665E]">Pickup OTP: <span class="font-mono font-semibold text-ink">${escapeHtml(order.pickup_code)}</span></div>`
          : '';

        return `
          <tr>
            <td class="whitespace-nowrap">${idCol}${pickupCode}</td>
            <td class="whitespace-nowrap font-medium text-ink">${escapeHtml(order.student_name || 'Student')}</td>
            <td class="text-xs whitespace-nowrap">${slotText}</td>
            <td class="text-xs max-w-[240px]">${formatItemsSummary(order.items)}</td>
            <td class="text-xs whitespace-nowrap">${loadUnits} ${loadUnits === 1 ? 'unit' : 'units'}</td>
            <td class="font-semibold whitespace-nowrap">${formatINR(order.total_amount)}</td>
            <td>${statusBadge(order.status)}</td>
            <td class="text-right whitespace-nowrap">${buildActionsHtml(order)}</td>
          </tr>
        `;
      })
      .join('');

    mobileListEl.innerHTML = orders
      .map((order) => {
        const idLabel = order.token_number
          ? `Token #${order.token_number} (Order #${order.id})`
          : `Order #${order.id}`;
        const pickupCode = order.pickup_code && ['PAID', 'PREPARING', 'READY'].includes(order.status)
          ? `<div class="text-xs">Pickup OTP: <span class="font-mono font-semibold text-ink">${escapeHtml(order.pickup_code)}</span></div>`
          : '';

        return `
          <article class="card p-4 space-y-2.5">
            <div class="flex items-center justify-between gap-2">
              <span class="text-sm font-semibold text-ink">${idLabel}</span>
              ${statusBadge(order.status)}
            </div>
            <div class="text-xs text-[#6B665E]">
              <span class="font-medium text-ink">${escapeHtml(order.student_name || 'Student')}</span>
              &bull; ${formatTime12h(order.slot_start)} – ${formatTime12h(order.slot_end)}
            </div>
            <div class="text-xs text-ink">${formatItemsSummary(order.items)}</div>
            ${pickupCode}
            <div class="pt-2 border-t border-borderline flex items-center justify-between gap-2">
              <div class="text-xs">
                <span class="font-semibold text-ink">${formatINR(order.total_amount)}</span>
                <span class="text-[#6B665E] ml-1.5">(${Number(order.total_load || 0)} load)</span>
              </div>
              <div>${buildActionsHtml(order)}</div>
            </div>
          </article>
        `;
      })
      .join('');

    attachRowActionListeners();
  }

  async function openCounterOfferModal(order) {
    activeCoOrder = order;
    selectedCoSlotId = null;
    coSlotError.textContent = '';
    coMessageInput.value = '';
    coOrderMeta.textContent = `Order #${order.id} — ${order.student_name || 'Student'} (${Number(order.total_load || 1)} load units)`;
    coCurrentSlot.textContent = `Requested slot: ${formatTime12h(order.slot_start)} – ${formatTime12h(order.slot_end)}`;
    coSlotsList.innerHTML = '<div class="text-xs text-[#6B665E] col-span-2">Loading free slots...</div>';
    coModal.classList.remove('hidden');

    try {
      const freeSlots = await api.getNearestFreeSlots(order.slot_id, order.total_load || 1);
      if (!freeSlots || freeSlots.length === 0) {
        coSlotsList.innerHTML =
          '<div class="text-xs text-[#A33B33] col-span-2">No open slots with sufficient capacity found.</div>';
        sendCoBtn.disabled = true;
        return;
      }

      sendCoBtn.disabled = false;
      selectedCoSlotId = freeSlots[0].id;
      renderCoSlots(freeSlots);
    } catch (error) {
      coSlotsList.innerHTML = `<div class="text-xs text-[#A33B33] col-span-2">${escapeHtml(error.message)}</div>`;
    }
  }

  function renderCoSlots(freeSlots) {
    coSlotsList.innerHTML = freeSlots
      .map((slot) => {
        const remaining = Number(slot.max_load) - Number(slot.current_load);
        const isSelected = slot.id === selectedCoSlotId;
        return `
          <button
            type="button"
            class="slot-card ${isSelected ? 'selected' : ''}"
            data-co-slot="${slot.id}"
          >
            <div class="text-xs font-semibold text-ink">${formatTime12h(slot.start_time)} – ${formatTime12h(slot.end_time)}</div>
            <div class="text-[11px] text-[#5B7E3E]">${remaining} load units free</div>
          </button>
        `;
      })
      .join('');

    coSlotsList.querySelectorAll('[data-co-slot]').forEach((btn) => {
      btn.addEventListener('click', () => {
        selectedCoSlotId = Number(btn.getAttribute('data-co-slot'));
        coSlotError.textContent = '';
        renderCoSlots(freeSlots);
      });
    });
  }

  function closeCoModal() {
    activeCoOrder = null;
    coModal.classList.add('hidden');
  }

  function openCollectModal(order) {
    activeCollectOrder = order;
    collectOrderMeta.textContent = `Token #${order.token_number} (Order #${order.id}) — ${order.student_name || 'Student'}`;
    collectCodeInput.value = '';
    collectCodeInput.classList.remove('input-error');
    collectCodeError.textContent = '';

    if (typeof USE_MOCK !== 'undefined' && USE_MOCK && order.pickup_code) {
      collectMockHint.textContent = `Mock test hint: student's pickup code is ${order.pickup_code}`;
      collectMockHint.classList.remove('hidden');
    } else {
      collectMockHint.classList.add('hidden');
    }

    collectModal.classList.remove('hidden');
    window.setTimeout(() => collectCodeInput.focus(), 50);
  }

  function closeCollectModal() {
    activeCollectOrder = null;
    collectModal.classList.add('hidden');
  }

  function attachRowActionListeners() {
    document.querySelectorAll('[data-mgr-action]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const action = btn.getAttribute('data-mgr-action');
        const orderId = Number(btn.getAttribute('data-id'));
        const order = orders.find((o) => o.id === orderId);
        if (!order) return;

        if (action === 'counter-offer') {
          openCounterOfferModal(order);
          return;
        }
        if (action === 'mark-collected') {
          openCollectModal(order);
          return;
        }

        btn.disabled = true;
        try {
          if (action === 'accept') {
            await api.managerAcceptOrder(orderId);
            showToast(`Order #${orderId} accepted.`, 'success');
          } else if (action === 'reject') {
            await api.managerRejectOrder(orderId);
            showToast(`Order #${orderId} rejected.`, 'info');
          } else if (action === 'start-prep') {
            await api.managerUpdateOrderStatus(orderId, 'PREPARING');
            showToast(`Token #${order.token_number} is now PREPARING.`, 'success');
          } else if (action === 'mark-ready') {
            await api.managerUpdateOrderStatus(orderId, 'READY');
            showToast(`Token #${order.token_number} marked READY for pickup.`, 'success');
          }
          await loadOrders();
        } catch (error) {
          showToast(error.message || 'Action failed.', 'error');
          btn.disabled = false;
        }
      });
    });
  }

  async function loadOrders() {
    try {
      orders = await api.getManagerOrders(statusFilterEl.value);
      loadingEl.classList.add('hidden');
      renderOrders();
      await refreshNavbarUnreadCount();
    } catch (error) {
      loadingEl.classList.add('hidden');
      showToast(error.message || 'Failed to load orders.', 'error');
    }
  }

  coForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!activeCoOrder) return;
    if (!selectedCoSlotId) {
      coSlotError.textContent = 'Please select an alternate slot.';
      return;
    }

    sendCoBtn.disabled = true;
    sendCoBtn.textContent = 'Sending...';
    try {
      await api.managerCounterOfferOrder(
        activeCoOrder.id,
        selectedCoSlotId,
        coMessageInput.value.trim()
      );
      showToast(`Counter-offer sent for Order #${activeCoOrder.id}.`, 'success');
      closeCoModal();
      await loadOrders();
    } catch (error) {
      showToast(error.message || 'Could not send counter-offer.', 'error');
    } finally {
      sendCoBtn.disabled = false;
      sendCoBtn.textContent = 'Send Counter-Offer';
    }
  });

  collectForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!activeCollectOrder) return;

    const code = collectCodeInput.value.trim();
    if (!/^\d{4}$/.test(code)) {
      collectCodeInput.classList.add('input-error');
      collectCodeError.textContent = 'Please enter the 4-digit pickup code.';
      return;
    }

    confirmCollectBtn.disabled = true;
    confirmCollectBtn.textContent = 'Verifying...';

    try {
      await api.managerUpdateOrderStatus(activeCollectOrder.id, 'COLLECTED', code);
      showToast(`Token #${activeCollectOrder.token_number} marked COLLECTED.`, 'success');
      closeCollectModal();
      await loadOrders();
    } catch (error) {
      collectCodeInput.classList.add('input-error');
      collectCodeError.textContent = error.message || 'Invalid pickup code.';
      showToast(error.message || 'Pickup code mismatch.', 'error');
    } finally {
      confirmCollectBtn.disabled = false;
      confirmCollectBtn.textContent = 'Verify & Mark Collected';
    }
  });

  closeCoBtn.addEventListener('click', closeCoModal);
  cancelCoBtn.addEventListener('click', closeCoModal);
  coModal.addEventListener('click', (e) => {
    if (e.target === coModal) closeCoModal();
  });

  closeCollectBtn.addEventListener('click', closeCollectModal);
  cancelCollectBtn.addEventListener('click', closeCollectModal);
  collectModal.addEventListener('click', (e) => {
    if (e.target === collectModal) closeCollectModal();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      if (!coModal.classList.contains('hidden')) closeCoModal();
      if (!collectModal.classList.contains('hidden')) closeCollectModal();
    }
  });

  statusFilterEl.addEventListener('change', loadOrders);
  refreshBtn.addEventListener('click', loadOrders);

  loadOrders();
});
