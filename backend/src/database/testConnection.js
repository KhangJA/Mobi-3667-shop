import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import pg from 'pg';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// 1. Nạp file .env từ thư mục backend
const envPath = path.resolve(__dirname, '../../.env');
dotenv.config({ path: envPath });

console.log('================================================================');
console.log('🔍 KIỂM TRA KẾT NỐI SUPABASE CLOUD POSTGRESQL');
console.log('================================================================');

const databaseUrl = process.env.DATABASE_URL ? process.env.DATABASE_URL.trim() : '';

// 2. Kiểm tra xem biến DATABASE_URL đã được điền chưa
if (!databaseUrl) {
  console.log('❌ KẾT QUẢ: Chưa tìm thấy biến DATABASE_URL trong file .env');
  console.log('');
  console.log('👉 Hướng dẫn cấu hình:');
  console.log('1. Hãy tạo file "backend/.env" (sao chép từ "backend/.env.example").');
  console.log('2. Đăng nhập Supabase Dashboard: https://supabase.com/dashboard');
  console.log('3. Vào Project Settings -> Database -> Connection string -> chọn tab URI.');
  console.log('4. Điền chuỗi kết nối vào biến DATABASE_URL trong file backend/.env.');
  console.log('   (Nhớ thay [YOUR-PASSWORD] bằng mật khẩu thật bạn đã đặt khi tạo project).');
  console.log('================================================================');
  process.exit(1);
}

// 3. Kiểm tra xem người dùng có còn để placeholder mẫu hay không
if (databaseUrl.includes('[YOUR-PASSWORD]') || databaseUrl.includes('[YOUR-PROJECT-REF]')) {
  console.log('⚠️ KẾT QUẢ: DATABASE_URL vẫn chứa placeholder mẫu chưa được thay thế:');
  console.log('   Bạn cần thay thế [YOUR-PASSWORD] và [YOUR-PROJECT-REF] bằng thông tin thật từ Supabase.');
  console.log('================================================================');
  process.exit(1);
}

console.log('📡 Đang tiến hành kết nối tới Supabase Cloud...');
const startTime = Date.now();

// 4. Khởi tạo pg Client với SSL bắt buộc cho Supabase
const client = new pg.Client({
  connectionString: databaseUrl,
  connectionTimeoutMillis: 10000,
  ssl: {
    rejectUnauthorized: false
  }
});

async function runCheck() {
  try {
    await client.connect();
    const pingMs = Date.now() - startTime;

    // Truy vấn thông tin máy chủ
    const serverInfo = await client.query(`
      SELECT 
        NOW() AS current_time, 
        current_database() AS db_name, 
        current_user AS user_name,
        version() AS pg_version
    `);

    const info = serverInfo.rows[0];

    // Kiểm tra danh sách bảng đã có trong schema public
    const tablesRes = await client.query(`
      SELECT table_name 
      FROM information_schema.tables 
      WHERE table_schema = 'public' 
        AND table_type = 'BASE TABLE'
      ORDER BY table_name;
    `);

    const tables = tablesRes.rows.map(r => r.table_name);

    console.log('✅ KẾT NỐI THÀNH CÔNG TỚI SUPABASE CLOUD POSTGRESQL!');
    console.log(`⏱️ Thời gian phản hồi (Latency): ${pingMs}ms`);
    console.log(`📦 Database: ${info.db_name}`);
    console.log(`👤 User: ${info.user_name}`);
    console.log(`🕒 Thời gian Server Supabase: ${info.current_time}`);
    console.log(`🏷️ Phiên bản PostgreSQL: ${info.pg_version.split(' on ')[0]}`);
    console.log('');
    console.log(`📊 Số lượng bảng trong database: ${tables.length} bảng`);
    if (tables.length > 0) {
      console.log('📋 Danh sách bảng hiện có:', tables.join(', '));
    } else {
      console.log('ℹ️ Database hiện tại đang trống (Chưa chạy migrations).');
      console.log('👉 Bạn có thể chạy lệnh "npm run migrate" để tạo 15 bảng cơ sở dữ liệu.');
    }
    console.log('================================================================');
    await client.end();
    process.exit(0);
  } catch (err) {
    console.log('❌ KẾT NỐI THẤT BẠI!');
    console.log(`Lỗi chi tiết: ${err.message}`);
    console.log('');
    console.log('💡 Gợi ý khắc phục:');
    if (err.message.includes('password authentication failed')) {
      console.log('- Mật khẩu database không chính xác. Hãy kiểm tra lại mật khẩu bạn đã đặt trên Supabase.');
    } else if (err.message.includes('ENOTFOUND') || err.message.includes('getaddrinfo')) {
      console.log('- Không tìm thấy host máy chủ. Hãy kiểm tra lại Project Reference và Region trong URL.');
    } else if (err.message.includes('timeout')) {
      console.log('- Kết nối bị quá thời gian chờ (Timeout). Hãy kiểm tra lại đường truyền mạng hoặc dùng cổng Pooler 6543.');
    } else {
      console.log('- Hãy sao chép lại chính xác chuỗi kết nối từ Supabase Dashboard (mục Connection string URI).');
    }
    console.log('================================================================');
    try { await client.end(); } catch (e) {}
    process.exit(1);
  }
}

runCheck();
