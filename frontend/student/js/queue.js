// Student live queue polling and display logic
document.addEventListener('DOMContentLoaded', () => {
  const user = requireAuth('STUDENT');
  if (!user) return;
  renderNavbar('STUDENT');

  const loadingEl = document.getElementById('queue-loading');
  const emptyEl = document.getElementById('queue-empty');
  const contentEl = document.getElementById('queue-content');
  const switcherEl = document.getElementById('queue-order-switcher');
  const slotHeadingEl = document.getElementById('queue-slot-heading');
  const summaryEl = document.getElementById('queue-highlight-summary');
  const yourStatusEl = document.getElementById('queue-your-status');
  const pickupCodeEl = document.getElementById('queue-pickup-code');
  const tableBodyEl = document.getElementById('queue-table-body');
  const refreshBtn = document.getElementById('refresh-queue-btn');

  const params = new URLSearchParams(window.location.search);
  let selectedOrderId = params.get('orderId') ? Number(params.get('orderId')) : null;
  let isFetching = false;

  function renderQueue(data) {
    const { activeOrders = [], currentQueue } = data || {};
    if (!currentQueue) {
      contentEl.classList.add('hidden');
      emptyEl.classList.remove('hidden');
      return;
    }

    emptyEl.classList.add('hidden');
    contentEl.classList.remove('hidden');
    selectedOrderId = currentQueue.order_id;

    if (activeOrders.length > 1) {
      switcherEl.classList.remove('hidden');
      switcherEl.innerHTML = activeOrders
        .map((ao) => {
          const isActive = ao.id === currentQueue.order_id ? 'active' : '';
          return `
            <button type="button" class="chip ${isActive}" data-switch-order="${ao.id}">
              Token #${ao.token_number} (${formatTime12h(ao.slot_start)})
            </button>
          `;
        })
        .join('');

      switcherEl.querySelectorAll('[data-switch-order]').forEach((btn) => {
        btn.addEventListener('click', () => {
          selectedOrderId = Number(btn.getAttribute('data-switch-order'));
          loadQueue();
        });
      });
    } else {
      switcherEl.classList.add('hidden');
    }

    slotHeadingEl.textContent = `Pickup window: ${formatTime12h(currentQueue.slot_start)} - ${formatTime12h(currentQueue.slot_end)}`;
    summaryEl.textContent = `Your token: #${currentQueue.your_token} | Orders ahead: ${currentQueue.orders_ahead} | Expected ready during this pickup window`;
    yourStatusEl.innerHTML = statusBadge(currentQueue.your_status);
    pickupCodeEl.textContent = currentQueue.pickup_code || '—';

    tableBodyEl.innerHTML = (currentQueue.tokens || [])
      .map((entry) => {
        const rowClass = entry.is_mine ? 'bg-[#FDF5EC]' : '';
        const remark = entry.is_mine
          ? `<span class="badge badge-placed">Your Order</span>`
          : `<span class="text-xs text-[#6B665E]">In slot queue</span>`;

        return `
          <tr class="${rowClass}">
            <td class="font-semibold text-ink">#${escapeHtml(entry.token_number)}</td>
            <td>${statusBadge(entry.status)}</td>
            <td class="text-right">${remark}</td>
          </tr>
        `;
      })
      .join('');
  }

  async function loadQueue() {
    if (isFetching) return;
    isFetching = true;
    try {
      const data = await api.getQueue(selectedOrderId);
      loadingEl.classList.add('hidden');
      renderQueue(data);
    } catch (error) {
      loadingEl.classList.add('hidden');
      showToast(error.message || 'Unable to load queue.', 'error');
    } finally {
      isFetching = false;
    }
  }

  refreshBtn.addEventListener('click', loadQueue);

  loadQueue();
  window.setInterval(loadQueue, 5000);
});
