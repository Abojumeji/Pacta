// components/CreateSellOffer.tsx - Multi-Currency Support Version
import { useState, useEffect } from "react";
import { Transaction } from "@mysten/sui/transactions";
import {
  useSignAndExecuteTransaction,
  useCurrentAccount,
} from "@mysten/dapp-kit";
import { SuiClient, getFullnodeUrl } from "@mysten/sui/client";
import type { CurrencyConfig } from "../lib/constants";
import {
  PACKAGE_ID,
  VENDOR_REGISTRY_ID,
  FEE_CONFIG_ID,
  CLOCK_ID,
  SUPPORTED_CURRENCIES,
  formatCurrencyAmount,
  toCurrencyUnits,
  estimateUsdValue,
  calculatePlatformFee,
  calculateNetAmount,
  MIN_TRADE_AMOUNTS,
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

interface VendorInfo {
  isRegistered: boolean;
  isActive: boolean;
  stake: string;
}

interface CurrencyBalance {
  symbol: string;
  balance: string;
  displayBalance: string;
}

export default function CreateSellOffer() {
  const account = useCurrentAccount();
  const { mutate: signAndExecute } = useSignAndExecuteTransaction();
  const { darkMode, colors } = useTheme();
  const isMobile = useIsMobile();

  // Form state
  const [selectedCurrency, setSelectedCurrency] = useState<string>("SUI");
  const [totalAmount, setTotalAmount] = useState("10");
  const [pricePerToken, setPricePerToken] = useState("50000 NGN");
  const [paymentDetails, setPaymentDetails] = useState(
    "Bank: GTBank, Account: 1234567890, Name: John Doe"
  );
  const [minTradeAmount, setMinTradeAmount] = useState("0.5");
  const [maxTradeAmount, setMaxTradeAmount] = useState("10");
  const [durationHours, setDurationHours] = useState("24");
  const [creating, setCreating] = useState(false);

  // Data state
  const [balances, setBalances] = useState<CurrencyBalance[]>([]);
  const [vendorInfo, setVendorInfo] = useState<VendorInfo>({
    isRegistered: false,
    isActive: false,
    stake: "0",
  });

  const currency = SUPPORTED_CURRENCIES[selectedCurrency];

  useEffect(() => {
    if (account?.address) {
      fetchAllBalances();
      fetchVendorInfo();
      const interval = setInterval(() => {
        fetchAllBalances();
        fetchVendorInfo();
      }, 10000);
      return () => clearInterval(interval);
    }
  }, [account?.address]);

  // Update price label when currency changes
  useEffect(() => {
    setPricePerToken(`50000 NGN per ${selectedCurrency}`);
  }, [selectedCurrency]);

  async function fetchAllBalances() {
    if (!account?.address) return;

    const balancePromises = Object.entries(SUPPORTED_CURRENCIES).map(
      async ([symbol, config]) => {
        try {
          const bal = await client.getBalance({
            owner: account.address,
            coinType: config.typeArg,
          });
          const displayBalance = formatCurrencyAmount(bal.totalBalance, config);
          return {
            symbol,
            balance: bal.totalBalance,
            displayBalance,
          };
        } catch (err) {
          console.error(`Error fetching ${symbol} balance:`, err);
          return {
            symbol,
            balance: "0",
            displayBalance: "0.00",
          };
        }
      }
    );

    const results = await Promise.all(balancePromises);
    setBalances(results);
  }

  async function fetchVendorInfo() {
    if (!account?.address) return;

    try {
      const registryObj = await client.getObject({
        id: VENDOR_REGISTRY_ID,
        options: { showContent: true },
      });

      const fields = (registryObj.data as any)?.content?.fields;
      const vendorsTableId = fields?.vendors?.fields?.id?.id;

      if (!vendorsTableId) {
        console.log("No vendors table found");
        return;
      }

      try {
        const vendorObj = await client.getDynamicFieldObject({
          parentId: vendorsTableId,
          name: {
            type: "address",
            value: account.address,
          },
        });

        const vendorFields = (vendorObj.data as any)?.content?.fields?.value
          ?.fields;

        if (vendorFields) {
          const stakeAmount = vendorFields.stake
            ? (parseInt(vendorFields.stake) / 1e9).toFixed(2)
            : "0";

          setVendorInfo({
            isRegistered: true,
            isActive: vendorFields.is_active || false,
            stake: stakeAmount,
          });
        }
      } catch (err) {
        console.log("Not a registered vendor");
        setVendorInfo({
          isRegistered: false,
          isActive: false,
          stake: "0",
        });
      }
    } catch (err) {
      console.error("Error fetching vendor info:", err);
    }
  }

  function getMinTradeForCurrency(config: CurrencyConfig): number {
    const minUnits = MIN_TRADE_AMOUNTS[config.symbol] || 100_000_000;
    return minUnits / Math.pow(10, config.decimals);
  }

  async function createOffer() {
    if (!account) {
      alert("Connect wallet first!");
      return;
    }

    const minTrade = getMinTradeForCurrency(currency);

    // Validation
    const total = Number(totalAmount);
    const minTradeVal = Number(minTradeAmount);
    const maxTradeVal = Number(maxTradeAmount);

    if (total < minTrade) {
      alert(`Total amount must be at least ${minTrade} ${currency.symbol}`);
      return;
    }

    if (minTradeVal < minTrade) {
      alert(`Minimum trade amount must be at least ${minTrade} ${currency.symbol}`);
      return;
    }

    if (maxTradeVal < minTradeVal) {
      alert("Maximum trade amount must be greater than minimum");
      return;
    }

    if (maxTradeVal > total) {
      alert("Maximum trade amount cannot exceed total amount");
      return;
    }

    if (!pricePerToken.trim()) {
      alert(`Please enter a price per ${currency.symbol}`);
      return;
    }

    if (!paymentDetails.trim()) {
      alert("Please enter your payment details");
      return;
    }

    if (paymentDetails.length > 500) {
      alert("Payment details must be less than 500 characters");
      return;
    }

    setCreating(true);
    try {
      const tx = new Transaction();
      tx.setSender(account.address);
      tx.setGasBudget(100000000);

      const totalAmountUnits = toCurrencyUnits(total, currency);
      const minTradeUnits = toCurrencyUnits(minTradeVal, currency);
      const maxTradeUnits = toCurrencyUnits(maxTradeVal, currency);
      const durationMs = Math.floor(Number(durationHours) * 3600000);

      // Call with type argument for multi-currency support
      // Updated: create_sell_offer now requires fee_config as parameter
      tx.moveCall({
        target: `${PACKAGE_ID}::sell_offers::create_sell_offer`,
        typeArguments: [currency.typeArg],
        arguments: [
          tx.pure.u64(totalAmountUnits),
          tx.pure.string(pricePerToken),
          tx.pure.string(paymentDetails),
          tx.pure.u64(minTradeUnits),
          tx.pure.u64(maxTradeUnits),
          tx.pure.u64(durationMs),
          tx.object(FEE_CONFIG_ID),
          tx.object(VENDOR_REGISTRY_ID),
          tx.object(CLOCK_ID),
        ],
      });

      console.log("Submitting create offer transaction...");

      signAndExecute(
        {
          transaction: tx,
          chain: "sui:testnet",
        },
        {
          onSuccess: (res) => {
            console.log("Offer created:", res);
            const isVendor = vendorInfo.isActive;
            alert(
              `Sell offer created successfully!\n\n` +
                `Currency: ${currency.symbol} ${currency.icon}\n` +
                (isVendor ? "Vendor offer - Lower fees for buyers!\n" : "") +
                `No ${currency.symbol} locked yet - funds only locked when buyers accept.\n\n` +
                `Note: A 0.5% fee will be deducted when trades complete.\n\n` +
                `Digest: ${res.digest}`
            );

            // Reset form
            setTotalAmount("10");
            setPricePerToken(`50000 NGN per ${selectedCurrency}`);
            setMinTradeAmount("0.5");
            setMaxTradeAmount("10");
            setDurationHours("24");
            setCreating(false);
          },
          onError: (err) => {
            console.error("Create offer error:", err);

            let errorMsg = "Failed to create offer: ";
            if (err.message.includes("InsufficientGas")) {
              errorMsg +=
                "\n\nInsufficient gas. Please ensure you have at least 0.1 SUI for gas fees.";
            } else if (err.message.includes("MoveAbort")) {
              errorMsg +=
                "\n\nSmart contract error. Please check all fields are valid.";
            } else {
              errorMsg += err.message;
            }

            alert(errorMsg);
            setCreating(false);
          },
        }
      );
    } catch (err) {
      console.error("Error:", err);
      alert("Error: " + (err as Error).message);
      setCreating(false);
    }
  }

  // Calculate fee display values
  const totalValue = Number(totalAmount) || 0;

  const totalFee = calculatePlatformFee(totalValue);
  const totalNetAmount = calculateNetAmount(totalValue);

  const currentBalance = balances.find((b) => b.symbol === selectedCurrency);
  const estimatedUsd = estimateUsdValue(
    toCurrencyUnits(totalValue, currency),
    currency
  );

  return (
    <div
      style={{
        padding: isMobile ? "12px" : "25px",
        backgroundColor: colors.cardBg,
        border: `1px solid ${colors.border}`,
        borderRadius: "8px",
        boxShadow: darkMode ? "0 1px 3px rgba(0,0,0,0.3)" : "0 1px 3px rgba(0,0,0,0.1)",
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
          marginBottom: isMobile ? "10px" : "15px",
        }}
      >
        <div>
          <h3 style={{ margin: "0 0 5px 0", fontSize: isMobile ? "15px" : "18px", color: colors.text }}>
            Create Sell Offer {isMobile ? "" : "(Multi-Currency)"}
          </h3>
          <p style={{ color: colors.textMuted, fontSize: isMobile ? "12px" : "14px", margin: 0 }}>
            No tokens locked upfront! Funds only locked when buyers accept.
          </p>
        </div>
      </div>

      {/* Currency Selector */}
      <div
        style={{
          marginBottom: isMobile ? "12px" : "20px",
          padding: isMobile ? "10px" : "15px",
          backgroundColor: darkMode ? "#2a2a4a" : "#f8fafc",
          borderRadius: "8px",
          border: `1px solid ${colors.border}`,
        }}
      >
        <label
          style={{
            display: "block",
            marginBottom: isMobile ? "8px" : "10px",
            fontWeight: "600",
            fontSize: isMobile ? "13px" : "14px",
            color: colors.text,
          }}
        >
          Select Currency to Sell
        </label>
        <div style={{ display: "flex", gap: isMobile ? "6px" : "10px", flexWrap: "wrap" }}>
          {Object.entries(SUPPORTED_CURRENCIES).map(([symbol, config]) => {
            const balance = balances.find((b) => b.symbol === symbol);
            return (
              <button
                key={symbol}
                onClick={() => setSelectedCurrency(symbol)}
                style={{
                  padding: isMobile ? "8px 12px" : "12px 20px",
                  backgroundColor:
                    selectedCurrency === symbol ? config.color : (darkMode ? "#1f1f3a" : "#fff"),
                  color: selectedCurrency === symbol ? "#fff" : colors.text,
                  border: `2px solid ${config.color}`,
                  borderRadius: "8px",
                  cursor: "pointer",
                  fontWeight: "600",
                  display: "flex",
                  flexDirection: "column",
                  alignItems: "center",
                  minWidth: isMobile ? "80px" : "120px",
                  flex: isMobile ? "1" : "none",
                  transition: "all 0.2s",
                }}
              >
                <span style={{ fontSize: isMobile ? "16px" : "20px", marginBottom: "4px" }}>
                  {config.icon}
                </span>
                <span style={{ fontSize: isMobile ? "12px" : "14px" }}>{symbol}</span>
                <span
                  style={{
                    fontSize: isMobile ? "9px" : "11px",
                    opacity: 0.8,
                    marginTop: "4px",
                  }}
                >
                  {isMobile ? balance?.displayBalance || "0" : `Balance: ${balance?.displayBalance || "0.00"}`}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Selected Currency Info */}
      <div
        style={{
          marginBottom: "20px",
          padding: "12px",
          backgroundColor: currency.color + "15",
          border: `1px solid ${currency.color}`,
          borderRadius: "6px",
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
        }}
      >
        <div>
          <span style={{ fontSize: "24px", marginRight: "10px" }}>
            {currency.icon}
          </span>
          <strong style={{ color: currency.color }}>
            {currency.name} ({currency.symbol})
          </strong>
        </div>
        <div style={{ textAlign: "right" }}>
          <div style={{ fontSize: "12px", color: colors.textMuted }}>Your Balance</div>
          <div style={{ fontSize: "18px", fontWeight: "700", color: currency.color }}>
            {currentBalance?.displayBalance || "0.00"} {currency.symbol}
          </div>
        </div>
      </div>

      {/* Vendor Status Banner */}
      {account && (
        <div
          style={{
            marginBottom: "20px",
            padding: "12px",
            backgroundColor: vendorInfo.isActive
              ? (darkMode ? "#064e3b" : "#dcfce7")
              : vendorInfo.isRegistered
              ? (darkMode ? "#451a03" : "#fef3c7")
              : (darkMode ? "#1e3a5f" : "#e0f2fe"),
            border: `1px solid ${
              vendorInfo.isActive
                ? "#10b981"
                : vendorInfo.isRegistered
                ? "#f59e0b"
                : "#3b82f6"
            }`,
            borderRadius: "6px",
            fontSize: "13px",
          }}
        >
          {vendorInfo.isActive ? (
            <div>
              <strong style={{ color: darkMode ? "#6ee7b7" : "#065f46" }}>
                Vendor Account Active
              </strong>
              <div style={{ color: darkMode ? "#6ee7b7" : "#065f46", marginTop: "4px" }}>
                Your offers will have the "Vendor" badge and buyers get lower
                fees! Stake: {vendorInfo.stake} SUI
              </div>
            </div>
          ) : vendorInfo.isRegistered ? (
            <div>
              <strong style={{ color: darkMode ? "#fbbf24" : "#92400e" }}>
                Vendor Pending Activation
              </strong>
              <div style={{ color: darkMode ? "#fbbf24" : "#92400e", marginTop: "4px" }}>
                Your vendor registration is pending. Stake: {vendorInfo.stake}{" "}
                SUI. Contact admin to activate.
              </div>
            </div>
          ) : (
            <div>
              <strong style={{ color: darkMode ? "#93c5fd" : "#1e40af" }}>
                Regular User Account
              </strong>
              <div style={{ color: darkMode ? "#93c5fd" : "#1e40af", marginTop: "4px" }}>
                You can create offers, but consider becoming a vendor for lower
                buyer fees and priority listing!
              </div>
            </div>
          )}
        </div>
      )}

      {/* Fee Notice */}
      <div
        style={{
          padding: "12px",
          backgroundColor: darkMode ? "#3d3d1a" : "#fef3c7",
          border: "1px solid #f59e0b",
          borderRadius: "6px",
          marginBottom: "20px",
          fontSize: "13px",
          display: "flex",
          alignItems: "center",
          gap: "8px",
        }}
      >
        <span style={{ fontSize: "18px" }}>Info:</span>
        <div>
          <strong style={{ color: darkMode ? "#fbbf24" : "#92400e" }}>Platform Fee: 0.5%</strong>
          <div style={{ color: darkMode ? "#fbbf24" : "#92400e", marginTop: "4px" }}>
            A 0.5% fee is deducted when trades complete. You receive{" "}
            <strong>99.5%</strong> of the trade amount.
          </div>
        </div>
      </div>

      <div
        style={{
          display: isMobile ? "flex" : "grid",
          flexDirection: "column",
          gridTemplateColumns: "repeat(auto-fit, minmax(250px, 1fr))",
          gap: isMobile ? "10px" : "20px",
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
            Total Amount to Sell ({currency.symbol})
          </label>
          <input
            type="number"
            step="0.1"
            min={getMinTradeForCurrency(currency)}
            value={totalAmount}
            onChange={(e) => setTotalAmount(e.target.value)}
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
            placeholder={`e.g., 10 or 50`}
          />
          <div
            style={{
              fontSize: "11px",
              color: "#10b981",
              marginTop: "4px",
              fontWeight: "500",
            }}
          >
            No {currency.symbol} locked now - just listing total available
          </div>
          {totalValue > 0 && (
            <div
              style={{
                fontSize: "11px",
                color: colors.textMuted,
                marginTop: "6px",
                padding: "6px",
                backgroundColor: darkMode ? "#2a2a4a" : "#f9fafb",
                borderRadius: "4px",
              }}
            >
              <div>
                Fee (0.5%): <strong>{totalFee.toFixed(4)} {currency.symbol}</strong>
              </div>
              <div>
                You receive: <strong>{totalNetAmount.toFixed(4)} {currency.symbol}</strong>
              </div>
              <div style={{ marginTop: "4px", color: "#3b82f6" }}>
                Est. USD value: <strong>${estimatedUsd.toFixed(2)}</strong>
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
            Price per {currency.symbol}
          </label>
          <input
            type="text"
            value={pricePerToken}
            onChange={(e) => setPricePerToken(e.target.value)}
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
            placeholder={`e.g., 50000 NGN per ${currency.symbol}`}
          />
          <div style={{ fontSize: "11px", color: colors.textMuted, marginTop: "4px" }}>
            Your exchange rate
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
            Duration (Hours)
          </label>
          <input
            type="number"
            step="1"
            min="1"
            max="720"
            value={durationHours}
            onChange={(e) => setDurationHours(e.target.value)}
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
            placeholder="e.g., 24"
          />
          <div style={{ fontSize: "11px", color: colors.textMuted, marginTop: "4px" }}>
            How long offer stays active (1-720 hours)
          </div>
        </div>
      </div>

      <div
        style={{
          display: isMobile ? "flex" : "grid",
          flexDirection: "column",
          gridTemplateColumns: "1fr 1fr",
          gap: isMobile ? "10px" : "20px",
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
            Minimum Trade Amount ({currency.symbol})
          </label>
          <input
            type="number"
            step="0.1"
            min={getMinTradeForCurrency(currency)}
            value={minTradeAmount}
            onChange={(e) => setMinTradeAmount(e.target.value)}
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
            placeholder={`e.g., 0.5 or 1`}
          />
          <div style={{ fontSize: "11px", color: colors.textMuted, marginTop: "4px" }}>
            Minimum {getMinTradeForCurrency(currency)} {currency.symbol} per trade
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
            Maximum Trade Amount ({currency.symbol})
          </label>
          <input
            type="number"
            step="0.1"
            value={maxTradeAmount}
            onChange={(e) => setMaxTradeAmount(e.target.value)}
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
            placeholder={`e.g., 10 or 50`}
          />
          <div
            style={{
              fontSize: "11px",
              color: "#10b981",
              marginTop: "4px",
              fontWeight: "500",
            }}
          >
            Tip: Set equal to total amount so buyers can take full offer!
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
          Your Payment Details (Where buyers send fiat)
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
        <div style={{ fontSize: "11px", color: colors.textMuted, marginTop: "4px" }}>
          Where buyers will send fiat payment (max 500 characters)
        </div>
      </div>

      <div
        style={{
          padding: "15px",
          backgroundColor: darkMode ? "#064e3b" : "#dcfce7",
          border: "1px solid #10b981",
          borderRadius: "6px",
          marginBottom: "20px",
          fontSize: "13px",
        }}
      >
        <strong style={{ color: darkMode ? "#6ee7b7" : "#065f46" }}>Multi-Currency Trading:</strong>
        <ul
          style={{ margin: "8px 0 0 0", paddingLeft: "20px", color: darkMode ? "#6ee7b7" : "#065f46" }}
        >
          <li>
            <strong>SUI, USDT, USDC supported</strong> - Select your preferred currency!
          </li>
          <li>
            <strong>No tokens locked upfront</strong> - just create the listing!
          </li>
          <li>Buyers can take ANY amount from Min to Max</li>
          <li>You only lock tokens when buyer accepts</li>
          <li>
            <strong>0.5% fee deducted</strong> when trade completes
          </li>
        </ul>
      </div>

      <button
        onClick={createOffer}
        disabled={creating || !account}
        style={{
          width: "100%",
          padding: "14px",
          backgroundColor: creating || !account ? "#9ca3af" : currency.color,
          color: "white",
          border: "none",
          borderRadius: "6px",
          cursor: creating || !account ? "not-allowed" : "pointer",
          fontWeight: "600",
          fontSize: "16px",
        }}
      >
        {creating
          ? "Creating..."
          : `Create ${currency.symbol} Sell Offer ${currency.icon}`}
      </button>

      {!account && (
        <div
          style={{
            marginTop: "10px",
            padding: "10px",
            backgroundColor: darkMode ? "#422006" : "#fef3c7",
            borderRadius: "6px",
            fontSize: "13px",
            color: darkMode ? "#fcd34d" : "#92400e",
            textAlign: "center",
          }}
        >
          Connect wallet to create sell offers
        </div>
      )}
    </div>
  );
}
