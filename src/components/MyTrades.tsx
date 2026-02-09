// components/MyTrades.tsx - Multi-Currency Support
import { useEffect, useState } from "react";
import { Transaction } from "@mysten/sui/transactions";
import {
  useSignAndExecuteTransaction,
  useCurrentAccount,
} from "@mysten/dapp-kit";
import { SuiClient, getFullnodeUrl } from "@mysten/sui/client";
import MessageThread from "./MessageThread";
import DisputeModal, { type DisputeData } from "./DisputeModal";
import DisputeResponseModal, { type DisputeResponseData } from "./DisputeResponseModal";
import AdminQuestionResponseModal, { type AdminQuestion } from "./AdminQuestionResponseModal";
import {
  PACKAGE_ID,
  CLOCK_ID,
  VENDOR_REGISTRY_ID,
  ESCROW_ADMINCAP_ID,
  FEE_CONFIG_ID,
  SUPPORTED_CURRENCIES,
  formatCurrencyAmount,
  getCurrencyByType,
  PENDING_TRADE_TIMEOUT_MS,
} from "../lib/constants";

// Payment window timeout (30 minutes = 1,800,000 ms)
const PAYMENT_WINDOW_MS = 1_800_000;
import { useTheme } from "../context/ThemeContext";

import type { CurrencyConfig } from "../lib/constants";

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

interface DisputeInfo {
  reason: string;
  category: string;
  evidence: string;
  openedBy: string;
  openedAt?: string;
  hasResponded: boolean;
  adminQuestions?: AdminQuestion[];
}

interface EscrowDetails {
  id: string;
  buyer: string;
  vendor: string | null;
  amount: string;
  state: number;
  fiatAmount: string;
  paymentDetails: string;
  paymentSentAt: string | null;
  createdAt: string;
  acceptedAt: string | null; // When vendor accepted (for payment window countdown)
  timeoutMs: string;
  currencyType: string; // Currency type argument (e.g., "0x2::sui::SUI")
  disputeInfo?: DisputeInfo; // Added for dispute details
  isFromSellOffer?: boolean; // True if this escrow originated from a sell offer
}

// Interface for pending accepted trades (before lock)
interface PendingAcceptedTrade {
  id: string;
  offerId: string;
  seller: string;
  buyer: string;
  amount: string;
  state: number;
  createdAt: string;
  currencyType: string; // Currency type argument
}

const ADMIN_ADDRESS = "0x10cbd0edc25327240d17348b3ddf8f93de9ee23dbdbe995a0998b147accad4cc";

