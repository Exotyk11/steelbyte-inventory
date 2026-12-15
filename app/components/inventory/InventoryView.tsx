// Inventory tab: KPIs/charts, filters, add-item form and grid.
import React from 'react';
import KpiAndCharts from './KpiAndCharts';
import SearchFilters from './SearchFilters';
import ItemForm from './ItemForm';
import InventoryTable from './InventoryTable';

export default function InventoryView() {
  return (
    <div id="inventory-view">
      <KpiAndCharts />
      <SearchFilters />
      <ItemForm />
      <InventoryTable />
    </div>
  );
}
