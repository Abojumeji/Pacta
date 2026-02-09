// components/MySellOffers.tsx - Multi-Currency Support Version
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
  VENDOR_REGISTRY_ID,
  CLOCK_ID,
  FEE_CONFIG_ID,
  SUPPORTED_CURRENCIES,
  getCurrencyByType,
  formatCurrencyAmount,
  calculatePlatformFee,
  calculateNetAmount,
  MESSAGE_REGISTRY_ID,
  PENDING_TRADE_TIMEOUT_MS,
} from "../lib/constants";
import MessageThread from "./MessageThread";
import { useTheme } from "../context/ThemeContext";

const client = new SuiClient({ url: getFullnodeUrl("testnet") });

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

interface PendingTrade {
  id: string;
  offerId: string;
  seller: string;
  buyer: string;
  amount: string;
  state: number;
  escrowId: string | null;
  createdAt: string;
  acceptedAt: string; // For 10-minute timeout calculation
  currencyType: string;
  currency: CurrencyConfig;
}

interface LockedTrade extends PendingTrade {
  threadId: string | null;
  unreadCount: number;
}

interface VendorInfo {
  isRegistered: boolean;
  isActive: boolean;
  stake: string;
  activeTrades: number;
}

interface CurrencyBalance {
  symbol: string;
  balance: string;
  displayBalance: string;
}

