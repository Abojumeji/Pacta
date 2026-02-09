// ============================================================================
// SMART CONTRACT CONSTANTS
// ============================================================================

/**
 * Package ID - The deployed smart contract package
 * Contains: escrow_protocol, sell_offers, vendor_registry_v2, messaging, price_oracle modules
 */
export const PACKAGE_ID =
  "0x0d349b0e8a3043a2992b23496170f0e01cbd24e774470212f515a884fae70dc9";

/**
 * Vendor Registry V2 - Shared object for vendor staking and management
 */
export const VENDOR_REGISTRY_ID =
  "0x1c78d9b185f8a088c69e473dbdc94a6247d278e16f9de3accfc380c2f87e5a6d";

/**
 * Vendor AdminCap - Admin capability for vendor registry operations
 * Used for: pause/unpause, set min stake, slash vendors
 */
export const VENDOR_ADMINCAP_ID =
  "0xbed3be9cbf79648726bc85c17934608e72b484087ace70091047a5d86074a039";

/**
 * Escrow SuperAdminCap - Super admin capability for escrow operations (owned by admin)
 * Used for: resolve disputes (super admin only), manage admins, update config
 */
export const ESCROW_ADMINCAP_ID =
  "0x7b30c921af0093d12d9e0d057bba6d5ab48e61b8e7c2148fbb7266026b9d8d0f";

/**
 * Admin Registry - Shared object tracking authorized admins for dispute resolution
 * Regular admins can call resolve_dispute, super admin uses resolve_dispute_super
 */
export const ADMIN_REGISTRY_ID =
  "0x989c59aa6e467e7fd0a28e425ec080ba9e0056c62c4d36d2db896e8665d84394";

/**
 * Fee Config - Shared object for fee configuration
 * Used for: release_funds (buyer can call), resolve_dispute (admin)
 */
export const FEE_CONFIG_ID =
  "0x6219f1df3d358c23da88402752723d96fba0cbdcb8066cd3b707e2c901d2f295";

/**
 * Message Registry - Shared object tracking all message threads
 */
export const MESSAGE_REGISTRY_ID =
  "0x5c48e60bd77ab4b3a9238030bc07ffffb31abec05020faf4f4058b40921d41ce";

/**
 * Price Config - Shared object for price oracle configuration
 */
export const PRICE_CONFIG_ID =
  "0x747dc18cd76fbbfd616167c07e087cc0d20c5b83a72c0667e56ad0b73c9e5075";

/**
 * Treasury AdminCap - Admin capability for treasury operations
 */
export const TREASURY_ADMINCAP_ID =
  "0x4f540d347199cfcb57b769649af1ce92939feea96806e35d3fabd331b42da0d8";

/**
 * Sui Clock Object - Global clock for timestamps
 */
export const CLOCK_ID = "0x6";

// ============================================================================
// MULTI-CURRENCY SUPPORT
// ============================================================================

/**
 * Supported currency types
 */
export const CURRENCY_TYPES = {
  SUI: "0x2::sui::SUI",
  USDT: "0xc060006111016b8a020ad5b33834984a437aaa7d3c74c18e09a95d48aceab08c::coin::COIN",
  USDC: "0xa1ec7fc00a6f40db9693ad1415d0c193ad3906494428cf252621037bd7117e29::usdc::USDC",
} as const;

/**
 * Currency configuration
 */
export interface CurrencyConfig {
  symbol: string;
  name: string;
  decimals: number;
  typeArg: string;
  icon: string;
  color: string;
}

export const SUPPORTED_CURRENCIES: Record<string, CurrencyConfig> = {
  SUI: {
    symbol: "SUI",
    name: "Sui",
    decimals: 9,
    typeArg: "0x2::sui::SUI",
    icon: "💧",
    color: "#6fbcf0",
  },
  USDT: {
    symbol: "USDT",
    name: "Tether USD",
    decimals: 6,
    // Wormhole USDT on Sui (bridged from Ethereum)
    typeArg: "0xc060006111016b8a020ad5b33834984a437aaa7d3c74c18e09a95d48aceab08c::coin::COIN",
    icon: "💵",
    color: "#26A17B",
  },
  USDC: {
    symbol: "USDC",
    name: "USD Coin",
    decimals: 6,
    // Official Circle USDC on Sui Testnet
    typeArg: "0xa1ec7fc00a6f40db9693ad1415d0c193ad3906494428cf252621037bd7117e29::usdc::USDC",
    icon: "💲",
    color: "#2775CA",
  },
};

