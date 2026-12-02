// Student orders tracking logic
document.addEventListener('DOMContentLoaded', () => {
  const user = requireAuth('STUDENT');
  if (!user) return;
  renderNavbar('STUDENT');

  const loadingEl = document.getElementById('orders-loading');
  const emptyEl = document.getElementById('orders-empty');
  const counterSectionEl = document.getElementById('counter-offers-section');
  const ordersContentEl = document.getElementById('orders-content');
  const tableBodyEl = document.getElementById('orders-table-body');
  const mobileListEl = document.getElementById('orders-mobile-list');
  const refreshBtn = document.getElementById('refresh-orders-btn');

  // Payment modal elements
  const payModal = document.getElementById('payment-modal');
  const closePayModalBtn = document.getElementById('close-pay-modal-btn');
  const cancelPayModalBtn = document.getElementById('cancel-pay-modal-btn');
  const confirmPayBtn = document.getElementById('confirm-pay-btn');
  const payOrderLabel = document.getElementById('pay-order-label');
  const paySlotLabel = document.getElementById('pay-slot-label');
  const payAmountLabel = document.getElementById('pay-amount-label');

  let orders = [];
  let activePayOrderId = null;
  let countdownInterval = null;
  let expiryRefreshTimer = null;

  const POST_PAID_STATUSES = ['PAID', 'PREPARING', 'READY', 'COLLECTED'];

  function formatCountdown(msRemaining) {
    const totalSeconds = Math.max(0, Math.floor(msRemaining / 1000));
    const mins = String(Math.floor(totalSeconds / 60)).padStart(2, '0');
    const secs = String(totalSeconds % 60).padStart(2, '0');
    return `${mins}:${secs}`;
  }

  function updateCountdowns() {
    const countdownEls = document.querySelectorAll('[data-countdown-order]');
    countdownEls.forEach((el) => {
      const orderId = Number(el.getAttribute('data-countdown-order'));
      const order = orders.find((o) => o.id === orderId);
      if (!order || !order.counter_offer_expires_at) return;

      const remaining = order.counter_offer_expires_at - Date.now();
      if (remaining <= 0) {
        el.textContent = 'Expired — cancelling';
        document
          .querySelectorAll(`[data-counter-accept="${orderId}"], [data-counter-decline="${orderId}"]`)
          .forEach((btn) => {
            btn.disabled = true;
          });
        if (!expiryRefreshTimer) {
          expiryRefreshTimer = window.setTimeout(() => {
            expiryRefreshTimer = null;
            loadOrders();
          }, 5500);
        }
      } else {
        el.textContent = formatCountdown(remaining);
      }
    });
  }

  function openPayModal(order) {
    activePayOrderId = order.id;
    payOrderLabel.textContent = `Order #${order.id}`;
    paySlotLabel.textContent = `Pickup: ${formatTime12h(order.slot_start)} - ${formatTime12h(order.slot_end)}`;
    payAmountLabel.textContent = formatINR(order.total_amount);

    const defaultRadio = payModal.querySelector('input[name="paymentMethod"][value="UPI"]');
    if (defaultRadio) defaultRadio.checked = true;

    confirmPayBtn.disabled = false;
    confirmPayBtn.textContent = 'Confirm Payment';
    payModal.classList.remove('hidden');
  }

  function closePayModal() {
    activePayOrderId = null;
    payModal.classList.add('hidden');
  }

  function buildTokenColumn(order) {
    if (!POST_PAID_STATUSES.includes(order.status)) {
      return `<span class="text-xs text-[#6B665E]">Assigned after payment</span>`;
    }
    return `
      <div class="space-y-0.5">
        <div class="text-xs font-semibold text-ink">Token #${escapeHtml(order.token_number)}</div>
        <div class="text-xs text-[#6B665E]">Code: <span class="font-mono font-semibold text-ink">${escapeHtml(order.pickup_code)}</span></div>
      </div>
    `;
  }

  function buildActionButtons(order) {
    if (order.status === 'ACCEPTED') {
      return `<button type="button" class="btn btn-primary btn-sm" data-action="pay" data-id="${order.id}">Pay Now</button>`;
    }
    if (order.status === 'COUNTER_OFFERED') {
      return `
        <div class="inline-flex items-center gap-1.5">
          <button type="button" class="btn btn-primary btn-sm" data-action="accept-offer" data-counter-accept="${order.id}" data-id="${order.id}">Accept</button>
          <button type="button" class="btn btn-outline btn-sm" data-action="decline-offer" data-counter-decline="${order.id}" data-id="${order.id}" ${order.counter_offer_expires_at <= Date.now() ? 'disabled' : ''}>Decline</button>
        </div>
      `;
    }
    if (order.status === 'PLACED') {
      return `<button type="button" class="btn btn-outline btn-sm text-[#A33B33]" data-action="cancel" data-id="${order.id}">Cancel</button>`;
    }
    if (['PAID', 'PREPARING', 'READY'].includes(order.status)) {
      return `<a href="queue.html?orderId=${order.id}" class="btn btn-outline btn-sm">View Queue</a>`;
    }
    return `<span class="text-xs text-[#6B665E]">—</span>`;
  }

  function renderCounterOffers() {
    const offers = orders.filter((o) => o.status === 'COUNTER_OFFERED');
    if (offers.length === 0) {
      counterSectionEl.classList.add('hidden');
      counterSectionEl.innerHTML = '';
      return;
    }

    counterSectionEl.classList.remove('hidden');
    counterSectionEl.innerHTML = offers
      .map((order) => {
        const remaining = (order.counter_offer_expires_at || Date.now()) - Date.now();
        const expired = remaining <= 0;
        const newSlotText = `${formatTime12h(order.offered_slot_start)} - ${formatTime12h(order.offered_slot_end)}`;
        const oldSlotText = `${formatTime12h(order.slot_start)} - ${formatTime12h(order.slot_end)}`;

        return `
          <div class="card border-primary bg-[#FDF7EE] p-4">
            <div class="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
              <div class="space-y-1.5">
                <div class="flex flex-wrap items-center gap-2">
                  ${statusBadge('COUNTER_OFFERED')}
                  <span class="text-sm font-semibold text-ink">Order #${order.id} &mdash; Alternate Slot Offered</span>
                </div>
                <p class="text-xs text-ink">${escapeHtml(order.manager_message || 'Manager suggested an alternate pickup window.')}</p>
                <div class="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#6B665E]">
                  <span>Requested: <span class="line-through">${oldSlotText}</span></span>
                  <span class="font-semibold text-ink">New slot: ${newSlotText}</span>
                  <span class="offer-countdown">Expires in <strong data-countdown-order="${order.id}">${expired ? 'Expired — cancelling' : formatCountdown(remaining)}</strong></span>
                </div>
              </div>

              <div class="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  class="btn btn-primary btn-sm"
                  data-action="accept-offer"
                  data-counter-accept="${order.id}"
                  data-id="${order.id}"
                  ${expired ? 'disabled' : ''}
                >
                  Accept Slot
                </button>
                <button
                  type="button"
                  class="btn btn-outline btn-sm"
                  data-action="decline-offer"
                  data-counter-decline="${order.id}"
                  data-id="${order.id}"
                  ${expired ? 'disabled' : ''}
                >
                  Decline
                </button>
              </div>
            </div>
          </div>
        `;
      })
      .join('');
  }

  function renderOrders() {
    if (orders.length === 0) {
      counterSectionEl.classList.add('hidden');
      ordersContentEl.classList.add('hidden');
      emptyEl.classList.remove('hidden');
      return;
    }

    emptyEl.classList.add('hidden');
    ordersContentEl.classList.remove('hidden');

    renderCounterOffers();

    tableBodyEl.innerHTML = orders
      .map((order) => {
        const itemsText = (order.items || [])
          .map((i) => `${escapeHtml(i.name)} × ${Number(i.quantity)}`)
          .join('<br />');
        const slotText = `${formatTime12h(order.slot_start)} - ${formatTime12h(order.slot_end)}`;
        const countdownNote =
          order.status === 'COUNTER_OFFERED'
            ? `<div class="offer-countdown mt-1">Offer expires in <strong data-countdown-order="${order.id}">${formatCountdown((order.counter_offer_expires_at || Date.now()) - Date.now())}</strong></div>`
            : '';

        return `
          <tr>
            <td class="font-semibold text-ink whitespace-nowrap">#${order.id}</td>
            <td class="text-xs leading-relaxed">${itemsText}</td>
            <td class="text-xs whitespace-nowrap">
              <div>${slotText}</div>
              ${order.status === 'COUNTER_OFFERED' ? `<div class="text-[11px] font-medium text-ink mt-0.5">Offered: ${formatTime12h(order.offered_slot_start)} - ${formatTime12h(order.offered_slot_end)}</div>` : ''}
            </td>
            <td class="font-semibold whitespace-nowrap">${formatINR(order.total_amount)}</td>
            <td>
              ${statusBadge(order.status)}
              ${countdownNote}
            </td>
            <td>${buildTokenColumn(order)}</td>
            <td class="text-right whitespace-nowrap">${buildActionButtons(order)}</td>
          </tr>
        `;
      })
      .join('');

    mobileListEl.innerHTML = orders
      .map((order) => {
        const itemsHtml = (order.items || [])
          .map((i) => `<li>${escapeHtml(i.name)} &times; ${Number(i.quantity)}</li>`)
          .join('');
        const slotText = `${formatTime12h(order.slot_start)} - ${formatTime12h(order.slot_end)}`;

        return `
          <article class="card p-4 space-y-3">
            <div class="flex items-center justify-between gap-2">
              <span class="text-sm font-semibold text-ink">Order #${order.id}</span>
              ${statusBadge(order.status)}
            </div>

            <ul class="text-xs text-[#6B665E] space-y-0.5">${itemsHtml}</ul>

            <div class="grid grid-cols-2 gap-2 pt-2 border-t border-borderline text-xs">
              <div>
                <div class="text-[#6B665E]">Pickup Slot</div>
                <div class="font-medium text-ink">${slotText}</div>
              </div>
              <div>
                <div class="text-[#6B665E]">Total</div>
                <div class="font-semibold text-ink">${formatINR(order.total_amount)}</div>
              </div>
            </div>

            <div class="pt-2 border-t border-borderline flex items-center justify-between gap-2">
              <div>${buildTokenColumn(order)}</div>
              <div>${buildActionButtons(order)}</div>
            </div>
          </article>
        `;
      })
      .join('');

    attachActionHandlers();
    if (countdownInterval) window.clearInterval(countdownInterval);
    if (orders.some((o) => o.status === 'COUNTER_OFFERED')) {
      updateCountdowns();
      countdownInterval = window.setInterval(updateCountdowns, 1000);
    }
  }

  function attachActionHandlers() {
    document.querySelectorAll('[data-action]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const action = btn.getAttribute('data-action');
        const orderId = Number(btn.getAttribute('data-id'));
        const order = orders.find((o) => o.id === orderId);
        if (!order) return;

        if (action === 'pay') {
          openPayModal(order);
          return;
        }

        if (action === 'accept-offer') {
          btn.disabled = true;
          try {
            await api.respondCounterOffer(orderId, true);
            showToast(`Counter-offer accepted for Order #${orderId}. Please complete payment.`, 'success');
            await loadOrders();
          } catch (error) {
            showToast(error.message || 'Unable to accept counter-offer.', 'error');
            btn.disabled = false;
          }
          return;
        }

        if (action === 'decline-offer') {
          btn.disabled = true;
          try {
            await api.respondCounterOffer(orderId, false);
            showToast(`Order #${orderId} declined and cancelled.`, 'info');
            await loadOrders();
          } catch (error) {
            showToast(error.message || 'Unable to decline counter-offer.', 'error');
            btn.disabled = false;
          }
          return;
        }

        if (action === 'cancel') {
          btn.disabled = true;
          try {
            await api.cancelOrder(orderId);
            showToast(`Order #${orderId} cancelled.`, 'info');
            await loadOrders();
          } catch (error) {
            showToast(error.message || 'Could not cancel order.', 'error');
            btn.disabled = false;
          }
        }
      });
    });
  }

  async function loadOrders() {
    try {
      orders = await api.getOrders();
      loadingEl.classList.add('hidden');
      renderOrders();
      await refreshNavbarUnreadCount();
    } catch (error) {
      loadingEl.classList.add('hidden');
      showToast(error.message || 'Failed to load orders.', 'error');
    }
  }

  closePayModalBtn.addEventListener('click', closePayModal);
  cancelPayModalBtn.addEventListener('click', closePayModal);
  payModal.addEventListener('click', (e) => {
    if (e.target === payModal) closePayModal();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !payModal.classList.contains('hidden')) {
      closePayModal();
    }
  });

  confirmPayBtn.addEventListener('click', async () => {
    if (!activePayOrderId) return;
    const selectedMethod =
      payModal.querySelector('input[name="paymentMethod"]:checked')?.value || 'UPI';

    confirmPayBtn.disabled = true;
    confirmPayBtn.textContent = 'Processing...';

    try {
      const updated = await api.payOrder(activePayOrderId, selectedMethod);
      closePayModal();
      showToast(`Paid! Token #${updated.token_number} | Code ${updated.pickup_code}`, 'success');
      await loadOrders();
    } catch (error) {
      showToast(error.message || 'Payment failed.', 'error');
      confirmPayBtn.disabled = false;
      confirmPayBtn.textContent = 'Confirm Payment';
    }
  });

  refreshBtn.addEventListener('click', () => {
    loadOrders();
  });

  loadOrders();
});
