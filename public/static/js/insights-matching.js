// Name/spec matching for insights and item suggestion.
// Split from the former monolith; globals and load order preserved.
function jsNormalizeName(name){
  return (name || '').trim().toLowerCase().replace(/\s+/g, ' ');
}

function jsRamSpecKey(name){
  const n = (name || '').toLowerCase();
  let totalGb = null;

  const multiMatch = n.match(/(\d+)\s*x\s*(\d+)\s*gb/);
  if (multiMatch) {
    totalGb = parseInt(multiMatch[1], 10) * parseInt(multiMatch[2], 10);
  } else {
    const singleMatch = n.match(/(\d+)\s*gb/);
    if (singleMatch) totalGb = parseInt(singleMatch[1], 10);
  }

  const mhzMatch = n.match(/(\d+)\s*mhz/);
  const mhz = mhzMatch ? parseInt(mhzMatch[1], 10) : null;

  if (totalGb && mhz) return `ram ${totalGb}gb ${mhz}mhz`;
  return null;
}

// Mirrors gpu_spec_key() in app.py — keep in sync.
function jsGpuSpecKey(name){
  const n = (name || '').toLowerCase();
  const m = n.match(/\b(rtx|gtx|rx|arc)[\s-]?([a-z]?\d{3,5})(?:[\s-]?(ti[\s-]?super|ti|super|xt|xtx))?\b/);
  if (!m) return null;
  const series = m[1];
  const number = m[2];
  const suffix = m[3];
  let key = `gpu ${series} ${number}`;
  if (suffix) key += ' ' + suffix.replace(/[\s-]+/g, ' ').trim();
  return key;
}

// Mirrors mobo_spec_key() in app.py — keep in sync.
function jsMoboSpecKey(name){
  const n = (name || '').toLowerCase();
  const chipsets = [
    'b350', 'b450', 'b550', 'b650', 'x370', 'x470', 'x570', 'x670',
    'a320', 'a520', 'a620', 'h610', 'b660', 'b760', 'z490', 'z590', 'z690', 'z790', 'z390'
  ];
  for (const chip of chipsets) {
    if (n.includes(chip)) return `mobo ${chip}`;
  }
  return null;
}

// Mirrors storage_spec_key() in app.py — keep in sync.
function jsStorageSpecKey(name){
  const n = (name || '').toLowerCase();
  let storageType;
  if (n.includes('nvme') || n.includes('pcie') || /\bm\.?2\b/.test(n)) {
    storageType = 'nvme';
  } else if (/\bhdd\b/.test(n) || /\d\s*rpm/.test(n)) {
    storageType = 'hdd';
  } else if (n.includes('sata') || n.includes('ssd')) {
    storageType = 'sata';
  } else {
    return null;
  }

  const capMatch = n.match(/(\d+(?:\.\d+)?)\s*(tb|gb)/);
  if (!capMatch) return null;
  const num = parseFloat(capMatch[1]);
  const unit = capMatch[2];
  const capacityGb = Math.round(unit === 'tb' ? num * 1000 : num);

  return `storage ${storageType} ${capacityGb}gb`;
}

function jsGroupKey(name, category){
  const cat = (category || '').trim().toLowerCase();
  if (cat === 'ram') {
    const spec = jsRamSpecKey(name);
    if (spec) return spec;
  } else if (cat === 'gpu') {
    const spec = jsGpuSpecKey(name);
    if (spec) return spec;
  } else if (cat === 'motherboard') {
    const spec = jsMoboSpecKey(name);
    if (spec) return spec;
  } else if (cat === 'storage') {
    const spec = jsStorageSpecKey(name);
    if (spec) return spec;
  }
  return jsNormalizeName(name);
}

function findInsightMatch(name, category){
  if (!name || !allInsights.length) return null;
  const key = jsGroupKey(name, category);
  if (!key) return null;
  return allInsights.find(row => jsGroupKey(row.name, row.category) === key) || null;
}

