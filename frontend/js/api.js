// Centralized API fetch wrapper and endpoints (mock + live fetch switch)
const api = (() => {
  const MOCK_USERS_STORAGE_KEY = 'canteen_mock_users';
  const MOCK_ORDERS_KEY = 'canteen_mock_orders_v2';
  const MOCK_SLOTS_KEY = 'canteen_mock_slots_v1';
  const MOCK_SLOTS_BY_DATE_KEY = 'canteen_mock_slots_by_date_v1';
  const MOCK_MENU_KEY = 'canteen_mock_menu_v1';
  const MOCK_NOTIFS_KEY = 'canteen_mock_notifs_v1';

  function delay(ms = 180) {
    return new Promise((resolve) => window.setTimeout(resolve, ms));
  }

  function getTodayISO() {
    const d = new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  function getStoredJson(key, fallbackFactory) {
    try {
      const raw = localStorage.getItem(key);
      if (raw) {
        return JSON.parse(raw);
      }
    } catch {
      // ignore corrupted mock state and reseed
    }
    const initial = fallbackFactory();
    localStorage.setItem(key, JSON.stringify(initial));
    return initial;
  }

  function saveStoredJson(key, data) {
    localStorage.setItem(key, JSON.stringify(data));
  }

  function getStoredMockUsers() {
    return getStoredJson(MOCK_USERS_STORAGE_KEY, () => []);
  }

  function getAllMockUsers() {
    const baseUsers = typeof MOCK_USERS !== 'undefined' ? MOCK_USERS : [];
    return [...baseUsers, ...getStoredMockUsers()];
  }

  function getMockMenuState() {
    return getStoredJson(MOCK_MENU_KEY, () =>
      JSON.parse(JSON.stringify(typeof MOCK_MENU_ITEMS !== 'undefined' ? MOCK_MENU_ITEMS : []))
    );
  }

  function getMockOrdersState() {
    return getStoredJson(MOCK_ORDERS_KEY, () => {
      const now = Date.now();
      return (typeof MOCK_INITIAL_ORDERS !== 'undefined' ? MOCK_INITIAL_ORDERS : []).map((o) => {
        const copy = JSON.parse(JSON.stringify(o));
        if (copy.status === 'COUNTER_OFFERED' && !copy.counter_offer_expires_at) {
          copy.counter_offer_expires_at = now + (copy.counter_offer_ttl_seconds || 300) * 1000;
        }
        return copy;
      });
    });
  }

  function getMockSlotsState(dateStr) {
    const today = getTodayISO();
    if (!dateStr || dateStr === today) {
      return getStoredJson(MOCK_SLOTS_KEY, () =>
        JSON.parse(JSON.stringify(typeof MOCK_SLOTS !== 'undefined' ? MOCK_SLOTS : []))
      );
    }

    const byDate = getStoredJson(MOCK_SLOTS_BY_DATE_KEY, () => ({}));
    if (!Array.isArray(byDate[dateStr])) {
      byDate[dateStr] = JSON.parse(
        JSON.stringify(typeof MOCK_SLOTS !== 'undefined' ? MOCK_SLOTS : [])
      ).map((s) => ({
        ...s,
        current_load: 0,
        status: 'OPEN',
      }));
      saveStoredJson(MOCK_SLOTS_BY_DATE_KEY, byDate);
    }
    return byDate[dateStr];
  }

  function saveMockSlotsState(slots, dateStr) {
    const today = getTodayISO();
    if (!dateStr || dateStr === today) {
      saveStoredJson(MOCK_SLOTS_KEY, slots);
      return;
    }
    const byDate = getStoredJson(MOCK_SLOTS_BY_DATE_KEY, () => ({}));
    byDate[dateStr] = slots;
    saveStoredJson(MOCK_SLOTS_BY_DATE_KEY, byDate);
  }

  function getMockNotifsState() {
    return getStoredJson(MOCK_NOTIFS_KEY, () =>
      JSON.parse(
        JSON.stringify(typeof MOCK_INITIAL_NOTIFICATIONS !== 'undefined' ? MOCK_INITIAL_NOTIFICATIONS : [])
      )
    );
  }

  function addMockNotification({ title, message, type }) {
    const notifs = getMockNotifsState();
    const nowText =
      typeof formatTime12h === 'function'
        ? formatTime12h(new Date().toISOString())
        : 'Just now';

    notifs.unshift({
      id: Date.now(),
      title,
      message,
      type: type || 'INFO',
      is_read: false,
      created_at: nowText,
    });
    saveStoredJson(MOCK_NOTIFS_KEY, notifs);
  }

  function getEffectiveNowMinutes() {
    const now = new Date();
    const realMinutes = now.getHours() * 60 + now.getMinutes();

    if (USE_MOCK && (realMinutes < 9 * 60 + 30 || realMinutes > 16 * 60 + 45)) {
      return { nowMinutes: 13 * 60 + 8, isSimulatedClock: true };
    }
    return { nowMinutes: realMinutes, isSimulatedClock: false };
  }

  function parseHHMM(hhmm) {
    const [h, m] = String(hhmm || '00:00').split(':').map((n) => parseInt(n, 10));
    return (h || 0) * 60 + (m || 0);
  }

  function formatMinutesHHMM(totalMinutes) {
    const h = String(Math.floor(totalMinutes / 60)).padStart(2, '0');
    const m = String(totalMinutes % 60).padStart(2, '0');
    return `${h}:${m}`;
  }

  function sortOrdersBySlotAndCreated(orders) {
    return [...orders].sort((a, b) => {
      const slotDiff = parseHHMM(a.slot_start) - parseHHMM(b.slot_start);
      if (slotDiff !== 0) return slotDiff;
      return new Date(a.created_at).getTime() - new Date(b.created_at).getTime();
    });
  }

  function releaseSlotLoad(slotId, loadUnits) {
    const slots = getMockSlotsState();
    const slot = slots.find((s) => s.id === Number(slotId));
    if (!slot) return;
    slot.current_load = Math.max(0, Number(slot.current_load) - Number(loadUnits || 0));
    if (slot.status === 'FULL' && slot.current_load < slot.max_load) {
      slot.status = 'OPEN';
    }
    saveMockSlotsState(slots);
  }

  async function request(endpoint, options = {}) {
    const token = localStorage.getItem('canteen_token');
    const headers = {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(options.headers || {}),
    };

    const response = await fetch(`${API_BASE}${endpoint}`, {
      ...options,
      credentials: 'same-origin',
      headers,
    });

    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      const isPublicAuthRequest = endpoint === '/auth/login' || endpoint === '/auth/register';
      if (response.status === 401 && !isPublicAuthRequest) {
        localStorage.removeItem('canteen_token');
        localStorage.removeItem('canteen_user');
        const path = window.location.pathname.replace(/\\/g, '/');
        const base = path.includes('/student/') || path.includes('/manager/') ? '../' : './';
        if (!path.endsWith('/login.html')) {
          window.location.replace(`${base}login.html?session=expired`);
        }
        throw new Error('Your sign-in session expired. Please sign in again.');
      }
      throw new Error(data.error || data.message || 'Request failed. Please try again.');
    }
    return data;
  }

  // ---------- Auth ----------
  async function login(email, password, role) {
    if (USE_MOCK) {
      await delay(180);
      const normalizedEmail = String(email || '').trim().toLowerCase();
      const normalizedRole = String(role || '').trim().toLowerCase();
      const user = getAllMockUsers().find(
        (u) =>
          u.email.toLowerCase() === normalizedEmail &&
          u.password === password &&
          u.role.toLowerCase() === normalizedRole
      );

      if (!user) {
        throw new Error('Invalid email, password, or selected role.');
      }

      const unread =
        user.role === 'student'
          ? getMockNotifsState().filter((n) => !n.is_read).length
          : user.unreadNotifications || 0;

      const { password: _removed, ...safeUser } = user;
      safeUser.unreadNotifications = unread;
      return {
        token: `mock-jwt-${safeUser.role}-${safeUser.id}`,
        user: safeUser,
      };
    }

    return request('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password, role }),
    });
  }

  async function register({ name, email, phone, password }) {
    if (USE_MOCK) {
      await delay(180);
      const normalizedEmail = String(email || '').trim().toLowerCase();
      const existing = getAllMockUsers().find(
        (u) => u.email.toLowerCase() === normalizedEmail
      );

      if (existing) {
        throw new Error('An account with this email already exists.');
      }

      const stored = getStoredMockUsers();
      const nextUser = {
        id: Date.now(),
        name: String(name || '').trim(),
        email: normalizedEmail,
        phone: String(phone || '').trim(),
        password,
        role: 'student',
        unreadNotifications: 0,
      };

      stored.push(nextUser);
      saveStoredJson(MOCK_USERS_STORAGE_KEY, stored);

      const { password: _removed, ...safeUser } = nextUser;
      return {
        message: 'Account created successfully.',
        user: safeUser,
      };
    }

    return request('/auth/register', {
      method: 'POST',
      body: JSON.stringify({ name, email, phone, password }),
    });
  }

  // ---------- Student Endpoints ----------
  async function getMenu() {
    if (USE_MOCK) {
      await delay(180);
      return {
        categories: typeof MOCK_CATEGORIES !== 'undefined' ? [...MOCK_CATEGORIES] : [],
        items: getMockMenuState(),
      };
    }
    return request('/menu');
  }

  async function getSlots(dateStr = getTodayISO()) {
    if (USE_MOCK) {
      await delay(160);
      const slots = getMockSlotsState(dateStr);
      const { nowMinutes, isSimulatedClock } = getEffectiveNowMinutes();
      return {
        slots,
        nowMinutes,
        nowLabel: formatMinutesHHMM(nowMinutes),
        isSimulatedClock,
      };
    }
    const slots = await request(`/slots?date=${encodeURIComponent(dateStr)}`);
    const now = new Date();
    const nowMinutes = now.getHours() * 60 + now.getMinutes();
    return {
      slots: Array.isArray(slots) ? slots : slots.slots || [],
      nowMinutes,
      nowLabel: formatMinutesHHMM(nowMinutes),
      isSimulatedClock: false,
    };
  }

  async function getOrders() {
    if (USE_MOCK) {
      await delay(180);
      const currentUser = typeof getCurrentUser === 'function' ? getCurrentUser() : null;
      const userId = currentUser?.id;
      const orders = getMockOrdersState().filter((o) =>
        userId ? o.user_id === userId : true
      );
      return [...orders].sort((a, b) => b.id - a.id);
    }
    return request('/orders/my');
  }

  async function placeOrder({ slotId, items }) {
    if (USE_MOCK) {
      await delay(220);
      const slots = getMockSlotsState();
      const slot = slots.find((s) => s.id === Number(slotId));
      if (!slot) throw new Error('Selected pickup slot was not found.');
      if (slot.status !== 'OPEN') {
        throw new Error(`Selected slot is ${slot.status.toLowerCase()}. Please pick another slot.`);
      }

      const { nowMinutes } = getEffectiveNowMinutes();
      const slotStartMinutes = parseHHMM(slot.start_time);
      if (slotStartMinutes - nowMinutes < 10) {
        throw new Error('Orders must be placed at least 10 minutes before the slot starts.');
      }

      const menuItems = getMockMenuState();
      const orderItems = (items || []).map((entry) => {
        const menuItem = menuItems.find((m) => m.id === Number(entry.itemId));
        if (!menuItem || !menuItem.is_available) {
          throw new Error(`${entry.name || 'An item'} is currently unavailable.`);
        }
        const qty = Math.max(1, Number(entry.quantity) || 1);
        return {
          item_id: menuItem.id,
          name: menuItem.name,
          quantity: qty,
          price: menuItem.price,
          load_units: menuItem.load_units,
        };
      });

      if (orderItems.length === 0) {
        throw new Error('Your cart is empty.');
      }

      const totalAmount = orderItems.reduce((sum, i) => sum + i.price * i.quantity, 0);
      const totalLoad = orderItems.reduce((sum, i) => sum + i.load_units * i.quantity, 0);

      if (slot.current_load + totalLoad > slot.max_load) {
        throw new Error('Selected slot cannot accommodate your order load. Please pick another slot.');
      }

      slot.current_load += totalLoad;
      if (slot.current_load >= slot.max_load) {
        slot.status = 'FULL';
      }
      saveMockSlotsState(slots);

      const currentUser = typeof getCurrentUser === 'function' ? getCurrentUser() : null;
      const orders = getMockOrdersState();
      const nextId = orders.reduce((max, o) => Math.max(max, o.id), 100) + 1;
      const newOrder = {
        id: nextId,
        user_id: currentUser?.id || 1,
        student_name: currentUser?.name || 'Student',
        status: 'PLACED',
        slot_id: slot.id,
        slot_start: slot.start_time,
        slot_end: slot.end_time,
        items: orderItems,
        total_amount: totalAmount,
        total_load: totalLoad,
        token_number: null,
        pickup_code: null,
        estimated_ready: null,
        created_at: new Date().toISOString(),
      };

      orders.push(newOrder);
      saveStoredJson(MOCK_ORDERS_KEY, orders);

      addMockNotification({
        title: `Order #${nextId} Placed`,
        message: `Pre-order for ${formatTime12h(slot.start_time)} - ${formatTime12h(slot.end_time)} submitted and awaiting manager acceptance.`,
        type: 'PLACED',
      });

      return newOrder;
    }

    return request('/orders', {
      method: 'POST',
      body: JSON.stringify({ slot_id: slotId, items }),
    });
  }

  async function payOrder(orderId, paymentMethod) {
    if (USE_MOCK) {
      await delay(220);
      const orders = getMockOrdersState();
      const order = orders.find((o) => o.id === Number(orderId));
      if (!order) throw new Error('Order not found.');
      if (order.status !== 'ACCEPTED') {
        throw new Error('Only accepted orders can be paid.');
      }

      const maxToken = orders.reduce((max, o) => Math.max(max, o.token_number || 0), 12);
      const tokenNumber = maxToken + 1;
      const pickupCode = String(Math.floor(1000 + Math.random() * 9000));
      const estMinutes = Math.min(parseHHMM(order.slot_end), parseHHMM(order.slot_start) + 10);

      order.status = 'PAID';
      order.payment_method = paymentMethod || 'UPI';
      order.token_number = tokenNumber;
      order.pickup_code = pickupCode;
      order.estimated_ready = formatMinutesHHMM(estMinutes);

      saveStoredJson(MOCK_ORDERS_KEY, orders);

      addMockNotification({
        title: `Payment Confirmed — Token #${tokenNumber}`,
        message: `Order #${order.id} paid via ${order.payment_method}. Pickup code: ${pickupCode}.`,
        type: 'PAID',
      });

      return order;
    }

    return request(`/orders/${orderId}/pay`, {
      method: 'POST',
      body: JSON.stringify({ payment_method: paymentMethod }),
    });
  }

  async function respondCounterOffer(orderId, accept) {
    if (USE_MOCK) {
      await delay(200);
      const orders = getMockOrdersState();
      const order = orders.find((o) => o.id === Number(orderId));
      if (!order) throw new Error('Order not found.');
      if (order.status !== 'COUNTER_OFFERED') {
        throw new Error('Counter-offer is no longer pending.');
      }

      if (accept) {
        if (order.counter_offer_expires_at && Date.now() > order.counter_offer_expires_at) {
          throw new Error('This counter-offer has expired.');
        }
        order.status = 'ACCEPTED';
        order.slot_id = order.offered_slot_id || order.slot_id;
        order.slot_start = order.offered_slot_start || order.slot_start;
        order.slot_end = order.offered_slot_end || order.slot_end;

        const slots = getMockSlotsState();
        const newSlot = slots.find((s) => s.id === Number(order.slot_id));
        if (newSlot) {
          newSlot.current_load = Number(newSlot.current_load) + Number(order.total_load || 0);
          if (newSlot.current_load >= newSlot.max_load) newSlot.status = 'FULL';
          saveMockSlotsState(slots);
        }

        addMockNotification({
          title: `Counter-Offer Accepted — Order #${order.id}`,
          message: `Slot updated to ${formatTime12h(order.slot_start)} - ${formatTime12h(order.slot_end)}. Complete payment to get your token.`,
          type: 'ACCEPTED',
        });
      } else {
        order.status = 'CANCELLED';
        addMockNotification({
          title: `Counter-Offer Declined — Order #${order.id}`,
          message: 'Your order was cancelled after declining the alternate pickup slot.',
          type: 'CANCELLED',
        });
      }

      saveStoredJson(MOCK_ORDERS_KEY, orders);
      return order;
    }

    return request(`/orders/${orderId}/counter-offer`, {
      method: 'POST',
      body: JSON.stringify({ action: accept ? 'ACCEPT' : 'DECLINE' }),
    });
  }

  async function cancelOrder(orderId) {
    if (USE_MOCK) {
      await delay(180);
      const orders = getMockOrdersState();
      const order = orders.find((o) => o.id === Number(orderId));
      if (!order) throw new Error('Order not found.');
      if (order.status !== 'PLACED') {
        throw new Error('Only orders in PLACED status can be cancelled.');
      }

      order.status = 'CANCELLED';
      saveStoredJson(MOCK_ORDERS_KEY, orders);
      releaseSlotLoad(order.slot_id, order.total_load);

      addMockNotification({
        title: `Order #${order.id} Cancelled`,
        message: 'Your pre-order was cancelled and the slot capacity has been released.',
        type: 'CANCELLED',
      });

      return order;
    }

    return request(`/orders/${orderId}/cancel`, {
      method: 'POST',
    });
  }

  async function getQueue(orderId) {
    if (USE_MOCK) {
      await delay(150);
      const currentUser = typeof getCurrentUser === 'function' ? getCurrentUser() : null;
      const orders = getMockOrdersState();
      const activePaidOrders = orders.filter(
        (o) =>
          (!currentUser?.id || o.user_id === currentUser.id) &&
          ['PAID', 'PREPARING', 'READY'].includes(o.status)
      );

      if (activePaidOrders.length === 0) {
        return { activeOrders: [], currentQueue: null };
      }

      const selected =
        activePaidOrders.find((o) => o.id === Number(orderId)) || activePaidOrders[0];

      const baseTokens =
        typeof MOCK_QUEUE_TOKENS !== 'undefined'
          ? JSON.parse(JSON.stringify(MOCK_QUEUE_TOKENS))
          : [];

      let slotTokens = baseTokens
        .filter((t) => t.slot_start === selected.slot_start)
        .map((t) => {
          const matchingOrder = orders.find((o) => o.id === t.order_id);
          return {
            token_number: t.token_number,
            status: matchingOrder ? matchingOrder.status : t.status,
            is_mine: t.order_id === selected.id || t.token_number === selected.token_number,
          };
        });

      if (!slotTokens.some((t) => t.token_number === selected.token_number)) {
        slotTokens = [
          { token_number: Math.max(1, selected.token_number - 3), status: 'PREPARING', is_mine: false },
          { token_number: Math.max(2, selected.token_number - 2), status: 'PREPARING', is_mine: false },
          { token_number: Math.max(3, selected.token_number - 1), status: 'PAID', is_mine: false },
          { token_number: selected.token_number, status: selected.status, is_mine: true },
        ];
      }

      slotTokens.sort((a, b) => a.token_number - b.token_number);

      const ordersAhead = slotTokens.filter(
        (t) =>
          t.token_number < selected.token_number &&
          ['PAID', 'PREPARING'].includes(t.status)
      ).length;

      return {
        activeOrders: activePaidOrders.map((o) => ({
          id: o.id,
          token_number: o.token_number,
          slot_start: o.slot_start,
          slot_end: o.slot_end,
        })),
        currentQueue: {
          order_id: selected.id,
          slot_start: selected.slot_start,
          slot_end: selected.slot_end,
          your_token: selected.token_number,
          your_status: selected.status,
          pickup_code: selected.pickup_code,
          orders_ahead: ordersAhead,
          estimated_ready: selected.estimated_ready || selected.slot_end,
          tokens: slotTokens,
        },
      };
    }

    const query = orderId ? `?orderId=${encodeURIComponent(orderId)}` : '';
    return request(`/orders/queue${query}`);
  }

  async function getNotifications(options = {}) {
    if (USE_MOCK) {
      if (!options.silent) await delay(150);
      const notifications = getMockNotifsState();
      const unreadCount = notifications.filter((n) => !n.is_read).length;
      return { notifications, unreadCount };
    }
    return request('/notifications');
  }

  async function markNotificationRead(id) {
    if (USE_MOCK) {
      await delay(100);
      const notifications = getMockNotifsState();
      const target = notifications.find((n) => n.id === Number(id));
      if (target) {
        target.is_read = true;
        saveStoredJson(MOCK_NOTIFS_KEY, notifications);
      }
      return {
        notifications,
        unreadCount: notifications.filter((n) => !n.is_read).length,
      };
    }
    return request(`/notifications/${id}/read`, { method: 'PATCH' });
  }

  async function markAllNotificationsRead() {
    if (USE_MOCK) {
      await delay(120);
      const notifications = getMockNotifsState().map((n) => ({ ...n, is_read: true }));
      saveStoredJson(MOCK_NOTIFS_KEY, notifications);
      return { notifications, unreadCount: 0 };
    }
    return request('/notifications/read-all', { method: 'PATCH' });
  }

  // ---------- Manager Endpoints ----------
  async function getManagerDashboard() {
    if (USE_MOCK) {
      await delay(180);
      const orders = getMockOrdersState();
      const slots = getMockSlotsState();
      const { nowMinutes, isSimulatedClock } = getEffectiveNowMinutes();

      const pending = orders.filter((o) => o.status === 'PLACED').length;
      const preparing = orders.filter((o) => o.status === 'PREPARING').length;
      const ready = orders.filter((o) => o.status === 'READY').length;
      const collectedToday = orders.filter((o) => o.status === 'COLLECTED').length;
      const totalSalesToday = orders
        .filter((o) => ['PAID', 'PREPARING', 'READY', 'COLLECTED'].includes(o.status))
        .reduce((sum, o) => sum + Number(o.total_amount || 0), 0);

      // Find active/next relevant slot
      const currentSlot =
        slots.find(
          (s) => parseHHMM(s.start_time) <= nowMinutes && parseHHMM(s.end_time) > nowMinutes
        ) ||
        slots.find((s) => parseHHMM(s.start_time) >= nowMinutes) ||
        slots[0] ||
        null;

      const upcomingOrders = sortOrdersBySlotAndCreated(
        orders.filter((o) =>
          ['PLACED', 'COUNTER_OFFERED', 'ACCEPTED', 'PAID', 'PREPARING', 'READY'].includes(
            o.status
          )
        )
      ).slice(0, 5);

      return {
        stats: {
          pending,
          preparing,
          ready,
          collectedToday,
          totalSalesToday,
        },
        currentSlot,
        isSimulatedClock,
        nowLabel: formatMinutesHHMM(nowMinutes),
        upcomingOrders,
      };
    }

    return request('/manager/dashboard');
  }

  async function getManagerOrders(statusFilter = 'ALL') {
    if (USE_MOCK) {
      await delay(170);
      const orders = getMockOrdersState();
      const normalized = String(statusFilter || 'ALL').toUpperCase();
      const filtered =
        normalized === 'ALL'
          ? orders
          : orders.filter((o) => o.status === normalized);
      return sortOrdersBySlotAndCreated(filtered);
    }

    const query =
      statusFilter && statusFilter !== 'ALL'
        ? `?status=${encodeURIComponent(statusFilter)}`
        : '';
    return request(`/manager/orders${query}`);
  }

  async function getNearestFreeSlots(excludeSlotId, requiredLoad = 1) {
    if (USE_MOCK) {
      const slots = getMockSlotsState();
      const { nowMinutes } = getEffectiveNowMinutes();
      return slots
        .filter((s) => {
          const remaining = Number(s.max_load) - Number(s.current_load);
          return (
            s.id !== Number(excludeSlotId) &&
            s.status === 'OPEN' &&
            parseHHMM(s.start_time) >= nowMinutes &&
            remaining >= Number(requiredLoad || 1)
          );
        })
        .slice(0, 6);
    }
    return request(`/manager/slots/nearest?exclude=${encodeURIComponent(excludeSlotId)}&load=${encodeURIComponent(requiredLoad)}`);
  }

  async function managerAcceptOrder(orderId) {
    if (USE_MOCK) {
      await delay(180);
      const orders = getMockOrdersState();
      const order = orders.find((o) => o.id === Number(orderId));
      if (!order) throw new Error('Order not found.');
      if (order.status !== 'PLACED') {
        throw new Error('Only PLACED orders can be accepted.');
      }
      order.status = 'ACCEPTED';
      saveStoredJson(MOCK_ORDERS_KEY, orders);

      if (order.user_id === 1) {
        addMockNotification({
          title: `Order #${order.id} Accepted`,
          message: `Your order for ${formatTime12h(order.slot_start)} - ${formatTime12h(order.slot_end)} is accepted. Please pay to get your token.`,
          type: 'ACCEPTED',
        });
      }
      return order;
    }

    return request(`/manager/orders/${orderId}/accept`, { method: 'POST' });
  }

  async function managerRejectOrder(orderId, reason) {
    if (USE_MOCK) {
      await delay(180);
      const orders = getMockOrdersState();
      const order = orders.find((o) => o.id === Number(orderId));
      if (!order) throw new Error('Order not found.');
      if (order.status !== 'PLACED') {
        throw new Error('Only PLACED orders can be rejected.');
      }
      order.status = 'REJECTED';
      order.reject_reason = reason || 'Rejected by canteen manager.';
      saveStoredJson(MOCK_ORDERS_KEY, orders);
      releaseSlotLoad(order.slot_id, order.total_load);

      if (order.user_id === 1) {
        addMockNotification({
          title: `Order #${order.id} Rejected`,
          message: order.reject_reason,
          type: 'REJECTED',
        });
      }
      return order;
    }

    return request(`/manager/orders/${orderId}/reject`, {
      method: 'POST',
      body: JSON.stringify({ reason }),
    });
  }

  async function managerCounterOfferOrder(orderId, offeredSlotId, message) {
    if (USE_MOCK) {
      await delay(200);
      const orders = getMockOrdersState();
      const slots = getMockSlotsState();
      const order = orders.find((o) => o.id === Number(orderId));
      const offeredSlot = slots.find((s) => s.id === Number(offeredSlotId));

      if (!order) throw new Error('Order not found.');
      if (!offeredSlot || offeredSlot.status !== 'OPEN') {
        throw new Error('Selected alternate slot is unavailable.');
      }
      if (!['PLACED', 'ACCEPTED'].includes(order.status)) {
        throw new Error('Cannot counter-offer this order in its current status.');
      }

      releaseSlotLoad(order.slot_id, order.total_load);

      order.status = 'COUNTER_OFFERED';
      order.offered_slot_id = offeredSlot.id;
      order.offered_slot_start = offeredSlot.start_time;
      order.offered_slot_end = offeredSlot.end_time;
      order.manager_message =
        String(message || '').trim() ||
        `Can we move your pickup to ${formatTime12h(offeredSlot.start_time)} - ${formatTime12h(offeredSlot.end_time)}?`;
      order.counter_offer_expires_at = Date.now() + 5 * 60 * 1000;

      saveStoredJson(MOCK_ORDERS_KEY, orders);

      if (order.user_id === 1) {
        addMockNotification({
          title: `Counter-offer for Order #${order.id}`,
          message: `Manager offered ${formatTime12h(offeredSlot.start_time)} - ${formatTime12h(offeredSlot.end_time)}. Respond within 5 minutes.`,
          type: 'COUNTER_OFFERED',
        });
      }
      return order;
    }

    return request(`/manager/orders/${orderId}/counter-offer`, {
      method: 'POST',
      body: JSON.stringify({ offered_slot_id: offeredSlotId, message }),
    });
  }

  async function managerUpdateOrderStatus(orderId, nextStatus, pickupCode) {
    if (USE_MOCK) {
      await delay(180);
      const orders = getMockOrdersState();
      const order = orders.find((o) => o.id === Number(orderId));
      if (!order) throw new Error('Order not found.');

      const validTransitions = {
        PAID: 'PREPARING',
        PREPARING: 'READY',
        READY: 'COLLECTED',
      };

      if (validTransitions[order.status] !== nextStatus) {
        throw new Error(`Invalid transition from ${order.status} to ${nextStatus}.`);
      }

      if (nextStatus === 'COLLECTED') {
        const entered = String(pickupCode || '').trim();
        if (!/^\d{4}$/.test(entered)) {
          throw new Error('Enter a valid 4-digit pickup code.');
        }
        if (entered !== String(order.pickup_code)) {
          throw new Error('Pickup code does not match this order.');
        }
      }

      order.status = nextStatus;
      saveStoredJson(MOCK_ORDERS_KEY, orders);

      if (order.user_id === 1) {
        addMockNotification({
          title: `Order #${order.id} is ${nextStatus}`,
          message:
            nextStatus === 'READY'
              ? `Token #${order.token_number} is ready for pickup! Show code ${order.pickup_code}.`
              : `Your order status updated to ${nextStatus}.`,
          type: nextStatus,
        });
      }
      return order;
    }

    return request(`/manager/orders/${orderId}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status: nextStatus, pickup_code: pickupCode }),
    });
  }

  // ---------- Manager Menu CRUD ----------
  async function createMenuItem(payload) {
    if (USE_MOCK) {
      await delay(180);
      const items = getMockMenuState();
      const nextId = items.reduce((max, i) => Math.max(max, i.id), 0) + 1;
      const newItem = {
        id: nextId,
        name: String(payload.name || '').trim(),
        category: payload.category,
        price: Number(payload.price),
        prep_minutes: Number(payload.prep_minutes),
        load_units: Number(payload.load_units),
        is_available: payload.is_available !== false,
      };
      items.push(newItem);
      saveStoredJson(MOCK_MENU_KEY, items);
      return newItem;
    }

    return request('/manager/menu', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  async function updateMenuItem(id, payload) {
    if (USE_MOCK) {
      await delay(180);
      const items = getMockMenuState();
      const idx = items.findIndex((i) => i.id === Number(id));
      if (idx === -1) throw new Error('Menu item not found.');

      items[idx] = {
        ...items[idx],
        name: String(payload.name ?? items[idx].name).trim(),
        category: payload.category ?? items[idx].category,
        price: Number(payload.price ?? items[idx].price),
        prep_minutes: Number(payload.prep_minutes ?? items[idx].prep_minutes),
        load_units: Number(payload.load_units ?? items[idx].load_units),
        is_available:
          typeof payload.is_available === 'boolean'
            ? payload.is_available
            : items[idx].is_available,
      };
      saveStoredJson(MOCK_MENU_KEY, items);
      return items[idx];
    }

    return request(`/manager/menu/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  }

  async function deleteMenuItem(id) {
    if (USE_MOCK) {
      await delay(160);
      const items = getMockMenuState().filter((i) => i.id !== Number(id));
      saveStoredJson(MOCK_MENU_KEY, items);
      return { success: true };
    }

    return request(`/manager/menu/${id}`, { method: 'DELETE' });
  }

  async function toggleMenuItemAvailability(id, isAvailable) {
    return updateMenuItem(id, { is_available: isAvailable });
  }

  // ---------- Manager Slots ----------
  async function getManagerSlots(dateStr) {
    const targetDate = dateStr || getTodayISO();
    if (USE_MOCK) {
      await delay(160);
      const slots = getMockSlotsState(targetDate);
      const orders = targetDate === getTodayISO() ? getMockOrdersState() : [];
      const activeStatuses = ['PLACED', 'ACCEPTED', 'PAID', 'PREPARING'];

      const enriched = slots.map((slot) => {
        const activeOrders = orders.filter(
          (o) => o.slot_id === slot.id && activeStatuses.includes(o.status)
        );
        return {
          ...slot,
          active_order_count: activeOrders.length,
        };
      });

      return { date: targetDate, slots: enriched };
    }

    return request(`/manager/slots?date=${encodeURIComponent(targetDate)}`);
  }

  async function generateSlots({ date, startTime, endTime, defaultCapacity }) {
    const targetDate = date || getTodayISO();
    if (USE_MOCK) {
      await delay(200);
      const startMins = parseHHMM(startTime);
      const endMins = parseHHMM(endTime);
      const capacity = Math.max(1, Number(defaultCapacity) || 20);

      if (endMins <= startMins) {
        throw new Error('End time must be after start time.');
      }

      const existing = getMockSlotsState(targetDate);
      let nextId = existing.reduce((max, s) => Math.max(max, s.id), 0) + 1;
      let createdCount = 0;

      for (let m = startMins; m + 15 <= endMins; m += 15) {
        const sTime = formatMinutesHHMM(m);
        const eTime = formatMinutesHHMM(m + 15);
        const alreadyExists = existing.some((s) => s.start_time === sTime);
        if (!alreadyExists) {
          existing.push({
            id: nextId++,
            start_time: sTime,
            end_time: eTime,
            max_load: capacity,
            current_load: 0,
            status: 'OPEN',
          });
          createdCount++;
        }
      }

      existing.sort((a, b) => parseHHMM(a.start_time) - parseHHMM(b.start_time));
      saveMockSlotsState(existing, targetDate);
      return { createdCount, slots: existing };
    }

    return request('/manager/slots/generate', {
      method: 'POST',
      body: JSON.stringify({
        date: targetDate,
        start_time: startTime,
        end_time: endTime,
        step_minutes: 15,
        default_capacity: defaultCapacity,
      }),
    });
  }

  async function updateSlotCapacity(slotId, dateStr, maxLoad) {
    const targetDate = dateStr || getTodayISO();
    if (USE_MOCK) {
      await delay(150);
      const slots = getMockSlotsState(targetDate);
      const slot = slots.find((s) => s.id === Number(slotId));
      if (!slot) throw new Error('Slot not found.');

      const nextCap = Math.max(1, Number(maxLoad) || 1);
      slot.max_load = nextCap;
      if (slot.status !== 'CLOSED') {
        slot.status = slot.current_load >= nextCap ? 'FULL' : 'OPEN';
      }
      saveMockSlotsState(slots, targetDate);
      return slot;
    }

    return request(`/manager/slots/${slotId}`, {
      method: 'PATCH',
      body: JSON.stringify({ date: targetDate, max_load: maxLoad }),
    });
  }

  async function toggleSlotStatus(slotId, dateStr) {
    const targetDate = dateStr || getTodayISO();
    if (USE_MOCK) {
      await delay(190);
      const slots = getMockSlotsState(targetDate);
      const slot = slots.find((s) => s.id === Number(slotId));
      if (!slot) throw new Error('Slot not found.');

      let convertedCount = 0;

      if (slot.status === 'CLOSED') {
        slot.status = slot.current_load >= slot.max_load ? 'FULL' : 'OPEN';
      } else {
        slot.status = 'CLOSED';

        if (targetDate === getTodayISO()) {
          const orders = getMockOrdersState();
          const activeStatuses = ['PLACED', 'ACCEPTED', 'PAID', 'PREPARING'];
          const affectedOrders = orders.filter(
            (o) => o.slot_id === slot.id && activeStatuses.includes(o.status)
          );

          const fallbackSlot =
            slots.find(
              (s) =>
                s.id !== slot.id &&
                s.status === 'OPEN' &&
                parseHHMM(s.start_time) > parseHHMM(slot.start_time)
            ) ||
            slots.find((s) => s.id !== slot.id && s.status === 'OPEN');

          affectedOrders.forEach((order) => {
            order.status = 'COUNTER_OFFERED';
            if (fallbackSlot) {
              order.offered_slot_id = fallbackSlot.id;
              order.offered_slot_start = fallbackSlot.start_time;
              order.offered_slot_end = fallbackSlot.end_time;
              order.manager_message = `The ${formatTime12h(slot.start_time)} slot was closed by the canteen. Nearest open slot ${formatTime12h(fallbackSlot.start_time)} - ${formatTime12h(fallbackSlot.end_time)} is offered.`;
            } else {
              order.manager_message = `The ${formatTime12h(slot.start_time)} slot was closed by the canteen.`;
            }
            order.counter_offer_expires_at = Date.now() + 5 * 60 * 1000;
            convertedCount++;

            if (order.user_id === 1) {
              addMockNotification({
                title: `Slot Closed — Counter-offer for #${order.id}`,
                message: order.manager_message,
                type: 'COUNTER_OFFERED',
              });
            }
          });

          if (convertedCount > 0) {
            saveStoredJson(MOCK_ORDERS_KEY, orders);
          }
        }
      }

      saveMockSlotsState(slots, targetDate);
      return { slot, convertedCount };
    }

    return request(`/manager/slots/${slotId}/toggle`, {
      method: 'POST',
      body: JSON.stringify({ date: targetDate }),
    });
  }

  // ---------- Manager Reports ----------
  async function getReports() {
    if (USE_MOCK) {
      await delay(180);
      const orders = getMockOrdersState();
      const todayISO = getTodayISO();
      const todayPaidOrders = orders.filter((o) =>
        ['PAID', 'PREPARING', 'READY', 'COLLECTED'].includes(o.status)
      );
      const todayCollected = orders.filter((o) => o.status === 'COLLECTED').length;
      const todayCancelled = orders.filter((o) =>
        ['CANCELLED', 'REJECTED', 'NO_SHOW'].includes(o.status)
      ).length;
      const todayRevenue = todayPaidOrders.reduce(
        (sum, o) => sum + Number(o.total_amount || 0),
        0
      );

      const dailySales = [
        ...(typeof MOCK_DAILY_SALES !== 'undefined' ? MOCK_DAILY_SALES : []),
        {
          date: todayISO,
          label: 'Today (Live)',
          total_orders: orders.length,
          collected_orders: todayCollected,
          cancelled_no_show: todayCancelled,
          revenue: todayRevenue,
        },
      ];

      const topItems =
        typeof MOCK_TOP_ITEMS !== 'undefined'
          ? JSON.parse(JSON.stringify(MOCK_TOP_ITEMS))
          : [];

      return { dailySales, topItems };
    }

    return request('/manager/reports');
  }

  return {
    getTodayISO,
    request,
    login,
    register,
    getMenu,
    getSlots,
    getOrders,
    placeOrder,
    payOrder,
    respondCounterOffer,
    cancelOrder,
    getQueue,
    getNotifications,
    markNotificationRead,
    markAllNotificationsRead,
    getManagerDashboard,
    getManagerOrders,
    getNearestFreeSlots,
    managerAcceptOrder,
    managerRejectOrder,
    managerCounterOfferOrder,
    managerUpdateOrderStatus,
    createMenuItem,
    updateMenuItem,
    deleteMenuItem,
    toggleMenuItemAvailability,
    getManagerSlots,
    generateSlots,
    updateSlotCapacity,
    toggleSlotStatus,
    getReports,
  };
})();
