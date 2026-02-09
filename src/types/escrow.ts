// types/escrow.ts - Comprehensive type definitions for the P2P Escrow system

// ============================================================================
// ESCROW PROTOCOL TYPES
// ============================================================================

/**
 * Escrow state constants
 * These match the backend smart contract states
 */
export const ESCROW_STATES = {
  CREATED: 0,        // Initial state, waiting for vendor acceptance
  ACCEPTED: 1,       // Vendor accepted the trade
  PAYMENT_SENT: 2,   // Vendor marked payment sent via off-chain
  RELEASED: 3,       // Buyer confirmed receipt, funds transferred to vendor
  REFUNDED: 4,       // Funds returned to buyer
  DISPUTED: 5,       // Trade under admin review
} as const;

/**
 * Human-readable labels for escrow states
 */
export const ESCROW_STATE_LABELS: Record<number, string> = {
  [ESCROW_STATES.CREATED]: "Created",
  [ESCROW_STATES.ACCEPTED]: "Accepted",
  [ESCROW_STATES.PAYMENT_SENT]: "Payment Sent",
  [ESCROW_STATES.RELEASED]: "Released",
  [ESCROW_STATES.REFUNDED]: "Refunded",
  [ESCROW_STATES.DISPUTED]: "Disputed",
};

/**
 * Main escrow data structure
 */
export interface Escrow<T = string> {
  id: string;
  buyer: string;
  vendor: string | null;
  amount: T;
  state: number;
  timeoutMs: string;
  createdAt: string;
  paymentDetails: string;
  fiatAmount: string;
  paymentSentAt: string | null;
}

/**
 * Extended escrow details with computed fields
 */
export interface EscrowDetails extends Escrow {
  isTimeoutExpired: boolean;
  remainingTime: number;
  stateLabel: string;
}

// ============================================================================
// SELL OFFERS TYPES
// ============================================================================

/**
 * Sell offer state constants
 */
export const OFFER_TRADE_STATES = {
  PENDING: 0,      // Pending seller to lock funds
  LOCKED: 1,       // Funds locked in escrow
  COMPLETED: 2,    // Trade completed
  CANCELLED: 3,    // Trade cancelled
} as const;

/**
 * Main sell offer data structure
 */
export interface SellOffer {
  id: string;
  seller: string;
  totalAmount: string;
  remainingAmount: string;
  pricePerToken: string;
  paymentDetails: string;
  minTradeAmount: string;
  maxTradeAmount: string;
  createdAt: string;
  expiresAt: string;
  isActive: boolean;
  sellerIsVendor: boolean;
  totalTradesCompleted: number;
}

/**
 * Offer trade tracking structure
 */
export interface OfferTrade {
  id: string;
  offerId: string;
  seller: string;
  buyer: string;
  amount: string;
  escrowId: string | null;
  state: number;
  createdAt: string;
}

/**
 * Extended sell offer with computed fields
 */
export interface SellOfferDetails extends SellOffer {
  isExpired: boolean;
  availablePercentage: number;
  stateLabel: string;
}

// ============================================================================
// MESSAGING TYPES
// ============================================================================

/**
 * Message thread type constants
 */
export const THREAD_TYPES = {
  ESCROW: 0,  // Message thread for escrow trade
  OFFER: 1,   // Message thread for offer trade
} as const;

/**
 * Individual message structure
 */
export interface Message {
  sender: string;
  content: string;
  timestamp: string;
  isSystem: boolean;
}

/**
 * Message thread structure
 */
export interface MessageThread {
  id: string;
  tradeId: string;
  threadType: number;
  participantA: string;  // Buyer in escrow, Buyer in offer
  participantB: string;  // Vendor in escrow, Seller in offer
  messages: Message[];
  createdAt: string;
  lastMessageAt: string;
  unreadCountA: number;
  unreadCountB: number;
}

/**
 * Extended message thread with computed fields
 */
export interface MessageThreadDetails extends MessageThread {
  unreadCount: number;  // Unread count for current user
  otherParticipant: string;
  otherParticipantName: string;
}

/**
 * Message input data
 */
