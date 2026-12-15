// Load, filter and render expenses.
// Split from the former monolith; globals and load order preserved.
let allExpenses = []; // cache of everything loaded, so filters don't need a refetch

async function loadExpenses(){
  try {
    const res = await fetch('/api/expenses');
    if (!res.ok) throw new Error('Failed to load expenses');
    allExpenses = await res.json();
    applyExpenseFilters();
  } catch (err) {
    console.error('Failed to load expenses:', err);
  }
}

// What: Filters the cached expense list client-side by type/date/cost.
// Why: The dataset is small and already fully loaded — filtering
//      locally avoids a round trip per filter change.
function applyExpenseFilters(){
  const search = document.getElementById('expense-search')?.value?.toLowerCase() || '';
  const type = document.getElementById('filter-type')?.value || '';
  const from = document.getElementById('filter-date-from')?.value || '';
  const to = document.getElementById('filter-date-to')?.value || '';

  const filtered = allExpenses.filter(exp => {
    if (type && exp.expense_type !== type) return false;
    if (from && (!exp.purchase_date || exp.purchase_date < from)) return false;
    if (to && (!exp.purchase_date || exp.purchase_date > to)) return false;
    if (search) {
      const name = (exp.name || '').toLowerCase();
      const source = (exp.source || '').toLowerCase();
      if (!name.includes(search) && !source.includes(search)) return false;
    }
    return true;
  });

  renderExpenses(filtered);
}

function renderExpenses(expenses){
  const tbody = document.getElementById('expensesBody');
  if (!tbody) return;
  tbody.innerHTML = '';

  expenses.forEach(exp => {
    const tr = document.createElement('tr');
    tr.dataset.id = exp.id;

    tr.innerHTML = `
      <td data-label="Name"><input class="cell-input" data-field="name" value="${expEscapeHtml(exp.name)}" placeholder="Name"></td>
      <td data-label="Type"><input class="cell-input" data-field="type" value="${expEscapeHtml(exp.expense_type)}" placeholder="Type"></td>
      <td data-label="Source"><input class="cell-input" data-field="source" list="sourceOptions" value="${expEscapeHtml(exp.source || '')}"></td>
      <td data-label="Cost"><input class="cell-input mono" type="number" step="0.01" data-field="cost" value="${exp.cost ?? ''}"></td>
      <td data-label="Date"><input class="cell-input mono" type="date" data-field="date" value="${expEscapeHtml(exp.purchase_date || '')}"></td>
      <td data-label="Note"><input class="cell-input" data-field="note" value="${expEscapeHtml(exp.note || '')}"></td>
      <td class="action-cells">
        <button class="icon-btn expense-delete-btn" data-id="${exp.id}" title="Delete">✕</button>
      </td>
    `;

    tbody.appendChild(tr);
  });

  // Set up event listeners for delete buttons
  tbody.querySelectorAll('.expense-delete-btn').forEach(btn => {
    btn.addEventListener('click', async () => {
      const id = btn.dataset.id;
      const expense = allExpenses.find(e => String(e.id) === String(id));
      
      // Store for undo
      if (expense) {
        lastDeletedExpense = expense;
        showUndoBar({name: expense.name, id: expense.id, type: 'expense'});
      }
      
      try {
        await fetch(`/api/expenses/${id}`, { method: 'DELETE' });
        allExpenses = allExpenses.filter(e => String(e.id) !== String(id));
        renderExpenses(allExpenses);
        await fetchFinancials();
      } catch (err) {
        console.error('Failed to delete expense:', err);
        showToast('Failed to delete expense', 'error');
      }
    });
  });

  // Set up input change listeners for auto-save
  tbody.querySelectorAll('.cell-input').forEach(input => {
    input.addEventListener('change', async (e) => {
      const tr = e.target.closest('tr');
      const id = tr.dataset.id;
      let field = e.target.dataset.field;
      let value = e.target.value;
      
      if (field === 'cost') value = parseFloat(value) || 0;
      if (field === 'type') field = 'expense_type';
      
      try {
        await fetch(`/api/expenses/${id}`, {
          method: 'PATCH',
          headers: {'Content-Type': 'application/json'},
          body: JSON.stringify({[field]: value})
        });
      } catch (err) {
        console.error('Failed to update expense:', err);
      }
    });
  });
}

// --- CALCULATOR LOGIC ---
// What: Calculates maximum offer price based on target profit margin
// How: Takes resale price, shipping cost, and profit margin to determine
//      net proceeds after fees, then calculates maximum offer price
