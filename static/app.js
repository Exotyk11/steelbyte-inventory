let items = [];
let activeFilter = 'ALL';
let searchTerm = '';

// --- SORTING STATE ---
let sortColumn = null;
let sortAscending = true;

// --- ADVANCED SEARCH FILTER STATE ---
let filterStatus = 'ALL';
let filterCategory = 'ALL';
let filterDateFrom = null;
let filterDateTo = null;
let filterCostMin = null;
let filterCostMax = null;

// Cache for fee_rules.json, fetched once at startup.
// Kept in sync with app.py's load_fee_rules() — same JSON file, same logic.
let FEE_RULES = null;

async function loadFeeRules(){
  const res = await fetch('/static/fee_rules.json');
  FEE_RULES = await res.json();
}

function autoDetectCategory(name) {
  if (!name) return 'Other';
  const n = name.toLowerCase();

  // 1. GPU (checked first so titles like "AMD Radeon RX 6700" -> GPU)
  if (/\b(rtx|gtx|radeon|geforce|arc)\b/.test(n) || /\brx\s?\d{3,4}\b/.test(n)) {
    return 'GPU';
  }

  // 2. Motherboard
  const moboKeywords = [
    'b350', 'b450', 'b550', 'b650', 'b850', 'b860', 'x370', 'x470', 'x570', 'x670', 'x870',
    'a320', 'a520', 'a620', 'h610', 'h810', 'b660', 'b760', 'z490', 'z590', 'z690', 'z790', 'z890', 'z390',
    'motherboard', 'mobo'
  ];
  if (moboKeywords.some(k => n.includes(k))) {
    return 'Motherboard';
  }

  // 3. RAM (has both 'gb' and 'mhz', or ddr3/ddr4/ddr5/ram)
  if ((n.includes('gb') && n.includes('mhz')) || /\b(ddr3|ddr4|ddr5|ram|memory)\b/.test(n)) {
    return 'RAM';
  }

  // 4. Storage
  if (/\b(ssd|hdd|nvme|m\.2|sata|hard drive)\b/.test(n)) {
    return 'Storage';
  }

  // 5. CPU
  if (/\b(ryzen|intel|amd|threadripper|xeon|cpu)\b/.test(n) || /\bi[3579][ -]?\d{4,5}/.test(n) || /\bcore\s+ultra\b/.test(n)) {
    return 'CPU';
  }

  // 6. Power Supply / Cooling
  if (/\b(psu|power supply)\b/.test(n)) return 'PSU';
  if (/\b(cooler|aio|heatsink)\b/.test(n)) return 'Cooler';

  return 'Other';
}

function fmtMoney(n){
  if(n === null || n === undefined || isNaN(n)) return '—';
  const sign = n < 0 ? '-' : '';
  return sign + '£' + Math.abs(n).toFixed(2);
}

function fmtPct(n){
  if(n === null || n === undefined || isNaN(n)) return '—';
  return (n>=0?'+':'') + n.toFixed(1) + '%';
}

function daysBetween(a, b){
  if(!a || !b) return null;
  const d1 = new Date(a + 'T00:00:00');
  const d2 = new Date(b + 'T00:00:00');
  if (isNaN(d1.getTime()) || isNaN(d2.getTime())) return null;
  return Math.round((d2 - d1) / 86400000);
}

function statusClass(s){ return 'status-' + s; }
function todayStr(){ return new Date().toISOString().slice(0,10); }

function calcFee(price){
  /*
   * What: Calculates the marketplace fee for a given listing price.
   * Why: Computed client-side so the grid shows live fee/profit/ROI preview as you type.
   * How: Applies the post-July 17, 2025 tiered structure from fee_rules.json.
   */
  if (price === null || price === undefined || price === '') return null;
  const pNum = parseFloat(price);
  if (isNaN(pNum) || !FEE_RULES || pNum < 0) return null;

  let fee = FEE_RULES.base_fee;
  let prevThreshold = 0;

  for (const tier of FEE_RULES.tiers) {
    // Safely handle standard numbers or the "Infinity" string boundary
    const currentThreshold = tier.threshold === "Infinity" ? Infinity : parseFloat(tier.threshold);
    
    // Track the absolute upper boundary of the current bracket
    const upper = Math.max(prevThreshold, Math.min(pNum, currentThreshold));
    
    if (upper > prevThreshold) {
      fee += tier.rate * (upper - prevThreshold);
    }
    
    prevThreshold = currentThreshold;
    
    // If the input price is completely accounted for, exit early safely
    if (pNum <= prevThreshold) break;
  }
  
  // High-precision rounding to eliminate JS binary float quirks
  return Math.round((fee + Number.EPSILON) * 100) / 100;
}

function solveBasePrice(finalPrice){
  /*
   * What: Given the final "sold for" price (buyer-paid, fee
   *       included), works backward to the base price the seller
   *       actually receives.
   * Why: eBay adds its buyer protection fee ON TOP of the seller's
   *      price — the seller keeps the base price in full.
   *      Mirrors solve_base_price() in app.py — keep both in sync.
   * How: Same segment-based inversion as the Python version, built
   *      from FEE_RULES.
   */
  if (finalPrice === null || finalPrice === undefined || isNaN(finalPrice) || finalPrice <= 0 || !FEE_RULES) return 0;
  const F = parseFloat(finalPrice);
  const baseFee = FEE_RULES.base_fee;
  let prevThreshold = 0, cumFee = baseFee;
  for (const tier of FEE_RULES.tiers) {
    const threshold = tier.threshold === "Infinity" ? Infinity : parseFloat(tier.threshold);
    const rate = tier.rate;
    let finalEnd, feeAtThreshold;
    if (threshold !== Infinity) {
      feeAtThreshold = cumFee + rate * (threshold - prevThreshold);
      finalEnd = threshold + feeAtThreshold;
    } else {
      finalEnd = Infinity;
    }
    if (F <= finalEnd) {
      const base = (F - (cumFee - rate * prevThreshold)) / (1 + rate);
      return Math.round(base * 100) / 100;
    }
    if (threshold !== Infinity) cumFee = feeAtThreshold;
    prevThreshold = threshold;
  }
  return Math.round(F * 100) / 100; // unreachable in practice
}



