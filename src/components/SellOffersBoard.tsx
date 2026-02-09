// components/SellOffersBoard.tsx - Multi-Currency Support Version
import { useEffect, useState } from "react";
import { Transaction } from "@mysten/sui/transactions";
import {
  useSignAndExecuteTransaction,
  useCurrentAccount,
} from "@mysten/dapp-kit";
import { SuiClient, getFullnodeUrl } from "@mysten/sui/client";
import type { CurrencyConfig } from "../lib/constants";
import {
  PACKAGE_ID,
  CLOCK_ID,
  SUPPORTED_CURRENCIES,
  getCurrencyByType,
  formatCurrencyAmount,
  toCurrencyUnits,
  estimateUsdValue,
  DEFAULT_PRICES_USD,
  PENDING_TRADE_TIMEOUT_MS,
} from "../lib/constants";
import { useTheme } from "../context/ThemeContext";

const client = new SuiClient({ url: getFullnodeUrl("testnet") });

// Responsive hook
function useIsMobile() {
  const [isMobile, setIsMobile] = useState(window.innerWidth < 768);
  useEffect(() => {
    const handleResize = () => setIsMobile(window.innerWidth < 768);
    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, []);
  return isMobile;
}

interface SellOffer {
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
  currencyType: string;
  currency: CurrencyConfig;
}

interface BuyerPendingTrade {
  id: string;
  offerId: string;
  seller: string;
  buyer: string;
  amount: string;
  state: number;
  acceptedAt: string;
  currencyType: string;
  currency: CurrencyConfig;
}

export default function SellOffersBoard() {
  const account = useCurrentAccount();
  const { mutate: signAndExecute } = useSignAndExecuteTransaction();
  const [offers, setOffers] = useState<SellOffer[]>([]);
  const [myPendingTrades, setMyPendingTrades] = useState<BuyerPendingTrade[]>([]);
  const [loading, setLoading] = useState(false);
  const [selectedOffer, setSelectedOffer] = useState<string | null>(null);
  const [tradeAmount, setTradeAmount] = useState("");
  const [currencyFilter, setCurrencyFilter] = useState<string>("ALL");
  const isMobile = useIsMobile();
  const { darkMode, colors } = useTheme();
  const [, forceUpdate] = useState(0); // For countdown refresh

  useEffect(() => {
    fetchSellOffers();
    if (account) fetchMyPendingTrades();
    const interval = setInterval(() => {
      fetchSellOffers();
      if (account) fetchMyPendingTrades();
    }, 10000);
    return () => clearInterval(interval);
  }, [account]);

  // Countdown refresh every second when there are pending trades
  useEffect(() => {
    if (myPendingTrades.length > 0) {
      const countdownInterval = setInterval(() => forceUpdate(n => n + 1), 1000);
      return () => clearInterval(countdownInterval);
    }
  }, [myPendingTrades.length]);

  async function fetchSellOffers() {
    setLoading(true);
    try {
      // Query OfferCreated events for all supported currencies
      const allOffers: SellOffer[] = [];

      for (const [symbol] of Object.entries(SUPPORTED_CURRENCIES)) {
        try {
          const result = await client.queryEvents({
            query: {
              MoveEventType: `${PACKAGE_ID}::sell_offers::OfferCreated`,
            },
            limit: 50,
            order: "descending",
          });

          const offerPromises = result.data.map(async (event: any) => {
            const offerId = event.parsedJson.offer_id;
            try {
              const obj = await client.getObject({
                id: offerId,
                options: { showContent: true, showType: true },
              });

              if (obj.data?.content && "fields" in obj.data.content) {
                const fields = obj.data.content.fields as any;
                const objType = obj.data.type || "";

                // Extract currency type from object type
                // Format: PACKAGE_ID::sell_offers::SellOffer<CURRENCY_TYPE>
                let currencyType = "0x2::sui::SUI";
                const typeMatch = objType.match(/<(.+)>/);
                if (typeMatch) {
                  currencyType = typeMatch[1];
                }

                const currency = getCurrencyByType(currencyType) || SUPPORTED_CURRENCIES.SUI;

                return {
                  id: offerId,
                  seller: fields.seller || "",
                  totalAmount: fields.total_amount || "0",
                  remainingAmount: fields.remaining_amount || "0",
                  pricePerToken: fields.price_per_token || fields.price_per_sui || "",
                  paymentDetails: fields.payment_details || "",
                  minTradeAmount: fields.min_trade_amount || "0",
                  maxTradeAmount: fields.max_trade_amount || "0",
                  createdAt: fields.created_at || "0",
                  expiresAt: fields.expires_at || "0",
                  isActive: fields.is_active || false,
                  sellerIsVendor: fields.seller_is_vendor || false,
                  totalTradesCompleted: fields.total_trades_completed || 0,
                  currencyType,
                  currency,
                };
              }
            } catch (err) {
              console.error("Error fetching offer:", offerId, err);
            }
            return null;
          });

          const fetchedOffers = (await Promise.all(offerPromises)).filter(
            Boolean
          ) as SellOffer[];
          allOffers.push(...fetchedOffers);
        } catch (err) {
          console.error(`Error fetching ${symbol} offers:`, err);
        }
      }

      // Remove duplicates and filter active offers
      const uniqueOffers = Array.from(
        new Map(allOffers.map((o) => [o.id, o])).values()
      );
      setOffers(
        uniqueOffers.filter((o) => o.isActive && Number(o.remainingAmount) > 0)
      );
    } catch (err) {
      console.error("Error fetching sell offers:", err);
    }
    setLoading(false);
  }

  // Fetch pending trades where current user is the buyer
  async function fetchMyPendingTrades() {
    if (!account) return;
    try {
      const result = await client.queryEvents({
        query: {
          MoveEventType: `${PACKAGE_ID}::sell_offers::OfferAccepted`,
        },
        limit: 100,
        order: "descending",
      });

      console.log("=== BUYER PENDING TRADES DEBUG ===");
      console.log("Total OfferAccepted events:", result.data.length);
      console.log("My address:", account.address);

      // Log first few events to debug
      result.data.slice(0, 5).forEach((event: any, i: number) => {
        console.log(`Event ${i}:`, {
          buyer: event.parsedJson?.buyer,
          seller: event.parsedJson?.seller,
          trade_id: event.parsedJson?.trade_id,
        });
      });

      // Case-insensitive comparison for addresses
      const myEvents = result.data.filter((event: any) =>
        event.parsedJson?.buyer?.toLowerCase() === account.address.toLowerCase()
      );
      console.log("Events matching my address:", myEvents.length);

      const tradePromises = myEvents.map(async (event: any) => {
        const tradeId = event.parsedJson.trade_id;
        console.log("Fetching trade object:", tradeId);
        try {
          const obj = await client.getObject({
            id: tradeId,
            options: { showContent: true, showType: true },
          });

          if (!obj.data) {
            console.log("Trade object not found:", tradeId);
            return null;
          }

          if (obj.data?.content && "fields" in obj.data.content) {
            const fields = obj.data.content.fields as any;
            const objType = obj.data.type || "";

            console.log("Trade fields:", {
              id: tradeId,
              state: fields.state,
              accepted_at: fields.accepted_at,
              created_at: fields.created_at
            });

            // Extract currency type from object type
            let currencyType = "0x2::sui::SUI";
            const typeMatch = objType.match(/<(.+)>/);
            if (typeMatch) currencyType = typeMatch[1];

            const currency = getCurrencyByType(currencyType) || SUPPORTED_CURRENCIES.SUI;

            return {
              id: tradeId,
              offerId: fields.offer_id || "",
              seller: fields.seller || "",
              buyer: fields.buyer || "",
              amount: fields.amount || "0",
              state: Number(fields.state) || 0,
              acceptedAt: fields.accepted_at || fields.created_at || "0",
              currencyType,
              currency,
            };
          }
        } catch (err) {
          console.error("Error fetching trade:", tradeId, err);
        }
        return null;
      });

      const allTrades = (await Promise.all(tradePromises)).filter(Boolean) as BuyerPendingTrade[];
      console.log("All trades fetched:", allTrades.length);

      // Filter for pending trades (state = 0) - seller hasn't locked yet
      const pendingTrades = allTrades.filter(t => t.state === 0);
      console.log("Pending trades (state=0):", pendingTrades.length);
      console.log("=== END DEBUG ===");

      setMyPendingTrades(pendingTrades);
    } catch (err) {
      console.error("Error fetching pending trades:", err);
    }
  }

  // Helper functions for countdown
  function isPendingTradeExpired(trade: BuyerPendingTrade): boolean {
    const acceptedAt = Number(trade.acceptedAt);
    return Date.now() > acceptedAt + PENDING_TRADE_TIMEOUT_MS;
  }

  function getPendingTradeRemainingTime(trade: BuyerPendingTrade): number {
    const acceptedAt = Number(trade.acceptedAt);
    const expiresAt = acceptedAt + PENDING_TRADE_TIMEOUT_MS;
    const remaining = expiresAt - Date.now();
    return Math.max(0, Math.floor(remaining / 1000));
  }

  async function cancelExpiredTrade(trade: BuyerPendingTrade) {
    if (!account) return;

    const tx = new Transaction();
    tx.moveCall({
      target: `${PACKAGE_ID}::sell_offers::cancel_expired_pending_trade`,
      typeArguments: [trade.currencyType],
      arguments: [
        tx.object(trade.id),
        tx.object(CLOCK_ID),
      ],
    });

    signAndExecute(
      { transaction: tx },
      {
        onSuccess: () => {
          alert("Expired trade cancelled.");
          fetchMyPendingTrades();
        },
        onError: (err) => alert("Error: " + err.message),
      }
    );
  }

  async function acceptOffer(offer: SellOffer) {
    if (!account || !tradeAmount) {
      alert("Please enter trade amount!");
      return;
    }

    const tradeAmountUnits = toCurrencyUnits(Number(tradeAmount), offer.currency);

    const tx = new Transaction();
    // Updated: accept_sell_offer no longer takes registry parameter
    // New signature: accept_sell_offer<T>(offer, trade_amount, clock, ctx)
    tx.moveCall({
      target: `${PACKAGE_ID}::sell_offers::accept_sell_offer`,
      typeArguments: [offer.currencyType],
      arguments: [
        tx.object(offer.id),
        tx.pure.u64(tradeAmountUnits),
        tx.object(CLOCK_ID),
      ],
    });

    signAndExecute(
      { transaction: tx },
      {
        onSuccess: (res) => {
          alert(
            `Offer accepted! Waiting for seller to lock ${offer.currency.symbol} funds.\n\n` +
            `The seller has 10 minutes to lock the funds, or the trade will be automatically cancelled.\n\n` +
            `Digest: ${res.digest}`
          );
          setSelectedOffer(null);
          setTradeAmount("");
          fetchSellOffers();
          // Refresh pending trades after a short delay to allow blockchain indexing
          setTimeout(() => fetchMyPendingTrades(), 2000);
        },
        onError: (err) => {
          alert("Error: " + err.message);
        },
      }
    );
  }

  const formatTime = (timestamp: string) => {
    const date = new Date(Number(timestamp));
    return date.toLocaleString();
  };

  const isExpired = (expiresAt: string) => {
    return Date.now() > Number(expiresAt);
  };

  // Filter offers by currency
  const filteredOffers =
    currencyFilter === "ALL"
      ? offers
      : offers.filter((o) => o.currency.symbol === currencyFilter);

  return (
    <div style={{ color: colors.text, transition: "all 0.3s" }}>
      <div
        style={{
          display: "flex",
          flexDirection: isMobile ? "column" : "row",
          justifyContent: "space-between",
          alignItems: isMobile ? "stretch" : "center",
          marginBottom: isMobile ? "12px" : "20px",
          gap: isMobile ? "8px" : "10px",
        }}
      >
        <h2 style={{ margin: 0, fontSize: isMobile ? "18px" : "24px", color: colors.text }}>Sell Offers {isMobile ? "" : "(Multi-Currency)"}</h2>
        <div style={{ display: "flex", gap: isMobile ? "6px" : "10px", alignItems: "center", flexWrap: "wrap" }}>
          {/* Currency Filter */}
          <select
            value={currencyFilter}
            onChange={(e) => setCurrencyFilter(e.target.value)}
            style={{
              padding: isMobile ? "6px 10px" : "8px 16px",
              borderRadius: "6px",
              border: `1px solid ${colors.inputBorder}`,
              fontSize: isMobile ? "12px" : "14px",
              cursor: "pointer",
              flex: isMobile ? "1" : "none",
              backgroundColor: colors.inputBg,
              color: colors.text,
            }}
          >
            <option value="ALL">All Currencies</option>
            {Object.entries(SUPPORTED_CURRENCIES).map(([symbol, config]) => (
              <option key={symbol} value={symbol}>
                {config.icon} {symbol}
              </option>
            ))}
          </select>
          <button
            onClick={fetchSellOffers}
            style={{
              padding: isMobile ? "6px 12px" : "8px 16px",
              backgroundColor: "#6b7280",
              color: "white",
              border: "none",
              borderRadius: "6px",
              cursor: "pointer",
              fontSize: isMobile ? "12px" : "14px",
            }}
          >
            {isMobile ? "🔄" : "Refresh"}
          </button>
        </div>
      </div>

      {/* Currency Legend */}
      <div
        style={{
          display: "flex",
          gap: isMobile ? "6px" : "15px",
          marginBottom: isMobile ? "12px" : "20px",
          flexWrap: "wrap",
        }}
      >
        {Object.entries(SUPPORTED_CURRENCIES).map(([symbol, config]) => {
          const count = offers.filter(
            (o) => o.currency.symbol === symbol
          ).length;
          return (
            <div
              key={symbol}
              style={{
                display: "flex",
                alignItems: "center",
                gap: isMobile ? "4px" : "6px",
                padding: isMobile ? "4px 8px" : "6px 12px",
                backgroundColor: darkMode ? config.color + "30" : config.color + "20",
                borderRadius: "20px",
                fontSize: isMobile ? "11px" : "13px",
              }}
            >
              <span>{config.icon}</span>
              <span style={{ fontWeight: "600", color: config.color }}>
                {symbol}
              </span>
              <span
                style={{
                  backgroundColor: config.color,
                  color: "white",
                  padding: isMobile ? "1px 6px" : "2px 8px",
                  borderRadius: "10px",
                  fontSize: isMobile ? "10px" : "11px",
                }}
              >
                {count}
              </span>
            </div>
          );
        })}
      </div>

      <div
        style={{
          padding: isMobile ? "10px" : "15px",
          backgroundColor: darkMode ? "#1e3a5f" : "#f0f9ff",
          border: "1px solid #3b82f6",
          borderRadius: "8px",
          marginBottom: isMobile ? "12px" : "20px",
          fontSize: isMobile ? "12px" : "14px",
          color: darkMode ? "#93c5fd" : "#1e40af",
        }}
      >
        <strong>How it works:</strong> {isMobile
          ? "Non-custodial offers. Sellers only lock when you accept."
          : "These are non-custodial offers supporting multiple currencies (SUI, USDT, USDC). Sellers list tokens without locking funds. When you accept, the seller will lock only the exact amount you want in a new escrow."}
      </div>

      {/* Buyer's Pending Trades - Waiting for seller to lock */}
      {myPendingTrades.length > 0 && (
        <div style={{ marginBottom: "25px" }}>
          <h3 style={{
            color: darkMode ? "#fbbf24" : "#f59e0b",
            marginBottom: "15px",
            display: "flex",
            alignItems: "center",
            gap: "8px",
          }}>
            Your Pending Trades ({myPendingTrades.length})
          </h3>
          <div style={{
            padding: "12px",
            backgroundColor: darkMode ? "#422006" : "#fef3c7",
            border: `2px solid ${darkMode ? "#fbbf24" : "#f59e0b"}`,
            borderRadius: "8px",
            marginBottom: "15px",
            fontSize: "13px",
            color: darkMode ? "#fcd34d" : "#92400e",
          }}>
            <strong>Waiting for Seller:</strong> The seller has 10 minutes to lock their crypto.
            If they don't, the trade will expire and you can cancel it.
          </div>
          <div style={{ display: "grid", gap: "12px" }}>
            {myPendingTrades.map((trade) => {
              const currency = trade.currency;
              const tradeAmountDisplay = formatCurrencyAmount(trade.amount, currency);
              const isExpired = isPendingTradeExpired(trade);
              const remainingSeconds = getPendingTradeRemainingTime(trade);
              const remainingMinutes = Math.floor(remainingSeconds / 60);
              const remainingSecs = remainingSeconds % 60;

              return (
                <div
                  key={trade.id}
                  style={{
                    padding: "16px",
                    backgroundColor: colors.cardBg,
                    border: `2px solid ${isExpired ? "#ef4444" : currency.color}`,
                    borderRadius: "8px",
                    opacity: isExpired ? 0.7 : 1,
                  }}
                >
                  <div style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    flexWrap: "wrap",
                    gap: "10px",
                    marginBottom: "12px",
                  }}>
                    <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                      <span style={{
                        padding: "4px 10px",
                        backgroundColor: currency.color,
                        color: "white",
                        borderRadius: "12px",
                        fontSize: "12px",
                        fontWeight: "600",
                      }}>
                        {currency.icon} {currency.symbol}
                      </span>
                      <span style={{
                        fontWeight: "600",
                        fontSize: "18px",
                        color: isExpired ? colors.textMuted : currency.color,
                      }}>
                        {tradeAmountDisplay} {currency.symbol}
                      </span>
                    </div>

                    {/* Countdown Timer */}
                    <div style={{
                      padding: "6px 12px",
                      backgroundColor: isExpired
                        ? (darkMode ? "#450a0a" : "#fee2e2")
                        : remainingSeconds < 120
                        ? (darkMode ? "#450a0a" : "#fee2e2")
                        : (darkMode ? "#422006" : "#fef3c7"),
                      color: isExpired || remainingSeconds < 120
                        ? (darkMode ? "#fca5a5" : "#991b1b")
                        : (darkMode ? "#fcd34d" : "#92400e"),
                      borderRadius: "8px",
                      fontWeight: "700",
                      fontSize: "14px",
                    }}>
                      {isExpired ? "EXPIRED" : `${remainingMinutes}:${remainingSecs.toString().padStart(2, "0")} left`}
                    </div>
                  </div>

                  <div style={{ fontSize: "13px", color: colors.textMuted, marginBottom: "10px" }}>
                    Seller: {trade.seller.slice(0, 16)}...
                  </div>

                  {isExpired && (
                    <button
                      onClick={() => cancelExpiredTrade(trade)}
                      style={{
                        width: "100%",
                        padding: "10px",
                        backgroundColor: "#ef4444",
                        color: "white",
                        border: "none",
                        borderRadius: "6px",
                        cursor: "pointer",
                        fontWeight: "600",
                      }}
                    >
                      Cancel Expired Trade
                    </button>
                  )}

                  {!isExpired && (
                    <div style={{
                      padding: "10px",
                      backgroundColor: darkMode ? "#1e3a5f" : "#dbeafe",
                      borderRadius: "6px",
                      textAlign: "center",
                      fontSize: "13px",
                      color: darkMode ? "#93c5fd" : "#1e40af",
                    }}>
                      Waiting for seller to lock funds...
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {loading && <p style={{ color: colors.textMuted }}>Loading offers...</p>}
      {!loading && filteredOffers.length === 0 && (
        <p style={{ textAlign: "center", padding: "40px", color: colors.textMuted }}>
          No active sell offers found
          {currencyFilter !== "ALL" ? ` for ${currencyFilter}` : ""}. Check back
          soon!
        </p>
      )}

      <div style={{ display: "grid", gap: isMobile ? "12px" : "20px" }}>
        {filteredOffers.map((offer) => {
          const expired = isExpired(offer.expiresAt);
          const isMyOffer = account?.address === offer.seller;
          const currency = offer.currency;
          const displayAmount = formatCurrencyAmount(
            offer.remainingAmount,
            currency
          );
          const totalDisplay = formatCurrencyAmount(
            offer.totalAmount,
            currency
          );
          const minDisplay = formatCurrencyAmount(
            offer.minTradeAmount,
            currency
          );
          const maxDisplay = formatCurrencyAmount(
            offer.maxTradeAmount,
            currency
          );
          const usdValue = estimateUsdValue(offer.remainingAmount, currency);

          return (
            <div
              key={offer.id}
              style={{
                padding: isMobile ? "12px" : "20px",
                backgroundColor: colors.cardBg,
                border: `2px solid ${expired ? "#ef4444" : currency.color}`,
                borderRadius: "8px",
                boxShadow: darkMode ? "0 2px 4px rgba(0,0,0,0.3)" : "0 2px 4px rgba(0,0,0,0.1)",
                opacity: expired ? 0.6 : 1,
              }}
            >
              <div
                style={{
                  display: "flex",
                  flexDirection: isMobile ? "column" : "row",
                  justifyContent: "space-between",
                  marginBottom: isMobile ? "10px" : "15px",
                  gap: isMobile ? "6px" : "8px",
                }}
              >
                <div style={{ display: "flex", gap: isMobile ? "4px" : "10px", flexWrap: "wrap" }}>
                  {/* Currency Badge */}
                  <span
                    style={{
                      padding: isMobile ? "3px 8px" : "4px 12px",
                      backgroundColor: currency.color,
                      color: "white",
                      borderRadius: "12px",
                      fontSize: isMobile ? "11px" : "13px",
                      fontWeight: "600",
                      display: "flex",
                      alignItems: "center",
                      gap: "4px",
                    }}
                  >
                    {currency.icon} {currency.symbol}
                  </span>
                  <span
                    style={{
                      padding: isMobile ? "3px 8px" : "4px 12px",
                      backgroundColor: expired
                        ? (darkMode ? "#450a0a" : "#fee2e2")
                        : (darkMode ? "#064e3b" : "#dcfce7"),
                      color: expired
                        ? (darkMode ? "#fca5a5" : "#991b1b")
                        : (darkMode ? "#6ee7b7" : "#166534"),
                      borderRadius: "12px",
                      fontSize: isMobile ? "11px" : "13px",
                      fontWeight: "500",
                    }}
                  >
                    {expired ? "Expired" : "Active"}
                  </span>
                  {offer.sellerIsVendor && (
                    <span
                      style={{
                        padding: isMobile ? "3px 8px" : "4px 12px",
                        backgroundColor: darkMode ? "#1e3a5f" : "#dbeafe",
                        color: darkMode ? "#93c5fd" : "#1e40af",
                        borderRadius: "12px",
                        fontSize: isMobile ? "11px" : "13px",
                        fontWeight: "500",
                      }}
                    >
                      {isMobile ? "Vendor ✓" : "Verified Vendor"}
                    </span>
                  )}
                  {isMyOffer && (
                    <span
                      style={{
                        padding: isMobile ? "3px 8px" : "4px 12px",
                        backgroundColor: darkMode ? "#422006" : "#fef3c7",
                        color: darkMode ? "#fcd34d" : "#92400e",
                        borderRadius: "12px",
                        fontSize: isMobile ? "11px" : "13px",
                        fontWeight: "500",
                      }}
                    >
                      Your Offer
                    </span>
                  )}
                </div>
                <div style={{ fontSize: isMobile ? "10px" : "12px", color: colors.textMuted }}>
                  Trades: {offer.totalTradesCompleted}
                </div>
              </div>

              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: isMobile ? "1fr" : "1fr 1fr 1fr",
                  gap: isMobile ? "8px" : "15px",
                  marginBottom: isMobile ? "10px" : "15px",
                }}
              >
                <div>
                  <div
                    style={{
                      fontSize: isMobile ? "11px" : "12px",
                      color: colors.textMuted,
                      marginBottom: "4px",
                    }}
                  >
                    Available
                  </div>
                  <div
                    style={{
                      fontSize: isMobile ? "16px" : "20px",
                      fontWeight: "600",
                      color: currency.color,
                    }}
                  >
                    {displayAmount} {currency.symbol}
                  </div>
                  <div style={{ fontSize: isMobile ? "10px" : "11px", color: colors.textMuted }}>
                    of {totalDisplay} {currency.symbol} • ~${usdValue.toFixed(2)}
                  </div>
                </div>
                <div>
                  <div
                    style={{
                      fontSize: isMobile ? "11px" : "12px",
                      color: colors.textMuted,
                      marginBottom: "4px",
                    }}
                  >
                    Price
                  </div>
                  <div
                    style={{
                      fontSize: isMobile ? "14px" : "18px",
                      fontWeight: "600",
                      color: "#3b82f6",
                    }}
                  >
                    {offer.pricePerToken}
                  </div>
                </div>
                <div>
                  <div
                    style={{
                      fontSize: isMobile ? "11px" : "12px",
                      color: colors.textMuted,
                      marginBottom: "4px",
                    }}
                  >
                    Trade Range
                  </div>
                  <div style={{ fontSize: isMobile ? "12px" : "14px", fontWeight: "500", color: colors.text }}>
                    {minDisplay} - {maxDisplay} {currency.symbol}
                  </div>
                </div>
              </div>

              <div
                style={{
                  padding: "12px",
                  backgroundColor: darkMode ? "#2a2a4a" : "#f9fafb",
                  borderRadius: "6px",
                  marginBottom: "15px",
                }}
              >
                <div
                  style={{
                    fontSize: "12px",
                    color: colors.textMuted,
                    marginBottom: "4px",
                  }}
                >
                  Payment Details
                </div>
                <div style={{ fontSize: "14px", color: colors.text }}>{offer.paymentDetails}</div>
              </div>

              <div
                style={{
                  display: "flex",
                  gap: "10px",
                  fontSize: "12px",
                  color: colors.textMuted,
                  marginBottom: "15px",
                  flexWrap: "wrap",
                }}
              >
                <div>Seller: {offer.seller.slice(0, 10)}...</div>
                <div>Listed: {formatTime(offer.createdAt)}</div>
                <div>Expires: {formatTime(offer.expiresAt)}</div>
              </div>

              {!isMyOffer && !expired && selectedOffer !== offer.id && (
                <button
                  onClick={() => setSelectedOffer(offer.id)}
                  style={{
                    width: "100%",
                    padding: "12px",
                    backgroundColor: currency.color,
                    color: "white",
                    border: "none",
                    borderRadius: "6px",
                    cursor: "pointer",
                    fontWeight: "600",
                    fontSize: "15px",
                  }}
                >
                  Buy {currency.symbol} {currency.icon}
                </button>
              )}

              {selectedOffer === offer.id && (
                <div
                  style={{
                    padding: "15px",
                    backgroundColor: darkMode ? currency.color + "25" : currency.color + "15",
                    border: `2px solid ${currency.color}`,
                    borderRadius: "8px",
                  }}
                >
                  <div style={{ marginBottom: "10px", fontWeight: "600", color: colors.text }}>
                    How much {currency.symbol} do you want to buy?
                  </div>
                  <div style={{ marginBottom: "10px" }}>
                    <input
                      type="text"
                      value={tradeAmount}
                      onChange={(e) => setTradeAmount(e.target.value)}
                      placeholder={`Min: ${minDisplay} ${currency.symbol}`}
                      style={{
                        width: "100%",
                        padding: "10px",
                        borderRadius: "6px",
                        border: `1px solid ${colors.inputBorder}`,
                        fontSize: "14px",
                        backgroundColor: colors.inputBg,
                        color: colors.text,
                      }}
                    />
                    <div
                      style={{
                        fontSize: "12px",
                        color: colors.textMuted,
                        marginTop: "5px",
                      }}
                    >
                      Available: {displayAmount} {currency.symbol}
                    </div>
                    {tradeAmount && (
                      <div
                        style={{
                          fontSize: "12px",
                          color: "#3b82f6",
                          marginTop: "4px",
                        }}
                      >
                        Est. value: $
                        {(
                          Number(tradeAmount) *
                          (DEFAULT_PRICES_USD[currency.symbol] || 1)
                        ).toFixed(2)}{" "}
                        USD
                      </div>
                    )}
                  </div>
                  <div style={{ display: "flex", gap: "10px" }}>
                    <button
                      onClick={() => acceptOffer(offer)}
                      style={{
                        flex: 1,
                        padding: "10px",
                        backgroundColor: currency.color,
                        color: "white",
                        border: "none",
                        borderRadius: "6px",
                        cursor: "pointer",
                        fontWeight: "600",
                      }}
                    >
                      Confirm Accept
                    </button>
                    <button
                      onClick={() => {
                        setSelectedOffer(null);
                        setTradeAmount("");
                      }}
                      style={{
                        padding: "10px 20px",
                        backgroundColor: "#6b7280",
                        color: "white",
                        border: "none",
                        borderRadius: "6px",
                        cursor: "pointer",
                      }}
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              )}

              {isMyOffer && (
                <div
                  style={{
                    padding: "12px",
                    backgroundColor: darkMode ? "#422006" : "#fef3c7",
                    borderRadius: "6px",
                    textAlign: "center",
                    fontSize: "13px",
                    color: darkMode ? "#fcd34d" : "#92400e",
                  }}
                >
                  This is your offer. Go to "My Sell Offers" to manage it.
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
