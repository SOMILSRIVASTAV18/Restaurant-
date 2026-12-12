import {
  DEFAULT_CATEGORIES,
  DiningTable,
  MenuCategoryDoc,
  MenuItem,
  Offer,
  RestaurantSettings,
} from '../types';

export const HERO_IMAGE_PATH = '/src/assets/images/hero_restaurant_dining_1797018163677.jpg';

export const DISH_IMAGE_PATHS: Record<string, string> = {
  truffle_pasta: '/src/assets/images/dish_truffle_pasta_1797018164876.jpg',
  spiced_tikka: '/src/assets/images/dish_spiced_tikka_platter_1797018164233.jpg',
  woodfired_pizza: '/src/assets/images/dish_woodfired_pizza_1797018164865.jpg',
  artisan_dessert: '/src/assets/images/dish_artisan_dessert_1797018164012.jpg',
};

export const DEFAULT_SETTINGS: RestaurantSettings = {
  restaurantName: 'Saffron & Stone',
  tagline: 'Wood-Fired Kitchen & Contemporary Dining',
  description:
    'Seasonal plates crafted over open oak embers, handmade pasta, and artisanal sourdough—served to your table or counter.',
  address: '42 Courtyard Avenue, Indiranagar, Bengaluru 560038',
  phone: '+91 80 4123 8890',
  email: 'reservations@saffronandstone.in',
  upiId: 'saffronstone@okaxis',
  upiPayeeName: 'Saffron & Stone Kitchen',
  currencySymbol: '₹',
  taxRatePercent: 0,
  serviceChargePercent: 0,
  openingHours: 'Daily · 11:30 AM – 11:00 PM',
  receiptFooter: 'All menu prices are inclusive of taxes. Thank you for dining with us.',
  logoUrl: '',
  pickupEnabled: true,
  deliveryEnabled: true,
};

export const STARTER_CATEGORIES: Omit<MenuCategoryDoc, 'createdAt' | 'updatedAt'>[] =
  DEFAULT_CATEGORIES.map((name, idx) => ({
    id: `cat_${name.toLowerCase().replace(/[^a-z0-9]+/g, '_')}`,
    name,
    sortOrder: idx + 1,
  }));

