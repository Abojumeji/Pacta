// import React, { useEffect, useState } from "react";
// import { Transaction } from "@mysten/sui/transactions";
// import {
//   useSignAndExecuteTransaction,
//   useCurrentAccount,
// } from "@mysten/dapp-kit";
// import { SuiClient, getFullnodeUrl } from "@mysten/sui/client";

// const client = new SuiClient({ url: getFullnodeUrl("testnet") });

// // Replace with your actual deployed addresses
// const PACKAGE_ID =
//   "0x78824cd2427c406dfb2354e51bd9ee91f7edd721be64e77e78e82c673ae7ba44";
// const CLOCK_ID = "0x6";
// const VENDOR_REGISTRY_ID =
//   "0x39db07cc7c6ecbf540ca8f1473427136d5dca1d53e91ce09f1a8c9be9a95088e";
// const ADMIN_CAP_ID =
//   "0x3d2246a5eb81ef40572d91fd7704c52dd204f1b332ace61450c3e02ac6aa4b90";

// interface EscrowDetails {
//   id: string;
//   buyer: string;
//   vendor: string | null;
//   amount: string;
//   state: number;
//   fiatAmount: string;
//   paymentDetails: string;
// }

// export default function TradeActions() {
//   const account = useCurrentAccount();
//   const { mutate: signAndExecute } = useSignAndExecuteTransaction();
//   const [escrows, setEscrows] = useState<EscrowDetails[]>([]);
//   const [loading, setLoading] = useState(false);

//   // Form states for creating trade
//   const [tradeAmountSUI, setTradeAmountSUI] = useState("1"); // 1 SUI
//   const [timeoutHours, setTimeoutHours] = useState("1"); // 1 hour default
//   const [fiatAmount, setFiatAmount] = useState("50000 NGN");
//   const [paymentDetails, setPaymentDetails] = useState(
//     "Bank: GTBank, Account: 1234567890, Name: John Doe"
//   );

//   // Load escrow objects
//   useEffect(() => {
//     async function fetchEscrows() {
//       if (!account) return;
//       setLoading(true);
//       try {
//         const result = await client.getOwnedObjects({
//           owner: account.address,
//           filter: { StructType: `${PACKAGE_ID}::escrow_protocol::Escrow` },
//           options: { showContent: true },
//         });

//         const escrowData: EscrowDetails[] = result.data.map((obj: any) => {
//           const fields = obj.data?.content?.fields || {};
//           // The amount is stored as a Balance object with a nested value
//           const amountValue =
//             fields.amount?.fields?.value || fields.amount || "0";

//           return {
//             id: obj.data.objectId,
//             buyer: fields.buyer || "",
//             vendor: fields.vendor?.fields?.vec?.[0] || null,
//             amount: amountValue,
//             state: fields.state || 0,
//             fiatAmount: fields.fiat_amount || "",
//             paymentDetails: fields.payment_details || "",
//           };
//         });

//         setEscrows(escrowData);
//       } catch (err) {
//         console.error("Error fetching escrows:", err);
//       }
//       setLoading(false);
//     }
//     fetchEscrows();
//   }, [account]);

//   const getStateName = (state: number) => {
//     const states = [
//       "Created",
//       "Accepted",
//       "Payment Sent",
//       "Released",
//       "Refunded",
//       "Disputed",
//     ];
//     return states[state] || "Unknown";
//   };

//   async function createTrade() {
//     if (!account) {
//       alert("Connect wallet first!");
//       return;
//     }

//     try {
//       const coins = await client.getCoins({
//         owner: account.address,
//         coinType: "0x2::sui::SUI",
//       });

//       if (coins.data.length === 0) {
//         alert("No SUI coins found in your wallet!");
//         return;
//       }

//       const coinId = coins.data[0].coinObjectId;

//       const tx = new Transaction();

//       // Convert SUI to MIST
//       const tradeAmountMIST = Math.floor(
//         Number(tradeAmountSUI) * 1_000_000_000
//       ).toString();

