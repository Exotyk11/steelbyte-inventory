// Tab/view switching.
// Split from the former monolith; globals and load order preserved.
// Why: Keeps the two feature areas visually and functionally separate,
//      without needing separate pages/routes.
// How: Swaps display:none on the two wrapper divs based on which
//      view-switch button was clicked; loads expense data on first
//      switch to that tab so it's never stale on load.
function setupViewSwitch(){
  const buttons = document.querySelectorAll('#viewSwitch button');
  buttons.forEach(btn => {
    btn.addEventListener('click', () => {
      buttons.forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      const view = btn.dataset.view;
      document.getElementById('inventory-view').style.display = view === 'inventory' ? '' : 'none';
      document.getElementById('expenses-view').style.display = view === 'expenses' ? '' : 'none';
      document.getElementById('calculator-view').style.display = view === 'calculator' ? '' : 'none';
      document.getElementById('insights-view').style.display = view === 'insights' ? '' : 'none';
      if (view === 'expenses') loadExpenses();
      if (view === 'insights') loadInsights();
    });
  });
}

