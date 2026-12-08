// 亚马逊退货订单周报分析台核心逻辑

const state = {
  rawRows: [],        // 原始行对象（保留原表字段用于导出）
  records: [],        // 清洗+翻译后的标准记录
  filtered: [],       // 当前筛选条件下的记录
  fileName: '',
  topDim: 'sku',      // Top10 切换维度：sku / asin / parentAsin / category / fc
  actionTab: 'product', // 排查清单Tab：product / unsellable / ab / all
  actionMinQty: 1,
  actionItems: [],
  selectedActionKeys: new Set(),
  page: 1,
  pageSize: 20,
  searchQuery: '',
  charts: {}
};

// ===== 工具函数 =====

function getField(row, names) {
  for (const name of names) {
    if (row[name] !== undefined && row[name] !== null && String(row[name]).trim() !== '') {
      return row[name];
    }
  }
  // 忽略前后空格匹配
  const keys = Object.keys(row);
  for (const name of names) {
    const found = keys.find(k => k.trim() === name);
    if (found && row[found] !== undefined && row[found] !== null && String(row[found]).trim() !== '') {
      return row[found];
    }
  }
  return '';
}

function parseDateValue(val) {
  if (val === undefined || val === null || val === '') return null;
  if (val instanceof Date && !isNaN(val.getTime())) return val;
  if (typeof val === 'number' && val > 20000 && val < 90000) {
    // Excel 序列日期转 JS Date
    const utcDays = Math.floor(val - 25569);
    const utcVal = utcDays * 86400;
    const fractionalDay = val - Math.floor(val);
    const seconds = Math.round(fractionalDay * 86400);
    return new Date((utcVal + seconds) * 1000);
  }
  const str = String(val).trim();
  if (!str) return null;
  // 替换连字符兼容 Safari/旧浏览器
  const isoStr = str.replace(/\//g, '-').replace(' ', 'T');
  const d = new Date(isoStr);
  if (!isNaN(d.getTime())) return d;
  const d2 = new Date(str);
  return isNaN(d2.getTime()) ? null : d2;
}

function formatDateYMD(d) {
  if (!d) return '';
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function formatDateTime(d) {
  if (!d) return '-';
  const ymd = formatDateYMD(d);
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${ymd} ${hh}:${mm}`;
}

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function pct(part, total) {
  if (!total) return '0.0%';
  return ((part / total) * 100).toFixed(1) + '%';
}

function getCategoryTagClass(cat) {
  switch (cat) {
    case '买家主观': return 'tag-blue';
    case '产品与描述': return 'tag-red';
    case '物流与配送': return 'tag-amber';
    case '仓储与发错': return 'tag-purple';
    default: return 'tag-gray';
  }
}

// ===== 数据解析与标准化 =====

function processRawRows(rawRows, fileName) {
  state.rawRows = rawRows;
  state.fileName = fileName;
  rebuildRecords();
  populateFilterOptions();
  applyFiltersAndRender();

  document.getElementById('uploadHero').style.display = 'none';
  document.getElementById('dashboard').classList.add('active');
  document.getElementById('btnUploadNew').style.display = 'inline-flex';
  document.getElementById('btnExportExcel').style.display = 'inline-flex';
  document.getElementById('btnPrintReport').style.display = 'inline-flex';
  document.getElementById('fileInfoSubtitle').textContent = `当前文件：${fileName}（共 ${state.records.length} 条退货记录）`;

  // 确保隐藏状态下容器恢复后图表尺寸正确
  setTimeout(resizeAllCharts, 60);
}

function rebuildRecords() {
  const unknownCodes = new Set();

  state.records = state.rawRows.map((row, idx) => {
    const store = String(getField(row, ['店铺/站点', '店铺', 'Store']) || '未知店铺').trim();
    const orderId = String(getField(row, ['亚马逊订单编号', '订单编号', 'order-id', 'Order ID']) || '').trim();
    const title = String(getField(row, ['商品标题', 'Title', 'product-name']) || '').trim();
    const asin = String(getField(row, ['ASIN', 'asin']) || '').trim();
    const parentAsin = String(getField(row, ['父ASIN', 'Parent ASIN']) || '').trim();
    const msku = String(getField(row, ['MSKU', 'msku']) || '').trim();
    const productName = String(getField(row, ['产品名称', '品名']) || title || sku || '未命名商品').trim();
    const sku = String(getField(row, ['SKU', 'sku']) || msku || asin || '未知SKU').trim();
    const level = String(getField(row, ['商品运营级别', '运营级别', '级别']) || '未分级').trim();
    const category = String(getField(row, ['品类', '分类', 'Category']) || '未分类').trim();
    const fc = String(getField(row, ['运营中心', 'fulfillment-center-id', 'FC']) || '未知仓库').trim();

    const returnDateRaw = getField(row, ['退货时间(市场时区)', '退货时间(零时区)', '退货时间', 'return-date']);
    const orderDateRaw = getField(row, ['订购时间(市场时区)', '订购时间', 'order-date']);
    const returnDate = parseDateValue(returnDateRaw);
    const orderDate = parseDateValue(orderDateRaw);
    const returnDateStr = formatDateYMD(returnDate);

    let daysDiff = null;
    if (returnDate && orderDate) {
      const diff = Math.round((returnDate.getTime() - orderDate.getTime()) / (1000 * 3600 * 24));
      if (diff >= 0 && diff <= 1000) daysDiff = diff;
    }

    const qtyRaw = Number(getField(row, ['退货数量', '数量', 'quantity']));
    const qty = Number.isFinite(qtyRaw) && qtyRaw > 0 ? qtyRaw : 1;

    const reasonRaw = String(getField(row, ['退货原因', 'reason']) || '').trim();
    const reasonInfo = translateReason(reasonRaw);
    if (reasonInfo.isUnknown) {
      unknownCodes.add(reasonInfo.code);
    }

    const dispRaw = String(getField(row, ['库存属性', 'detailed-disposition']) || '').trim();
    const dispInfo = translateDisposition(dispRaw);

    const statusRaw = String(getField(row, ['退货状态', 'status']) || '').trim();
    const statusZh = translateStatus(statusRaw);

    const commentRaw = String(getField(row, ['买家备注', 'customer-comments']) || '').trim();
    const commentZh = translateComment(commentRaw);

    return {
      idx,
      raw: row,
      store,
      orderId,
      title,
      asin,
      parentAsin: parentAsin || asin || '未知父ASIN',
      msku,
      productName,
      sku,
      level,
      category,
      fc,
      returnDate,
      returnDateStr,
      orderDate,
      daysDiff,
      qty,
      reasonCode: reasonInfo.code,
      reasonZh: reasonInfo.zh,
      reasonCategory: reasonInfo.category,
      reasonUnknown: reasonInfo.isUnknown,
      dispCode: dispInfo.code,
      dispZh: dispInfo.zh,
      sellable: dispInfo.sellable,
      dispColor: dispInfo.color,
      statusRaw,
      statusZh,
      commentRaw,
      commentZh
    };
  });

  // 更新未收录提醒
  const unknownList = Array.from(unknownCodes);
  const badge = document.getElementById('unknownBadge');
  const alertBar = document.getElementById('unknownAlertBar');
  if (unknownList.length > 0) {
    badge.style.display = 'inline-flex';
    badge.textContent = unknownList.length;
    alertBar.classList.add('show');
    document.getElementById('unknownAlertText').textContent =
      `发现 ${unknownList.length} 个词典未收录的退货原因代码：${unknownList.slice(0, 5).join('、')}${unknownList.length > 5 ? ' 等' : ''}，可点击右侧一键补充中文翻译。`;
  } else {
    badge.style.display = 'none';
    alertBar.classList.remove('show');
  }
}

function populateFilterOptions() {
  const fillSelect = (id, values, defaultLabel) => {
    const sel = document.getElementById(id);
    const prev = sel.value;
    sel.innerHTML = `<option value="">${defaultLabel}</option>`;
    values.sort().forEach(v => {
      const opt = document.createElement('option');
      opt.value = v;
      opt.textContent = v;
      sel.appendChild(opt);
    });
    if (values.includes(prev)) sel.value = prev;
  };

  fillSelect('filterStore', [...new Set(state.records.map(r => r.store))], '全部店铺');
  fillSelect('filterCategory', [...new Set(state.records.map(r => r.category))], '全部品类');
  fillSelect('filterLevel', [...new Set(state.records.map(r => r.level))], '全部级别');
  fillSelect('filterReasonCat', [...new Set(state.records.map(r => r.reasonCategory))], '全部归类');
  fillSelect('filterDisposition', [...new Set(state.records.map(r => r.dispZh))], '全部属性');

  const dates = state.records.map(r => r.returnDateStr).filter(Boolean).sort();
  document.getElementById('filterStartDate').value = dates[0] || '';
  document.getElementById('filterEndDate').value = dates[dates.length - 1] || '';
}

function applyFiltersAndRender() {
  const startDate = document.getElementById('filterStartDate').value;
  const endDate = document.getElementById('filterEndDate').value;
  const store = document.getElementById('filterStore').value;
  const category = document.getElementById('filterCategory').value;
  const level = document.getElementById('filterLevel').value;
  const reasonCat = document.getElementById('filterReasonCat').value;
  const dispZh = document.getElementById('filterDisposition').value;

  state.filtered = state.records.filter(r => {
    if (startDate && r.returnDateStr && r.returnDateStr < startDate) return false;
    if (endDate && r.returnDateStr && r.returnDateStr > endDate) return false;
    if (store && r.store !== store) return false;
    if (category && r.category !== category) return false;
    if (level && r.level !== level) return false;
    if (reasonCat && r.reasonCategory !== reasonCat) return false;
    if (dispZh && r.dispZh !== dispZh) return false;
    return true;
  });

  state.page = 1;
  renderKPIsAndSummary();
  renderAllCharts();
  renderActionSkuTable();
  renderDetailTable();
}

// ===== KPI 与领导视角摘要 =====

function renderKPIsAndSummary() {
  const rows = state.filtered;
  const totalQty = rows.reduce((s, r) => s + r.qty, 0);
  const uniqueOrders = new Set(rows.map(r => r.orderId).filter(Boolean)).size;

  const sellableQty = rows.filter(r => r.sellable).reduce((s, r) => s + r.qty, 0);
  const unsellableQty = totalQty - sellableQty;
  const unsellableRate = totalQty ? (unsellableQty / totalQty) * 100 : 0;

  const productIssueQty = rows
    .filter(r => r.reasonCategory === '产品与描述')
    .reduce((s, r) => s + r.qty, 0);

  // 头号退货原因
  const reasonMap = {};
  rows.forEach(r => {
    reasonMap[r.reasonZh] = (reasonMap[r.reasonZh] || 0) + r.qty;
  });
  const sortedReasons = Object.entries(reasonMap).sort((a, b) => b[1] - a[1]);
  const topReason = sortedReasons[0] || ['暂无数据', 0];

  // 平均/中位数退货天数
  const validDays = rows.map(r => r.daysDiff).filter(d => d !== null).sort((a, b) => a - b);
  let avgDaysStr = '-';
  let medianDaysStr = '-';
  if (validDays.length > 0) {
    const avg = validDays.reduce((a, b) => a + b, 0) / validDays.length;
    avgDaysStr = avg.toFixed(1) + ' 天';
    const mid = Math.floor(validDays.length / 2);
    const median = validDays.length % 2 ? validDays[mid] : (validDays[mid - 1] + validDays[mid]) / 2;
    medianDaysStr = median.toFixed(1);
  }

  // 头号退货 SKU
  const skuMap = {};
  rows.forEach(r => {
    if (!skuMap[r.sku]) skuMap[r.sku] = { qty: 0, level: r.level, name: r.productName };
    skuMap[r.sku].qty += r.qty;
  });
  const topSku = Object.entries(skuMap).sort((a, b) => b[1].qty - a[1].qty)[0];

  // A级商品退货占比
  const levelAQty = rows.filter(r => r.level.toUpperCase().startsWith('A')).reduce((s, r) => s + r.qty, 0);

  // 更新横幅快捷按钮上的 SKU 数量
  const prodSkuCount = new Set(rows.filter(r => r.reasonCategory === '产品与描述').map(r => r.sku)).size;
  const unsellSkuCount = new Set(rows.filter(r => !r.sellable).map(r => r.sku)).size;
  const elProdCnt = document.getElementById('bannerProductSkuCount');
  const elUnsellCnt = document.getElementById('bannerUnsellableSkuCount');
  if (elProdCnt) elProdCnt.textContent = prodSkuCount;
  if (elUnsellCnt) elUnsellCnt.textContent = unsellSkuCount;

  // 更新 KPI
  document.getElementById('kpiTotalQty').textContent = totalQty.toLocaleString();
  document.getElementById('kpiTotalOrders').textContent = `涉及 ${uniqueOrders.toLocaleString()} 笔订单 / ${rows.length.toLocaleString()} 条记录`;

  document.getElementById('kpiUnsellableRate').textContent = unsellableRate.toFixed(1) + '%';
  document.getElementById('kpiUnsellableCount').textContent = `不可售 ${unsellableQty} 件 / 可售 ${sellableQty} 件`;
  const unsellCard = document.getElementById('kpiUnsellableCard');
  unsellCard.classList.toggle('danger', unsellableRate >= 20);

  document.getElementById('kpiProductIssueRate').textContent = pct(productIssueQty, totalQty);
  document.getElementById('kpiProductIssueCount').textContent = `产品/描述可控问题 ${productIssueQty} 件`;

  document.getElementById('kpiTopReason').textContent = topReason[0];
  document.getElementById('kpiTopReasonSub').textContent = `${topReason[1]} 件（占 ${pct(topReason[1], totalQty)}）`;

  document.getElementById('kpiAvgDays').textContent = avgDaysStr;
  document.getElementById('kpiAvgDaysSub').textContent = `中位数 ${medianDaysStr} 天`;

  // 更新管理层摘要
  const dates = rows.map(r => r.returnDateStr).filter(Boolean).sort();
  const dateRangeText = dates.length
    ? (dates[0] === dates[dates.length - 1] ? dates[0] : `${dates[0]} 至 ${dates[dates.length - 1]}`)
    : '无日期数据';
  document.getElementById('summaryDateRange').textContent = `统计周期：${dateRangeText}`;

  if (totalQty === 0) {
    document.getElementById('summaryText').innerHTML = '当前筛选条件下暂无退货记录，请放宽筛选条件。';
    return;
  }

  const skuSummary = topSku
    ? `退货最多单品为 <strong>${escapeHtml(topSku[0])}</strong>（${topSku[1].qty} 件，${escapeHtml(topSku[1].level)}），`
    : '';
  const levelASummary = levelAQty > 0
    ? `A 级核心主力款共退货 <strong>${levelAQty} 件</strong>（占 ${pct(levelAQty, totalQty)}）。`
    : '';
  const advice = productIssueQty / totalQty >= 0.25
    ? '⚠️ 产品与描述类可控问题占比较高，建议优先排查高频 SKU 的详情页描述、尺寸标注与品控。'
    : unsellableRate >= 25
      ? '⚠️ 不可售货损率偏高，建议核查外包装抗压能力及买家损坏原因，必要时向亚马逊申请索赔。'
      : '整体退货以买家主观原因（如不想要/买错）为主，货损处于相对可控区间。';

  document.getElementById('summaryText').innerHTML =
    `本期共发生退货 <strong>${totalQty} 件</strong>（涉及 <strong>${uniqueOrders} 笔</strong>订单）。` +
    `头号退货原因为 <strong>「${escapeHtml(topReason[0])}」</strong>（${topReason[1]} 件，占比 <strong>${pct(topReason[1], totalQty)}</strong>）；` +
    `其中产品与描述类可控问题占 <strong>${pct(productIssueQty, totalQty)}</strong>，不可售货损率为 <strong>${unsellableRate.toFixed(1)}%</strong>（${unsellableQty} 件）。` +
    `${skuSummary}${levelASummary}${advice}`;
}

// ===== 图表渲染（自动适配明暗主题） =====

function getChartTheme() {
  const isDark = document.documentElement.getAttribute('data-dark') === 'true';
  return {
    isDark,
    text: isDark ? '#E2E8F0' : '#334155',
    subText: isDark ? '#94A3B8' : '#64748B',
    splitLine: isDark ? '#233046' : '#F1F5F9',
    axisLine: isDark ? '#334155' : '#E2E8F0',
    pieBorder: isDark ? '#131C2E' : '#FFFFFF',
    exportBg: isDark ? '#131C2E' : '#FFFFFF'
  };
}

function getChart(id) {
  if (!state.charts[id]) {
    state.charts[id] = echarts.init(document.getElementById(id));
  }
  return state.charts[id];
}

function resizeAllCharts() {
  Object.values(state.charts).forEach(ch => ch && ch.resize());
}

window.addEventListener('resize', resizeAllCharts);

// 监听工作台切主题消息，实时重绘全部 ECharts 图表
window.addEventListener('message', e => {
  if (e && e.data && e.data.type === 'CCS_SET_THEME' && state.records.length) {
    setTimeout(renderAllCharts, 40);
  }
});
window.addEventListener('storage', e => {
  if (e.key === 'ccs_workbench_theme' && state.records.length) {
    setTimeout(renderAllCharts, 40);
  }
});

function renderAllCharts() {
  renderReasonChart();
  renderCategoryChart();
  renderTrendChart();
  renderDispositionChart();
  renderTopItemChart();
  renderLevelChart();
  renderCycleChart();
  renderCommentChart();
}

// 图1：退货原因排行
function renderReasonChart() {
  const chart = getChart('reasonChart');
  const ct = getChartTheme();
  const rows = state.filtered;
  const totalQty = rows.reduce((s, r) => s + r.qty, 0);

  const map = {};
  rows.forEach(r => {
    if (!map[r.reasonZh]) {
      map[r.reasonZh] = { qty: 0, code: r.reasonCode, category: r.reasonCategory };
    }
    map[r.reasonZh].qty += r.qty;
  });

  const sorted = Object.entries(map)
    .map(([zh, info]) => ({ zh, ...info }))
    .sort((a, b) => b.qty - a.qty)
    .slice(0, 15)
    .reverse();

  chart.setOption({
    tooltip: {
      trigger: 'axis',
      axisPointer: { type: 'shadow' },
      formatter: params => {
        const p = params[0];
        const d = sorted[p.dataIndex];
        return `<div style="font-weight:700;margin-bottom:4px">${escapeHtml(d.zh)}</div>
                <div style="font-size:12px;color:#64748b">英文代码：${escapeHtml(d.code)}</div>
                <div style="font-size:12px;color:#64748b">责任归类：${escapeHtml(d.category)}</div>
                <div style="margin-top:4px">退货件数：<b>${d.qty} 件</b>（占 ${pct(d.qty, totalQty)}）</div>`;
      }
    },
    grid: { left: 16, right: 95, top: 14, bottom: 16, containLabel: true },
    xAxis: { type: 'value', axisLabel: { color: ct.subText }, splitLine: { lineStyle: { color: ct.splitLine } } },
    yAxis: {
      type: 'category',
      data: sorted.map(d => d.zh),
      axisLabel: { fontSize: 12, color: ct.text },
      axisLine: { lineStyle: { color: ct.axisLine } }
    },
    series: [{
      type: 'bar',
      barMaxWidth: 26,
      data: sorted.map(d => ({
        value: d.qty,
        itemStyle: {
          color: CATEGORY_COLORS[d.category] || '#3b82f6',
          borderRadius: [0, 6, 6, 0]
        }
      })),
      label: {
        show: true,
        position: 'right',
        fontSize: 12,
        color: ct.text,
        formatter: p => `${p.value} 件 (${pct(p.value, totalQty)})`
      }
    }]
  }, true);
}

// 图2：退货责任归类
function renderCategoryChart() {
  const chart = getChart('categoryChart');
  const ct = getChartTheme();
  const map = {};
  state.filtered.forEach(r => {
    map[r.reasonCategory] = (map[r.reasonCategory] || 0) + r.qty;
  });
  const data = Object.entries(map)
    .map(([name, value]) => ({
      name,
      value,
      itemStyle: { color: CATEGORY_COLORS[name] || '#94a3b8' }
    }))
    .sort((a, b) => b.value - a.value);

  chart.setOption({
    tooltip: { trigger: 'item', formatter: '{b}：{c} 件 ({d}%)' },
    legend: { bottom: 6, icon: 'circle', textStyle: { fontSize: 12, color: ct.text } },
    series: [{
      type: 'pie',
      radius: ['44%', '72%'],
      center: ['50%', '44%'],
      avoidLabelOverlap: true,
      itemStyle: { borderRadius: 6, borderColor: ct.pieBorder, borderWidth: 2 },
      label: { formatter: '{b}\n{d}%', fontSize: 12, color: ct.text },
      data
    }]
  }, true);
}

// 图3：每日退货趋势（可售 vs 不可售堆叠面积/柱状）
function renderTrendChart() {
  const chart = getChart('trendChart');
  const ct = getChartTheme();
  const dayMap = {};
  state.filtered.forEach(r => {
    if (!r.returnDateStr) return;
    if (!dayMap[r.returnDateStr]) dayMap[r.returnDateStr] = { sellable: 0, unsellable: 0 };
    if (r.sellable) dayMap[r.returnDateStr].sellable += r.qty;
    else dayMap[r.returnDateStr].unsellable += r.qty;
  });
  const days = Object.keys(dayMap).sort();

  chart.setOption({
    tooltip: { trigger: 'axis' },
    legend: { top: 0, right: 10, icon: 'roundRect', textStyle: { color: ct.text } },
    grid: { left: 16, right: 20, top: 36, bottom: 20, containLabel: true },
    xAxis: {
      type: 'category',
      data: days,
      axisLabel: { color: ct.subText },
      axisLine: { lineStyle: { color: ct.axisLine } }
    },
    yAxis: {
      type: 'value',
      minInterval: 1,
      axisLabel: { color: ct.subText },
      splitLine: { lineStyle: { color: ct.splitLine } }
    },
    series: [
      {
        name: '总退货件数',
        type: 'line',
        smooth: true,
        symbolSize: 7,
        itemStyle: { color: '#38bdf8' },
        areaStyle: {
          color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [
            { offset: 0, color: 'rgba(56,189,248,0.25)' },
            { offset: 1, color: 'rgba(56,189,248,0.02)' }
          ])
        },
        data: days.map(d => dayMap[d].sellable + dayMap[d].unsellable)
      },
      {
        name: '不可售（货损）',
        type: 'bar',
        barMaxWidth: 20,
        itemStyle: { color: '#ef4444', borderRadius: [4, 4, 0, 0] },
        data: days.map(d => dayMap[d].unsellable)
      }
    ]
  }, true);
}

// 图4：库存属性（货损结构）
function renderDispositionChart() {
  const chart = getChart('dispositionChart');
  const ct = getChartTheme();
  const map = {};
  state.filtered.forEach(r => {
    if (!map[r.dispZh]) map[r.dispZh] = { value: 0, color: r.dispColor };
    map[r.dispZh].value += r.qty;
  });
  const data = Object.entries(map)
    .map(([name, info]) => ({ name, value: info.value, itemStyle: { color: info.color } }))
    .sort((a, b) => b.value - a.value);

  chart.setOption({
    tooltip: { trigger: 'item', formatter: '{b}：{c} 件 ({d}%)' },
    legend: { bottom: 6, icon: 'circle', textStyle: { fontSize: 11.5, color: ct.text } },
    series: [{
      type: 'pie',
      radius: ['42%', '70%'],
      center: ['50%', '43%'],
      itemStyle: { borderRadius: 6, borderColor: ct.pieBorder, borderWidth: 2 },
      label: { formatter: '{d}%', fontSize: 12, color: ct.text },
      data
    }]
  }, true);
}

// 图5：退货重灾区 Top 10（多维切换）
function renderTopItemChart() {
  const chart = getChart('topItemChart');
  const ct = getChartTheme();
  const dim = state.topDim;
  const rows = state.filtered;
  const totalQty = rows.reduce((s, r) => s + r.qty, 0);

  const map = {};
  rows.forEach(r => {
    let key = r.sku;
    if (dim === 'asin') key = r.asin || '未知ASIN';
    else if (dim === 'parentAsin') key = r.parentAsin;
    else if (dim === 'category') key = r.category;
    else if (dim === 'fc') key = r.fc;

    if (!map[key]) {
      map[key] = { qty: 0, unsellable: 0, name: r.productName, level: r.level, reasons: {} };
    }
    map[key].qty += r.qty;
    if (!r.sellable) map[key].unsellable += r.qty;
    map[key].reasons[r.reasonZh] = (map[key].reasons[r.reasonZh] || 0) + r.qty;
  });

  const sorted = Object.entries(map)
    .map(([key, info]) => {
      const topR = Object.entries(info.reasons).sort((a, b) => b[1] - a[1])[0];
      return { key, ...info, topReason: topR ? `${topR[0]} (${topR[1]}件)` : '-' };
    })
    .sort((a, b) => b.qty - a.qty)
    .slice(0, 10)
    .reverse();

  chart.setOption({
    tooltip: {
      trigger: 'axis',
      axisPointer: { type: 'shadow' },
      formatter: params => {
        const d = sorted[params[0].dataIndex];
        const extra = (dim === 'sku' || dim === 'asin')
          ? `<div style="font-size:12px;color:#475569;max-width:260px;white-space:normal">产品：${escapeHtml(d.name)}</div>
             <div style="font-size:12px;color:#475569">运营级别：${escapeHtml(d.level)}</div>`
          : '';
        return `<div style="font-weight:700;margin-bottom:4px">${escapeHtml(d.key)}</div>
                ${extra}
                <div>退货件数：<b>${d.qty} 件</b>（占 ${pct(d.qty, totalQty)}）</div>
                <div>其中不可售：<b>${d.unsellable} 件</b></div>
                <div style="color:#dc2626">头号原因：${escapeHtml(d.topReason)}</div>`;
      }
    },
    grid: { left: 16, right: 70, top: 14, bottom: 16, containLabel: true },
    xAxis: { type: 'value', minInterval: 1, axisLabel: { color: ct.subText }, splitLine: { lineStyle: { color: ct.splitLine } } },
    yAxis: {
      type: 'category',
      data: sorted.map(d => d.key),
      axisLabel: { fontSize: 12, color: ct.text },
      axisLine: { lineStyle: { color: ct.axisLine } }
    },
    series: [{
      type: 'bar',
      barMaxWidth: 24,
      itemStyle: {
        color: new echarts.graphic.LinearGradient(0, 0, 1, 0, [
          { offset: 0, color: '#3b82f6' },
          { offset: 1, color: '#6366f1' }
        ]),
        borderRadius: [0, 6, 6, 0]
      },
      label: {
        show: true,
        position: 'right',
        fontSize: 12,
        color: ct.text,
        formatter: '{c} 件'
      },
      data: sorted.map(d => d.qty)
    }]
  }, true);
}

// 图6：商品运营级别退货分布
function renderLevelChart() {
  const chart = getChart('levelChart');
  const ct = getChartTheme();
  const map = {};
  state.filtered.forEach(r => {
    map[r.level] = (map[r.level] || 0) + r.qty;
  });
  const levelColors = { 'A级': '#ef4444', 'B级': '#f59e0b', 'C级': '#3b82f6', 'D级': '#10b981' };
  const entries = Object.entries(map).sort((a, b) => a[0].localeCompare(b[0]));

  chart.setOption({
    tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' } },
    grid: { left: 16, right: 20, top: 24, bottom: 20, containLabel: true },
    xAxis: { type: 'category', data: entries.map(e => e[0]), axisLabel: { color: ct.text }, axisLine: { lineStyle: { color: ct.axisLine } } },
    yAxis: { type: 'value', minInterval: 1, axisLabel: { color: ct.subText }, splitLine: { lineStyle: { color: ct.splitLine } } },
    series: [{
      type: 'bar',
      barMaxWidth: 42,
      label: { show: true, position: 'top', color: ct.text, formatter: '{c} 件' },
      data: entries.map(([lv, val]) => ({
        value: val,
        itemStyle: {
          color: levelColors[lv] || '#64748b',
          borderRadius: [6, 6, 0, 0]
        }
      }))
    }]
  }, true);
}

// 图7：订购至退货周期分布
function renderCycleChart() {
  const chart = getChart('cycleChart');
  const ct = getChartTheme();
  const buckets = [
    { label: '0-7天', min: 0, max: 7, count: 0 },
    { label: '8-15天', min: 8, max: 15, count: 0 },
    { label: '16-30天', min: 16, max: 30, count: 0 },
    { label: '31-60天', min: 31, max: 60, count: 0 },
    { label: '60天以上', min: 61, max: 99999, count: 0 }
  ];
  state.filtered.forEach(r => {
    if (r.daysDiff === null) return;
    const b = buckets.find(x => r.daysDiff >= x.min && r.daysDiff <= x.max);
    if (b) b.count += r.qty;
  });

  chart.setOption({
    tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' } },
    grid: { left: 16, right: 20, top: 24, bottom: 20, containLabel: true },
    xAxis: { type: 'category', data: buckets.map(b => b.label), axisLabel: { color: ct.text }, axisLine: { lineStyle: { color: ct.axisLine } } },
    yAxis: { type: 'value', minInterval: 1, axisLabel: { color: ct.subText }, splitLine: { lineStyle: { color: ct.splitLine } } },
    series: [{
      type: 'bar',
      barMaxWidth: 40,
      itemStyle: { color: '#0ea5e9', borderRadius: [6, 6, 0, 0] },
      label: { show: true, position: 'top', color: ct.text, formatter: '{c} 件' },
      data: buckets.map(b => b.count)
    }]
  }, true);
}

// 图8：买家备注高频反馈
function renderCommentChart() {
  const chart = getChart('commentChart');
  const ct = getChartTheme();
  const phraseMap = {};
  state.filtered.forEach(r => {
    if (!r.commentZh) return;
    const parts = r.commentZh.split('/').map(s => s.trim()).filter(Boolean);
    parts.forEach(p => {
      phraseMap[p] = (phraseMap[p] || 0) + r.qty;
    });
  });

  const sorted = Object.entries(phraseMap)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 10)
    .reverse();

  if (sorted.length === 0) {
    chart.setOption({
      title: {
        text: '当前筛选数据中暂无买家备注',
        left: 'center',
        top: 'middle',
        textStyle: { color: ct.subText, fontSize: 13, fontWeight: 'normal' }
      },
      xAxis: { show: false },
      yAxis: { show: false },
      series: []
    }, true);
    return;
  }

  chart.setOption({
    title: { show: false },
    tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' } },
    grid: { left: 16, right: 56, top: 12, bottom: 16, containLabel: true },
    xAxis: { type: 'value', minInterval: 1, axisLabel: { color: ct.subText }, splitLine: { lineStyle: { color: ct.splitLine } } },
    yAxis: { type: 'category', data: sorted.map(s => s[0]), axisLabel: { fontSize: 12, color: ct.text }, axisLine: { lineStyle: { color: ct.axisLine } } },
    series: [{
      type: 'bar',
      barMaxWidth: 22,
      itemStyle: { color: '#14b8a6', borderRadius: [0, 5, 5, 0] },
      label: { show: true, position: 'right', color: ct.text, formatter: '{c} 次' },
      data: sorted.map(s => s[1])
    }]
  }, true);
}

// ===== 需优先排查 SKU 行动清单（聚合汇总 + 批量复制） =====

let toastTimer = null;
function showToast(msg) {
  const el = document.getElementById('toast');
  if (!el) return;
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 2600);
}

function copyTextToClipboard(text, successMsg) {
  if (!text) {
    showToast('⚠️ 没有可复制的内容，请先勾选 SKU');
    return;
  }
  const fallbackCopy = () => {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    try {
      document.execCommand('copy');
      showToast(successMsg);
    } catch (err) {
      alert('复制失败，请手动复制：\n' + text);
    }
    document.body.removeChild(ta);
  };

  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(text).then(() => showToast(successMsg)).catch(fallbackCopy);
  } else {
    fallbackCopy();
  }
}

function getFixSuggestion(item) {
  const codes = Object.keys(item.reasonCodes);
  const tips = [];
  if (codes.some(c => c.includes('NOT_AS_DESCRIBED') || c.includes('INACCURATE'))) {
    tips.push('核查主图尺寸标尺与五点描述');
  }
  if (codes.some(c => c.includes('DEFECTIVE') || c.includes('QUALITY'))) {
    tips.push('抽检批次品控与退回残次件');
  }
  if (codes.some(c => c.includes('MISSING_PARTS'))) {
    tips.push('核查仓库打包与配件清单防漏发');
  }
  if (codes.some(c => c.includes('SIZE') || c.includes('TOO_SMALL') || c.includes('TOO_LARGE'))) {
    tips.push('优化尺码表与规格说明');
  }
  if (codes.some(c => c.includes('DAMAGED') || c.includes('CARRIER'))) {
    tips.push('加固外包装/核查索赔资格');
  }
  if (item.unsellableQty > 0 && tips.length === 0) {
    tips.push('排查货损原因并评估亚马逊索赔');
  }
  return tips.length ? tips.join('；') : '结合买家备注复核详情页与预期差';
}

function buildActionSkuItems() {
  const map = new Map();
  state.filtered.forEach(r => {
    const key = `${r.sku}||${r.asin}`;
    if (!map.has(key)) {
      map.set(key, {
        key,
        sku: r.sku,
        asin: r.asin || '-',
        productName: r.productName,
        level: r.level,
        category: r.category,
        totalQty: 0,
        productIssueQty: 0,
        unsellableQty: 0,
        reasons: {},
        reasonCodes: {},
        comments: {}
      });
    }
    const it = map.get(key);
    it.totalQty += r.qty;
    if (r.reasonCategory === '产品与描述') it.productIssueQty += r.qty;
    if (!r.sellable) it.unsellableQty += r.qty;
    it.reasons[r.reasonZh] = (it.reasons[r.reasonZh] || 0) + r.qty;
    it.reasonCodes[r.reasonCode] = (it.reasonCodes[r.reasonCode] || 0) + r.qty;
    if (r.commentZh) {
      it.comments[r.commentZh] = (it.comments[r.commentZh] || 0) + r.qty;
    }
  });

  const tab = state.actionTab;
  const minQty = state.actionMinQty || 1;
  const list = [];

  for (const it of map.values()) {
    let hitQty = it.totalQty;
    if (tab === 'product') {
      if (it.productIssueQty <= 0) continue;
      hitQty = it.productIssueQty;
    } else if (tab === 'unsellable') {
      if (it.unsellableQty <= 0) continue;
      hitQty = it.unsellableQty;
    } else if (tab === 'ab') {
      const lv = it.level.toUpperCase();
      if (!lv.startsWith('A') && !lv.startsWith('B')) continue;
      hitQty = it.totalQty;
    }

    if (hitQty < minQty) continue;

    const topReasons = Object.entries(it.reasons)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 3)
      .map(([k, v]) => `${k}(${v})`)
      .join('、');

    const topComments = Object.entries(it.comments)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 2)
      .map(([k, v]) => `${k}(${v})`)
      .join('；');

    list.push({
      ...it,
      hitQty,
      topReasons,
      topComments: topComments || '-',
      suggestion: getFixSuggestion(it)
    });
  }

  list.sort((a, b) => b.hitQty - a.hitQty || b.totalQty - a.totalQty);
  return list;
}

function updateActionSelectedInfo() {
  const count = state.actionItems.filter(it => state.selectedActionKeys.has(it.key)).length;
  const el = document.getElementById('actionSelectedInfo');
  if (el) el.textContent = `已选 ${count} / ${state.actionItems.length} 个 SKU`;
  const checkAll = document.getElementById('actionCheckAll');
  if (checkAll) {
    checkAll.checked = state.actionItems.length > 0 && count === state.actionItems.length;
  }
}

function renderActionSkuTable() {
  state.actionItems = buildActionSkuItems();
  // 默认全选当前排查列表，方便直接一键复制
  state.selectedActionKeys = new Set(state.actionItems.map(it => it.key));

  const tbody = document.getElementById('actionSkuTableBody');
  if (!tbody) return;

  if (state.actionItems.length === 0) {
    tbody.innerHTML = '<tr><td colspan="9" style="text-align:center;padding:24px;color:#94a3b8">当前条件下暂无需要排查的 SKU</td></tr>';
    updateActionSelectedInfo();
    return;
  }

  tbody.innerHTML = state.actionItems.map(it => `
    <tr>
      <td style="text-align:center">
        <input type="checkbox" class="action-row-check" data-key="${escapeHtml(it.key)}" checked />
      </td>
      <td style="white-space:nowrap">
        <strong>${escapeHtml(it.sku)}</strong>
        <span class="sub-code">${escapeHtml(it.asin)}</span>
      </td>
      <td style="max-width:210px" title="${escapeHtml(it.productName)}">
        ${escapeHtml(it.productName.length > 34 ? it.productName.slice(0, 34) + '…' : it.productName)}
      </td>
      <td style="white-space:nowrap">
        <span class="tag ${it.level.startsWith('A') ? 'tag-red' : it.level.startsWith('B') ? 'tag-amber' : 'tag-gray'}">${escapeHtml(it.level)}</span>
        <span class="sub-code">${escapeHtml(it.category)}</span>
      </td>
      <td style="white-space:nowrap">
        <strong style="color:var(--danger)">${it.hitQty} 件</strong>
        <span class="sub-code">总退货 ${it.totalQty} 件</span>
      </td>
      <td style="white-space:nowrap">
        ${it.unsellableQty > 0 ? `<span class="tag tag-red">${it.unsellableQty} 件</span>` : '<span class="tag tag-green">0</span>'}
      </td>
      <td style="max-width:200px">${escapeHtml(it.topReasons)}</td>
      <td style="max-width:170px;color:var(--text-sub)">${escapeHtml(it.topComments)}</td>
      <td style="max-width:180px;color:#1d4ed8;font-weight:500">${escapeHtml(it.suggestion)}</td>
    </tr>
  `).join('');

  updateActionSelectedInfo();
}

function getSelectedActionItems() {
  return state.actionItems.filter(it => state.selectedActionKeys.has(it.key));
}

function getCopySeparator() {
  const val = document.getElementById('copySeparator')?.value || 'newline';
  if (val === 'comma') return ',';
  if (val === 'space') return ' ';
  return '\n';
}

function exportActionListExcel() {
  const selected = getSelectedActionItems();
  if (!selected.length) {
    showToast('⚠️ 请先勾选至少一个 SKU');
    return;
  }
  const rows = selected.map((it, idx) => ({
    '序号': idx + 1,
    'SKU': it.sku,
    'ASIN': it.asin,
    '产品名称': it.productName,
    '商品运营级别': it.level,
    '品类': it.category,
    '当前视角命中件数': it.hitQty,
    '总退货件数': it.totalQty,
    '产品与描述问题件数': it.productIssueQty,
    '不可售货损件数': it.unsellableQty,
    '主要退货原因(中文)': it.topReasons,
    '买家反馈摘要': it.topComments,
    '建议排查方向': it.suggestion
  }));
  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.json_to_sheet(rows);
  XLSX.utils.book_append_sheet(wb, ws, '需优先排查SKU清单');
  const today = formatDateYMD(new Date());
  XLSX.writeFile(wb, `退货优先排查SKU清单_${today}.xlsx`);
  showToast(`✅ 已导出 ${selected.length} 个排查 SKU 到 Excel`);
}

// ===== 明细表渲染 =====

function renderDetailTable() {
  const q = state.searchQuery.trim().toLowerCase();
  const list = q
    ? state.filtered.filter(r =>
        r.orderId.toLowerCase().includes(q) ||
        r.sku.toLowerCase().includes(q) ||
        r.asin.toLowerCase().includes(q) ||
        r.productName.toLowerCase().includes(q) ||
        r.reasonZh.toLowerCase().includes(q) ||
        r.reasonCode.toLowerCase().includes(q) ||
        r.commentZh.toLowerCase().includes(q) ||
        r.commentRaw.toLowerCase().includes(q)
      )
    : state.filtered;

  const totalPages = Math.max(1, Math.ceil(list.length / state.pageSize));
  if (state.page > totalPages) state.page = totalPages;

  const start = (state.page - 1) * state.pageSize;
  const pageItems = list.slice(start, start + state.pageSize);

  document.getElementById('tableCountInfo').textContent = `共 ${list.length} 条记录`;
  document.getElementById('pageInfo').textContent = `第 ${state.page} / ${totalPages} 页`;
  document.getElementById('btnPrevPage').disabled = state.page <= 1;
  document.getElementById('btnNextPage').disabled = state.page >= totalPages;

  const tbody = document.getElementById('detailTableBody');
  if (pageItems.length === 0) {
    tbody.innerHTML = '<tr><td colspan="10" style="text-align:center;padding:28px;color:#94a3b8">无匹配数据</td></tr>';
    return;
  }

  tbody.innerHTML = pageItems.map(r => `
    <tr>
      <td style="white-space:nowrap">${escapeHtml(formatDateTime(r.returnDate))}</td>
      <td>
        <strong>${escapeHtml(r.sku)}</strong>
        <span class="sub-code">${escapeHtml(r.asin)}</span>
      </td>
      <td style="max-width:220px" title="${escapeHtml(r.productName)}">
        ${escapeHtml(r.productName.length > 36 ? r.productName.slice(0, 36) + '…' : r.productName)}
      </td>
      <td><span class="tag ${r.level.startsWith('A') ? 'tag-red' : r.level.startsWith('B') ? 'tag-amber' : 'tag-gray'}">${escapeHtml(r.level)}</span></td>
      <td><strong>${r.qty}</strong></td>
      <td>
        <strong>${escapeHtml(r.reasonZh)}</strong>
        <span class="sub-code">${escapeHtml(r.reasonCode)}</span>
      </td>
      <td><span class="tag ${getCategoryTagClass(r.reasonCategory)}">${escapeHtml(r.reasonCategory)}</span></td>
      <td><span class="tag ${r.sellable ? 'tag-green' : 'tag-red'}">${escapeHtml(r.dispZh)}</span></td>
      <td style="max-width:200px">
        ${r.commentZh ? `<div>${escapeHtml(r.commentZh)}</div><span class="sub-code">${escapeHtml(r.commentRaw)}</span>` : '<span style="color:#cbd5e1">-</span>'}
      </td>
      <td style="white-space:nowrap">${r.daysDiff !== null ? r.daysDiff + ' 天' : '-'}</td>
    </tr>
  `).join('');
}

// ===== 文件读取（兼容 XLSX / XLS / UTF-8 CSV / GBK CSV） =====

function handleFileUpload(file) {
  if (!file) return;
  const ext = file.name.split('.').pop().toLowerCase();
  const reader = new FileReader();

  reader.onload = e => {
    try {
      let workbook;
      if (ext === 'csv') {
        const buffer = e.target.result;
        let text;
        try {
          text = new TextDecoder('utf-8', { fatal: true }).decode(buffer);
        } catch (err) {
          text = new TextDecoder('gb18030').decode(buffer);
        }
        workbook = XLSX.read(text, { type: 'string' });
      } else {
        const data = new Uint8Array(e.target.result);
        workbook = XLSX.read(data, { type: 'array' });
      }

      const firstSheet = workbook.Sheets[workbook.SheetNames[0]];
      const rows = XLSX.utils.sheet_to_json(firstSheet, { defval: '' });
      if (!rows || rows.length === 0) {
        alert('未在表格中解析到有效数据行，请检查文件是否为空。');
        return;
      }
      processRawRows(rows, file.name);
    } catch (err) {
      console.error(err);
      alert('解析文件失败：' + err.message);
    }
  };

  reader.readAsArrayBuffer(file);
}

function loadSampleData() {
  const wb = XLSX.read(SAMPLE_CSV_DATA, { type: 'string' });
  const sheet = wb.Sheets[wb.SheetNames[0]];
  const rows = XLSX.utils.sheet_to_json(sheet, { defval: '' });
  processRawRows(rows, '示例退货数据（已按您的表头结构生成）.csv');
}

// ===== 导出翻译后的 Excel（含汇总页 + 明细页） =====

function exportTranslatedExcel() {
  if (!state.filtered.length) {
    alert('当前没有可导出的数据');
    return;
  }

  const totalQty = state.filtered.reduce((s, r) => s + r.qty, 0);

  // Sheet 1：退货原因中文统计汇总
  const summaryMap = {};
  state.filtered.forEach(r => {
    const key = r.reasonCode;
    if (!summaryMap[key]) {
      summaryMap[key] = { code: r.reasonCode, zh: r.reasonZh, category: r.reasonCategory, qty: 0, unsellable: 0 };
    }
    summaryMap[key].qty += r.qty;
    if (!r.sellable) summaryMap[key].unsellable += r.qty;
  });

  const summaryRows = Object.values(summaryMap)
    .sort((a, b) => b.qty - a.qty)
    .map((item, idx) => ({
      '排名': idx + 1,
      '退货原因(中文)': item.zh,
      '退货原因(英文原码)': item.code,
      '责任归类': item.category,
      '退货件数': item.qty,
      '占比': pct(item.qty, totalQty),
      '不可售件数(货损)': item.unsellable
    }));

  // Sheet 2：退货明细（保留原表所有列 + 翻译列）
  const detailRows = state.filtered.map(r => Object.assign({}, r.raw, {
    '退货原因(中文)': r.reasonZh,
    '责任归类': r.reasonCategory,
    '库存属性(中文)': r.dispZh,
    '是否可售': r.sellable ? '可售' : '不可售',
    '退货状态(中文)': r.statusZh,
    '买家备注(中文翻译)': r.commentZh,
    '订购至退货天数': r.daysDiff !== null ? r.daysDiff : ''
  }));

  const wb = XLSX.utils.book_new();
  const wsSummary = XLSX.utils.json_to_sheet(summaryRows);
  const wsDetail = XLSX.utils.json_to_sheet(detailRows);

  wsSummary['!cols'] = [{ wch: 6 }, { wch: 24 }, { wch: 30 }, { wch: 14 }, { wch: 10 }, { wch: 10 }, { wch: 16 }];
  XLSX.utils.book_append_sheet(wb, wsSummary, '退货原因统计汇总');
  XLSX.utils.book_append_sheet(wb, wsDetail, '退货明细(含中文翻译)');

  const today = formatDateYMD(new Date());
  XLSX.writeFile(wb, `退货分析翻译周报_${today}.xlsx`);
}

// ===== 自定义词典管理弹窗 =====

function openDictModal() {
  renderDictTable();
  document.getElementById('dictModal').classList.add('open');
}

function closeDictModal() {
  document.getElementById('dictModal').classList.remove('open');
}

function renderDictTable() {
  const customDict = loadCustomReasonDict();
  const merged = getMergedReasonDict();

  // 把当前数据里未收录的代码排在最前面方便用户补充
  const unknownCodes = [...new Set(state.records.filter(r => r.reasonUnknown).map(r => r.reasonCode))];

  const rowsHtml = [];

  unknownCodes.forEach(code => {
    rowsHtml.push(`
      <tr style="background:#fffbeb">
        <td><strong>${escapeHtml(code)}</strong></td>
        <td style="color:#b45309">未收录（点击右侧编辑补充）</td>
        <td><span class="tag tag-gray">其他</span></td>
        <td><span class="tag tag-amber">待补充</span></td>
        <td><button class="btn btn-sm btn-primary" onclick="prefillDict('${escapeHtml(code)}','','其他')">补充翻译</button></td>
      </tr>
    `);
  });

  Object.keys(merged).sort().forEach(code => {
    const item = merged[code];
    const isCustom = Boolean(customDict[code]);
    rowsHtml.push(`
      <tr>
        <td><code>${escapeHtml(code)}</code></td>
        <td>${escapeHtml(item.zh)}</td>
        <td><span class="tag ${getCategoryTagClass(item.category)}">${escapeHtml(item.category)}</span></td>
        <td><span class="tag ${isCustom ? 'tag-blue' : 'tag-gray'}">${isCustom ? '自定义' : '内置'}</span></td>
        <td>
          <button class="btn btn-sm" onclick="prefillDict('${escapeHtml(code)}','${escapeHtml(item.zh)}','${escapeHtml(item.category)}')">编辑</button>
          ${isCustom ? `<button class="btn btn-sm" style="color:#dc2626" onclick="deleteCustomDictItem('${escapeHtml(code)}')">删除</button>` : ''}
        </td>
      </tr>
    `);
  });

  document.getElementById('dictTableBody').innerHTML = rowsHtml.join('');
}

window.prefillDict = function(code, zh, cat) {
  document.getElementById('dictCodeInput').value = code;
  document.getElementById('dictZhInput').value = zh;
  document.getElementById('dictCatInput').value = cat || '其他';
  document.getElementById('dictZhInput').focus();
};

window.deleteCustomDictItem = function(code) {
  const custom = loadCustomReasonDict();
  delete custom[code];
  saveCustomReasonDict(custom);
  renderDictTable();
  if (state.rawRows.length) {
    rebuildRecords();
    populateFilterOptions();
    applyFiltersAndRender();
  }
};

function saveDictItemFromForm() {
  const code = document.getElementById('dictCodeInput').value.trim().toUpperCase();
  const zh = document.getElementById('dictZhInput').value.trim();
  const category = document.getElementById('dictCatInput').value;
  if (!code || !zh) {
    alert('请填写英文代码和中文翻译');
    return;
  }
  const custom = loadCustomReasonDict();
  custom[code] = { zh, category };
  saveCustomReasonDict(custom);

  document.getElementById('dictCodeInput').value = '';
  document.getElementById('dictZhInput').value = '';

  renderDictTable();
  if (state.rawRows.length) {
    rebuildRecords();
    populateFilterOptions();
    applyFiltersAndRender();
  }
}

// ===== 事件绑定 =====

document.addEventListener('DOMContentLoaded', () => {
  const fileInput = document.getElementById('fileInput');
  const uploadHero = document.getElementById('uploadHero');

  document.getElementById('btnSelectFile').addEventListener('click', () => fileInput.click());
  document.getElementById('btnUploadNew').addEventListener('click', () => fileInput.click());
  document.getElementById('btnLoadSample').addEventListener('click', loadSampleData);

  fileInput.addEventListener('change', e => {
    if (e.target.files && e.target.files[0]) {
      handleFileUpload(e.target.files[0]);
      fileInput.value = '';
    }
  });

  // 拖拽上传（整个页面和上传区都支持）
  ['dragenter', 'dragover'].forEach(ev => {
    uploadHero.addEventListener(ev, e => {
      e.preventDefault();
      uploadHero.classList.add('dragover');
    });
  });
  ['dragleave', 'drop'].forEach(ev => {
    uploadHero.addEventListener(ev, e => {
      e.preventDefault();
      uploadHero.classList.remove('dragover');
    });
  });
  uploadHero.addEventListener('drop', e => {
    const file = e.dataTransfer.files && e.dataTransfer.files[0];
    if (file) handleFileUpload(file);
  });

  // 筛选联动
  ['filterStartDate', 'filterEndDate', 'filterStore', 'filterCategory', 'filterLevel', 'filterReasonCat', 'filterDisposition']
    .forEach(id => {
      document.getElementById(id).addEventListener('change', applyFiltersAndRender);
    });

  document.getElementById('btnResetFilters').addEventListener('click', () => {
    populateFilterOptions();
    document.getElementById('filterStore').value = '';
    document.getElementById('filterCategory').value = '';
    document.getElementById('filterLevel').value = '';
    document.getElementById('filterReasonCat').value = '';
    document.getElementById('filterDisposition').value = '';
    applyFiltersAndRender();
  });

  // Top10 维度切换
  document.getElementById('topDimTabs').addEventListener('click', e => {
    const btn = e.target.closest('.tab-btn');
    if (!btn) return;
    document.querySelectorAll('#topDimTabs .tab-btn').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    state.topDim = btn.dataset.dim;
    renderTopItemChart();
  });

  // 单图高清 PNG 下载
  document.querySelectorAll('[data-download-chart]').forEach(btn => {
    btn.addEventListener('click', () => {
      const chartId = btn.dataset.downloadChart;
      const filename = btn.dataset.filename || 'chart.png';
      const chart = state.charts[chartId];
      if (!chart) return;
      const url = chart.getDataURL({ type: 'png', pixelRatio: 2, backgroundColor: '#ffffff' });
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      a.click();
    });
  });

  // 明细表搜索与分页
  document.getElementById('tableSearch').addEventListener('input', e => {
    state.searchQuery = e.target.value;
    state.page = 1;
    renderDetailTable();
  });
  document.getElementById('btnPrevPage').addEventListener('click', () => {
    if (state.page > 1) {
      state.page--;
      renderDetailTable();
    }
  });
  document.getElementById('btnNextPage').addEventListener('click', () => {
    state.page++;
    renderDetailTable();
  });

  // 导出与打印
  document.getElementById('btnExportExcel').addEventListener('click', exportTranslatedExcel);
  document.getElementById('btnPrintReport').addEventListener('click', () => window.print());

  // 排查清单交互：Tab 切换、阈值过滤、勾选、批量复制与导出
  const switchActionTab = (tabName, scrollToSection = false) => {
    state.actionTab = tabName;
    document.querySelectorAll('#actionTabGroup .tab-btn').forEach(b => {
      b.classList.toggle('active', b.dataset.tab === tabName);
    });
    renderActionSkuTable();
    if (scrollToSection) {
      document.getElementById('actionSkuSection')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  document.getElementById('actionTabGroup')?.addEventListener('click', e => {
    const btn = e.target.closest('.tab-btn');
    if (btn) switchActionTab(btn.dataset.tab, false);
  });

  document.getElementById('btnJumpProductIssues')?.addEventListener('click', () => switchActionTab('product', true));
  document.getElementById('btnJumpUnsellable')?.addEventListener('click', () => switchActionTab('unsellable', true));

  document.getElementById('actionMinQty')?.addEventListener('change', e => {
    state.actionMinQty = Number(e.target.value) || 1;
    renderActionSkuTable();
  });

  document.getElementById('actionCheckAll')?.addEventListener('change', e => {
    const checked = e.target.checked;
    state.selectedActionKeys = checked ? new Set(state.actionItems.map(it => it.key)) : new Set();
    document.querySelectorAll('.action-row-check').forEach(cb => { cb.checked = checked; });
    updateActionSelectedInfo();
  });

  document.getElementById('actionSkuTableBody')?.addEventListener('change', e => {
    if (!e.target.classList.contains('action-row-check')) return;
    const key = e.target.dataset.key;
    if (e.target.checked) state.selectedActionKeys.add(key);
    else state.selectedActionKeys.delete(key);
    updateActionSelectedInfo();
  });

  document.getElementById('btnCopyAsins')?.addEventListener('click', () => {
    const list = [...new Set(getSelectedActionItems().map(it => it.asin).filter(v => v && v !== '-'))];
    const sep = getCopySeparator();
    const sepName = sep === ',' ? '逗号分隔' : sep === ' ' ? '空格分隔' : '换行分隔';
    copyTextToClipboard(list.join(sep), `✅ 已复制 ${list.length} 个 ASIN（${sepName}），可直接粘贴排查`);
  });

  document.getElementById('btnCopySkus')?.addEventListener('click', () => {
    const list = [...new Set(getSelectedActionItems().map(it => it.sku).filter(Boolean))];
    const sep = getCopySeparator();
    const sepName = sep === ',' ? '逗号分隔' : sep === ' ' ? '空格分隔' : '换行分隔';
    copyTextToClipboard(list.join(sep), `✅ 已复制 ${list.length} 个 SKU（${sepName}），可直接粘贴排查`);
  });

  document.getElementById('btnExportActionList')?.addEventListener('click', exportActionListExcel);

  // 词典弹窗
  document.getElementById('btnDictModal').addEventListener('click', openDictModal);
  document.getElementById('btnFixUnknown').addEventListener('click', openDictModal);
  document.getElementById('btnCloseDict').addEventListener('click', closeDictModal);
  document.getElementById('btnCloseDictBottom').addEventListener('click', closeDictModal);
  document.getElementById('btnSaveDictItem').addEventListener('click', saveDictItemFromForm);
});
