// Load items, ticker/ageing/status counts, sorting and filtering.
// Split from the former monolith; globals and load order preserved.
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

