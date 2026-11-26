import bcrypt from 'bcryptjs';
import { randomUUID } from 'node:crypto';
import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { query } from '../database/db.js';
import { AppError } from '../middleware/errorHandler.js';

export const USER_TIERS = {
  NORMAL: {
    code: 'NORMAL',
    label: 'THÀNH VIÊN MOBI.',
    minSpent: 0,
    nextTier: 'VIP',
    nextTarget: 15000000,
    discountPercent: 0,
    benefitText: 'Miễn phí vận chuyển tiêu chuẩn · Bảo hành điện tử chính hãng 12 tháng.'
  },
  VIP: {
    code: 'VIP',
    label: 'VIP MEMBER',
    minSpent: 15000000,
    nextTier: 'VVIP',
    nextTarget: 50000000,
    discountPercent: 3,
    benefitText: 'Đặc quyền VIP: Giảm thêm 3% (tối đa 300.000đ) · Ưu tiên kỹ thuật viên kiểm định máy.'
  },
  VVIP: {
    code: 'VVIP',
    label: 'VVIP SIGNATURE',
    minSpent: 50000000,
    nextTier: 'SVVIP',
    nextTarget: 100000000,
    discountPercent: 5,
    benefitText: 'Đặc quyền VVIP: Giảm thêm 5% · Hỗ trợ 1-đổi-1 trong 30 ngày · Tặng gói bảo hành rơi vỡ.'
  },
  SVVIP: {
    code: 'SVVIP',
    label: 'SUPER VVIP SIGNATURE',
    minSpent: 100000000,
    nextTier: null,
    nextTarget: 100000000,
    discountPercent: 10,
    benefitText: 'Đặc quyền Super VVIP: Giảm thêm 10% · Trợ lý kỹ thuật hỗ trợ 24/7 · Bảo hành vàng toàn diện.'
  }
};

export const USER_ROLES = {
  buyer: {
    code: 'buyer',
    label: 'Khách hàng',
    badgeClass: 'role-buyer',
    permissions: ['order:read:own', 'order:create', 'profile:write:own']
  },
  seller: {
    code: 'seller',
    label: 'Nhà bán hàng (Seller)',
    badgeClass: 'role-seller',
    permissions: ['order:read:all', 'order:update:status', 'product:write', 'review:reply', 'chat:write']
  },
  admin: {
    code: 'admin',
    label: 'Quản trị viên (Admin)',
    badgeClass: 'role-admin',
    permissions: ['*']
  }
};

export function formatUserDTO(profile, stats = {}) {
  const role = profile.role || 'buyer';
  const roleConfig = USER_ROLES[role] || USER_ROLES.buyer;
  const totalSpent = Number(profile.total_spent || 0);

  let tier = profile.tier || 'NORMAL';
  if (tier === 'SVVIP' || totalSpent >= 100000000) tier = 'SVVIP';
  else if (tier === 'VVIP' || totalSpent >= USER_TIERS.VVIP.minSpent) tier = 'VVIP';
  else if (tier === 'VIP' || totalSpent >= USER_TIERS.VIP.minSpent) tier = 'VIP';
  const tierConfig = USER_TIERS[tier] || USER_TIERS.NORMAL;

  return {
    id: profile.id,
    name: profile.full_name,
    email: profile.email,
    phone: profile.phone || '',
    address: profile.address || '',
    role: role,
    roleLabel: roleConfig.label,
    permissions: roleConfig.permissions,
    tier: tier,
    tierLabel: tierConfig.label,
    benefitText: tierConfig.benefitText,
    joinedAt: profile.joined_at ? new Date(profile.joined_at).toLocaleDateString('vi-VN') : '',
    shopName: profile.shop_name || '',
    sellerType: profile.seller_type || '',
    taxCode: profile.tax_code || '',
    idCardNumber: profile.id_card_number || '',
    bankAccount: profile.bank_account || '',
    bankName: profile.bank_name || '',
    warehouseAddress: profile.warehouse_address || '',
    stats: {
      totalOrders: Number(stats.totalOrders ?? 0),
      totalSpent: totalSpent,
      nextTier: tierConfig.nextTier,
      nextTarget: tierConfig.nextTarget
    }
  };
}

export function generateToken(user) {
  return jwt.sign(
    { id: user.id, email: user.email, role: user.role, ver: Number(user.auth_version || 0) },
    env.JWT_SECRET,
    { expiresIn: env.JWT_EXPIRES_IN }
  );
}

export async function getUserStats(userId) {
  const res = await query(
    `SELECT COUNT(*) as count, COALESCE(SUM(total), 0) as spent 
     FROM orders 
     WHERE user_id = $1 AND order_status != 'CANCELLED'`,
    [userId]
  );
  return {
    totalOrders: Number(res.rows[0]?.count || 0),
    totalSpent: Number(res.rows[0]?.spent || 0)
  };
}

