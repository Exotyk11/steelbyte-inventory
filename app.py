import json
import io
import os
import re
import sqlite3
import time
from collections import defaultdict
from datetime import date, datetime
import pandas as pd
from flask import Flask, jsonify, render_template, request, Response, send_file
from openpyxl import Workbook

app = Flask(__name__)
DB_PATH = os.path.join(os.path.dirname(__file__), 'ledger.db')

def get_db():
    conn = sqlite3.connect(DB_PATH, timeout=30)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA journal_mode=WAL")
    conn.execute("PRAGMA foreign_keys=ON")
    conn.execute("PRAGMA busy_timeout=30000")
    return conn

def init_db():
    conn = get_db()
    conn.execute('''
        CREATE TABLE IF NOT EXISTS items (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT NOT NULL,
            category TEXT DEFAULT 'Other',
            cost REAL,
            list_price REAL,
            bought_date TEXT,
            list_date TEXT,
            sale_date TEXT,
            notes TEXT,
            updated_at INTEGER
        )
    ''')
    conn.execute('''
        CREATE TABLE IF NOT EXISTS cash_ledger (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            entry_type TEXT NOT NULL,
            amount REAL NOT NULL,
            item_id INTEGER,
            note TEXT,
            created_at INTEGER
        )
    ''')
    conn.execute('''
        CREATE TABLE IF NOT EXISTS expenses (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT NOT NULL,
            cost REAL NOT NULL,
            purchase_date TEXT,
            expense_type TEXT NOT NULL DEFAULT 'business',
            note TEXT,
            created_at INTEGER
        )
    ''')
    conn.execute('''
        CREATE TABLE IF NOT EXISTS price_alerts (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            item_id INTEGER NOT NULL,
            target_price REAL NOT NULL,
            alert_type TEXT NOT NULL DEFAULT 'sell',
            created_at INTEGER,
            FOREIGN KEY (item_id) REFERENCES items(id)
        )
    ''')
    try:
        conn.execute('ALTER TABLE cash_ledger ADD COLUMN expense_id INTEGER')
    except Exception:
        pass
    try:
        conn.execute('ALTER TABLE expenses ADD COLUMN source TEXT')
    except Exception:
        pass
    try:
        conn.execute("ALTER TABLE items ADD COLUMN category TEXT DEFAULT 'Other'")
    except sqlite3.OperationalError:
        pass
    try:
        conn.execute("ALTER TABLE items ADD COLUMN notes TEXT")
    except sqlite3.OperationalError:
        pass
    for q in ["CREATE INDEX IF NOT EXISTS idx_items_sale_date ON items(sale_date)","CREATE INDEX IF NOT EXISTS idx_items_category ON items(category)","CREATE INDEX IF NOT EXISTS idx_cash_item ON cash_ledger(item_id)","CREATE INDEX IF NOT EXISTS idx_expenses_date ON expenses(purchase_date)"]:
        conn.execute(q)
    conn.commit()
    conn.close()
    
# Cache for fee_rules.json so we don't re-read the file on every request.
# Loaded once, lazily, on first use.
_FEE_RULES = None

def load_fee_rules():
    """
    What: Loads the fee tier config from static/fee_rules.json.
    Why: The fee structure (rates, thresholds) is shared between the backend
         and frontend (app.js), so it lives in one JSON file instead of being
         hardcoded separately in Python and JavaScript. Update the JSON file
         to change fee rules — never hardcode rates here.
    How: Reads once and caches in memory for the life of the process.
    Careful: If you add marketplace-specific fee sets later (e.g. eBay vs
         Vinted), this is the function to extend — e.g. accept a marketplace
         param and load a different JSON key/file.
    """
    global _FEE_RULES
    if _FEE_RULES is None:
        path = os.path.join(os.path.dirname(__file__), 'static', 'fee_rules.json')
        with open(path) as f:
            _FEE_RULES = json.load(f)
    return _FEE_RULES
    
def _fee_segments():
    """
    What: Builds the fee structure as a set of straight-line segments,
          expressed in terms of the FINAL (buyer-paid) price rather
          than the base price.
    Why: To recover the base price a seller receives from the final
         sold-for price, we need to know which tier band the final
         price falls into, and each tier is a straight line in both
         base-price and final-price terms.
    How: Walks fee_rules.json's tiers once, tracking cumulative fee
         and the corresponding final-price boundary at each threshold.
    """
    rules = load_fee_rules()
    base_fee = rules['base_fee']
    segments = []
    prev_threshold = 0.0
    cumulative_fee = base_fee
    for tier in rules['tiers']:
        raw_threshold = tier['threshold']
        threshold = float('inf') if raw_threshold == 'Infinity' else float(raw_threshold)
        rate = tier['rate']
        final_start = prev_threshold + cumulative_fee
        if threshold != float('inf'):
            fee_at_threshold = cumulative_fee + rate * (threshold - prev_threshold)
            final_end = threshold + fee_at_threshold
        else:
            fee_at_threshold = None
            final_end = float('inf')
        segments.append({
            'base_start': prev_threshold, 'rate': rate,
            'final_end': final_end, 'cum_fee_at_start': cumulative_fee
        })
        if threshold != float('inf'):
            cumulative_fee = fee_at_threshold
        prev_threshold = threshold
    return segments


def solve_base_price(final_price):
    """
    What: Given the final "sold for" price the buyer paid (which
          already includes eBay's buyer protection fee), works
          backward to the base price the seller set — which is the
          full amount the seller actually receives.
    Why: Since July 2025, eBay adds its buyer protection fee ON TOP
         of the seller's price and charges it to the buyer. The
         seller keeps their full base price; nothing is deducted.
         The app's "Listing" field stores the final sold-for figure,
         so this reverses the fee math to find what's actually kept.
    How: Finds which tier segment the final price falls into, then
         inverts that segment's linear equation directly.
         Mirrors solveBasePrice() in app.js — keep both in sync.
    """
    if final_price is None or final_price <= 0:
        return 0.0
    F = float(final_price)
    for seg in _fee_segments():
        if F <= seg['final_end']:
            base = (F - (seg['cum_fee_at_start'] - seg['rate'] * seg['base_start'])) / (1 + seg['rate'])
            return round(base, 2)
    return round(F, 2)  # unreachable in practice — final_end is always inf on the last segment


def calc_fee(price):
    """
    What: Calculates the marketplace fee for a given listing price.
    Why: Used to derive sale revenue and profit throughout the app.
    How: Applies the tiered rate structure from fee_rules.json. Mirrors
         the JS version in app.js's calcFee(). If you change the
         tier-walking logic here, mirror the change there.
    Careful: fee_rules.json's last tier uses "Infinity" as a string
         (JSON has no native infinity value) to mean "no cap" — this
         function converts it to Python's float('inf') before comparing.
    """
    if price is None or price < 0:
        return 0.0
    rules = load_fee_rules()
    p = float(price)
    fee = rules['base_fee']
    prev_threshold = 0.0
    for tier in rules['tiers']:
        raw_threshold = tier['threshold']
        threshold = float('inf') if raw_threshold == 'Infinity' else float(raw_threshold)
        rate = tier['rate']
        upper = min(p, threshold)
        if upper > prev_threshold:
            fee += rate * (upper - prev_threshold)
        prev_threshold = threshold
        if p <= threshold:
            break
    return round(fee, 2)

def calc_status(bought_date, list_date, sale_date):
    if bought_date and list_date and sale_date:
        return 'SOLD'
    if bought_date and list_date:
        return 'LISTED'
    if bought_date:
        return 'ARRIVING'
    return 'PLANNED'
    
