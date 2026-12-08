// 亚马逊 FBA 退货分析专业中英文词典与归类规则

const DEFAULT_REASON_DICT = {
  // === 买家主观原因 ===
  UNWANTED_ITEM: { zh: '不再需要 / 不想要了', category: '买家主观' },
  NO_LONGER_NEEDED: { zh: '不再需要', category: '买家主观' },
  ORDERED_WRONG_ITEM: { zh: '买家下错单 / 买错了', category: '买家主观' },
  MISORDERED: { zh: '误下单', category: '买家主观' },
  FOUND_BETTER_PRICE: { zh: '发现更低价格', category: '买家主观' },
  UNAUTHORIZED_PURCHASE: { zh: '未经授权购买', category: '买家主观' },
  GIFT_NOT_WANTED: { zh: '不想要该礼物', category: '买家主观' },
  APPAREL_STYLE: { zh: '款式不喜欢', category: '买家主观' },
  JEWELRY_STYLE: { zh: '首饰款式不喜欢', category: '买家主观' },
  SHOES_STYLE: { zh: '鞋靴款式不喜欢', category: '买家主观' },

  // === 产品与描述问题（运营/产品重点改进项） ===
  DEFECTIVE: { zh: '商品有缺陷 / 残次品', category: '产品与描述' },
  QUALITY_UNACCEPTABLE: { zh: '质量不可接受', category: '产品与描述' },
  POOR_QUALITY: { zh: '商品质量差', category: '产品与描述' },
  NOT_AS_DESCRIBED: { zh: '与页面描述不符', category: '产品与描述' },
  INACCURATE_WEBSITE_DESCRIPTION: { zh: '网站描述不准确', category: '产品与描述' },
  MISSING_PARTS: { zh: '缺少零件 / 配件', category: '产品与描述' },
  NOT_COMPATIBLE: { zh: '商品不兼容 / 不适配', category: '产品与描述' },
  PART_NOT_COMPATIBLE: { zh: '配件不兼容', category: '产品与描述' },
  EXCESSIVE_INSTALLATION: { zh: '安装过于复杂', category: '产品与描述' },
  PERFORMANCE_NOT_ADEQUATE: { zh: '效果/性能未达预期', category: '产品与描述' },
  APPAREL_TOO_SMALL: { zh: '尺码偏小', category: '产品与描述' },
  APPAREL_TOO_LARGE: { zh: '尺码偏大', category: '产品与描述' },
  SHOES_TOO_SMALL: { zh: '鞋码偏小', category: '产品与描述' },
  SHOES_TOO_LARGE: { zh: '鞋码偏大', category: '产品与描述' },
  JEWELRY_TOO_SMALL: { zh: '尺寸偏小', category: '产品与描述' },
  JEWELRY_TOO_LARGE: { zh: '尺寸偏大', category: '产品与描述' },
  WRONG_SIZE: { zh: '尺寸/尺码不符', category: '产品与描述' },
  EXPIRED_ITEM: { zh: '商品已过期', category: '产品与描述' },
  PRODUCT_NOT_ITALIC: { zh: '商品信息/规格有误', category: '产品与描述' },

  // === 物流与配送问题 ===
  DAMAGED_BY_CARRIER: { zh: '承运商运输损坏', category: '物流与配送' },
  CARRIER_DAMAGED: { zh: '承运商损坏', category: '物流与配送' },
  MISSED_ESTIMATED_DELIVERY: { zh: '错过预计送达时间', category: '物流与配送' },
  DELIVERY_TOO_LATE: { zh: '派送太晚', category: '物流与配送' },
  SHIPPING_BOX_DAMAGED: { zh: '运输外箱破损', category: '物流与配送' },
  UNDELIVERABLE_INSUFFICIENT_ADDRESS: { zh: '地址不详无法投递', category: '物流与配送' },
  UNDELIVERABLE_REFUSED: { zh: '买家拒收', category: '物流与配送' },
  UNDELIVERABLE_UNCLAIMED: { zh: '无人认领退回', category: '物流与配送' },
  UNDELIVERABLE_UNKNOWN: { zh: '未知原因无法投递', category: '物流与配送' },
  UNDELIVERABLE_FAILED_DELIVERY_ATTEMPTS: { zh: '多次派送失败', category: '物流与配送' },
  UNDELIVERABLE_MISSING_LABEL: { zh: '运单标签缺失', category: '物流与配送' },
  UNDELIVERABLE_CARRIER_MISS_SORTED: { zh: '承运商分拣错误', category: '物流与配送' },
  UNDELIVERABLE_ADDRESS_CHANGE: { zh: '地址变更无法投递', category: '物流与配送' },

  // === 仓储与发错货 ===
  DAMAGED_BY_FC: { zh: 'FBA仓库损坏', category: '仓储与发错' },
  PRODUCT_DAMAGED: { zh: '商品破损', category: '仓储与发错' },
  SWITCHEROO: { zh: '发错货 / 商品被调包', category: '仓储与发错' },
  WRONG_ITEM_SENT: { zh: '发错商品', category: '仓储与发错' },
  EXTRA_ITEM: { zh: '多发商品', category: '仓储与发错' },

  // === 其他 ===
  NO_REASON_GIVEN: { zh: '买家未填写原因', category: '其他' },
  OTHER: { zh: '其他原因', category: '其他' },
  UNKNOWN: { zh: '未知原因', category: '其他' }
};

