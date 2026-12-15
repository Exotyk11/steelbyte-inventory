// Financial KPIs, charts and free-cash editing.
// Split from the former monolith; globals and load order preserved.
let trendChart = null;
let categoryChart = null;
let cashFlowChart = null;
let expenseMonthlyTrendChart = null;
let expenseSourceChart = null;
let expenseTypeChart = null;

async function fetchFinancials() {
    try {
        const res = await fetch('/api/financials');
        if (!res.ok) throw new Error(`HTTP error! status: ${res.status}`);
        const data = await res.json();

        // Populate Top Overview KPIs
        if (data.kpis.projected_profit !== undefined) document.getElementById('kpi-projected-profit').textContent = `£${data.kpis.projected_profit.toLocaleString('en-GB', {minimumFractionDigits: 2})}`;
        if (data.kpis.projected_revenue !== undefined) document.getElementById('kpi-projected-rev').textContent = `£${data.kpis.projected_revenue.toLocaleString('en-GB', {minimumFractionDigits: 2})}`;
        if (data.kpis.projected_roi !== undefined) document.getElementById('kpi-projected-roi').textContent = `+${data.kpis.projected_roi}%`;
        if (data.kpis.sold_count !== undefined) document.getElementById('kpi-sold-count').textContent = data.kpis.sold_count;
        if (data.kpis.total_items !== undefined) document.getElementById('kpi-total-items').textContent = data.kpis.total_items;
        if (data.kpis.active_stock !== undefined) document.getElementById('kpi-active-stock').textContent = data.kpis.active_stock;
        
        // Realised Operating KPIs
        document.getElementById('kpi-revenue').textContent = `£${data.kpis.total_revenue.toLocaleString('en-GB', {minimumFractionDigits: 2})}`;
        document.getElementById('kpi-profit').textContent = `£${data.kpis.total_profit.toLocaleString('en-GB', {minimumFractionDigits: 2})}`;
        document.getElementById('kpi-margin').textContent = `${data.kpis.overall_margin_percent}%`;
        document.getElementById('kpi-roi').textContent = `${data.kpis.average_roi_percent}%`;
        document.getElementById('kpi-days').textContent = `${data.kpis.average_days_to_sell}d`;
        document.getElementById('kpi-capital').textContent = `£${data.kpis.capital_tied_up.toLocaleString('en-GB', {minimumFractionDigits: 2})}`;
        
        if (data.kpis.avg_profit_per_sale !== undefined) {
          document.getElementById('kpi-avg-profit').textContent = `£${data.kpis.avg_profit_per_sale.toLocaleString('en-GB', {minimumFractionDigits: 2})}`;
        }

        // Cash & assets KPIs
        document.getElementById('kpi-free-cash').textContent = `£${data.kpis.free_cash.toLocaleString('en-GB', {minimumFractionDigits: 2})}`;
        document.getElementById('kpi-inventory-cost').textContent = `£${data.kpis.inventory_cost.toLocaleString('en-GB', {minimumFractionDigits: 2})}`;
        document.getElementById('kpi-total-assets').textContent = `£${data.kpis.total_business_assets.toLocaleString('en-GB', {minimumFractionDigits: 2})}`;
        document.getElementById('kpi-cash-utilisation').textContent = `${data.kpis.cash_utilisation_percent}%`;
        document.getElementById('kpi-roi-deployed').textContent = `${data.kpis.roi_on_deployed_capital_percent}%`;
        
        // Expense KPIs (Expenses tab)
        if (data.kpis.total_business_expenses !== undefined) document.getElementById('kpi-business-expenses').textContent = `£${data.kpis.total_business_expenses.toLocaleString('en-GB', {minimumFractionDigits: 2})}`;
        if (data.kpis.total_personal_expenses !== undefined) document.getElementById('kpi-personal-expenses').textContent = `£${data.kpis.total_personal_expenses.toLocaleString('en-GB', {minimumFractionDigits: 2})}`;
        if (data.kpis.total_expenses !== undefined) document.getElementById('kpi-total-expenses').textContent = `£${data.kpis.total_expenses.toLocaleString('en-GB', {minimumFractionDigits: 2})}`;
        
        // Expense Summary (using data from API)
        const expensesFromApi = data.expenses || [];
        const expenseCount = expensesFromApi.length;
        document.getElementById('summary-expense-count').textContent = expenseCount;
        
        const totalExp = data.kpis.total_expenses || 0;
        const avgExpense = expenseCount > 0 ? totalExp / expenseCount : 0;
        document.getElementById('summary-avg-expense').textContent = `£${avgExpense.toFixed(2)}`;
        
        // Current month expenses
        const now = new Date();
        const currentMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
        const currentMonthExp = expensesFromApi.filter(e => e.purchase_date?.startsWith(currentMonth)).reduce((sum, e) => sum + (e.cost || 0), 0);
        document.getElementById('summary-current-month').textContent = `£${currentMonthExp.toFixed(2)}`;
        
        // Year to date expenses
        const currentYear = new Date().getFullYear();
        const ytdExp = expensesFromApi.filter(e => {
          const year = e.purchase_date?.slice(0, 4);
          return year && parseInt(year) === currentYear;
        }).reduce((sum, e) => sum + (e.cost || 0), 0);
        document.getElementById('summary-year-to-date').textContent = `£${ytdExp.toFixed(2)}`;
        
        // Monthly Trend Chart (Expenses)
        const expenseMonthlyTrend = data.charts.expense_monthly_trend || {};
        const expTrendMonths = Object.keys(expenseMonthlyTrend).sort();
        const expValues = expTrendMonths.map(m => expenseMonthlyTrend[m]);
        
        const ctxExpTrend = document.getElementById('expenseMonthlyTrendChart');
        if (ctxExpTrend) {
          if (expenseMonthlyTrendChart) expenseMonthlyTrendChart.destroy();
          expenseMonthlyTrendChart = new Chart(ctxExpTrend.getContext('2d'), {
            type: 'line',
            data: {
              labels: expTrendMonths,
              datasets: [{
                label: 'Total Expenses (£)',
                data: expValues,
                borderColor: '#e74c3c',
                backgroundColor: 'rgba(231, 76, 60, 0.1)',
                fill: true,
                tension: 0.3
              }]
            },
            options: {
              responsive: true,
              maintainAspectRatio: false,
              plugins: {
                title: { display: true, text: 'Monthly Expense Trend', color: '#fff' },
                legend: { labels: { color: '#ccc' } }
              },
              scales: {
                x: { ticks: { color: '#ccc' }, grid: { color: '#333' } },
                y: { ticks: { color: '#ccc' }, grid: { color: '#333' } }
              }
            }
          });
        }
        
        // Expense Source Breakdown (from API data)
        const expenseData = data.expenses || [];
        const sourceMap = {};
        expenseData.forEach(e => {
          const src = e.source || 'Unknown';
          sourceMap[src] = (sourceMap[src] || 0) + (e.cost || 0);
        });
        const sourceLabels = Object.keys(sourceMap);
        const sourceData = sourceLabels.map(s => sourceMap[s]);
        
        const ctxSource = document.getElementById('expenseSourceChart');
        if (ctxSource) {
          if (expenseSourceChart) expenseSourceChart.destroy();
          expenseSourceChart = new Chart(ctxSource.getContext('2d'), {
            type: 'doughnut',
            data: {
              labels: sourceLabels,
              datasets: [{
                data: sourceData,
                backgroundColor: ['#36a2eb', '#ff6384', '#ffce56', '#4bc0c0', '#9966ff', '#ff9f40', '#2ecc71', '#8d6e63']
              }]
            },
            options: {
              responsive: true,
              maintainAspectRatio: false,
              plugins: {
                title: { display: true, text: 'Expenses by Source', color: '#fff' },
                legend: { labels: { color: '#ccc' } }
              }
            }
          });
        }
        
        // Expense Type Breakdown
        const typeMap = { business: 0, personal: 0 };
        expenseData.forEach(e => {
          if (e.expense_type in typeMap) {
            typeMap[e.expense_type] += (e.cost || 0);
          }
        });
        
        const ctxType = document.getElementById('expenseTypeChart');
        if (ctxType) {
          if (expenseTypeChart) expenseTypeChart.destroy();
          expenseTypeChart = new Chart(ctxType.getContext('2d'), {
            type: 'pie',
            data: {
              labels: ['Business', 'Personal'],
              datasets: [{
                data: [typeMap.business, typeMap.personal],
                backgroundColor: ['#3498db', '#e67e22']
              }]
            },
            options: {
              responsive: true,
              maintainAspectRatio: false,
              plugins: {
                title: { display: true, text: 'Expenses by Type', color: '#fff' },
                legend: { labels: { color: '#ccc' } }
              }
            }
          });
        }
        
        // Monthly Trend Chart (Revenue/Profit)
        const trendMonths = Object.keys(data.charts.monthly_trend).sort();
        const revenues = trendMonths.map(m => data.charts.monthly_trend[m].revenue);
        const profits = trendMonths.map(m => data.charts.monthly_trend[m].profit);

        const ctxTrend = document.getElementById('monthlyTrendChart');
        if (ctxTrend) {
            if (trendChart) trendChart.destroy();
            trendChart = new Chart(ctxTrend.getContext('2d'), {
                type: 'bar',
                data: {
                    labels: trendMonths,
                    datasets: [
                        { label: 'Revenue (£)', data: revenues, backgroundColor: '#36a2eb' },
                        { label: 'Profit (£)', data: profits, backgroundColor: '#4bc0c0' }
                    ]
                },
                options: {
                    responsive: true,
                    maintainAspectRatio: false,
                    plugins: {
                        title: { display: true, text: 'Monthly Performance Trends', color: '#fff' },
                        legend: { labels: { color: '#ccc' } }
                    },
                    scales: {
                        x: { ticks: { color: '#ccc' }, grid: { color: '#333' } },
                        y: { ticks: { color: '#ccc' }, grid: { color: '#333' } }
                    }
                }
            });
        }

        // Category Profit Donut Chart
        const catLabels = Object.keys(data.charts.category_profit);
        const catProfits = catLabels.map(c => data.charts.category_profit[c]);
        
        // Cash Flow Chart
        const flowMonths = Object.keys(data.charts.cash_flow).sort();
        const cashIn = flowMonths.map(m => data.charts.cash_flow[m].in);
        const cashOut = flowMonths.map(m => data.charts.cash_flow[m].out);

        const ctxFlow = document.getElementById('cashFlowChart');
        if (ctxFlow) {
            if (cashFlowChart) cashFlowChart.destroy();
            cashFlowChart = new Chart(ctxFlow.getContext('2d'), {
                type: 'bar',
                data: {
                    labels: flowMonths,
                    datasets: [
                        { label: 'Cash In (£)', data: cashIn, backgroundColor: '#2ecc71' },
                        { label: 'Cash Out (£)', data: cashOut, backgroundColor: '#e74c3c' }
                    ]
                },
                options: {
                    responsive: true,
                    maintainAspectRatio: false,
                    plugins: {
                        title: { display: true, text: 'Cash Flow by Month', color: '#fff' },
                        legend: { labels: { color: '#ccc' } }
                    },
                    scales: {
                        x: { ticks: { color: '#ccc' }, grid: { color: '#333' } },
                        y: { ticks: { color: '#ccc' }, grid: { color: '#333' } }
                    }
                }
            });
        }

        const ctxCat = document.getElementById('categoryProfitChart');
        if (ctxCat) {
            if (categoryChart) categoryChart.destroy();
            categoryChart = new Chart(ctxCat.getContext('2d'), {
                type: 'doughnut',
                data: {
                    labels: catLabels,
                    datasets: [{
                        data: catProfits,
                        backgroundColor: ['#ff6384', '#36a2eb', '#ffce56', '#4bc0c0', '#9966ff', '#ff9f40', '#2ecc71', '#8d6e63']
                    }]
                },
                options: {
                    responsive: true,
                    maintainAspectRatio: false,
                    plugins: {
                        title: { display: true, text: 'Profit by Category', color: '#fff' },
                        legend: { labels: { color: '#ccc' } }
                    }
                }
            });
        }

    } catch (err) {
        console.error('Failed to load financial dashboard:', err);
    }
}

