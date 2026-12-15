// State, fee rules, category detection, formatting and profit/fee maths.
// Split from the former monolith; globals and load order preserved.
let items = [];
let activeFilter = 'ALL';
let searchTerm = '';

// --- SORTING STATE ---
let sortColumn = null;
let sortAscending = true;

// --- ADVANCED SEARCH FILTER STATE ---
let filterStatus = 'ALL';
let filterCategory = 'ALL';
let filterDateFrom = null;
let filterDateTo = null;
let filterCostMin = null;
let filterCostMax = null;

// Cache for fee_rules.json, fetched once at startup.
// Kept in sync with app.py's load_fee_rules() — same JSON file, same logic.
let FEE_RULES = null;

async function loadFeeRules(){
  const res = await fetch('/static/fee_rules.json');
  FEE_RULES = await res.json();
}

function autoDetectCategory(name) {
  if (!name) return 'Other';
  const n = name.toLowerCase();

  // 1. GPU (checked first so titles like "AMD Radeon RX 6700" -> GPU)
  if (/\b(rtx|gtx|radeon|geforce|arc)\b/.test(n) || /\brx\s?\d{3,4}\b/.test(n)) {
    return 'GPU';
  }

  // 2. Motherboard
  const moboKeywords = [
    'b350', 'b450', 'b550', 'b650', 'x370', 'x470', 'x570', 'x670',
    'a320', 'a520', 'a620', 'h610', 'b660', 'b760', 'z490', 'z590', 'z690', 'z790', 'z390',
    'motherboard', 'mobo'
  ];
  if (moboKeywords.some(k => n.includes(k))) {
    return 'Motherboard';
  }

  // 3. RAM (has both 'gb' and 'mhz', or ddr3/ddr4/ddr5/ram)
  if ((n.includes('gb') && n.includes('mhz')) || /\b(ddr3|ddr4|ddr5|ram|memory)\b/.test(n)) {
    return 'RAM';
  }

  // 4. Storage
  if (/\b(ssd|hdd|nvme|m\.2|sata|hard drive)\b/.test(n)) {
    return 'Storage';
  }

  // 5. CPU
  if (/\b(ryzen|intel|amd|threadripper|xeon|cpu)\b/.test(n) || /\bi[3579][ -]?\d{4,5}/.test(n)) {
    return 'CPU';
  }

  // 6. Power Supply / Cooling
  if (/\b(psu|power supply)\b/.test(n)) return 'PSU';
  if (/\b(cooler|aio|heatsink)\b/.test(n)) return 'Cooler';

  return 'Other';
}

function fmtMoney(n){
  if(n === null || n === undefined || isNaN(n)) return '—';
  const sign = n < 0 ? '-' : '';
  return sign + '£' + Math.abs(n).toFixed(2);
}

function fmtPct(n){
  if(n === null || n === undefined || isNaN(n)) return '—';
  return (n>=0?'+':'') + n.toFixed(1) + '%';
}

function daysBetween(a, b){
  if(!a || !b) return null;
  const d1 = new Date(a + 'T00:00:00');
  const d2 = new Date(b + 'T00:00:00');
  if (isNaN(d1.getTime()) || isNaN(d2.getTime())) return null;
  return Math.round((d2 - d1) / 86400000);
}

function statusClass(s){ return 'status-' + s; }
function todayStr(){ return new Date().toISOString().slice(0,10); }