def record_cash_events(conn, item_id, before, after):
    """
    What: Compares an item's state before and after a save, and writes any
          resulting cash_ledger entries.
    Why: This is the single place that decides "did this edit move cash?"
         for purchases, sales, cost corrections, and reversals — keeping
         that logic out of every route so it can't be implemented
         differently (and inconsistently) in create/update/delete/import.
    How: `before` is a dict of the item's prior state (or None if this is
         a brand-new item). `after` is the state being saved. It compares
         bought_date/cost/sale_date/list_price between the two and inserts
         the matching ledger row(s).
    Careful: Only fires on *transitions* (e.g. bought_date going from empty
         to set), not on every save — so re-saving an unchanged item never
         double-counts. Once an item is SOLD, further edits to it never
         touch cash — the sale entry is treated as final. If you need to
         change that behaviour, this is the function to extend, not the
         individual routes.
    """
    now = int(time.time() * 1000)
    before = before or {}
    was_purchased = bool(before.get('bought_date'))
    was_sold = bool(before.get('sale_date'))
    is_purchased = bool(after.get('bought_date'))
    is_sold = bool(after.get('sale_date'))
    name = after.get('name') or before.get('name') or 'item'

    # New purchase: item just received a bought_date for the first time.
    if not was_purchased and is_purchased:
        cost = after.get('cost') or 0.0
        conn.execute(
            "INSERT INTO cash_ledger (entry_type, amount, item_id, note, created_at) VALUES (?,?,?,?,?)",
            ('purchase', -cost, item_id, f'Purchased: {name}', now)
        )

    # Purchase undone: bought_date cleared before the item was ever sold.
    elif was_purchased and not is_purchased and not was_sold:
        cost = before.get('cost') or 0.0
        conn.execute(
            "INSERT INTO cash_ledger (entry_type, amount, item_id, note, created_at) VALUES (?,?,?,?,?)",
            ('purchase_reversal', cost, item_id, f'Unmarked as bought: {name}', now)
        )

    # Cost corrected on an item that's bought but not yet sold.
    elif was_purchased and is_purchased and not was_sold and not is_sold:
        old_cost = before.get('cost') or 0.0
        new_cost = after.get('cost') or 0.0
        if old_cost != new_cost:
            delta = old_cost - new_cost  # cost increased -> delta negative -> more cash out
            conn.execute(
                "INSERT INTO cash_ledger (entry_type, amount, item_id, note, created_at) VALUES (?,?,?,?,?)",
                ('cost_adjustment', delta, item_id, f'Cost corrected: {name}', now)
            )

    # New sale: item just received a sale_date for the first time.
    if not was_sold and is_sold:
        list_price = after.get('list_price') or 0.0
        sale_rev = solve_base_price(list_price) if list_price else 0.0
        profit = round(sale_rev - (after.get('cost') or 0.0), 2)
        conn.execute(
            "INSERT INTO cash_ledger (entry_type, amount, item_id, note, created_at) VALUES (?,?,?,?,?)",
            ('sale', sale_rev, item_id, f'Sold: {name} (profit {profit:+.2f})', now)
        )
        

def days_between(a, b):
    if not a or not b:
        return None
    try:
        d1 = date.fromisoformat(a)
        d2 = date.fromisoformat(b)
        return (d2 - d1).days
    except ValueError:
        return None

def enrich(row):
    d = dict(row)
    cost = d.get('cost') or 0.0
    list_price = d.get('list_price') or 0.0

    base_price = solve_base_price(list_price) if list_price else 0.0
    fee = round(list_price - base_price, 2) if list_price else 0.0
    sale_rev = base_price if list_price else None

    profit = None
    roi = None
    if sale_rev is not None and d.get('cost') is not None:
        profit = round(sale_rev - cost, 2)
        if cost > 0:
            roi = round((profit / cost) * 100, 2)

    status = calc_status(d.get('bought_date'), d.get('list_date'), d.get('sale_date'))
    today = date.today().isoformat()
    if status == 'SOLD':
        days = days_between(d.get('bought_date'), d.get('sale_date'))
    elif status == 'LISTED':
        days = days_between(d.get('list_date'), today)
    elif status == 'ARRIVING':
        days = days_between(d.get('bought_date'), today)
    else:
        days = None

    d['fee'] = fee
    d['sale_rev'] = sale_rev
    d['profit'] = profit
    d['roi'] = roi
    d['status'] = status
    d['days'] = days
    return d
    
@app.route('/api/cash/balance', methods=['GET'])
def get_cash_balance():
    conn = get_db()
    row = conn.execute('SELECT COALESCE(SUM(amount), 0) as total FROM cash_ledger').fetchone()
    conn.close()
    return jsonify({'free_cash': round(row['total'], 2)})

@app.route('/api/cash/adjust', methods=['POST'])
def adjust_cash():
    """
    What: Lets the user manually set free cash to a new value (e.g. after
          spending some on themselves, or to enter an opening balance).
    Why: Free cash isn't only affected by purchases/sales — the business
         owner needs to reconcile it against reality sometimes.
    How: Takes the new *total* balance, computes the delta against the
         current ledger sum, and inserts one manual_adjustment entry for
         that delta. It never edits or deletes prior entries.
    """
    data = request.get_json() or {}
    if 'new_balance' not in data:
        return jsonify({'error': 'new_balance is required'}), 400
    try:
        new_balance = float(data['new_balance'])
    except (TypeError, ValueError):
        return jsonify({'error': 'new_balance must be a number'}), 400

    conn = get_db()
    row = conn.execute('SELECT COALESCE(SUM(amount), 0) as total FROM cash_ledger').fetchone()
    current_balance = row['total']
    delta = round(new_balance - current_balance, 2)

    if delta != 0:
        conn.execute(
            "INSERT INTO cash_ledger (entry_type, amount, item_id, note, created_at) VALUES (?,?,?,?,?)",
            ('manual_adjustment', delta, None, data.get('note') or 'Manual balance adjustment', int(time.time() * 1000))
        )
        conn.commit()

    row = conn.execute('SELECT COALESCE(SUM(amount), 0) as total FROM cash_ledger').fetchone()
    conn.close()
    return jsonify({'free_cash': round(row['total'], 2)})
    
@app.route('/api/admin/fix_historical_fees', methods=['POST'])
def fix_historical_fees():
    """
    What: One-time correction for sales recorded before the fee
          formula fix — adds a 'sale_correction' ledger entry for
          each affected item so free cash reflects the correct
          amount actually received.
    Why: The old formula deducted a flat fee from list_price; the
         correct formula recovers the base price the seller kept.
         Old cash_ledger 'sale' rows are wrong by that difference.
    How: For every SOLD item, finds its original 'sale' ledger entry,
         recalculates what it should have been, and inserts one
         correction entry for the delta. Never edits/deletes old rows.
    Careful: Idempotent — skips items that already have a
         'sale_correction' entry, so it's safe to call more than once.
    """
    conn = get_db()
    items = conn.execute("SELECT * FROM items WHERE sale_date IS NOT NULL").fetchall()
    corrections_made = 0

    for row in items:
        item = dict(row)
        already_fixed = conn.execute(
            "SELECT 1 FROM cash_ledger WHERE item_id=? AND entry_type='sale_correction'",
            (item['id'],)
        ).fetchone()
        if already_fixed:
            continue

        original_sale = conn.execute(
            "SELECT * FROM cash_ledger WHERE item_id=? AND entry_type='sale' ORDER BY id LIMIT 1",
            (item['id'],)
        ).fetchone()
        if not original_sale:
            continue

        list_price = item.get('list_price') or 0.0
        correct_sale_rev = solve_base_price(list_price) if list_price else 0.0
        old_amount = original_sale['amount']
        delta = round(correct_sale_rev - old_amount, 2)

        if delta != 0:
            conn.execute(
                "INSERT INTO cash_ledger (entry_type, amount, item_id, note, created_at) VALUES (?,?,?,?,?)",
                ('sale_correction', delta, item['id'],
                 f'Fee formula correction: {item.get("name","")}', int(time.time() * 1000))
            )
            corrections_made += 1

    conn.commit()
    balance_row = conn.execute('SELECT COALESCE(SUM(amount),0) as total FROM cash_ledger').fetchone()
    conn.close()
    return jsonify({'corrections_made': corrections_made, 'new_free_cash': round(balance_row['total'], 2)})
    
