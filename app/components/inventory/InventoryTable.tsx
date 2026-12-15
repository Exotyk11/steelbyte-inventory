// Inventory grid table and footnote.
// Markup split from the former public/index.html; ids/classes preserved for the JS modules in public/static/js/.
import React from 'react';

export default function InventoryTable() {
  return (
    <>
      <div className="grid-wrap">
          <table id="gridTable">
            <thead>
              <tr>
                <th data-sort="name">Item <span className="sort-icon"></span></th>
                <th data-sort="category">Category <span className="sort-icon"></span></th>
                <th data-sort="status">Status <span className="sort-icon"></span></th>
                <th data-sort="cost">Cost <span className="sort-icon"></span></th>
                <th data-sort="list_price">Listing <span className="sort-icon"></span></th>
                <th data-sort="fee">Fee <span className="sort-icon"></span></th>
                <th data-sort="saleRev">Sale Rev <span className="sort-icon"></span></th>
                <th data-sort="profit">Profit <span className="sort-icon"></span></th>
                <th data-sort="roi">ROI <span className="sort-icon"></span></th>
                <th data-sort="bought_date">Bought <span className="sort-icon"></span></th>
                <th data-sort="list_date">Listed <span className="sort-icon"></span></th>
                <th data-sort="sale_date">Sold <span className="sort-icon"></span></th>
                <th data-sort="days">Days <span className="sort-icon"></span></th>
                <th></th>
              </tr>
            </thead>
            <tbody id="gridBody">
        
            </tbody>
          </table>
        </div>

      <p className="foot-note">Only Item, Cost, Listing price, and the 3 dates are editable — everything else is automatic.</p>
    </>
  );
}
