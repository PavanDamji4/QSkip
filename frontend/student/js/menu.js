// Student menu browsing logic
document.addEventListener('DOMContentLoaded', async () => {
  const user = requireAuth('STUDENT');
  if (!user) return;
  renderNavbar('STUDENT');

  const chipsEl = document.getElementById('category-chips');
  const searchInput = document.getElementById('menu-search');
  const loadingEl = document.getElementById('menu-loading');
  const emptyEl = document.getElementById('menu-empty');
  const gridEl = document.getElementById('menu-grid');
  const resetBtn = document.getElementById('reset-filters-btn');
  const stickyBar = document.getElementById('sticky-cart-bar');
  const miniCountEl = document.getElementById('mini-cart-count');
  const miniTotalEl = document.getElementById('mini-cart-total');
  const miniLoadEl = document.getElementById('mini-cart-load');

  let categories = [];
  let items = [];
  let activeCategory = 'All';
  let searchTerm = '';

  function getCartQuantity(itemId) {
    const cart = getCart();
    const found = cart.find((c) => Number(c.itemId) === Number(itemId));
    return found ? Number(found.quantity) : 0;
  }

  function updateItemQuantity(item, delta) {
    if (!item || !item.is_available) return;
    const cart = getCart();
    const idx = cart.findIndex((c) => Number(c.itemId) === Number(item.id));

    if (idx === -1 && delta > 0) {
      cart.push({
        itemId: item.id,
        name: item.name,
        category: item.category,
        price: item.price,
        prep_minutes: item.prep_minutes,
        load_units: item.load_units,
        quantity: 1,
      });
      showToast(`${item.name} added to cart.`, 'success');
    } else if (idx !== -1) {
      const nextQty = cart[idx].quantity + delta;
      if (nextQty <= 0) {
        cart.splice(idx, 1);
      } else {
        cart[idx].quantity = nextQty;
      }
    }

    saveCart(cart);
    renderStickyCart();
    renderMenuGrid();
  }

  function renderStickyCart() {
    const cart = getCart();
    const totalQty = cart.reduce((sum, i) => sum + Number(i.quantity || 0), 0);
    const totalAmount = cart.reduce((sum, i) => sum + Number(i.price || 0) * Number(i.quantity || 0), 0);
    const totalLoad = cart.reduce((sum, i) => sum + Number(i.load_units || 1) * Number(i.quantity || 0), 0);

    if (totalQty <= 0) {
      stickyBar.classList.add('hidden');
      return;
    }

    miniCountEl.textContent = `${totalQty} ${totalQty === 1 ? 'item' : 'items'}`;
    miniTotalEl.textContent = formatINR(totalAmount);
    miniLoadEl.textContent = `${totalLoad} ${totalLoad === 1 ? 'unit' : 'units'}`;
    stickyBar.classList.remove('hidden');
  }

  function renderCategoryChips() {
    const allCats = ['All', ...categories];
    chipsEl.innerHTML = allCats
      .map((cat) => {
        const isActive = activeCategory === cat ? 'active' : '';
        return `<button type="button" class="chip ${isActive}" data-category="${escapeHtml(cat)}">${escapeHtml(cat)}</button>`;
      })
      .join('');

    chipsEl.querySelectorAll('[data-category]').forEach((btn) => {
      btn.addEventListener('click', () => {
        activeCategory = btn.getAttribute('data-category');
        renderCategoryChips();
        renderMenuGrid();
      });
    });
  }

  function renderMenuGrid() {
    const filtered = items.filter((item) => {
      const catMatch = activeCategory === 'All' || item.category === activeCategory;
      const queryMatch =
        !searchTerm ||
        item.name.toLowerCase().includes(searchTerm) ||
        item.category.toLowerCase().includes(searchTerm);
      return catMatch && queryMatch;
    });

    if (filtered.length === 0) {
      gridEl.classList.add('hidden');
      emptyEl.classList.remove('hidden');
      return;
    }

    emptyEl.classList.add('hidden');
    gridEl.classList.remove('hidden');

    gridEl.innerHTML = filtered
      .map((item) => {
        const qty = getCartQuantity(item.id);
        const availBadge = item.is_available
          ? `<span class="badge badge-accepted"><span class="status-dot"></span>Available</span>`
          : `<span class="badge badge-rejected"><span class="status-dot"></span>Sold out</span>`;

        let actionHtml = '';
        if (!item.is_available) {
          actionHtml = `<button type="button" class="btn btn-outline btn-sm" disabled>Unavailable</button>`;
        } else if (qty > 0) {
          actionHtml = `
            <div class="stepper" aria-label="Quantity for ${escapeHtml(item.name)}">
              <button type="button" class="stepper-btn" data-action="dec" data-id="${item.id}" aria-label="Decrease quantity">-</button>
              <span class="stepper-value">${qty}</span>
              <button type="button" class="stepper-btn" data-action="inc" data-id="${item.id}" aria-label="Increase quantity">+</button>
            </div>
          `;
        } else {
          actionHtml = `<button type="button" class="btn btn-primary btn-sm" data-action="add" data-id="${item.id}">+ Add</button>`;
        }

        return `
          <article class="card p-4 flex flex-col justify-between gap-4">
            <div>
              <div class="flex items-start justify-between gap-2 mb-2">
                <span class="text-[11px] font-medium uppercase tracking-wide text-[#6B665E]">${escapeHtml(item.category)}</span>
                ${availBadge}
              </div>
              <h2 class="text-base font-semibold text-ink">${escapeHtml(item.name)}</h2>
              <div class="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#6B665E] mt-1.5">
                <span>Prep: ${Number(item.prep_minutes)} min</span>
                <span>&bull;</span>
                <span>Load: ${Number(item.load_units)} ${Number(item.load_units) === 1 ? 'unit' : 'units'}</span>
              </div>
            </div>

            <div class="pt-3 border-t border-borderline flex items-center justify-between gap-3">
              <span class="text-base font-semibold text-ink">${formatINR(item.price)}</span>
              ${actionHtml}
            </div>
          </article>
        `;
      })
      .join('');

    gridEl.querySelectorAll('[data-action]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = Number(btn.getAttribute('data-id'));
        const action = btn.getAttribute('data-action');
        const item = items.find((i) => i.id === id);
        if (!item) return;

        if (action === 'add' || action === 'inc') {
          updateItemQuantity(item, 1);
        } else if (action === 'dec') {
          updateItemQuantity(item, -1);
        }
      });
    });
  }

  searchInput.addEventListener('input', (e) => {
    searchTerm = e.target.value.trim().toLowerCase();
    renderMenuGrid();
  });

  resetBtn.addEventListener('click', () => {
    activeCategory = 'All';
    searchTerm = '';
    searchInput.value = '';
    renderCategoryChips();
    renderMenuGrid();
  });

  renderStickyCart();

  try {
    const data = await api.getMenu();
    categories = (data.categories || [])
      .map((category) => (typeof category === 'string' ? category : category?.name))
      .filter((category) => typeof category === 'string' && category.trim());
    items = data.items || [];
    loadingEl.classList.add('hidden');
    renderCategoryChips();
    renderMenuGrid();
  } catch (error) {
    loadingEl.classList.add('hidden');
    emptyEl.classList.remove('hidden');
    showToast(error.message || 'Unable to load menu.', 'error');
  }
});