@app.route('/api/expenses', methods=['GET'])
def get_expenses():
    conn = get_db()
    rows = conn.execute('SELECT * FROM expenses ORDER BY purchase_date DESC, id DESC').fetchall()
    conn.close()
    return jsonify([dict(r) for r in rows])


@app.route('/api/expenses', methods=['POST'])
def create_expense():
    data = request.get_json() or {}
    name = (data.get('name') or '').strip()
    if not name:
        return jsonify({'error': 'name is required'}), 400
    try:
        cost = float(data.get('cost'))
    except (TypeError, ValueError):
        return jsonify({'error': 'cost must be a number'}), 400
    expense_type = data.get('expense_type') if data.get('expense_type') in ('business', 'personal') else 'business'
    purchase_date = data.get('purchase_date')
    note = data.get('note')
    source = (data.get('source') or '').strip() or None
    now = int(time.time() * 1000)

    conn = get_db()
    cur = conn.execute(
        'INSERT INTO expenses (name, cost, purchase_date, expense_type, note, source, created_at) VALUES (?,?,?,?,?,?,?)',
        (name, cost, purchase_date, expense_type, note, source, now)
    )
    expense_id = cur.lastrowid
    conn.execute(
        "INSERT INTO cash_ledger (entry_type, amount, item_id, expense_id, note, created_at) VALUES (?,?,?,?,?,?)",
        ('expense', -cost, None, expense_id, f'{expense_type.capitalize()} expense: {name}', now)
    )
    conn.commit()
    row = conn.execute('SELECT * FROM expenses WHERE id=?', (expense_id,)).fetchone()
    conn.close()
    return jsonify(dict(row)), 201


@app.route('/api/expenses/<int:expense_id>', methods=['PATCH'])
def patch_expense(expense_id):
    data = request.get_json() or {}
    conn = get_db()
    row = conn.execute('SELECT * FROM expenses WHERE id=?', (expense_id,)).fetchone()
    if not row:
        conn.close()
        return jsonify({'error': 'not found'}), 404
    before = dict(row)
    current = dict(row)
    for field in ['name', 'cost', 'purchase_date', 'expense_type', 'note', 'source']:
        if field in data:
            current[field] = data[field]

    conn.execute(
        'UPDATE expenses SET name=?, cost=?, purchase_date=?, expense_type=?, note=?, source=? WHERE id=?',
        (current['name'], current['cost'], current['purchase_date'], current['expense_type'], current['note'], current['source'], expense_id)
    )

    old_cost = before.get('cost') or 0.0
    new_cost = current.get('cost') or 0.0
    if old_cost != new_cost:
        delta = old_cost - new_cost  # cost increased -> delta negative -> more cash out
        conn.execute(
            "INSERT INTO cash_ledger (entry_type, amount, item_id, expense_id, note, created_at) VALUES (?,?,?,?,?,?)",
            ('expense_adjustment', delta, None, expense_id, f'Expense cost corrected: {current["name"]}', int(time.time() * 1000))
        )

    conn.commit()
    row = conn.execute('SELECT * FROM expenses WHERE id=?', (expense_id,)).fetchone()
    conn.close()
    return jsonify(dict(row))


@app.route('/api/expenses/<int:expense_id>', methods=['DELETE'])
def delete_expense(expense_id):
    conn = get_db()
    row = conn.execute('SELECT * FROM expenses WHERE id=?', (expense_id,)).fetchone()
    if row:
        item = dict(row)
        conn.execute(
            "INSERT INTO cash_ledger (entry_type, amount, item_id, expense_id, note, created_at) VALUES (?,?,?,?,?,?)",
            ('expense_reversal', item.get('cost') or 0.0, None, expense_id,
             f'Refunded (deleted expense): {item.get("name","")}', int(time.time() * 1000))
        )
    conn.execute('DELETE FROM expenses WHERE id=?', (expense_id,))
    conn.commit()
    conn.close()
    return jsonify({'ok': True})    


@app.route('/api/items/batch_save', methods=['POST'])
def batch_save_items():
    items = request.get_json()
    if not isinstance(items, list):
        return jsonify({'error': 'Expected a list of items'}), 400

    conn = get_db()
    try:
        for item in items:
            name = (item.get('name') or '').strip()
            if not name:
                continue

            item_id = item.get('id')
            category = item.get('category', 'Other')
            cost = item.get('cost')
            list_price = item.get('list_price')
            bought_date = item.get('bought_date')
            list_date = item.get('list_date')
            sale_date = item.get('sale_date')
            updated_at = int(time.time() * 1000)

            if item_id:
                before_row = conn.execute('SELECT * FROM items WHERE id=?', (item_id,)).fetchone()
                before = dict(before_row) if before_row else None
                # Update existing record
                conn.execute('''
                    UPDATE items SET name=?, category=?, cost=?, list_price=?, 
                                     bought_date=?, list_date=?, sale_date=?, updated_at=?
                    WHERE id=?
                ''', (name, category, cost, list_price, bought_date, list_date, sale_date, updated_at, item_id))
                record_cash_events(conn, item_id, before, item)
            else:
                # Insert new record (8 values = 8 placeholders)
                cur = conn.execute('''
                    INSERT INTO items (name, category, cost, list_price, bought_date, list_date, sale_date, updated_at)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                ''', (name, category, cost, list_price, bought_date, list_date, sale_date, updated_at))
                record_cash_events(conn, cur.lastrowid, None, item)

        conn.commit()
    except Exception as e:
        conn.rollback()
        conn.close()
        return jsonify({'error': str(e)}), 500

    conn.close()
    return jsonify({'status': 'success', 'message': 'All changes saved to database!'})

