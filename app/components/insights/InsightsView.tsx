// Insights filters and recommendations table.
// Markup split from the former public/index.html; ids/classes preserved for the JS modules in public/static/js/.
import React from 'react';

export default function InsightsView() {
  return (
    <>
      <div id="insights-view" style={{display: 'none'} as React.CSSProperties}>

          <div className="expense-filters">
            <label>Search
              <input type="text" id="insights-search" placeholder="Search item…" />
            </label>
            <label>Category
              <select id="insights-category-filter">
                <option value="">All</option>
              </select>
            </label>
            <label>Confidence
              <select id="insights-confidence-filter">
                <option value="">All</option>
                <option value="high">High</option>
                <option value="medium">Medium</option>
                <option value="low">Low</option>
              </select>
            </label>
          </div>

          <div className="grid-wrap">
            <table id="insightsTable">
              <thead>
                <tr>
                  <th data-sort="name">Item <span className="sort-icon"></span></th>
                  <th data-sort="category">Category <span className="sort-icon"></span></th>
                  <th data-sort="recommended_buy_price">Rec. Buy <span className="sort-icon"></span></th>
                  <th data-sort="recommended_sell_price">Rec. Sell <span className="sort-icon"></span></th>
                  <th data-sort="expected_days_to_sell">Expected Days <span className="sort-icon"></span></th>
                  <th data-sort="avg_roi_percent">Avg ROI <span className="sort-icon"></span></th>
                  <th data-sort="confidence">Confidence <span className="sort-icon"></span></th>
                  <th data-sort="trend">Trend <span className="sort-icon"></span></th>
                  <th data-sort="sample_count">Samples <span className="sort-icon"></span></th>
                  <th data-sort="last_sale_date">Last Sold <span className="sort-icon"></span></th>
                </tr>
              </thead>
              <tbody id="insightsBody"></tbody>
            </table>
          </div>

          <p className="foot-note">Based on your past sold items. Recent sales are weighted more heavily than older ones, so buy/sell recommendations shift automatically as prices trend up or down. Items need at least one past sale to appear here.</p>

        </div>
    </>
  );
}
