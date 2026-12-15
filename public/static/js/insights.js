// Load, filter, sort and render insights.
// Split from the former monolith; globals and load order preserved.
let allInsights = [];
let insightsSortColumn = null;
let insightsSortAscending = true;

async function loadInsights(){
  try {
    const res = await fetch('/api/insights');
    if (!res.ok) throw new Error('Failed to load insights');
    allInsights = await res.json();
    populateInsightsCategoryFilter();
    applyInsightsFilters();
  } catch (err) {
    console.error('Failed to load insights:', err);
  }
}

function populateInsightsCategoryFilter(){
  const sel = document.getElementById('insights-category-filter');
  if (!sel) return;
  const current = sel.value;
  const categories = [...new Set(allInsights.map(r => r.category || 'Other'))].sort();
  sel.innerHTML = '<option value="">All</option>' +
    categories.map(c => `<option value="${expEscapeHtml(c)}">${expEscapeHtml(c)}</option>`).join('');
  if (categories.includes(current)) sel.value = current;
}

// What: Pulls the sortable value for a given Insights column.
// Why: Confidence and trend aren't naturally sortable strings — they
//      have an implied order (low<medium<high, down<flat<up) — so they
//      get mapped to ranks rather than sorted alphabetically.
function getInsightsComparableValue(row, col){
  switch (col) {
    case 'name': return (row.name || '').toLowerCase();
    case 'category': return (row.category || '').toLowerCase();
    case 'recommended_buy_price': return row.recommended_buy_price;
    case 'recommended_sell_price': return row.recommended_sell_price;
    case 'expected_days_to_sell': return row.expected_days_to_sell;
    case 'avg_roi_percent': return row.avg_roi_percent;
    case 'confidence': return { low: 0, medium: 1, high: 2 }[row.confidence] ?? -1;
    case 'trend': return row.trend != null ? ({ down: 0, flat: 1, up: 2 }[row.trend] ?? -1) : -1;
    case 'sample_count': return row.sample_count;
    case 'last_sale_date': return row.last_sale_date ? new Date(row.last_sale_date + 'T00:00:00').getTime() : null;
    default: return null;
  }
}

function sortInsightsList(list){
  if (!insightsSortColumn) return list;
  return [...list].sort((a, b) => {
    const valA = getInsightsComparableValue(a, insightsSortColumn);
    const valB = getInsightsComparableValue(b, insightsSortColumn);
    if (valA === null || valA === undefined) return 1;
    if (valB === null || valB === undefined) return -1;
    let res = 0;
    if (typeof valA === 'string' && typeof valB === 'string') {
      res = valA.localeCompare(valB);
    } else {
      res = valA < valB ? -1 : (valA > valB ? 1 : 0);
    }
    return insightsSortAscending ? res : -res;
  });
}

function updateInsightsHeaderIcons(){
  document.querySelectorAll('#insightsTable th[data-sort]').forEach(th => {
    const col = th.dataset.sort;
    const indicator = th.querySelector('.sort-icon');
    if (col === insightsSortColumn) {
      th.classList.add('sorted');
      if (indicator) indicator.textContent = insightsSortAscending ? ' ▲' : ' ▼';
    } else {
      th.classList.remove('sorted');
      if (indicator) indicator.textContent = '';
    }
  });
}

function applyInsightsFilters(){
  const search = (document.getElementById('insights-search')?.value || '').toLowerCase();
  const category = document.getElementById('insights-category-filter')?.value || '';
  const confidence = document.getElementById('insights-confidence-filter')?.value || '';

  const filtered = allInsights.filter(row => {
    if (search && !(row.name || '').toLowerCase().includes(search)) return false;
    if (category && row.category !== category) return false;
    if (confidence && row.confidence !== confidence) return false;
    return true;
  });

  renderInsights(sortInsightsList(filtered));
  updateInsightsHeaderIcons();
}

function insightsTrendHtml(trend){
  if (trend === 'up') return '<span class="trend-up">▲ Rising</span>';
  if (trend === 'down') return '<span class="trend-down">▼ Falling</span>';
  if (trend === 'flat') return '<span class="trend-flat">▬ Flat</span>';
  return '<span class="trend-none">—</span>';
}

function renderInsights(list){
  const tbody = document.getElementById('insightsBody');
  if (!tbody) return;

  if (list.length === 0) {
    tbody.innerHTML = `<tr><td colspan="10" style="text-align:center; color:#666; padding:20px; display:table-cell;">
      No insights to show yet — sell a few items and recommendations will start appearing here.
    </td></tr>`;
    return;
  }

  tbody.innerHTML = list.map(row => {
    const buy = row.recommended_buy_price != null ? `£${row.recommended_buy_price.toFixed(2)}` : '—';
    const sell = row.recommended_sell_price != null ? `£${row.recommended_sell_price.toFixed(2)}` : '—';
    const days = row.expected_days_to_sell != null ? `${row.expected_days_to_sell}d` : '—';
    const roi = row.avg_roi_percent != null ? `${row.avg_roi_percent >= 0 ? '+' : ''}${row.avg_roi_percent}%` : '—';

    return `
      <tr>
        <td data-label="Item">${expEscapeHtml(row.name)}</td>
        <td data-label="Category">${expEscapeHtml(row.category || 'Other')}</td>
        <td data-label="Rec. Buy">${buy}</td>
        <td data-label="Rec. Sell">${sell}</td>
        <td data-label="Expected Days">${days}</td>
        <td data-label="Avg ROI">${roi}</td>
        <td data-label="Confidence"><span class="confidence-tag confidence-${row.confidence}">${row.confidence}</span></td>
        <td data-label="Trend">${insightsTrendHtml(row.trend)}</td>
        <td data-label="Samples">${row.sample_count}</td>
        <td data-label="Last Sold">${row.last_sale_date || '—'}</td>
      </tr>
    `;
  }).join('');
}

function setupInsightsFilters(){
  document.getElementById('insights-search')?.addEventListener('input', applyInsightsFilters);
  document.getElementById('insights-category-filter')?.addEventListener('change', applyInsightsFilters);
  document.getElementById('insights-confidence-filter')?.addEventListener('change', applyInsightsFilters);
}

function setupInsightsSorting(){
  const thead = document.querySelector('#insightsTable thead');
  if (!thead) return;
  thead.addEventListener('click', (e) => {
    const th = e.target.closest('th');
    if (!th || !th.dataset.sort) return;
    const col = th.dataset.sort;
    if (insightsSortColumn === col) {
      insightsSortAscending = !insightsSortAscending;
    } else {
      insightsSortColumn = col;
      insightsSortAscending = true;
    }
    applyInsightsFilters();
  });
}

