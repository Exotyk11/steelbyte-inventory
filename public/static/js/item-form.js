// Add-item form validation/calculations and expense delete.
// Split from the former monolith; globals and load order preserved.
function validateItemForm(name, cost, listPrice) {
  const errors = [];
  if (listPrice !== null && listPrice > 0 && cost === null) {
    errors.push('Please enter a cost before setting a listing price.');
  }
  if (listPrice !== null && cost !== null && listPrice > 0 && cost > 0) {
    const fee = calcFee(listPrice);
    const profit = listPrice - cost - (fee || 0);
    if (profit < 0) {
      errors.push('Warning: Listing price may result in a loss after fees. Net: ' + String.fromCharCode(163) + profit.toFixed(2));
    }
  }
  const boughtDate = document.getElementById('item-bought-date').value;
  const soldDate = document.getElementById('item-sale-date').value;
  if (boughtDate && soldDate) {
    const boughtTime = new Date(boughtDate + 'T00:00:00').getTime();
    const soldTime = new Date(soldDate + 'T00:00:00').getTime();
    if (soldTime < boughtTime) {
      errors.push('Sold date must be after bought date.');
    }
  }
  return errors;
}

function updateFormCalculations() {
  const cost = document.getElementById('item-cost').value;
  const listPrice = document.getElementById('item-list-price').value;
  const calculatedFeeDiv = document.getElementById('calculated-fee');
  if (listPrice && listPrice !== '' && cost && cost !== '') {
    const listNum = parseFloat(listPrice);
    const fee = calcFee(listNum);
    const profit = listNum - parseFloat(cost) - (fee || 0);
    const roi = parseFloat(cost) > 0 ? ((profit / parseFloat(cost)) * 100).toFixed(1) : 0;
    if (calculatedFeeDiv) {
      calculatedFeeDiv.innerHTML = '<span style="color: #8b95a1; font-size: 0.75rem;">Fee: <strong>' + String.fromCharCode(163) + fee.toFixed(2) + '</strong> | Profit: <strong style="color: ' + (profit >= 0 ? '#2ecc71' : '#e74c3c') + '">' + String.fromCharCode(163) + profit.toFixed(2) + '</strong> | ROI: <strong style="color: ' + (roi >= 0 ? '#2ecc71' : '#e74c3c') + '">' + roi + '%</strong></span>';
    }
  } else if (calculatedFeeDiv) {
    calculatedFeeDiv.innerHTML = '';
  }
}
function setupItemForm(){
  const form = document.getElementById('itemForm');
  if (!form) return;

  const nameInput = document.getElementById('item-name');
  const categoryInput = document.getElementById('item-category');

  nameInput.addEventListener('input', () => {
    if (!categoryInput.value || categoryInput.dataset.autoTyped === 'true') {
      categoryInput.value = autoDetectCategory(nameInput.value);
      categoryInput.dataset.autoTyped = 'true';
    }
    updateItemSuggestion();
  });

  nameInput.addEventListener('blur', () => {
    const corrected = formatItemName(nameInput.value);
    if (corrected !== nameInput.value) {
      nameInput.value = corrected;
      updateItemSuggestion();
    }
  });

  categoryInput.addEventListener('input', () => {
    // A user edit takes control away from automatic category detection.
    categoryInput.dataset.autoTyped = 'false';
    updateItemSuggestion();
  });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    nameInput.value = formatItemName(nameInput.value);
    const name = nameInput.value.trim();
    if (!name) return;

    const costVal = document.getElementById('item-cost').value;
    const listVal = document.getElementById('item-list-price').value;

    const cost = costVal === '' ? null : Number(costVal);
    const listPrice = listVal === '' ? null : Number(listVal);
    const errors = validateItemForm(name, cost, listPrice);
    if (errors.length > 0) {
      alert(errors.join('\n'));
      return;
    }

    if ((cost !== null && (!Number.isFinite(cost) || cost < 0)) ||
        (listPrice !== null && (!Number.isFinite(listPrice) || listPrice < 0))) {
      alert('Cost and listing price must be valid non-negative amounts.');
      return;
    }

    const values = {
      name,
      category: categoryInput.value.trim() || autoDetectCategory(name),
      cost,
      list_price: listPrice,
      bought_date: document.getElementById('item-bought-date').value || null,
      list_date: document.getElementById('item-list-date').value || null,
      sale_date: document.getElementById('item-sale-date').value || null,
    };

    try {
      const res = await fetch('/api/items', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify(values)
      });
      if (!res.ok) throw new Error('Save failed');
      form.reset();
      categoryInput.dataset.autoTyped = '';
      document.getElementById('item-suggestion').style.display = 'none';
      if (typeof loadItems === 'function') await loadItems();
      if (typeof fetchFinancials === 'function') await fetchFinancials();
    } catch (err) {
      console.error('Failed to add item:', err);
      alert('Could not add the item.');
    }
  });
}

async function deleteExpense(id){
  if (!confirm('Delete this expense? This refunds the cost back to your free cash balance.')) return;
  try {
    const res = await fetch(`/api/expenses/${id}`, { method: 'DELETE' });
    if (!res.ok) throw new Error('Delete failed');
    await loadExpenses();
    await fetchFinancials();
  } catch (err) {
    console.error('Failed to delete expense:', err);
    alert('Could not delete the expense.');
  }
}