//       // Convert hours to milliseconds
//       const timeoutMs = Math.floor(Number(timeoutHours) * 3600000).toString(); // 1 hour = 3,600,000 ms

//       // Convert strings to byte arrays
//       const fiatAmountBytes = Array.from(new TextEncoder().encode(fiatAmount));
//       const paymentDetailsBytes = Array.from(
//         new TextEncoder().encode(paymentDetails)
//       );

//       tx.moveCall({
//         target: `${PACKAGE_ID}::escrow_protocol::create_trade`,
//         arguments: [
//           tx.object(coinId),
//           tx.pure.u64(tradeAmountMIST),
//           tx.pure.u64(timeoutMs),
//           tx.pure(fiatAmountBytes, "vector<u8>"),
//           tx.pure(paymentDetailsBytes, "vector<u8>"),
//           tx.object(CLOCK_ID),
//         ],
//         typeArguments: ["0x2::sui::SUI"],
//       });

//       signAndExecute(
//         { transaction: tx },
//         {
//           onSuccess: (res) => {
//             console.log("Trade created:", res);
//             alert("Trade created! Digest: " + res.digest);
//           },
//           onError: (err) => {
//             console.error("Error:", err);
//             alert("Error: " + err.message);
//           },
//         }
//       );
//     } catch (err) {
//       console.error("Unexpected error:", err);
//       alert("Unexpected error: " + (err as Error).message);
//     }
//   }

//   async function cancelTrade(escrowId: string) {
//     if (!account) return;
//     const tx = new Transaction();
//     tx.moveCall({
//       target: `${PACKAGE_ID}::escrow_protocol::cancel_trade`,
//       arguments: [tx.object(escrowId), tx.object(CLOCK_ID)],
//       typeArguments: ["0x2::sui::SUI"],
//     });
//     signAndExecute({ transaction: tx });
//   }

//   async function acceptTrade(escrowId: string) {
//     if (!account) return;
//     const tx = new Transaction();
//     tx.moveCall({
//       target: `${PACKAGE_ID}::escrow_protocol::accept_trade`,
//       arguments: [
//         tx.object(escrowId),
//         tx.object(VENDOR_REGISTRY_ID),
//         tx.object(CLOCK_ID),
//       ],
//       typeArguments: ["0x2::sui::SUI"],
//     });
//     signAndExecute({ transaction: tx });
//   }

//   async function markPaymentSent(escrowId: string) {
//     if (!account) return;
//     const tx = new Transaction();
//     tx.moveCall({
//       target: `${PACKAGE_ID}::escrow_protocol::mark_payment_sent`,
//       arguments: [tx.object(escrowId), tx.object(CLOCK_ID)],
//       typeArguments: ["0x2::sui::SUI"],
//     });
//     signAndExecute({ transaction: tx });
//   }

//   async function releaseFunds(escrowId: string) {
//     if (!account) return;
//     const tx = new Transaction();
//     tx.moveCall({
//       target: `${PACKAGE_ID}::escrow_protocol::release_funds`,
//       arguments: [tx.object(escrowId), tx.object(VENDOR_REGISTRY_ID)],
//       typeArguments: ["0x2::sui::SUI"],
//     });
//     signAndExecute({ transaction: tx });
//   }

//   async function refundFunds(escrowId: string) {
//     if (!account) return;
//     const tx = new Transaction();
//     tx.moveCall({
//       target: `${PACKAGE_ID}::escrow_protocol::refund_funds`,
//       arguments: [
//         tx.object(escrowId),
//         tx.object(VENDOR_REGISTRY_ID),
//         tx.object(CLOCK_ID),
//       ],
//       typeArguments: ["0x2::sui::SUI"],
//     });
//     signAndExecute({ transaction: tx });
//   }

