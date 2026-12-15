# SteelByte Inventory (Next.js)
Migrated from Flask 15 Dec 2026. Same SQLite ledger.db, same UI, same /api routes.
Run: npm install && DB_PATH=/path/ledger.db npm run build && npm start (port 5000)
Docker: DB_PATH=/data/ledger.db, mount host app dir to /data so ledger + WAL persist.
Legacy Flask app.py/templates/static kept in repo for rollback.

## File structure (refactored 15 Dec 2026)
- `app/page.tsx` - home page, assembles the views below
- `app/components/layout/` - Header, Overlays (toast/export modal/undo)
- `app/components/inventory/` - InventoryView, KpiAndCharts, SearchFilters, ItemForm, InventoryTable
- `app/components/expenses/` - ExpensesView, ExpensesSummary, ExpenseFiltersFormTable
- `app/components/calculator/` - CalculatorView
- `app/components/insights/` - InsightsView
- `app/styles/base/` - former style.css split by feature; `app/styles/overrides/` - former inline <style> split by feature (import order in app/layout.tsx preserves the original cascade)
- `public/static/js/` - behaviour split by feature (core, inventory, inventory-rows, actions, start, view-switch, expenses, calculator, insights-matching, insights, expense-form, item-form, financials, save-all, bootstrap); classic scripts loaded in that order from app/layout.tsx, globals shared as before
- `app/api/[...path]/route.ts`, `lib/core.ts` - API + SQLite/fee logic (unchanged)
