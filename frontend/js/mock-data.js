// Mock data for frontend-only testing (student + manager)

const MOCK_USERS = [
  {
    id: 1,
    name: 'Aarav Sharma',
    email: 'student@canteen.com',
    phone: '9876543210',
    password: 'student123',
    role: 'student',
    unreadNotifications: 2,
  },
  {
    id: 2,
    name: 'Rajesh Nair',
    email: 'manager@canteen.com',
    phone: '9876501234',
    password: 'manager123',
    role: 'manager',
    unreadNotifications: 3,
  },
];

const MOCK_CATEGORIES = [
  'Breakfast',
  'Snacks & Chaat',
  'Meals & Combos',
  'Beverages',
  'Desserts & Bakery',
];

const MOCK_MENU_ITEMS = [
  { id: 1, name: 'Masala Dosa', category: 'Breakfast', price: 55, prep_minutes: 8, load_units: 2, is_available: true },
  { id: 2, name: 'Idli Sambar (2 pcs)', category: 'Breakfast', price: 40, prep_minutes: 5, load_units: 1, is_available: true },
  { id: 3, name: 'Kanda Poha with Sev', category: 'Breakfast', price: 30, prep_minutes: 4, load_units: 1, is_available: true },
  { id: 4, name: 'Aloo Paratha & Curd', category: 'Breakfast', price: 60, prep_minutes: 10, load_units: 2, is_available: true },

  { id: 5, name: 'Punjabi Samosa (2 pcs)', category: 'Snacks & Chaat', price: 25, prep_minutes: 3, load_units: 1, is_available: true },
  { id: 6, name: 'Mumbai Vada Pav', category: 'Snacks & Chaat', price: 25, prep_minutes: 4, load_units: 1, is_available: true },
  { id: 7, name: 'Veg Grilled Sandwich', category: 'Snacks & Chaat', price: 50, prep_minutes: 7, load_units: 2, is_available: true },
  { id: 8, name: 'Paneer Puff', category: 'Snacks & Chaat', price: 35, prep_minutes: 4, load_units: 1, is_available: false },
  { id: 9, name: 'Dahi Papdi Chaat', category: 'Snacks & Chaat', price: 45, prep_minutes: 5, load_units: 1, is_available: true },

  { id: 10, name: 'Chole Bhature', category: 'Meals & Combos', price: 75, prep_minutes: 10, load_units: 3, is_available: true },
  { id: 11, name: 'Rajma Chawal Bowl', category: 'Meals & Combos', price: 80, prep_minutes: 7, load_units: 2, is_available: true },
  { id: 12, name: 'Paneer Butter Masala & 2 Roti', category: 'Meals & Combos', price: 110, prep_minutes: 12, load_units: 3, is_available: true },
  { id: 13, name: 'Veg Dum Biryani with Raita', category: 'Meals & Combos', price: 95, prep_minutes: 8, load_units: 2, is_available: true },
  { id: 14, name: 'Masala Maggi', category: 'Meals & Combos', price: 40, prep_minutes: 6, load_units: 1, is_available: false },

  { id: 15, name: 'Cutting Masala Chai', category: 'Beverages', price: 15, prep_minutes: 3, load_units: 1, is_available: true },
  { id: 16, name: 'South Indian Filter Coffee', category: 'Beverages', price: 25, prep_minutes: 4, load_units: 1, is_available: true },
  { id: 17, name: 'Cold Coffee', category: 'Beverages', price: 50, prep_minutes: 5, load_units: 1, is_available: true },
  { id: 18, name: 'Mango Lassi', category: 'Beverages', price: 45, prep_minutes: 4, load_units: 1, is_available: true },

  { id: 19, name: 'Hot Gulab Jamun (2 pcs)', category: 'Desserts & Bakery', price: 35, prep_minutes: 3, load_units: 1, is_available: true },
  { id: 20, name: 'Walnut Chocolate Brownie', category: 'Desserts & Bakery', price: 55, prep_minutes: 4, load_units: 1, is_available: false },
];

// 15-minute pickup slots from 10:00 AM to 5:00 PM (28 slots)
const MOCK_SLOTS = (() => {
  const slots = [];
  let id = 1;
  for (let mins = 10 * 60; mins < 17 * 60; mins += 15) {
    const startH = String(Math.floor(mins / 60)).padStart(2, '0');
    const startM = String(mins % 60).padStart(2, '0');
    const endMins = mins + 15;
    const endH = String(Math.floor(endMins / 60)).padStart(2, '0');
    const endM = String(endMins % 60).padStart(2, '0');
    const startTime = `${startH}:${startM}`;
    const endTime = `${endH}:${endM}`;

    let status = 'OPEN';
    let currentLoad = 4;
    const maxLoad = 20;

    if (startTime === '12:30' || startTime === '13:30' || startTime === '14:15') {
      status = 'FULL';
      currentLoad = maxLoad;
    } else if (startTime === '15:30' || startTime === '15:45') {
      status = 'CLOSED';
      currentLoad = 0;
    } else if (startTime === '13:15' || startTime === '13:45') {
      currentLoad = 12;
    } else if (startTime === '14:00') {
      currentLoad = 9;
    }

    slots.push({
      id: id++,
      start_time: startTime,
      end_time: endTime,
      max_load: maxLoad,
      current_load: currentLoad,
      status,
    });
  }
  return slots;
})();