export async function register({
  name,
  email,
  phone = '',
  password,
  role = 'buyer',
  sellerType = null,
  shopName = null,
  idCardNumber = null,
  taxCode = null,
  bankAccount = null,
  bankName = null,
  warehouseAddress = null,
  address = null
}) {
  const cleanEmail = email.trim().toLowerCase();
  const existing = await query('SELECT id FROM profiles WHERE LOWER(email) = $1', [cleanEmail]);
  if (existing.rows.length) {
    throw new AppError('Email này đã được sử dụng trên hệ thống', 400);
  }

  const assignedRole = role === 'seller' ? 'seller' : 'buyer';
  const prefix = assignedRole === 'seller' ? 'SEL' : 'CUS';
  const id = `${prefix}-${randomUUID()}`;
  const passwordHash = await bcrypt.hash(password, 10);

  const res = await query(
    `INSERT INTO profiles (
      id, full_name, email, phone, password_hash, role, tier, address,
      shop_name, seller_type, id_card_number, tax_code, bank_account, bank_name, warehouse_address
    )
    VALUES ($1, $2, $3, $4, $5, $6, 'NORMAL', $7, $8, $9, $10, $11, $12, $13, $14)
    RETURNING *`,
    [
      id,
      name.trim(),
      cleanEmail,
      phone ? phone.trim() : '',
      passwordHash,
      assignedRole,
      address ? address.trim() : null,
      shopName ? shopName.trim() : null,
      sellerType || null,
      idCardNumber ? idCardNumber.trim() : null,
      taxCode ? taxCode.trim() : null,
      bankAccount ? bankAccount.trim() : null,
      bankName ? bankName.trim() : null,
      warehouseAddress ? warehouseAddress.trim() : null
    ]
  );

  const profile = res.rows[0];
  const token = generateToken(profile);
  return { user: formatUserDTO(profile), token };
}

export async function login({ email, password }) {
  const clean = email.trim().toLowerCase();
  const res = await query(
    `SELECT * FROM profiles 
     WHERE LOWER(email) = $1 
        OR LOWER(email) = $2 
        OR LOWER(id) = $1`,
    [clean, clean.includes('@') ? clean : `${clean}@mobi.example`]
  );
  if (!res.rows.length) {
    throw new AppError('Tài khoản hoặc mật khẩu không chính xác', 401);
  }

  const profile = res.rows[0];
  if (!profile.password_hash) {
    throw new AppError('Tài khoản hoặc mật khẩu không chính xác', 401);
  }
  if (profile.password_hash) {
    const valid = await bcrypt.compare(password, profile.password_hash);
    if (!valid) {
      throw new AppError('Tài khoản hoặc mật khẩu không chính xác', 401);
    }
  }

  const stats = await getUserStats(profile.id);
  const token = generateToken(profile);
  return { user: formatUserDTO(profile, stats), token };
}

export async function switchTestAccount(accountId) {
  if (env.NODE_ENV !== 'development' || !env.ENABLE_DEMO_ACCOUNTS) {
    throw new AppError('Không tìm thấy chức năng', 404);
  }
  const res = await query('SELECT * FROM profiles WHERE id = $1', [accountId]);
  if (!res.rows.length) {
    throw new AppError('Không tìm thấy tài khoản thử nghiệm này', 404);
  }
  const profile = res.rows[0];
  const stats = await getUserStats(profile.id);
  const token = generateToken(profile);
  return { user: formatUserDTO(profile, stats), token };
}

export async function updateProfile(userId, { name, phone, address }) {
  const res = await query(
    `UPDATE profiles 
     SET full_name = COALESCE($2, full_name),
         phone = COALESCE($3, phone),
         address = COALESCE($4, address),
         updated_at = NOW()
     WHERE id = $1
     RETURNING *`,
    [userId, name, phone, address]
  );
  if (!res.rows.length) {
    throw new AppError('Tài khoản không tồn tại', 404);
  }
  const stats = await getUserStats(userId);
  return formatUserDTO(res.rows[0], stats);
}

export async function changePassword(userId, { oldPassword, newPassword }) {
  const res = await query('SELECT * FROM profiles WHERE id = $1', [userId]);
  if (!res.rows.length) throw new AppError('Tài khoản không tồn tại', 404);

  const profile = res.rows[0];
  if (!profile.password_hash) throw new AppError('Tài khoản chưa có mật khẩu đăng nhập', 401);
  if (profile.password_hash) {
    const valid = await bcrypt.compare(oldPassword, profile.password_hash);
    if (!valid) throw new AppError('Mật khẩu hiện tại không chính xác', 400);
  }

  const hash = await bcrypt.hash(newPassword, 10);
  await query('UPDATE profiles SET password_hash = $2, auth_version = auth_version + 1, updated_at = NOW() WHERE id = $1', [userId, hash]);
  return true;
}
