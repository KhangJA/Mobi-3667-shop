import { query, closeDb, transaction } from './db.js';

export async function clearAllSampleData() {
  console.log('--- Clearing All Mock / Sample Data from Database ---');
  await transaction(async (tx) => {
    // 1. Delete dependent tables
    await tx('DELETE FROM reviews');
    await tx('DELETE FROM chat_messages');
    await tx('DELETE FROM chats');
    await tx('DELETE FROM order_status_history');
    await tx('DELETE FROM voucher_redemptions');
    await tx('DELETE FROM payments');
    await tx('DELETE FROM order_items');
    await tx('DELETE FROM orders');
    await tx('DELETE FROM cart_items');
    await tx('DELETE FROM carts');

    // 2. Delete products, specs, variants, used devices
    await tx('DELETE FROM used_devices');
    await tx('DELETE FROM product_specs');
    await tx('DELETE FROM product_variants');
    await tx('DELETE FROM products');

    // 3. Keep ONLY the 5 test accounts
    await tx(`DELETE FROM addresses WHERE user_id NOT IN ('CUS-001', 'CUS-002', 'CUS-003', 'CUS-004', 'ADM-001')`);
    await tx(`DELETE FROM profiles WHERE id NOT IN ('CUS-001', 'CUS-002', 'CUS-003', 'CUS-004', 'ADM-001')`);
  });
  console.log('--- Cleared Successfully! Only 5 Test Accounts Remain in Database ---');
}

// Run standalone
clearAllSampleData()
  .then(async () => {
    await closeDb();
    process.exit(0);
  })
  .catch(async (err) => {
    console.error('Clear failed:', err);
    await closeDb();
    process.exit(1);
  });
