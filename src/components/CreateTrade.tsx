// components/CreateTrade.tsx - Multi-Currency Support
import { useState, useEffect } from "react";
import { Transaction } from "@mysten/sui/transactions";
import {
  useSignAndExecuteTransaction,
  useCurrentAccount,
} from "@mysten/dapp-kit";
import { SuiClient, getFullnodeUrl } from "@mysten/sui/client";
import {
  PACKAGE_ID,
  CLOCK_ID,
  FEE_CONFIG_ID,
  SUPPORTED_CURRENCIES,
  FEE_BASIS_POINTS,
  BASIS_POINTS_DIVISOR,
  toCurrencyUnits,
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

export default function CreateTrade() {
  const account = useCurrentAccount();
  const { mutate: signAndExecute } = useSignAndExecuteTransaction();
  const isMobile = useIsMobile();
  const { darkMode, colors } = useTheme();

  // Currency selection
  const [selectedCurrency, setSelectedCurrency] = useState<string>("SUI");
  const currency: CurrencyConfig =
    SUPPORTED_CURRENCIES[selectedCurrency] || SUPPORTED_CURRENCIES.SUI;

  const [tradeAmount, setTradeAmount] = useState("0.1");
  const [timeoutHours, setTimeoutHours] = useState("1");
  const [fiatAmount, setFiatAmount] = useState("5000 NGN");
  const [paymentDetails, setPaymentDetails] = useState(
    "Bank: GTBank, Account: 1234567890, Name: John Doe",
  );
  const [creating, setCreating] = useState(false);
  const [balances, setBalances] = useState<Record<string, string>>({});
  const [loadingBalance, setLoadingBalance] = useState(false);

  // Get current currency balance
  const balance = balances[selectedCurrency] || "0";

  useEffect(() => {
    if (account?.address) {
      fetchAllBalances();
    } else {
      setBalances({});
    }
  }, [account?.address]);

  async function fetchAllBalances() {
    if (!account?.address) return;
    setLoadingBalance(true);
    try {
      const newBalances: Record<string, string> = {};

      for (const [symbol, config] of Object.entries(SUPPORTED_CURRENCIES)) {
        try {
          const bal = await client.getBalance({
            owner: account.address,
            coinType: config.typeArg,
          });
          const divisor = Math.pow(10, config.decimals);
          newBalances[symbol] = (Number(bal.totalBalance) / divisor).toFixed(
            config.decimals > 6 ? 4 : 2,
          );
        } catch {
          newBalances[symbol] = "0";
        }
      }

      setBalances(newBalances);
      console.log("Balances fetched:", newBalances);
    } catch (err) {
      console.error("Error fetching balances:", err);
    }
    setLoadingBalance(false);
  }

  // ✅ Calculate fee (0.5%)
  const calculateFee = (amount: number): number => {
    return (amount * FEE_BASIS_POINTS) / BASIS_POINTS_DIVISOR;
  };

  // ✅ Calculate what vendor receives after fee
  const calculateVendorAmount = (amount: number): number => {
    return amount - calculateFee(amount);
  };

  async function createTrade() {
    if (!account) {
      alert("Connect wallet first!");
      return;
    }

    const amount = Number(tradeAmount);
    const currentBalance = Number(balance || "0");

    // Check if user has enough (trade amount + gas buffer for SUI)
    const estimatedGas = selectedCurrency === "SUI" ? 0.01 : 0; // Only need gas buffer for SUI
    const totalNeeded = amount + estimatedGas;

    if (currentBalance < totalNeeded) {
      alert(
        `Insufficient ${currency.symbol} balance!\n\n` +
          `You need: ${totalNeeded.toFixed(currency.decimals > 6 ? 4 : 2)} ${currency.symbol}` +
          (estimatedGas > 0
            ? ` (${amount} trade + ${estimatedGas} gas)\n`
            : `\n`) +
          `You have: ${currentBalance.toFixed(currency.decimals > 6 ? 4 : 2)} ${currency.symbol}\n\n` +
          `Get more from testnet faucet: https://faucet.sui.io`,
      );
      return;
    }

    setCreating(true);
    try {
      const tx = new Transaction();
      tx.setSender(account.address);

      const tradeAmountUnits = toCurrencyUnits(amount, currency);
      const timeoutMs = Math.floor(Number(timeoutHours) * 3600000);

      // For SUI, split from gas coin; for other tokens, need to get coins differently
      let tradeCoin;
      if (selectedCurrency === "SUI") {
        [tradeCoin] = tx.splitCoins(tx.gas, [tradeAmountUnits]);
      } else {
        // For non-SUI tokens, we need to fetch and merge coins
        const coins = await client.getCoins({
          owner: account.address,
          coinType: currency.typeArg,
        });

        if (coins.data.length === 0) {
          alert(`No ${currency.symbol} coins found in your wallet!`);
          setCreating(false);
          return;
        }

        // Use the first coin or merge if needed
        const primaryCoin = tx.object(coins.data[0].coinObjectId);
        if (coins.data.length > 1) {
          // Merge additional coins into the primary
          const additionalCoins = coins.data
            .slice(1)
            .map((c) => tx.object(c.coinObjectId));
          tx.mergeCoins(primaryCoin, additionalCoins);
        }
        [tradeCoin] = tx.splitCoins(primaryCoin, [tradeAmountUnits]);
      }

      // Updated: create_trade now requires fee_config as first parameter
      tx.moveCall({
        target: `${PACKAGE_ID}::escrow_protocol::create_trade`,
        arguments: [
          tx.object(FEE_CONFIG_ID),
          tradeCoin,
          tx.pure.u64(tradeAmountUnits),
          tx.pure.u64(timeoutMs),
          tx.pure.string(fiatAmount),
          tx.pure.string(paymentDetails),
          tx.object(CLOCK_ID),
        ],
        typeArguments: [currency.typeArg],
      });

      signAndExecute(
        {
          transaction: tx,
        },
        {
          onSuccess: async (res) => {
            console.log("Transaction successful:", res);
            const fee = calculateFee(amount);
            const vendorReceives = calculateVendorAmount(amount);
            alert(
              `Trade created successfully!\n\n` +
                `Amount locked: ${amount} ${currency.symbol}\n` +
                `Platform fee (0.5%): ${fee.toFixed(currency.decimals > 6 ? 4 : 2)} ${currency.symbol}\n` +
                `Vendor will receive: ${vendorReceives.toFixed(currency.decimals > 6 ? 4 : 2)} ${currency.symbol}\n\n` +
                `Digest: ${res.digest}`,
            );
            setTradeAmount("0.1");
            setTimeoutHours("1");
            setFiatAmount("5000 NGN");
            setCreating(false);

            setTimeout(() => {
              fetchAllBalances();
            }, 2000);
          },
          onError: (err) => {
            console.error("Transaction error:", err);
            alert("Error: " + err.message);
            setCreating(false);
          },
        },
      );
    } catch (err) {
      console.error("Error:", err);
      alert("Error: " + (err as Error).message);
      setCreating(false);
    }
  }

  const tradeAmountNum = Number(tradeAmount) || 0;
  const fee = calculateFee(tradeAmountNum);
  const vendorReceives = calculateVendorAmount(tradeAmountNum);

  return (
    <div
      style={{
        padding: isMobile ? "12px" : "25px",
        backgroundColor: colors.cardBg,
        border: `1px solid ${colors.border}`,
        borderRadius: "8px",
        boxShadow: darkMode
          ? "0 1px 3px rgba(0,0,0,0.3)"
          : "0 1px 3px rgba(0,0,0,0.1)",
        marginBottom: isMobile ? "15px" : "30px",
        transition: "all 0.3s",
      }}
    >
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
        <h3
          style={{
            margin: 0,
            fontSize: isMobile ? "16px" : "18px",
            color: colors.text,
          }}
        >
          Create New Trade Request
        </h3>
        {account && (
          <div
            style={{
              padding: isMobile ? "8px 12px" : "10px 20px",
              backgroundColor: currency.color + "15",
              border: `2px solid ${currency.color}`,
              borderRadius: "8px",
              display: "flex",
              alignItems: "center",
              gap: isMobile ? "6px" : "10px",
              flexWrap: "wrap",
              justifyContent: isMobile ? "center" : "flex-start",
            }}
          >
            <span
              style={{
                fontSize: isMobile ? "13px" : "15px",
                color: currency.color,
                fontWeight: "500",
              }}
            >
              {currency.icon} Balance:
            </span>
            <span
              style={{
                fontSize: isMobile ? "14px" : "18px",
                fontWeight: "700",
                color: currency.color,
              }}
            >
              {loadingBalance ? "Loading..." : balance || "0"} {currency.symbol}
            </span>
          </div>
        )}
        {!account && (
          <div
            style={{
              padding: "10px 20px",
              backgroundColor: "#fee2e2",
              border: "2px solid #ef4444",
              borderRadius: "8px",
              fontSize: "14px",
              color: "#991b1b",
              fontWeight: "500",
            }}
          >
            Connect wallet first
          </div>
        )}
      </div>

      {/* Currency Selection */}
      <div style={{ marginBottom: isMobile ? "12px" : "20px" }}>
        <label
          style={{
            display: "block",
            marginBottom: "8px",
            fontWeight: "500",
            fontSize: isMobile ? "13px" : "14px",
            color: colors.text,
          }}
        >
          Select Currency
        </label>
        <div
          style={{
            display: "flex",
            gap: isMobile ? "6px" : "10px",
            flexWrap: "wrap",
          }}
        >
          {Object.values(SUPPORTED_CURRENCIES).map((curr) => (
            <button
              key={curr.symbol}
              onClick={() => setSelectedCurrency(curr.symbol)}
              style={{
                padding: isMobile ? "8px 12px" : "12px 20px",
                backgroundColor:
                  selectedCurrency === curr.symbol
                    ? curr.color
                    : darkMode
                      ? "#2a2a4a"
                      : "#f3f4f6",
                color: selectedCurrency === curr.symbol ? "white" : colors.text,
                border: `2px solid ${selectedCurrency === curr.symbol ? curr.color : colors.border}`,
                borderRadius: "8px",
                cursor: "pointer",
                fontWeight: "600",
                fontSize: isMobile ? "12px" : "14px",
                display: "flex",
                alignItems: "center",
                gap: isMobile ? "4px" : "8px",
                transition: "all 0.2s",
                flex: isMobile ? "1 1 auto" : "none",
                minWidth: isMobile ? "80px" : "auto",
                justifyContent: "center",
              }}
            >
              <span style={{ fontSize: isMobile ? "14px" : "18px" }}>
                {curr.icon}
              </span>
              <span>{curr.symbol}</span>
              {!isMobile && balances[curr.symbol] && (
                <span
                  style={{
                    fontSize: "12px",
                    opacity: 0.8,
                    marginLeft: "4px",
                  }}
                >
                  ({balances[curr.symbol]})
                </span>
              )}
            </button>
          ))}
        </div>
      </div>

      {/* ✅ Fee Notice */}
      <div
        style={{
          padding: "12px",
          backgroundColor: darkMode ? "#3d3d1a" : "#fef3c7",
          border: `1px solid ${darkMode ? "#f59e0b" : "#f59e0b"}`,
          borderRadius: "6px",
          marginBottom: "20px",
          fontSize: "13px",
          display: "flex",
          alignItems: "center",
          gap: "8px",
        }}
      >
        <span style={{ fontSize: "18px" }}>ℹ️</span>
        <div>
          <strong style={{ color: darkMode ? "#fbbf24" : "#92400e" }}>
            Platform Fee: 0.5%
          </strong>
          <div
            style={{
              color: darkMode ? "#fbbf24" : "#92400e",
              marginTop: "4px",
            }}
          >
            A 0.5% fee is deducted when the seller releases funds. The vendor
            receives 99.5% of the locked amount.
          </div>
        </div>
      </div>

      {/* Low Balance Warning */}
      {account && balance && Number(balance) < 0.05 && (
        <div
          style={{
            backgroundColor: "#fef3c7",
            padding: "12px",
            borderRadius: "6px",
            marginBottom: "20px",
            border: "1px solid #fbbf24",
          }}
        >
          <div style={{ fontSize: "13px", color: "#92400e" }}>
            <strong>Low Balance Warning:</strong>
            <div style={{ marginTop: "4px" }}>
              You have {balance} {currency.symbol}.
              {selectedCurrency === "SUI" &&
                " You need extra SUI for gas fees (~0.01 SUI per transaction)."}
              <br />
              <a
                href="https://faucet.sui.io"
                target="_blank"
                rel="noopener noreferrer"
                style={{ color: "#1e40af", textDecoration: "underline" }}
              >
                Get more testnet tokens here
              </a>
            </div>
          </div>
        </div>
      )}

      <div
        style={{
          display: isMobile ? "flex" : "grid",
          flexDirection: "column",
          gridTemplateColumns: "repeat(auto-fit, minmax(250px, 1fr))",
          gap: isMobile ? "12px" : "20px",
          marginBottom: isMobile ? "12px" : "20px",
        }}
      >
        <div>
          <label
            style={{
              display: "block",
              marginBottom: "8px",
              fontWeight: "500",
              fontSize: "14px",
              color: colors.text,
            }}
          >
            Trade Amount ({currency.symbol})
          </label>
          <div style={{ position: "relative" }}>
            <input
              type="number"
              step={currency.decimals > 6 ? "0.0001" : "0.01"}
              min="0.01"
              value={tradeAmount}
              onChange={(e) => setTradeAmount(e.target.value)}
              style={{
                width: "100%",
                boxSizing: "border-box",
                padding: "10px",
                paddingRight: "60px",
                borderRadius: "6px",
                border: `1px solid ${currency.color}40`,
                fontSize: "14px",
                backgroundColor: colors.inputBg,
                color: colors.text,
              }}
              placeholder="e.g., 0.1"
            />
            <span
              style={{
                position: "absolute",
                right: "12px",
                top: "50%",
                transform: "translateY(-50%)",
                color: currency.color,
                fontWeight: "600",
                fontSize: "14px",
              }}
            >
              {currency.icon} {currency.symbol}
            </span>
          </div>
          <div
            style={{
              fontSize: "12px",
              color: colors.textMuted,
              marginTop: "4px",
            }}
          >
            Amount to lock (min: 0.01 {currency.symbol})
            {selectedCurrency === "SUI" && ", need ~0.01 extra for gas"}
          </div>
          {/* Fee breakdown */}
          {tradeAmountNum > 0 && (
            <div
              style={{
                fontSize: "11px",
                color: "#6b7280",
                marginTop: "6px",
                padding: "6px",
                backgroundColor: currency.color + "10",
                borderRadius: "4px",
                border: `1px solid ${currency.color}20`,
              }}
            >
              <div>
                Platform fee (0.5%):{" "}
                <strong>
                  {fee.toFixed(currency.decimals > 6 ? 4 : 2)} {currency.symbol}
                </strong>
              </div>
              <div>
                Vendor receives:{" "}
                <strong>
                  {vendorReceives.toFixed(currency.decimals > 6 ? 4 : 2)}{" "}
                  {currency.symbol}
                </strong>
              </div>
            </div>
          )}
        </div>

        <div>
          <label
            style={{
              display: "block",
              marginBottom: "8px",
              fontWeight: "500",
              fontSize: "14px",
              color: colors.text,
            }}
          >
            Timeout (Hours)
          </label>
          <input
            type="number"
            step="1"
            min="1"
            max="720"
            value={timeoutHours}
            onChange={(e) => setTimeoutHours(e.target.value)}
            style={{
              width: "100%",
              boxSizing: "border-box",
              padding: "10px",
              borderRadius: "6px",
              border: `1px solid ${colors.inputBorder}`,
              fontSize: "14px",
              backgroundColor: colors.inputBg,
              color: colors.text,
            }}
            placeholder="e.g., 1, 2, 24"
          />
          <div
            style={{
              fontSize: "12px",
              color: colors.textMuted,
              marginTop: "4px",
            }}
          >
            Auto-refund after this time (1-720 hours)
          </div>
        </div>

        <div>
          <label
            style={{
              display: "block",
              marginBottom: "8px",
              fontWeight: "500",
              fontSize: "14px",
              color: colors.text,
            }}
          >
            Fiat Amount
          </label>
          <input
            type="text"
            value={fiatAmount}
            onChange={(e) => setFiatAmount(e.target.value)}
            style={{
              width: "100%",
              boxSizing: "border-box",
              padding: "10px",
              borderRadius: "6px",
              border: `1px solid ${colors.inputBorder}`,
              fontSize: "14px",
              backgroundColor: colors.inputBg,
              color: colors.text,
            }}
            placeholder="e.g., 5000 NGN"
          />
          <div
            style={{
              fontSize: "12px",
              color: colors.textMuted,
              marginTop: "4px",
            }}
          >
            Fiat currency amount you're expecting
          </div>
        </div>
      </div>

      <div style={{ marginBottom: "20px" }}>
        <label
          style={{
            display: "block",
            marginBottom: "8px",
            fontWeight: "500",
            fontSize: "14px",
            color: colors.text,
          }}
        >
          Payment Details (Where vendor sends fiat)
        </label>
        <textarea
          value={paymentDetails}
          onChange={(e) => setPaymentDetails(e.target.value)}
          style={{
            width: "100%",
            boxSizing: "border-box",
            padding: "10px",
            minHeight: "80px",
            borderRadius: "6px",
            border: `1px solid ${colors.inputBorder}`,
            fontFamily: "inherit",
            fontSize: "14px",
            backgroundColor: colors.inputBg,
            color: colors.text,
          }}
          placeholder="Bank: GTBank, Account: 1234567890, Name: John Doe"
        />
        <div
          style={{
            fontSize: "12px",
            color: colors.textMuted,
            marginTop: "4px",
          }}
        >
          Your payment details (max 500 characters)
        </div>
      </div>

      <div
        style={{
          backgroundColor: currency.color + "15",
          padding: "12px",
          borderRadius: "6px",
          marginBottom: "20px",
          border: `1px solid ${currency.color}`,
        }}
      >
        <div style={{ fontSize: "13px", color: currency.color }}>
          <strong>How it works:</strong>
          <ol style={{ margin: "8px 0 0 0", paddingLeft: "20px" }}>
            <li>Your {currency.symbol} will be locked in escrow immediately</li>
            <li>Vendors can see and accept your trade</li>
            <li>Vendor sends fiat to your payment details</li>
            <li>You release {currency.symbol} after receiving fiat</li>
            <li>
              <strong>0.5% fee deducted</strong> - vendor receives 99.5%
            </li>
            <li>Auto-refund available after timeout</li>
          </ol>
        </div>
      </div>

      <div style={{ display: "flex", gap: "10px" }}>
        <button
          onClick={createTrade}
          disabled={creating || !account || !balance || Number(balance) < 0.02}
          style={{
            padding: "12px 24px",
            backgroundColor:
              creating || !account || !balance || Number(balance) < 0.02
                ? "#9ca3af"
                : currency.color,
            color: "white",
            border: "none",
            borderRadius: "6px",
            cursor:
              creating || !account || !balance || Number(balance) < 0.02
                ? "not-allowed"
                : "pointer",
            fontWeight: "600",
            fontSize: "15px",
            flex: 1,
          }}
        >
          {creating
            ? "Creating..."
            : `${currency.icon} Lock ${currency.symbol} & Create Trade`}
        </button>
      </div>
    </div>
  );
}
