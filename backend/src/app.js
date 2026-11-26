import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';

import { env } from './config/env.js';
import { errorHandler } from './middleware/errorHandler.js';
import { sendSuccess } from './utils/response.js';

import authRoutes from './routes/authRoutes.js';
import userRoutes from './routes/userRoutes.js';
import productRoutes from './routes/productRoutes.js';
import cartRoutes from './routes/cartRoutes.js';
import voucherRoutes from './routes/voucherRoutes.js';
import orderRoutes from './routes/orderRoutes.js';
import paymentRoutes from './routes/paymentRoutes.js';
import recommendationRoutes from './routes/recommendationRoutes.js';
import adminRoutes from './routes/adminRoutes.js';
import reviewRoutes from './routes/reviewRoutes.js';
import chatRoutes from './routes/chatRoutes.js';
import ragRoutes from './routes/ragRoutes.js';
import warrantyRoutes from './routes/warrantyRoutes.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();

// Security headers
app.use(helmet({
  contentSecurityPolicy: false, // Allow inline scripts and assets in existing UI
  crossOriginEmbedderPolicy: false
}));

// CORS
const allowedOrigins = env.CORS_ORIGIN === '*' ? '*' : env.CORS_ORIGIN.split(',').map(s => s.trim());
app.use(cors({
  origin: allowedOrigins,
  credentials: true
}));

app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Rate limiter for auth endpoints
const authLimiter = rateLimit({
  windowMs: 5 * 60 * 1000,
  max: 100,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, message: 'Quá nhiều yêu cầu, vui lòng thử lại sau 15 phút' }
});

// Health check
app.get(['/health', '/api/v1/health'], (req, res) => {
  return sendSuccess(res, {
    status: 'ok',
    uptime: process.uptime(),
    timestamp: new Date().toISOString(),
    env: env.NODE_ENV
  }, 'MOBI API Service Healthy');
});

// API Routes
app.use('/api/v1/auth', authLimiter, authRoutes);
app.use('/api/v1/users', userRoutes);
app.use('/api/v1', productRoutes);
app.use('/api/v1/cart', cartRoutes);
app.use('/api/v1/vouchers', voucherRoutes);
app.use('/api/v1/orders', orderRoutes);
app.use('/api/v1/payments', paymentRoutes);
app.use('/api/v1/recommendations', recommendationRoutes);
app.use('/api/v1/admin', adminRoutes);
app.use('/api/v1/reviews', reviewRoutes);
app.use('/api/v1/chats', chatRoutes);
app.use(['/api/v1/ai/rag', '/api/v1/ai'], ragRoutes);
app.use('/api/v1/warranty', warrantyRoutes);

// Serve existing UI files statically from UI folder
let uiPath = path.resolve(__dirname, '../../UI');
if (!fs.existsSync(uiPath)) {
  uiPath = path.resolve(process.cwd(), 'UI');
}
if (!fs.existsSync(uiPath)) {
  uiPath = path.resolve(process.cwd(), '../UI');
}
app.use(express.static(uiPath));

// Explicit root route
app.get('/', (req, res) => {
  res.sendFile(path.join(uiPath, 'index.html'));
});

// Route aliases to support links in UI
app.get(['/san-pham', '/san-pham/*'], (req, res) => {
  const parts = req.path.split('/').filter(Boolean);
  const slug = parts[1];
  const query = new URLSearchParams(req.query);
  if (slug) {
    query.set('slug', slug);
  }
  const qs = query.toString();
  res.redirect('/san-pham.html' + (qs ? `?${qs}` : ''));
});

app.get(['/so-sanh', '/so-sanh/*', '/compare', '/compare/*'], (req, res) => {
  const qs = req.url.includes('?') ? req.url.slice(req.url.indexOf('?')) : '';
  res.redirect('/compare.html' + qs);
});

app.get(['/thu-cu-doi-moi', '/trade-in'], (req, res) => {
  const qs = req.url.includes('?') ? req.url.slice(req.url.indexOf('?')) : '';
  res.redirect('/trade-in.html' + qs);
});

app.get(['/vouchers', '/ma-giam-gia', '/khuyen-mai'], (req, res) => {
  const qs = req.url.includes('?') ? req.url.slice(req.url.indexOf('?')) : '';
  res.redirect('/vouchers.html' + qs);
});

app.get(['/support', '/bao-hanh', '/chinh-sach', '/kiem-dinh'], (req, res) => {
  const qs = req.url.includes('?') ? req.url.slice(req.url.indexOf('?')) : '';
  res.redirect('/support.html' + qs);
});

app.get(['/tra-cuu-don', '/track-orders'], (req, res) => {
  const qs = req.url.includes('?') ? req.url.slice(req.url.indexOf('?')) : '';
  res.redirect('/track-orders.html' + qs);
});

app.get(['/gio-hang', '/cart'], (req, res) => {
  const qs = req.url.includes('?') ? req.url.slice(req.url.indexOf('?')) : '';
  res.redirect('/cart.html' + qs);
});

app.get(['/thanh-toan', '/checkout'], (req, res) => {
  const qs = req.url.includes('?') ? req.url.slice(req.url.indexOf('?')) : '';
  res.redirect('/checkout.html' + qs);
});

app.get(['/gian-hang', '/shop', '/shops'], (req, res) => {
  const qs = req.url.includes('?') ? req.url.slice(req.url.indexOf('?')) : '';
  res.redirect('/shop.html' + qs);
});

app.get('/gioi-thieu', (req, res) => {
  res.redirect('/index.html');
});

app.get('/thiet-lap', (req, res) => {
  res.redirect('/index.html');
});

app.get('/demo/quan-tri', (req, res) => {
  res.redirect('/admin/dashboard.html');
});

// Central Error Handler
app.use(errorHandler);

export default app;
