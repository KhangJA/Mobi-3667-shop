import { randomBytes, createHash } from 'node:crypto';
import bcrypt from 'bcryptjs';
import { query, transaction } from '../database/db.js';
import { AppError } from '../middleware/errorHandler.js';
import { assertResetEmailConfigured, sendPasswordResetEmail } from './emailService.js';

const hashToken = token => createHash('sha256').update(token).digest('hex');

export async function requestPasswordReset(email) {
  assertResetEmailConfigured();
  const result = await query('SELECT id, email FROM profiles WHERE LOWER(email) = $1', [email.trim().toLowerCase()]);
  if (!result.rows.length) return;
  const user = result.rows[0];
  const token = randomBytes(32).toString('hex');
  const tokenHash = hashToken(token);
  await transaction(async tx => {
    await tx('SELECT id FROM profiles WHERE id = $1 FOR UPDATE', [user.id]);
    await tx('DELETE FROM password_reset_tokens WHERE user_id = $1 OR expires_at <= NOW()', [user.id]);
    await tx(`INSERT INTO password_reset_tokens (token_hash, user_id, expires_at)
              VALUES ($1, $2, NOW() + INTERVAL '15 minutes')`, [tokenHash, user.id]);
  });
  try {
    await sendPasswordResetEmail(user.email, token);
  } catch {
    await query('DELETE FROM password_reset_tokens WHERE token_hash = $1', [tokenHash]);
    // Do not reveal whether an address exists when delivery fails.
    console.error('Password reset email delivery failed; reset token revoked.');
  }
}

export async function resetPassword(token, newPassword) {
  const tokenHash = hashToken(token);
  const passwordHash = await bcrypt.hash(newPassword, 10);
  await transaction(async tx => {
    // DELETE RETURNING atomically consumes the token; concurrent reuse cannot succeed.
    const result = await tx(`DELETE FROM password_reset_tokens
      WHERE token_hash = $1 AND expires_at > NOW() RETURNING user_id`, [tokenHash]);
    if (!result.rows.length) throw new AppError('Liên kết không hợp lệ hoặc đã hết hạn', 400);
    const userId = result.rows[0].user_id;
    await tx('UPDATE profiles SET password_hash = $2, auth_version = auth_version + 1, updated_at = NOW() WHERE id = $1', [userId, passwordHash]);
    await tx('DELETE FROM password_reset_tokens WHERE user_id = $1', [userId]);
  });
}