function calcStatus(item){
  if (!item) return 'PLANNED';
  // If it has a sale date, it is SOLD regardless of list_date
  if (item.sale_date) return 'SOLD';
  if (item.bought_date && item.list_date) return 'LISTED';
  if (item.bought_date) return 'ARRIVING';
  return 'PLANNED';
}

function computeAll(item){
  if (!item) return { fee: null, saleRev: null, profit: null, roi: null, status: 'PLANNED', days: null };

  const cost = (item.cost !== null && item.cost !== undefined && item.cost !== '') ? parseFloat(item.cost) : 0;
  const listPrice = (item.list_price !== null && item.list_price !== undefined && item.list_price !== '') ? parseFloat(item.list_price) : 0;

  // listPrice is the final "sold for" amount (buyer-paid, fee included) —
  // solveBasePrice recovers the base price, which is what the seller keeps.
  const saleRev = listPrice > 0 ? solveBasePrice(listPrice) : 0;
  const fee = listPrice > 0 ? Math.round((listPrice - saleRev) * 100) / 100 : null;

  // Compute profit if the item is sold or has a list price
  let profit = null, roi = null;
  if (listPrice > 0 || calcStatus(item) === 'SOLD') {
    profit = Math.round((saleRev - cost) * 100) / 100;
    if (cost > 0) roi = Math.round((profit / cost) * 1000) / 10;
  }

  const status = calcStatus(item);
  let days = null;
  if (status === 'SOLD') days = daysBetween(item.bought_date, item.sale_date);
  else if (status === 'LISTED') days = daysBetween(item.list_date, todayStr());
  else if (status === 'ARRIVING') days = daysBetween(item.bought_date, todayStr());

  return { fee, saleRev, profit, roi, status, days };
}

async function loadItems(){
  try {
    const res = await fetch('/api/items');
    const rawItems = await res.json();
    
    // Auto-detect category on load if missing or set to 'Other'
    items = rawItems.map(item => {
      const category = (!item.category || item.category === 'Other')
        ? (autoDetectCategory(item.name) !== 'Other' ? autoDetectCategory(item.name) : (item.category || 'Other'))
        : item.category;
      return { ...item, category };
    });

    render();
  } catch (err) {
    console.error('Failed to fetch items:', err);
  }
}

function renderTicker(itemsForTotals){
  const tickerEl = document.getElementById('ticker');
  if(!tickerEl) return;

  const list = Array.isArray(itemsForTotals) ? itemsForTotals : [];

  const withProfit = list.filter(i => {
    const c = computeAll(i);
    return c.profit !== null && !isNaN(c.profit);
  });

  const sold = list.filter(i => calcStatus(i) === 'SOLD');
  const listed = list.filter(i => calcStatus(i) === 'LISTED');
  const arriving = list.filter(i => calcStatus(i) === 'ARRIVING');

  // This ticker is the "if everything sold" projection — it includes any item
  // with a list price, not just items actually SOLD. The KPI cards further
  // down (driven by /api/financials) show the realised-only equivalent, so
  // the two panels are meant to differ.
  const totalProfit = withProfit.reduce((s, i) => s + (computeAll(i).profit || 0), 0);
  const totalRev = withProfit.reduce((s, i) => s + (computeAll(i).saleRev || 0), 0);
  const rois = withProfit.map(i => computeAll(i).roi).filter(r => r !== null && !isNaN(r));
  const avgRoi = rois.length ? rois.reduce((a, b) => a + b, 0) / rois.length : null;

  const ticks = [
    {label:'Total profit (projected)', val: fmtMoney(totalProfit), cls: totalProfit>=0?'pos':'neg'},
    {label:'Total sale rev (projected)', val: fmtMoney(totalRev), cls:''},
    {label:'Avg ROI (projected)', val: avgRoi===null?'—':fmtPct(avgRoi), cls: avgRoi>=0?'pos':'neg'},
    {label:'Sold', val: sold.length, sub: listed.length + ' listed, ' + arriving.length + ' arriving'},
    {label:'Total items', val: list.length, sub: ''},
  ];

  tickerEl.innerHTML = ticks.map(t => `
    <div class="tick">
      <p class="tick-label">${t.label}</p>
      <p class="tick-val ${t.cls||''}">${t.val}</p>
      ${t.sub ? `<div class="tick-sub">${t.sub}</div>` : ''}
    </div>
  `).join('');
}

