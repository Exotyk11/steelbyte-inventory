// SteelByte Inventory home page. Each tab/section is its own component:
//   app/components/layout/     header, overlays (toast/modal/undo)
//   app/components/inventory/  KPIs/charts, filters, add-item form, grid
//   app/components/expenses/   summary/charts, filters/form/table
//   app/components/calculator/ buying calculator
//   app/components/insights/   recommendations table
// Behaviour lives in public/static/js/*.js, styles in app/styles/.
import React from 'react';
import Overlays from './components/layout/Overlays';
import Header from './components/layout/Header';
import InventoryView from './components/inventory/InventoryView';
import ExpensesView from './components/expenses/ExpensesView';
import CalculatorView from './components/calculator/CalculatorView';
import InsightsView from './components/insights/InsightsView';

export default function Page() {
  return (
    <>
      <Overlays />
      <div className="wrap">
        <Header />
        <InventoryView />
        <ExpensesView />
        <CalculatorView />
        <InsightsView />
      </div>
    </>
  );
}