@app.route('/api/financials', methods=['GET'])
def get_financials():
    conn = get_db()
    rows = conn.execute('SELECT * FROM items').fetchall()
    conn.close()

    items = [enrich(r) for r in rows]

    total_revenue = 0.0
    total_profit = 0.0
    total_cost_sold = 0.0
    total_days_to_sell = 0
    sold_count = 0
    unsold_capital = 0.0

    category_profit = {}
    monthly_trend = {}

    for item in items:
        if item['status'] == 'SOLD':
            rev = item['sale_rev'] or 0.0
            prof = item['profit'] or 0.0
            cost = item['cost'] or 0.0
            days = item['days'] or 0
            cat = item.get('category') or 'Other'
            sale_date = item['sale_date']

            total_revenue += rev
            total_profit += prof
            total_cost_sold += cost
            total_days_to_sell += days
            sold_count += 1

            category_profit[cat] = category_profit.get(cat, 0.0) + prof

            if sale_date:
                month_key = sale_date[:7]
                if month_key not in monthly_trend:
                    monthly_trend[month_key] = {'revenue': 0.0, 'profit': 0.0}

                monthly_trend[month_key]['revenue'] += rev
                monthly_trend[month_key]['profit'] += prof

        elif item['status'] in ['LISTED', 'ARRIVING']:
            # Careful: PLANNED items are deliberately excluded here — they
            # have no bought_date, so record_cash_events() never took cash
            # out of the ledger for them. Counting their cost as "tied up
            # capital" would double-count money that's still sitting in
            # Free Cash and hasn't actually been spent yet.
            unsold_capital += (item['cost'] or 0.0)

    margin = round((total_profit / total_revenue * 100), 2) if total_revenue > 0 else 0.0
    avg_roi = round((total_profit / total_cost_sold * 100), 2) if total_cost_sold > 0 else 0.0
    avg_days = round((total_days_to_sell / sold_count), 1) if sold_count > 0 else 0.0
    
    conn2 = get_db()
    cash_row = conn2.execute('SELECT COALESCE(SUM(amount), 0) as total FROM cash_ledger').fetchone()
    conn2.close()
    free_cash = round(cash_row['total'], 2)
    inventory_cost = round(unsold_capital, 2)
    total_assets = round(free_cash + inventory_cost, 2)
    cash_utilisation = round((inventory_cost / total_assets * 100), 2) if total_assets > 0 else 0.0
    
    conn3 = get_db()
    exp_rows = conn3.execute(
        "SELECT expense_type, COALESCE(SUM(cost),0) as total FROM expenses GROUP BY expense_type"
    ).fetchall()
    all_expenses_list = conn3.execute('SELECT id, name, expense_type, source, cost, purchase_date, note FROM expenses').fetchall()
    total_business_expenses = 0.0
    total_personal_expenses = 0.0
    for r in exp_rows:
        if r['expense_type'] == 'business':
            total_business_expenses = round(r['total'], 2)
        elif r['expense_type'] == 'personal':
            total_personal_expenses = round(r['total'], 2)
    total_expenses = round(total_business_expenses + total_personal_expenses, 2)
    
    expenses_data = []
    for e in all_expenses_list:
        expenses_data.append({
            'id': e['id'],
            'name': e['name'],
            'expense_type': e['expense_type'],
            'source': e['source'],
            'cost': e['cost'],
            'purchase_date': e['purchase_date'],
            'note': e['note']
        })
    
    # Expense monthly trend - compute from all_expenses_list before closing conn3
    expense_monthly_trend = {}
    for e in all_expenses_list:
        purchase_date = e['purchase_date']
        if not purchase_date:
            continue
        month_key = purchase_date[:7]  # YYYY-MM
        if month_key not in expense_monthly_trend:
            expense_monthly_trend[month_key] = 0.0
        expense_monthly_trend[month_key] += e['cost'] or 0.0
    for k in expense_monthly_trend:
        expense_monthly_trend[k] = round(expense_monthly_trend[k], 2)
    
    conn3.close()
    
    # Mirrors the ticker's "if everything sold" projection in app.js
    # (renderTicker/computeAll). Computed here so the dashboard KPI cards
    # can show the same figures without a live per-keystroke recalculation —
    # if you change this formula, mirror the change in app.js's computeAll.
    conn4 = get_db()
    all_items = conn4.execute('SELECT * FROM items').fetchall()
    conn4.close()

    projected_profit = 0.0
    projected_revenue = 0.0
    projected_rois = []
    sold_count = 0
    listed_count = 0
    arriving_count = 0

    for row in all_items:
        item = dict(row)
        status = calc_status(item.get('bought_date'), item.get('list_date'), item.get('sale_date'))
        if status == 'SOLD':
            sold_count += 1
        elif status == 'LISTED':
            listed_count += 1
        elif status == 'ARRIVING':
            arriving_count += 1

        list_price = item.get('list_price') or 0
        cost = item.get('cost') or 0
        if list_price > 0 or status == 'SOLD':
            fee = calc_fee(list_price)
            sale_rev = round(list_price - fee, 2)
            profit = round(sale_rev - cost, 2)
            projected_profit += profit
            projected_revenue += sale_rev
            if cost > 0:
                projected_rois.append(round((profit / cost) * 100, 1))

    projected_profit = round(projected_profit, 2)
    projected_revenue = round(projected_revenue, 2)
    projected_roi = round(sum(projected_rois) / len(projected_rois), 1) if projected_rois else 0.0
    total_items = len(all_items)
    active_stock = listed_count + arriving_count  # LISTED + ARRIVING; excludes PLANNED and SOLD

    avg_profit_per_sale = round(total_profit / sold_count, 2) if sold_count > 0 else 0.0
    
    # Cash flow by month — reuses cash_ledger, grouped the same way as
    # monthly_trend above for visual consistency between the two charts.
    conn5 = get_db()
    ledger_rows = conn5.execute('SELECT amount, created_at FROM cash_ledger').fetchall()
    conn5.close()
    cash_flow = {}
    for r in ledger_rows:
        if not r['created_at']:
            continue
        month_key = datetime.fromtimestamp(r['created_at'] / 1000).strftime('%Y-%m')
        if month_key not in cash_flow:
            cash_flow[month_key] = {'in': 0.0, 'out': 0.0}
        if r['amount'] >= 0:
            cash_flow[month_key]['in'] += r['amount']
        else:
            cash_flow[month_key]['out'] += abs(r['amount'])
    for k in cash_flow:
        cash_flow[k]['in'] = round(cash_flow[k]['in'], 2)
        cash_flow[k]['out'] = round(cash_flow[k]['out'], 2)
    
    payload = {
        'kpis': {
            'total_revenue': round(total_revenue, 2),
            'total_profit': round(total_profit, 2),
            'overall_margin_percent': margin,
            'average_roi_percent': avg_roi,
            'average_days_to_sell': avg_days,
            'items_sold': sold_count,
            'capital_tied_up': round(unsold_capital, 2),
            'free_cash': free_cash,
            'inventory_cost': inventory_cost,
            'total_business_assets': total_assets,
            'cash_utilisation_percent': cash_utilisation,
            'roi_on_deployed_capital_percent': avg_roi,
            'total_business_expenses': total_business_expenses,
            'total_personal_expenses': total_personal_expenses,
            'total_expenses': total_expenses,
            'projected_profit': projected_profit,
            'projected_revenue': projected_revenue,
            'projected_roi': projected_roi,
            'sold_count': sold_count,
            'total_items': total_items,
            'active_stock': active_stock,
            'avg_profit_per_sale': avg_profit_per_sale,
        
        },
        'charts': {
            'category_profit': category_profit,
            'monthly_trend': monthly_trend,
            'cash_flow': cash_flow,
            'expense_monthly_trend': expense_monthly_trend,
        },
        'expenses': expenses_data,
    }

    return jsonify(payload)


def auto_detect_category(name):
    """
    What: Guesses a part category from an item name.
    Why: CSV/XLSX import previously hardcoded every imported item to
         'Other', losing categorization entirely — which also silently
         broke Insights' RAM spec-based grouping (it only activates when
         category == 'RAM'). This gives import the same categorization
         intelligence the Add Item form already has client-side.
    How: Mirrors autoDetectCategory() in app.js rule-for-rule (same
         order, same keyword/regex checks). Keep both in sync if you
         add/change a rule.
    """
    if not name:
        return 'Other'
    n = name.lower()

    if re.search(r'\b(rtx|gtx|radeon|geforce|arc)\b', n) or re.search(r'\brx\s?\d{3,4}\b', n):
        return 'GPU'

    mobo_keywords = [
        'b350', 'b450', 'b550', 'b650', 'x370', 'x470', 'x570', 'x670',
        'a320', 'a520', 'a620', 'h610', 'b660', 'b760', 'z490', 'z590', 'z690', 'z790', 'z390',
        'motherboard', 'mobo'
    ]
    if any(k in n for k in mobo_keywords):
        return 'Motherboard'

    if ('gb' in n and 'mhz' in n) or re.search(r'\b(ddr3|ddr4|ddr5|ram|memory)\b', n):
        return 'RAM'

    if re.search(r'\b(ssd|hdd|nvme|m\.2|sata|hard drive)\b', n):
        return 'Storage'

    if re.search(r'\b(ryzen|intel|amd|threadripper|xeon|cpu)\b', n) or re.search(r'\bi[3579][ -]?\d{4,5}', n):
        return 'CPU'

    if re.search(r'\b(psu|power supply)\b', n):
        return 'PSU'
    if re.search(r'\b(cooler|aio|heatsink)\b', n):
        return 'Cooler'

    return 'Other'


