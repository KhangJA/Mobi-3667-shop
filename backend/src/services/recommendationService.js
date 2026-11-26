import { query } from '../database/db.js';

export async function recommendPhones({
  budget = 15000000,
  needs = [],
  priority = 'everyday', // 'camera', 'pin', 'game', 'compact'
  minRam = 6,
  minStorage = 128,
  acceptUsed = true
}) {
  const sql = `
    SELECT 
      p.id, p.name, p.slug, p.description, p.theme, p.needs,
      b.name as brand_name,
      v.id as variant_id, v.price, v.ram_gb, v.storage_gb, v.color, v.condition, v.stock_quantity,
      s.chip, s.screen, s.camera, s.battery,
      u.unit_code, u.battery_health, u.cosmetic_grade
    FROM products p
    JOIN product_variants v ON v.product_id = p.id AND v.is_active = TRUE
    LEFT JOIN brands b ON p.brand_id = b.id
    LEFT JOIN product_specs s ON s.product_id = p.id
    LEFT JOIN used_devices u ON u.variant_id = v.id
    WHERE p.is_published = TRUE
  `;

  const res = await query(sql);
  const candidates = res.rows.filter(r => {
    if (!acceptUsed && r.condition === 'used') return false;
    if (r.price > Number(budget) * 1.15) return false; // allow up to 15% stretch
    if (r.ram_gb && r.ram_gb < Number(minRam)) return false;
    if (r.storage_gb && r.storage_gb < Number(minStorage)) return false;
    return true;
  });

  const scored = candidates.map(c => {
    let score = 50; // base score
    const pros = [];
    const cons = [];

    // Budget match
    if (c.price <= Number(budget)) {
      score += 20;
      pros.push(`Nằm gọn trong mức ngân sách dự kiến (${Math.round(c.price).toLocaleString('vi-VN')}đ)`);
    } else {
      score -= 10;
      cons.push(`Cao hơn ngân sách một chút (${Math.round(c.price).toLocaleString('vi-VN')}đ)`);
    }

    // RAM & Storage
    if (c.ram_gb >= 12) {
      score += 15;
      pros.push(`RAM lớn ${c.ram_gb}GB đa nhiệm cực kỳ mượt mà`);
    } else if (c.ram_gb >= 8) {
      score += 10;
    }

    if (c.storage_gb >= 256) {
      score += 10;
      pros.push(`Bộ nhớ trong rộng rãi ${c.storage_gb}GB`);
    }

    // Priorities
    if (priority === 'camera' || needs.includes('photo')) {
      if (c.camera && (c.camera.includes('OIS') || c.camera.includes('50MP') || c.camera.includes('Tele'))) {
        score += 25;
        pros.push(`Camera chất lượng cao (${c.camera})`);
      }
    }

    if (priority === 'game' || needs.includes('game')) {
      if (c.chip && (c.chip.includes('Gen') || c.chip.includes('Dimensity 8') || c.ram_gb >= 12)) {
        score += 25;
        pros.push(`Hiệu năng mạnh mẽ với chip ${c.chip}`);
      } else {
        cons.push(`Cấu hình phù hợp game vừa phải, không tối ưu cho game siêu nặng`);
      }
    }

    if (priority === 'pin' || priority === 'battery') {
      if (c.battery && (c.battery.includes('5000') || c.battery.includes('5400') || c.battery.includes('5500'))) {
        score += 20;
        pros.push(`Dung lượng pin lớn (${c.battery}) cho cả ngày dài`);
      }
    }

    if (c.condition === 'used') {
      pros.push(`Tiết kiệm đáng kể với máy cũ kiểm định pin ${c.battery_health}%`);
      if (c.battery_health < 90) {
        cons.push(`Pin máy cũ ở mức ${c.battery_health}%, có thể cần sạc thêm trong ngày nếu dùng nhiều`);
      }
    }

    return {
      product: {
        id: c.id,
        name: c.name,
        slug: c.slug,
        brand: c.brand_name,
        price: Number(c.price),
        condition: c.condition,
        storage: `${c.storage_gb}GB`,
        ram: `${c.ram_gb}GB`,
        specs: {
          chip: c.chip,
          screen: c.screen,
          camera: c.camera,
          battery: c.battery
        },
        theme: c.theme
      },
      matchScore: score,
      reasons: pros,
      tradeoffs: cons
    };
  });

  scored.sort((a, b) => b.matchScore - a.matchScore);
  return scored.slice(0, 5);
}
