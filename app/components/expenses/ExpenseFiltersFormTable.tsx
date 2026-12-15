// Expense filters, add-expense form and expenses table.
// Markup split from the former public/index.html; ids/classes preserved for the JS modules in public/static/js/.
import React from 'react';

export default function ExpenseFiltersFormTable() {
  return (
    <>
      <div className="toolbar">
            <div className="expense-filters" style={{display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap'} as React.CSSProperties}>
              <input type="text" id="expense-search" className="search" placeholder="Search expenses..." style={{minWidth: '200px'} as React.CSSProperties} />
              <label>Type
                <select id="filter-type">
                  <option value="">All</option>
                  <option value="business">Business</option>
                  <option value="personal">Personal</option>
                </select>
              </label>
              <label>From
                <input type="date" id="filter-date-from" />
              </label>
              <label>To
                <input type="date" id="filter-date-to" />
              </label>
              <button type="button" id="applyFiltersBtn">Apply</button>
              <button type="button" id="clearFiltersBtn">Clear</button>
              <button type="button" id="exportExpensesBtn">📤 Export CSV</button>
            </div>
          </div>

          <form className="expense-form" id="expenseForm">
            <label>Name
              <input type="text" id="exp-name" placeholder="e.g. Bubble wrap" required style={{width: '180px'} as React.CSSProperties} />
            </label>
            <label>Type
              <select id="exp-type">
                <option value="business">Business</option>
                <option value="personal">Personal</option>
              </select>
            </label>
            <label>Bought From
              <input type="text" id="exp-source" list="sourceOptions" placeholder="e.g. Amazon" style={{width: '140px'} as React.CSSProperties} />
              <datalist id="sourceOptions">
                <option value="Amazon" />
                <option value="eBay" />
                <option value="Facebook Marketplace" />
                <option value="Wholesaler" />
                <option value="Local Shop" />
              </datalist>
            </label>
            <label>Cost (£)
              <input type="number" id="exp-cost" step="0.01" min="0" required style={{width: '100px'} as React.CSSProperties} />
            </label>
            <label>Purchase Date
              <input type="date" id="exp-date" required />
            </label>
            <label>Note (optional)
              <input type="text" id="exp-note" placeholder="Optional note" style={{width: '160px'} as React.CSSProperties} />
            </label>
      
            <button type="submit" className="btn-save">+ Add Expense</button>
          </form>

          <div className="grid-wrap">
            <table id="expensesTable">
              <thead>
              <tr>
                <th style={{minWidth: '150px'} as React.CSSProperties}>Name</th>
                <th style={{width: '100px'} as React.CSSProperties}>Type</th>
                <th style={{minWidth: '120px'} as React.CSSProperties}>Source</th>
                <th style={{width: '90px'} as React.CSSProperties}>Cost</th>
                <th style={{width: '110px'} as React.CSSProperties}>Date</th>
                <th style={{minWidth: '120px'} as React.CSSProperties}>Note</th>
                <th></th>
              </tr>
            </thead>
              <tbody id="expensesBody"></tbody>
            </table>
          </div>
    </>
  );
}