export default function MyTrades() {
  const account = useCurrentAccount();
  const { mutate: signAndExecute } = useSignAndExecuteTransaction();
  const { darkMode, colors } = useTheme();
  const [escrows, setEscrows] = useState<EscrowDetails[]>([]);
  const [pendingAccepted, setPendingAccepted] = useState<
    PendingAcceptedTrade[]
  >([]);
  const [loading, setLoading] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);
  const isMobile = useIsMobile();

  // Messaging state
  const [activeThreadId, setActiveThreadId] = useState<string | null>(null);
  const [activeTradeId, setActiveTradeId] = useState<string | null>(null);
  const [messageThreads, setMessageThreads] = useState<Map<string, string>>(new Map());
  const [unreadCounts, setUnreadCounts] = useState<Map<string, number>>(new Map());
  // Map escrow_id -> trade_id for offer-based trades (needed for message thread lookup)
  const [escrowToTradeMap, setEscrowToTradeMap] = useState<Map<string, string>>(new Map());

  // Dispute modal state
  const [disputeModalOpen, setDisputeModalOpen] = useState(false);
  const [disputeEscrow, setDisputeEscrow] = useState<EscrowDetails | null>(null);
  const [responseModalOpen, setResponseModalOpen] = useState(false);
  const [responseEscrow, setResponseEscrow] = useState<EscrowDetails | null>(null);
  const [adminQuestionsModalOpen, setAdminQuestionsModalOpen] = useState(false);
  const [adminQuestionsEscrow, setAdminQuestionsEscrow] = useState<EscrowDetails | null>(null);

  // Countdown refresh state
  const [, forceUpdate] = useState(0);

  useEffect(() => {
    if (account) {
      setIsAdmin(account.address.toLowerCase() === ADMIN_ADDRESS.toLowerCase());
      fetchEscrows();
      fetchPendingAccepted(); // Fetch pending accepted trades
      const interval = setInterval(() => {
        fetchEscrows();
        fetchPendingAccepted();
      }, 8000);
      return () => clearInterval(interval);
    }
  }, [account]);

  // Fetch message threads after escrows are loaded (needs escrow data for participant matching)
  useEffect(() => {
    if (account && escrows.length > 0) {
      fetchMessageThreads();
    }
  }, [account, escrows]);

  // Countdown refresh every second when there are trades needing countdown
  useEffect(() => {
    const hasAcceptedTrades = escrows.some(e => e.state === 1);
    const hasPendingLock = pendingAccepted.length > 0;
    if (hasAcceptedTrades || hasPendingLock) {
      const countdownInterval = setInterval(() => forceUpdate(n => n + 1), 1000);
      return () => clearInterval(countdownInterval);
    }
  }, [escrows, pendingAccepted]);

  // ✅ NEW: Fetch trades buyer accepted but vendor hasn't locked yet
  async function fetchPendingAccepted() {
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
        .filter((event: any) => event.parsedJson.buyer === account.address)
        .map(async (event: any) => {
          const tradeId = event.parsedJson.trade_id;
          try {
            const obj = await client.getObject({
              id: tradeId,
              options: { showContent: true, showType: true },
            });

            if (obj.data?.content && "fields" in obj.data.content) {
              const fields = obj.data.content.fields as any;

              // Extract currency type from object type
              let currencyType = "0x2::sui::SUI";
              if (obj.data.type) {
                const typeMatch = obj.data.type.match(/<(.+)>/);
                if (typeMatch && typeMatch[1]) {
                  currencyType = typeMatch[1];
                }
              }

              return {
                id: tradeId,
                offerId: fields.offer_id || "",
                seller: fields.seller || "",
                buyer: fields.buyer || "",
                amount: fields.amount || "0",
                state: fields.state || 0,
                createdAt: fields.created_at || "0",
                currencyType,
              };
            }
          } catch (err) {
            console.error("Error fetching trade:", tradeId, err);
          }
          return null;
        });

      const allTrades = (await Promise.all(tradePromises)).filter(
        Boolean
      ) as PendingAcceptedTrade[];

      // ✅ Only show trades in state 0 (pending lock from vendor)
      const pending = allTrades.filter((t) => t.state === 0);
      console.log(
        `Buyer has ${pending.length} pending accepted trades (waiting for vendor lock)`
      );
      setPendingAccepted(pending);
    } catch (err) {
      console.error("Error fetching pending accepted trades:", err);
    }
  }

  async function fetchEscrows() {
    if (!account) return;
    setLoading(true);
    try {
      // ✅ Query ALL relevant events including TradeLocked and OfferAccepted from sell_offers
      const [tradeLockEvents, offerAcceptedEvents, createdEvents, acceptedEvents, paymentEvents] =
        await Promise.all([
          client.queryEvents({
            query: {
              MoveEventType: `${PACKAGE_ID}::sell_offers::TradeLocked`,
            },
            limit: 100,
            order: "descending",
          }),
          client.queryEvents({
            query: {
              MoveEventType: `${PACKAGE_ID}::sell_offers::OfferAccepted`,
            },
            limit: 100,
            order: "descending",
          }),
          client.queryEvents({
            query: {
              MoveEventType: `${PACKAGE_ID}::escrow_protocol::TradeCreated`,
            },
            limit: 100,
            order: "descending",
          }),
          client.queryEvents({
            query: {
              MoveEventType: `${PACKAGE_ID}::escrow_protocol::TradeAccepted`,
            },
            limit: 100,
            order: "descending",
          }),
          client.queryEvents({
            query: {
              MoveEventType: `${PACKAGE_ID}::escrow_protocol::PaymentSent`,
            },
            limit: 100,
            order: "descending",
          }),
        ]);

      console.log("Events found:", {
        tradeLock: tradeLockEvents.data.length,
        offerAccepted: offerAcceptedEvents.data.length,
        created: createdEvents.data.length,
        accepted: acceptedEvents.data.length,
        payment: paymentEvents.data.length,
      });

      // Debug: Log first TradeLocked event to see its structure
      if (tradeLockEvents.data.length > 0) {
        console.log("Sample TradeLocked event:", tradeLockEvents.data[0]);
        console.log("TradeLocked parsedJson:", tradeLockEvents.data[0].parsedJson);
      }

      // Debug: Log first OfferAccepted event to see its structure
      if (offerAcceptedEvents.data.length > 0) {
        console.log("Sample OfferAccepted event:", offerAcceptedEvents.data[0]);
        console.log("OfferAccepted parsedJson:", offerAcceptedEvents.data[0].parsedJson);
      }

      const allEvents = [
        ...tradeLockEvents.data,
        ...offerAcceptedEvents.data,
        ...createdEvents.data,
        ...acceptedEvents.data,
        ...paymentEvents.data,
      ];

      const escrowIds = new Set<string>();
      // Build escrow_id -> trade_id mapping from sell offer events
      const escrowTradeMapping = new Map<string, string>();

      // Track seller-buyer pairs from OfferAccepted events
      // Format: "seller_address:buyer_address" -> true
      const sellOfferPairs = new Map<string, boolean>();

      allEvents.forEach((event: any) => {
        if (event.parsedJson?.escrow_id) {
          escrowIds.add(event.parsedJson.escrow_id);
        }

        // Track TradeLocked events (has escrow_id)
        if (event.parsedJson?.trade_id && event.parsedJson?.escrow_id) {
          escrowTradeMapping.set(event.parsedJson.escrow_id, event.parsedJson.trade_id);
          console.log(`TradeLocked: escrow ${event.parsedJson.escrow_id.slice(0,12)}`);
        }

        // Track OfferAccepted events by seller-buyer pair
        // In OfferAccepted: seller = vendor who created offer, buyer = user who accepted
        // In Escrow: buyer field = seller from offer, vendor field = buyer from offer
        if (event.type?.includes('OfferAccepted') && event.parsedJson?.seller && event.parsedJson?.buyer) {
          const key = `${event.parsedJson.seller.toLowerCase()}:${event.parsedJson.buyer.toLowerCase()}`;
          sellOfferPairs.set(key, true);
          console.log(`OfferAccepted: seller=${event.parsedJson.seller.slice(0,12)}, buyer=${event.parsedJson.buyer.slice(0,12)}`);
        }
      });

      // Update the escrow-to-trade mapping state
      setEscrowToTradeMap(escrowTradeMapping);

      console.log(`Found ${escrowIds.size} unique escrow IDs:`, Array.from(escrowIds).map(id => id.slice(0, 16)));

      const escrowPromises = Array.from(escrowIds).map(async (escrowId) => {
        try {
          const obj = await client.getObject({
            id: escrowId,
            options: { showContent: true, showType: true },
          });

          if (obj.data?.content && "fields" in obj.data.content) {
            const fields = obj.data.content.fields as any;

            // Extract currency type from object type
            let currencyType = "0x2::sui::SUI";
            if (obj.data.type) {
              const typeMatch = obj.data.type.match(/<(.+)>/);
              if (typeMatch && typeMatch[1]) {
                currencyType = typeMatch[1];
              }
            }

            // Amount is a Balance object, so extract the value
            const amountValue = fields.amount?.fields?.value || fields.amount || "0";

            // Parse vendor from Option<address> - handle different formats
            let vendorAddress = null;
            if (fields.vendor) {
              // Try different Option formats
              if (typeof fields.vendor === 'string') {
                vendorAddress = fields.vendor;
              } else if (fields.vendor.fields?.vec?.[0]) {
                vendorAddress = fields.vendor.fields.vec[0];
              } else if (fields.vendor.vec?.[0]) {
                vendorAddress = fields.vendor.vec[0];
              } else if (Array.isArray(fields.vendor) && fields.vendor[0]) {
                vendorAddress = fields.vendor[0];
              }
            }

            // Parse payment_sent_at from Option<u64>
            let paymentSentAt = null;
            if (fields.payment_sent_at) {
              if (fields.payment_sent_at.fields?.vec?.[0]) {
                paymentSentAt = fields.payment_sent_at.fields.vec[0];
              } else if (fields.payment_sent_at.vec?.[0]) {
                paymentSentAt = fields.payment_sent_at.vec[0];
              }
            }

            // Parse accepted_at from Option<u64> (for payment window countdown)
            let acceptedAt = null;
            if (fields.accepted_at) {
              if (fields.accepted_at.fields?.vec?.[0]) {
                acceptedAt = fields.accepted_at.fields.vec[0];
              } else if (fields.accepted_at.vec?.[0]) {
                acceptedAt = fields.accepted_at.vec[0];
              }
            }

            console.log(`Escrow ${escrowId.slice(0,8)}: buyer=${fields.buyer?.slice(0,8)}, vendor=${vendorAddress?.slice(0,8) || 'none'}, state=${fields.state}`);

            // Fetch dispute info if in disputed state
            let disputeInfo: DisputeInfo | undefined;
            if (fields.state === 5) {
              try {
                // Query for DisputeOpened event for this escrow
                const disputeEvents = await client.queryEvents({
                  query: {
                    MoveEventType: `${PACKAGE_ID}::escrow_protocol::DisputeOpened`,
                  },
                  limit: 50,
                  order: "descending",
                });

                const disputeEvent = disputeEvents.data.find(
                  (e: any) => (e.parsedJson as any)?.escrow_id === escrowId
                );

                if (disputeEvent) {
                  const eventData = disputeEvent.parsedJson as any;
                  const rawReason = eventData.reason || "";

                  // Try to parse as JSON (new structured format)
                  try {
                    const parsed = JSON.parse(rawReason);
                    // Load admin questions
                    const questionsKey = `admin_questions_${escrowId}`;
                    const storedQuestions = localStorage.getItem(questionsKey);
                    let adminQuestions: AdminQuestion[] = [];
                    if (storedQuestions) {
                      try {
                        adminQuestions = JSON.parse(storedQuestions);
                      } catch {
                        // Ignore parse errors
                      }
                    }

                    disputeInfo = {
                      category: parsed.category || "other",
                      reason: parsed.reason || rawReason,
                      evidence: parsed.evidence || "",
                      openedBy: eventData.opened_by || "",
                      openedAt: disputeEvent.timestampMs || undefined,
                      hasResponded: !!localStorage.getItem(`dispute_response_${escrowId}`),
                      adminQuestions,
                    };
                  } catch {
                    // Load admin questions for old format too
                    const questionsKey = `admin_questions_${escrowId}`;
                    const storedQuestions = localStorage.getItem(questionsKey);
                    let adminQuestions: AdminQuestion[] = [];
                    if (storedQuestions) {
                      try {
                        adminQuestions = JSON.parse(storedQuestions);
                      } catch {
                        // Ignore parse errors
                      }
                    }

                    // Old format - plain text
                    disputeInfo = {
                      category: "other",
                      reason: rawReason,
                      evidence: "",
                      openedBy: eventData.opened_by || "",
                      openedAt: disputeEvent.timestampMs || undefined,
                      hasResponded: !!localStorage.getItem(`dispute_response_${escrowId}`),
                      adminQuestions,
                    };
                  }
                }
              } catch (err) {
                console.error("Error fetching dispute info:", err);
              }
            }

            // Check if this escrow came from a sell offer by matching buyer-vendor pair
            // In sell offer: buyer field = seller from OfferAccepted, vendor field = buyer from OfferAccepted
            const escrowBuyer = fields.buyer?.toLowerCase();
            const escrowVendor = vendorAddress?.toLowerCase();
            const pairKey = escrowBuyer && escrowVendor ? `${escrowBuyer}:${escrowVendor}` : null;
            const isFromSellOffer = pairKey ? sellOfferPairs.has(pairKey) : false;

            console.log(`Escrow ${escrowId.slice(0, 12)}: buyer=${escrowBuyer?.slice(0,8)}, vendor=${escrowVendor?.slice(0,8)}, isFromSellOffer: ${isFromSellOffer}`);

            return {
              id: escrowId,
              buyer: fields.buyer || "",
              vendor: vendorAddress,
              amount: amountValue,
              state: fields.state || 0,
              fiatAmount: fields.fiat_amount || "",
              paymentDetails: fields.payment_details || "",
              paymentSentAt: paymentSentAt,
              createdAt: fields.created_at || "0",
              acceptedAt: acceptedAt,
              timeoutMs: fields.timeout_ms || "0",
              currencyType,
              disputeInfo,
              isFromSellOffer,
            };
          }
        } catch (err) {
          console.error("Error fetching escrow:", escrowId, err);
        }
        return null;
      });

      const escrowResults = await Promise.all(escrowPromises);
      const allEscrows = escrowResults.filter(
        (e) => e !== null
      ) as EscrowDetails[];

      console.log("All escrows found:", allEscrows.map(e => ({
        id: e.id.slice(0, 16),
        buyer: e.buyer.slice(0, 16),
        vendor: e.vendor?.slice(0, 16) || "none",
        state: e.state
      })));
      console.log("Current user:", account.address);

      // ✅ Show trades where user is buyer OR vendor
      const myEscrows = allEscrows.filter(
        (escrow) =>
          escrow.buyer.toLowerCase() === account.address.toLowerCase() ||
          escrow.vendor?.toLowerCase() === account.address.toLowerCase()
      );

      console.log(`User has ${myEscrows.length} escrow trades (filtered from ${allEscrows.length} total)`);
      setEscrows(myEscrows);
    } catch (err) {
      console.error("Error fetching escrows:", err);
    }
    setLoading(false);
  }

  const getStateName = (state: number) => {
    const states = [
      "Created",
      "Accepted",
      "Payment Sent",
      "Released",
      "Refunded",
      "Disputed",
    ];
    return states[state] || "Unknown";
  };

  const getStateColor = (state: number) => {
    const colors = {
      0: { bg: "#dbeafe", text: "#1e40af" },
      1: { bg: "#fef3c7", text: "#92400e" },
      2: { bg: "#e0e7ff", text: "#3730a3" },
      3: { bg: "#dcfce7", text: "#166534" },
      4: { bg: "#fee2e2", text: "#991b1b" },
      5: { bg: "#fed7aa", text: "#9a3412" },
    };
    return (
      colors[state as keyof typeof colors] || { bg: "#e5e5e5", text: "#666" }
    );
  };

  // Helper to get currency display info
  function getCurrencyDisplay(currencyType: string): CurrencyConfig {
    return getCurrencyByType(currencyType) || SUPPORTED_CURRENCIES.SUI;
  }

  // Payment window countdown helpers
  // Use acceptedAt if available, otherwise fallback to createdAt
  function getAcceptedTime(escrow: EscrowDetails): number {
    if (escrow.acceptedAt) return Number(escrow.acceptedAt);
    // Fallback to createdAt if acceptedAt not available
    return Number(escrow.createdAt);
  }

  function isPaymentWindowExpired(escrow: EscrowDetails): boolean {
    if (escrow.state !== 1) return false;
    const acceptedAt = getAcceptedTime(escrow);
    return Date.now() > acceptedAt + PAYMENT_WINDOW_MS;
  }

  function getPaymentWindowRemainingTime(escrow: EscrowDetails): number {
    const acceptedAt = getAcceptedTime(escrow);
    const expiresAt = acceptedAt + PAYMENT_WINDOW_MS;
    const remaining = expiresAt - Date.now();
    return Math.max(0, Math.floor(remaining / 1000));
  }

  function formatCountdown(seconds: number): string {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins}:${secs.toString().padStart(2, "0")}`;
  }

  // Pending lock countdown helpers (10 minute timeout for seller to lock)
  function isPendingLockExpired(trade: PendingAcceptedTrade): boolean {
    const createdAt = Number(trade.createdAt);
    return Date.now() > createdAt + PENDING_TRADE_TIMEOUT_MS;
  }

  function getPendingLockRemainingTime(trade: PendingAcceptedTrade): number {
    const createdAt = Number(trade.createdAt);
    const expiresAt = createdAt + PENDING_TRADE_TIMEOUT_MS;
    const remaining = expiresAt - Date.now();
    return Math.max(0, Math.floor(remaining / 1000));
  }

  // Cancel trade when payment window expired (crypto locker can get funds back)
  async function cancelUnpaidTrade(escrowId: string, currencyType: string) {
    if (!account) return;
    if (!confirm("Cancel this trade due to expired payment window? Your crypto will be returned.")) return;

    const tx = new Transaction();
    tx.setSender(account.address);
    tx.setGasBudget(50000000);

    tx.moveCall({
      target: `${PACKAGE_ID}::escrow_protocol::cancel_unpaid_trade`,
      typeArguments: [currencyType],
      arguments: [
        tx.object(escrowId),
        tx.object(FEE_CONFIG_ID),
        tx.object(VENDOR_REGISTRY_ID),
        tx.object(CLOCK_ID),
      ],
    });

    signAndExecute(
      { transaction: tx },
      {
        onSuccess: () => {
          alert("Trade cancelled! Your crypto has been returned.");
          setTimeout(() => fetchEscrows(), 2000);
        },
        onError: (err) => alert("Error: " + err.message),
      }
    );
  }

  async function cancelTrade(escrowId: string, currencyType: string) {
    if (!account) return;
    const tx = new Transaction();
    tx.setSender(account.address);

    tx.moveCall({
      target: `${PACKAGE_ID}::escrow_protocol::cancel_trade`,
      arguments: [tx.object(escrowId), tx.object(CLOCK_ID)],
      typeArguments: [currencyType],
    });

    signAndExecute(
      { transaction: tx },
      {
        onSuccess: () => {
          alert("Trade cancelled!");
          setTimeout(() => fetchEscrows(), 2000);
        },
        onError: (err) => alert("Error: " + err.message),
      }
    );
  }

  async function releaseFunds(escrowId: string, currencyType: string) {
    if (!account) return;
    const tx = new Transaction();
    tx.setSender(account.address);

    // New contract signature: release_funds(escrow, registry, fee_config, clock, ctx)
    // FeeConfig is a shared object so any buyer can call this
    tx.moveCall({
      target: `${PACKAGE_ID}::escrow_protocol::release_funds`,
      arguments: [
        tx.object(escrowId),
        tx.object(VENDOR_REGISTRY_ID),
        tx.object(FEE_CONFIG_ID),
        tx.object(CLOCK_ID),
      ],
      typeArguments: [currencyType],
    });

    signAndExecute(
      { transaction: tx },
      {
        onSuccess: () => {
          alert("Funds released to vendor!");
          setTimeout(() => fetchEscrows(), 2000);
        },
        onError: (err) => alert("Error: " + err.message),
      }
    );
  }

  async function refundFunds(escrowId: string, currencyType: string) {
    if (!account) return;
    const tx = new Transaction();
    tx.setSender(account.address);

    tx.moveCall({
      target: `${PACKAGE_ID}::escrow_protocol::refund_funds`,
      arguments: [
        tx.object(escrowId),
        tx.object(VENDOR_REGISTRY_ID),
        tx.object(CLOCK_ID),
      ],
      typeArguments: [currencyType],
    });

    signAndExecute(
      { transaction: tx },
      {
        onSuccess: () => {
          alert("Funds refunded!");
          setTimeout(() => fetchEscrows(), 2000);
        },
        onError: (err) => alert("Error: " + err.message),
      }
    );
  }

  // Fetch message threads for escrows and their unread counts
  async function fetchMessageThreads() {
    if (!account) return;

    try {
      const result = await client.queryEvents({
        query: {
          MoveEventType: `${PACKAGE_ID}::messaging::MessageThreadCreated`,
        },
        limit: 100,
        order: "descending",
      });

      console.log("MessageThreadCreated events found:", result.data.length);

      const threads = new Map<string, string>();
      const unread = new Map<string, number>();
      // Store thread details for matching by participants
      const threadDetails: Array<{
        threadId: string;
        tradeId: string;
        participantA: string;
        participantB: string;
        unreadA: number;
        unreadB: number;
      }> = [];

      for (const event of result.data) {
        const data = event.parsedJson as any;
        console.log("Thread event data:", data);

        // The event might use either trade_id or escrow_id - check both
        const tradeId = data.trade_id || data.escrow_id;
        const threadId = data.thread_id;

        // Store mapping: tradeId -> threadId
        if (tradeId && threadId) {
          console.log(`Mapping trade ${tradeId.slice(0,16)} -> thread ${threadId.slice(0,16)}`);
          threads.set(tradeId, threadId);

          // Fetch the thread object to get participant info and unread count
          try {
            const threadObj = await client.getObject({
              id: threadId,
              options: { showContent: true },
            });
            if (threadObj.data?.content?.dataType === "moveObject") {
              const fields = (threadObj.data.content as any).fields;
              const participantA = fields.participant_a || "";
              const participantB = fields.participant_b || "";
              const unreadA = Number(fields.unread_count_a) || 0;
              const unreadB = Number(fields.unread_count_b) || 0;

              // Store thread details for matching
              threadDetails.push({
                threadId,
                tradeId,
                participantA,
                participantB,
                unreadA,
                unreadB,
              });

              // Set unread count based on current user
              let unreadCount = 0;
              if (account?.address === participantA) {
                unreadCount = unreadA;
              } else if (account?.address === participantB) {
                unreadCount = unreadB;
              }
              unread.set(tradeId, unreadCount);
            }
          } catch (threadErr) {
            console.error("Error fetching thread details:", threadErr);
          }
        }
      }

      // Now match threads to escrows by participants (buyer/vendor)
      // This handles the case where escrow_id !== trade_id
      for (const escrow of escrows) {
        // Skip if we already have a thread mapping for this escrow
        if (threads.has(escrow.id)) continue;

        // Find a thread where participants match the escrow's buyer and vendor
        const matchingThread = threadDetails.find((td) => {
          const buyerMatch =
            td.participantA.toLowerCase() === escrow.buyer.toLowerCase() ||
            td.participantB.toLowerCase() === escrow.buyer.toLowerCase();
          const vendorMatch =
            escrow.vendor &&
            (td.participantA.toLowerCase() === escrow.vendor.toLowerCase() ||
              td.participantB.toLowerCase() === escrow.vendor.toLowerCase());
          return buyerMatch && vendorMatch;
        });

        if (matchingThread) {
          console.log(`Matched escrow ${escrow.id.slice(0,12)} to thread ${matchingThread.threadId.slice(0,12)} via participants`);
          threads.set(escrow.id, matchingThread.threadId);
          // Set unread count
          if (account?.address.toLowerCase() === matchingThread.participantA.toLowerCase()) {
            unread.set(escrow.id, matchingThread.unreadA);
          } else if (account?.address.toLowerCase() === matchingThread.participantB.toLowerCase()) {
            unread.set(escrow.id, matchingThread.unreadB);
          }
        }
      }

      console.log("Message threads map:", Array.from(threads.entries()).map(([k, v]) => `${k.slice(0,16)} -> ${v.slice(0,16)}`));
      setMessageThreads(threads);
      setUnreadCounts(unread);
    } catch (err) {
      console.error("Error fetching message threads:", err);
    }
  }

  // Open chat for a trade
  function openChat(escrowId: string) {
    console.log("Opening chat for escrowId:", escrowId);
    console.log("Available thread mappings:", Array.from(messageThreads.entries()));
    console.log("Escrow to trade mappings:", Array.from(escrowToTradeMap.entries()));

    // First try direct escrow_id lookup
    let threadId = messageThreads.get(escrowId);

    // If not found, try looking up via the trade_id (for offer-based trades)
    if (!threadId) {
      const tradeId = escrowToTradeMap.get(escrowId);
      console.log("Looking up via trade_id:", tradeId);
      if (tradeId) {
        threadId = messageThreads.get(tradeId);
        console.log("Found threadId via trade_id:", threadId);
      }
    }

    console.log("Final threadId:", threadId);
    if (threadId) {
      setActiveThreadId(threadId);
      setActiveTradeId(escrowId);
    } else {
      alert("Chat not available yet. The message thread will be created automatically when the trade is locked.");
    }
  }

  // Helper to get unread count for an escrow (handles escrow_id -> trade_id mapping)
  function getUnreadCount(escrowId: string): number {
    let count = unreadCounts.get(escrowId) || 0;
    if (count === 0) {
      const tradeId = escrowToTradeMap.get(escrowId);
      if (tradeId) {
        count = unreadCounts.get(tradeId) || 0;
      }
    }
    return count;
  }

  async function markPaymentSent(escrowId: string, currencyType: string) {
    if (!account) return;
    const tx = new Transaction();
    tx.setSender(account.address);

    tx.moveCall({
      target: `${PACKAGE_ID}::escrow_protocol::mark_payment_sent`,
      arguments: [tx.object(escrowId), tx.object(CLOCK_ID)],
      typeArguments: [currencyType],
    });

    signAndExecute(
      { transaction: tx },
      {
        onSuccess: () => {
          alert("✅ Payment marked as sent!");
          setTimeout(() => fetchEscrows(), 2000);
        },
        onError: (err) => alert("❌ Error: " + err.message),
      }
    );
  }

  // Open dispute modal
  function handleOpenDispute(escrow: EscrowDetails) {
    setDisputeEscrow(escrow);
    setDisputeModalOpen(true);
  }

  // Submit dispute with structured data
  async function submitDispute(data: DisputeData) {
    if (!account || !disputeEscrow) return;

    // Create structured reason as JSON
    const structuredReason = JSON.stringify({
      category: data.category,
      reason: data.reason,
      evidence: data.evidence,
    });

    const tx = new Transaction();
    tx.setSender(account.address);

    tx.moveCall({
      target: `${PACKAGE_ID}::escrow_protocol::open_dispute`,
      arguments: [tx.object(disputeEscrow.id), tx.pure.string(structuredReason)],
      typeArguments: [disputeEscrow.currencyType],
    });

    signAndExecute(
      { transaction: tx },
      {
        onSuccess: () => {
          alert("Dispute opened successfully! The admin will review your case.");
          setDisputeModalOpen(false);
          setDisputeEscrow(null);
          setTimeout(() => fetchEscrows(), 2000);
        },
        onError: (err) => {
          alert("Error opening dispute: " + err.message);
        },
      }
    );
  }

  // Open response modal for counter-party
  function handleOpenResponse(escrow: EscrowDetails) {
    setResponseEscrow(escrow);
    setResponseModalOpen(true);
  }

  // Submit dispute response
  function submitDisputeResponse(_data: DisputeResponseData) {
    if (!responseEscrow) return;
    // Response is stored in localStorage by the modal component
    alert("Your response has been submitted. The admin will review both sides.");
    setResponseModalOpen(false);
    setResponseEscrow(null);
    fetchEscrows(); // Refresh to show updated state
  }

  // Admin: Resolve dispute (Super Admin uses resolve_dispute_super, Regular Admin uses resolve_dispute)
  async function resolveDispute(escrowId: string, currencyType: string, releaseToVendor: boolean) {
    if (!account || !isAdmin) return;
    const tx = new Transaction();
    tx.setSender(account.address);

    // Use resolve_dispute_super for the super admin (owner of ESCROW_ADMINCAP_ID)
    // Regular admins would use resolve_dispute with ADMIN_REGISTRY_ID
    tx.moveCall({
      target: `${PACKAGE_ID}::escrow_protocol::resolve_dispute_super`,
      arguments: [
        tx.object(ESCROW_ADMINCAP_ID),
        tx.object(escrowId),
        tx.object(VENDOR_REGISTRY_ID),
        tx.object(FEE_CONFIG_ID),
        tx.pure.bool(releaseToVendor),
        tx.object(CLOCK_ID),
      ],
      typeArguments: [currencyType],
    });

    signAndExecute(
      { transaction: tx },
      {
        onSuccess: () => {
          alert("Dispute resolved!");
          setTimeout(() => fetchEscrows(), 2000);
        },
        onError: (err) => alert("Error: " + err.message),
      }
    );
  }

  // CONTINUE IN PART 2...// components/MyTrades.tsx - FIXED VERSION - PART 2 of 2
  // CONTINUED FROM PART 1...

  if (!account) {
    return (
      <div style={{ textAlign: "center", padding: "60px 20px", color: colors.text }}>
        <h2>👋 Connect Your Wallet</h2>
        <p style={{ color: colors.textMuted }}>
          Please connect your wallet to view your trades.
        </p>
      </div>
    );
  }

  const activeTrades = escrows.filter((e) => e.state < 3);
  const completedTrades = escrows.filter((e) => e.state >= 3);

  return (
    <div style={{ color: colors.text, transition: "all 0.3s" }}>
      <div
        style={{
          display: "flex",
          flexDirection: isMobile ? "column" : "row",
          justifyContent: "space-between",
          alignItems: isMobile ? "stretch" : "center",
          marginBottom: isMobile ? "12px" : "20px",
          gap: isMobile ? "8px" : "0",
        }}
      >
        <div>
          <h2 style={{ margin: 0, fontSize: isMobile ? "18px" : "24px", color: colors.text }}>📋 My Trades</h2>
          {!loading && (escrows.length > 0 || pendingAccepted.length > 0) && (
            <p style={{ fontSize: isMobile ? "11px" : "13px", color: colors.textMuted, margin: "5px 0 0 0" }}>
              {pendingAccepted.length} pending • {activeTrades.length} active •{" "}
              {completedTrades.length} completed
            </p>
          )}
        </div>
        <button
          onClick={() => {
            fetchEscrows();
            fetchPendingAccepted();
          }}
          disabled={loading}
          style={{
            padding: isMobile ? "8px 12px" : "8px 16px",
            backgroundColor: loading ? "#9ca3af" : "#6b7280",
            color: "white",
            border: "none",
            borderRadius: "6px",
            cursor: loading ? "not-allowed" : "pointer",
            fontSize: isMobile ? "13px" : "14px",
          }}
        >
          {loading ? "Loading..." : "🔄 Refresh"}
        </button>
      </div>

      {/* ✅ NEW: Pending Accepted Trades Section */}
      {!loading && pendingAccepted.length > 0 && (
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
            ⏳ Waiting for Vendor to Lock ({pendingAccepted.length})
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
            <strong>Pending Acceptance:</strong> You've accepted these
            offers. Waiting for vendor to lock funds in escrow. Once locked, you
            can proceed with payment.
          </div>
          <div style={{ display: "grid", gap: "15px" }}>
            {pendingAccepted.map((trade) => {
              const currency = getCurrencyDisplay(trade.currencyType);
              const formattedAmount = formatCurrencyAmount(trade.amount, currency);
              const isExpired = isPendingLockExpired(trade);
              const remainingSeconds = getPendingLockRemainingTime(trade);

              return (
                <div
                  key={trade.id}
                  style={{
                    padding: "20px",
                    backgroundColor: colors.cardBg,
                    border: `2px solid ${isExpired ? "#ef4444" : currency.color}`,
                    borderRadius: "8px",
                    boxShadow: darkMode ? "0 2px 4px rgba(0,0,0,0.3)" : "0 2px 4px rgba(0,0,0,0.1)",
                    opacity: isExpired ? 0.8 : 1,
                  }}
                >
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      marginBottom: "12px",
                      flexWrap: "wrap",
                      gap: "10px",
                    }}
                  >
                    <div>
                      <div
                        style={{
                          fontWeight: "700",
                          fontSize: "22px",
                          marginBottom: "5px",
                          color: isExpired ? colors.textMuted : currency.color,
                        }}
                      >
                        {currency.icon} {formattedAmount} {currency.symbol}
                      </div>
                      <div
                        style={{
                          fontSize: "13px",
                          color: colors.textMuted,
                          fontFamily: "monospace",
                        }}
                      >
                        Vendor: {trade.seller.slice(0, 16)}...
                      </div>
                    </div>
                    <div style={{ display: "flex", flexDirection: "column", gap: "8px", alignItems: "flex-end" }}>
                      <span
                        style={{
                          padding: "4px 10px",
                          backgroundColor: currency.color + "20",
                          color: currency.color,
                          borderRadius: "8px",
                          fontSize: "12px",
                          fontWeight: "600",
                          border: `1px solid ${currency.color}40`,
                        }}
                      >
                        {currency.icon} {currency.symbol}
                      </span>
                      {/* Countdown Timer */}
                      <span
                        style={{
                          padding: "8px 16px",
                          backgroundColor: isExpired
                            ? "#ef4444"
                            : remainingSeconds < 120
                            ? "#ef4444"
                            : (darkMode ? "#422006" : "#fef3c7"),
                          border: `2px solid ${isExpired || remainingSeconds < 120 ? "#ef4444" : (darkMode ? "#fbbf24" : "#f59e0b")}`,
                          borderRadius: "12px",
                          fontSize: "16px",
                          fontWeight: "700",
                          fontFamily: "monospace",
                          color: isExpired || remainingSeconds < 120 ? "white" : (darkMode ? "#fcd34d" : "#92400e"),
                        }}
                      >
                        {isExpired ? "EXPIRED" : formatCountdown(remainingSeconds)}
                      </span>
                    </div>
                  </div>

                  <div
                    style={{
                      padding: "12px",
                      backgroundColor: isExpired
                        ? (darkMode ? "#450a0a" : "#fee2e2")
                        : (darkMode ? "#422006" : "#fffbeb"),
                      borderRadius: "6px",
                      fontSize: "13px",
                      color: isExpired
                        ? (darkMode ? "#fca5a5" : "#991b1b")
                        : (darkMode ? "#fcd34d" : "#92400e"),
                    }}
                  >
                    <strong>{isExpired ? "Time Expired!" : "Waiting for Seller to Lock"}</strong>
                    <div style={{ marginTop: "6px" }}>
                      {isExpired
                        ? "The seller didn't lock funds in time. This trade has expired."
                        : `The vendor has ${formatCountdown(remainingSeconds)} to lock ${formattedAmount} ${currency.symbol} in escrow. You'll be notified when the funds are locked and you can proceed with payment.`}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {loading && (
        <div style={{ textAlign: "center", padding: "40px" }}>
          <div
            style={{
              display: "inline-block",
              width: "40px",
              height: "40px",
              border: `4px solid ${colors.border}`,
              borderTopColor: "#3b82f6",
              borderRadius: "50%",
              animation: "spin 1s linear infinite",
            }}
          />
          <p style={{ marginTop: "10px", color: colors.textMuted }}>
            Loading your trades...
          </p>
        </div>
      )}

      {!loading && escrows.length === 0 && pendingAccepted.length === 0 && (
        <div
          style={{
            textAlign: "center",
            padding: "60px 40px",
            backgroundColor: colors.cardBg,
            border: `1px solid ${colors.border}`,
            borderRadius: "8px",
          }}
        >
          <div style={{ fontSize: "48px", marginBottom: "10px" }}>📋</div>
          <p style={{ fontSize: "18px", color: colors.textMuted, margin: "0 0 10px 0" }}>
            You don't have any trades yet
          </p>
          <p style={{ fontSize: "14px", color: colors.textMuted }}>
            Accept a sell offer in the Marketplace to start trading!
          </p>
        </div>
      )}

      {/* Active Trades */}
      {!loading && activeTrades.length > 0 && (
        <>
          <h3 style={{ marginBottom: isMobile ? "10px" : "15px", color: colors.text, fontSize: isMobile ? "16px" : "18px" }}>
            ⚡ Active Trades ({activeTrades.length})
          </h3>
          <div style={{ display: "grid", gap: isMobile ? "12px" : "20px", marginBottom: isMobile ? "20px" : "30px" }}>
            {activeTrades.map((escrow) => renderEscrowCard(escrow))}
          </div>
        </>
      )}

      {/* Completed Trades */}
      {!loading && completedTrades.length > 0 && (
        <>
          <h3 style={{ marginBottom: isMobile ? "10px" : "15px", color: colors.textMuted, fontSize: isMobile ? "16px" : "18px" }}>
            📜 Completed & Cancelled ({completedTrades.length})
          </h3>
          <div style={{ display: "grid", gap: isMobile ? "12px" : "20px" }}>
            {completedTrades.map((escrow) => renderEscrowCard(escrow))}
          </div>
        </>
      )}

      <style>{`
        @keyframes spin {
          to { transform: rotate(360deg); }
        }
      `}</style>

      {/* Message Thread Modal */}
      {activeThreadId && activeTradeId && (
        <MessageThread
          threadId={activeThreadId}
          tradeId={activeTradeId}
          onClose={() => {
            setActiveThreadId(null);
            setActiveTradeId(null);
          }}
        />
      )}

      {/* Dispute Modal */}
      {disputeEscrow && (() => {
        const isBuyerField = disputeEscrow.buyer.toLowerCase() === account?.address.toLowerCase();
        // CREATE_TRADE: buyer=Seller, vendor=Vendor
        // CREATE_SELL_OFFER: buyer=Vendor, vendor=Buyer
        const counterpartyDisplayRole = disputeEscrow.isFromSellOffer
          ? (isBuyerField ? "buyer" : "vendor")    // Sell offer: Vendor's counterparty is Buyer
          : (isBuyerField ? "vendor" : "seller");  // Create trade: Seller's counterparty is Vendor
        return (
          <DisputeModal
            isOpen={disputeModalOpen}
            onClose={() => {
              setDisputeModalOpen(false);
              setDisputeEscrow(null);
            }}
            onSubmit={submitDispute}
            tradeAmount={formatCurrencyAmount(disputeEscrow.amount, getCurrencyDisplay(disputeEscrow.currencyType))}
            currencySymbol={getCurrencyDisplay(disputeEscrow.currencyType).symbol}
            counterpartyRole={counterpartyDisplayRole}
          />
        );
      })()}

      {/* Dispute Response Modal */}
      {responseEscrow && responseEscrow.disputeInfo && (() => {
        const openerIsBuyerField = responseEscrow.disputeInfo.openedBy.toLowerCase() === responseEscrow.buyer.toLowerCase();
        // CREATE_TRADE: buyer=Seller, vendor=Vendor
        // CREATE_SELL_OFFER: buyer=Vendor, vendor=Buyer
        const openerDisplayRole = responseEscrow.isFromSellOffer
          ? (openerIsBuyerField ? "vendor" : "buyer")   // Sell offer
          : (openerIsBuyerField ? "seller" : "vendor"); // Create trade
        return (
          <DisputeResponseModal
            isOpen={responseModalOpen}
            onClose={() => {
              setResponseModalOpen(false);
              setResponseEscrow(null);
            }}
            onSubmit={submitDisputeResponse}
            escrowId={responseEscrow.id}
            openerRole={openerDisplayRole}
            disputeReason={responseEscrow.disputeInfo.reason}
            disputeCategory={responseEscrow.disputeInfo.category}
          />
        );
      })()}

      {/* Admin Questions Response Modal */}
      {adminQuestionsEscrow && adminQuestionsEscrow.disputeInfo?.adminQuestions && (
        <AdminQuestionResponseModal
          isOpen={adminQuestionsModalOpen}
          onClose={() => {
            setAdminQuestionsModalOpen(false);
            setAdminQuestionsEscrow(null);
          }}
          escrowId={adminQuestionsEscrow.id}
          questions={adminQuestionsEscrow.disputeInfo.adminQuestions}
          userRole={adminQuestionsEscrow.buyer.toLowerCase() === account?.address.toLowerCase() ? "buyer" : "vendor"}
          onAnswerSubmitted={() => {
            fetchEscrows(); // Refresh to update UI
          }}
        />
      )}
    </div>
  );

  function renderEscrowCard(escrow: EscrowDetails) {
    const stateColor = getStateColor(escrow.state);
    const currency = getCurrencyDisplay(escrow.currencyType);

    // Check if current user matches buyer/vendor fields
    const isBuyerField =
      escrow.buyer.toLowerCase() === account!.address.toLowerCase();
    const isVendorField =
      escrow.vendor?.toLowerCase() === account!.address.toLowerCase();

    // Flow-based role mapping:
    // CREATE_TRADE: buyer field = SELLER (creator), vendor field = VENDOR (acceptor)
    // CREATE_SELL_OFFER: buyer field = VENDOR (creator), vendor field = BUYER (acceptor)

    // Determine display role names based on trade type
    const myRoleLabel = escrow.isFromSellOffer
      ? (isBuyerField ? "Vendor" : "Buyer")        // Sell offer: creator=Vendor, acceptor=Buyer
      : (isBuyerField ? "Seller" : "Vendor");      // Create trade: creator=Seller, acceptor=Vendor

    const otherPartyLabel = escrow.isFromSellOffer
      ? (isBuyerField ? "Buyer" : "Vendor")        // Sell offer: opposite of above
      : (isBuyerField ? "Vendor" : "Seller");      // Create trade: opposite of above

    // For action buttons, we still need to know who locked funds vs who sends fiat
    // In both cases: buyer field = locked crypto, vendor field = sends fiat
    const isCryptoLocker = isBuyerField;  // Person who locked crypto
    const isFiatSender = isVendorField;    // Person who sends fiat

    return (
      <div
        key={escrow.id}
        style={{
          padding: isMobile ? "12px" : "20px",
          backgroundColor: colors.cardBg,
          border: `1px solid ${currency.color}40`,
          borderRadius: "8px",
          boxShadow: darkMode ? "0 1px 3px rgba(0,0,0,0.3)" : "0 1px 3px rgba(0,0,0,0.1)",
          opacity: escrow.state >= 3 ? 0.7 : 1,
        }}
      >
        <div
          style={{
            display: "flex",
            flexDirection: isMobile ? "column" : "row",
            justifyContent: "space-between",
            alignItems: isMobile ? "stretch" : "center",
            marginBottom: isMobile ? "10px" : "15px",
            paddingBottom: isMobile ? "10px" : "15px",
            borderBottom: `1px solid ${colors.border}`,
            gap: isMobile ? "8px" : "0",
          }}
        >
          <div>
            <div
              style={{
                fontFamily: "monospace",
                fontSize: isMobile ? "10px" : "13px",
                color: colors.textMuted,
                marginBottom: "4px",
                wordBreak: "break-all",
              }}
            >
              ID: {escrow.id.slice(0, isMobile ? 12 : 20)}...
            </div>
            <div
              style={{
                fontSize: isMobile ? "10px" : "12px",
                color: colors.textMuted,
                marginBottom: "4px",
              }}
            >
              Created: {new Date(Number(escrow.createdAt)).toLocaleString()}
            </div>
            <div style={{ display: "flex", gap: isMobile ? "4px" : "8px", alignItems: "center", marginTop: "4px", flexWrap: "wrap" }}>
              {/* Currency Badge */}
              <span
                style={{
                  padding: isMobile ? "2px 6px" : "2px 8px",
                  backgroundColor: currency.color + "20",
                  color: currency.color,
                  borderRadius: "8px",
                  fontSize: isMobile ? "10px" : "12px",
                  fontWeight: "600",
                  border: `1px solid ${currency.color}40`,
                }}
              >
                {currency.icon} {currency.symbol}
              </span>
              {(isBuyerField || isVendorField) && (
                <span style={{ color: isCryptoLocker ? "#10b981" : "#3b82f6", fontWeight: "600", fontSize: isMobile ? "10px" : "12px" }}>
                  You are {myRoleLabel}
                </span>
              )}
            </div>
          </div>
          <div
            style={{
              padding: isMobile ? "3px 8px" : "4px 12px",
              backgroundColor: stateColor.bg,
              color: stateColor.text,
              borderRadius: "12px",
              fontSize: isMobile ? "11px" : "13px",
              fontWeight: "500",
              textAlign: "center",
            }}
          >
            {getStateName(escrow.state)}
          </div>
        </div>

        <div
          style={{
            display: isMobile ? "flex" : "grid",
            flexDirection: "column",
            gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))",
            gap: isMobile ? "8px" : "12px",
            marginBottom: isMobile ? "10px" : "15px",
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
              Amount
            </div>
            <div style={{ fontWeight: "500", fontSize: "16px", color: currency.color }}>
              {currency.icon} {formatCurrencyAmount(escrow.amount, currency)} {currency.symbol}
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
              Fiat Amount
            </div>
            <div style={{ fontWeight: "500", fontSize: "16px", color: "#10b981" }}>
              {escrow.fiatAmount}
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
              {otherPartyLabel}
            </div>
            <div style={{ fontFamily: "monospace", fontSize: "13px", color: colors.text }}>
              {isBuyerField
                ? escrow.vendor
                  ? escrow.vendor.slice(0, 12) + "..."
                  : "Not set"
                : escrow.buyer.slice(0, 12) + "..."}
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
          <div style={{ fontSize: "14px", color: colors.text }}>{escrow.paymentDetails}</div>
        </div>

        {/* Payment Window Countdown for ACCEPTED state */}
        {escrow.state === 1 && (
          <div
            style={{
              padding: "12px",
              backgroundColor: isPaymentWindowExpired(escrow)
                ? (darkMode ? "#450a0a" : "#fee2e2")
                : (darkMode ? "#422006" : "#fef3c7"),
              border: `2px solid ${isPaymentWindowExpired(escrow) ? "#ef4444" : "#f59e0b"}`,
              borderRadius: "8px",
              marginBottom: "15px",
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              flexWrap: "wrap",
              gap: "10px",
            }}
          >
            <div>
              <strong style={{ color: isPaymentWindowExpired(escrow) ? (darkMode ? "#fca5a5" : "#991b1b") : (darkMode ? "#fcd34d" : "#92400e") }}>
                {isPaymentWindowExpired(escrow) ? "Payment Window Expired" : "Payment Window"}
              </strong>
              <div style={{ fontSize: "12px", marginTop: "4px", color: isPaymentWindowExpired(escrow) ? (darkMode ? "#fca5a5" : "#991b1b") : (darkMode ? "#fcd34d" : "#92400e") }}>
                {isFiatSender
                  ? (isPaymentWindowExpired(escrow) ? "Time expired! Trade may be cancelled." : "Send fiat payment before time runs out")
                  : (isPaymentWindowExpired(escrow) ? "Buyer didn't pay in time. You can cancel." : "Waiting for buyer to send fiat payment")}
              </div>
            </div>
            <div style={{
              padding: "8px 16px",
              backgroundColor: isPaymentWindowExpired(escrow)
                ? "#ef4444"
                : getPaymentWindowRemainingTime(escrow) < 300
                ? "#ef4444"
                : "#f59e0b",
              color: "white",
              borderRadius: "8px",
              fontWeight: "700",
              fontSize: "18px",
              fontFamily: "monospace",
            }}>
              {isPaymentWindowExpired(escrow) ? "EXPIRED" : formatCountdown(getPaymentWindowRemainingTime(escrow))}
            </div>
          </div>
        )}

        {/* Cancel button when payment window expired - only for crypto locker */}
        {escrow.state === 1 && isPaymentWindowExpired(escrow) && isCryptoLocker && (
          <button
            onClick={() => cancelUnpaidTrade(escrow.id, escrow.currencyType)}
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
              marginBottom: "15px",
            }}
          >
            Cancel Trade & Get Crypto Back
          </button>
        )}

        {/* State-specific instructions */}
        {escrow.state === 1 && (
          <div
            style={{
              padding: "12px",
              backgroundColor: isFiatSender
                ? (darkMode ? "#422006" : "#fef3c7")
                : (darkMode ? "#1e3a5f" : "#dbeafe"),
              border: `1px solid ${isFiatSender ? "#f59e0b" : "#3b82f6"}`,
              borderRadius: "6px",
              marginBottom: "15px",
              fontSize: "13px",
              color: isFiatSender
                ? (darkMode ? "#fcd34d" : "#92400e")
                : (darkMode ? "#93c5fd" : "#1e40af"),
            }}
          >
            {isFiatSender ? (
              <>
                <strong>💰 Funds locked - Send fiat now</strong>
                <div style={{ marginTop: "4px" }}>
                  Send fiat to the {otherPartyLabel.toLowerCase()} using their payment details above, then
                  mark payment as sent.
                </div>
              </>
            ) : (
              <>
                <strong>⏳ Waiting for {otherPartyLabel.toLowerCase()} to send fiat</strong>
                <div style={{ marginTop: "4px" }}>
                  Once you receive payment, release the funds to the {otherPartyLabel.toLowerCase()}.
                </div>
              </>
            )}
          </div>
        )}

        {escrow.state === 2 && (
          <div
            style={{
              padding: "12px",
              backgroundColor: darkMode ? "#312e81" : "#e0e7ff",
              border: "1px solid #6366f1",
              borderRadius: "6px",
              marginBottom: "15px",
              fontSize: "13px",
              color: darkMode ? "#c7d2fe" : "#3730a3",
            }}
          >
            {isCryptoLocker ? (
              <>
                <strong>✅ {otherPartyLabel} marked payment as sent</strong>
                <div style={{ marginTop: "4px" }}>
                  Check if you received the fiat. If yes, release the funds. If
                  not, open a dispute.
                </div>
              </>
            ) : (
              <>
                <strong>⏳ Waiting for {otherPartyLabel.toLowerCase()} confirmation</strong>
                <div style={{ marginTop: "4px" }}>
                  {otherPartyLabel} will release funds once they confirm fiat receipt.
                </div>
              </>
            )}
          </div>
        )}

        {/* Disputed state - Show dispute info and response option */}
        {escrow.state === 5 && (
          <div
            style={{
              padding: "16px",
              backgroundColor: darkMode ? "#450a0a" : "#fef2f2",
              border: "2px solid #ef4444",
              borderRadius: "8px",
              marginBottom: "15px",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: "8px", marginBottom: "12px" }}>
              <span style={{ fontSize: "20px" }}>⚠️</span>
              <strong style={{ color: darkMode ? "#fca5a5" : "#991b1b", fontSize: "16px" }}>Trade Under Dispute</strong>
            </div>

            {escrow.disputeInfo ? (
              <>
                <div style={{ fontSize: "13px", color: darkMode ? "#fecaca" : "#7f1d1d", marginBottom: "8px" }}>
                  <strong>Opened by:</strong> {escrow.disputeInfo.openedBy.toLowerCase() === escrow.buyer.toLowerCase()
                    ? (escrow.isFromSellOffer ? "Vendor" : "Seller")
                    : (escrow.isFromSellOffer ? "Buyer" : "Vendor")}
                </div>
                {escrow.disputeInfo.openedAt && (
                  <div style={{ fontSize: "13px", color: darkMode ? "#fecaca" : "#7f1d1d", marginBottom: "8px" }}>
                    <strong>Opened at:</strong> {new Date(Number(escrow.disputeInfo.openedAt)).toLocaleString()}
                  </div>
                )}
                <div style={{ fontSize: "13px", color: darkMode ? "#fecaca" : "#7f1d1d", marginBottom: "8px" }}>
                  <strong>Reason:</strong> {escrow.disputeInfo.reason}
                </div>
                {escrow.disputeInfo.evidence && (
                  <div style={{ fontSize: "13px", color: darkMode ? "#fecaca" : "#7f1d1d", marginBottom: "12px" }}>
                    <strong>Evidence:</strong> {escrow.disputeInfo.evidence}
                  </div>
                )}

                {/* Show response button if current user is NOT the opener and hasn't responded */}
                {escrow.disputeInfo.openedBy.toLowerCase() !== account?.address.toLowerCase() && !escrow.disputeInfo.hasResponded && (
                  <button
                    onClick={() => handleOpenResponse(escrow)}
                    style={{
                      padding: "10px 16px",
                      backgroundColor: "#10b981",
                      color: "white",
                      border: "none",
                      borderRadius: "6px",
                      cursor: "pointer",
                      fontWeight: "600",
                      fontSize: "14px",
                    }}
                  >
                    💬 Respond to Dispute
                  </button>
                )}

                {escrow.disputeInfo.hasResponded && (
                  <div style={{ fontSize: "13px", color: darkMode ? "#6ee7b7" : "#065f46", backgroundColor: darkMode ? "#064e3b" : "#d1fae5", padding: "8px 12px", borderRadius: "6px" }}>
                    ✅ You have responded to this dispute. Waiting for admin decision.
                  </div>
                )}

                {/* Admin Questions Section */}
                {escrow.disputeInfo.adminQuestions && escrow.disputeInfo.adminQuestions.length > 0 && (
                  <div style={{ marginTop: "15px", padding: "12px", backgroundColor: darkMode ? "#3b0764" : "#faf5ff", border: "1px solid #c084fc", borderRadius: "8px" }}>
                    <div style={{ fontSize: "12px", color: darkMode ? "#d8b4fe" : "#7c3aed", fontWeight: "600", marginBottom: "8px" }}>
                      ❓ Admin has asked questions
                    </div>
                    {(() => {
                      const userRole = escrow.buyer.toLowerCase() === account?.address.toLowerCase() ? "buyer" : "vendor";
                      const myQuestions = escrow.disputeInfo.adminQuestions!.filter(
                        (q) => q.targetRole === "both" || q.targetRole === userRole
                      );
                      const unanswered = myQuestions.filter((q) => !q.answers[userRole]);

                      return (
                        <>
                          <div style={{ fontSize: "12px", color: darkMode ? "#e9d5ff" : "#6b21a8", marginBottom: "10px" }}>
                            {unanswered.length > 0
                              ? `You have ${unanswered.length} unanswered question(s).`
                              : "You have answered all questions."}
                          </div>
                          <button
                            onClick={() => {
                              setAdminQuestionsEscrow(escrow);
                              setAdminQuestionsModalOpen(true);
                            }}
                            style={{
                              padding: "8px 14px",
                              backgroundColor: unanswered.length > 0 ? "#7c3aed" : (darkMode ? "#581c87" : "#ede9fe"),
                              color: unanswered.length > 0 ? "white" : (darkMode ? "#d8b4fe" : "#7c3aed"),
                              border: "1px solid #7c3aed",
                              borderRadius: "6px",
                              cursor: "pointer",
                              fontWeight: "600",
                              fontSize: "13px",
                            }}
                          >
                            {unanswered.length > 0 ? "Answer Questions" : "View Questions"}
                          </button>
                        </>
                      );
                    })()}
                  </div>
                )}
              </>
            ) : (
              <div style={{ fontSize: "13px", color: darkMode ? "#fecaca" : "#7f1d1d" }}>
                This trade is under dispute. An admin will review and make a decision.
              </div>
            )}
          </div>
        )}

        {escrow.paymentSentAt && (
          <div
            style={{
              padding: "8px 12px",
              backgroundColor: darkMode ? "#064e3b" : "#dcfce7",
              border: "1px solid #10b981",
              borderRadius: "6px",
              marginBottom: "15px",
              fontSize: "13px",
              color: darkMode ? "#6ee7b7" : "#166534",
            }}
          >
            ✅ Payment marked as sent at{" "}
            {new Date(Number(escrow.paymentSentAt)).toLocaleString()}
          </div>
        )}

        {/* Action Buttons */}
        <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
          {/* CRYPTO LOCKER ACTIONS (buyer field = person who locked crypto) */}
          {isCryptoLocker && (
            <>
              {escrow.state === 0 && (
                <button
                  onClick={() => cancelTrade(escrow.id, escrow.currencyType)}
                  style={buttonStyle("#ef4444")}
                >
                  Cancel Trade
                </button>
              )}

              {(escrow.state === 1 || escrow.state === 2) && (
                <>
                  <button
                    onClick={() => releaseFunds(escrow.id, escrow.currencyType)}
                    style={buttonStyle("#10b981")}
                  >
                    Release Funds to {otherPartyLabel}
                  </button>
                  <button
                    onClick={() => handleOpenDispute(escrow)}
                    style={buttonStyle("#f59e0b")}
                  >
                    Open Dispute
                  </button>
                </>
              )}
            </>
          )}

          {/* FIAT SENDER ACTIONS (vendor field = person who sends fiat) */}
          {isFiatSender && (
            <>
              {escrow.state === 1 && (
                <button
                  onClick={() => markPaymentSent(escrow.id, escrow.currencyType)}
                  style={buttonStyle("#8b5cf6")}
                >
                  Mark Fiat Payment Sent
                </button>
              )}

              {(escrow.state === 1 || escrow.state === 2) && (
                <>
                  <button
                    onClick={() => handleOpenDispute(escrow)}
                    style={buttonStyle("#f59e0b")}
                  >
                    Open Dispute
                  </button>
                  <button
                    onClick={() => refundFunds(escrow.id, escrow.currencyType)}
                    style={buttonStyle("#6b7280")}
                  >
                    Refund (Timeout)
                  </button>
                </>
              )}
            </>
          )}

          {/* CHAT BUTTON - Show for accepted trades (state 1, 2, or 5) */}
          {(escrow.state === 1 || escrow.state === 2 || escrow.state === 5) && escrow.vendor && (
            <button
              onClick={() => openChat(escrow.id)}
              style={{
                ...buttonStyle("#3498db"),
                background: "linear-gradient(135deg, #667eea 0%, #764ba2 100%)",
                position: "relative",
              }}
            >
              💬 Chat
              {getUnreadCount(escrow.id) > 0 && (
                <span
                  style={{
                    position: "absolute",
                    top: "-8px",
                    right: "-8px",
                    backgroundColor: "#ef4444",
                    color: "white",
                    borderRadius: "50%",
                    minWidth: "20px",
                    height: "20px",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    fontSize: "11px",
                    fontWeight: "700",
                    border: "2px solid white",
                    boxShadow: "0 2px 4px rgba(0,0,0,0.2)",
                  }}
                >
                  {getUnreadCount(escrow.id) > 9 ? "9+" : getUnreadCount(escrow.id)}
                </span>
              )}
            </button>
          )}

          {/* Disputed state - admin buttons or waiting message */}
          {escrow.state === 5 && isAdmin && (
            <>
              <button
                onClick={() => resolveDispute(escrow.id, escrow.currencyType, true)}
                style={buttonStyle("#10b981")}
              >
                🏪 Release to Vendor
              </button>
              <button
                onClick={() => resolveDispute(escrow.id, escrow.currencyType, false)}
                style={buttonStyle("#3b82f6")}
              >
                👤 Refund to Buyer
              </button>
            </>
          )}
          {escrow.state === 5 && !isAdmin && !escrow.disputeInfo?.hasResponded && (
            <div
              style={{
                padding: "10px 16px",
                backgroundColor: darkMode ? "#422006" : "#fef3c7",
                color: darkMode ? "#fcd34d" : "#92400e",
                borderRadius: "6px",
                fontSize: "13px",
                fontWeight: "500",
                textAlign: "center",
              }}
            >
              ⚖️ Awaiting admin decision
            </div>
          )}

          {/* COMPLETED/CANCELLED */}
          {(escrow.state === 3 || escrow.state === 4) && (
            <div
              style={{
                padding: "12px",
                backgroundColor: escrow.state === 3
                  ? (darkMode ? "#064e3b" : "#dcfce7")
                  : (darkMode ? "#450a0a" : "#fee2e2"),
                borderRadius: "6px",
                width: "100%",
                textAlign: "center",
                fontSize: "14px",
                fontWeight: "500",
                color: escrow.state === 3
                  ? (darkMode ? "#6ee7b7" : "#166534")
                  : (darkMode ? "#fca5a5" : "#991b1b"),
              }}
            >
              {escrow.state === 3 ? "✅ Trade Completed" : "🔙 Trade Refunded"}
            </div>
          )}
        </div>
      </div>
    );
  }
}

function buttonStyle(bgColor: string): React.CSSProperties {
  return {
    padding: "8px 16px",
    backgroundColor: bgColor,
    color: "white",
    border: "none",
    borderRadius: "6px",
    cursor: "pointer",
    fontSize: "14px",
    fontWeight: "500",
  };
}

// END OF PART 2