/**
 * Get currency config by type argument
 */
export function getCurrencyByType(typeArg: string): CurrencyConfig | undefined {
  return Object.values(SUPPORTED_CURRENCIES).find(c => c.typeArg === typeArg);
}

/**
 * Get currency config by symbol
 */
export function getCurrencyBySymbol(symbol: string): CurrencyConfig | undefined {
  return SUPPORTED_CURRENCIES[symbol.toUpperCase()];
}

/**
 * Convert amount to display format based on currency decimals
 */
export function formatCurrencyAmount(amount: string | number, currency: CurrencyConfig): string {
  const divisor = Math.pow(10, currency.decimals);
  return (Number(amount) / divisor).toFixed(currency.decimals > 6 ? 4 : 2);
}

/**
 * Convert display amount to smallest unit
 */
export function toCurrencyUnits(amount: string | number, currency: CurrencyConfig): number {
  const multiplier = Math.pow(10, currency.decimals);
  return Math.floor(Number(amount) * multiplier);
}

// ============================================================================
// PRICE ORACLE CONSTANTS
// ============================================================================

/**
 * Currency type codes (matching backend)
 */
export const CURRENCY_CODES = {
  SUI: 0,
  USDT: 1,
  USDC: 2,
} as const;

/**
 * Default prices in USD (for display purposes - actual prices come from oracle)
 */
export const DEFAULT_PRICES_USD: Record<string, number> = {
  SUI: 2.0,    // Example: 1 SUI = $2 USD
  USDT: 1.0,   // Stablecoin
  USDC: 1.0,   // Stablecoin
};

/**
 * Estimate USD value
 */
export function estimateUsdValue(amount: string | number, currency: CurrencyConfig): number {
  const displayAmount = Number(amount) / Math.pow(10, currency.decimals);
  const priceUsd = DEFAULT_PRICES_USD[currency.symbol] || 1;
  return displayAmount * priceUsd;
}

// ============================================================================
// FEE CONSTANTS
// ============================================================================

/**
 * Platform fee in basis points (0.5% = 50 basis points)
 */
export const FEE_BASIS_POINTS = 50;

/**
 * Basis points divisor
 */
export const BASIS_POINTS_DIVISOR = 10000;

/**
 * Calculate platform fee
 */
export function calculatePlatformFee(amount: number): number {
  return (amount * FEE_BASIS_POINTS) / BASIS_POINTS_DIVISOR;
}

/**
 * Calculate net amount after fee
 */
export function calculateNetAmount(amount: number): number {
  return amount - calculatePlatformFee(amount);
}

// ============================================================================
// TRADE LIMITS
// ============================================================================

/**
 * Minimum trade amount per currency (in smallest units)
 */
export const MIN_TRADE_AMOUNTS: Record<string, number> = {
  SUI: 100_000_000,    // 0.1 SUI
  USDT: 100_000,       // 0.1 USDT
  USDC: 100_000,       // 0.1 USDC
};

/**
 * Maximum timeout (30 days in ms)
 */
export const MAX_TIMEOUT_MS = 2_592_000_000;

/**
 * Minimum timeout (1 hour in ms)
 */
export const MIN_TIMEOUT_MS = 3_600_000;

/**
 * Pending trade timeout (10 minutes in ms)
 * Seller must lock funds within this time after buyer accepts
 */
export const PENDING_TRADE_TIMEOUT_MS = 600_000;

// ============================================================================
// NETWORK CONFIGURATION
// ============================================================================

/**
 * Current network
 */
export const NETWORK = "testnet";

/**
 * RPC URL
 */
export const RPC_URL = `https://fullnode.${NETWORK}.sui.io:443`;