const DISPOSITION_DICT = {
  SELLABLE: { zh: '可售（正常回库）', sellable: true, color: '#10b981' },
  CUSTOMER_DAMAGED: { zh: '买家损坏（不可售）', sellable: false, color: '#ef4444' },
  DEFECTIVE: { zh: '商品残次（不可售）', sellable: false, color: '#f97316' },
  CARRIER_DAMAGED: { zh: '承运商损坏（不可售）', sellable: false, color: '#f59e0b' },
  DAMAGED: { zh: '仓库损坏（不可售）', sellable: false, color: '#8b5cf6' },
  EXPIRED: { zh: '已过期（不可售）', sellable: false, color: '#64748b' },
  DISTRIBUTOR_DAMAGED: { zh: '供应商损坏（不可售）', sellable: false, color: '#ec4899' }
};

const STATUS_DICT = {
  'Unit returned to inventory': '已退回库存',
  'Reimbursed': '已获赔偿',
  'Repackaged Successfully': '已重新包装入库',
  'Pending repackaging': '等待重新包装',
  'Unit returned to inventory; Reimbursed': '已退回库存并赔偿'
};

const COMMENT_PHRASE_DICT = {
  'changed mind': '改变主意',
  'my needs changed': '需求变化',
  'found other item': '找到了其他商品',
  'found better price': '找到更低价格',
  'bought by mistake': '误买/买错了',
  'accidental order': '误下单',
  'no longer needed': '不再需要',
  'item arrived too late': '到货太晚',
  'missed estimated delivery': '超过预计送达时间',
  'product damaged': '商品损坏',
  'shipping box damaged': '外箱破损',
  'defective': '商品有缺陷',
  'does not work': '无法正常使用',
  "doesn't work": '无法正常使用',
  'not as described': '与描述不符',
  'inaccurate website description': '页面描述不准确',
  'wrong item was sent': '发错货了',
  'missing parts or accessories': '缺少配件',
  'missing parts': '缺少配件',
  'too small': '尺寸偏小',
  'too large': '尺寸偏大',
  'style not as expected': '款式不如预期',
  'quality not as expected': '质量不如预期',
  'poor quality': '质量差',
  'did not like': '不喜欢',
  'ordered wrong size': '拍错尺寸',
  'ordered wrong color': '拍错颜色',
  'incompatible or not useful': '不兼容或不适用',
  'not compatible': '不兼容',
  'gift not wanted': '礼物不想要',
  'peel off': '容易脱落',
  'hard to apply': '不好贴/难操作',
  'bad adhesion': '粘性不足'
};