export interface MessageInput {
  threadId: string;
  content: string;
}

// ============================================================================
// VENDOR REGISTRY TYPES
// ============================================================================

/**
 * Vendor information structure
 */
export interface VendorInfo {
  address: string;
  stake: string;
  activeTrades: number;
  totalCompleted: number;
  totalDisputed: number;
  isActive: boolean;
}

/**
 * Extended vendor info with computed metrics
 */
export interface VendorDetails extends VendorInfo {
  successRate: number;
  disputeRate: number;
  isEligible: boolean;
  reputation: "Excellent" | "Good" | "Fair" | "Poor";
}

/**
 * Vendor registry configuration
 */
export interface VendorRegistry {
  minStake: string;
  paused: boolean;
  totalVendors: number;
}

// ============================================================================
// EVENT TYPES
// ============================================================================

/**
 * Trade created event
 */
export interface TradeCreatedEvent {
  escrowId: string;
  buyer: string;
  amount: string;
  timeout: string;
  fiatAmount: string;
  timestamp: string;
}

/**
 * Trade accepted event
 */
export interface TradeAcceptedEvent {
  escrowId: string;
  vendor: string;
  timestamp: string;
}

/**
 * Payment sent event
 */
export interface PaymentSentEvent {
  escrowId: string;
  timestamp: string;
}

/**
 * Trade released event
 */
export interface TradeReleasedEvent {
  escrowId: string;
  vendor: string;
  amount: string;
  fee: string;
  timestamp: string;
}

/**
 * Trade refunded event
 */
export interface TradeRefundedEvent {
  escrowId: string;
  buyer: string;
  amount: string;
  reason: string;
  timestamp: string;
}

/**
 * Dispute opened event
 */
export interface DisputeOpenedEvent {
  escrowId: string;
  initiator: string;
  reason: string;
  timestamp: string;
}

/**
 * Dispute resolved event
 */
export interface DisputeResolvedEvent {
  escrowId: string;
  admin: string;
  resolution: "released" | "refunded";
  timestamp: string;
}

/**
 * Offer created event
 */
export interface OfferCreatedEvent {
  offerId: string;
  seller: string;
  totalAmount: string;
  pricePerToken: string;
  timestamp: string;
}

/**
 * Offer accepted event
 */
export interface OfferAcceptedEvent {
  tradeId: string;
  offerId: string;
  buyer: string;
  amount: string;
  timestamp: string;
}

/**
 * Offer trade locked event
 */
export interface OfferTradeLockedEvent {
  tradeId: string;
  escrowId: string;
  timestamp: string;
}

/**
 * Vendor staked event
 */
export interface VendorStakedEvent {
  vendor: string;
  amount: string;
  timestamp: string;
}

/**
 * Vendor slashed event
 */
export interface VendorSlashedEvent {
  vendor: string;
  amount: string;
  admin: string;
  reason: string;
  timestamp: string;
}

/**
 * Message thread created event
 */
export interface MessageThreadCreatedEvent {
  threadId: string;
  tradeId: string;
  threadType: number;
  participantA: string;
  participantB: string;
  timestamp: string;
}

/**
 * Message sent event
 */
export interface MessageSentEvent {
  threadId: string;
  tradeId: string;
  sender: string;
  content: string;
  isSystem: boolean;
  timestamp: string;
}

/**
 * Messages marked read event
 */
export interface MessagesMarkedReadEvent {
  threadId: string;
  participant: string;
  timestamp: string;
}

// ============================================================================
// TRANSACTION TYPES
// ============================================================================

/**
 * Transaction result
 */
export interface TransactionResult {
  digest: string;
  effects: {
    status: {
      status: "success" | "failure";
      error?: string;
    };
  };
  confirmedLocalExecution?: boolean;
}

/**
 * Transaction error
 */
export interface TransactionError {
  message: string;
  code?: string;
  details?: unknown;
}

// ============================================================================
// UI STATE TYPES
// ============================================================================

/**
 * Filter options for escrow list
 */
export type EscrowFilter =
  | "all"
  | "available"
  | "my-trades"
  | "active"
  | "completed"
  | "disputed";

