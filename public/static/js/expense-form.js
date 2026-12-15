// Add-expense form and expense filter controls.
// Split from the former monolith; globals and load order preserved.
function setupExpenseForm(){
  const form = document.getElementById('expenseForm');
  if (!form) return;
  const listPriceInput = document.getElementById('item-list-price');
  if (listPriceInput) {
    listPriceInput.addEventListener('input', () => {
      updateFormCalculations();
    });
  }

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const name = document.getElementById('exp-name').value.trim();
    const cost = parseFloat(document.getElementById('exp-cost').value);
    const purchase_date = document.getElementById('exp-date').value;
    const expense_type = document.getElementById('exp-type').value;
    const source = document.getElementById('exp-source').value.trim();
    const note = document.getElementById('exp-note').value.trim();
    if (!name || !Number.isFinite(cost) || cost < 0 || !purchase_date) {
      alert('Enter a valid expense name, non-negative cost and purchase date.');
      return;
    }

    try {
      const res = await fetch('/api/expenses', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({ name, cost, purchase_date, expense_type, source, note })
      });
      if (!res.ok) throw new Error('Save failed');
      form.reset();
      await loadExpenses();
      await fetchFinancials();
    } catch (err) {
      console.error('Failed to add expense:', err);
      alert('Could not save the expense.');
    }
  });

  document.getElementById('applyFiltersBtn')?.addEventListener('click', applyExpenseFilters);
  document.getElementById('clearFiltersBtn')?.addEventListener('click', () => {
    document.getElementById('filter-type').value = '';
    document.getElementById('filter-date-from').value = '';
    document.getElementById('filter-date-to').value = '';
    document.getElementById('expense-search').value = '';
    applyExpenseFilters();
  });
  
  // Search handler
  document.getElementById('expense-search')?.addEventListener('input', applyExpenseFilters);
  
  // Export button
  document.getElementById('exportExpensesBtn')?.addEventListener('click', exportExpensesToCSV);
  
  // Select all checkbox
  document.getElementById('expense-select-all')?.addEventListener('change', function() {
    const checked = this.checked;
    document.querySelectorAll('#expensesBody input[type="checkbox"]').forEach(cb => {
      if (cb.id !== 'expense-select-all') cb.checked = checked;
    });
  });
}

// What: Handles the new "Add Item" form on the Inventory tab.
// Why: Mirrors the Expenses tab's add-flow for consistency — a
//      dedicated form instead of typing into a blank grid row.
// How: Reuses the existing POST /api/items endpoint (same one the old
//      blank-row flow used), then reloads the grid + financials.
// Careful: Category auto-detects live as you type the name, same
//      behaviour as the old inline blank row — but only while you
//      haven't typed a category yourself (tracked via autoTyped flag).
// Item validation helpers
