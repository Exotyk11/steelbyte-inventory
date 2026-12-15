// Save-all batch update.
// Split from the former monolith; globals and load order preserved.
async function saveAllItems() {
    const saveBtn = document.getElementById('save-all-btn');
    if (saveBtn) {
        saveBtn.disabled = true;
        saveBtn.textContent = 'Saving...';
    }

    const rows = document.querySelectorAll('#gridBody tr');
    const itemsToSave = [];
    let validationError = null;

    rows.forEach(row => {
        const id = row.getAttribute('data-id') || row.dataset.id || null;

        const nameEl = row.querySelector('[data-field="name"]');
        if (!nameEl) return;
        const name = nameEl.value.trim();
        if (!name) return;

        const categoryVal = row.querySelector('[data-field="category"]')?.value;
        const costVal = row.querySelector('[data-field="cost"]')?.value;
        const listVal = row.querySelector('[data-field="list_price"]')?.value;
        const boughtVal = row.querySelector('[data-field="bought_date"]')?.value;
        const listDateVal = row.querySelector('[data-field="list_date"]')?.value;
        const saleDateVal = row.querySelector('[data-field="sale_date"]')?.value;

        const cost = costVal !== '' && costVal !== undefined ? Number(costVal) : null;
        const listPrice = listVal !== '' && listVal !== undefined ? Number(listVal) : null;
        if ((cost !== null && (!Number.isFinite(cost) || cost < 0)) ||
            (listPrice !== null && (!Number.isFinite(listPrice) || listPrice < 0))) {
            validationError = `Invalid cost or listing price for ${name}`;
            return;
        }

        itemsToSave.push({
            id: id ? parseInt(id, 10) : null,
            name: name,
            category: categoryVal && categoryVal.trim() ? categoryVal.trim() : 'Other',
            cost,
            list_price: listPrice,
            bought_date: boughtVal || null,
            list_date: listDateVal || null,
            sale_date: saleDateVal || null
        });
    });

    if (validationError) {
        alert(validationError);
        if (saveBtn) {
            saveBtn.disabled = false;
            saveBtn.textContent = 'Save All';
        }
        return;
    }

    try {
        const response = await fetch('/api/items/batch_save', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(itemsToSave)
        });

        const result = await response.json().catch(() => ({}));

        if (response.ok) {
            alert('Database updated successfully!');
            if (typeof loadItems === 'function') await loadItems();
            if (typeof fetchFinancials === 'function') await fetchFinancials();
        } else {
            alert('Error saving data: ' + (result.error || 'Unknown error'));
        }
    } catch (err) {
        console.error('Failed to save items:', err);
        alert(err.message || 'Network error while saving changes.');
    } finally {
        if (saveBtn) {
            saveBtn.disabled = false;
            saveBtn.textContent = 'Save All';
        }
    }
}