//   async function openDispute(escrowId: string) {
//     if (!account) return;
//     const reason = prompt("Enter dispute reason:");
//     if (!reason) return;

//     const reasonBytes = Array.from(new TextEncoder().encode(reason));

//     const tx = new Transaction();
//     tx.moveCall({
//       target: `${PACKAGE_ID}::escrow_protocol::open_dispute`,
//       arguments: [tx.object(escrowId), tx.pure(reasonBytes, "vector<u8>")],
//       typeArguments: ["0x2::sui::SUI"],
//     });
//     signAndExecute({ transaction: tx });
//   }

//   async function resolveDispute(escrowId: string, releaseToVendor: boolean) {
//     if (!account) return;
//     const tx = new Transaction();
//     tx.moveCall({
//       target: `${PACKAGE_ID}::escrow_protocol::resolve_dispute`,
//       arguments: [
//         tx.object(ADMIN_CAP_ID),
//         tx.object(escrowId),
//         tx.object(VENDOR_REGISTRY_ID),
//         tx.pure.bool(releaseToVendor),
//       ],
//       typeArguments: ["0x2::sui::SUI"],
//     });
//     signAndExecute({ transaction: tx });
//   }

//   async function checkBalance() {
//     if (!account) return;
//     const balance = await client.getBalance({ owner: account.address });
//     alert(
//       `Your balance: ${(Number(balance.totalBalance) / 1_000_000_000).toFixed(
//         2
//       )} SUI`
//     );
//   }

//   return (
//     <div style={{ padding: "20px", maxWidth: "1200px", margin: "0 auto" }}>
//       <h2>Escrow P2P Trading Platform</h2>

//       <div
//         style={{
//           marginBottom: "30px",
//           padding: "20px",
//           border: "1px solid #ddd",
//           borderRadius: "8px",
//         }}
//       >
//         <h3>Create New Trade</h3>
//         <div
//           style={{
//             display: "flex",
//             flexDirection: "column",
//             gap: "10px",
//             maxWidth: "500px",
//           }}
//         >
//           <label>
//             Trade Amount (SUI):
//             <input
//               type="text"
//               value={tradeAmountSUI}
//               onChange={(e) => setTradeAmountSUI(e.target.value)}
//               style={{ marginLeft: "10px", padding: "5px", width: "200px" }}
//               placeholder="e.g., 1 or 0.5"
//             />
//           </label>
//           <label>
//             Timeout (Hours):
//             <input
//               type="text"
//               value={timeoutHours}
//               onChange={(e) => setTimeoutHours(e.target.value)}
//               style={{ marginLeft: "10px", padding: "5px", width: "200px" }}
//               placeholder="e.g., 1, 2, 24"
//             />
//           </label>
//           <label>
//             Fiat Amount:
//             <input
//               type="text"
//               value={fiatAmount}
//               onChange={(e) => setFiatAmount(e.target.value)}
//               style={{ marginLeft: "10px", padding: "5px", width: "200px" }}
//               placeholder="e.g., 50000 NGN"
//             />
//           </label>
//           <label>
//             Payment Details:
//             <textarea
//               value={paymentDetails}
//               onChange={(e) => setPaymentDetails(e.target.value)}
//               style={{
//                 marginLeft: "10px",
//                 padding: "5px",
//                 width: "100%",
//                 minHeight: "60px",
//               }}
//               placeholder="Bank: GTBank, Account: 1234567890, Name: John Doe"
//             />
//           </label>
//           <div style={{ marginTop: "10px" }}>
//             <button
//               onClick={createTrade}
//               style={{ padding: "10px 20px", marginRight: "10px" }}
//             >
//               Create Trade
//             </button>
//             <button onClick={checkBalance} style={{ padding: "10px 20px" }}>
//               Check Balance
//             </button>
//           </div>
//         </div>
//       </div>

//       <h3>My Escrows</h3>
//       {loading && <p>Loading escrows...</p>}
//       {!loading && escrows.length === 0 && <p>No escrows found.</p>}

