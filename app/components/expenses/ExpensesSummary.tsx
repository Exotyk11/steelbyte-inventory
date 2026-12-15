// Expense summary cards, KPIs and charts (inside #expenses-view).
// Markup split from the former public/index.html; ids/classes preserved for the JS modules in public/static/js/.
import React from 'react';

export default function ExpensesSummary() {
  return (
    <>
      <div className="summary-grid" style={{marginBottom: '16px', gridTemplateColumns: 'repeat(4, 1fr)'} as React.CSSProperties}>
            <div className="summary-card">
              <h4>Current Month</h4>
              <div className="value" id="summary-current-month">-</div>
            </div>
            <div className="summary-card">
              <h4>Year to Date</h4>
              <div className="value" id="summary-year-to-date">-</div>
            </div>
            <div className="summary-card">
              <h4>Expense Count</h4>
              <div className="value" id="summary-expense-count">0</div>
            </div>
            <div className="summary-card">
              <h4>Avg Expense</h4>
              <div className="value" id="summary-avg-expense">-</div>
            </div>
          </div>

          <div className="kpi-row-6" style={{gridTemplateColumns: 'repeat(3, 1fr)', marginBottom: '16px'} as React.CSSProperties}>
            <div className="kpi-card" style={{borderTop: '3px solid #3498db'} as React.CSSProperties}>
              <span>Business</span>
              <h2 id="kpi-business-expenses">£0.00</h2>
            </div>
            <div className="kpi-card" style={{borderTop: '3px solid #e67e22'} as React.CSSProperties}>
              <span>Personal</span>
              <h2 id="kpi-personal-expenses">£0.00</h2>
            </div>
            <div className="kpi-card" style={{borderTop: '3px solid #9b59b6'} as React.CSSProperties}>
              <span>Total</span>
              <h2 id="kpi-total-expenses">£0.00</h2>
            </div>
          </div>
    
    
          <div className="chart-box" style={{height: '260px', marginBottom: '24px'} as React.CSSProperties}>
            <canvas id="expenseMonthlyTrendChart"></canvas>
          </div>
          <div className="chart-box" style={{height: '260px', marginBottom: '24px'} as React.CSSProperties}>
            <canvas id="expenseSourceChart"></canvas>
          </div>
          <div className="chart-box" style={{height: '260px', marginBottom: '24px'} as React.CSSProperties}>
            <canvas id="expenseTypeChart"></canvas>
          </div>
    </>
  );
}