// --- NAME AUTOCORRECT ---
// What: Corrects common unit/interface abbreviations to their
//       conventional casing (gb -> GB, mhz -> MHz, ssd -> SSD, etc.)
// Why: Typing item names quickly means casing ends up inconsistent
//      ("32gb 3600mhz" vs "32GB 3600MHz") — tidies it up automatically
//      so names look consistent without slowing down entry.
// How: Case-insensitive replacement against a fixed term list, matched
//      only when not directly adjacent to another letter (so "12gb" and
//      "3600mhz" still match even though a digit sits right before the
//      unit — plain \b word boundaries don't fire between a digit and a
//      letter, since both count as "word" characters). Applied on blur
//      (not while typing) — correcting mid-word while the cursor is
//      still in the field would make the cursor jump around
//      unpredictably.
// Careful: Deliberately narrow — only touches known unit/interface
//      terms, never brand names or model numbers. Guessing at brand
//      casing is more likely to produce an unwanted "correction" than
//      a useful one, so that's left alone.
const UNIT_CASING_MAP = {
  gb: 'GB', tb: 'TB', mb: 'MB',
  mhz: 'MHz', ghz: 'GHz',
  ssd: 'SSD', hdd: 'HDD', nvme: 'NVMe', sata: 'SATA', pcie: 'PCIe',
  ddr3: 'DDR3', ddr4: 'DDR4', ddr5: 'DDR5',
  rgb: 'RGB', rpm: 'RPM', usb: 'USB', hdmi: 'HDMI',
  cpu: 'CPU', gpu: 'GPU', psu: 'PSU',
  rtx: 'RTX', gtx: 'GTX', rx: 'RX',
  amd: 'AMD',
};
const UNIT_CASING_PATTERN = new RegExp(`(?<![a-zA-Z])(${Object.keys(UNIT_CASING_MAP).join('|')})(?![a-zA-Z])`, 'gi');

function formatItemName(name){
  if (!name) return name;
  return name.replace(UNIT_CASING_PATTERN, (match) => UNIT_CASING_MAP[match.toLowerCase()]);
}

function updateItemSuggestion(){
  const nameInput = document.getElementById('item-name');
  const categoryInput = document.getElementById('item-category');
  const box = document.getElementById('item-suggestion');
  if (!nameInput || !box) return;

  const name = nameInput.value.trim();
  const category = (categoryInput?.value || '').trim() || autoDetectCategory(name);
  const match = name ? findInsightMatch(name, category) : null;

  if (!match) {
    box.style.display = 'none';
    box.innerHTML = '';
    return;
  }

  const buy = match.recommended_buy_price != null ? `£${match.recommended_buy_price.toFixed(2)}` : 'unknown';
  const sell = match.recommended_sell_price != null ? `£${match.recommended_sell_price.toFixed(2)}` : 'unknown';
  const days = match.expected_days_to_sell != null ? `${match.expected_days_to_sell} days` : 'an unknown time';
  const trendTxt = match.trend === 'up' ? ' — prices trending up'
                  : match.trend === 'down' ? ' — prices trending down'
                  : '';
  const plural = match.sample_count === 1 ? 'sale' : 'sales';

  box.style.display = '';
  box.innerHTML = `📊 Based on ${match.sample_count} past ${plural} of "${expEscapeHtml(match.name)}": ` +
    `buy around <strong>${buy}</strong>, list around <strong>${sell}</strong>, typically sells in <strong>${days}</strong>${trendTxt}. ` +
    `<span class="confidence-tag confidence-${match.confidence}">${match.confidence} confidence</span>`;
}

function expEscapeHtml(str){
  const div = document.createElement('div');
  div.textContent = str == null ? '' : str;
  return div.innerHTML;
}

// --- INSIGHTS TAB ---
// What: Loads and renders the buy/sell/timing recommendations from
//       /api/insights (see app.py's get_insights for how the numbers
//       are derived).
// Why: Gives a forward-looking view — "what should I pay/list this
//      for, and how long will it likely take" — built from past sales,
//      rather than just a record of what already happened.
// How: Fetches once per tab-visit into allInsights, then filters/renders
//      client-side, same caching pattern as the Expenses tab.
