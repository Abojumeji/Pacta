// components/TradeBoard.tsx
import { useEffect, useState } from "react";
import { Transaction } from "@mysten/sui/transactions";
import {
  useSignAndExecuteTransaction,
  useCurrentAccount,
} from "@mysten/dapp-kit";
import { SuiClient, getFullnodeUrl } from "@mysten/sui/client";
import {
  PACKAGE_ID,
  CLOCK_ID,
  VENDOR_REGISTRY_ID,
  MESSAGE_REGISTRY_ID,
  SUPPORTED_CURRENCIES,
  formatCurrencyAmount,
  getCurrencyByType,
} from "../lib/constants";
import type { CurrencyConfig } from "../lib/constants";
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

interface Trade {
  id: string;
  buyer: string;
  amount: string;
  state: number;
  fiatAmount: string;
  paymentDetails: string;
  createdAt: string;
  timeoutMs: string;
  currencyType: string; // Currency type argument (e.g., "0x2::sui::SUI")
}

export default function TradeBoard() {
  const account = useCurrentAccount();
  const { mutate: signAndExecute } = useSignAndExecuteTransaction();
  const [trades, setTrades] = useState<Trade[]>([]);
  const [loading, setLoading] = useState(false);
  const [filter, setFilter] = useState<"all" | "available">("available");
  const [currencyFilter, setCurrencyFilter] = useState<string>("all"); // "all" or currency symbol
  const isMobile = useIsMobile();
  const { darkMode, colors } = useTheme();

  useEffect(() => {
    fetchAllTrades();
    const interval = setInterval(fetchAllTrades, 10000); // Refresh every 10 seconds
    return () => clearInterval(interval);
  }, []);

  async function fetchAllTrades() {
    setLoading(true);
    try {
      // Query all Escrow objects (this gets shared objects)
      const result = await client.queryEvents({
        query: {
          MoveEventType: `${PACKAGE_ID}::escrow_protocol::TradeCreated`,
        },
        limit: 50,
        order: "descending",
      });

      const tradePromises = result.data.map(async (event: any) => {
        const escrowId = event.parsedJson.escrow_id;
        try {
          const obj = await client.getObject({
            id: escrowId,
            options: { showContent: true, showType: true },
          });

          if (obj.data?.content && "fields" in obj.data.content) {
            const fields = obj.data.content.fields as any;
            const amountValue =
              fields.amount?.fields?.value || fields.amount || "0";

            // Extract currency type from the object type (e.g., "0x...::escrow_protocol::Escrow<0x2::sui::SUI>")
            let currencyType = "0x2::sui::SUI"; // Default to SUI
            if (obj.data.type) {
              const typeMatch = obj.data.type.match(/<(.+)>/);
              if (typeMatch && typeMatch[1]) {
                currencyType = typeMatch[1];
              }
            }

            return {
              id: escrowId,
              buyer: fields.buyer || "",
              amount: amountValue,
              state: fields.state || 0,
              fiatAmount: fields.fiat_amount || "",
              paymentDetails: fields.payment_details || "",
              createdAt: fields.created_at || "0",
              timeoutMs: fields.timeout_ms || "0",
              currencyType,
            };
          }
        } catch (err) {
          console.error("Error fetching trade:", escrowId, err);
        }
        return null;
      });

      const allTrades = (await Promise.all(tradePromises)).filter(
        Boolean
      ) as Trade[];
      setTrades(allTrades);
    } catch (err) {
      console.error("Error fetching trades:", err);
    }
    setLoading(false);
  }

  async function acceptTrade(escrowId: string, currencyType: string) {
    if (!account) {
      alert("Please connect your wallet first!");
      return;
    }

    const tx = new Transaction();
    tx.moveCall({
      target: `${PACKAGE_ID}::escrow_protocol::accept_trade`,
      arguments: [
        tx.object(escrowId),
        tx.object(VENDOR_REGISTRY_ID),
        tx.object(MESSAGE_REGISTRY_ID),
        tx.object(CLOCK_ID),
      ],
      typeArguments: [currencyType],
    });

    signAndExecute(
      { transaction: tx },
      {
        onSuccess: (res) => {
          alert("Trade accepted! Digest: " + res.digest);
          fetchAllTrades();
        },
        onError: (err) => {
          alert("Error: " + err.message);
        },
      }
    );
  }

  // Filter by status and currency
  const filteredTrades = trades.filter((t) => {
    // Status filter
    if (filter === "available" && t.state !== 0) return false;

    // Currency filter
    if (currencyFilter !== "all") {
      const currency = getCurrencyByType(t.currencyType);
      if (!currency || currency.symbol !== currencyFilter) return false;
    }

    return true;
  });

  // Helper to get currency display info
  function getCurrencyDisplay(currencyType: string): CurrencyConfig {
    return getCurrencyByType(currencyType) || SUPPORTED_CURRENCIES.SUI;
  }

  return (
    <div style={{ marginTop: isMobile ? "15px" : "30px" }}>
      <div
        style={{
          display: "flex",
          flexDirection: isMobile ? "column" : "row",
          justifyContent: "space-between",
          alignItems: isMobile ? "stretch" : "center",
          marginBottom: isMobile ? "12px" : "20px",
          gap: isMobile ? "10px" : "0",
        }}
      >
        <h2 style={{ margin: 0, fontSize: isMobile ? "18px" : "24px", color: colors.text }}>🏪 Available Trades</h2>
        <div style={{
          display: "flex",
          gap: isMobile ? "6px" : "10px",
          alignItems: "center",
          flexWrap: "wrap",
        }}>
          {/* Currency Filter */}
          <select
            value={currencyFilter}
            onChange={(e) => setCurrencyFilter(e.target.value)}
            style={{
              padding: isMobile ? "6px 8px" : "8px 12px",
              borderRadius: "6px",
              border: `1px solid ${colors.inputBorder}`,
              fontWeight: "500",
              fontSize: isMobile ? "12px" : "14px",
              flex: isMobile ? "1" : "none",
              backgroundColor: colors.inputBg,
              color: colors.text,
            }}
          >
            <option value="all">All Currencies</option>
            {Object.values(SUPPORTED_CURRENCIES).map((currency) => (
              <option key={currency.symbol} value={currency.symbol}>
                {currency.icon} {currency.symbol}
              </option>
            ))}
          </select>
          {/* Status Filter */}
          <select
            value={filter}
            onChange={(e) => setFilter(e.target.value as any)}
            style={{
              padding: isMobile ? "6px 8px" : "8px 12px",
              borderRadius: "6px",
              border: `1px solid ${colors.inputBorder}`,
              fontSize: isMobile ? "12px" : "14px",
              flex: isMobile ? "1" : "none",
              backgroundColor: colors.inputBg,
              color: colors.text,
            }}
          >
            <option value="available">Available Only</option>
            <option value="all">All Trades</option>
          </select>
          <button
            onClick={fetchAllTrades}
            style={{
              padding: isMobile ? "6px 10px" : "8px 16px",
              backgroundColor: "#6b7280",
              color: "white",
              border: "none",
              borderRadius: "6px",
              cursor: "pointer",
              fontSize: isMobile ? "12px" : "14px",
              whiteSpace: "nowrap",
            }}
          >
            🔄 {isMobile ? "" : "Refresh"}
          </button>
        </div>
      </div>

      {loading && <p style={{ color: colors.text }}>Loading trades...</p>}
      {!loading && filteredTrades.length === 0 && (
        <p style={{ textAlign: "center", padding: "40px", color: colors.textMuted }}>
          No {filter === "available" ? "available" : ""} trades found. Create
          one to get started!
        </p>
      )}

      <div style={{ display: "grid", gap: isMobile ? "10px" : "15px" }}>
        {filteredTrades.map((trade) => {
          const isAvailable = trade.state === 0;
          const isMyTrade = account?.address === trade.buyer;
          const currency = getCurrencyDisplay(trade.currencyType);

          return (
            <div
              key={trade.id}
              style={{
                padding: isMobile ? "12px" : "20px",
                backgroundColor: colors.cardBg,
                border: `2px solid ${isAvailable ? "#10b981" : colors.border}`,
                borderRadius: "8px",
                boxShadow: darkMode ? "0 1px 3px rgba(0,0,0,0.3)" : "0 1px 3px rgba(0,0,0,0.1)",
                transition: "all 0.3s",
              }}
            >
              <div
                style={{
                  display: "flex",
                  flexDirection: isMobile ? "column" : "row",
                  justifyContent: "space-between",
                  marginBottom: isMobile ? "10px" : "15px",
                  gap: isMobile ? "8px" : "0",
                }}
              >
                <div style={{
                  display: "flex",
                  gap: isMobile ? "4px" : "8px",
                  alignItems: "center",
                  flexWrap: "wrap",
                }}>
                  <span
                    style={{
                      padding: isMobile ? "3px 8px" : "4px 12px",
                      backgroundColor: isAvailable ? (darkMode ? "#166534" : "#dcfce7") : (darkMode ? "#374151" : "#e5e5e5"),
                      color: isAvailable ? (darkMode ? "#dcfce7" : "#166534") : colors.textMuted,
                      borderRadius: "12px",
                      fontSize: isMobile ? "11px" : "13px",
                      fontWeight: "500",
                    }}
                  >
                    {isAvailable ? "🟢 Available" : "⚫ Not Available"}
                  </span>
                  {/* Currency Badge */}
                  <span
                    style={{
                      padding: isMobile ? "3px 8px" : "4px 12px",
                      backgroundColor: currency.color + "20",
                      color: currency.color,
                      borderRadius: "12px",
                      fontSize: isMobile ? "11px" : "13px",
                      fontWeight: "600",
                      border: `1px solid ${currency.color}40`,
                    }}
                  >
                    {currency.icon} {currency.symbol}
                  </span>
                  {isMyTrade && (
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
                      Your Trade
                    </span>
                  )}
                </div>
                <div style={{ fontSize: isMobile ? "11px" : "13px", color: colors.textMuted }}>
                  ID: {trade.id.slice(0, 8)}...
                </div>
              </div>

              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: isMobile ? "1fr" : "1fr 1fr",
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
                    Selling
                  </div>
                  <div
                    style={{
                      fontSize: isMobile ? "16px" : "20px",
                      fontWeight: "600",
                      color: currency.color,
                    }}
                  >
                    {currency.icon} {formatCurrencyAmount(trade.amount, currency)} {currency.symbol}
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
                    For
                  </div>
                  <div
                    style={{
                      fontSize: isMobile ? "16px" : "20px",
                      fontWeight: "600",
                      color: "#10b981",
                    }}
                  >
                    {trade.fiatAmount}
                  </div>
                </div>
              </div>

              <div
                style={{
                  padding: isMobile ? "8px" : "12px",
                  backgroundColor: darkMode ? "#2a2a4a" : "#f9fafb",
                  borderRadius: "6px",
                  marginBottom: isMobile ? "10px" : "15px",
                }}
              >
                <div
                  style={{
                    fontSize: isMobile ? "11px" : "12px",
                    color: colors.textMuted,
                    marginBottom: "4px",
                  }}
                >
                  Payment Details
                </div>
                <div style={{ fontSize: isMobile ? "12px" : "14px", wordBreak: "break-word", color: colors.text }}>{trade.paymentDetails}</div>
              </div>

              <div
                style={{
                  display: "flex",
                  flexDirection: isMobile ? "column" : "row",
                  gap: isMobile ? "4px" : "10px",
                  fontSize: isMobile ? "11px" : "13px",
                  color: colors.textMuted,
                }}
              >
                <div>👤 Buyer: {trade.buyer.slice(0, isMobile ? 6 : 10)}...</div>
                <div>
                  ⏰ Timeout: {(Number(trade.timeoutMs) / 3600000).toFixed(1)}h
                </div>
              </div>

              {isAvailable && !isMyTrade && (
                <button
                  onClick={() => acceptTrade(trade.id, trade.currencyType)}
                  style={{
                    marginTop: isMobile ? "10px" : "15px",
                    width: "100%",
                    padding: isMobile ? "10px" : "12px",
                    backgroundColor: currency.color,
                    color: "white",
                    border: "none",
                    borderRadius: "6px",
                    cursor: "pointer",
                    fontWeight: "600",
                    fontSize: isMobile ? "13px" : "15px",
                  }}
                >
                  ✅ Accept Trade {isMobile ? "" : `& Become Vendor (${currency.symbol})`}
                </button>
              )}

              {isMyTrade && (
                <div
                  style={{
                    marginTop: isMobile ? "10px" : "15px",
                    padding: isMobile ? "8px" : "10px",
                    backgroundColor: darkMode ? "#1e3a5f" : "#dbeafe",
                    borderRadius: "6px",
                    textAlign: "center",
                    fontSize: isMobile ? "11px" : "13px",
                    color: darkMode ? "#93c5fd" : "#1e40af",
                  }}
                >
                  This is your trade. Check "My Trades" to manage it.
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
