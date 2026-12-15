// Grid rendering, editable rows and inventory event listeners.
// Split from the former monolith; globals and load order preserved.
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
