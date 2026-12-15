// Inventory KPI cards and charts (inside #inventory-view).
// Markup split from the former public/index.html; ids/classes preserved for the JS modules in public/static/js/.
import React from 'react';

export default function KpiAndCharts() {
  return (
    <>
      <div>
          <h3 className="kpi-section-title">Projected Performance <span style={{color: '#555', textTransform: 'none', letterSpacing: '0'} as React.CSSProperties}>— if all listed items sell at asking price</span></h3>
          <div className="kpi-row-6">      
            <div className="kpi-card" style={{borderTop: '3px solid #36a2eb'} as React.CSSProperties}>
              <span>Projected Revenue</span>
              <h2 id="kpi-projected-rev">£0.00</h2>
            </div>
            <div className="kpi-card" style={{borderTop: '3px solid #2ecc71'} as React.CSSProperties}>
              <span>Projected Profit</span>
              <h2 id="kpi-projected-profit">£0.00</h2>
            </div>
            <div className="kpi-card" style={{borderTop: '3px solid #9966ff'} as React.CSSProperties}>
              <span>Projected ROI</span>
              <h2 id="kpi-projected-roi">0%</h2>
            </div>
            <div className="kpi-card" style={{borderTop: '3px solid #4bc0c0'} as React.CSSProperties}>
              <span>Sold</span>
              <h2 id="kpi-sold-count">0</h2>
            </div>
            <div className="kpi-card" style={{borderTop: '3px solid #ffce56'} as React.CSSProperties}>
              <span>Active Stock</span>
              <h2 id="kpi-active-stock">0</h2>
            </div>
            <div className="kpi-card" style={{borderTop: '3px solid #ff9f40'} as React.CSSProperties}>
              <span>Total Items</span>
              <h2 id="kpi-total-items">0</h2>
            </div>
          </div>
        </div>

  
        <div>
          <h3 className="kpi-section-title">Cash & Assets</h3>
          <div className="kpi-row-6">
            <div className="kpi-card" style={{borderTop: '3px solid #2ecc71'} as React.CSSProperties}>
              <span>Free Cash</span>
              <h2 id="kpi-free-cash" style={{cursor: 'pointer'} as React.CSSProperties} title="Click to edit">£0.00</h2>
            </div>
            <div className="kpi-card" style={{borderTop: '3px solid #e67e22'} as React.CSSProperties}>
              <span>Inventory Cost</span>
              <h2 id="kpi-inventory-cost">£0.00</h2>
            </div>
            <div className="kpi-card" style={{borderTop: '3px solid #3498db'} as React.CSSProperties}>
              <span>Total Assets</span>
              <h2 id="kpi-total-assets">£0.00</h2>
            </div>
            <div className="kpi-card" style={{borderTop: '3px solid #9b59b6'} as React.CSSProperties}>
              <span>Cash Utilisation</span>
              <h2 id="kpi-cash-utilisation">0%</h2>
            </div>
            <div className="kpi-card" style={{borderTop: '3px solid #1abc9c'} as React.CSSProperties}>
              <span>ROI Deployed</span>
              <h2 id="kpi-roi-deployed">0%</h2>
            </div>
            <div className="kpi-card" style={{borderTop: '3px solid #ff9f40'} as React.CSSProperties}>
              <span>Capital Tied</span>
              <h2 id="kpi-capital">£0.00</h2>
            </div>
          </div>
        </div>

  
        <div>
          <h3 className="kpi-section-title">Realised Performance</h3>
          <div className="kpi-row-6">
            <div className="kpi-card" style={{borderTop: '3px solid #36a2eb'} as React.CSSProperties}>
              <span>Total Revenue</span>
              <h2 id="kpi-revenue">£0.00</h2>
            </div>
            <div className="kpi-card" style={{borderTop: '3px solid #4bc0c0'} as React.CSSProperties}>
              <span>Total Profit</span>
              <h2 id="kpi-profit">£0.00</h2>
            </div>
            <div className="kpi-card" style={{borderTop: '3px solid #ffce56'} as React.CSSProperties}>
              <span>Overall Margin</span>
              <h2 id="kpi-margin">0%</h2>
            </div>
            <div className="kpi-card" style={{borderTop: '3px solid #9966ff'} as React.CSSProperties}>
              <span>Average ROI</span>
              <h2 id="kpi-roi">0%</h2>
            </div>
            <div className="kpi-card" style={{borderTop: '3px solid #ff9f40'} as React.CSSProperties}>
              <span>Avg Days</span>
              <h2 id="kpi-days">0</h2>
            </div>
            <div className="kpi-card" style={{borderTop: '3px solid #e74c3c'} as React.CSSProperties}>
              <span>Avg Profit</span>
              <h2 id="kpi-avg-profit">£0.00</h2>
            </div>
          </div>
        </div>

  
        <div className="charts-grid">
          <div className="chart-box">
            <canvas id="monthlyTrendChart"></canvas>
          </div>
          <div className="chart-box">
            <canvas id="categoryProfitChart"></canvas>
          </div>
        </div>
  
        <div className="chart-box" style={{height: '260px', marginBottom: '24px'} as React.CSSProperties}>
          <canvas id="cashFlowChart"></canvas>
        </div>
    </>
  );
}