// What: Flags items that have been LISTED for 20+ days without selling.
// Why: Long-listed items tie up capital without generating cash — worth
//      surfacing so it's easy to spot and act on (reprice, relist, etc.)
//      rather than only discovering it while scrolling the full grid.
// How: Reuses computeAll's existing `days` calculation (already computed
//      for every LISTED item) — no new data source needed.
function renderAgeingBanner(allItems){
  const banner = document.getElementById('ageingBanner');
  if (!banner) return;

  const aged = allItems
    .map(i => ({ item: i, c: computeAll(i) }))
    .filter(x => x.c.status === 'LISTED' && x.c.days !== null && x.c.days >= 20)
    .sort((a, b) => b.c.days - a.c.days);

  if (aged.length === 0) {
    banner.innerHTML = '';
    return;
  }

  banner.innerHTML = `
    <div class="ageing-banner">
      <h4>⚠️ ${aged.length} item${aged.length > 1 ? 's' : ''} listed 20+ days without selling</h4>
      <div class="ageing-list">
        ${aged.map(x => `
          <span class="ageing-chip">${escapeAttr(x.item.name || 'Unnamed')} — <strong>${x.c.days}d</strong></span>
        `).join('')}
      </div>
    </div>
  `;
}

// What: Updates status counts in the filter dropdown
function updateStatusCounts(allItems){
  const planned = allItems.filter(i => calcStatus(i) === 'PLANNED').length;
  const arriving = allItems.filter(i => calcStatus(i) === 'ARRIVING').length;
  const listed = allItems.filter(i => calcStatus(i) === 'LISTED').length;
  const sold = allItems.filter(i => calcStatus(i) === 'SOLD').length;
  const total = allItems.length;

  const dropdown = document.getElementById('filter-status');
  if(dropdown){
    const options = dropdown.options;
    options[0].text = `All Statuses (${total})`;
    options[1].text = `Planned (${planned})`;
    options[2].text = `Arriving (${arriving})`;
    options[3].text = `Listed (${listed})`;
    options[4].text = `Sold (${sold})`;
  }
}

function rowHtml(item, isNew){
  const c = computeAll(item);
  const profitCls = c.profit===null ? 'dim' : (c.profit>=0?'pos':'neg');
  const roiCls = c.roi===null ? 'dim' : (c.roi>=0?'pos':'neg');
  const idAttr = item.id ?? '';
  const displayCategory = (item.category && item.category !== 'Other') ? item.category : autoDetectCategory(item.name);

return `
  <tr data-id="${idAttr}" class="${isNew ? 'new-row' : ''}">
    <td class="select-cell" data-label="Select">${isNew ? '' : `<input type="checkbox" class="row-select" data-id="${idAttr}" title="Select row">`}</td>
    <td class="name-cell" data-label="Item"><input class="cell-input" data-field="name" value="${item.name ? escapeAttr(item.name) : ''}" placeholder="${isNew ? 'New item…' : ''}"></td>
    <td class="category-cell" data-label="Category"><input class="cell-input" data-field="category" value="${escapeAttr(displayCategory)}" placeholder="Category"></td>
    <td class="status-cell" data-label="Status"><span class="status-chip ${statusClass(c.status)}">${c.status}</span></td>
    <td class="cost-cell" data-label="Cost"><input class="cell-input mono" type="number" step="0.01" data-field="cost" value="${item.cost ?? ''}" placeholder="0.00"></td>
    <td class="listing-cell" data-label="Listing"><input class="cell-input mono" type="number" step="0.01" data-field="list_price" value="${item.list_price ?? ''}" placeholder="0.00"></td>
    <td class="fee-cell" data-label="Fee"><div class="computed dim">${c.fee===null?'—':fmtMoney(c.fee)}</div></td>
    <td class="sale-rev-cell" data-label="Sale Rev"><div class="computed">${c.saleRev===null?'—':fmtMoney(c.saleRev)}</div></td>
    <td class="profit-cell" data-label="Profit"><div class="computed ${profitCls}">${c.profit===null?'—':fmtMoney(c.profit)}</div></td>
    <td class="roi-cell" data-label="ROI"><div class="computed ${roiCls}">${c.roi===null?'—':fmtPct(c.roi)}</div></td>
    <td class="bought-cell" data-label="Bought"><input class="cell-input mono" type="date" data-field="bought_date" value="${item.bought_date || ''}"></td>
    <td class="listed-cell" data-label="Listed"><input class="cell-input mono" type="date" data-field="list_date" value="${item.list_date || ''}"></td>
    <td class="sold-cell" data-label="Sold"><input class="cell-input mono" type="date" data-field="sale_date" value="${item.sale_date || ''}"></td>
    <td class="days-cell" data-label="Days"><div class="computed">${c.days===null?'—':c.days}</div></td>
    <td class="action-cells" data-label="Actions">
      <span class="delete-cell">${isNew ? '' : '<button class="icon-btn delete-btn" title="Delete row">✕</button>'}</span>
      <span class="duplicate-cell">${isNew ? '' : '<button class="icon-btn duplicate-btn" title="Duplicate row">⧉</button>'}</span>
    </td>
  </tr>`;
}