const MOCK_INITIAL_ORDERS = [
  {
    id: 101,
    user_id: 3,
    student_name: 'Diya Menon',
    status: 'COLLECTED',
    slot_id: 11,
    slot_start: '12:30',
    slot_end: '12:45',
    items: [
      { item_id: 12, name: 'Paneer Butter Masala & 2 Roti', quantity: 1, price: 110, load_units: 3 },
      { item_id: 15, name: 'Cutting Masala Chai', quantity: 1, price: 15, load_units: 1 },
    ],
    total_amount: 125,
    total_load: 4,
    token_number: 7,
    pickup_code: '1942',
    estimated_ready: '12:40',
    payment_method: 'UPI',
    created_at: '2026-11-30T11:55:00',
  },
  {
    id: 102,
    user_id: 4,
    student_name: 'Rohan Kulkarni',
    status: 'READY',
    slot_id: 15,
    slot_start: '13:30',
    slot_end: '13:45',
    items: [
      { item_id: 5, name: 'Punjabi Samosa (2 pcs)', quantity: 2, price: 25, load_units: 1 },
      { item_id: 16, name: 'South Indian Filter Coffee', quantity: 1, price: 25, load_units: 1 },
    ],
    total_amount: 75,
    total_load: 3,
    token_number: 9,
    pickup_code: '3142',
    estimated_ready: '13:38',
    payment_method: 'UPI',
    created_at: '2026-11-30T12:35:00',
  },
  {
    id: 103,
    user_id: 5,
    student_name: 'Sneha Verma',
    status: 'PREPARING',
    slot_id: 15,
    slot_start: '13:30',
    slot_end: '13:45',
    items: [
      { item_id: 13, name: 'Veg Dum Biryani with Raita', quantity: 1, price: 95, load_units: 2 },
    ],
    total_amount: 95,
    total_load: 2,
    token_number: 11,
    pickup_code: '7721',
    estimated_ready: '13:42',
    payment_method: 'Card',
    created_at: '2026-11-30T12:41:00',
  },
  {
    id: 104,
    user_id: 1,
    student_name: 'Aarav Sharma',
    status: 'PAID',
    slot_id: 15,
    slot_start: '13:30',
    slot_end: '13:45',
    items: [
      { item_id: 1, name: 'Masala Dosa', quantity: 1, price: 55, load_units: 2 },
      { item_id: 15, name: 'Cutting Masala Chai', quantity: 1, price: 15, load_units: 1 },
    ],
    total_amount: 70,
    total_load: 3,
    token_number: 12,
    pickup_code: '4829',
    estimated_ready: '13:40',
    payment_method: 'UPI',
    created_at: '2026-11-30T12:48:00',
  },
  {
    id: 105,
    user_id: 1,
    student_name: 'Aarav Sharma',
    status: 'ACCEPTED',
    slot_id: 17,
    slot_start: '14:00',
    slot_end: '14:15',
    items: [
      { item_id: 10, name: 'Chole Bhature', quantity: 1, price: 75, load_units: 3 },
      { item_id: 18, name: 'Mango Lassi', quantity: 1, price: 45, load_units: 1 },
    ],
    total_amount: 120,
    total_load: 4,
    token_number: null,
    pickup_code: null,
    estimated_ready: null,
    created_at: '2026-11-30T12:55:00',
  },
  {
    id: 106,
    user_id: 1,
    student_name: 'Aarav Sharma',
    status: 'COUNTER_OFFERED',
    slot_id: 14,
    slot_start: '13:15',
    slot_end: '13:30',
    offered_slot_id: 16,
    offered_slot_start: '13:45',
    offered_slot_end: '14:00',
    manager_message: 'The 1:15 PM sandwich grill is at peak capacity. We can prepare yours fresh for 1:45 PM.',
    counter_offer_ttl_seconds: 300,
    items: [
      { item_id: 7, name: 'Veg Grilled Sandwich', quantity: 2, price: 50, load_units: 2 },
      { item_id: 17, name: 'Cold Coffee', quantity: 1, price: 50, load_units: 1 },
    ],
    total_amount: 150,
    total_load: 5,
    token_number: null,
    pickup_code: null,
    estimated_ready: null,
    created_at: '2026-11-30T13:01:00',
  },
  {
    id: 107,
    user_id: 1,
    student_name: 'Aarav Sharma',
    status: 'PLACED',
    slot_id: 19,
    slot_start: '14:30',
    slot_end: '14:45',
    items: [
      { item_id: 11, name: 'Rajma Chawal Bowl', quantity: 1, price: 80, load_units: 2 },
      { item_id: 19, name: 'Hot Gulab Jamun (2 pcs)', quantity: 1, price: 35, load_units: 1 },
    ],
    total_amount: 115,
    total_load: 3,
    token_number: null,
    pickup_code: null,
    estimated_ready: null,
    created_at: '2026-11-30T13:05:00',
  },
  {
    id: 108,
    user_id: 6,
    student_name: 'Kabir Patel',
    status: 'PLACED',
    slot_id: 16,
    slot_start: '13:45',
    slot_end: '14:00',
    items: [
      { item_id: 6, name: 'Mumbai Vada Pav', quantity: 2, price: 25, load_units: 1 },
      { item_id: 15, name: 'Cutting Masala Chai', quantity: 2, price: 15, load_units: 1 },
    ],
    total_amount: 80,
    total_load: 4,
    token_number: null,
    pickup_code: null,
    estimated_ready: null,
    created_at: '2026-11-30T13:06:00',
  },
];

