"use client";
// 'use client';
import VendorRegistryPage from "../components/VendorRegistryPage";
export default function Page() {
  return <VendorRegistryPage />;
}
import { useState, useEffect } from "react";
import {
  useCurrentAccount,
  useSignAndExecuteTransaction,
  useSuiClient,
} from "@mysten/dapp-kit";
import { Transaction } from "@mysten/sui/transactions";
import {
  PACKAGE_ID,
  VENDOR_REGISTRY_MODULE,
  VENDOR_REGISTRY_ID,
  MIN_STAKE_SUI,
} from "@/lib/constants";
import { formatSuiAmount, parseSuiAmount } from "@/lib/utils";
import TransactionStatus from "@/components/TransactionStatus";
import { VendorInfo } from "@/types/escrow";

if (!VENDOR_REGISTRY_ID) {
  return (
    <div className="max-w-4xl mx-auto p-6 bg-gray-50 rounded-lg">
      <p className="text-gray-600 text-center">
        Vendor Registry is not configured. Please add VENDOR_REGISTRY_ID to
        .env.local
      </p>
    </div>
  );
}

export default function VendorRegistryPage() {
  const account = useCurrentAccount();
  const client = useSuiClient();
  const { mutate: signAndExecute, isPending } = useSignAndExecuteTransaction();

  const [vendorInfo, setVendorInfo] = useState<VendorInfo | null>(null);
  const [minStake, setMinStake] = useState<string>("0");
  const [loading, setLoading] = useState(false);
  const [stakeAmount, setStakeAmount] = useState("");
  const [digest, setDigest] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    if (account) {
      fetchVendorInfo();
    }
  }, [account]);

  const fetchVendorInfo = async () => {
    if (!VENDOR_REGISTRY_ID || !account) return;

    setLoading(true);
    try {
      const obj = await client.getObject({
        id: VENDOR_REGISTRY_ID,
        options: { showContent: true },
      });

      if (obj.data?.content && "fields" in obj.data.content) {
        const fields = obj.data.content.fields as any;
        setMinStake(fields.min_stake);

        // Check if current user is a vendor
        const vendorsTable = fields.vendors.fields.id.id;

        try {
          const dynamicField = await client.getDynamicFieldObject({
            parentId: vendorsTable,
            name: {
              type: "address",
              value: account.address,
            },
          });

          if (
            dynamicField.data?.content &&
            "fields" in dynamicField.data.content
          ) {
            const vendorFields = (dynamicField.data.content.fields as any).value
              .fields;
            setVendorInfo({
              stake: vendorFields.stake,
              active_trades: vendorFields.active_trades,
              total_completed: vendorFields.total_completed,
              total_disputed: vendorFields.total_disputed,
              is_active: vendorFields.is_active,
            });
          } else {
            setVendorInfo(null);
          }
        } catch (err) {
          // User not in vendors table
          setVendorInfo(null);
        }
      }
    } catch (err: any) {
      console.error("Error fetching vendor info:", err);
      setError("Failed to fetch vendor information");
    } finally {
      setLoading(false);
    }
  };

  const handleStake = async () => {
    if (!account || !PACKAGE_ID || !VENDOR_REGISTRY_ID) {
      setError("Missing configuration or wallet not connected");
      return;
    }

    if (!stakeAmount || parseFloat(stakeAmount) <= 0) {
      setError("Please enter a valid stake amount");
      return;
    }

    setError("");
    setDigest("");

    try {
      const amountInMist = parseSuiAmount(stakeAmount);
      const tx = new Transaction();

      const [coin] = tx.splitCoins(tx.gas, [amountInMist]);

      tx.moveCall({
        target: `${PACKAGE_ID}::${VENDOR_REGISTRY_MODULE}::stake`,
        arguments: [tx.object(VENDOR_REGISTRY_ID), coin],
      });

      signAndExecute(
        {
          transaction: tx,
        },
        {
          onSuccess: (result) => {
            setDigest(result.digest);
            setStakeAmount("");
            setTimeout(() => fetchVendorInfo(), 2000);
          },
          onError: (err) => {
            setError(err.message || "Transaction failed");
          },
        }
      );
    } catch (err: any) {
      setError(err.message || "Failed to create transaction");
    }
  };

  const handleAddStake = async () => {
    if (!account || !PACKAGE_ID || !VENDOR_REGISTRY_ID) {
      setError("Missing configuration or wallet not connected");
      return;
    }

    if (!stakeAmount || parseFloat(stakeAmount) <= 0) {
      setError("Please enter a valid amount");
      return;
    }

    setError("");
    setDigest("");

    try {
      const amountInMist = parseSuiAmount(stakeAmount);
      const tx = new Transaction();

      const [coin] = tx.splitCoins(tx.gas, [amountInMist]);

      tx.moveCall({
        target: `${PACKAGE_ID}::${VENDOR_REGISTRY_MODULE}::add_stake`,
        arguments: [tx.object(VENDOR_REGISTRY_ID), coin],
      });

      signAndExecute(
        {
          transaction: tx,
        },
        {
          onSuccess: (result) => {
            setDigest(result.digest);
            setStakeAmount("");
            setTimeout(() => fetchVendorInfo(), 2000);
          },
          onError: (err) => {
            setError(err.message || "Transaction failed");
          },
        }
      );
    } catch (err: any) {
      setError(err.message || "Failed to create transaction");
    }
  };

  const handleUnstake = async () => {
    if (!account || !PACKAGE_ID || !VENDOR_REGISTRY_ID) {
      setError("Missing configuration or wallet not connected");
      return;
    }

    setError("");
    setDigest("");

    try {
      const tx = new Transaction();

      tx.moveCall({
        target: `${PACKAGE_ID}::${VENDOR_REGISTRY_MODULE}::unstake`,
        arguments: [tx.object(VENDOR_REGISTRY_ID)],
      });

      signAndExecute(
        {
          transaction: tx,
        },
        {
          onSuccess: (result) => {
            setDigest(result.digest);
            setTimeout(() => fetchVendorInfo(), 2000);
          },
          onError: (err) => {
            setError(err.message || "Transaction failed");
          },
        }
      );
    } catch (err: any) {
      setError(err.message || "Failed to create transaction");
    }
  };

  if (!account) {
    return (
      <div className="max-w-4xl mx-auto">
        <div className="bg-yellow-50 border border-yellow-200 rounded-lg p-6">
          <p className="text-yellow-800 font-medium">
            Please connect your wallet to access the Vendor Registry.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-4xl mx-auto">
      <div className="bg-white rounded-lg shadow-lg p-8 mb-6">
        <div className="flex items-center justify-between mb-6">
          <h1 className="text-3xl font-bold text-gray-900">Vendor Registry</h1>
          <button
            onClick={fetchVendorInfo}
            disabled={loading}
            className="px-4 py-2 bg-gray-100 text-gray-700 rounded hover:bg-gray-200 disabled:opacity-50"
          >
            {loading ? "Loading..." : "Refresh"}
          </button>
        </div>

        <div className="bg-purple-50 border border-purple-200 rounded-lg p-4 mb-6">
          <h3 className="font-semibold text-purple-900 mb-2">
            Become a Vendor:
          </h3>
          <p className="text-sm text-purple-800">
            Stake SUI to become an eligible vendor and accept escrow trades.
            Minimum stake: {formatSuiAmount(minStake)} SUI
          </p>
        </div>

        {loading ? (
          <div className="text-center py-8">
            <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-sui-blue mx-auto"></div>
            <p className="mt-4 text-gray-600">Loading vendor information...</p>
          </div>
        ) : vendorInfo ? (
          <div className="space-y-6">
            <div className="bg-green-50 border border-green-200 rounded-lg p-6">
              <h2 className="text-xl font-bold text-green-900 mb-4">
                Your Vendor Status
              </h2>

              <div className="grid md:grid-cols-2 gap-6">
                <div>
                  <p className="text-sm text-gray-600 mb-1">Current Stake</p>
                  <p className="text-2xl font-bold text-gray-900">
                    {formatSuiAmount(vendorInfo.stake)} SUI
                  </p>
                </div>
                <div>
                  <p className="text-sm text-gray-600 mb-1">Status</p>
                  <span
                    className={`inline-block px-3 py-1 rounded-full text-sm font-medium ${
                      vendorInfo.is_active
                        ? "bg-green-100 text-green-800"
                        : "bg-red-100 text-red-800"
                    }`}
                  >
                    {vendorInfo.is_active ? "Active" : "Inactive"}
                  </span>
                </div>
                <div>
                  <p className="text-sm text-gray-600 mb-1">Active Trades</p>
                  <p className="text-xl font-semibold text-gray-900">
                    {vendorInfo.active_trades}
                  </p>
                </div>
                <div>
                  <p className="text-sm text-gray-600 mb-1">Completed Trades</p>
                  <p className="text-xl font-semibold text-gray-900">
                    {vendorInfo.total_completed}
                  </p>
                </div>
                <div>
                  <p className="text-sm text-gray-600 mb-1">Disputed Trades</p>
                  <p className="text-xl font-semibold text-gray-900">
                    {vendorInfo.total_disputed}
                  </p>
                </div>
              </div>
            </div>

            <div className="bg-white border border-gray-200 rounded-lg p-6">
              <h3 className="text-lg font-bold text-gray-900 mb-4">
                Add More Stake
              </h3>
              <div className="flex gap-3">
                <input
                  type="number"
                  step="0.1"
                  min="0"
                  value={stakeAmount}
                  onChange={(e) => setStakeAmount(e.target.value)}
                  placeholder="Amount in SUI"
                  className="flex-1 px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-sui-blue"
                  disabled={isPending}
                />
                <button
                  onClick={handleAddStake}
                  disabled={
                    isPending || !stakeAmount || parseFloat(stakeAmount) <= 0
                  }
                  className="px-6 py-2 bg-purple-600 text-white rounded-lg hover:bg-purple-700 disabled:bg-gray-300"
                >
                  Add Stake
                </button>
              </div>
            </div>

            <button
              onClick={handleUnstake}
              disabled={isPending || vendorInfo.active_trades !== "0"}
              className="w-full bg-red-600 text-white py-3 rounded-lg hover:bg-red-700 disabled:bg-gray-300 disabled:cursor-not-allowed"
            >
              {vendorInfo.active_trades !== "0"
                ? "Cannot unstake with active trades"
                : "Unstake and Withdraw All"}
            </button>
          </div>
        ) : (
          <div className="space-y-6">
            <div className="bg-gray-50 border border-gray-200 rounded-lg p-6 text-center">
              <p className="text-gray-600 mb-4">
                You are not currently staked as a vendor
              </p>
              <p className="text-sm text-gray-500">
                Stake at least {formatSuiAmount(minStake)} SUI to become an
                eligible vendor
              </p>
            </div>

            <div className="bg-white border border-gray-200 rounded-lg p-6">
              <h3 className="text-lg font-bold text-gray-900 mb-4">
                Stake to Become Vendor
              </h3>
              <div className="space-y-4">
                <input
                  type="number"
                  step="0.1"
                  min="0"
                  value={stakeAmount}
                  onChange={(e) => setStakeAmount(e.target.value)}
                  placeholder={`Minimum: ${formatSuiAmount(minStake)} SUI`}
                  className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-sui-blue"
                  disabled={isPending}
                />
                <button
                  onClick={handleStake}
                  disabled={
                    isPending ||
                    !stakeAmount ||
                    parseFloat(stakeAmount) <
                      parseFloat(formatSuiAmount(minStake))
                  }
                  className="w-full bg-sui-blue text-white py-3 rounded-lg font-semibold hover:bg-blue-600 disabled:bg-gray-300 disabled:cursor-not-allowed"
                >
                  {isPending ? "Staking..." : "Stake and Become Vendor"}
                </button>
              </div>
            </div>
          </div>
        )}

        <TransactionStatus
          digest={digest}
          error={error}
          isPending={isPending}
        />
      </div>
    </div>
  );
}