function escapeAttr(s){
  const d = document.createElement('div');
  d.textContent = s ?? '';
  return d.innerHTML.replace(/"/g, '&quot;');
}

function getComparableValue(item, col) {
  const comp = computeAll(item);
  const category = (item.category && item.category !== 'Other') ? item.category : autoDetectCategory(item.name);
  switch (col) {
    case 'name': return (item.name || '').toLowerCase();
    case 'category': return category.toLowerCase();
    case 'status': return comp.status;
    case 'cost': return item.cost;
    case 'list_price': return item.list_price;
    case 'fee': return comp.fee;
    case 'saleRev': return comp.saleRev;
    case 'profit': return comp.profit;
    case 'roi': return comp.roi;
    case 'bought_date': return item.bought_date ? new Date(item.bought_date + 'T00:00:00').getTime() : null;
    case 'list_date': return item.list_date ? new Date(item.list_date + 'T00:00:00').getTime() : null;
    case 'sale_date': return item.sale_date ? new Date(item.sale_date + 'T00:00:00').getTime() : null;
    case 'days': return comp.days;
    default: return null;
  }
}

function sortItems(itemList) {
  if (!sortColumn) return itemList;

  return [...itemList].sort((a, b) => {
    const valA = getComparableValue(a, sortColumn);
    const valB = getComparableValue(b, sortColumn);

    if (valA === null || valA === undefined || valA === '') return 1;
    if (valB === null || valB === undefined || valB === '') return -1;

    let res = 0;
    if (typeof valA === 'string' && typeof valB === 'string') {
      res = valA.localeCompare(valB);
    } else {
      res = valA < valB ? -1 : (valA > valB ? 1 : 0);
    }

    return sortAscending ? res : -res;
  });
}

function updateHeaderIcons() {
  document.querySelectorAll('th[data-sort]').forEach(th => {
    const col = th.dataset.sort;
    const indicator = th.querySelector('.sort-icon');
    if (col === sortColumn) {
      th.classList.add('sorted');
      if (indicator) indicator.textContent = sortAscending ? ' ▲' : ' ▼';
    } else {
      th.classList.remove('sorted');
      if (indicator) indicator.textContent = '';
    }
  });
}

// Apply advanced filters to items
function applyFilters(itemList) {
  let result = [...itemList];

  // Status filter
  if (filterStatus !== 'ALL') {
    result = result.filter(i => calcStatus(i) === filterStatus);
  }

  // Category filter
  if (filterCategory !== 'ALL') {
    result = result.filter(i => {
      const itemCategory = (i.category && i.category !== 'Other') ? i.category : autoDetectCategory(i.name);
      return itemCategory === filterCategory;
    });
  }

  // Date range filters
  if (filterDateFrom) {
    const fromTime = new Date(filterDateFrom + 'T00:00:00').getTime();
    result = result.filter(i => {
      const boughtTime = i.bought_date ? new Date(i.bought_date + 'T00:00:00').getTime() : null;
      return boughtTime && boughtTime >= fromTime;
    });
  }

  if (filterDateTo) {
    const toTime = new Date(filterDateTo + 'T23:59:59').getTime();
    result = result.filter(i => {
      const boughtTime = i.bought_date ? new Date(i.bought_date + 'T00:00:00').getTime() : null;
      return boughtTime && boughtTime <= toTime;
    });
  }

  // Cost range filters
  if (filterCostMin !== null && filterCostMin !== '') {
    const minCost = parseFloat(filterCostMin);
    result = result.filter(i => {
      const cost = i.cost !== null && i.cost !== undefined && i.cost !== '' ? parseFloat(i.cost) : 0;
      return cost >= minCost;
    });
  }

  if (filterCostMax !== null && filterCostMax !== '') {
    const maxCost = parseFloat(filterCostMax);
    result = result.filter(i => {
      const cost = i.cost !== null && i.cost !== undefined && i.cost !== '' ? parseFloat(i.cost) : 0;
      return cost <= maxCost;
    });
  }

  // Text search
  if (searchTerm.trim()) {
    const t = searchTerm.toLowerCase();
    result = result.filter(i => 
      (i.name || '').toLowerCase().includes(t) || 
      ((i.category && i.category !== 'Other') ? i.category : autoDetectCategory(i.name)).toLowerCase().includes(t) ||
      (i.notes || '').toLowerCase().includes(t)
    );
  }

  return result;
}

// Reset all filters
function resetFilters() {
  filterStatus = 'ALL';
  filterCategory = 'ALL';
  filterDateFrom = null;
  filterDateTo = null;
  filterCostMin = null;
  filterCostMax = null;
  document.getElementById('filter-status').value = 'ALL';
  document.getElementById('filter-category').value = 'ALL';
  document.getElementById('filter-date-from').value = '';
  document.getElementById('filter-date-to').value = '';
  document.getElementById('filter-cost-min').value = '';
  document.getElementById('filter-cost-max').value = '';
  document.getElementById('search').value = '';
  searchTerm = '';
  render();
}

// Export filtered items
async function exportFilteredItems() {
  try {
    const res = await fetch('/api/export', {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({format: 'excel'})
    });
    
    if (res.ok) {
      const blob = await res.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      const now = new Date();
      const timestamp = now.getFullYear() + 
        String(now.getMonth() + 1).padStart(2, '0') + 
        String(now.getDate()).padStart(2, '0') + '_' +
        String(now.getHours()).padStart(2, '0') + 
        String(now.getMinutes()).padStart(2, '0') + 
        String(now.getSeconds()).padStart(2, '0');
      a.download = 'steelbyte_filtered_export_' + timestamp + '.xlsx';
      document.body.appendChild(a);
      a.click();
      window.URL.revokeObjectURL(url);
      document.body.removeChild(a);
      showToast('Filtered items exported to Excel', 'success');
    }
  } catch (err) {
    console.error('Export error:', err);
    showToast('Export failed', 'error');
  }
}

function render(){
  const tbody = document.getElementById('gridBody');
  renderTicker(items);
  updateStatusCounts(items);
  if(!tbody) return;
  renderAgeingBanner(items);

  // Apply all filters
  let filtered = applyFilters(items);

  // Sort the filtered results
  filtered = sortItems(filtered);

  tbody.innerHTML = filtered.map(item => rowHtml(item, false)).join('');

  updateHeaderIcons();
  attachRowHandlers();
  const selAll = document.getElementById('selectAll');
  if (selAll) selAll.checked = false;
}

function getRowValues(tr){
  const fields = {};
  tr.querySelectorAll('[data-field]').forEach(el => {
    const field = el.dataset.field;
    let val = el.value;
    if(field === 'cost' || field === 'list_price'){
      val = val === '' ? null : parseFloat(val);
    }
    if((field === 'bought_date' || field === 'list_date' || field === 'sale_date') && val === ''){
      val = null;
    }
    fields[field] = val;
  });

  const detected = autoDetectCategory(fields.name);
  if (fields.name && (!fields.category || fields.category === 'Other') && detected !== 'Other') {
    fields.category = detected;
  }

  return fields;
}

async function handleFieldCommit(tr){
  const id = tr.dataset.id;
  const values = getRowValues(tr);

  if(!id){
    if(!values.name || !values.name.trim()) return;
    try {
      const res = await fetch('/api/items', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify(values)
      });
      const created = await res.json();
      if (!created.category || created.category === 'Other') {
        const det = autoDetectCategory(created.name);
        if (det !== 'Other') created.category = det;
      }
      items.push(created);
      render();
      if (typeof fetchFinancials === 'function') fetchFinancials();
    } catch (err) {
      console.error('Failed to create item:', err);
    }
    return;
  }

  const idx = items.findIndex(i => String(i.id) === String(id));
  if(idx === -1) return;
  items[idx] = { ...items[idx], ...values };
  render();

  try {
    await fetch(`/api/items/${id}`, {
      method: 'PATCH',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify(values)
    });
    if (typeof fetchFinancials === 'function') fetchFinancials();
  } catch (err) {
    console.error('Failed to update item:', err);
  }
}

