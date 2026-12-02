// Manager menu management logic
document.addEventListener('DOMContentLoaded', () => {
  const user = requireAuth('MANAGER');
  if (!user) return;
  renderNavbar('MANAGER');

  const catFilterEl = document.getElementById('menu-cat-filter');
  const addItemBtn = document.getElementById('add-item-btn');
  const emptyAddBtn = document.getElementById('empty-add-item-btn');
  const loadingEl = document.getElementById('mgr-menu-loading');
  const emptyEl = document.getElementById('mgr-menu-empty');
  const contentEl = document.getElementById('mgr-menu-content');
  const tableBodyEl = document.getElementById('mgr-menu-table-body');
  const mobileListEl = document.getElementById('mgr-menu-mobile-list');

  // Add/Edit Modal
  const itemModal = document.getElementById('item-modal');
  const itemModalTitle = document.getElementById('item-modal-title');
  const itemForm = document.getElementById('item-form');
  const closeItemBtn = document.getElementById('close-item-modal-btn');
  const cancelItemBtn = document.getElementById('cancel-item-modal-btn');
  const saveItemBtn = document.getElementById('save-item-btn');

  const nameInput = document.getElementById('item-name-input');
  const catInput = document.getElementById('item-category-input');
  const priceInput = document.getElementById('item-price-input');
  const prepInput = document.getElementById('item-prep-input');
  const loadInput = document.getElementById('item-load-input');

  const nameError = document.getElementById('item-name-error');
  const catError = document.getElementById('item-category-error');
  const priceError = document.getElementById('item-price-error');
  const prepError = document.getElementById('item-prep-error');
  const loadError = document.getElementById('item-load-error');

  // Delete Modal
  const deleteModal = document.getElementById('delete-modal');
  const deleteItemNameEl = document.getElementById('delete-item-name');
  const closeDeleteBtn = document.getElementById('close-delete-modal-btn');
  const cancelDeleteBtn = document.getElementById('cancel-delete-btn');
  const confirmDeleteBtn = document.getElementById('confirm-delete-btn');

  let categories = [];
  let items = [];
  let editingItemId = null;
  let deletingItemId = null;

  function populateCategorySelects() {
    const filterVal = catFilterEl.value;
    catFilterEl.innerHTML =
      '<option value="ALL">All Categories</option>' +
      categories
        .map((c) => `<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`)
        .join('');
    if (filterVal && (filterVal === 'ALL' || categories.includes(filterVal))) {
      catFilterEl.value = filterVal;
    }

    catInput.innerHTML = categories
      .map((c) => `<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`)
      .join('');
  }

  function clearFormErrors() {
    [
      [nameInput, nameError],
      [catInput, catError],
      [priceInput, priceError],
      [prepInput, prepError],
      [loadInput, loadError],
    ].forEach(([inp, err]) => {
      inp.classList.remove('input-error');
      err.textContent = '';
    });
  }

  function openItemModal(item = null) {
    clearFormErrors();
    if (item) {
      editingItemId = item.id;
      itemModalTitle.textContent = `Edit Item #${item.id}`;
      nameInput.value = item.name;
      catInput.value = item.category;
      priceInput.value = item.price;
      prepInput.value = item.prep_minutes;
      loadInput.value = item.load_units;
    } else {
      editingItemId = null;
      itemModalTitle.textContent = 'Add Menu Item';
      nameInput.value = '';
      catInput.value = categories[0] || '';
      priceInput.value = '';
      prepInput.value = '5';
      loadInput.value = '1';
    }
    itemModal.classList.remove('hidden');
    window.setTimeout(() => nameInput.focus(), 40);
  }

  function closeItemModal() {
    editingItemId = null;
    itemModal.classList.add('hidden');
  }

  function openDeleteModal(item) {
    deletingItemId = item.id;
    deleteItemNameEl.textContent = item.name;
    confirmDeleteBtn.disabled = false;
    deleteModal.classList.remove('hidden');
  }

  function closeDeleteModal() {
    deletingItemId = null;
    deleteModal.classList.add('hidden');
  }

  function buildAvailabilitySwitch(item) {
    const label = item.is_available ? 'Available' : 'Sold out';
    const labelClass = item.is_available ? 'text-[#4F7731]' : 'text-[#A33B33]';
    return `
      <label class="switch">
        <input
          type="checkbox"
          class="switch-input"
          data-toggle-avail="${item.id}"
          ${item.is_available ? 'checked' : ''}
        />
        <span class="switch-track"></span>
        <span class="text-xs font-medium ${labelClass}">${label}</span>
      </label>
    `;
  }

  function renderMenuTable() {
    const selectedCat = catFilterEl.value;
    const filtered =
      selectedCat === 'ALL'
        ? items
        : items.filter((i) => i.category === selectedCat);

    if (filtered.length === 0) {
      contentEl.classList.add('hidden');
      emptyEl.classList.remove('hidden');
      return;
    }

    emptyEl.classList.add('hidden');
    contentEl.classList.remove('hidden');

    tableBodyEl.innerHTML = filtered
      .map(
        (item) => `
          <tr>
            <td class="font-medium text-ink">${escapeHtml(item.name)}</td>
            <td class="text-xs text-[#6B665E]">${escapeHtml(item.category)}</td>
            <td class="font-semibold">${formatINR(item.price)}</td>
            <td class="text-xs">${Number(item.prep_minutes)} min</td>
            <td class="text-xs">${Number(item.load_units)} ${Number(item.load_units) === 1 ? 'unit' : 'units'}</td>
            <td>${buildAvailabilitySwitch(item)}</td>
            <td class="text-right whitespace-nowrap">
              <div class="inline-flex items-center gap-1.5">
                <button type="button" class="btn btn-outline btn-sm" data-edit-id="${item.id}">Edit</button>
                <button type="button" class="btn btn-outline btn-sm text-[#A33B33]" data-delete-id="${item.id}">Delete</button>
              </div>
            </td>
          </tr>
        `
      )
      .join('');

    mobileListEl.innerHTML = filtered
      .map(
        (item) => `
          <article class="card p-4 space-y-2.5">
            <div class="flex items-start justify-between gap-2">
              <div>
                <div class="text-sm font-semibold text-ink">${escapeHtml(item.name)}</div>
                <div class="text-xs text-[#6B665E]">${escapeHtml(item.category)}</div>
              </div>
              <div class="text-sm font-semibold text-ink">${formatINR(item.price)}</div>
            </div>

            <div class="text-xs text-[#6B665E]">
              Prep: ${Number(item.prep_minutes)} min &bull; Load: ${Number(item.load_units)} units
            </div>

            <div class="pt-2 border-t border-borderline flex items-center justify-between gap-2">
              ${buildAvailabilitySwitch(item)}
              <div class="inline-flex items-center gap-1.5">
                <button type="button" class="btn btn-outline btn-sm" data-edit-id="${item.id}">Edit</button>
                <button type="button" class="btn btn-outline btn-sm text-[#A33B33]" data-delete-id="${item.id}">Delete</button>
              </div>
            </div>
          </article>
        `
      )
      .join('');

    attachRowHandlers();
  }

  function attachRowHandlers() {
    document.querySelectorAll('[data-toggle-avail]').forEach((input) => {
      input.addEventListener('change', async () => {
        const id = Number(input.getAttribute('data-toggle-avail'));
        const nextAvail = input.checked;
        input.disabled = true;
        try {
          await api.toggleMenuItemAvailability(id, nextAvail);
          const item = items.find((i) => i.id === id);
          if (item) item.is_available = nextAvail;
          renderMenuTable();
          showToast(
            `${item?.name || 'Item'} marked ${nextAvail ? 'Available' : 'Sold out'}.`,
            'info'
          );
        } catch (error) {
          input.checked = !nextAvail;
          input.disabled = false;
          showToast(error.message || 'Could not update availability.', 'error');
        }
      });
    });

    document.querySelectorAll('[data-edit-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = Number(btn.getAttribute('data-edit-id'));
        const item = items.find((i) => i.id === id);
        if (item) openItemModal(item);
      });
    });

    document.querySelectorAll('[data-delete-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = Number(btn.getAttribute('data-delete-id'));
        const item = items.find((i) => i.id === id);
        if (item) openDeleteModal(item);
      });
    });
  }

  function validateItemForm() {
    clearFormErrors();
    let valid = true;

    if (!nameInput.value.trim()) {
      nameInput.classList.add('input-error');
      nameError.textContent = 'Item name is required.';
      valid = false;
    }
    if (!catInput.value) {
      catInput.classList.add('input-error');
      catError.textContent = 'Select a category.';
      valid = false;
    }
    if (!priceInput.value || Number(priceInput.value) <= 0) {
      priceInput.classList.add('input-error');
      priceError.textContent = 'Enter a valid price.';
      valid = false;
    }
    if (!prepInput.value || Number(prepInput.value) <= 0) {
      prepInput.classList.add('input-error');
      prepError.textContent = 'Min 1 min.';
      valid = false;
    }
    if (!loadInput.value || Number(loadInput.value) <= 0) {
      loadInput.classList.add('input-error');
      loadError.textContent = 'Min 1 unit.';
      valid = false;
    }

    return valid;
  }

  async function loadMenu() {
    try {
      const data = await api.getMenu();
      categories = (data.categories || [])
        .map((category) => (typeof category === 'string' ? category : category?.name))
        .filter((category) => typeof category === 'string' && category.trim());
      items = data.items || [];
      loadingEl.classList.add('hidden');
      populateCategorySelects();
      renderMenuTable();
    } catch (error) {
      loadingEl.classList.add('hidden');
      showToast(error.message || 'Failed to load menu.', 'error');
    }
  }

  itemForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!validateItemForm()) return;

    const payload = {
      name: nameInput.value.trim(),
      category: catInput.value,
      price: Number(priceInput.value),
      prep_minutes: Number(prepInput.value),
      load_units: Number(loadInput.value),
    };

    saveItemBtn.disabled = true;
    saveItemBtn.textContent = 'Saving...';

    try {
      if (editingItemId) {
        await api.updateMenuItem(editingItemId, payload);
        showToast('Menu item updated.', 'success');
      } else {
        await api.createMenuItem(payload);
        showToast('Menu item added.', 'success');
      }
      closeItemModal();
      await loadMenu();
    } catch (error) {
      showToast(error.message || 'Could not save menu item.', 'error');
    } finally {
      saveItemBtn.disabled = false;
      saveItemBtn.textContent = 'Save Item';
    }
  });

  confirmDeleteBtn.addEventListener('click', async () => {
    if (!deletingItemId) return;
    confirmDeleteBtn.disabled = true;
    try {
      await api.deleteMenuItem(deletingItemId);
      showToast('Menu item deleted.', 'info');
      closeDeleteModal();
      await loadMenu();
    } catch (error) {
      showToast(error.message || 'Could not delete item.', 'error');
      confirmDeleteBtn.disabled = false;
    }
  });

  addItemBtn.addEventListener('click', () => openItemModal(null));
  emptyAddBtn.addEventListener('click', () => openItemModal(null));
  closeItemBtn.addEventListener('click', closeItemModal);
  cancelItemBtn.addEventListener('click', closeItemModal);
  itemModal.addEventListener('click', (e) => {
    if (e.target === itemModal) closeItemModal();
  });

  closeDeleteBtn.addEventListener('click', closeDeleteModal);
  cancelDeleteBtn.addEventListener('click', closeDeleteModal);
  deleteModal.addEventListener('click', (e) => {
    if (e.target === deleteModal) closeDeleteModal();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      if (!itemModal.classList.contains('hidden')) closeItemModal();
      if (!deleteModal.classList.contains('hidden')) closeDeleteModal();
    }
  });

  catFilterEl.addEventListener('change', renderMenuTable);

  loadMenu();
});
