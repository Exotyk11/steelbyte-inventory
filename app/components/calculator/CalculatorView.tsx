// Buying calculator view.
// Markup split from the former public/index.html; ids/classes preserved for the JS modules in public/static/js/.
import React from 'react';

export default function CalculatorView() {
  return (
    <>
      <div id="calculator-view" style={{display: 'none'} as React.CSSProperties}>
          <div className="calculator-header">
            <div>
              <div className="calculator-title">Buying Calculator</div>
              <div className="calculator-subtitle">
                Calculate your maximum purchase price and expected profitability.
              </div>
            </div>
          </div>

          <div className="section-label">Calculator Settings</div>

          <div className="input-grid">
            <div className="input-group">
              <label htmlFor="calc-resale-price">Expected Resale Price</label>
              <div className="input-wrapper">
                <span>£</span>
                <input type="number" id="calc-resale-price" placeholder="0.00" min="0" step="0.01" />
              </div>
            </div>

            <div className="input-group">
              <label htmlFor="calc-shipping">Inbound Shipping Cost</label>
              <div className="input-wrapper">
                <span>£</span>
                <input type="number" id="calc-shipping" placeholder="0.00" min="0" step="0.01" />
              </div>
            </div>

            <div className="input-group">
              <div className="slider-heading">
                <label htmlFor="calc-margin" style={{margin: '0'} as React.CSSProperties}>Target Profit Margin</label>
                <span className="slider-value display-value" id="calc-margin-value">20%</span>
              </div>

              <input type="range" id="calc-margin" min="0" max="100" defaultValue="20" step="0.1" />

              <div className="slider-labels">
                <span>0%</span>
                <span>50%</span>
                <span>100%</span>
              </div>
            </div>
          </div>

          <div className="results-heading">
            <div className="section-label" style={{margin: '0'} as React.CSSProperties}>Calculation Results</div>
            <div className="live-indicator">
              <span className="live-dot"></span>
              Live calculation
            </div>
          </div>

          <div className="results-grid">
            <div className="result-card" style={{'--result-accent': 'var(--calc-blue)'} as React.CSSProperties}>
              <div className="result-label">Net Resale Proceeds</div>
              <div className="result-value" id="calc-net-proceeds">£0.00</div>
              <div className="result-description">After selling fees</div>
            </div>

            <div className="result-card" style={{'--result-accent': 'var(--calc-green)'} as React.CSSProperties}>
              <div className="result-label">Target Profit</div>
              <div className="result-value" id="calc-target-profit">£0.00</div>
              <div className="result-description">Based on resale price</div>
            </div>

            <div className="result-card" style={{'--result-accent': 'var(--calc-orange)'} as React.CSSProperties}>
              <div className="result-label">Inbound Shipping</div>
              <div className="result-value" id="calc-shipping-result">£0.00</div>
              <div className="result-description">Cost deducted from proceeds</div>
            </div>

            <div className="result-card offer-card" style={{'--result-accent': 'var(--calc-blue)'} as React.CSSProperties}>
              <div className="result-label">Maximum Seller Offer</div>
              <div className="result-value" id="calc-max-offer" contentEditable="true" spellCheck="false">£0.00</div>
              <div className="result-description">
                Edit to recalculate all values
              </div>
            </div>

            <div className="result-card" style={{'--result-accent': 'var(--calc-purple)'} as React.CSSProperties}>
              <div className="result-label">Selling Fees</div>
              <div className="result-value" id="calc-selling-fees">£0.00</div>
              <div className="result-description">Fixed deduction + percentage fee</div>
            </div>
          </div>

          <div className="calculation-note">
            <span>ⓘ</span>
            <div>
              <strong>How this calculation works:</strong>
              Selling fees are calculated using a £0.70 fixed deduction
              and a 1.04 divisor. Your target profit is calculated as
              a percentage of the expected resale price. Shipping and
              target profit are then deducted from net resale proceeds
              to determine your maximum seller offer.
            </div>
          </div>
        </div>
    </>
  );
}
