// Manager time slots management logic
document.addEventListener('DOMContentLoaded', () => {
  const user = requireAuth('MANAGER');
  if (!user) return;
  renderNavbar('MANAGER');

  const dateInput = document.getElementById('slots-date-input');
  const genForm = document.getElementById('generate-slots-form');
  const genStartInput = document.getElementById('gen-start-time');
  const genEndInput = document.getElementById('gen-end-time');
  const genCapInput = document.getElementById('gen-capacity');
  const genBtn = document.getElementById('gen-slots-btn');

  const loadingEl = document.getElementById('slots-loading');
  const emptyEl = document.getElementById('slots-empty');
  const contentEl = document.getElementById('slots-content');
  const tableBodyEl = document.getElementById('slots-table-body');
  const mobileListEl = document.getElementById('slots-mobile-list');

  // Close confirmation modal
  const closeSlotModal = document.getElementById('close-slot-modal');
  const xCloseSlotBtn = document.getElementById('x-close-slot-modal');
  const cancelCloseSlotBtn = document.getElementById('cancel-close-slot-btn');
  const confirmCloseSlotBtn = document.getElementById('confirm-close-slot-btn');
  const closeSlotWarning = document.getElementById('close-slot-warning');

  dateInput.value = api.getTodayISO();

  let slots = [];
  let pendingCloseSlot = null;

  function slotStatusBadge(status) {
    if (status === 'OPEN') {
      return '<span class="badge badge-accepted"><span class="status-dot"></span>OPEN</span>';
    }
    if (status === 'FULL') {
      return '<span class="badge badge-counter-offered"><span class="status-dot"></span>FULL</span>';
    }
    return '<span class="badge badge-rejected"><span class="status-dot"></span>CLOSED</span>';
  }

  function buildProgressHtml(slot) {
    const used = Number(slot.current_load || 0);
    const cap = Math.max(1, Number(slot.max_load || 1));
    const pct = Math.min(100, Math.round((used / cap) * 100));
    let fillClass = 'ok';
    if (pct >= 100 || slot.status === 'FULL') fillClass = 'full';
    else if (pct >= 75) fillClass = 'high';

    return `
      <div class="space-y-1 min-w-[140px]">
        <div class="flex items-center justify-between text-xs">
          <span class="font-medium text-ink">${used} / ${cap}</span>
          <span class="text-[#6B665E]">${pct}%</span>
        </div>
        <div class="progress-track">
          <div class="progress-fill ${fillClass}" style="width: ${pct}%;"></div>
        </div>
      </div>
    `;
  }

  function buildToggleHtml(slot) {
    const isOpen = slot.status !== 'CLOSED';
    return `
      <label class="switch">
        <input
          type="checkbox"
          class="switch-input"
          data-slot-toggle="${slot.id}"
          ${isOpen ? 'checked' : ''}
        />
        <span class="switch-track"></span>
        <span class="text-xs font-medium text-ink">${isOpen ? 'Open' : 'Closed'}</span>
      </label>
    `;
  }

  function renderSlots() {
    if (slots.length === 0) {
      contentEl.classList.add('hidden');
      emptyEl.classList.remove('hidden');
      return;
    }

    emptyEl.classList.add('hidden');
    contentEl.classList.remove('hidden');

    tableBodyEl.innerHTML = slots
      .map((slot) => {
        const orderCount = Number(slot.active_order_count || 0);
        return `
          <tr>
            <td class="font-medium text-ink whitespace-nowrap">
              ${formatTime12h(slot.start_time)} – ${formatTime12h(slot.end_time)}
            </td>
            <td>${buildProgressHtml(slot)}</td>
            <td>
              <div class="inline-flex items-center gap-1.5">
                <input
                  type="number"
                  min="1"
                  max="200"
                  value="${Number(slot.max_load)}"
                  class="input w-20 py-1 px-2 text-xs"
                  data-cap-input="${slot.id}"
                  aria-label="Capacity for ${formatTime12h(slot.start_time)}"
                />
                <button type="button" class="btn btn-outline btn-sm" data-save-cap="${slot.id}">Save</button>
              </div>
            </td>
            <td class="text-xs text-[#6B665E]">${orderCount} ${orderCount === 1 ? 'order' : 'orders'}</td>
            <td>${slotStatusBadge(slot.status)}</td>
            <td class="text-right">${buildToggleHtml(slot)}</td>
          </tr>
        `;
      })
      .join('');

    mobileListEl.innerHTML = slots
      .map((slot) => {
        const orderCount = Number(slot.active_order_count || 0);
        return `
          <article class="card p-4 space-y-3">
            <div class="flex items-center justify-between gap-2">
              <div class="text-sm font-semibold text-ink">
                ${formatTime12h(slot.start_time)} – ${formatTime12h(slot.end_time)}
              </div>
              ${slotStatusBadge(slot.status)}
            </div>

            ${buildProgressHtml(slot)}

            <div class="flex items-center justify-between gap-2 text-xs text-[#6B665E]">
              <span>Active orders: <strong class="text-ink">${orderCount}</strong></span>
              <div class="inline-flex items-center gap-1.5">
                <input
                  type="number"
                  min="1"
                  max="200"
                  value="${Number(slot.max_load)}"
                  class="input w-16 py-1 px-2 text-xs"
                  data-cap-input-mobile="${slot.id}"
                />
                <button type="button" class="btn btn-outline btn-sm" data-save-cap-mobile="${slot.id}">Save</button>
              </div>
            </div>

            <div class="pt-2 border-t border-borderline flex items-center justify-between">
              <span class="text-xs text-[#6B665E]">Slot availability</span>
              ${buildToggleHtml(slot)}
            </div>
          </article>
        `;
      })
      .join('');

    attachSlotHandlers();
  }

  function openCloseConfirmModal(slot) {
    pendingCloseSlot = slot;
    closeSlotWarning.textContent = `Slot ${formatTime12h(slot.start_time)} – ${formatTime12h(slot.end_time)} currently has ${slot.active_order_count} active order(s).`;
    confirmCloseSlotBtn.disabled = false;
    closeSlotModal.classList.remove('hidden');
  }

  function closeConfirmModal() {
    pendingCloseSlot = null;
    closeSlotModal.classList.add('hidden');
  }

  async function executeToggle(slotId) {
    try {
      const result = await api.toggleSlotStatus(slotId, dateInput.value);
      if (result.convertedCount > 0) {
        showToast(
          `Slot closed. ${result.convertedCount} active order(s) moved to COUNTER_OFFERED.`,
          'warning'
        );
      } else {
        showToast(
          `Slot ${result.slot.status === 'CLOSED' ? 'closed' : 'opened'}.`,
          'info'
        );
      }
      await loadSlots();
    } catch (error) {
      showToast(error.message || 'Could not toggle slot.', 'error');
      await loadSlots();
    }
  }

  function attachSlotHandlers() {
    document.querySelectorAll('[data-save-cap], [data-save-cap-mobile]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const isMobile = btn.hasAttribute('data-save-cap-mobile');
        const id = Number(btn.getAttribute(isMobile ? 'data-save-cap-mobile' : 'data-save-cap'));
        const selector = isMobile ? `[data-cap-input-mobile="${id}"]` : `[data-cap-input="${id}"]`;
        const inputEl = document.querySelector(selector);
        const capVal = Number(inputEl?.value);

        if (!capVal || capVal < 1) {
          showToast('Capacity must be at least 1 unit.', 'error');
          return;
        }

        btn.disabled = true;
        try {
          await api.updateSlotCapacity(id, dateInput.value, capVal);
          showToast('Slot capacity updated.', 'success');
          await loadSlots();
        } catch (error) {
          showToast(error.message || 'Failed to update capacity.', 'error');
          btn.disabled = false;
        }
      });
    });

    document.querySelectorAll('[data-slot-toggle]').forEach((input) => {
      input.addEventListener('change', async () => {
        const id = Number(input.getAttribute('data-slot-toggle'));
        const slot = slots.find((s) => s.id === id);
        if (!slot) return;

        const closing = !input.checked;
        if (closing && Number(slot.active_order_count || 0) > 0) {
          // Revert checkbox visually until confirmed
          input.checked = true;
          openCloseConfirmModal(slot);
          return;
        }

        input.disabled = true;
        await executeToggle(id);
      });
    });
  }

  async function loadSlots() {
    try {
      const data = await api.getManagerSlots(dateInput.value);
      slots = data.slots || [];
      loadingEl.classList.add('hidden');
      renderSlots();
    } catch (error) {
      loadingEl.classList.add('hidden');
      showToast(error.message || 'Failed to load slots.', 'error');
    }
  }

  genForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    genBtn.disabled = true;
    genBtn.textContent = 'Generating...';
    try {
      const result = await api.generateSlots({
        date: dateInput.value,
        startTime: genStartInput.value,
        endTime: genEndInput.value,
        defaultCapacity: Number(genCapInput.value),
      });
      showToast(
        result.createdCount > 0
          ? `Generated ${result.createdCount} new 15-minute slots.`
          : 'All 15-minute slots in this range already exist.',
        'success'
      );
      await loadSlots();
    } catch (error) {
      showToast(error.message || 'Could not generate slots.', 'error');
    } finally {
      genBtn.disabled = false;
      genBtn.textContent = 'Generate Slots';
    }
  });

  confirmCloseSlotBtn.addEventListener('click', async () => {
    if (!pendingCloseSlot) return;
    const id = pendingCloseSlot.id;
    confirmCloseSlotBtn.disabled = true;
    closeConfirmModal();
    await executeToggle(id);
  });

  xCloseSlotBtn.addEventListener('click', closeConfirmModal);
  cancelCloseSlotBtn.addEventListener('click', closeConfirmModal);
  closeSlotModal.addEventListener('click', (e) => {
    if (e.target === closeSlotModal) closeConfirmModal();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !closeSlotModal.classList.contains('hidden')) {
      closeConfirmModal();
    }
  });

  dateInput.addEventListener('change', loadSlots);

  loadSlots();
});
