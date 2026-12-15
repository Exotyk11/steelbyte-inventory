'use client';
// Toast container, export/backup modal and undo bar.
// Markup split from the former public/index.html; ids/classes preserved for the JS modules in public/static/js/.
import React from 'react';

export default function Overlays() {
  return (
    <>
      <div id="toastContainer"></div>


      <div id="backupModal" className="backup-modal">
        <div className="backup-content">
          <h3>Export Data</h3>
          <p>Choose a format to export your database</p>
          <div className="backup-actions" style={{display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '12px'} as React.CSSProperties}>
            <button onClick={() => { (window as any).exportData('excel'); }} className="action-btn" style={{borderTop: '3px solid #4CAF50', background: '#1a2e1a'} as React.CSSProperties}>
              📊 Excel (.xlsx)
            </button>
            <button onClick={() => { (window as any).exportData('text'); }} className="action-btn" style={{borderTop: '3px solid #2196F3', background: '#1a242f'} as React.CSSProperties}>
              📝 Notepad (.csv)
            </button>
            <button onClick={() => { (window as any).exportData('db'); }} className="action-btn" style={{borderTop: '3px solid #FF9800', background: '#2f261a'} as React.CSSProperties}>
              💾 Database (.db)
            </button>
          </div>
          <div style={{marginTop: '16px', display: 'flex', gap: '8px', justifyContent: 'flex-end'} as React.CSSProperties}>
            <button onClick={() => { (window as any).closeBackupModal(); }} style={{background: '#333', border: 'none', color: '#fff', padding: '8px 16px', borderRadius: '4px', cursor: 'pointer'} as React.CSSProperties}>Close</button>
          </div>
        </div>
      </div>


      <div id="undoBar" className="undo-bar">
        <span id="undoMessage">Item deleted</span>
        <button id="undoActionBtn" onClick={() => { (window as any).undoLastAction(); }} style={{background: 'var(--amber)', border: 'none', color: '#000', padding: '6px 12px', borderRadius: '4px', cursor: 'pointer', fontWeight: '600'} as React.CSSProperties}>Undo</button>
        <button onClick={() => { (window as any).closeUndoBar(); }} style={{background: 'transparent', border: '1px solid #666', color: '#aaa', padding: '6px 12px', borderRadius: '4px', cursor: 'pointer', marginLeft: '8px'} as React.CSSProperties}>Dismiss</button>
      </div>
    </>
  );
}
