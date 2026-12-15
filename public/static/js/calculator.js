// Buying calculator.
// Split from the former monolith; globals and load order preserved.
function setupCalculator(){
  const resaleInput = document.getElementById('calc-resale-price');
  const shippingInput = document.getElementById('calc-shipping');
  const marginInput = document.getElementById('calc-margin');
  const maxOfferEl = document.getElementById('calc-max-offer');

  // Track whether calculation should update max offer display or use user-edited value
  let isMaxOfferEdited = false;

  function updateCalculator(){
    const resale = parseFloat(resaleInput.value) || 0;
    const shipping = parseFloat(shippingInput.value) || 0;
    const margin = parseFloat(marginInput.value) || 0;

    // Update the slider value display
    document.getElementById('calc-margin-value').textContent = margin.toFixed(1) + '%';

    // Selling fees: fixed £0.70 + divisor 1.04
    // Net resale = (Resale Price - 0.70) / 1.04
    const sellingFees = resale - (resale - 0.70) / 1.04;
    const netResale = (resale - 0.70) / 1.04;

    // Target profit = Resale Price × Margin %
    const targetProfit = resale * (margin / 100);

    // Maximum offer = Net resale - Target profit - Shipping
    const maxOffer = netResale - targetProfit - shipping;

    // Update all result displays
    document.getElementById('calc-net-proceeds').textContent = '£' + netResale.toLocaleString('en-GB', {minimumFractionDigits:2});
    document.getElementById('calc-target-profit').textContent = '£' + targetProfit.toLocaleString('en-GB', {minimumFractionDigits:2});
    document.getElementById('calc-shipping-result').textContent = '£' + shipping.toLocaleString('en-GB', {minimumFractionDigits:2});
    document.getElementById('calc-selling-fees').textContent = '£' + sellingFees.toLocaleString('en-GB', {minimumFractionDigits:2});

    // Only update max offer if user hasn't manually edited it recently
    if (!isMaxOfferEdited) {
      maxOfferEl.textContent = '£' + maxOffer.toLocaleString('en-GB', {minimumFractionDigits:2});
    }

    // Visually distinguish a negative maximum offer
    maxOfferEl.style.color = maxOffer < 0 ? '#ef6262' : 'var(--calc-blue)';
  }

  // When any input changes, recalculate
  resaleInput.addEventListener('input', updateCalculator);
  shippingInput.addEventListener('input', updateCalculator);
  marginInput.addEventListener('input', updateCalculator);

  // When max offer is edited by user, recalculate margin and target profit
  maxOfferEl.addEventListener('focus', () => { isMaxOfferEdited = true; });
  
  maxOfferEl.addEventListener('blur', () => {
    const resale = parseFloat(resaleInput.value) || 0;
    const shipping = parseFloat(shippingInput.value) || 0;
    const netResale = (resale - 0.70) / 1.04;

    // Parse the user-edited max offer value
    const userMaxOffer = parseFloat(maxOfferEl.textContent.replace('£', '').replace(/,/g, '')) || 0;

    // Recalculate: maxOffer = netResale - targetProfit - shipping
    // targetProfit = resale * (margin / 100)
    // So: margin = (netResale - shipping - maxOffer) / resale * 100

    const targetProfit = netResale - shipping - userMaxOffer;
    const margin = resale > 0 ? (targetProfit / resale) * 100 : 0;

    if (margin >= 0 && margin <= 100) {
      marginInput.value = margin.toFixed(1);
    } else {
      // If margin is out of range, clamp it
      marginInput.value = margin < 0 ? '0' : '100';
    }

    isMaxOfferEdited = false;
    updateCalculator(); // Recalculate with clamped margin
  });

  // Initialize display
  updateCalculator();
}

// --- LIVE SUGGESTIONS ON THE ADD ITEM FORM ---
// What: Mirrors app.py's normalize_name()/ram_spec_key() grouping logic
//       client-side, so the Add Item form can look up a match in the
//       already-loaded allInsights list as the user types.
// Why: Keeps the "same item" definition consistent with the Insights
//      tab — RAM matches by capacity+speed regardless of brand, just
//      like the backend groups it. If that logic changes in app.py,
//      mirror the change here too.
