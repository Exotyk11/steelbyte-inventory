# SteelByte Inventory (Next.js)
Migrated from Flask 15 Dec 2026. Same SQLite ledger.db, same UI, same /api routes.
Run: npm install && DB_PATH=/path/ledger.db npm run build && npm start (port 5000)
Docker: DB_PATH=/data/ledger.db, mount host app dir to /data so ledger + WAL persist.
Legacy Flask app.py/templates/static kept in repo for rollback.