function calcFee(price){
  /*
   * What: Calculates the marketplace fee for a given listing price.
   * Why: Computed client-side so the grid shows live fee/profit/ROI preview as you type.
   * How: Applies the post-July 17, 2025 tiered structure from fee_rules.json.
   */
  if (price === null || price === undefined || price === '') return null;
  const pNum = parseFloat(price);
  if (isNaN(pNum) || !FEE_RULES || pNum < 0) return null;

  let fee = FEE_RULES.base_fee;
  let prevThreshold = 0;

  for (const tier of FEE_RULES.tiers) {
    // Safely handle standard numbers or the "Infinity" string boundary
    const currentThreshold = tier.threshold === "Infinity" ? Infinity : parseFloat(tier.threshold);
    
    // Track the absolute upper boundary of the current bracket
    const upper = Math.max(prevThreshold, Math.min(pNum, currentThreshold));
    
    if (upper > prevThreshold) {
      fee += tier.rate * (upper - prevThreshold);
    }
    
    prevThreshold = currentThreshold;
    
    // If the input price is completely accounted for, exit early safely
    if (pNum <= prevThreshold) break;
  }
  
  // High-precision rounding to eliminate JS binary float quirks
  return Math.round((fee + Number.EPSILON) * 100) / 100;
}

function solveBasePrice(finalPrice){
  /*
   * What: Given the final "sold for" price (buyer-paid, fee
   *       included), works backward to the base price the seller
   *       actually receives.
   * Why: eBay adds its buyer protection fee ON TOP of the seller's
   *      price — the seller keeps the base price in full.
   *      Mirrors solve_base_price() in app.py — keep both in sync.
   * How: Same segment-based inversion as the Python version, built
   *      from FEE_RULES.
   */
  if (finalPrice === null || finalPrice === undefined || isNaN(finalPrice) || finalPrice <= 0 || !FEE_RULES) return 0;
  const F = parseFloat(finalPrice);
  const baseFee = FEE_RULES.base_fee;
  let prevThreshold = 0, cumFee = baseFee;
  for (const tier of FEE_RULES.tiers) {
    const threshold = tier.threshold === "Infinity" ? Infinity : parseFloat(tier.threshold);
    const rate = tier.rate;
    let finalEnd, feeAtThreshold;
    if (threshold !== Infinity) {
      feeAtThreshold = cumFee + rate * (threshold - prevThreshold);
      finalEnd = threshold + feeAtThreshold;
    } else {
      finalEnd = Infinity;
    }
    if (F <= finalEnd) {
      const base = (F - (cumFee - rate * prevThreshold)) / (1 + rate);
      return Math.round(base * 100) / 100;
    }
    if (threshold !== Infinity) cumFee = feeAtThreshold;
    prevThreshold = threshold;
  }
  return Math.round(F * 100) / 100; // unreachable in practice
}



function calcStatus(item){
  if (!item) return 'PLANNED';
  // If it has a sale date, it is SOLD regardless of list_date
  if (item.sale_date) return 'SOLD';
  if (item.bought_date && item.list_date) return 'LISTED';
  if (item.bought_date) return 'ARRIVING';
  return 'PLANNED';
}

function computeAll(item){
  if (!item) return { fee: null, saleRev: null, profit: null, roi: null, status: 'PLANNED', days: null };

  const cost = (item.cost !== null && item.cost !== undefined && item.cost !== '') ? parseFloat(item.cost) : 0;
  const listPrice = (item.list_price !== null && item.list_price !== undefined && item.list_price !== '') ? parseFloat(item.list_price) : 0;

  // listPrice is the final "sold for" amount (buyer-paid, fee included) —
  // solveBasePrice recovers the base price, which is what the seller keeps.
  const saleRev = listPrice > 0 ? solveBasePrice(listPrice) : 0;
  const fee = listPrice > 0 ? Math.round((listPrice - saleRev) * 100) / 100 : null;

  // Compute profit if the item is sold or has a list price
  let profit = null, roi = null;
  if (listPrice > 0 || calcStatus(item) === 'SOLD') {
    profit = Math.round((saleRev - cost) * 100) / 100;
    if (cost > 0) roi = Math.round((profit / cost) * 1000) / 10;
  }

  const status = calcStatus(item);
  let days = null;
  if (status === 'SOLD') days = daysBetween(item.bought_date, item.sale_date);
  else if (status === 'LISTED') days = daysBetween(item.list_date, todayStr());
  else if (status === 'ARRIVING') days = daysBetween(item.bought_date, todayStr());

  return { fee, saleRev, profit, roi, status, days };
}