export default function MySellOffers() {
  const account = useCurrentAccount();
  const { mutate: signAndExecute } = useSignAndExecuteTransaction();
  const { darkMode, colors } = useTheme();
  const [offers, setOffers] = useState<SellOffer[]>([]);
  const [pendingTrades, setPendingTrades] = useState<PendingTrade[]>([]);
  const [lockedTrades, setLockedTrades] = useState<LockedTrade[]>([]);
  const [loading, setLoading] = useState(false);
  const [locking, setLocking] = useState<string | null>(null);
  const [balances, setBalances] = useState<CurrencyBalance[]>([]);
  const [vendorInfo, setVendorInfo] = useState<VendorInfo>({
    isRegistered: false,
    isActive: false,
    stake: "0",
    activeTrades: 0,
  });
  const [selectedThreadId, setSelectedThreadId] = useState<string | null>(null);
  const [selectedTradeId, setSelectedTradeId] = useState<string | null>(null);
  const [, forceUpdate] = useState(0); // For countdown refresh

  useEffect(() => {
    if (account) {
      fetchAllBalances();
      fetchVendorInfo();
      fetchMyOffers();
      fetchAllTrades();
      const interval = setInterval(() => {
        fetchAllBalances();
        fetchVendorInfo();
        fetchMyOffers();
        fetchAllTrades();
      }, 10000);
      return () => clearInterval(interval);
    }
  }, [account]);

  // Countdown refresh every second when there are pending trades
  useEffect(() => {
    if (pendingTrades.length > 0) {
      const countdownInterval = setInterval(() => forceUpdate(n => n + 1), 1000);
      return () => clearInterval(countdownInterval);
    }
  }, [pendingTrades.length]);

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
            activeTrades: parseInt(vendorFields.active_escrows || "0"),
          });
        }
      } catch (err) {
        console.log("Not a registered vendor:", err);
        setVendorInfo({
          isRegistered: false,
          isActive: false,
          stake: "0",
          activeTrades: 0,
        });
      }
    } catch (err) {
      console.error("Error fetching vendor info:", err);
    }
  }

  async function fetchMyOffers() {
    if (!account) return;
    setLoading(true);
    try {
      const result = await client.queryEvents({
        query: {
          MoveEventType: `${PACKAGE_ID}::sell_offers::OfferCreated`,
        },
        limit: 100,
        order: "descending",
      });

      const offerPromises = result.data
        .filter((event: any) => event.parsedJson.seller === account.address)
        .map(async (event: any) => {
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
              let currencyType = "0x2::sui::SUI";
              const typeMatch = objType.match(/<(.+)>/);
              if (typeMatch) {
                currencyType = typeMatch[1];
              }

              const currency =
                getCurrencyByType(currencyType) || SUPPORTED_CURRENCIES.SUI;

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

      const myOffers = (await Promise.all(offerPromises)).filter(
        Boolean
      ) as SellOffer[];
      setOffers(myOffers);
    } catch (err) {
      console.error("Error fetching offers:", err);
    }
    setLoading(false);
  }

  async function fetchAllTrades() {
    if (!account) return;
    try {
      const result = await client.queryEvents({
        query: {
          MoveEventType: `${PACKAGE_ID}::sell_offers::OfferAccepted`,
        },
        limit: 100,
        order: "descending",
      });

      const tradePromises = result.data
        .filter((event: any) => event.parsedJson.seller === account.address)
        .map(async (event: any) => {
          const tradeId = event.parsedJson.trade_id;
          try {
            const obj = await client.getObject({
              id: tradeId,
              options: { showContent: true, showType: true },
            });

            if (obj.data?.content && "fields" in obj.data.content) {
              const fields = obj.data.content.fields as any;
              const objType = obj.data.type || "";

              // Extract currency type from object type
              let currencyType = "0x2::sui::SUI";
              const typeMatch = objType.match(/<(.+)>/);
              if (typeMatch) {
                currencyType = typeMatch[1];
              }

              const currency =
                getCurrencyByType(currencyType) || SUPPORTED_CURRENCIES.SUI;

              // Extract escrow ID from Option format
              let escrowId = null;
              if (fields.escrow_id) {
                if (fields.escrow_id.fields?.vec?.[0]) {
                  escrowId = fields.escrow_id.fields.vec[0];
                } else if (fields.escrow_id.vec?.[0]) {
                  escrowId = fields.escrow_id.vec[0];
                } else if (typeof fields.escrow_id === 'string') {
                  escrowId = fields.escrow_id;
                }
              }

              return {
                id: tradeId,
                offerId: fields.offer_id || "",
                seller: fields.seller || "",
                buyer: fields.buyer || "",
                amount: fields.amount || "0",
                state: fields.state || 0,
                escrowId,
                createdAt: fields.created_at || "0",
                acceptedAt: fields.accepted_at || fields.created_at || "0", // For timeout
                currencyType,
                currency,
              };
            }
          } catch (err) {
            console.error("Error fetching trade:", tradeId, err);
          }
          return null;
        });

      const allTrades = (await Promise.all(tradePromises)).filter(
        Boolean
      ) as PendingTrade[];

      console.log("All trades fetched:", allTrades.map(t => ({ id: t.id.slice(0, 8), state: t.state, escrowId: t.escrowId?.slice(0, 8) })));

      // Separate pending (state=0) and locked (state=1) trades
      // State 0 = waiting for vendor to lock
      // State 1 = locked in escrow
      // State >= 2 might indicate completed/cancelled (if contract updates it)
      setPendingTrades(allTrades.filter((t) => t.state === 0));

      // For locked trades (state=1), fetch the message thread ID, unread count, and check escrow state
      const locked = allTrades.filter((t) => t.state === 1);
      const lockedWithThreads = await Promise.all(
        locked.map(async (trade) => {
          let threadId: string | null = null;
          let unreadCount = 0;
          let escrowState = -1; // Default to unknown state

          // First, check the escrow state if escrowId exists
          if (trade.escrowId) {
            try {
              const escrowObj = await client.getObject({
                id: trade.escrowId,
                options: { showContent: true },
              });
              if (escrowObj.data?.content?.dataType === "moveObject") {
                const escrowFields = (escrowObj.data.content as any).fields;
                escrowState = Number(escrowFields.state);
                console.log(`Trade ${trade.id.slice(0,8)} escrow state:`, escrowState);
              } else {
                // Escrow object doesn't exist or was deleted - trade is complete
                console.log(`Trade ${trade.id.slice(0,8)} escrow not found - treating as completed`);
                return null;
              }
            } catch (escrowErr) {
              console.error("Error fetching escrow state:", escrowErr);
              // If we can't fetch escrow, it might be deleted (completed) - skip this trade
              return null;
            }
          } else {
            // No escrowId - this shouldn't happen for locked trades, skip it
            console.log(`Trade ${trade.id.slice(0,8)} has no escrowId - skipping`);
            return null;
          }

          // Skip if escrow is completed (3) or refunded (4)
          // Only show trades where escrow is in active states (1=locked, 2=payment sent, 5=disputed)
          if (escrowState === 3 || escrowState === 4) {
            console.log(`Trade ${trade.id.slice(0,8)} is completed/refunded (state ${escrowState}) - filtering out`);
            return null; // Will be filtered out
          }

          try {
            // Query for MessageThreadCreated event for this trade
            const tradeAddress = trade.id;
            const threadEvents = await client.queryEvents({
              query: {
                MoveEventType: `${PACKAGE_ID}::messaging::MessageThreadCreated`,
              },
              limit: 50,
              order: "descending",
            });

            // Find the thread for this trade
            const threadEvent = threadEvents.data.find(
              (e: any) => (e.parsedJson as any)?.trade_id === tradeAddress
            );
            if (threadEvent) {
              threadId = (threadEvent.parsedJson as any).thread_id;

              // Fetch the thread object to get unread count
              if (threadId) {
                try {
                  const threadObj = await client.getObject({
                    id: threadId,
                    options: { showContent: true },
                  });
                  if (threadObj.data?.content?.dataType === "moveObject") {
                    const fields = (threadObj.data.content as any).fields;

                    // Seller is participant_b in offer trades
                    // Check if current user is participant_a or participant_b
                    if (account?.address === fields.participant_a) {
                      unreadCount = Number(fields.unread_count_a) || 0;
                    } else if (account?.address === fields.participant_b) {
                      unreadCount = Number(fields.unread_count_b) || 0;
                    }
                  }
                } catch (threadErr) {
                  console.error("Error fetching thread details:", threadErr);
                }
              }
            }
          } catch (err) {
            console.error("Error fetching thread for trade:", trade.id, err);
          }
          return { ...trade, threadId, unreadCount } as LockedTrade;
        })
      );

      // Filter out null entries (completed/refunded trades)
      setLockedTrades(lockedWithThreads.filter((t): t is LockedTrade => t !== null));
    } catch (err) {
      console.error("Error fetching trades:", err);
    }
  }

  async function lockTradeFunds(trade: PendingTrade) {
    if (!account) {
      alert("Connect wallet first!");
      return;
    }

    if (!vendorInfo.isRegistered) {
      alert(
        "Not Registered as Vendor\n\n" +
          "You must register as a vendor before locking trades.\n\n" +
          "Please stake SUI to become a vendor first."
      );
      return;
    }

    if (!vendorInfo.isActive) {
      alert(
        "Vendor Account Not Active\n\n" +
          "Your vendor registration is pending admin approval.\n\n" +
          `Current stake: ${vendorInfo.stake} SUI\n\n` +
          "Please contact the admin to activate your vendor account."
      );
      return;
    }

    const currency = trade.currency;
    const tradeAmountDisplay = formatCurrencyAmount(trade.amount, currency);
    const currencyBalance = balances.find((b) => b.symbol === currency.symbol);
    const currentBalance = Number(currencyBalance?.balance || "0");
    const tradeAmountUnits = Number(trade.amount);
    const gasBuffer = 100_000_000; // 0.1 SUI for gas

    // For SUI, need balance for trade + gas; for other tokens, just need trade amount
    const isSui = currency.symbol === "SUI";
    const neededAmount = isSui ? tradeAmountUnits + gasBuffer : tradeAmountUnits;

    if (currentBalance < neededAmount) {
      const neededDisplay = formatCurrencyAmount(String(neededAmount), currency);
      const haveDisplay = formatCurrencyAmount(String(currentBalance), currency);
      alert(
        `Insufficient ${currency.symbol} balance!\n\n` +
          `Need: ${neededDisplay} ${currency.symbol}${isSui ? " (including gas)" : ""}\n` +
          `Have: ${haveDisplay} ${currency.symbol}\n\n` +
          `Get more from: https://faucet.sui.io`
      );
      return;
    }

    const fiatAmount = prompt(
      `Lock ${tradeAmountDisplay} ${currency.symbol} for this trade?\n\n` +
        `Enter fiat amount buyer will send:\n` +
        `(e.g., "250000 NGN" or "$100 USD")`,
      "50000 NGN"
    );

    if (!fiatAmount) return;

    const timeoutHours = prompt(
      "Enter escrow timeout in hours:\n(Recommended: 24-48 hours)",
      "24"
    );

    if (!timeoutHours) return;

    setLocking(trade.id);
    try {
      const tx = new Transaction();
      tx.setSender(account.address);
      tx.setGasBudget(100000000);

      const timeoutMs = Math.floor(Number(timeoutHours) * 3600000);

      // Split coins from gas for SUI, or use specific coin for other currencies
      let tradeCoin;
      if (currency.symbol === "SUI") {
        [tradeCoin] = tx.splitCoins(tx.gas, [tradeAmountUnits]);
      } else {
        // For non-SUI tokens, we need to get coins of that type
        const coins = await client.getCoins({
          owner: account.address,
          coinType: currency.typeArg,
        });
        if (coins.data.length === 0) {
          alert(`No ${currency.symbol} coins found in wallet!`);
          setLocking(null);
          return;
        }
        // Use the first coin or merge if needed
        const primaryCoin = tx.object(coins.data[0].coinObjectId);
        if (coins.data.length > 1) {
          // Merge additional coins into primary
          const otherCoins = coins.data.slice(1).map((c) => tx.object(c.coinObjectId));
          tx.mergeCoins(primaryCoin, otherCoins);
        }
        [tradeCoin] = tx.splitCoins(primaryCoin, [tradeAmountUnits]);
      }

      // Updated: lock_trade_funds now requires fee_config as first object arg
      tx.moveCall({
        target: `${PACKAGE_ID}::sell_offers::lock_trade_funds`,
        typeArguments: [trade.currencyType],
        arguments: [
          tx.object(trade.offerId),
          tx.object(trade.id),
          tradeCoin,
          tx.pure.u64(timeoutMs),
          tx.pure.string(fiatAmount),
          tx.object(FEE_CONFIG_ID),
          tx.object(VENDOR_REGISTRY_ID),
          tx.object(MESSAGE_REGISTRY_ID),
          tx.object(CLOCK_ID),
        ],
      });

      console.log("Submitting lock transaction...");

      signAndExecute(
        {
          transaction: tx,
          chain: "sui:testnet",
        },
        {
          onSuccess: (res) => {
            console.log("Lock successful:", res);
            const tradeValue = Number(tradeAmountDisplay);
            const fee = calculatePlatformFee(tradeValue);
            const netAmount = calculateNetAmount(tradeValue);
            alert(
              `Successfully locked ${tradeAmountDisplay} ${currency.symbol} in escrow!\n\n` +
                `Platform fee (0.5%): ${fee.toFixed(4)} ${currency.symbol}\n` +
                `You'll receive: ${netAmount.toFixed(4)} ${currency.symbol}\n\n` +
                `The buyer can now send you fiat.\n\n` +
                `Digest: ${res.digest}`
            );

            setLocking(null);
            setTimeout(() => {
              fetchAllTrades();
              fetchMyOffers();
              fetchAllBalances();
              fetchVendorInfo();
            }, 2000);
          },
          onError: (err) => {
            console.error("Lock error:", err);

            let errorMsg = "Transaction failed: ";
            if (err.message.includes("MoveAbort")) {
              if (err.message.includes("vendor_registry")) {
                errorMsg +=
                  "\n\nVendor verification failed. Your vendor account may not be properly activated.\n\nPlease contact admin.";
              } else {
                errorMsg +=
                  "\n\nSmart contract error. Please check:\n" +
                  "- You have enough balance\n" +
                  "- Trade is still pending\n" +
                  "- Offer is still active";
              }
            } else {
              errorMsg += err.message;
            }

            alert(errorMsg);
            setLocking(null);
          },
        }
      );
    } catch (err) {
      console.error("Error:", err);
      alert("Error: " + (err as Error).message);
      setLocking(null);
    }
  }

  // Cancel an expired pending trade (seller didn't lock within 10 min)
  async function cancelExpiredPendingTrade(trade: PendingTrade) {
    if (!account) return;

    const tx = new Transaction();
    tx.setSender(account.address);
    tx.setGasBudget(50000000);

    tx.moveCall({
      target: `${PACKAGE_ID}::sell_offers::cancel_expired_pending_trade`,
      typeArguments: [trade.currencyType],
      arguments: [
        tx.object(trade.id),
        tx.object(CLOCK_ID),
      ],
    });

    signAndExecute(
      {
        transaction: tx,
        chain: "sui:testnet",
      },
      {
        onSuccess: () => {
          alert("Expired trade cancelled successfully.");
          setTimeout(() => fetchAllTrades(), 2000);
        },
        onError: (err) => alert("Error cancelling trade: " + err.message),
      }
    );
  }

  // Check if a pending trade has expired (10 min timeout)
  function isPendingTradeExpired(trade: PendingTrade): boolean {
    const acceptedAt = Number(trade.acceptedAt);
    return Date.now() > acceptedAt + PENDING_TRADE_TIMEOUT_MS;
  }

  // Get remaining time for pending trade (in seconds)
  function getPendingTradeRemainingTime(trade: PendingTrade): number {
    const acceptedAt = Number(trade.acceptedAt);
    const expiresAt = acceptedAt + PENDING_TRADE_TIMEOUT_MS;
    const remaining = expiresAt - Date.now();
    return Math.max(0, Math.floor(remaining / 1000));
  }

  async function cancelOffer(offer: SellOffer) {
    if (!confirm("Cancel this offer? It will no longer be visible to buyers."))
      return;

    const tx = new Transaction();
    tx.setSender(account!.address);
    tx.setGasBudget(50000000);

    tx.moveCall({
      target: `${PACKAGE_ID}::sell_offers::cancel_sell_offer`,
      typeArguments: [offer.currencyType],
      arguments: [tx.object(offer.id)],
    });

    signAndExecute(
      {
        transaction: tx,
        chain: "sui:testnet",
      },
      {
        onSuccess: () => {
          alert("Offer cancelled!");
          setTimeout(() => fetchMyOffers(), 2000);
        },
        onError: (err) => alert("Error: " + err.message),
      }
    );
  }

  if (!account) {
    return (
      <div style={{ textAlign: "center", padding: "60px 20px", color: colors.text }}>
        <h2>Connect Your Wallet</h2>
        <p style={{ color: colors.textMuted }}>Connect to view your sell offers.</p>
      </div>
    );
  }

  return (
    <div style={{ color: colors.text, transition: "all 0.3s" }}>
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          marginBottom: "20px",
          flexWrap: "wrap",
          gap: "10px",
        }}
      >
        <h2 style={{ margin: 0, color: colors.text }}>My Sell Offers (Multi-Currency)</h2>
      </div>

      {/* Balances Display */}
      <div
        style={{
          display: "flex",
          gap: "15px",
          marginBottom: "20px",
          flexWrap: "wrap",
        }}
      >
        {balances.map((bal) => {
          const config = SUPPORTED_CURRENCIES[bal.symbol];
          return (
            <div
              key={bal.symbol}
              style={{
                padding: "12px 20px",
                backgroundColor: darkMode ? config.color + "25" : config.color + "15",
                border: `2px solid ${config.color}`,
                borderRadius: "8px",
                minWidth: "120px",
              }}
            >
              <div style={{ fontSize: "12px", color: colors.textMuted }}>
                {config.icon} {bal.symbol}
              </div>
              <div
                style={{
                  fontSize: "18px",
                  fontWeight: "700",
                  color: config.color,
                }}
              >
                {bal.displayBalance}
              </div>
            </div>
          );
        })}
      </div>

      {/* Vendor Status Banner */}
      <div
        style={{
          marginBottom: "20px",
          padding: "15px",
          backgroundColor: vendorInfo.isActive
            ? (darkMode ? "#064e3b" : "#dcfce7")
            : vendorInfo.isRegistered
            ? (darkMode ? "#422006" : "#fef3c7")
            : (darkMode ? "#450a0a" : "#fee2e2"),
          border: `2px solid ${
            vendorInfo.isActive
              ? "#10b981"
              : vendorInfo.isRegistered
              ? "#f59e0b"
              : "#ef4444"
          }`,
          borderRadius: "8px",
        }}
      >
        <div
          style={{
            fontWeight: "600",
            marginBottom: "8px",
            fontSize: "15px",
            color: vendorInfo.isActive
              ? (darkMode ? "#6ee7b7" : "#065f46")
              : vendorInfo.isRegistered
              ? (darkMode ? "#fcd34d" : "#92400e")
              : (darkMode ? "#fca5a5" : "#991b1b"),
          }}
        >
          {vendorInfo.isActive
            ? "Vendor Status: Active"
            : vendorInfo.isRegistered
            ? "Vendor Status: Pending Activation"
            : "Not a Registered Vendor"}
        </div>
        <div style={{
          fontSize: "13px",
          marginBottom: "8px",
          color: vendorInfo.isActive
            ? (darkMode ? "#6ee7b7" : "#065f46")
            : vendorInfo.isRegistered
            ? (darkMode ? "#fcd34d" : "#92400e")
            : (darkMode ? "#fca5a5" : "#991b1b"),
        }}>
          {vendorInfo.isActive
            ? `You can lock trades and complete transactions. Stake: ${vendorInfo.stake} SUI`
            : vendorInfo.isRegistered
            ? `Your registration is pending admin approval. Current stake: ${vendorInfo.stake} SUI. Contact admin to activate.`
            : "Register as a vendor to lock trades and sell tokens."}
        </div>
        {vendorInfo.isActive && (
          <div style={{ fontSize: "12px", color: darkMode ? "#6ee7b7" : "#065f46" }}>
            Active trades: {vendorInfo.activeTrades}
          </div>
        )}
      </div>

      {/* Pending Locks Section */}
      {pendingTrades.length > 0 && (
        <div style={{ marginBottom: "30px" }}>
          <h3
            style={{
              color: darkMode ? "#fbbf24" : "#f59e0b",
              marginBottom: "15px",
              display: "flex",
              alignItems: "center",
              gap: "8px",
            }}
          >
            Pending Locks ({pendingTrades.length})
          </h3>
          <div
            style={{
              backgroundColor: darkMode ? "#422006" : "#fef3c7",
              border: `2px solid ${darkMode ? "#fbbf24" : "#f59e0b"}`,
              borderRadius: "8px",
              padding: "12px",
              marginBottom: "15px",
              fontSize: "13px",
              color: darkMode ? "#fcd34d" : "#92400e",
            }}
          >
            <strong>Action Required:</strong> Buyers are waiting for you to lock
            tokens in escrow!
          </div>
          <div style={{ display: "grid", gap: "15px" }}>
            {pendingTrades.map((trade) => {
              const currency = trade.currency;
              const tradeAmountDisplay = formatCurrencyAmount(
                trade.amount,
                currency
              );
              const isLocking = locking === trade.id;
              const isExpired = isPendingTradeExpired(trade);
              const remainingSeconds = getPendingTradeRemainingTime(trade);
              const remainingMinutes = Math.floor(remainingSeconds / 60);
              const remainingSecs = remainingSeconds % 60;

              return (
                <div
                  key={trade.id}
                  style={{
                    padding: "20px",
                    backgroundColor: colors.cardBg,
                    border: `2px solid ${isExpired ? "#ef4444" : currency.color}`,
                    borderRadius: "8px",
                    boxShadow: darkMode ? "0 2px 4px rgba(0,0,0,0.3)" : "0 2px 4px rgba(0,0,0,0.1)",
                    opacity: isExpired ? 0.7 : 1,
                  }}
                >
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      marginBottom: "15px",
                      flexWrap: "wrap",
                      gap: "10px",
                    }}
                  >
                    <div>
                      <div style={{ display: "flex", alignItems: "center", gap: "8px", marginBottom: "5px" }}>
                        <span
                          style={{
                            padding: "4px 10px",
                            backgroundColor: currency.color,
                            color: "white",
                            borderRadius: "12px",
                            fontSize: "12px",
                            fontWeight: "600",
                          }}
                        >
                          {currency.icon} {currency.symbol}
                        </span>
                        {/* Timeout countdown */}
                        {!isExpired && (
                          <span
                            style={{
                              padding: "4px 10px",
                              backgroundColor: remainingSeconds < 120
                                ? (darkMode ? "#450a0a" : "#fee2e2")
                                : (darkMode ? "#422006" : "#fef3c7"),
                              color: remainingSeconds < 120
                                ? (darkMode ? "#fca5a5" : "#991b1b")
                                : (darkMode ? "#fcd34d" : "#92400e"),
                              borderRadius: "12px",
                              fontSize: "12px",
                              fontWeight: "600",
                            }}
                          >
                            {remainingMinutes}:{remainingSecs.toString().padStart(2, "0")} left
                          </span>
                        )}
                        {isExpired && (
                          <span
                            style={{
                              padding: "4px 10px",
                              backgroundColor: darkMode ? "#450a0a" : "#fee2e2",
                              color: darkMode ? "#fca5a5" : "#991b1b",
                              borderRadius: "12px",
                              fontSize: "12px",
                              fontWeight: "600",
                            }}
                          >
                            EXPIRED
                          </span>
                        )}
                      </div>
                      <div
                        style={{
                          fontWeight: "600",
                          fontSize: "20px",
                          marginBottom: "5px",
                          color: isExpired ? colors.textMuted : currency.color,
                        }}
                      >
                        {tradeAmountDisplay} {currency.symbol}
                      </div>
                      <div
                        style={{
                          fontSize: "13px",
                          color: colors.textMuted,
                          fontFamily: "monospace",
                        }}
                      >
                        Buyer: {trade.buyer.slice(0, 16)}...
                      </div>
                    </div>
                    <span
                      style={{
                        padding: "8px 16px",
                        backgroundColor: isExpired
                          ? (darkMode ? "#450a0a" : "#fee2e2")
                          : (darkMode ? "#422006" : "#fef3c7"),
                        border: `2px solid ${isExpired ? "#ef4444" : (darkMode ? "#fbbf24" : "#f59e0b")}`,
                        borderRadius: "12px",
                        fontSize: "13px",
                        fontWeight: "600",
                        color: isExpired
                          ? (darkMode ? "#fca5a5" : "#991b1b")
                          : (darkMode ? "#fcd34d" : "#92400e"),
                        height: "fit-content",
                      }}
                    >
                      {isExpired ? "Timeout Expired" : "Awaiting Lock"}
                    </span>
                  </div>

                  {/* Action buttons */}
                  {isExpired ? (
                    <button
                      onClick={() => cancelExpiredPendingTrade(trade)}
                      style={{
                        width: "100%",
                        padding: "12px",
                        backgroundColor: "#ef4444",
                        color: "white",
                        border: "none",
                        borderRadius: "6px",
                        cursor: "pointer",
                        fontWeight: "600",
                        fontSize: "15px",
                      }}
                    >
                      Cancel Expired Trade
                    </button>
                  ) : (
                    <button
                      onClick={() => lockTradeFunds(trade)}
                      disabled={isLocking || !vendorInfo.isActive}
                      style={{
                        width: "100%",
                        padding: "12px",
                        backgroundColor: isLocking
                          ? "#9ca3af"
                          : !vendorInfo.isActive
                          ? "#ef4444"
                          : currency.color,
                        color: "white",
                        border: "none",
                        borderRadius: "6px",
                        cursor:
                          isLocking || !vendorInfo.isActive
                            ? "not-allowed"
                            : "pointer",
                        fontWeight: "600",
                        fontSize: "15px",
                      }}
                    >
                      {isLocking
                        ? "Locking..."
                        : !vendorInfo.isActive
                        ? "Vendor Not Active"
                        : `Lock ${tradeAmountDisplay} ${currency.symbol} in Escrow`}
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Locked Trades Section - Active trades awaiting buyer payment */}
      {lockedTrades.length > 0 && (
        <div style={{ marginBottom: "30px" }}>
          <h3
            style={{
              color: "#3b82f6",
              marginBottom: "15px",
              display: "flex",
              alignItems: "center",
              gap: "8px",
            }}
          >
            Active Trades ({lockedTrades.length})
          </h3>
          <div
            style={{
              backgroundColor: darkMode ? "#1e3a5f" : "#dbeafe",
              border: "2px solid #3b82f6",
              borderRadius: "8px",
              padding: "12px",
              marginBottom: "15px",
              fontSize: "13px",
              color: darkMode ? "#93c5fd" : "#1e40af",
            }}
          >
            <strong>In Progress:</strong> These trades are locked in escrow. Wait for buyer to send fiat payment, then release the funds.
          </div>
          <div style={{ display: "grid", gap: "15px" }}>
            {lockedTrades.map((trade) => {
              const currency = trade.currency;
              const tradeAmountDisplay = formatCurrencyAmount(
                trade.amount,
                currency
              );

              return (
                <div
                  key={trade.id}
                  style={{
                    padding: "20px",
                    backgroundColor: colors.cardBg,
                    border: `2px solid ${currency.color}`,
                    borderRadius: "8px",
                    boxShadow: darkMode ? "0 2px 4px rgba(0,0,0,0.3)" : "0 2px 4px rgba(0,0,0,0.1)",
                  }}
                >
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      marginBottom: "15px",
                      flexWrap: "wrap",
                      gap: "10px",
                    }}
                  >
                    <div>
                      <div style={{ display: "flex", alignItems: "center", gap: "8px", marginBottom: "5px" }}>
                        <span
                          style={{
                            padding: "4px 10px",
                            backgroundColor: currency.color,
                            color: "white",
                            borderRadius: "12px",
                            fontSize: "12px",
                            fontWeight: "600",
                          }}
                        >
                          {currency.icon} {currency.symbol}
                        </span>
                      </div>
                      <div
                        style={{
                          fontWeight: "600",
                          fontSize: "20px",
                          marginBottom: "5px",
                          color: currency.color,
                        }}
                      >
                        {tradeAmountDisplay} {currency.symbol}
                      </div>
                      <div
                        style={{
                          fontSize: "13px",
                          color: colors.textMuted,
                          fontFamily: "monospace",
                        }}
                      >
                        Buyer: {trade.buyer.slice(0, 16)}...
                      </div>
                    </div>
                    <span
                      style={{
                        padding: "8px 16px",
                        backgroundColor: darkMode ? "#1e3a5f" : "#dbeafe",
                        border: "2px solid #3b82f6",
                        borderRadius: "12px",
                        fontSize: "13px",
                        fontWeight: "600",
                        color: darkMode ? "#93c5fd" : "#1e40af",
                        height: "fit-content",
                      }}
                    >
                      Locked in Escrow
                    </span>
                  </div>

                  {/* Chat Button with Unread Badge */}
                  <button
                    onClick={() => {
                      if (trade.threadId) {
                        setSelectedThreadId(trade.threadId);
                        setSelectedTradeId(trade.id);
                      } else {
                        alert("Message thread not found for this trade. It may still be syncing.");
                      }
                    }}
                    style={{
                      width: "100%",
                      padding: "12px",
                      backgroundColor: "#3b82f6",
                      color: "white",
                      border: "none",
                      borderRadius: "6px",
                      cursor: "pointer",
                      fontWeight: "600",
                      fontSize: "15px",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      gap: "8px",
                      position: "relative",
                    }}
                  >
                    💬 Chat with Buyer
                    {trade.unreadCount > 0 && (
                      <span
                        style={{
                          position: "absolute",
                          top: "-8px",
                          right: "-8px",
                          backgroundColor: "#ef4444",
                          color: "white",
                          borderRadius: "50%",
                          minWidth: "22px",
                          height: "22px",
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "center",
                          fontSize: "12px",
                          fontWeight: "700",
                          border: "2px solid white",
                          boxShadow: "0 2px 4px rgba(0,0,0,0.2)",
                        }}
                      >
                        {trade.unreadCount > 9 ? "9+" : trade.unreadCount}
                      </span>
                    )}
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Active Offers Section */}
      <h3 style={{ marginBottom: "15px", color: colors.text }}>Active Offers</h3>
      {loading && (
        <div style={{ textAlign: "center", padding: "40px" }}>
          <p style={{ color: colors.textMuted }}>Loading your offers...</p>
        </div>
      )}
      {/* Filter to show only offers that are active and have remaining amount, or are still relevant */}
      {!loading && offers.filter(o => o.isActive || Number(o.remainingAmount) > 0).length === 0 && (
        <div
          style={{
            textAlign: "center",
            padding: "60px 40px",
            backgroundColor: colors.cardBg,
            border: `1px solid ${colors.border}`,
            borderRadius: "8px",
          }}
        >
          <div style={{ fontSize: "48px", marginBottom: "10px" }}>Offers</div>
          <p style={{ fontSize: "18px", color: colors.textMuted, margin: "0 0 10px 0" }}>
            No sell offers yet
          </p>
          <p style={{ fontSize: "14px", color: colors.textMuted }}>
            Create one in the Sell Offers tab!
          </p>
        </div>
      )}

      <div style={{ display: "grid", gap: "20px" }}>
        {offers
          // Filter out offers that are fully depleted AND inactive (cancelled or expired with no remaining)
          .filter((offer) => {
            const isExpired = Date.now() > Number(offer.expiresAt);
            const hasRemaining = Number(offer.remainingAmount) > 0;
            // Show offer if: it's active and not expired, OR it has remaining amount
            // Hide if: it's inactive/cancelled/expired AND has no remaining amount
            return (offer.isActive && !isExpired) || hasRemaining;
          })
          .map((offer) => {
          const currency = offer.currency;
          const percentSold =
            ((Number(offer.totalAmount) - Number(offer.remainingAmount)) /
              Number(offer.totalAmount)) *
            100;
          const isExpired = Date.now() > Number(offer.expiresAt);
          const remainingDisplay = formatCurrencyAmount(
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

          return (
            <div
              key={offer.id}
              style={{
                padding: "20px",
                backgroundColor: colors.cardBg,
                border: `2px solid ${!offer.isActive || isExpired ? colors.border : currency.color}`,
                borderRadius: "8px",
                boxShadow: darkMode ? "0 1px 3px rgba(0,0,0,0.3)" : "0 1px 3px rgba(0,0,0,0.1)",
                opacity: !offer.isActive || isExpired ? 0.6 : 1,
              }}
            >
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  marginBottom: "15px",
                  flexWrap: "wrap",
                  gap: "8px",
                }}
              >
                <div style={{ display: "flex", gap: "10px", flexWrap: "wrap" }}>
                  {/* Currency Badge */}
                  <span
                    style={{
                      padding: "4px 12px",
                      backgroundColor: currency.color,
                      color: "white",
                      borderRadius: "12px",
                      fontSize: "13px",
                      fontWeight: "600",
                    }}
                  >
                    {currency.icon} {currency.symbol}
                  </span>
                  <span
                    style={{
                      padding: "4px 12px",
                      backgroundColor:
                        offer.isActive && !isExpired
                          ? (darkMode ? "#064e3b" : "#dcfce7")
                          : (darkMode ? "#450a0a" : "#fee2e2"),
                      color:
                        offer.isActive && !isExpired
                          ? (darkMode ? "#6ee7b7" : "#166534")
                          : (darkMode ? "#fca5a5" : "#991b1b"),
                      borderRadius: "12px",
                      fontSize: "13px",
                      fontWeight: "500",
                    }}
                  >
                    {offer.isActive && !isExpired
                      ? "Active"
                      : isExpired
                      ? "Expired"
                      : "Cancelled"}
                  </span>
                  {offer.sellerIsVendor && (
                    <span
                      style={{
                        padding: "4px 12px",
                        backgroundColor: darkMode ? "#1e3a5f" : "#dbeafe",
                        color: darkMode ? "#93c5fd" : "#1e40af",
                        borderRadius: "12px",
                        fontSize: "13px",
                        fontWeight: "500",
                      }}
                    >
                      Vendor
                    </span>
                  )}
                </div>
                <div style={{ fontSize: "12px", color: colors.textMuted }}>
                  Completed: {offer.totalTradesCompleted} trades
                </div>
                <div style={{ fontSize: "11px", color: colors.textMuted }}>
                  Listed: {new Date(Number(offer.createdAt)).toLocaleString()}
                </div>
              </div>

              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "1fr 1fr 1fr",
                  gap: "15px",
                  marginBottom: "15px",
                }}
              >
                <div>
                  <div
                    style={{
                      fontSize: "12px",
                      color: colors.textMuted,
                      marginBottom: "4px",
                    }}
                  >
                    Remaining
                  </div>
                  <div
                    style={{
                      fontSize: "20px",
                      fontWeight: "600",
                      color: currency.color,
                    }}
                  >
                    {remainingDisplay} {currency.symbol}
                  </div>
                  <div style={{ fontSize: "11px", color: colors.textMuted }}>
                    of {totalDisplay} {currency.symbol}
                  </div>
                </div>
                <div>
                  <div
                    style={{
                      fontSize: "12px",
                      color: colors.textMuted,
                      marginBottom: "4px",
                    }}
                  >
                    Price
                  </div>
                  <div style={{ fontSize: "16px", fontWeight: "600", color: colors.text }}>
                    {offer.pricePerToken}
                  </div>
                </div>
                <div>
                  <div
                    style={{
                      fontSize: "12px",
                      color: colors.textMuted,
                      marginBottom: "4px",
                    }}
                  >
                    Progress
                  </div>
                  <div style={{ fontSize: "16px", fontWeight: "600", color: colors.text }}>
                    {percentSold.toFixed(0)}% sold
                  </div>
                </div>
              </div>

              <div
                style={{
                  width: "100%",
                  height: "8px",
                  backgroundColor: colors.border,
                  borderRadius: "4px",
                  overflow: "hidden",
                  marginBottom: "15px",
                }}
              >
                <div
                  style={{
                    width: `${percentSold}%`,
                    height: "100%",
                    backgroundColor: currency.color,
                    transition: "width 0.3s",
                  }}
                />
              </div>

              <div
                style={{
                  padding: "12px",
                  backgroundColor: darkMode ? "#2a2a4a" : "#f9fafb",
                  borderRadius: "6px",
                  marginBottom: "15px",
                  fontSize: "13px",
                  color: colors.text,
                }}
              >
                <div style={{ marginBottom: "8px" }}>
                  <strong>Trade Range:</strong> {minDisplay} - {maxDisplay}{" "}
                  {currency.symbol}
                </div>
                <div>
                  <strong>Payment Details:</strong> {offer.paymentDetails}
                </div>
              </div>

              {/* Only show Cancel button if offer is active, not expired, and has remaining amount */}
              {offer.isActive && !isExpired && Number(offer.remainingAmount) > 0 && (
                <button
                  onClick={() => cancelOffer(offer)}
                  style={{
                    width: "100%",
                    padding: "10px",
                    backgroundColor: "#ef4444",
                    color: "white",
                    border: "none",
                    borderRadius: "6px",
                    cursor: "pointer",
                    fontWeight: "500",
                  }}
                >
                  Cancel Offer
                </button>
              )}
              {/* Show "Fully Sold" indicator when remaining is 0 */}
              {offer.isActive && !isExpired && Number(offer.remainingAmount) === 0 && (
                <div
                  style={{
                    width: "100%",
                    padding: "10px",
                    backgroundColor: darkMode ? "#064e3b" : "#dcfce7",
                    color: darkMode ? "#6ee7b7" : "#166534",
                    border: "2px solid #10b981",
                    borderRadius: "6px",
                    textAlign: "center",
                    fontWeight: "600",
                  }}
                >
                  ✅ Fully Sold
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Message Thread Modal */}
      {selectedThreadId && selectedTradeId && (
        <MessageThread
          threadId={selectedThreadId}
          tradeId={selectedTradeId}
          onClose={() => {
            setSelectedThreadId(null);
            setSelectedTradeId(null);
          }}
        />
      )}
    </div>
  );
}