/**
 * Filter options for sell offers
 */
export type OfferFilter =
  | "all"
  | "active"
  | "expired"
  | "my-offers"
  | "vendor-offers";

/**
 * Sort options
 */
export type SortOption =
  | "newest"
  | "oldest"
  | "amount-high"
  | "amount-low"
  | "price-high"
  | "price-low";

/**
 * Loading state
 */
export interface LoadingState {
  isLoading: boolean;
  operation?: string;
  progress?: number;
}

/**
 * Pagination state
 */
export interface PaginationState {
  page: number;
  limit: number;
  total: number;
  hasMore: boolean;
}

// ============================================================================
// UTILITY TYPES
// ============================================================================

/**
 * Network configuration
 */
export type Network = "mainnet" | "testnet" | "devnet" | "localnet";

/**
 * Coin type
 */
export type CoinType = "0x2::sui::SUI" | "0x2::usdt::USDT" | "0x2::usdc::USDC" | string;

/**
 * Address type
 */
export type Address = string;

/**
 * Object ID type
 */
export type ObjectId = string;

/**
 * Balance type (in smallest unit)
 */
export type Balance = string | number;

// ============================================================================
// MULTI-CURRENCY TYPES
// ============================================================================

/**
 * Supported currency symbols
 */
export type CurrencySymbol = "SUI" | "USDT" | "USDC";

/**
 * Currency configuration interface
 */
export interface CurrencyConfig {
  symbol: CurrencySymbol;
  name: string;
  decimals: number;
  typeArg: string;
  icon: string;
  color: string;
}

/**
 * Currency balance
 */
export interface CurrencyBalance {
  symbol: CurrencySymbol;
  balance: string;
  displayBalance: string;
  usdValue?: number;
}

/**
 * Price oracle data
 */
export interface PriceData {
  currency: CurrencySymbol;
  priceUsd: number;
  lastUpdate: number;
  isStale: boolean;
}

/**
 * Currency code mapping (for smart contract)
 */
export const CURRENCY_CODES = {
  SUI: 0,
  USDT: 1,
  USDC: 2,
} as const;

export type CurrencyCode = typeof CURRENCY_CODES[keyof typeof CURRENCY_CODES];

// ============================================================================
// CONSTANTS
// ============================================================================

/**
 * Minimum trade amount (0.1 SUI in MIST)
 */
export const MIN_TRADE_AMOUNT = 100_000_000;

/**
 * Minimum timeout (1 hour in milliseconds)
 */
export const MIN_TIMEOUT_MS = 3_600_000;

/**
 * Maximum timeout (30 days in milliseconds)
 */
export const MAX_TIMEOUT_MS = 2_592_000_000;

/**
 * Fee basis points (0.5% = 50 basis points)
 */
export const FEE_BASIS_POINTS = 50;

/**
 * Basis points divisor
 */
export const BASIS_POINTS_DIVISOR = 10_000;

/**
 * MIST per SUI
 */
export const MIST_PER_SUI = 1_000_000_000;

/**
 * Default gas budget
 */
export const DEFAULT_GAS_BUDGET = 100_000_000;

/**
 * Refresh interval (in milliseconds)
 */
export const REFRESH_INTERVAL = 8_000;

// ============================================================================
// HELPER FUNCTIONS
// ============================================================================

/**
 * Convert MIST to SUI
 */
export function mistToSui(mist: string | number): number {
  return Number(mist) / MIST_PER_SUI;
}

/**
 * Convert SUI to MIST
 */
export function suiToMist(sui: string | number): number {
  return Math.floor(Number(sui) * MIST_PER_SUI);
}

/**
 * Calculate fee amount
 */
export function calculateFee(amount: number): number {
  return (amount * FEE_BASIS_POINTS) / BASIS_POINTS_DIVISOR;
}

/**
 * Calculate net amount after fee
 */
export function calculateNetAmount(amount: number): number {
  return amount - calculateFee(amount);
}

/**
 * Format address for display
 */
export function formatAddress(address: string, chars: number = 10): string {
  if (address.length <= chars * 2) return address;
  return `${address.slice(0, chars)}...${address.slice(-chars)}`;
}