export const STARTER_MENU_ITEMS: Omit<MenuItem, 'createdAt' | 'updatedAt'>[] = [
  {
    id: 'item_truffle_tagliatelle',
    name: 'Black Truffle & Wild Mushroom Tagliatelle',
    description:
      'Hand-cut egg ribbon pasta tossed in roasted porcini emulsion, aged Parmigiano-Reggiano, and shaved Périgord truffle.',
    category: 'Mains',
    price: 680,
    discountPercent: 0,
    available: true,
    isVeg: true,
    isChefSpecial: true,
    isBestSeller: true,
    prepTimeMinutes: 18,
    imageKey: 'truffle_pasta',
    tags: ['Handmade', 'Chef Special'],
    sizes: [
      { id: 'sz_reg', name: 'Regular Bowl', price: 680 },
      { id: 'sz_share', name: 'Sharing Portion', price: 960 },
    ],
    customizations: [
      { id: 'c_truffle_extra', name: 'Extra Shaved Truffle', priceDelta: 180, group: 'Add-ons' },
      { id: 'c_gf_pasta', name: 'Gluten-Free Pasta', priceDelta: 70, group: 'Base' },
      { id: 'c_parmesan', name: 'Extra Aged Parmesan', priceDelta: 60, group: 'Add-ons' },
    ],
  },
  {
    id: 'item_saffron_paneer_tikka',
    name: 'Charred Herb Paneer & Heirloom Skewer',
    description:
      'Artisanal cottage cheese glazed in Kashmiri saffron crema, charred baby carrots, pickled shallots, and cilantro oil.',
    category: 'Starters',
    price: 490,
    discountPercent: 10,
    available: true,
    isVeg: true,
    isChefSpecial: true,
    isBestSeller: true,
    prepTimeMinutes: 15,
    imageKey: 'spiced_tikka',
    tags: ['Gluten-Free', 'Charcoal'],
    sizes: [
      { id: 'sz_half', name: 'Half (6 pcs)', price: 490 },
      { id: 'sz_full', name: 'Full Platter (12 pcs)', price: 860 },
    ],
    customizations: [
      { id: 'c_spice_mild', name: 'Mild Spice', priceDelta: 0, group: 'Spice' },
      { id: 'c_spice_hot', name: 'Fiery Chili Glaze', priceDelta: 20, group: 'Spice' },
      { id: 'c_extra_crema', name: 'Extra Saffron Crema', priceDelta: 50, group: 'Add-ons' },
    ],
  },
  {
    id: 'item_burrata_sourdough',
    name: 'Wood-Fired Burrata & San Marzano Pizza',
    description:
      '48-hour fermented sourdough crust blistered at 450°C with crushed San Marzano tomatoes, creamy pugliese burrata, and sweet basil.',
    category: 'Wood-Fired',
    price: 640,
    discountPercent: 0,
    available: true,
    isVeg: true,
    isChefSpecial: false,
    isBestSeller: true,
    prepTimeMinutes: 14,
    imageKey: 'woodfired_pizza',
    tags: ['Sourdough', 'Wood-Fired'],
    sizes: [
      { id: 'sz_8', name: '8" Small', price: 540 },
      { id: 'sz_10', name: '10" Regular', price: 640 },
      { id: 'sz_12', name: '12" Large', price: 820 },
    ],
    customizations: [
      { id: 'c_extra_burrata', name: 'Double Burrata Ball', priceDelta: 140, group: 'Add-ons' },
      { id: 'c_chili_honey', name: 'Hot Chili Honey Drizzle', priceDelta: 45, group: 'Add-ons' },
      { id: 'c_crispy_crust', name: 'Extra Charred Crust', priceDelta: 0, group: 'Style' },
    ],
  },
  {
    id: 'item_espresso_tiramisu',
    name: 'Valrhona Espresso & Hazelnut Tiramisu',
    description:
      'Savoiardi soaked in single-origin Chikmagalur espresso, whipped mascarpone zabaglione, dark cocoa, and toasted Piedmont hazelnut.',
    category: 'Desserts',
    price: 380,
    discountPercent: 0,
    available: true,
    isVeg: true,
    isChefSpecial: false,
    prepTimeMinutes: 8,
    imageKey: 'artisan_dessert',
    tags: ['Signature Sweet'],
    customizations: [
      { id: 'c_extra_hazelnut', name: 'Extra Toasted Hazelnuts', priceDelta: 45, group: 'Toppings' },
      { id: 'c_espresso_shot', name: 'Side Espresso Pour', priceDelta: 70, group: 'Pairing' },
    ],
  },
  {
    id: 'item_smoked_garlic_flatbread',
    name: 'Confit Garlic & Rosemary Hearth Bread',
    description:
      'Stone-baked blistered flatbread brushed with slow-roasted garlic confit, flaky sea salt, and extra-virgin cold-pressed olive oil.',
    category: 'Sides',
    price: 260,
    discountPercent: 0,
    available: true,
    isVeg: true,
    isChefSpecial: false,
    prepTimeMinutes: 10,
    imageKey: 'svg_sides',
    tags: ['Vegan', 'Shareable'],
    customizations: [
      { id: 'c_herb_dip', name: 'Whipped Herb Butter', priceDelta: 40, group: 'Dip' },
    ],
  },
  {
    id: 'item_yuzu_hibiscus_spritz',
    name: 'Yuzu & Smoked Hibiscus Botanical Spritz',
    description:
      'Cold-brewed hibiscus infusion shaken with Japanese yuzu citrus, rosemary sprig, and crisp sparkling botanical tonic.',
    category: 'Beverages',
    price: 240,
    discountPercent: 0,
    available: true,
    isVeg: true,
    isChefSpecial: false,
    prepTimeMinutes: 5,
    imageKey: 'svg_beverage',
    tags: ['Zero Proof', 'Refreshing'],
    customizations: [
      { id: 'c_less_ice', name: 'Less Ice', priceDelta: 0, group: 'Ice' },
      { id: 'c_less_sweet', name: 'Zero Sugar / Dry', priceDelta: 0, group: 'Sweetness' },
    ],
  },
];

export const STARTER_OFFERS: Omit<Offer, 'createdAt' | 'updatedAt'>[] = [
  {
    id: 'offer_welcome15',
    code: 'WELCOME15',
    title: '15% Off Table & Online Orders',
    description: 'Enjoy 15% savings on orders above ₹800 across dine-in and takeaway.',
    discountType: 'percent',
    discountValue: 15,
    minOrderAmount: 800,
    active: true,
  },
  {
    id: 'offer_chef100',
    code: 'CHEF100',
    title: 'Flat ₹100 Off Evening Specials',
    description: 'Flat ₹100 instant discount when ordering ₹600 or more.',
    discountType: 'flat',
    discountValue: 100,
    minOrderAmount: 600,
    active: true,
  },
];

export const STARTER_TABLES: Omit<DiningTable, 'updatedAt'>[] = [
  { id: 'tbl_t01', tableNumber: 'T-01', tableCode: 'K7M9P2', zone: 'Main Hall', capacity: 2, status: 'available', currentOrderId: '' },
  { id: 'tbl_t02', tableNumber: 'T-02', tableCode: 'R4W8N3', zone: 'Main Hall', capacity: 4, status: 'available', currentOrderId: '' },
  { id: 'tbl_t03', tableNumber: 'T-03', tableCode: 'H6T2V9', zone: 'Patio', capacity: 4, status: 'available', currentOrderId: '' },
  { id: 'tbl_t04', tableNumber: 'T-04', tableCode: 'B5Y3Q8', zone: 'Chef Counter', capacity: 2, status: 'available', currentOrderId: '' },
  { id: 'tbl_t05', tableNumber: 'T-05', tableCode: 'D9C4X7', zone: 'Private Booth', capacity: 6, status: 'reserved', currentOrderId: '' },
  { id: 'tbl_t06', tableNumber: 'T-06', tableCode: 'M2F6J5', zone: 'Patio', capacity: 4, status: 'available', currentOrderId: '' },
];