//       <div style={{ display: "grid", gap: "20px" }}>
//         {escrows.map((escrow) => (
//           <div
//             key={escrow.id}
//             style={{
//               padding: "15px",
//               border: "1px solid #ddd",
//               borderRadius: "8px",
//               backgroundColor: "#f9f9f9",
//             }}
//           >
//             <div style={{ marginBottom: "10px" }}>
//               <strong>Escrow ID:</strong> {escrow.id.slice(0, 20)}...
//             </div>
//             <div
//               style={{
//                 display: "grid",
//                 gridTemplateColumns: "1fr 1fr",
//                 gap: "10px",
//                 marginBottom: "15px",
//               }}
//             >
//               <div>
//                 <strong>State:</strong> {getStateName(escrow.state)}
//               </div>
//               <div>
//                 <strong>Amount:</strong>{" "}
//                 {(Number(escrow.amount) / 1_000_000_000).toFixed(4)} SUI
//               </div>
//               <div>
//                 <strong>Fiat Amount:</strong> {escrow.fiatAmount}
//               </div>
//               <div>
//                 <strong>Buyer:</strong> {escrow.buyer.slice(0, 10)}...
//               </div>
//               <div>
//                 <strong>Vendor:</strong>{" "}
//                 {escrow.vendor ? escrow.vendor.slice(0, 10) + "..." : "None"}
//               </div>
//               <div style={{ gridColumn: "1 / -1" }}>
//                 <strong>Payment Details:</strong> {escrow.paymentDetails}
//               </div>
//             </div>

//             <div style={{ display: "flex", gap: "5px", flexWrap: "wrap" }}>
//               {escrow.state === 0 && (
//                 <>
//                   <button
//                     onClick={() => cancelTrade(escrow.id)}
//                     style={{ padding: "8px 12px" }}
//                   >
//                     Cancel Trade
//                   </button>
//                   <button
//                     onClick={() => acceptTrade(escrow.id)}
//                     style={{ padding: "8px 12px" }}
//                   >
//                     Accept Trade
//                   </button>
//                 </>
//               )}

//               {escrow.state === 1 && escrow.vendor && (
//                 <>
//                   <button
//                     onClick={() => markPaymentSent(escrow.id)}
//                     style={{ padding: "8px 12px" }}
//                   >
//                     Mark Payment Sent
//                   </button>
//                   <button
//                     onClick={() => releaseFunds(escrow.id)}
//                     style={{ padding: "8px 12px" }}
//                   >
//                     Release Funds
//                   </button>
//                   <button
//                     onClick={() => openDispute(escrow.id)}
//                     style={{ padding: "8px 12px" }}
//                   >
//                     Open Dispute
//                   </button>
//                 </>
//               )}

//               {escrow.state === 2 && (
//                 <>
//                   <button
//                     onClick={() => releaseFunds(escrow.id)}
//                     style={{ padding: "8px 12px" }}
//                   >
//                     Release Funds
//                   </button>
//                   <button
//                     onClick={() => openDispute(escrow.id)}
//                     style={{ padding: "8px 12px" }}
//                   >
//                     Open Dispute
//                   </button>
//                 </>
//               )}

//               {escrow.state === 5 && (
//                 <>
//                   <button
//                     onClick={() => resolveDispute(escrow.id, true)}
//                     style={{ padding: "8px 12px" }}
//                   >
//                     Resolve → Vendor
//                   </button>
//                   <button
//                     onClick={() => resolveDispute(escrow.id, false)}
//                     style={{ padding: "8px 12px" }}
//                   >
//                     Resolve → Buyer
//                   </button>
//                 </>
//               )}

//               <button
//                 onClick={() => refundFunds(escrow.id)}
//                 style={{ padding: "8px 12px" }}
//               >
//                 Refund
//               </button>
//             </div>
//           </div>
//         ))}
//       </div>
//     </div>
//   );
// }
