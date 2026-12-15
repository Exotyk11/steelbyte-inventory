// Toasts, undo, export/backup, duplicate check.
// Split from the former monolith; globals and load order preserved.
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