@app.route('/api/import', methods=['POST'])
def import_items():
    if 'file' not in request.files:
        return jsonify({'error': 'No file uploaded'}), 400

    file = request.files['file']
    filename = file.filename.lower()

    conn = None
    try:
        if filename.endswith('.csv'):
            df = pd.read_csv(file)
        elif filename.endswith(('.xlsx', '.xls')):
            df = pd.read_excel(file)
        else:
            return jsonify({'error': 'Invalid file format. Upload .csv or .xlsx'}), 400

        df.columns = [str(c).strip().lower() for c in df.columns]

        field_mapping = {
            'name': ['name', 'item', 'title', 'part', 'description'],
            'category': ['category', 'type', 'part type'],
            'cost': ['cost (£)', 'cost(£)', 'cost', 'buy price', 'purchase price', 'paid'],
            'list_price': ['listing price', 'listing price (£)', 'list_price', 'list price', 'price', 'sell price'],
            'bought_date': ['bought date', 'bought_date', 'purchase date', 'bought'],
            'list_date': ['listed date', 'list date', 'list_date', 'date listed', 'listed'],
            'sale_date': ['sold date', 'sale date', 'sale_date', 'date sold', 'sold']
        }

        col_map = {}
        for field, aliases in field_mapping.items():
            for alias in aliases:
                if alias in df.columns:
                    col_map[field] = alias
                    break

        if 'name' not in col_map:
            return jsonify({'error': 'Could not find a "Name" or "Item" column in your spreadsheet'}), 400

        conn = get_db()
        imported_count = 0

        for _, row in df.iterrows():
            name = str(row[col_map['name']]).strip() if pd.notna(row.get(col_map.get('name'))) else ''
            if not name or name.lower() == 'nan':
                continue

            def parse_num(val):
                if pd.isna(val) or val == '': return None
                try: return float(val)
                except ValueError: return None

            def parse_date(val):
                if pd.isna(val) or not val: return None
                try:
                    return pd.to_datetime(val, dayfirst=True).strftime('%Y-%m-%d')
                except Exception:
                    return None

            # Category: prefer an explicit column if the spreadsheet has one
            # and it's non-empty for this row, otherwise auto-detect from
            # the name (same logic the Add Item form uses), so imported
            # RAM etc. still gets picked up by Insights' spec-based grouping.
            category = None
            if 'category' in col_map:
                raw_cat = row.get(col_map['category'])
                if pd.notna(raw_cat) and str(raw_cat).strip():
                    category = str(raw_cat).strip()
            if not category:
                category = auto_detect_category(name)

            cost = parse_num(row.get(col_map.get('cost')))
            list_price = parse_num(row.get(col_map.get('list_price')))
            bought_date = parse_date(row.get(col_map.get('bought_date')))
            list_date = parse_date(row.get(col_map.get('list_date')))
            sale_date = parse_date(row.get(col_map.get('sale_date')))

            updated_at = int(time.time() * 1000)
            cur = conn.execute('''
                INSERT INTO items (name, category, cost, list_price, bought_date, list_date, sale_date, updated_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?)
            ''', (name, category, cost, list_price, bought_date, list_date, sale_date, updated_at))

            # Careful: previously import_items() inserted rows directly and
            # never called record_cash_events(), so bulk-imported purchase/
            # sale history had zero effect on cash_ledger — Free Cash would
            # silently omit all the money actually spent/earned on imported
            # items. Every other write path (create/patch/batch_save/delete)
            # goes through record_cash_events(); import must too, for the
            # same reason: it's the single source of truth for "did this
            # change move cash?"
            after_state = {
                'name': name, 'cost': cost, 'list_price': list_price,
                'bought_date': bought_date, 'list_date': list_date, 'sale_date': sale_date,
            }
            record_cash_events(conn, cur.lastrowid, None, after_state)

            imported_count += 1

        conn.commit()
        conn.close()

        return jsonify({'message': f'Successfully imported {imported_count} items!'}), 200

    except Exception as e:
        if conn is not None:
            try:
                conn.rollback()
            except Exception:
                pass
            conn.close()
        return jsonify({'error': str(e)}), 500

def normalize_name(name):
    """
    What: Collapses a name to a consistent key for grouping (lowercase,
          whitespace-collapsed).
    Why: Insights groups past sales by item name — "Ryzen 5 5600X" and
         "ryzen 5  5600x" should be treated as the same item.
    Careful: This is intentionally simple (no fuzzy matching). It relies
         on the user typing names consistently for the same part, which
         is the case for this catalogue.
    """
    return ' '.join((name or '').strip().lower().split())


def ram_spec_key(name):
    """
    What: Extracts total capacity (GB) and speed (MHz) from a RAM item's
          name and returns a spec-based grouping key, e.g. 'ram 32gb 3600mhz'.
    Why: Two different-brand 32GB 3600MHz kits are interchangeable for
         pricing purposes — grouping by brand/model would split what
         should be one dataset into several small, less useful ones.
    How: Looks for a "2x16GB" / "2 x 16GB" style pattern first (multiplies
         out to total capacity), then falls back to a plain "32GB" match.
         Speed is the first standalone "####MHz" match. Returns None if
         either capacity or speed can't be found, so callers can fall
         back to normal name-based grouping instead of guessing.
    Careful: Assumes the first GB figure found is the relevant one when
         no "NxM" pattern is present — true for how this catalogue names
         RAM ("32GB 3600MHz DDR4 Kit"), but revisit if naming changes.
    """
    n = (name or '').lower()
    total_gb = None

    multi_match = re.search(r'(\d+)\s*x\s*(\d+)\s*gb', n)
    if multi_match:
        total_gb = int(multi_match.group(1)) * int(multi_match.group(2))
    else:
        single_match = re.search(r'(\d+)\s*gb', n)
        if single_match:
            total_gb = int(single_match.group(1))

    mhz_match = re.search(r'(\d+)\s*mhz', n)
    mhz = int(mhz_match.group(1)) if mhz_match else None

    if total_gb and mhz:
        return f'ram {total_gb}gb {mhz}mhz'
    return None


