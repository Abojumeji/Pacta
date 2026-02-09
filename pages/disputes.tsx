"use client";
// 'use client';
import DisputePage from "@/components/DisputePage";
export default function Page() {
  return <DisputePage />;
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
  ESCROW_MODULE,
  SUI_COIN_TYPE,
  VENDOR_REGISTRY_ID,
  ADMIN_CAP_ID,
  ESCROW_STATES,
} from "../lib/constants";
import TransactionStatus from "../components/TransactionStatus";
import EscrowCard from "@/components/EscrowCard";
import type { EscrowData } from "../types/escrow";

export default function DisputePage() {
  const account = useCurrentAccount();
  const client = useSuiClient();
  const { mutate: signAndExecute, isPending } = useSignAndExecuteTransaction();

  const [acceptedEscrows, setAcceptedEscrows] = useState<EscrowData[]>([]);
  const [disputedEscrows, setDisputedEscrows] = useState<EscrowData[]>([]);
  const [loading, setLoading] = useState(false);
  const [digest, setDigest] = useState("");
  const [error, setError] = useState("");
  const [selectedEscrowId, setSelectedEscrowId] = useState("");
  const [activeTab, setActiveTab] = useState<"open" | "resolve">("open");

  useEffect(() => {
    if (account) {
      fetchEscrows();
    }
  }, [account]);

  const fetchEscrows = async () => {
    if (!PACKAGE_ID || !account) return;

    setLoading(true);
    try {
      const acceptedEvents = await client.queryEvents({
        query: {
          MoveEventType: `${PACKAGE_ID}::${ESCROW_MODULE}::TradeAccepted`,
        },
        limit: 50,
      });

      const disputeEvents = await client.queryEvents({
        query: {
          MoveEventType: `${PACKAGE_ID}::${ESCROW_MODULE}::DisputeOpened`,
        },
        limit: 50,
      });

      const allEvents = [...acceptedEvents.data, ...disputeEvents.data];

      const escrowPromises = allEvents.map(async (event: any) => {
        const escrowId = event.parsedJson.escrow_id;
        try {
          const obj = await client.getObject({
            id: escrowId,
            options: { showContent: true },
          });

          if (obj.data?.content && "fields" in obj.data.content) {
            const fields = obj.data.content.fields as any;
            return {
              id: escrowId,
              buyer: fields.buyer,
              vendor: fields.vendor.fields?.vec?.[0] || null,
              amount: fields.amount,
              state: fields.state,
              timeout_ms: fields.timeout_ms,
              created_at: fields.created_at,
            };
          }
        } catch (err) {
          console.error("Error fetching escrow:", err);
        }
        return null;
      });

      const escrowsData = (await Promise.all(escrowPromises)).filter(
        (e): e is EscrowData => e !== null
      );

      // Filter accepted escrows where user is buyer or vendor
      const accepted = escrowsData.filter(
        (e) =>
          e.state === ESCROW_STATES.ACCEPTED &&
          (e.buyer.toLowerCase() === account.address.toLowerCase() ||
            e.vendor?.toLowerCase() === account.address.toLowerCase())
      );

      // Filter disputed escrows
      const disputed = escrowsData.filter(
        (e) => e.state === ESCROW_STATES.DISPUTED
      );

      setAcceptedEscrows(accepted);
      setDisputedEscrows(disputed);
    } catch (err: any) {
      console.error("Error fetching escrows:", err);
      setError("Failed to fetch escrows");
    } finally {
      setLoading(false);
    }
  };

  const handleOpenDispute = async (escrowId: string) => {
    if (!account || !PACKAGE_ID) {
      setError("Missing configuration or wallet not connected");
      return;
    }

    setError("");
    setDigest("");
    setSelectedEscrowId(escrowId);

    try {
      const tx = new Transaction();

      tx.moveCall({
        target: `${PACKAGE_ID}::${ESCROW_MODULE}::open_dispute`,
        arguments: [tx.object(escrowId)],
        typeArguments: [SUI_COIN_TYPE],
      });

      signAndExecute(
        {
          transaction: tx,
        },
        {
          onSuccess: (result) => {
            setDigest(result.digest);
            setSelectedEscrowId("");
            setTimeout(() => fetchEscrows(), 2000);
          },
          onError: (err) => {
            setError(err.message || "Transaction failed");
            setSelectedEscrowId("");
          },
        }
      );
    } catch (err: any) {
      setError(err.message || "Failed to create transaction");
      setSelectedEscrowId("");
    }
  };

  const handleResolveDispute = async (
    escrowId: string,
    releaseToVendor: boolean
  ) => {
    if (!account || !PACKAGE_ID || !ADMIN_CAP_ID || !VENDOR_REGISTRY_ID) {
      setError("Missing admin capabilities or configuration");
      return;
    }

    setError("");
    setDigest("");
    setSelectedEscrowId(escrowId);

    try {
      const tx = new Transaction();

      tx.moveCall({
        target: `${PACKAGE_ID}::${ESCROW_MODULE}::resolve_dispute`,
        arguments: [
          tx.object(ADMIN_CAP_ID),
          tx.object(escrowId),
          tx.object(VENDOR_REGISTRY_ID),
          tx.pure.bool(releaseToVendor),
        ],
        typeArguments: [SUI_COIN_TYPE],
      });

      signAndExecute(
        {
          transaction: tx,
        },
        {
          onSuccess: (result) => {
            setDigest(result.digest);
            setSelectedEscrowId("");
            setTimeout(() => fetchEscrows(), 2000);
          },
          onError: (err) => {
            setError(err.message || "Transaction failed");
            setSelectedEscrowId("");
          },
        }
      );
    } catch (err: any) {
      setError(err.message || "Failed to create transaction");
      setSelectedEscrowId("");
    }
  };

  if (!account) {
    return (
      <div className="max-w-4xl mx-auto">
        <div className="bg-yellow-50 border border-yellow-200 rounded-lg p-6">
          <p className="text-yellow-800 font-medium">
            Please connect your wallet to manage disputes.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-6xl mx-auto">
      <div className="bg-white rounded-lg shadow-lg p-8 mb-6">
        <div className="flex items-center justify-between mb-4">
          <h1 className="text-3xl font-bold text-gray-900">
            Dispute Management
          </h1>
          <button
            onClick={fetchEscrows}
            disabled={loading}
            className="px-4 py-2 bg-gray-100 text-gray-700 rounded hover:bg-gray-200 disabled:opacity-50"
          >
            {loading ? "Loading..." : "Refresh"}
          </button>
        </div>

        <div className="flex space-x-2 mb-6">
          <button
            onClick={() => setActiveTab("open")}
            className={`px-4 py-2 rounded-lg font-medium transition ${
              activeTab === "open"
                ? "bg-sui-blue text-white"
                : "bg-gray-100 text-gray-700 hover:bg-gray-200"
            }`}
          >
            Open Dispute ({acceptedEscrows.length})
          </button>
          <button
            onClick={() => setActiveTab("resolve")}
            className={`px-4 py-2 rounded-lg font-medium transition ${
              activeTab === "resolve"
                ? "bg-sui-blue text-white"
                : "bg-gray-100 text-gray-700 hover:bg-gray-200"
            }`}
          >
            Resolve Disputes ({disputedEscrows.length})
          </button>
        </div>

        {activeTab === "open" ? (
          <div className="bg-red-50 border border-red-200 rounded-lg p-4">
            <h3 className="font-semibold text-red-900 mb-2">Open Dispute:</h3>
            <p className="text-sm text-red-800">
              Both buyers and vendors can open disputes on accepted escrows.
              Admin will review and resolve.
            </p>
          </div>
        ) : (
          <div className="bg-purple-50 border border-purple-200 rounded-lg p-4">
            <h3 className="font-semibold text-purple-900 mb-2">
              Resolve Disputes (Admin Only):
            </h3>
            <p className="text-sm text-purple-800">
              Admin can resolve disputes by releasing funds to either vendor or
              buyer. Requires AdminCap ownership.
            </p>
          </div>
        )}
      </div>

      {loading ? (
        <div className="text-center py-12">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-sui-blue mx-auto"></div>
          <p className="mt-4 text-gray-600">Loading escrows...</p>
        </div>
      ) : activeTab === "open" ? (
        acceptedEscrows.length === 0 ? (
          <div className="bg-gray-50 rounded-lg p-12 text-center">
            <p className="text-gray-600 text-lg">No accepted escrows</p>
            <p className="text-gray-500 text-sm mt-2">
              You can only open disputes for accepted escrows where you are
              buyer or vendor
            </p>
          </div>
        ) : (
          <div className="grid md:grid-cols-2 gap-6">
            {acceptedEscrows.map((escrow) => (
              <div key={escrow.id}>
                <EscrowCard escrow={escrow} currentAddress={account.address} />
                <button
                  onClick={() => handleOpenDispute(escrow.id)}
                  disabled={isPending && selectedEscrowId === escrow.id}
                  className="mt-2 w-full bg-red-600 text-white py-2 px-4 rounded hover:bg-red-700 disabled:bg-gray-300"
                >
                  {isPending && selectedEscrowId === escrow.id
                    ? "Opening Dispute..."
                    : "Open Dispute"}
                </button>
              </div>
            ))}
          </div>
        )
      ) : disputedEscrows.length === 0 ? (
        <div className="bg-gray-50 rounded-lg p-12 text-center">
          <p className="text-gray-600 text-lg">No disputed escrows</p>
        </div>
      ) : (
        <div className="grid md:grid-cols-2 gap-6">
          {disputedEscrows.map((escrow) => (
            <div key={escrow.id}>
              <EscrowCard escrow={escrow} currentAddress={account.address} />
              <div className="mt-2 flex gap-2">
                <button
                  onClick={() => handleResolveDispute(escrow.id, true)}
                  disabled={isPending && selectedEscrowId === escrow.id}
                  className="flex-1 bg-green-600 text-white py-2 px-4 rounded hover:bg-green-700 disabled:bg-gray-300"
                >
                  Release to Vendor
                </button>
                <button
                  onClick={() => handleResolveDispute(escrow.id, false)}
                  disabled={isPending && selectedEscrowId === escrow.id}
                  className="flex-1 bg-blue-600 text-white py-2 px-4 rounded hover:bg-blue-700 disabled:bg-gray-300"
                >
                  Refund to Buyer
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      <TransactionStatus
        digest={digest}
        error={error}
        isPending={isPending && !!selectedEscrowId}
      />
    </div>
  );
}
