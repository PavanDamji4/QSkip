// Student cart and pre-order submission logic
document.addEventListener('DOMContentLoaded', async () => {
  const user = requireAuth('STUDENT');
  if (!user) return;
  renderNavbar('STUDENT');

  const loadingEl = document.getElementById('cart-loading');
  const emptyEl = document.getElementById('cart-empty');
  const contentEl = document.getElementById('cart-content');
  const itemsListEl = document.getElementById('cart-items-list');
  const clearCartBtn = document.getElementById('clear-cart-btn');
  const prepTimeEl = document.getElementById('cart-prep-time');
  const loadUnitsEl = document.getElementById('cart-load-units');
  const totalAmountEl = document.getElementById('cart-total-amount');
  const slotGridEl = document.getElementById('slot-grid');
  const slotDateEl = document.getElementById('slot-date');
  const slotClockNoteEl = document.getElementById('slot-clock-note');
  const selectedSlotLabelEl = document.getElementById('selected-slot-label');
  const placeOrderBtn = document.getElementById('place-order-btn');

  let slotsData = [];
  let nowMinutes = 0;
  let isSimulatedClock = false;
  let selectedSlotId = null;
  slotDateEl.value = api.getTodayISO();
  slotDateEl.min = api.getTodayISO();

  function parseHHMM(hhmm) {
    const [h, m] = String(hhmm || '00:00').split(':').map((n) => parseInt(n, 10));
    return (h || 0) * 60 + (m || 0);
  }

  function getCartStats(cart) {
    const totalAmount = cart.reduce((sum, i) => sum + Number(i.price || 0) * Number(i.quantity || 0), 0);
    const totalLoad = cart.reduce((sum, i) => sum + Number(i.load_units || 1) * Number(i.quantity || 0), 0);
    const maxPrep = cart.reduce((max, i) => Math.max(max, Number(i.prep_minutes || 0)), 0);
    return { totalAmount, totalLoad, maxPrep };
  }

  function evaluateSlot(slot, cartLoad) {
    const startMins = parseHHMM(slot.start_time);
    const remaining = Math.max(0, Number(slot.max_load) - Number(slot.current_load));

    if (slot.status === 'FULL' || remaining <= 0) {
      return { disabled: true, reason: 'Full', remaining };
    }
    if (slot.status === 'CLOSED') {
      return { disabled: true, reason: 'Closed', remaining };
    }
    const isPickupToday = slotDateEl.value === api.getTodayISO();
    if (isPickupToday && startMins < nowMinutes) {
      return { disabled: true, reason: 'Passed', remaining };
    }
    if (isPickupToday && startMins - nowMinutes < 10) {
      return { disabled: true, reason: 'Starts <10m', remaining };
    }
    if (cartLoad > remaining) {
      return { disabled: true, reason: 'Low cap', remaining };
    }
    return { disabled: false, reason: `${remaining} left`, remaining };
  }

  function renderCart() {
    const cart = getCart();
    if (cart.length === 0) {
      contentEl.classList.add('hidden');
      emptyEl.classList.remove('hidden');
      return;
    }

    emptyEl.classList.add('hidden');
    contentEl.classList.remove('hidden');

    const { totalAmount, totalLoad, maxPrep } = getCartStats(cart);
    prepTimeEl.textContent = `${maxPrep} min`;
    loadUnitsEl.textContent = `${totalLoad} ${totalLoad === 1 ? 'unit' : 'units'}`;
    totalAmountEl.textContent = formatINR(totalAmount);

    itemsListEl.innerHTML = cart
      .map((item) => {
        const lineTotal = Number(item.price) * Number(item.quantity);
        const lineLoad = Number(item.load_units || 1) * Number(item.quantity);
        return `
          <div class="p-4 flex items-center justify-between gap-3">
            <div class="min-w-0">
              <div class="text-sm font-medium text-ink truncate">${escapeHtml(item.name)}</div>
              <div class="text-xs text-[#6B665E] mt-0.5">
                ${formatINR(item.price)} each &bull; Load: ${lineLoad} ${lineLoad === 1 ? 'unit' : 'units'}
              </div>
              <button
                type="button"
                class="text-xs text-[#A33B33] hover:underline mt-1"
                data-remove-id="${item.itemId}"
              >
                Remove
              </button>
            </div>

            <div class="flex flex-col items-end gap-1.5 shrink-0">
              <div class="stepper">
                <button type="button" class="stepper-btn" data-qty-delta="-1" data-item-id="${item.itemId}" aria-label="Decrease quantity">-</button>
                <span class="stepper-value">${item.quantity}</span>
                <button type="button" class="stepper-btn" data-qty-delta="1" data-item-id="${item.itemId}" aria-label="Increase quantity">+</button>
              </div>
              <span class="text-xs font-semibold text-ink">${formatINR(lineTotal)}</span>
            </div>
          </div>
        `;
      })
      .join('');

    itemsListEl.querySelectorAll('[data-qty-delta]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = Number(btn.getAttribute('data-item-id'));
        const delta = Number(btn.getAttribute('data-qty-delta'));
        const current = getCart();
        const idx = current.findIndex((c) => Number(c.itemId) === id);
        if (idx === -1) return;
        const nextQty = current[idx].quantity + delta;
        if (nextQty <= 0) {
          current.splice(idx, 1);
        } else {
          current[idx].quantity = nextQty;
        }
        saveCart(current);
        renderCart();
        renderSlots();
      });
    });

    itemsListEl.querySelectorAll('[data-remove-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = Number(btn.getAttribute('data-remove-id'));
        const current = getCart().filter((c) => Number(c.itemId) !== id);
        saveCart(current);
        renderCart();
        renderSlots();
      });
    });
  }

  function renderSlots() {
    const cart = getCart();
    if (cart.length === 0) return;

    if (slotsData.length === 0) {
      slotGridEl.innerHTML = '<p class="col-span-full py-4 text-sm text-[#6B665E]">No pickup slots are set for this date. Try another date or ask the manager to open slots.</p>';
      selectedSlotId = null;
      selectedSlotLabelEl.textContent = 'No slots for this date';
      placeOrderBtn.disabled = true;
      slotClockNoteEl.textContent = `Pickup date: ${slotDateEl.value}`;
      return;
    }

    const { totalLoad } = getCartStats(cart);
    const evaluated = slotsData.map((slot) => ({
      slot,
      meta: evaluateSlot(slot, totalLoad),
    }));

    const fastestEntry = evaluated.find((entry) => !entry.meta.disabled);
    const fastestId = fastestEntry ? fastestEntry.slot.id : null;

    if (selectedSlotId) {
      const selectedStillValid = evaluated.some(
        (e) => e.slot.id === selectedSlotId && !e.meta.disabled
      );
      if (!selectedStillValid) {
        selectedSlotId = null;
      }
    }

    if (!selectedSlotId && fastestId) {
      selectedSlotId = fastestId;
    }

    const refHHMM = `${String(Math.floor(nowMinutes / 60)).padStart(2, '0')}:${String(nowMinutes % 60).padStart(2, '0')}`;
    const isPickupToday = slotDateEl.value === api.getTodayISO();
    slotClockNoteEl.textContent = isSimulatedClock
      ? `Demo clock: ${formatTime12h(refHHMM)} (simulated canteen hours for testing)`
      : isPickupToday
        ? `Current time: ${formatTime12h(refHHMM)} — slots starting under 10 mins are disabled`
        : `Pickup on ${new Date(`${slotDateEl.value}T12:00:00`).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })}`;

    slotGridEl.innerHTML = evaluated
      .map(({ slot, meta }) => {
        const isFastest = slot.id === fastestId;
        const isSelected = slot.id === selectedSlotId && !meta.disabled;
        const classes = [
          'slot-card',
          isFastest ? 'fastest' : '',
          isSelected ? 'selected' : '',
        ]
          .filter(Boolean)
          .join(' ');

        const topTag = isFastest
          ? `<span class="text-[10px] font-semibold uppercase tracking-wide px-1.5 py-0.5 bg-highlight text-ink rounded-[2px]">Fastest</span>`
          : '';

        const statusText = meta.disabled
          ? `<span class="text-[11px] font-medium ${meta.reason === 'Full' ? 'text-[#A33B33]' : 'text-[#6B665E]'}">${escapeHtml(meta.reason)}</span>`
          : `<span class="text-[11px] text-[#5B7E3E] font-medium">${escapeHtml(meta.reason)}</span>`;

        return `
          <button
            type="button"
            class="${classes}"
            data-slot-id="${slot.id}"
            ${meta.disabled ? 'disabled' : ''}
          >
            <div class="flex items-start justify-between gap-1 w-full">
              <span class="text-xs font-semibold text-ink">${formatTime12h(slot.start_time)}</span>
              ${topTag}
            </div>
            <div class="flex items-center justify-between gap-1 w-full">
              <span class="text-[11px] text-[#6B665E]">to ${formatTime12h(slot.end_time)}</span>
              ${statusText}
            </div>
          </button>
        `;
      })
      .join('');

    slotGridEl.querySelectorAll('[data-slot-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        selectedSlotId = Number(btn.getAttribute('data-slot-id'));
        renderSlots();
      });
    });

    const activeSlot = slotsData.find((s) => s.id === selectedSlotId);
    if (activeSlot) {
      const dateLabel = new Date(`${activeSlot.date || slotDateEl.value}T12:00:00`).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
      selectedSlotLabelEl.textContent = `${dateLabel}, ${formatTime12h(activeSlot.start_time)} - ${formatTime12h(activeSlot.end_time)}`;
      placeOrderBtn.disabled = false;
    } else {
      selectedSlotLabelEl.textContent = 'No eligible slot available';
      placeOrderBtn.disabled = true;
    }
  }

  clearCartBtn.addEventListener('click', () => {
    clearCart();
    renderCart();
    showToast('Cart cleared.', 'info');
  });

  slotDateEl.addEventListener('change', loadSlotsForSelectedDate);

  async function loadSlotsForSelectedDate() {
    selectedSlotId = null;
    slotGridEl.innerHTML = '<p class="col-span-full py-4 text-sm text-[#6B665E]">Loading available slots…</p>';
    try {
      const slotResp = await api.getSlots(slotDateEl.value);
      slotsData = slotResp.slots || [];
      nowMinutes = slotResp.nowMinutes ?? 0;
      isSimulatedClock = Boolean(slotResp.isSimulatedClock);
      renderSlots();
    } catch (error) {
      slotsData = [];
      slotGridEl.innerHTML = `<p class="col-span-full py-4 text-sm text-[#A33B33]">${escapeHtml(error.message || 'Could not load slots.')}</p>`;
      selectedSlotLabelEl.textContent = 'Slots unavailable';
      placeOrderBtn.disabled = true;
    }
  }

  placeOrderBtn.addEventListener('click', async () => {
    const cart = getCart();
    if (cart.length === 0 || !selectedSlotId) return;

    placeOrderBtn.disabled = true;
    placeOrderBtn.textContent = 'Placing Order...';

    try {
      const order = await api.placeOrder({
        slotId: selectedSlotId,
        items: cart.map((i) => ({
          itemId: i.itemId,
          name: i.name,
          quantity: i.quantity,
        })),
      });

      clearCart();
      await refreshNavbarUnreadCount();
      showToast(`Order #${order.id} placed! Awaiting manager confirmation.`, 'success');
      window.setTimeout(() => {
        window.location.href = 'my-orders.html';
      }, 450);
    } catch (error) {
      showToast(error.message || 'Could not place order.', 'error');
      placeOrderBtn.disabled = false;
      placeOrderBtn.textContent = 'Place Order';
    }
  });

  try {
    const slotResp = await api.getSlots(slotDateEl.value);
    slotsData = slotResp.slots || [];
    nowMinutes = slotResp.nowMinutes;
    isSimulatedClock = Boolean(slotResp.isSimulatedClock);

    loadingEl.classList.add('hidden');
    renderCart();
    renderSlots();
  } catch (error) {
    loadingEl.classList.add('hidden');
    showToast(error.message || 'Failed to load pickup slots.', 'error');
  }
});