/**
 * Format timestamp
 * Handles various timestamp formats from Sui blockchain
 */
export function formatTimestamp(timestamp: string | number | any): string {
  let ts: number;

  // Handle object format (e.g., {fields: {value: "123"}} or just {value: "123"})
  if (typeof timestamp === 'object' && timestamp !== null) {
    if (timestamp.fields?.value !== undefined) {
      ts = Number(timestamp.fields.value);
    } else if (timestamp.value !== undefined) {
      ts = Number(timestamp.value);
    } else {
      // Try to extract any numeric value
      ts = Number(Object.values(timestamp)[0]);
    }
  } else {
    ts = Number(timestamp);
  }

  // Validate the timestamp
  if (isNaN(ts) || ts <= 0) {
    return "Just now";
  }

  return new Date(ts).toLocaleString();
}

/**
 * Check if timeout is expired
 */
export function isTimeoutExpired(createdAt: string, timeoutMs: string): boolean {
  const created = Number(createdAt);
  const timeout = Number(timeoutMs);
  return Date.now() > created + timeout;
}

/**
 * Calculate remaining time
 */
export function calculateRemainingTime(createdAt: string, timeoutMs: string): number {
  const created = Number(createdAt);
  const timeout = Number(timeoutMs);
  const remaining = created + timeout - Date.now();
  return Math.max(0, remaining);
}

/**
 * Format remaining time
 */
export function formatRemainingTime(ms: number): string {
  if (ms <= 0) return "Expired";

  const seconds = Math.floor(ms / 1000);
  const minutes = Math.floor(seconds / 60);
  const hours = Math.floor(minutes / 60);
  const days = Math.floor(hours / 24);

  if (days > 0) return `${days}d ${hours % 24}h`;
  if (hours > 0) return `${hours}h ${minutes % 60}m`;
  if (minutes > 0) return `${minutes}m ${seconds % 60}s`;
  return `${seconds}s`;
}

/**
 * Calculate vendor reputation
 */
export function calculateReputation(completed: number, disputed: number): VendorDetails["reputation"] {
  const total = completed + disputed;
  if (total === 0) return "Fair";

  const successRate = (completed / total) * 100;

  if (successRate >= 95) return "Excellent";
  if (successRate >= 85) return "Good";
  if (successRate >= 70) return "Fair";
  return "Poor";
}

/**
 * Validate trade amount
 */
export function validateTradeAmount(amount: number): { valid: boolean; error?: string } {
  if (amount < mistToSui(MIN_TRADE_AMOUNT)) {
    return {
      valid: false,
      error: `Minimum trade amount is ${mistToSui(MIN_TRADE_AMOUNT)} SUI`,
    };
  }
  return { valid: true };
}

/**
 * Validate timeout
 */
export function validateTimeout(timeoutMs: number): { valid: boolean; error?: string } {
  if (timeoutMs < MIN_TIMEOUT_MS) {
    return {
      valid: false,
      error: `Minimum timeout is ${MIN_TIMEOUT_MS / 3600000} hours`,
    };
  }
  if (timeoutMs > MAX_TIMEOUT_MS) {
    return {
      valid: false,
      error: `Maximum timeout is ${MAX_TIMEOUT_MS / 86400000} days`,
    };
  }
  return { valid: true };
}

/**
 * Validate payment details
 */
export function validatePaymentDetails(details: string): { valid: boolean; error?: string } {
  if (!details || details.trim().length === 0) {
    return {
      valid: false,
      error: "Payment details are required",
    };
  }
  if (details.length > 500) {
    return {
      valid: false,
      error: "Payment details must be less than 500 characters",
    };
  }
  return { valid: true };
}

/**
 * Validate fiat amount
 */
export function validateFiatAmount(amount: string): { valid: boolean; error?: string } {
  if (!amount || amount.trim().length === 0) {
    return {
      valid: false,
      error: "Fiat amount is required",
    };
  }
  if (amount.length > 100) {
    return {
      valid: false,
      error: "Fiat amount must be less than 100 characters",
    };
  }
  return { valid: true };
}