def gpu_spec_key(name):
    """
    What: Extracts a GPU's model line (series + number + tier suffix)
          from its name, ignoring the AIB brand and marketing terms,
          e.g. 'ASUS ROG Strix RTX 5070 OC 12GB' -> 'gpu rtx 5070'.
    Why: An ASUS RTX 5070 and a Zotac RTX 5070 are the same card for
         pricing purposes — grouping by full name would split what
         should be one dataset across every board partner that made it.
    How: Regex matches series (rtx/gtx/rx/arc) + model number, allowing
         a single leading letter on the number to cover Intel Arc's
         'A770'/'B580' style naming, then an optional tier suffix
         (Ti, Super, Ti Super, XT, XTX) directly after it. Returns None
         if no series+number is found, so callers fall back to normal
         name-based grouping instead of guessing.
    Careful: Only reads the *first* matching series+number in the name —
         assumes the model designation appears once, which holds for how
         this catalogue names GPUs, but a name mentioning two different
         card models would only pick up the first.
    """
    n = (name or '').lower()
    m = re.search(r'\b(rtx|gtx|rx|arc)[\s-]?([a-z]?\d{3,5})(?:[\s-]?(ti[\s-]?super|ti|super|xt|xtx))?\b', n)
    if not m:
        return None
    series, number, suffix = m.group(1), m.group(2), m.group(3)
    key = f'gpu {series} {number}'
    if suffix:
        key += ' ' + re.sub(r'[\s-]+', ' ', suffix).strip()
    return key


def mobo_spec_key(name):
    """
    What: Extracts a motherboard's chipset code from its name, ignoring
          brand and model line, e.g. 'ASUS TUF Gaming B450-PLUS' -> 'mobo b450'.
    Why: A B450 board is a B450 board regardless of whether it's an
         ASUS, MSI, or Gigabyte model — the chipset is what determines
         compatibility and (roughly) market price, not the brand.
    How: Checks the name for any of the known AMD/Intel chipset codes
         (same list autoDetectCategory/auto_detect_category already use
         to recognise a motherboard in the first place) and returns the
         first one found.
    Careful: Returns None if no known chipset code is found (e.g. a
         motherboard name that only gives a model line, no chipset),
         so callers fall back to normal name-based grouping.
    """
    n = (name or '').lower()
    chipsets = [
        'b350', 'b450', 'b550', 'b650', 'x370', 'x470', 'x570', 'x670',
        'a320', 'a520', 'a620', 'h610', 'b660', 'b760', 'z490', 'z590', 'z690', 'z790', 'z390'
    ]
    for chip in chipsets:
        if chip in n:
            return f'mobo {chip}'
    return None


def storage_spec_key(name):
    """
    What: Extracts a storage drive's interface/type (NVMe, SATA SSD, or
          HDD) and capacity from its name, ignoring brand and model line,
          e.g. 'Samsung 970 EVO 1TB NVMe M.2 SSD' -> 'storage nvme 1000gb'.
    Why: A 1TB NVMe SSD from Samsung and a 1TB NVMe SSD from Crucial are
         the same tier of product for pricing purposes — but a 1TB NVMe
         SSD and a 1TB SATA SSD (let alone a 1TB HDD) are not, so type
         has to be part of the grouping key, not just capacity.
    How: Checks keywords in priority order — NVMe/PCIe/M.2 first, then
         HDD/RPM, then SATA or a bare 'SSD' as the SATA fallback — then
         extracts a capacity figure (GB or TB, normalized to GB).
         Returns None if either the type or the capacity can't be
         determined, so callers fall back to normal name-based grouping.
    Careful: Priority order matters — a name mentioning both 'M.2' and
         'SATA' (an M.2 SATA drive, distinct from M.2 NVMe) is classed
         as NVMe here since M.2 is checked first. Uncommon in practice;
         revisit if this catalogue starts carrying M.2 SATA drives.
    """
    n = (name or '').lower()

    if 'nvme' in n or 'pcie' in n or re.search(r'\bm\.?2\b', n):
        storage_type = 'nvme'
    elif re.search(r'\bhdd\b', n) or re.search(r'\d\s*rpm', n):
        storage_type = 'hdd'
    elif 'sata' in n or 'ssd' in n:
        storage_type = 'sata'
    else:
        return None

    cap_match = re.search(r'(\d+(?:\.\d+)?)\s*(tb|gb)', n)
    if not cap_match:
        return None
    num, unit = float(cap_match.group(1)), cap_match.group(2)
    capacity_gb = int(round(num * 1000)) if unit == 'tb' else int(round(num))

    return f'storage {storage_type} {capacity_gb}gb'


def group_key_and_label(item):
    """
    What: Returns (grouping_key, display_label_override) for an item's
          insights bucket.
    Why: Most items should group (and display) by their normalized name.
         RAM, GPU, and Motherboard are exceptions — they should group by
         spec (capacity+speed / model line / chipset) rather than brand,
         and the display label should reflect that spec rather than
         whichever brand happened to sell most recently.
    How: Dispatches on category to the matching *_spec_key() function;
         if it successfully parses a spec, builds a human-readable label
         from it. Otherwise (unrecognised category, or a name that
         couldn't be parsed) falls back to normalize_name() as the key
         with no label override, so the group's most-recently-sold
         item's own name is used for display.
    """
    category = (item.get('category') or '').strip().lower()
    name = item.get('name')

    if category == 'ram':
        spec = ram_spec_key(name)
        if spec:
            m = re.match(r'ram (\d+)gb (\d+)mhz', spec)
            gb, mhz = m.group(1), m.group(2)
            return spec, f'{gb}GB {mhz}MHz RAM'

    elif category == 'gpu':
        spec = gpu_spec_key(name)
        if spec:
            m = re.match(r'gpu (rtx|gtx|rx|arc) ([a-z]?\d{3,5})(?: (.+))?', spec)
            series, number, suffix = m.group(1), m.group(2), m.group(3)
            suffix_display = {'ti': 'Ti', 'super': 'Super', 'ti super': 'Ti Super', 'xt': 'XT', 'xtx': 'XTX'}
            number_disp = number.upper() if number[0].isalpha() else number
            label = f'{series.upper()} {number_disp}'
            if suffix:
                label += ' ' + suffix_display.get(suffix, suffix.title())
            return spec, label

    elif category == 'motherboard':
        spec = mobo_spec_key(name)
        if spec:
            chip = spec.split(' ', 1)[1]
            return spec, f'{chip.upper()} Motherboard'

    elif category == 'storage':
        spec = storage_spec_key(name)
        if spec:
            m = re.match(r'storage (nvme|sata|hdd) (\d+)gb', spec)
            storage_type, capacity_gb = m.group(1), int(m.group(2))
            capacity_disp = f'{capacity_gb // 1000}TB' if capacity_gb % 1000 == 0 and capacity_gb >= 1000 else f'{capacity_gb}GB'
            type_label = {'nvme': 'NVMe SSD', 'sata': 'SATA SSD', 'hdd': 'HDD'}[storage_type]
            return spec, f'{capacity_disp} {type_label}'

    return normalize_name(name), None


def _insight_weight(sale_date_str, today, half_life_days=180):
    """
    What: Recency weight for a single past sale, using exponential decay.
    Why: Recommendations should lean on recent sales more than old ones —
         a sale from a year ago is much less representative of today's
         market than one from last week.
    How: weight = 0.5 ** (age_in_days / half_life_days). A sale today
         has weight 1.0; a sale half_life_days ago has weight 0.5; a sale
         two half-lives ago has weight 0.25, etc.
    """
    try:
        d = date.fromisoformat(sale_date_str)
    except (TypeError, ValueError):
        return 0.0
    age_days = max((today - d).days, 0)
    return 0.5 ** (age_days / half_life_days)


