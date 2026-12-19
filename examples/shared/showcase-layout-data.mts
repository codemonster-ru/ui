import { checkCircle, database, file, fileText, gear, grid, user } from '@codemonster-ru/ui-icons';
import { cmBreakpoints } from '@codemonster-ru/ui-tokens';

export const regionControls = [
  { key: 'plain', label: 'Plain columns' },
  { key: 'subheader', label: 'Subheader' },
  { key: 'content-subheader', label: 'Content subheader' },
  { key: 'header', label: 'Sticky header' },
  { key: 'sidebar', label: 'Sticky sidebar' },
  { key: 'aside', label: 'Sticky aside' },
  { key: 'notches', label: 'Edge notches' },
] as const;

export const shellTabs = [
  { value: 'content', label: 'Content' },
  { value: 'sidebar-content', label: 'With sidebar' },
  { value: 'sidebar-content-aside', label: 'With aside' },
] as const;

export type ShellLayout = (typeof shellTabs)[number]['value'];
export const initialShellLayout: ShellLayout = 'content';

export const shellRegionSamples = {
  sidebar: {
    label: 'Sidebar block',
    copy: 'Use this long fixture to validate sticky side column behavior, scrollbar appearance and stable top offsets while scrolling.',
  },
  content: {
    label: 'Content paragraph',
    copy: 'This is intentionally verbose demo text for stress-testing long scroll areas under sticky header and subheader combinations.',
  },
  aside: {
    label: 'Aside note',
    copy: 'Auxiliary column content is repeated to guarantee overflow and make sticky alignment regressions immediately visible.',
  },
};

export const layoutExamples = [
  { slug: 'admin-shell', title: 'Admin Shell', previewHeight: 576, maxPreviewHeight: 576 },
  { slug: 'admin-layout', title: 'Admin Layout', previewHeight: 640 },
  { slug: 'setup-layout', title: 'Setup Layout', previewHeight: 640 },
  { slug: 'app-shell', title: 'App Shell', previewHeight: 576 },
  { slug: 'document-layout', title: 'Document Layout', previewHeight: 576 },
  { slug: 'auth-layout', title: 'Auth Layout', previewHeight: 480 },
  { slug: 'error-layout', title: 'Error Layout', previewHeight: 400 },
] as const;

export type LayoutExampleSlug = (typeof layoutExamples)[number]['slug'];

export const layoutPreviewChoices = [
  { value: 'fit', label: 'Fit' },
  { value: '320', label: 'min · 320 px' },
  ...Object.entries(cmBreakpoints).map(([name, width]) => ({ value: String(width), label: `${name} · ${width} px` })),
];

export const setupAsideChoices = [
  { value: 'left', label: 'Left' },
  { value: 'right', label: 'Right' },
] as const;

export const dashboardStats = [
  { label: 'Published', value: '24' },
  { label: 'Drafts', value: '8' },
  { label: 'Views', value: '12,480' },
];
export const dashboardActivity = [
  {
    title: 'Recent inventory changes',
    action: 'View history',
    items: [
      'Warehouse A · 24 items received',
      'Warehouse B · 8 items reserved',
      'Warehouse C · 3 items returned',
      'Online stock · 12 items sold',
    ],
  },
  {
    title: 'Stock alerts',
    action: 'Review alerts',
    items: [
      'Wireless keyboard · 2 items remaining',
      'USB-C dock · out of stock',
      'Studio monitor · reorder threshold reached',
      'Laptop stand · delivery expected tomorrow',
    ],
  },
];
export const warehouseTableCaption = 'Warehouse availability';
export const columns = [
  { key: 'product', header: 'Product' },
  { key: 'sku', header: 'SKU' },
  { key: 'warehouse', header: 'Warehouse' },
  { key: 'available', header: 'Available', align: 'end' as const },
  { key: 'status', header: 'Status' },
];
const warehouseItems = [
  { id: '1', product: 'Wireless keyboard', sku: 'KB-1042', warehouse: 'North', available: 24, status: 'Available' },
  { id: '2', product: 'USB-C dock', sku: 'DK-2208', warehouse: 'Central', available: 0, status: 'Out of stock' },
  { id: '3', product: 'Studio monitor', sku: 'MN-3410', warehouse: 'North', available: 7, status: 'Low stock' },
  { id: '4', product: 'Laptop stand', sku: 'ST-1184', warehouse: 'West', available: 31, status: 'Available' },
  { id: '5', product: 'Web camera', sku: 'CM-4421', warehouse: 'Central', available: 16, status: 'Available' },
  { id: '6', product: 'Mechanical mouse', sku: 'MS-3097', warehouse: 'West', available: 4, status: 'Low stock' },
  { id: '7', product: 'Desk microphone', sku: 'MC-8073', warehouse: 'North', available: 12, status: 'Available' },
];

function toWarehouseRows(items: typeof warehouseItems) {
  return items.map(({ id, ...cells }) => ({ id: `product-${id}`, cells }));
}

export const rows = toWarehouseRows(warehouseItems);
export const adminShellRows = toWarehouseRows([
  ...warehouseItems,
  { id: '8', product: 'LED desk lamp', sku: 'LT-5802', warehouse: 'Central', available: 18, status: 'Available' },
  { id: '9', product: 'Laptop sleeve', sku: 'SL-1327', warehouse: 'West', available: 22, status: 'Available' },
  { id: '10', product: 'HDMI adapter', sku: 'AD-5059', warehouse: 'North', available: 9, status: 'Low stock' },
  { id: '11', product: 'Ethernet switch', sku: 'SW-2414', warehouse: 'Central', available: 14, status: 'Available' },
  { id: '12', product: 'Cable organizer', sku: 'OR-0936', warehouse: 'West', available: 36, status: 'Available' },
  { id: '13', product: 'Card reader', sku: 'RD-6205', warehouse: 'North', available: 5, status: 'Low stock' },
  { id: '14', product: 'Power strip', sku: 'PS-7527', warehouse: 'Central', available: 27, status: 'Available' },
  { id: '15', product: 'USB-C cable', sku: 'CB-1648', warehouse: 'West', available: 48, status: 'Available' },
]);
export const steps = [
  { value: 'license', label: 'License', leadingIcon: fileText },
  { value: 'database', label: 'Database', leadingIcon: database },
  { value: 'admin', label: 'Admin', leadingIcon: user },
  { value: 'finish', label: 'Finish', leadingIcon: checkCircle },
];
export const initialSetupStep = 'database';

export const warehouseNavigation = [
  { value: 'dashboard', label: 'Dashboard', leadingIcon: grid },
  {
    value: 'commerce',
    label: 'Commerce',
    leadingIcon: file,
    children: [
      { value: 'product-catalog', label: 'Product catalog' },
      { value: 'inventory-management', label: 'Inventory management' },
      { value: 'warehouse-availability', label: 'Warehouse availability' },
    ],
  },
  { value: 'settings', label: 'Settings', leadingIcon: gear },
];