function attachRowHandlers(){
  const tbody = document.getElementById('gridBody');
  if(!tbody) return;

  tbody.querySelectorAll('tr').forEach(tr => {
    tr.querySelectorAll('input[data-field]').forEach(input => {
      input.addEventListener('input', () => {
        if (input.dataset.field === 'name') {
          const catInput = tr.querySelector('[data-field="category"]');
          if (catInput) {
            const detected = autoDetectCategory(input.value);
            if (detected !== 'Other' || !catInput.value || catInput.value === 'Other' || catInput.dataset.autoTyped === 'true') {
              catInput.value = detected;
              catInput.dataset.autoTyped = 'true';
            }
          }
        }

        const id = tr.dataset.id;
        const values = getRowValues(tr);
        const previewItems = id
          ? items.map(i => String(i.id) === String(id) ? { ...i, ...values } : i)
          : [...items, values];
        renderTicker(previewItems);
        refreshRowComputedCells(tr, { ...values });
      });
      input.addEventListener('blur', () => {
        // Careful: formatItemName() lives in index.html's inline script,
        // which loads before this file — see index.html's "NAME
        // AUTOCORRECT" section. Guarded in case app.js is ever used
        // without that script present.
        if (input.dataset.field === 'name' && typeof formatItemName === 'function') {
          const corrected = formatItemName(input.value);
          if (corrected !== input.value) input.value = corrected;
        }
        handleFieldCommit(tr);
      });
      input.addEventListener('keydown', (e) => {
        if(e.key === 'Enter'){ e.preventDefault(); input.blur(); }
      });
    });
    
    // Duplicate button handler
    const dupBtn = tr.querySelector('.duplicate-btn');
    if(dupBtn){
      dupBtn.addEventListener('click', async () => {
        const id = tr.dataset.id;
        const item = items.find(i => String(i.id) === String(id));
        
        if (!item) return;
        
        // Create a copy without the ID (to create a new item)
        const newItem = {
          ...item,
          id: null, // Remove ID so it creates a new record
        };
        
        try {
          const res = await fetch('/api/items', {
            method: 'POST',
            headers: {'Content-Type': 'application/json'},
            body: JSON.stringify(newItem)
          });
          
          const created = await res.json();
          items.push(created);
          render();
          
          if (typeof fetchFinancials === 'function') fetchFinancials();
          showToast('Item duplicated successfully', 'success');
        } catch (err) {
          console.error('Failed to duplicate item:', err);
          showToast('Failed to duplicate item', 'error');
        }
      });
    }
    
    const delBtn = tr.querySelector('.delete-btn');
    if(delBtn){
      delBtn.addEventListener('click', async () => {
        const id = tr.dataset.id;
        const item = items.find(i => String(i.id) === String(id));
        
        // Store for undo
        if (item) {
          showUndoBar(item);
        }
        
        items = items.filter(i => String(i.id) !== String(id));
        render();
        try {
          await fetch(`/api/items/${id}`, { method: 'DELETE' });
          if (typeof fetchFinancials === 'function') fetchFinancials();
        } catch (err) {
          console.error('Failed to delete item:', err);
        }
      });
    }
  });
}