@app.route('/api/insights', methods=['GET'])
def get_insights():
    """
    What: For every distinct item name that has at least one past SOLD
          record, returns a recommended buy price, recommended sell
          price, expected days-to-sell, a confidence level, and a
          simple trend indicator.
    Why: Turns historical sale data into forward-looking buying/pricing
         guidance instead of just a record of what happened.
    How: Groups SOLD items by normalize_name(). Within each group,
         computes recency-weighted averages (see _insight_weight) of:
           - sale revenue (post-fee, via solve_base_price)
           - ROI (used to derive the buy price from the sell price, so
             a price recommendation still protects historical margin)
           - days from bought_date to sale_date
         Trend compares the older half of a group's sales against the
         newer half (both by sale_date) to flag 'up'/'down'/'flat'.
    Careful: Items with zero sales history are simply absent from the
         result — there is nothing to base a recommendation on yet.
         Mirrors solve_base_price()'s fee logic; keep in sync if the
         fee model changes.
    """
    conn = get_db()
    rows = conn.execute("SELECT * FROM items WHERE sale_date IS NOT NULL").fetchall()
    conn.close()

    groups = defaultdict(list)
    label_overrides = {}
    for row in rows:
        item = dict(row)
        key, label_override = group_key_and_label(item)
        if not key:
            continue
        groups[key].append(item)
        if label_override:
            label_overrides[key] = label_override

    today = date.today()
    insights = []

    for key, group_items in groups.items():
        # Most-recently-sold record supplies the display name/category
        # (unless a label_override applies, e.g. RAM's spec-based label),
        # in case the user's casing/category tagging drifted over time.
        group_items.sort(key=lambda x: x.get('sale_date') or '', reverse=True)
        display_name = label_overrides.get(key) or group_items[0]['name']
        category = group_items[0].get('category') or 'Other'
        last_sale_date = group_items[0].get('sale_date')

        weighted_sale_sum = 0.0
        weight_total = 0.0
        weighted_roi_sum = 0.0
        weight_total_roi = 0.0
        weighted_days_sum = 0.0
        weight_total_days = 0.0
        sample_count = 0

        for item in group_items:
            sale_date_str = item.get('sale_date')
            w = _insight_weight(sale_date_str, today)
            if w <= 0:
                continue

            list_price = item.get('list_price') or 0.0
            cost = item.get('cost') or 0.0
            sale_rev = solve_base_price(list_price) if list_price else 0.0

            weighted_sale_sum += sale_rev * w
            weight_total += w
            sample_count += 1

            if cost > 0:
                roi = (sale_rev - cost) / cost
                weighted_roi_sum += roi * w
                weight_total_roi += w

            days = days_between(item.get('bought_date'), sale_date_str)
            if days is not None and days >= 0:
                weighted_days_sum += days * w
                weight_total_days += w

        if weight_total <= 0 or sample_count == 0:
            continue

        recommended_sell = round(weighted_sale_sum / weight_total, 2)
        avg_roi = (weighted_roi_sum / weight_total_roi) if weight_total_roi > 0 else None
        recommended_buy = round(recommended_sell / (1 + avg_roi), 2) if avg_roi is not None and avg_roi > -1 else None
        expected_days = round(weighted_days_sum / weight_total_days, 1) if weight_total_days > 0 else None

        if sample_count >= 5:
            confidence = 'high'
        elif sample_count >= 2:
            confidence = 'medium'
        else:
            confidence = 'low'

        trend = None
        if sample_count >= 2:
            by_date = sorted(group_items, key=lambda x: x.get('sale_date') or '')
            mid = len(by_date) // 2 or 1
            older, recent = by_date[:mid], by_date[mid:] or by_date[mid - 1:]

            def _avg_rev(lst):
                vals = [solve_base_price(x['list_price']) for x in lst if x.get('list_price')]
                return sum(vals) / len(vals) if vals else None

            older_avg, recent_avg = _avg_rev(older), _avg_rev(recent)
            if older_avg and recent_avg:
                if recent_avg > older_avg * 1.03:
                    trend = 'up'
                elif recent_avg < older_avg * 0.97:
                    trend = 'down'
                else:
                    trend = 'flat'

        insights.append({
            'name': display_name,
            'category': category,
            'recommended_buy_price': recommended_buy,
            'recommended_sell_price': recommended_sell,
            'expected_days_to_sell': expected_days,
            'avg_roi_percent': round(avg_roi * 100, 1) if avg_roi is not None else None,
            'sample_count': sample_count,
            'confidence': confidence,
            'trend': trend,
            'last_sale_date': last_sale_date,
        })

    insights.sort(key=lambda x: x.get('last_sale_date') or '', reverse=True)
    return jsonify(insights)


@app.route('/health')
def health():
    conn=get_db(); conn.execute("SELECT 1"); conn.close(); return jsonify({"ok": True})

@app.route('/')
def index():
    return render_template('index.html')

@app.route('/api/items', methods=['GET'])
def get_items():
    conn = get_db()
    rows = conn.execute('SELECT * FROM items ORDER BY id DESC').fetchall()
    conn.close()
    return jsonify([enrich(r) for r in rows])

@app.route('/api/items', methods=['POST'])
def create_item():
    data = request.get_json() or {}
    name = (data.get('name') or '').strip()
    if not name:
        return jsonify({'error': 'name is required'}), 400
    conn = get_db()
    cur = conn.execute('''
        INSERT INTO items (name, category, cost, list_price, bought_date, list_date, sale_date, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    ''', (
        name, data.get('category', 'Other'), data.get('cost'), data.get('list_price'),
        data.get('bought_date'), data.get('list_date'), 
        data.get('sale_date'), int(time.time() * 1000)
    ))
    new_id = cur.lastrowid
    # A brand-new item has no "before" state, so pass None.
    record_cash_events(conn, new_id, None, data)
    conn.commit()
    row = conn.execute('SELECT * FROM items WHERE id=?', (new_id,)).fetchone()
    conn.close()
    return jsonify(enrich(row)), 201

@app.route('/api/items/<int:item_id>', methods=['PATCH'])
def patch_item(item_id):
    data = request.get_json() or {}
    conn = get_db()
    row = conn.execute('SELECT * FROM items WHERE id=?', (item_id,)).fetchone()
    if not row:
        conn.close()
        return jsonify({'error': 'not found'}), 404
    before = dict(row)  # preserved untouched, for comparison
    current = dict(row)
    for field in ['name', 'category', 'cost', 'list_price', 'bought_date', 'list_date', 'sale_date']:
        if field in data:
            current[field] = data[field]
    conn.execute('''
        UPDATE items SET name=?, category=?, cost=?, list_price=?, bought_date=?, list_date=?, sale_date=?, updated_at=?
        WHERE id=?
    ''', (
        current['name'], current['category'], current['cost'], current['list_price'],
        current['bought_date'], current['list_date'], current['sale_date'],
        int(time.time() * 1000), item_id
    ))
    record_cash_events(conn, item_id, before, current)
    conn.commit()
    row = conn.execute('SELECT * FROM items WHERE id=?', (item_id,)).fetchone()
    conn.close()
    return jsonify(enrich(row))

@app.route('/api/items/<int:item_id>', methods=['DELETE'])
def delete_item(item_id):
    conn = get_db()
    row = conn.execute('SELECT * FROM items WHERE id=?', (item_id,)).fetchone()
    if row:
        item = dict(row)
        # Refund automatically if the item was bought but never sold —
        # deleting it means that cash never actually turned into a sale.
        if item.get('bought_date') and not item.get('sale_date'):
            now = int(time.time() * 1000)
            conn.execute(
                "INSERT INTO cash_ledger (entry_type, amount, item_id, note, created_at) VALUES (?,?,?,?,?)",
                ('purchase_reversal', item.get('cost') or 0.0, item_id,
                 f'Refunded (deleted unsold item): {item.get("name","")}', now)
            )
    conn.execute('DELETE FROM items WHERE id=?', (item_id,))
    conn.commit()
    conn.close()
    return jsonify({'ok': True})

