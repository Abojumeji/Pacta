// components/VendorRegistration.tsx
import { useEffect, useState } from "react";
import { Transaction } from "@mysten/sui/transactions";
import {
  useSignAndExecuteTransaction,
  useCurrentAccount,
} from "@mysten/dapp-kit";
import { SuiClient, getFullnodeUrl } from "@mysten/sui/client";
import { PACKAGE_ID, VENDOR_REGISTRY_ID } from "../lib/constants";
import { useTheme } from "../context/ThemeContext";

const client = new SuiClient({ url: getFullnodeUrl("testnet") });

export default function VendorRegistration() {
  const account = useCurrentAccount();
  const { mutate: signAndExecute } = useSignAndExecuteTransaction();
  const { darkMode, colors } = useTheme();
  const [stakeAmount, setStakeAmount] = useState("1");
  const [minStake, setMinStake] = useState("1");
  const [isVendor, setIsVendor] = useState(false);
  const [currentStake, setCurrentStake] = useState("0");
  const [staking, setStaking] = useState(false);
  const [unstaking, setUnstaking] = useState(false);
  const [balance, setBalance] = useState<string | null>(null);

  useEffect(() => {
    if (account) {
      checkVendorStatus();
      fetchBalance();
    }
  }, [account]);

  async function fetchBalance() {
    if (!account?.address) return;
    try {
      const bal = await client.getBalance({
        owner: account.address,
        coinType: "0x2::sui::SUI",
      });
      const balanceInSUI = (Number(bal.totalBalance) / 1_000_000_000).toFixed(
        4
      );
      setBalance(balanceInSUI);
    } catch (err) {
      console.error("Error fetching balance:", err);
      setBalance("Error");
    }
  }

  async function checkVendorStatus() {
    if (!account) return;

    try {
      const registryObj = await client.getObject({
        id: VENDOR_REGISTRY_ID,
        options: { showContent: true },
      });

      if (registryObj.data?.content && "fields" in registryObj.data.content) {
        const fields = registryObj.data.content.fields as any;

        // Get min stake (field is min_stake_sui in the contract)
        const minStakeValue = fields.min_stake_sui || fields.min_stake || "1000000000";
        setMinStake((Number(minStakeValue) / 1_000_000_000).toString());

        // Try to get vendor info from dynamic field
        const vendorsTableId = fields.vendors?.fields?.id?.id;

        if (vendorsTableId) {
          try {
            const dynamicField = await client.getDynamicFieldObject({
              parentId: vendorsTableId,
              name: {
                type: "address",
                value: account.address,
              },
            });

            if (
              dynamicField.data?.content &&
              "fields" in dynamicField.data.content
            ) {
              const vendorFields = (dynamicField.data.content.fields as any)
                .value.fields;
              // stake_sui is a Balance object with value field
              const stakeValue = vendorFields.stake_sui?.fields?.value ||
                                vendorFields.stake_sui ||
                                vendorFields.stake ||
                                "0";
              setCurrentStake((Number(stakeValue) / 1_000_000_000).toFixed(4));
              setIsVendor(true);
            } else {
              setIsVendor(false);
              setCurrentStake("0");
            }
          } catch (err) {
            // Not a vendor yet
            setIsVendor(false);
            setCurrentStake("0");
          }
        }
      }
    } catch (err) {
      console.error("Error checking vendor status:", err);
    }
  }

  async function stakeToBeVendor() {
    if (!account) {
      alert("Connect wallet first!");
      return;
    }

    const amount = Number(stakeAmount);
    const currentBalance = Number(balance || "0");
    const minRequired = Number(minStake);

    if (amount < minRequired && !isVendor) {
      alert(`Minimum stake is ${minRequired} SUI`);
      return;
    }

    const totalNeeded = amount + 0.01; // Amount + gas estimate
    if (currentBalance < totalNeeded) {
      alert(
        `Insufficient balance!\n\n` +
          `Need: ${totalNeeded.toFixed(4)} SUI (${amount} stake + 0.01 gas)\n` +
          `Have: ${currentBalance.toFixed(4)} SUI\n\n` +
          `Get more from: https://faucet.sui.io`
      );
      return;
    }

    setStaking(true);
    try {
      const tx = new Transaction();

      // ✅ Set sender explicitly
      tx.setSender(account.address);

      const stakeAmountMIST = Math.floor(amount * 1_000_000_000);

      // ✅ FIX: Use tx.gas and splitCoins
      const [stakeCoin] = tx.splitCoins(tx.gas, [stakeAmountMIST]);

      if (isVendor) {
        // Add stake
        tx.moveCall({
          target: `${PACKAGE_ID}::vendor_registry_v2::add_stake_sui`,
          arguments: [tx.object(VENDOR_REGISTRY_ID), stakeCoin],
        });
      } else {
        // Initial stake
        tx.moveCall({
          target: `${PACKAGE_ID}::vendor_registry_v2::stake_sui`,
          arguments: [tx.object(VENDOR_REGISTRY_ID), stakeCoin],
        });
      }

      signAndExecute(
        {
          transaction: tx,
        },
        {
          onSuccess: (res) => {
            console.log("Stake successful:", res);
            alert(`✅ Stake successful!\n\nDigest: ${res.digest}`);
            setStaking(false);
            setTimeout(() => {
              checkVendorStatus();
              fetchBalance();
            }, 2000);
          },
          onError: (err) => {
            console.error("Stake error:", err);
            alert("❌ Error: " + err.message);
            setStaking(false);
          },
        }
      );
    } catch (err) {
      console.error("Error:", err);
      alert("❌ Error: " + (err as Error).message);
      setStaking(false);
    }
  }

  async function unstake() {
    if (!account) return;

    if (
      !confirm(
        "Are you sure you want to unstake? You must have no active trades."
      )
    ) {
      return;
    }

    setUnstaking(true);
    try {
      const tx = new Transaction();
      tx.setSender(account.address);

      tx.moveCall({
        target: `${PACKAGE_ID}::vendor_registry_v2::unstake_sui`,
        arguments: [tx.object(VENDOR_REGISTRY_ID)],
      });

      signAndExecute(
        {
          transaction: tx,
        },
        {
          onSuccess: (res) => {
            alert("✅ Unstake successful! Digest: " + res.digest);
            setUnstaking(false);
            setTimeout(() => {
              checkVendorStatus();
              fetchBalance();
            }, 2000);
          },
          onError: (err) => {
            alert("❌ Error: " + err.message);
            setUnstaking(false);
          },
        }
      );
    } catch (err) {
      alert("❌ Error: " + (err as Error).message);
      setUnstaking(false);
    }
  }

  if (!account) {
    return (
      <div style={{ textAlign: "center", padding: "60px 20px", color: colors.text }}>
        <h2>👋 Connect Your Wallet</h2>
        <p style={{ color: colors.textMuted }}>
          Please connect your wallet to register as a vendor.
        </p>
      </div>
    );
  }

  return (
    <div style={{ maxWidth: "700px", margin: "0 auto", color: colors.text, transition: "all 0.3s" }}>
      <h2 style={{ marginBottom: "10px", color: colors.text }}>⭐ Become a Vendor</h2>
      <p style={{ color: colors.textMuted, marginBottom: "20px" }}>
        Stake SUI to become a vendor and start accepting trades from buyers.
      </p>

      {/* Balance Display */}
      <div
        style={{
          padding: "15px",
          backgroundColor: darkMode ? "#1e3a5f" : "#f0f9ff",
          border: "2px solid #3b82f6",
          borderRadius: "8px",
          marginBottom: "20px",
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
        }}
      >
        <span style={{ fontSize: "15px", color: darkMode ? "#93c5fd" : "#1e40af", fontWeight: "500" }}>
          💰 Your Balance:
        </span>
        <span style={{ fontSize: "18px", fontWeight: "700", color: darkMode ? "#93c5fd" : "#1e3a8a" }}>
          {balance || "0.0000"} SUI
        </span>
      </div>

      {/* Status Card */}
      <div
        style={{
          padding: "25px",
          backgroundColor: isVendor
            ? (darkMode ? "#064e3b" : "#dcfce7")
            : (darkMode ? "#422006" : "#fef3c7"),
          border: `2px solid ${isVendor ? "#10b981" : "#f59e0b"}`,
          borderRadius: "8px",
          marginBottom: "30px",
        }}
      >
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
          }}
        >
          <div>
            <h3
              style={{
                margin: "0 0 10px 0",
                color: isVendor
                  ? (darkMode ? "#6ee7b7" : "#166534")
                  : (darkMode ? "#fcd34d" : "#92400e"),
              }}
            >
              {isVendor ? "✅ You are a Vendor" : "⚠️ Not a Vendor Yet"}
            </h3>
            <div style={{ fontSize: "14px", color: isVendor ? (darkMode ? "#6ee7b7" : "#065f46") : (darkMode ? "#fcd34d" : "#92400e") }}>
              Current Stake: <strong>{currentStake} SUI</strong>
            </div>
            <div style={{ fontSize: "14px", color: isVendor ? (darkMode ? "#6ee7b7" : "#065f46") : (darkMode ? "#fcd34d" : "#92400e") }}>
              Minimum Stake Required: <strong>{minStake} SUI</strong>
            </div>
          </div>
          {isVendor && (
            <div
              style={{
                width: "60px",
                height: "60px",
                borderRadius: "50%",
                backgroundColor: "#10b981",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                fontSize: "30px",
              }}
            >
              ✓
            </div>
          )}
        </div>
      </div>

      {/* Info Cards */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "1fr 1fr",
          gap: "15px",
          marginBottom: "30px",
        }}
      >
        <div
          style={{
            padding: "20px",
            backgroundColor: colors.cardBg,
            border: `1px solid ${colors.border}`,
            borderRadius: "8px",
          }}
        >
          <div style={{ fontSize: "24px", marginBottom: "8px" }}>📈</div>
          <h4 style={{ margin: "0 0 8px 0", fontSize: "16px", color: colors.text }}>
            Earn Rewards
          </h4>
          <p style={{ margin: 0, fontSize: "13px", color: colors.textMuted }}>
            Accept trades and earn SUI by facilitating P2P transactions
          </p>
        </div>

        <div
          style={{
            padding: "20px",
            backgroundColor: colors.cardBg,
            border: `1px solid ${colors.border}`,
            borderRadius: "8px",
          }}
        >
          <div style={{ fontSize: "24px", marginBottom: "8px" }}>🛡️</div>
          <h4 style={{ margin: "0 0 8px 0", fontSize: "16px", color: colors.text }}>Build Trust</h4>
          <p style={{ margin: 0, fontSize: "13px", color: colors.textMuted }}>
            Your stake shows commitment and builds buyer confidence
          </p>
        </div>
      </div>

      {/* Stake Form */}
      <div
        style={{
          padding: "25px",
          backgroundColor: colors.cardBg,
          border: `1px solid ${colors.border}`,
          borderRadius: "8px",
          marginBottom: "20px",
        }}
      >
        <h3 style={{ marginTop: 0, color: colors.text }}>
          {isVendor ? "Add More Stake" : "Stake to Register"}
        </h3>

        <div style={{ marginBottom: "20px" }}>
          <label
            style={{ display: "block", marginBottom: "8px", fontWeight: "500", color: colors.text }}
          >
            Stake Amount (SUI)
          </label>
          <input
            type="number"
            step="0.1"
            min="0.1"
            value={stakeAmount}
            onChange={(e) => setStakeAmount(e.target.value)}
            style={{
              width: "100%",
              padding: "12px",
              borderRadius: "6px",
              border: `1px solid ${colors.inputBorder}`,
              fontSize: "16px",
              backgroundColor: colors.inputBg,
              color: colors.text,
            }}
            placeholder={`Minimum: ${minStake} SUI`}
          />
          <div style={{ fontSize: "12px", color: colors.textMuted, marginTop: "5px" }}>
            Recommended: {minStake} SUI or more (+ ~0.01 SUI for gas)
          </div>
        </div>

        <button
          onClick={stakeToBeVendor}
          disabled={
            staking || Number(balance || 0) < Number(stakeAmount) + 0.01
          }
          style={{
            width: "100%",
            padding: "14px",
            backgroundColor:
              staking || Number(balance || 0) < Number(stakeAmount) + 0.01
                ? "#9ca3af"
                : "#10b981",
            color: "white",
            border: "none",
            borderRadius: "6px",
            cursor:
              staking || Number(balance || 0) < Number(stakeAmount) + 0.01
                ? "not-allowed"
                : "pointer",
            fontWeight: "600",
            fontSize: "16px",
          }}
        >
          {staking
            ? "Staking..."
            : isVendor
            ? "➕ Add Stake"
            : "🚀 Stake & Become Vendor"}
        </button>

        {Number(balance || 0) < Number(stakeAmount) + 0.01 && (
          <div
            style={{
              marginTop: "10px",
              padding: "10px",
              backgroundColor: darkMode ? "#422006" : "#fef3c7",
              borderRadius: "6px",
              fontSize: "13px",
              color: darkMode ? "#fcd34d" : "#92400e",
            }}
          >
            ⚠️ Insufficient balance. Need{" "}
            {(Number(stakeAmount) + 0.01).toFixed(4)} SUI total
          </div>
        )}
      </div>

      {/* Unstake Section */}
      {isVendor && (
        <div
          style={{
            padding: "25px",
            backgroundColor: darkMode ? "#450a0a" : colors.cardBg,
            border: `1px solid ${darkMode ? "#ef4444" : "#fee2e2"}`,
            borderRadius: "8px",
          }}
        >
          <h3 style={{ marginTop: 0, color: darkMode ? "#fca5a5" : "#991b1b" }}>
            ⚠️ Unstake & Stop Being Vendor
          </h3>
          <p style={{ fontSize: "14px", color: colors.textMuted, marginBottom: "15px" }}>
            You can only unstake when you have no active trades. This will
            remove your vendor status and return your stake.
          </p>

          <button
            onClick={unstake}
            disabled={unstaking}
            style={{
              width: "100%",
              padding: "12px",
              backgroundColor: unstaking ? "#9ca3af" : "#ef4444",
              color: "white",
              border: "none",
              borderRadius: "6px",
              cursor: unstaking ? "not-allowed" : "pointer",
              fontWeight: "600",
            }}
          >
            {unstaking ? "Unstaking..." : "🔓 Unstake All"}
          </button>
        </div>
      )}

      {/* How it Works */}
      <div
        style={{
          marginTop: "30px",
          padding: "20px",
          backgroundColor: darkMode ? "#2a2a4a" : "#f9fafb",
          border: `1px solid ${colors.border}`,
          borderRadius: "8px",
        }}
      >
        <h3 style={{ marginTop: 0, color: colors.text }}>How It Works</h3>
        <ol style={{ paddingLeft: "20px", margin: 0, lineHeight: "1.8", color: colors.text }}>
          <li>Stake the minimum required SUI to register as a vendor</li>
          <li>Browse available trades in the Marketplace</li>
          <li>Accept trades by clicking "Accept Trade"</li>
          <li>Send fiat payment to the buyer using their payment details</li>
          <li>Mark payment as sent in your Vendor Dashboard</li>
          <li>Buyer confirms and releases SUI to you</li>
        </ol>
      </div>
    </div>
  );
}
