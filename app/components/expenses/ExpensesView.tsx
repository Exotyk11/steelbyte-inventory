// Expenses tab: summary/charts plus filters, form and table.
import React from 'react';
import ExpensesSummary from './ExpensesSummary';
import ExpenseFiltersFormTable from './ExpenseFiltersFormTable';

export default function ExpensesView() {
  return (
    <div id="expenses-view" style={{ display: 'none' }}>
      <ExpensesSummary />
      <ExpenseFiltersFormTable />
    </div>
  );
}
