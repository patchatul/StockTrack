import type { AssetType, Security, Tag } from '../types'

/**
 * Demo US securities. Prices are made up and only used until the real
 * market-data API (Finnhub/Tiingo) is connected in milestone M4.
 */
export interface MockSecurity extends Security {
  /** Price on the latest close */
  price: number
  /** Annualized volatility used by the price simulator */
  vol: number
}

const S = (symbol: string, name: string, assetType: AssetType, exchange: string, price: number, vol: number): MockSecurity => ({
  symbol, name, assetType, exchange, price, vol,
})

export const UNIVERSE: MockSecurity[] = [
  // From the Figma prototype
  S('VOO', 'Vanguard S&P 500 ETF', 'etf', 'NYSE Arca', 512.48, 0.16),
  S('AAPL', 'Apple Inc.', 'stock', 'NASDAQ', 189.3, 0.27),
  S('TSLA', 'Tesla Inc.', 'stock', 'NASDAQ', 174.2, 0.55),
  S('QQQ', 'Invesco QQQ Trust', 'etf', 'NASDAQ', 438.9, 0.21),
  S('MSFT', 'Microsoft Corp.', 'stock', 'NASDAQ', 415.6, 0.25),
  S('OPEN', 'Opendoor Technologies', 'stock', 'NASDAQ', 2.84, 0.85),
  S('FXAIX', 'Fidelity 500 Index Fund', 'mutual_fund', 'Mutual Fund', 181.44, 0.16),
  S('NVDA', 'NVIDIA Corp.', 'stock', 'NASDAQ', 875.4, 0.5),
  S('SPY', 'SPDR S&P 500 ETF', 'etf', 'NYSE Arca', 524.1, 0.16),
  S('AMZN', 'Amazon.com Inc.', 'stock', 'NASDAQ', 185.7, 0.33),
  // More US names for search
  S('GOOGL', 'Alphabet Inc. Class A', 'stock', 'NASDAQ', 178.2, 0.3),
  S('META', 'Meta Platforms Inc.', 'stock', 'NASDAQ', 590.1, 0.38),
  S('BRK.B', 'Berkshire Hathaway Inc. Class B', 'stock', 'NYSE', 470.5, 0.17),
  S('JPM', 'JPMorgan Chase & Co.', 'stock', 'NYSE', 245.3, 0.22),
  S('V', 'Visa Inc.', 'stock', 'NYSE', 310.8, 0.2),
  S('KO', 'Coca-Cola Co.', 'stock', 'NYSE', 62.4, 0.15),
  S('PEP', 'PepsiCo Inc.', 'stock', 'NASDAQ', 150.2, 0.16),
  S('COST', 'Costco Wholesale Corp.', 'stock', 'NASDAQ', 905.6, 0.22),
  S('WMT', 'Walmart Inc.', 'stock', 'NYSE', 95.1, 0.18),
  S('DIS', 'Walt Disney Co.', 'stock', 'NYSE', 110.4, 0.28),
  S('NFLX', 'Netflix Inc.', 'stock', 'NASDAQ', 900.2, 0.4),
  S('AMD', 'Advanced Micro Devices Inc.', 'stock', 'NASDAQ', 140.7, 0.5),
  S('INTC', 'Intel Corp.', 'stock', 'NASDAQ', 22.3, 0.45),
  S('CRM', 'Salesforce Inc.', 'stock', 'NYSE', 330.5, 0.32),
  S('ORCL', 'Oracle Corp.', 'stock', 'NYSE', 180.9, 0.3),
  S('PLTR', 'Palantir Technologies Inc.', 'stock', 'NASDAQ', 75.6, 0.65),
  S('SOFI', 'SoFi Technologies Inc.', 'stock', 'NASDAQ', 15.2, 0.6),
  S('F', 'Ford Motor Co.', 'stock', 'NYSE', 10.4, 0.35),
  S('XOM', 'Exxon Mobil Corp.', 'stock', 'NYSE', 115.3, 0.25),
  S('JNJ', 'Johnson & Johnson', 'stock', 'NYSE', 155.8, 0.15),
  S('HD', 'Home Depot Inc.', 'stock', 'NYSE', 400.1, 0.22),
  S('VTI', 'Vanguard Total Stock Market ETF', 'etf', 'NYSE Arca', 300.4, 0.17),
  S('SCHD', 'Schwab U.S. Dividend Equity ETF', 'etf', 'NYSE Arca', 28.1, 0.14),
  S('VXUS', 'Vanguard Total International Stock ETF', 'etf', 'NASDAQ', 62.3, 0.16),
  S('BND', 'Vanguard Total Bond Market ETF', 'etf', 'NASDAQ', 72.5, 0.06),
  S('IWM', 'iShares Russell 2000 ETF', 'etf', 'NYSE Arca', 225.7, 0.24),
  S('FSKAX', 'Fidelity Total Market Index Fund', 'mutual_fund', 'Mutual Fund', 160.3, 0.17),
  S('FTIHX', 'Fidelity Total International Index Fund', 'mutual_fund', 'Mutual Fund', 15.5, 0.16),
  S('FXNAX', 'Fidelity U.S. Bond Index Fund', 'mutual_fund', 'Mutual Fund', 10.3, 0.05),
  S('VTSAX', 'Vanguard Total Stock Market Index Admiral', 'mutual_fund', 'Mutual Fund', 140.2, 0.17),
  S('SPAXX', 'Fidelity Government Money Market Fund', 'money_market', 'Money Market', 1, 0),
  S('FDRXX', 'Fidelity Government Cash Reserves', 'money_market', 'Money Market', 1, 0),
]

export const UNIVERSE_MAP = new Map(UNIVERSE.map((s) => [s.symbol, s]))

/** The prototype's holdings. The simulator makes each price pass through avgPrice on addedAt. */
export const PROTOTYPE_POSITIONS: { symbol: string; shares: number; avgPrice: number; tag: Tag; addedAt: string }[] = [
  { symbol: 'VOO', shares: 12, avgPrice: 480.2, tag: 'hold', addedAt: '2023-01-17' },
  { symbol: 'AAPL', shares: 25, avgPrice: 165.5, tag: 'hold', addedAt: '2022-11-10' },
  { symbol: 'TSLA', shares: 15, avgPrice: 220.8, tag: 'sell', addedAt: '2023-03-22' },
  { symbol: 'QQQ', shares: 8, avgPrice: 410, tag: 'buy', addedAt: '2023-06-05' },
  { symbol: 'MSFT', shares: 10, avgPrice: 380.25, tag: 'hold', addedAt: '2022-08-19' },
  { symbol: 'OPEN', shares: 200, avgPrice: 4.5, tag: 'hold', addedAt: '2023-09-12' },
  { symbol: 'FXAIX', shares: 30, avgPrice: 172, tag: 'buy', addedAt: '2022-05-02' },
  { symbol: 'NVDA', shares: 5, avgPrice: 620, tag: 'hold', addedAt: '2023-02-28' },
  { symbol: 'SPY', shares: 7, avgPrice: 498.75, tag: 'hold', addedAt: '2021-12-20' },
  { symbol: 'AMZN', shares: 18, avgPrice: 142.3, tag: 'hold', addedAt: '2022-07-08' },
]