const MOCK_QUEUE_TOKENS = [
  { token_number: 8, status: 'COLLECTED', slot_start: '13:30', slot_end: '13:45' },
  { token_number: 9, status: 'READY', slot_start: '13:30', slot_end: '13:45', order_id: 102 },
  { token_number: 10, status: 'PREPARING', slot_start: '13:30', slot_end: '13:45' },
  { token_number: 11, status: 'PREPARING', slot_start: '13:30', slot_end: '13:45', order_id: 103 },
  { token_number: 12, status: 'PAID', slot_start: '13:30', slot_end: '13:45', order_id: 104 },
  { token_number: 13, status: 'PAID', slot_start: '13:30', slot_end: '13:45' },
];

const MOCK_INITIAL_NOTIFICATIONS = [
  {
    id: 1,
    title: 'Counter-offer for Order #106',
    message: 'Manager offered pickup slot 1:45 PM - 2:00 PM. Respond within 5 minutes to hold your spot.',
    type: 'COUNTER_OFFERED',
    is_read: false,
    created_at: '1:02 PM',
  },
  {
    id: 2,
    title: 'Order #105 Accepted',
    message: 'Your Chole Bhature & Mango Lassi order is accepted for 2:00 PM - 2:15 PM. Please complete payment.',
    type: 'ACCEPTED',
    is_read: false,
    created_at: '12:57 PM',
  },
  {
    id: 3,
    title: 'Payment Confirmed — Token #12',
    message: 'Order #104 is confirmed for 1:30 PM - 1:45 PM. Show pickup code 4829 at the counter.',
    type: 'PAID',
    is_read: true,
    created_at: '12:50 PM',
  },
  {
    id: 4,
    title: 'Order #101 Collected',
    message: 'Thanks for picking up your order on time! Enjoy your meal.',
    type: 'COLLECTED',
    is_read: true,
    created_at: 'Yesterday, 1:42 PM',
  },
];

const MOCK_DAILY_SALES = [
  { date: '2026-11-24', label: 'Tue, Nov 24', total_orders: 64, collected_orders: 60, cancelled_no_show: 4, revenue: 4680 },
  { date: '2026-11-25', label: 'Wed, Nov 25', total_orders: 72, collected_orders: 69, cancelled_no_show: 3, revenue: 5340 },
  { date: '2026-11-26', label: 'Thu, Nov 26', total_orders: 58, collected_orders: 54, cancelled_no_show: 4, revenue: 4190 },
  { date: '2026-11-27', label: 'Fri, Nov 27', total_orders: 81, collected_orders: 77, cancelled_no_show: 4, revenue: 6120 },
  { date: '2026-11-28', label: 'Sat, Nov 28', total_orders: 45, collected_orders: 43, cancelled_no_show: 2, revenue: 3290 },
  { date: '2026-11-29', label: 'Sun, Nov 29', total_orders: 32, collected_orders: 31, cancelled_no_show: 1, revenue: 2410 },
];

const MOCK_TOP_ITEMS = [
  { item_id: 15, name: 'Cutting Masala Chai', category: 'Beverages', units_sold: 214, revenue: 3210 },
  { item_id: 5, name: 'Punjabi Samosa (2 pcs)', category: 'Snacks & Chaat', units_sold: 168, revenue: 4200 },
  { item_id: 1, name: 'Masala Dosa', category: 'Breakfast', units_sold: 132, revenue: 7260 },
  { item_id: 7, name: 'Veg Grilled Sandwich', category: 'Snacks & Chaat', units_sold: 118, revenue: 5900 },
  { item_id: 10, name: 'Chole Bhature', category: 'Meals & Combos', units_sold: 96, revenue: 7200 },
  { item_id: 13, name: 'Veg Dum Biryani with Raita', category: 'Meals & Combos', units_sold: 84, revenue: 7980 },
  { item_id: 17, name: 'Cold Coffee', category: 'Beverages', units_sold: 79, revenue: 3950 },
];