// What: Deletes all inventory rows ticked via the checkboxes in the grid.
// Why: The header "Delete Selected" button previously called this function,
//      but it never existed, so the button did nothing. Now wired to the
//      existing /api/bulk_delete endpoint (which also writes a purchase
//      reversal for bought-but-unsold items).
// How: Collects the ids of checked .row-select boxes, asks for
//      confirmation, POSTs them, removes the rows locally and re-renders.
async function bulkDeleteSelected(){
  const checked = [...document.querySelectorAll('.row-select:checked')];
  if (checked.length === 0) {
    showToast('No items selected', 'error');
    return;
  }
  const ids = checked.map(cb => cb.dataset.id).filter(Boolean);
  if (!confirm(`Delete ${ids.length} selected item${ids.length > 1 ? 's' : ''}? This cannot be undone.`)) return;
  try {
    const res = await fetch('/api/bulk_delete', {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({ item_ids: ids.map(Number) })
    });
    if (!res.ok) throw new Error('Bulk delete failed');
    items = items.filter(i => !ids.includes(String(i.id)));
    render();
    if (typeof fetchFinancials === 'function') fetchFinancials();
    showToast(`Deleted ${ids.length} item${ids.length > 1 ? 's' : ''}`, 'success');
  } catch (err) {
    console.error('Failed to bulk delete items:', err);
    showToast('Failed to delete selected items', 'error');
  }
}

// What: Ticks/unticks every visible row checkbox from the header checkbox.
function toggleSelectAll(source){
  document.querySelectorAll('.row-select').forEach(cb => { cb.checked = source.checked; });
}

function refreshRowComputedCells(tr, values){
  const c = computeAll(values);
  const cells = tr.querySelectorAll('.computed');
  const chip = tr.querySelector('.status-chip');
  if(cells.length >= 5) {
    cells[0].textContent = c.fee===null?'—':fmtMoney(c.fee);
    cells[1].textContent = c.saleRev===null?'—':fmtMoney(c.saleRev);
    cells[2].textContent = c.profit===null?'—':fmtMoney(c.profit);
    cells[2].className = 'computed ' + (c.profit===null?'dim':(c.profit>=0?'pos':'neg'));
    cells[3].textContent = c.roi===null?'—':fmtPct(c.roi);
    cells[3].className = 'computed ' + (c.roi===null?'dim':(c.roi>=0?'pos':'neg'));
    cells[4].textContent = c.days===null?'—':c.days;
  }
  if(chip) {
    chip.textContent = c.status;
    chip.className = 'status-chip ' + statusClass(c.status);
  }
}

// --- SETUP EVENT LISTENERS ---
function initEventListeners() {
  const thead = document.querySelector('thead');
  if (thead) {
    thead.addEventListener('click', (e) => {
      const th = e.target.closest('th');
      if (!th || !th.dataset.sort) return;

      const col = th.dataset.sort;

      if (sortColumn === col) {
        sortAscending = !sortAscending;
      } else {
        sortColumn = col;
        sortAscending = true;
      }
      render();
    });
  }

  const tabsEl = document.getElementById('tabs');
  if (tabsEl) {
    tabsEl.addEventListener('click', (e) => {
      const btn = e.target.closest('.tab');
      if(!btn) return;
      document.querySelectorAll('.tab').forEach(t => t.classList.remove('active'));
      btn.classList.add('active');
      activeFilter = btn.dataset.filter;
      render();
    });
  }

  const searchEl = document.getElementById('search');
  if (searchEl) {
    searchEl.addEventListener('input', (e) => {
      searchTerm = e.target.value;
      render();
    });
  }

  // Filter event handlers for advanced search
  const filterStatusEl = document.getElementById('filter-status');
  if (filterStatusEl) {
    filterStatusEl.addEventListener('change', (e) => {
      filterStatus = e.target.value;
      render();
    });
  }
  
  const filterCategoryEl = document.getElementById('filter-category');
  if (filterCategoryEl) {
    filterCategoryEl.addEventListener('change', (e) => {
      filterCategory = e.target.value;
      render();
    });
  }
  
  const filterDateFromEl = document.getElementById('filter-date-from');
  if (filterDateFromEl) {
    filterDateFromEl.addEventListener('input', (e) => {
      filterDateFrom = e.target.value || null;
      render();
    });
  }
  
  const filterDateToEl = document.getElementById('filter-date-to');
  if (filterDateToEl) {
    filterDateToEl.addEventListener('input', (e) => {
      filterDateTo = e.target.value || null;
      render();
    });
  }
  
  const filterCostMinEl = document.getElementById('filter-cost-min');
  if (filterCostMinEl) {
    filterCostMinEl.addEventListener('input', (e) => {
      filterCostMin = e.target.value === '' ? null : parseFloat(e.target.value);
      render();
    });
  }
  
  const filterCostMaxEl = document.getElementById('filter-cost-max');
  if (filterCostMaxEl) {
    filterCostMaxEl.addEventListener('input', (e) => {
      filterCostMax = e.target.value === '' ? null : parseFloat(e.target.value);
      render();
    });
  }
  
  const resetFiltersBtn = document.getElementById('reset-filters');
  if (resetFiltersBtn) {
    resetFiltersBtn.addEventListener('click', resetFilters);
  }
  
  // Clear duplicate warning when cost or date changes
  const costEl = document.getElementById('item-cost');
  if (costEl) {
    costEl.addEventListener('input', () => {
      const warning = document.getElementById('duplicateWarning');
      if (warning) warning.classList.remove('visible');
    });
  }

  const dateEl = document.getElementById('item-bought-date');
  if (dateEl) {
    dateEl.addEventListener('input', () => {
      const warning = document.getElementById('duplicateWarning');
      if (warning) warning.classList.remove('visible');
    });
  }

  const importEl = document.getElementById('importFile');
  if (importEl) {
    importEl.addEventListener('change', async (e) => {
      const file = e.target.files[0];
      if (!file) return;

      const formData = new FormData();
      formData.append('file', file);

      try {
        const res = await fetch('/api/import', {
          method: 'POST',
          body: formData
        });

        const result = await res.json();
        if (res.ok) {
          alert(result.message);
          await loadItems();
          if (typeof fetchFinancials === 'function') await fetchFinancials();
        } else {
          alert('Import failed: ' + result.error);
        }
      } catch (err) {
        alert('Failed to upload file.');
      } finally {
        e.target.value = '';
      }
    });
  }
}