function setupFreeCashEditing() {
  const el = document.getElementById('kpi-free-cash');
  if (!el) return;

  el.addEventListener('click', () => {
    if (el.querySelector('input')) return;

    const currentText = el.textContent.replace(/[£,]/g, '').trim();
    const currentVal = parseFloat(currentText) || 0;

    const input = document.createElement('input');
    input.type = 'number';
    input.step = '0.01';
    input.value = currentVal;
    input.style.cssText = 'width:100%; font-size:1.15rem; font-family:inherit; background:#12151a; color:#fff; border:1px solid #444; border-radius:4px; padding:2px 4px;';

    el.textContent = '';
    el.appendChild(input);
    input.focus();
    input.select();

    let committed = false;

    const commit = async () => {
      if (committed) return;
      committed = true;
      const newVal = parseFloat(input.value);
      if (isNaN(newVal)) {
        await fetchFinancials();
        return;
      }
      try {
        const res = await fetch('/api/cash/adjust', {
          method: 'POST',
          headers: {'Content-Type': 'application/json'},
          body: JSON.stringify({ new_balance: newVal, note: 'Manual edit via dashboard' })
        });
        if (!res.ok) throw new Error('Save failed');
        await fetchFinancials();
      } catch (err) {
        console.error('Failed to update free cash:', err);
        alert('Could not save the new free cash value.');
        await fetchFinancials();
      }
    };

    input.addEventListener('blur', commit);
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); input.blur(); }
      if (e.key === 'Escape') { committed = true; fetchFinancials(); }
    });
  });
}

