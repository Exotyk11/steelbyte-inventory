'use client';
// Brand header, export/backup/delete actions and view switcher.
// Markup split from the former public/index.html; ids/classes preserved for the JS modules in public/static/js/.
import React from 'react';

export default function Header() {
  return (
    <>
      <div className="head">
          <div>
            <p className="brand-eyebrow">PC parts reselling ledger</p>
            <a href="/" style={{textDecoration: 'none', display: 'block'} as React.CSSProperties}>
              <img src="/static/main.svg" alt="SteelByte" className="brand-logo" style={{marginTop: '-5px'} as React.CSSProperties} />
            </a>
          </div>
          <div style={{display: 'flex', gap: '8px'} as React.CSSProperties}>
            <button onClick={() => { (window as any).openBackupModal(); }} style={{background: '#333', border: '1px solid #4CAF50', color: '#4CAF50', padding: '8px 16px', borderRadius: '6px', cursor: 'pointer', fontSize: '0.85rem'} as React.CSSProperties}>
              📤 Export
            </button>
            <button onClick={() => { (window as any).openBackupModal(); }} style={{background: '#333', border: '1px solid #555', color: '#fff', padding: '8px 16px', borderRadius: '6px', cursor: 'pointer', fontSize: '0.85rem'} as React.CSSProperties}>
              💾 Backup
            </button>
            <button onClick={() => { (window as any).bulkDeleteSelected(); }} style={{background: '#222', border: '1px solid #e74c3c', color: '#e74c3c', padding: '8px 16px', borderRadius: '6px', cursor: 'pointer', fontSize: '0.85rem'} as React.CSSProperties}>
              🗑️ Delete Selected
            </button>
          </div>
        </div>

  
        <div className="view-switch" id="viewSwitch">
          <button className="active" data-view="inventory">📦 Inventory</button>
          <button data-view="expenses">💸 Expenses</button>
          <button data-view="calculator">🧮 Calculator</button>
          <button data-view="insights">📈 Insights</button>
        </div>
    </>
  );
}
