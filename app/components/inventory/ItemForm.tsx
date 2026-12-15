'use client';
// Add-item form, suggestion and duplicate warning.
// Markup split from the former public/index.html; ids/classes preserved for the JS modules in public/static/js/.
import React from 'react';

export default function ItemForm() {
  return (
    <>
      <form className="expense-form" id="itemForm">
  
        <label htmlFor="item-name">
          Name
          <input
            type="text"
            id="item-name"
            placeholder="e.g. RTX 3070"
            required
            autoComplete="off"
            onInput={(e) => { (window as any).checkForDuplicates((e.target as HTMLInputElement).value, (document.getElementById('item-cost') as HTMLInputElement).value, (document.getElementById('item-bought-date') as HTMLInputElement).value); }}
          />
        </label>

  
        <label htmlFor="item-category">
          Category
          <input
            type="text"
            id="item-category"
            placeholder="Auto-detected"
            autoComplete="off"
          />
        </label>

  
        <label htmlFor="item-cost">
          Cost (£)
          <input
            type="number"
            id="item-cost"
            step="0.01"
            min="0"
            placeholder="0.00"
            inputMode="decimal"
          />
        </label>

  
        <label htmlFor="item-list-price">
          Listing Price (£)
          <input
            type="number"
            id="item-list-price"
            step="0.01"
            min="0"
            placeholder="0.00"
            inputMode="decimal"
          />
          <div
            id="calculated-fee"
            aria-live="polite"
            style={{minHeight: '1.5em', fontSize: '0.75rem', color: '#8b95a1'} as React.CSSProperties}
          ></div>
        </label>

  
        <label htmlFor="item-bought-date">
          Bought Date
          <input
            type="date"
            id="item-bought-date"
          />
        </label>

  
        <label htmlFor="item-list-date">
          Listed Date
          <input
            type="date"
            id="item-list-date"
          />
        </label>

  
        <label htmlFor="item-sale-date">
          Sold Date
          <input
            type="date"
            id="item-sale-date"
          />
        </label>

  
        <button
          type="submit"
          className="btn-save, "
        >
          + Add Item
        </button>

      </form>


        <div id="item-suggestion" className="item-suggestion-box" style={{display: 'none'} as React.CSSProperties}></div>
  
  
        <div id="duplicateWarning"></div>
    </>
  );
}
