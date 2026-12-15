// Root layout: fonts, split CSS (base first, then overrides - original cascade order)
// and split JS modules (original load order; globals shared between classic scripts).
import React from 'react';
import './styles/base/tokens-layout.css';
import './styles/base/kpi-nav.css';
import './styles/base/filters-tables.css';
import './styles/base/forms-charts.css';
import './styles/base/expenses-insights-toast.css';
import './styles/base/modals-warnings.css';
import './styles/base/responsive-utilities.css';
import './styles/overrides/layout-kpi-forms.css';
import './styles/overrides/toolbar-tables.css';
import './styles/overrides/calculator-responsive.css';
import './styles/overrides/accessibility.css';

export const metadata = {
  title: 'SteelByte | Inventory & Business Tracker',
  description: 'SteelByte inventory, cash flow, expenses and resale performance tracker.',
};

// Load order matters: later modules may override earlier duplicate functions,
// exactly as in the former app.js + inline script.
const SCRIPTS = [
  'https://cdn.jsdelivr.net/npm/chart.js',
  'https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js',
  '/static/js/core.js',
  '/static/js/inventory.js',
  '/static/js/inventory-rows.js',
  '/static/js/actions.js',
  '/static/js/start.js',
  '/static/js/view-switch.js',
  '/static/js/expenses.js',
  '/static/js/calculator.js',
  '/static/js/insights-matching.js',
  '/static/js/insights.js',
  '/static/js/expense-form.js',
  '/static/js/item-form.js',
  '/static/js/financials.js',
  '/static/js/save-all.js',
  '/static/js/bootstrap.js',
];

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          href="https://fonts.googleapis.com/css2?family=Space+Grotesk:wght@500;600;700&family=IBM+Plex+Sans:wght@400;500;600&family=IBM+Plex+Mono:wght@400;500;600&display=swap"
          rel="stylesheet"
        />
        {SCRIPTS.map((src) => (
          // Plain classic scripts: execute in order before DOMContentLoaded,
          // preserving the former app.js + inline-script global behaviour.
          <script key={src} src={src} />
        ))}
      </head>
      <body>{children}</body>
    </html>
  );
}
