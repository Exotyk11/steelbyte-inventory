'use client';
// Inventory search, status/category/date/cost filters and import.
// Markup split from the former public/index.html; ids/classes preserved for the JS modules in public/static/js/.
import React from 'react';

export default function SearchFilters() {
  return (
    <>
      <section className="search-filter-bar" aria-label="Search and filter inventory">

  
        <div className="search-row">

          <input
            type="search"
            id="search"
            className="search"
            placeholder="Search items by name or category..."
            aria-label="Search inventory"
          />

          <select
            id="filter-status"
            className="filter-select"
            title="Filter by status"
            aria-label="Filter by status"
          >
            <option value="ALL">All Statuses (0)</option>
            <option value="PLANNED">Planned (0)</option>
            <option value="ARRIVING">Arriving (0)</option>
            <option value="LISTED">Listed (0)</option>
            <option value="SOLD">Sold (0)</option>
          </select>

          <select
            id="filter-category"
            className="filter-select"
            title="Filter by category"
            aria-label="Filter by category"
          >
            <option value="ALL">All Categories</option>
            <option value="GPU">GPU</option>
            <option value="CPU">CPU</option>
            <option value="RAM">RAM</option>
            <option value="Storage">Storage</option>
            <option value="Motherboard">Motherboard</option>
            <option value="PSU">PSU</option>
            <option value="Cooler">Cooler</option>
            <option value="Other">Other</option>
          </select>

        </div>

  
        <div className="search-row">

          <input
            type="date"
            id="filter-date-from"
            className="filter-date"
            title="Filter from date"
            aria-label="Date from"
          />

          <input
            type="date"
            id="filter-date-to"
            className="filter-date"
            title="Filter to date"
            aria-label="Date to"
          />

          <input
            type="number"
            id="filter-cost-min"
            className="filter-price"
            step="0.01"
            min="0"
            placeholder="Min Cost (£)"
            title="Minimum purchase cost"
            aria-label="Minimum cost"
          />

          <input
            type="number"
            id="filter-cost-max"
            className="filter-price"
            step="0.01"
            min="0"
            placeholder="Max Cost (£)"
            title="Maximum purchase cost"
            aria-label="Maximum cost"
          />

          <button
            type="button"
            id="reset-filters"
            className="filter-reset"
            title="Reset all filters"
          >
            🔄 Reset
          </button>

    
          <input
            type="file"
            id="importFile"
            accept=".csv,.xlsx,.xls"
            hidden
          />

          <button
            type="button"
            className="tab"
            onClick={() => { document.getElementById('importFile')?.click(); }}
          >
            📥 Import
          </button>

        </div>

      </section>
    </>
  );
}
