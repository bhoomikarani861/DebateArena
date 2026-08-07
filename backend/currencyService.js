/**
 * Currency Service — Multi-Currency Support (#2)
 * 
 * Provides hardcoded exchange rates for offline/demo use.
 * All rates are relative to INR (Indian Rupee) as the base currency.
 * Rates approximate mid-2025 values.
 */

// Exchange rates: 1 unit of foreign currency = X INR
const EXCHANGE_RATES = {
  INR: 1,
  USD: 84.50,
  EUR: 92.30,
  GBP: 107.20,
  JPY: 0.56,
  AUD: 55.40,
  CAD: 62.10,
  SGD: 63.80,
  AED: 23.00,
  CHF: 96.50,
  THB: 2.42,
  MYR: 19.10,
};

const CURRENCY_SYMBOLS = {
  INR: '₹',
  USD: '$',
  EUR: '€',
  GBP: '£',
  JPY: '¥',
  AUD: 'A$',
  CAD: 'C$',
  SGD: 'S$',
  AED: 'د.إ',
  CHF: 'Fr',
  THB: '฿',
  MYR: 'RM',
};

const CURRENCY_NAMES = {
  INR: 'Indian Rupee',
  USD: 'US Dollar',
  EUR: 'Euro',
  GBP: 'British Pound',
  JPY: 'Japanese Yen',
  AUD: 'Australian Dollar',
  CAD: 'Canadian Dollar',
  SGD: 'Singapore Dollar',
  AED: 'UAE Dirham',
  CHF: 'Swiss Franc',
  THB: 'Thai Baht',
  MYR: 'Malaysian Ringgit',
};

/**
 * Convert an amount from one currency to another.
 * @param {number} amount - The amount to convert
 * @param {string} fromCurrency - Source currency code (e.g., 'USD')
 * @param {string} toCurrency - Target currency code (e.g., 'INR')
 * @returns {number} Converted amount rounded to 2 decimal places
 */
export function convertCurrency(amount, fromCurrency, toCurrency) {
  if (fromCurrency === toCurrency) return amount;
  
  const fromRate = EXCHANGE_RATES[fromCurrency];
  const toRate = EXCHANGE_RATES[toCurrency];
  
  if (!fromRate || !toRate) {
    throw new Error(`Unsupported currency: ${fromCurrency} or ${toCurrency}`);
  }
  
  // Convert to INR first, then to target currency
  const inINR = amount * fromRate;
  const converted = inINR / toRate;
  
  return Math.round(converted * 100) / 100;
}

/**
 * Get the list of supported currencies with their metadata.
 * @returns {Array} Array of currency objects
 */
export function getSupportedCurrencies() {
  return Object.keys(EXCHANGE_RATES).map(code => ({
    code,
    name: CURRENCY_NAMES[code] || code,
    symbol: CURRENCY_SYMBOLS[code] || code,
    rateToINR: EXCHANGE_RATES[code],
  }));
}

/**
 * Get the symbol for a currency code.
 * @param {string} code - Currency code
 * @returns {string} Currency symbol
 */
export function getCurrencySymbol(code) {
  return CURRENCY_SYMBOLS[code] || code;
}

/**
 * Get the exchange rate to INR for a currency.
 * @param {string} code - Currency code
 * @returns {number} Exchange rate to INR
 */
export function getRateToINR(code) {
  return EXCHANGE_RATES[code] || 1;
}