@app.route('/api/backup', methods=['GET'])
def backup_database():
    from datetime import datetime
    
    backup_name = f'ledger_backup_{datetime.now().strftime("%Y%m%d_%H%M%S")}.db'
    backup_path = os.path.join(os.path.dirname(DB_PATH), backup_name)
    
    conn = get_db()
    conn.execute('VACUUM INTO ?', (backup_path,))
    conn.close()
    
    return send_file(backup_path, as_attachment=True, download_name=backup_name)

@app.route('/api/export', methods=['POST'])
def export_data():
    from datetime import datetime
    import csv
    from flask import send_file, Response
    from openpyxl import Workbook
    import io
    
    data = request.get_json() or {}
    export_format = data.get('format', 'excel')
    
    conn = get_db()
    items = conn.execute('SELECT * FROM items ORDER BY id DESC').fetchall()
    conn.close()
    
    if export_format == 'excel':
        # Export to Excel
        output = io.BytesIO()
        wb = Workbook()
        ws = wb.active
        ws.title = 'Inventory'
        
        # Header row
        headers = ['ID', 'Name', 'Category', 'Cost', 'List Price', 'Bought Date', 
                   'Listed Date', 'Sold Date', 'Updated At']
        ws.append(headers)
        
        # Data rows
        for item in items:
            ws.append([
                item['id'],
                item['name'],
                item['category'],
                item['cost'] or '',
                item['list_price'] or '',
                item['bought_date'] or '',
                item['list_date'] or '',
                item['sale_date'] or '',
                
                item['updated_at']
            ])
        
        wb.save(output)
        output.seek(0)
        
        return send_file(output, mimetype='application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
                        as_attachment=True, download_name=f'steelbyte_export_{datetime.now().strftime("%Y%m%d_%H%M%S")}.xlsx')
    
    elif export_format == 'text':
        # Export to text/CSV format
        output = io.StringIO()
        writer = csv.writer(output)
        
        # Header row
        headers = ['ID', 'Name', 'Category', 'Cost', 'List Price', 'Bought Date', 
                   'Listed Date', 'Sold Date', 'Updated At']
        writer.writerow(headers)
        
        # Data rows
        for item in items:
            writer.writerow([
                item['id'],
                item['name'],
                item['category'],
                item['cost'] or '',
                item['list_price'] or '',
                item['bought_date'] or '',
                item['list_date'] or '',
                item['sale_date'] or '',
                
                item['updated_at']
            ])
        
        output.seek(0)
        
        return Response(output.getvalue(), mimetype='text/csv',
                       headers={'Content-Disposition': f'attachment; filename=steelbyte_export_{datetime.now().strftime("%Y%m%d_%H%M%S")}.csv'})
    
    elif export_format == 'db':
        # Export the database file itself
        export_name = f'ledger_export_{datetime.now().strftime("%Y%m%d_%H%M%S")}.db'
        export_path = os.path.join(os.path.dirname(DB_PATH), export_name)
        
        conn = get_db()
        conn.execute('VACUUM INTO ?', (export_path,))
        conn.close()
        
        return send_file(export_path, as_attachment=True, download_name=export_name)
    
    else:
        return jsonify({'error': 'Invalid format'}), 400

@app.route('/api/duplicate_check', methods=['POST'])
def check_duplicates():
    data = request.get_json() or {}
    name = data.get('name', '').strip().lower()
    cost = data.get('cost', None)
    purchased_date = data.get('purchased_date', '').strip()
    
    if not name:
        return jsonify({'is_duplicate': False, 'items': []})
    
    conn = get_db()
    
    # Build query with optional cost and date filters
    if cost is not None and purchased_date:
        items = conn.execute(
            'SELECT id, name, category, cost, list_price FROM items WHERE LOWER(name)=? AND cost=? AND bought_date=?',
            (name, cost, purchased_date)
        ).fetchall()
    elif cost is not None:
        items = conn.execute(
            'SELECT id, name, category, cost, list_price FROM items WHERE LOWER(name)=? AND cost=?',
            (name, cost)
        ).fetchall()
    elif purchased_date:
        items = conn.execute(
            'SELECT id, name, category, cost, list_price FROM items WHERE LOWER(name)=? AND bought_date=?',
            (name, purchased_date)
        ).fetchall()
    else:
        items = conn.execute(
            'SELECT id, name, category, cost, list_price FROM items WHERE LOWER(name)=?',
            (name,)
        ).fetchall()
    
    conn.close()
    
    return jsonify({'is_duplicate': len(items) > 0, 'items': [dict(row) for row in items]})

@app.route('/api/bulk_delete', methods=['POST'])
def bulk_delete_items():
    data = request.get_json() or {}
    item_ids = data.get('item_ids', [])
    
    if not item_ids:
        return jsonify({'error': 'No items selected'}), 400
    
    conn = get_db()
    deleted = 0
    for item_id in item_ids:
        row = conn.execute('SELECT * FROM items WHERE id=?', (item_id,)).fetchone()
        if row:
            item = dict(row)
            if item.get('bought_date') and not item.get('sale_date'):
                now = int(time.time() * 1000)
                conn.execute("INSERT INTO cash_ledger (entry_type, amount, item_id, note, created_at) VALUES (?,?,?,?,?)",
                           ('purchase_reversal', item.get('cost') or 0.0, item_id,
                            f'Refunded (bulk deleted unsold item): {item.get("name","")}', now))
        conn.execute('DELETE FROM items WHERE id=?', (item_id,))
        deleted += 1
    
    conn.commit()
    conn.close()
    
    return jsonify({'deleted': deleted})

    conn = get_db()
    rows = conn.execute('SELECT DISTINCT category FROM items WHERE category != ?', ('Other',)).fetchall()
    conn.close()
    
    categories = [row[0] for row in rows if row[0]]
    categories.sort()
    
    return jsonify({'categories': categories})

@app.route('/api/undo_delete', methods=['POST'])
def undo_delete():
    data = request.get_json() or {}
    item_data = data.get('item_data', {})
    
    if not item_data:
        return jsonify({'error': 'No item data provided'}), 400
    
    conn = get_db()
    conn.execute(
        '''INSERT INTO items (name, category, cost, list_price, bought_date, list_date, sale_date, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)''',
        (
            item_data.get('name', ''),
            item_data.get('category', ''),
            item_data.get('cost'),
            item_data.get('list_price'),
            item_data.get('bought_date'),
            item_data.get('list_date'),
            item_data.get('sale_date'),
            int(time.time() * 1000)
        )
    )
    conn.commit()
    conn.close()
    
    return jsonify({'success': True})

@app.route('/api/items/<int:item_id>/notes', methods=['POST'])
def add_item_notes(item_id):
    data = request.get_json() or {}
    notes = data.get('notes', '').strip()
    
    conn = get_db()
    conn.execute('UPDATE items SET notes=? WHERE id=?', (notes, item_id))
    conn.commit()
    conn.close()
    
    return jsonify({'success': True, 'notes': notes})

@app.route('/api/items/<int:item_id>/price_alert', methods=['POST'])
def set_price_alert(item_id):
    data = request.get_json() or {}
    target_price = data.get('target_price')
    alert_type = data.get('alert_type', 'sell')
    
    conn = get_db()
    conn.execute(
        '''INSERT OR REPLACE INTO price_alerts (item_id, target_price, alert_type, created_at)
           VALUES (?, ?, ?, ?)''',
        (item_id, target_price, alert_type, int(time.time() * 1000))
    )
    conn.commit()
    conn.close()
    
    return jsonify({'success': True})

if __name__ == '__main__':
    init_db()
    app.run(host='0.0.0.0', port=5000, debug=False)