// ============================================
// NEW FUNCTIONS: Toast Notifications
// ============================================
function showToast(message, type = 'success', duration = 3000) {
  const toast = document.createElement('div');
  toast.className = `toast ${type}`;
  toast.textContent = message;
  
  document.getElementById('toastContainer').appendChild(toast);
  
  // Trigger animation
  setTimeout(() => toast.classList.add('show'), 10);
  
  // Remove after duration
  setTimeout(() => {
    toast.classList.remove('show');
    setTimeout(() => toast.remove(), 300);
  }, duration);
}

// ============================================
// NEW FUNCTIONS: Undo Bar
// ============================================
let lastDeletedItem = null;

function showUndoBar(itemData) {
  const undoBar = document.getElementById('undoBar');
  const undoMessage = document.getElementById('undoMessage');
  const undoActionBtn = document.getElementById('undoActionBtn');
  
  lastDeletedItem = itemData;
  
  if (itemData.type === 'expense') {
    undoMessage.textContent = `Expense "${itemData.name}" deleted`;
    undoActionBtn.textContent = 'Undo';
  } else {
    undoMessage.textContent = `Item "${itemData.name}" deleted`;
    undoActionBtn.textContent = 'Undo';
  }
  
  undoBar.classList.add('show');
}

function closeUndoBar() {
  const undoBar = document.getElementById('undoBar');
  undoBar.classList.remove('show');
  setTimeout(() => undoBar.classList.remove('show'), 300);
}

