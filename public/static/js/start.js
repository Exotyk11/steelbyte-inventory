// App start: load fee rules, listeners, items.
// Split from the former monolith; globals and load order preserved.
async function startApp(){
  // Fee rules must be loaded before the first render, or fee/profit/ROI
  // cells will briefly show blank because FEE_RULES is null.
  await loadFeeRules();
  initEventListeners();
  loadItems();
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', startApp);
} else {
  startApp();
}

