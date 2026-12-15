// DOMContentLoaded bootstrap for financials/views/forms/calculator/insights.
// Split from the former monolith; globals and load order preserved.
<script>
document.addEventListener('DOMContentLoaded', () => {
    fetchFinancials();
    setupFreeCashEditing();
    setupViewSwitch();
    setupExpenseForm();
    setupItemForm();
    setupCalculator();
    setupInsightsFilters();
    setupInsightsSorting();
    loadInsights();
});

// What: Toggles between the Inventory view and the new Expenses view.