// ============================================
// EXPENSE EXPORT TO CSV
// ============================================
function exportExpensesToCSV() {
  if (!allExpenses || allExpenses.length === 0) {
    showToast('No expenses to export', 'warning');
    return;
  }
  
  const headers = ['Name', 'Type', 'Source', 'Cost', 'Purchase Date', 'Note'];
  const rows = allExpenses.map(exp => [
    `"${(exp.name || '').replace(/"/g, '""')}"`,
    exp.expense_type || '',
    `"${(exp.source || '').replace(/"/g, '""')}"`,
    (exp.cost || 0).toFixed(2),
    exp.purchase_date || '',
    `"${(exp.note || '').replace(/"/g, '""')}"`,
  ]);
  
  const csvContent = [
    headers.join(','),
    ...rows
  ].join('\n');
  
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `expenses_${new Date().toISOString().split('T')[0]}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
  showToast('Expenses exported successfully', 'success');
}

async function undoLastDelete() {
  if (!lastDeletedItem) return;
  
  try {
    const res = await fetch('/api/undo_delete', {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({item_data: lastDeletedItem})
    });
    
    if (res.ok) {
      showToast('Item restored successfully', 'success');
      lastDeletedItem = null;
      closeUndoBar();
      await loadItems();
      if (typeof fetchFinancials === 'function') await fetchFinancials();
    } else {
      showToast('Failed to restore item', 'error');
    }
  } catch (err) {
    showToast('Network error', 'error');
  }
}

// ============================================
// EXPENSE UNDO FUNCTIONALITY
// ============================================
let lastDeletedExpense = null;

async function deleteExpense(id) {
  if (!confirm('Delete this expense? This refunds the cost back to your free cash balance.')) return;
  try {
    const res = await fetch(`/api/expenses/${id}`, { method: 'DELETE' });
    if (!res.ok) throw new Error('Delete failed');
    
    // Store for undo
    const expenseToDelete = allExpenses.find(e => e.id === id);
    if (expenseToDelete) {
      lastDeletedExpense = expenseToDelete;
      showUndoBar({name: expenseToDelete.name, id: expenseToDelete.id, type: 'expense'});
    }
    
    await loadExpenses();
    await fetchFinancials();
  } catch (err) {
    console.error('Failed to delete expense:', err);
    alert('Could not delete the expense.');
  }
}

async function undoLastExpenseDelete() {
  if (!lastDeletedExpense) return;
  
  try {
    const res = await fetch('/api/expenses', {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({
        name: lastDeletedExpense.name,
        cost: lastDeletedExpense.cost,
        purchase_date: lastDeletedExpense.purchase_date,
        expense_type: lastDeletedExpense.expense_type,
        source: lastDeletedExpense.source || '',
        note: lastDeletedExpense.note || ''
      })
    });
    
    if (res.ok) {
      showToast('Expense restored successfully', 'success');
      lastDeletedExpense = null;
      closeUndoBar();
      await loadExpenses();
      await fetchFinancials();
    } else {
      showToast('Failed to restore expense', 'error');
    }
  } catch (err) {
    showToast('Network error', 'error');
  }
}

function undoLastAction() {
  if (lastDeletedExpense) {
    undoLastExpenseDelete();
  } else if (lastDeletedItem) {
    undoLastDelete();
  }
}

// ============================================
// NEW FUNCTIONS: Backup & Export
// ============================================
async function backupDatabase() {
  try {
    const res = await fetch('/api/backup');
    if (res.ok) {
      const blob = await res.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'ledger_backup.db';
      document.body.appendChild(a);
      a.click();
      window.URL.revokeObjectURL(url);
      document.body.removeChild(a);
      closeBackupModal();
      showToast('Database backed up successfully', 'success');
    } else {
      showToast('Backup failed', 'error');
    }
  } catch (err) {
    showToast('Network error during backup', 'error');
  }
}

// Export filtered items to Excel
async function exportFilteredItems() {
  try {
    const res = await fetch('/api/export', {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({format: 'excel'})
    });
    
    if (res.ok) {
      const blob = await res.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      const now = new Date();
      const timestamp = now.getFullYear() + 
        String(now.getMonth() + 1).padStart(2, '0') + 
        String(now.getDate()).padStart(2, '0') + '_' +
        String(now.getHours()).padStart(2, '0') + 
        String(now.getMinutes()).padStart(2, '0') + 
        String(now.getSeconds()).padStart(2, '0');
      a.download = 'steelbyte_filtered_export_' + timestamp + '.xlsx';
      document.body.appendChild(a);
      a.click();
      window.URL.revokeObjectURL(url);
      document.body.removeChild(a);
      showToast('Filtered items exported to Excel', 'success');
    }
  } catch (err) {
    console.error('Export error:', err);
    showToast('Export failed', 'error');
  }
}


async function exportToExcel() {
  try {
    const res = await fetch('/api/export');
    if (res.ok) {
      const blob = await res.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'steelbyte_inventory.xlsx';
      document.body.appendChild(a);
      a.click();
      window.URL.revokeObjectURL(url);
      document.body.removeChild(a);
      closeBackupModal();
      showToast('Inventory exported to Excel', 'success');
    } else {
      // Try to get error details from response
      const errorText = await res.text();
      showToast('Export failed: ' + errorText, 'error');
    }
  } catch (err) {
    showToast('Network error during export', 'error');
  }
}

function closeBackupModal() {
  const modal = document.getElementById('backupModal');
  modal.classList.remove('active');
  setTimeout(() => modal.style.display = 'none', 300);
}

function openBackupModal() {
  const modal = document.getElementById('backupModal');
  modal.style.display = 'flex';
  setTimeout(() => modal.classList.add('active'), 10);
}

// Export Data Function
async function exportData(format) {
  try {
    const res = await fetch('/api/export', {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({format: format})
    });
    
    if (res.ok) {
      const blob = await res.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      
      // Format date for filename
      const now = new Date();
      const year = now.getFullYear();
      const month = String(now.getMonth() + 1).padStart(2, '0');
      const day = String(now.getDate()).padStart(2, '0');
      const hours = String(now.getHours()).padStart(2, '0');
      const minutes = String(now.getMinutes()).padStart(2, '0');
      const seconds = String(now.getSeconds()).padStart(2, '0');
      const timestamp = `${year}${month}${day}_${hours}${minutes}${seconds}`;
      
      if (format === 'excel') {
        a.download = `steelbyte_export_${timestamp}.xlsx`;
      } else if (format === 'text') {
        a.download = `steelbyte_export_${timestamp}.csv`;
      } else if (format === 'db') {
        a.download = `ledger_export_${timestamp}.db`;
      }
      
      document.body.appendChild(a);
      a.click();
      window.URL.revokeObjectURL(url);
      document.body.removeChild(a);
      closeBackupModal();
      
      const messages = {
        'excel': 'Inventory exported to Excel',
        'text': 'Inventory exported to CSV (Notepad)',
        'db': 'Database exported'
      };
      showToast(messages[format] || 'Export completed', 'success');
    } else {
      // Try to get error details from response
      const errorText = await res.text();
      showToast('Export failed: ' + errorText, 'error');
    }
  } catch (err) {
    console.error('Export error:', err);
    showToast('Network error during export', 'error');
  }
}

// ============================================
// NEW FUNCTIONS: Duplicate Warning
// ============================================
async function checkForDuplicates(name, cost, purchased_date) {
  if (!name || name.length < 3) return;
  
  try {
    const res = await fetch('/api/duplicate_check', {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({
        name: name,
        cost: cost !== '' ? parseFloat(cost) : null,
        purchased_date: purchased_date
      })
    });
    
    const result = await res.json();
    if (result.is_duplicate && result.items.length > 0) {
      const warning = document.getElementById('duplicateWarning');
      if (warning) {
        warning.innerHTML = `
          <strong>⚠️ Duplicate found:</strong> ${result.items.length} item(s) with the same name, cost, and purchase date.<br>
          ${result.items.slice(0, 3).map(i => 
            `<span class="category-tag" style="background: rgba(232,163,61,0.2); margin-right: 4px;">
              ${i.name} (£${i.cost || 0}) - ${i.bought_date || 'No date'}
            </span>`
          ).join('')}
        `;
        warning.classList.add('visible');
      }
    } else {
      const warning = document.getElementById('duplicateWarning');
      if (warning) {
        warning.classList.remove('visible');
      }
    }
  } catch (err) {
    console.error('Duplicate check failed:', err);
  }
}

// Ensure DOM is ready before starting application
async function startApp(){
  // Fee rules must be loaded before the first render, or fee/profit/ROI
  // cells will briefly show blank because FEE_RULES is null.
  await loadFeeRules();
  initEventListeners();
  loadItems();
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', startApp);
} else {
  startApp();
}