const CATEGORY_COLORS = {
  '买家主观': '#3b82f6',
  '产品与描述': '#ef4444',
  '物流与配送': '#f59e0b',
  '仓储与发错': '#8b5cf6',
  '其他': '#64748b'
};

const CUSTOM_DICT_STORAGE_KEY = 'amazon_return_analyzer_custom_reasons_v1';

function loadCustomReasonDict() {
  try {
    const raw = localStorage.getItem(CUSTOM_DICT_STORAGE_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch (e) {
    return {};
  }
}

function saveCustomReasonDict(dict) {
  try {
    localStorage.setItem(CUSTOM_DICT_STORAGE_KEY, JSON.stringify(dict));
  } catch (e) {
    console.warn('保存自定义词典失败:', e);
  }
}

function getMergedReasonDict() {
  return Object.assign({}, DEFAULT_REASON_DICT, loadCustomReasonDict());
}

function translateReason(code) {
  const clean = String(code || '').trim().toUpperCase();
  if (!clean) {
    return { code: '(空)', zh: '未填写原因', category: '其他', isUnknown: false };
  }
  const dict = getMergedReasonDict();
  if (dict[clean]) {
    return {
      code: clean,
      zh: dict[clean].zh,
      category: dict[clean].category || '其他',
      isUnknown: false
    };
  }
  // 容错模糊匹配（如带空格或连字符）
  const normalized = clean.replace(/[\s-]+/g, '_');
  if (dict[normalized]) {
    return {
      code: clean,
      zh: dict[normalized].zh,
      category: dict[normalized].category || '其他',
      isUnknown: false
    };
  }
  return {
    code: clean,
    zh: clean + '（未收录）',
    category: '其他',
    isUnknown: true
  };
}

function translateDisposition(code) {
  const clean = String(code || '').trim().toUpperCase();
  if (!clean) return { code: '(空)', zh: '未知状态', sellable: false, color: '#94a3b8' };
  if (DISPOSITION_DICT[clean]) {
    return Object.assign({ code: clean }, DISPOSITION_DICT[clean]);
  }
  return { code: clean, zh: clean, sellable: false, color: '#94a3b8' };
}

function translateStatus(status) {
  const clean = String(status || '').trim();
  if (!clean) return '未知';
  return STATUS_DICT[clean] || clean;
}

function translateComment(comment) {
  const raw = String(comment || '').trim();
  if (!raw) return '';
  const parts = raw.split('|').map(p => p.trim()).filter(Boolean);
  const translatedParts = parts.map(part => {
    const key = part.toLowerCase();
    if (COMMENT_PHRASE_DICT[key]) {
      return COMMENT_PHRASE_DICT[key];
    }
    return part;
  });
  return translatedParts.join(' / ');
}

// 内置示例 CSV（基于用户真实表头与商品结构，补充丰富场景便于初次预览）
const SAMPLE_CSV_DATA = `店铺/站点,亚马逊订单编号,卖家订单编号,商品标题,ASIN,父ASIN,MSKU,产品名称,SKU,父产品名称,SPU,商品运营级别,品类,退货时间(市场时区),退货时间(零时区),订购时间(市场时区),FNSKU,退货数量,运营中心,库存属性,退货原因,标签,标签备注,买家备注,退货状态,LPN
JYN-1组-电脑办公-2005-2-AvanUS（B级）:US,112-9333239-9363449,112-9333239-9363449,"AFRITEE Happy New Year 2027 UV DTF Cup Wraps Bow Stickers for Water Bottle",B0HGM5ZYLY,B0DHN6WPFW,UV DTF-041B53232,手工艺品-uv杯贴-元旦新年2027-30pcs（8*8cm）,B0503232,,,C级,DTFbeitie-DTF杯贴,2026-12-07 13:07:19,2026-12-07 21:07:19,2026-10-31 21:12:56,X0059CHI87,1,MEM3,SELLABLE,UNWANTED_ITEM,,,,Unit returned to inventory,LPNNJ6W7SNR6W
JYN-1组-电脑办公-2005-2-AvanUS（B级）:US,112-9333239-9363449,112-9333239-9363449,"AFRITEE 2027 Happy New Year UV DTF Cup Wraps Waterproof Stickers for Glass",B0HGM8QMV9,B0DHN6WPFW,UV DTF-041B53233,手工艺品-uv杯贴-元旦新年2027金色-30pcs（8*8cm）,B0503233,,,C级,DTFbeitie-DTF杯贴,2026-12-07 13:06:44,2026-12-07 21:06:44,2026-10-31 21:12:56,X0059CHGU7,1,MEM3,SELLABLE,UNWANTED_ITEM,,,,Unit returned to inventory,LPNNJ6WR3Z6WW
JYN-1组-电脑办公-2005-2-AvanUS（B级）:US,112-9333239-9363449,112-9333239-9363449,"AFRITEE Christmas UV DTF Cup Wraps Winter Cute Snowman Transfer Stickers",B0H8ZL17QH,B0DF86YYC1,UV DTF-032B52932,手工艺品-uv杯贴-冬季-雪人-30pcs（8*8cm）,B0502932,,,A级,DTFbeitie-DTF杯贴,2026-12-07 13:04:47,2026-12-07 21:04:47,2026-10-31 21:12:56,X0057915UJ,1,MEM3,SELLABLE,UNWANTED_ITEM,,,Changed Mind|My needs changed,Unit returned to inventory,LPNNJ6NPVM72Z
JYN-1组-电脑办公-2005-2-AvanUS（B级）:US,113-4322726-6763417,113-4322726-6763417,"Christmas Transfer UV DTF Stickers - 8 Sheets Winter Green Watercolor Forest",B0DF853TF7,B0DF86YYC1,UV DTF-032A4306,UV DTF转印贴纸冬季水彩森林雪人主题款160z玻璃杯贴240*110mm8pc（设计款）,A040306,,,A级,DTFbeitie-DTF杯贴,2026-12-07 12:13:44,2026-12-07 20:13:44,2026-11-19 21:25:49,X004DHJMXX,1,LAS2,SELLABLE,UNWANTED_ITEM,,,Changed Mind|Found other item,Unit returned to inventory,LPNPMHF1310805
JYN-1组-电脑办公-2005-2-AvanUS（B级）:US,114-5128901-1122334,114-5128901-1122334,"Christmas Transfer UV DTF Stickers - 8 Sheets Winter Green Watercolor Forest",B0DF853TF7,B0DF86YYC1,UV DTF-032A4306,UV DTF转印贴纸冬季水彩森林雪人主题款160z玻璃杯贴240*110mm8pc（设计款）,A040306,,,A级,DTFbeitie-DTF杯贴,2026-12-06 16:40:12,2026-12-07 00:40:12,2026-11-28 09:10:00,X004DHJMXX,2,LAS2,DEFECTIVE,DEFECTIVE,,,Quality not as expected|Peel off,Unit returned to inventory,LPNPMHF1310901
JYN-1组-电脑办公-2005-2-AvanUS（B级）:US,114-6223411-9988771,114-6223411-9988771,"AFRITEE Christmas UV DTF Cup Wraps Winter Cute Snowman Transfer Stickers",B0H8ZL17QH,B0DF86YYC1,UV DTF-032B52932,手工艺品-uv杯贴-冬季-雪人-30pcs（8*8cm）,B0502932,,,A级,DTFbeitie-DTF杯贴,2026-12-06 10:22:30,2026-12-06 18:22:30,2026-11-29 14:20:00,X0057915UJ,1,MEM3,CUSTOMER_DAMAGED,NOT_AS_DESCRIBED,,,Not as described|Too small,Unit returned to inventory,LPNPMHF1310902
JYN-1组-电脑办公-2005-2-AvanUS（B级）:US,111-7832112-4455661,111-7832112-4455661,"AFRITEE Happy New Year 2027 UV DTF Cup Wraps Bow Stickers for Water Bottle",B0HGM5ZYLY,B0DHN6WPFW,UV DTF-041B53232,手工艺品-uv杯贴-元旦新年2027-30pcs（8*8cm）,B0503232,,,C级,DTFbeitie-DTF杯贴,2026-12-05 19:05:11,2026-12-06 03:05:11,2026-11-25 11:00:00,X0059CHI87,1,PHX5,CARRIER_DAMAGED,DAMAGED_BY_CARRIER,,,Shipping box damaged,Reimbursed,LPNPMHF1310903
JYN-1组-电脑办公-2005-2-AvanUS（B级）:US,111-8899123-7766554,111-8899123-7766554,"AFRITEE Christmas UV DTF Cup Wraps Winter Cute Snowman Transfer Stickers",B0H8ZL17QH,B0DF86YYC1,UV DTF-032B52932,手工艺品-uv杯贴-冬季-雪人-30pcs（8*8cm）,B0502932,,,A级,DTFbeitie-DTF杯贴,2026-12-05 08:15:44,2026-12-05 16:15:44,2026-11-27 10:15:00,X0057915UJ,1,MEM3,SELLABLE,ORDERED_WRONG_ITEM,,,Bought by mistake,Unit returned to inventory,LPNPMHF1310904
JYN-1组-电脑办公-2005-2-AvanUS（B级）:US,112-4455667-2233119,112-4455667-2233119,"Christmas Transfer UV DTF Stickers - 8 Sheets Winter Green Watercolor Forest",B0DF853TF7,B0DF86YYC1,UV DTF-032A4306,UV DTF转印贴纸冬季水彩森林雪人主题款160z玻璃杯贴240*110mm8pc（设计款）,A040306,,,A级,DTFbeitie-DTF杯贴,2026-12-04 15:30:00,2026-12-04 23:30:00,2026-11-20 18:45:00,X004DHJMXX,1,LAS2,SELLABLE,MISSED_ESTIMATED_DELIVERY,,,Item arrived too late,Unit returned to inventory,LPNPMHF1310905
JYN-1组-电脑办公-2005-2-AvanUS（B级）:US,113-9900112-3344556,113-9900112-3344556,"AFRITEE 2027 Happy New Year UV DTF Cup Wraps Waterproof Stickers for Glass",B0HGM8QMV9,B0DHN6WPFW,UV DTF-041B53233,手工艺品-uv杯贴-元旦新年2027金色-30pcs（8*8cm）,B0503233,,,C级,DTFbeitie-DTF杯贴,2026-12-03 11:20:00,2026-12-03 19:20:00,2026-11-26 12:00:00,X0059CHGU7,1,DFW7,DEFECTIVE,QUALITY_UNACCEPTABLE,,,Poor quality|Hard to apply,Unit returned to inventory,LPNPMHF1310906
JYN-1组-电脑办公-2005-2-AvanUS（B级）:US,114-1234567-8901234,114-1234567-8901234,"AFRITEE Floral UV DTF Cup Wraps 16oz Boho Wildflower Transfer Stickers",B0C9KL8812,B0C9KL0001,UV DTF-018B21001,手工艺品-uv杯贴-波西米亚野花-16oz-8pcs,B021001,,,B级,DTFbeitie-DTF杯贴,2026-12-02 14:11:00,2026-12-02 22:11:00,2026-11-24 08:30:00,X003AA1122,2,ONT8,SELLABLE,UNWANTED_ITEM,,,Changed Mind|Found better price,Unit returned to inventory,LPNPMHF1310907
JYN-1组-电脑办公-2005-2-AvanUS（B级）:US,114-7654321-1098765,114-7654321-1098765,"AFRITEE Floral UV DTF Cup Wraps 16oz Boho Wildflower Transfer Stickers",B0C9KL8812,B0C9KL0001,UV DTF-018B21001,手工艺品-uv杯贴-波西米亚野花-16oz-8pcs,B021001,,,B级,DTFbeitie-DTF杯贴,2026-12-01 09:45:00,2026-12-01 17:45:00,2026-11-22 15:10:00,X003AA1122,1,ONT8,CUSTOMER_DAMAGED,MISSING_PARTS,,,Missing parts,Unit returned to inventory,LPNPMHF1310908`;
