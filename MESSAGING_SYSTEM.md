# P2P Escrow Messaging System Documentation

## Overview

The P2P Escrow platform now includes an **in-built messaging system** that allows buyers and sellers/vendors to communicate directly during trades. This feature helps resolve issues, coordinate payment transfers, and build trust between trading partners.

## Key Features

✅ **Trade-Specific Chat Threads** - Automatically created when trades are accepted
✅ **On-Chain Message Storage** - All messages are stored on the Sui blockchain for transparency
✅ **Participant-Only Access** - Only the buyer and seller/vendor can see and send messages
✅ **Real-Time Updates** - Messages are polled every 5 seconds for near real-time communication
✅ **System Notifications** - Automated messages notify participants of trade events
✅ **Unread Indicators** - Visual indicators show when new messages are available
✅ **Dispute Evidence** - Messages can be used as evidence in dispute resolution

---

## Architecture

### Backend (Move Smart Contracts)

#### **messaging.move**

Location: `c:\Users\Hp\Desktop\My escrow P2P\escrow\sources\messaging.move`

**Key Components:**

1. **MessageRegistry** - Shared object that tracks all message threads
   - Maps trade_id → thread_id
   - Tracks total number of threads

2. **MessageThread** - Individual chat thread for a trade
   - Contains all messages
   - Tracks participants (buyer and seller/vendor)
   - Maintains unread counts for both participants
   - Thread type: ESCROW (0) or OFFER (1)

3. **Message** - Individual message structure
   - sender: Address of message sender
   - content: Message text (max 1000 characters)
   - timestamp: When message was sent
   - is_system: Boolean (true for automated system messages)

**Functions:**

- `create_thread()` - Creates new message thread (auto-called when trade accepted)
- `send_message()` - Sends a user message
- `send_system_message()` - Sends automated system notification
- `mark_messages_read()` - Marks all messages as read for current user
- `get_thread_id()` - Gets thread ID for a trade ID
- `thread_exists()` - Checks if thread exists

#### **Integration Points:**

**escrow.move** - `accept_trade()` function updated
```move
messaging::create_thread(
    message_registry,
    escrow_address,
    0, // THREAD_TYPE_ESCROW
    escrow.buyer,
    vendor,
    clock,
    ctx
);
```

**sell_offers.move** - `lock_trade_funds()` function updated
```move
messaging::create_thread(
    message_registry,
    trade_address,
    1, // THREAD_TYPE_OFFER
    trade.buyer,
    trade.seller,
    clock,
    ctx
);
```

---

### Frontend (React/TypeScript)

#### **MessageThread.tsx**

Location: `c:\Users\Hp\Desktop\my escrow frontend\escrow-frontend\src\components\MessageThread.tsx`

**Props:**
- `threadId: string` - ID of the message thread object
- `tradeId: string` - ID of the associated trade
- `onClose: () => void` - Callback when modal is closed

**Features:**
- Full-screen modal overlay
- Auto-scroll to latest message
- Character counter (1000 char limit)
- Send on Enter key
- Auto-mark messages as read when opened
- Polling every 5 seconds for new messages
- Responsive design (mobile & desktop)

**UI Elements:**
- Header: Shows other participant's address and close button
- Messages area: Scrollable list of messages with timestamps
- System messages: Centered, gray background, robot emoji
- User messages: Left-aligned (other) or right-aligned (yours), different colors
- Input area: Text input + Send button with character counter

#### **Integration in MyTrades.tsx**

**State Management:**
```typescript
const [activeThreadId, setActiveThreadId] = useState<string | null>(null);
const [activeTradeId, setActiveTradeId] = useState<string | null>(null);
const [messageThreads, setMessageThreads] = useState<Map<string, string>>(new Map());
```

**Functions:**
- `fetchMessageThreads()` - Fetches all thread IDs from events
- `openChat(escrowId)` - Opens chat modal for a specific trade

**Chat Button:**
- Appears for trades in state 1, 2, or 5 (ACCEPTED, PAYMENT_SENT, DISPUTED)
- Purple gradient background
- Located next to action buttons (Release, Dispute, etc.)

#### **Integration in MySellOffers.tsx**

**State Management:**
Same as MyTrades.tsx

**Functions:**
- `fetchMessageThreads()` - Filters for THREAD_TYPE_OFFER (type = 1)
- `openChat(tradeId)` - Opens chat for offer trade

**Chat Button:**
- Appears for trades in state 1 (LOCKED - funds locked in escrow)
- Purple gradient background
- Full-width button below locked funds notice

---

## User Flows

### Flow 1: Escrow Trade Messaging

```
1. Buyer creates escrow trade (state = CREATED)
   └─ No chat available yet

2. Vendor accepts trade (state = ACCEPTED)
   └─ ✅ Message thread auto-created
   └─ System message: "Trade started. Use this chat to communicate..."
   └─ 💬 Chat button appears for both buyer and vendor

3. Vendor marks payment sent (state = PAYMENT_SENT)
   └─ Can send messages like:
      "I have sent $500 via Bank Transfer. Reference: XYZ123"

4. Buyer receives fiat payment
   └─ Can confirm in chat:
      "Payment received! Releasing funds now."

5. Buyer releases funds (state = RELEASED)
   └─ Trade completed
   └─ Chat remains accessible for records
```

### Flow 2: Sell Offer Trade Messaging

```
1. Seller creates sell offer
   └─ No trades yet, no chat

2. Buyer accepts offer
   └─ Pending trade created (state = 0)
   └─ No chat available yet

3. Seller locks funds (state = 1)
   └─ ✅ Message thread auto-created
   └─ System message: "Offer accepted. Use this chat to coordinate..."
   └─ 💬 Chat button appears

4. Communication during trade
   └─ Seller: "Please send $1000 to account 123-456-789"
   └─ Buyer: "Sent! Confirming now..."

5. Trade completed
   └─ Chat archived for future reference
```

### Flow 3: Dispute Resolution with Chat Evidence

```
1. Trade in progress, issue occurs
   └─ Buyer: "I sent payment 3 hours ago but vendor hasn't confirmed"
   └─ Vendor: [No response]

2. Buyer opens dispute
   └─ Chat messages preserved as evidence
   └─ Admin can read full conversation

3. Admin reviews
   └─ Sees buyer's attempts to communicate
   └─ Sees vendor's lack of response
   └─ Makes informed decision based on chat history

4. Dispute resolved
   └─ Chat serves as transparent record
```

---

## When Chat Becomes Available

### Escrow Trades (Marketplace → "Buy SUI")

| State | Description | Chat Available? |
|-------|-------------|-----------------|
| 0 - CREATED | Buyer locked funds, no vendor yet | ❌ No |
| 1 - ACCEPTED | Vendor accepted trade | ✅ **YES** |
| 2 - PAYMENT_SENT | Vendor marked payment sent | ✅ **YES** |
| 3 - RELEASED | Funds released to vendor | ✅ **YES** (archived) |
| 4 - REFUNDED | Funds refunded to buyer | ✅ **YES** (archived) |
| 5 - DISPUTED | Trade under admin review | ✅ **YES** |

### Offer Trades (Sell Offers)

| State | Description | Chat Available? |
|-------|-------------|-----------------|
| 0 - PENDING | Buyer accepted, seller hasn't locked | ❌ No |
| 1 - LOCKED | Seller locked funds in escrow | ✅ **YES** |
| 2 - COMPLETED | Trade completed successfully | ✅ **YES** (archived) |
| 3 - CANCELLED | Trade cancelled | ✅ **YES** (archived) |

---

## Message Types

### User Messages

**Appearance:**
- Sender's messages: Right-aligned, blue background (#3498db)
- Other party's messages: Left-aligned, white background with shadow
- Shows timestamp below each message
- Shows sender's address (truncated)

**Usage:**
- Ask questions about payment
- Confirm payment sent/received
- Report issues or delays
- Build trust through communication

**Example Messages:**
```
Buyer: "Hi! What's your preferred payment method?"
Vendor: "Bank transfer works best for me. I'll send details after accepting."
Buyer: "Great! Looking forward to the trade."
```

### System Messages

**Appearance:**
- Centered alignment
- Gray background (#ecf0f1)
- Robot emoji (🤖)
- Italic font style

**Auto-Generated When:**
- Thread created: "Trade started. Use this chat to communicate..."
- Payment sent: "Vendor marked payment as sent at [timestamp]"
- Dispute opened: "Dispute opened by [address]. Reason: [reason]"
- Dispute resolved: "Dispute resolved. [Winner] received funds."

---

## Technical Specifications

### Smart Contract Details

**Module:** `escrow::messaging`

**Constants:**
```move
MAX_MESSAGE_LENGTH: u64 = 1000  // Maximum characters per message
THREAD_TYPE_ESCROW: u8 = 0      // Thread for escrow trades
THREAD_TYPE_OFFER: u8 = 1       // Thread for offer trades
```

**Events Emitted:**
```move
MessageThreadCreated {
    thread_id: address,
    trade_id: address,
    thread_type: u8,
    participant_a: address,
    participant_b: address,
    timestamp: u64,
}

MessageSent {
    thread_id: address,
    trade_id: address,
    sender: address,
    content: String,
    is_system: bool,
    timestamp: u64,
}

MessagesMarkedRead {
    thread_id: address,
    participant: address,
    timestamp: u64,
}
```

### Frontend Implementation

**Polling Interval:** 5 seconds (balances real-time feel with API costs)

**Message Fetching:**
```typescript
const result = await client.queryEvents({
  query: {
    MoveEventType: `${PACKAGE_ID}::messaging::MessageThreadCreated`,
  },
  limit: 100,
  order: "descending",
});
```

**Sending Messages:**
```typescript
const tx = new Transaction();
const messageBytes = Array.from(new TextEncoder().encode(newMessage));

tx.moveCall({
  target: `${PACKAGE_ID}::messaging::send_message`,
  arguments: [
    tx.object(threadId),
    tx.pure.vector("u8", messageBytes),
    tx.object(CLOCK_ID),
  ],
});
```

**Marking as Read:**
```typescript
tx.moveCall({
  target: `${PACKAGE_ID}::messaging::mark_messages_read`,
  arguments: [
    tx.object(threadId),
    tx.object(CLOCK_ID),
  ],
});
```

---

## Security Considerations

### Access Control

✅ **Only Participants Can View** - Messages are only visible to buyer and seller/vendor
✅ **Blockchain Verification** - Smart contract verifies sender is a participant
✅ **Immutable Records** - Messages cannot be edited or deleted once sent
✅ **Transparent** - All messages are on-chain and can be audited

### Privacy

⚠️ **Public Blockchain** - All messages are stored on public blockchain
⚠️ **Do Not Share Sensitive Info** - Avoid sharing:
- Full bank account numbers (last 4 digits OK)
- Passwords or PINs
- Social security numbers
- Personal addresses (unless necessary)

✅ **Best Practices:**
- Share only necessary payment information
- Use reference codes instead of full details
- Confirm receipt without revealing too much
- Keep messages professional and trade-focused

---

## Error Handling

### Common Errors

**ENotAuthorized (Code: 1)**
- **Cause:** User is not a participant in the thread
- **Solution:** Only the buyer and seller/vendor can send messages

**EMessageTooLong (Code: 2)**
- **Cause:** Message exceeds 1000 characters
- **Solution:** Break message into multiple shorter messages

**EThreadNotFound (Code: 3)**
- **Cause:** No thread exists for the trade ID
- **Solution:** Thread is created automatically when trade is accepted

**EInvalidThreadType (Code: 4)**
- **Cause:** Thread type is not 0 or 1
- **Solution:** Internal error, contact support

### Frontend Error Messages

```typescript
"Chat not available yet. The message thread will be created automatically when the trade is accepted."
```
- Shown when user clicks chat button before thread is created

```typescript
"Failed to send message. Please try again."
```
- Shown when transaction fails (network issues, wallet rejection)

```typescript
"Message is too long (max 1000 characters)"
```
- Shown when user tries to send message > 1000 chars

---

## Deployment Requirements

### Smart Contract Changes

When deploying updated contracts with messaging:

1. **Deploy messaging.move first**
   ```bash
   sui move build
   sui client publish --gas-budget 100000000
   ```

2. **Note MessageRegistry Object ID**
   - Save the shared MessageRegistry object ID
   - Update frontend constants

3. **Update escrow.move and sell_offers.move**
   - Ensure they import messaging module
   - Rebuild and publish

4. **Update Frontend Constants**
   ```typescript
   const MESSAGE_REGISTRY_ID = "0x..."; // New registry ID
   ```

### Frontend Integration Checklist

- [ ] MessageThread.tsx component added
- [ ] Types updated in types/escrow.ts
- [ ] MyTrades.tsx integrated with messaging
- [ ] MySellOffers.tsx integrated with messaging
- [ ] MESSAGE_REGISTRY_ID constant added
- [ ] Package redeployed with new contract addresses

---

## Future Enhancements

### Phase 1 (Near Term)
- [ ] Unread message badge on "My Trades" tab
- [ ] Push notifications for new messages (browser notifications)
- [ ] Message reactions (thumbs up, etc.)
- [ ] Typing indicators ("Vendor is typing...")

### Phase 2 (Medium Term)
- [ ] Attachment support (images, receipts)
- [ ] Message search functionality
- [ ] Export chat transcript as PDF
- [ ] Multi-language translation

### Phase 3 (Long Term)
- [ ] End-to-end encryption for messages
- [ ] Voice/video call integration
- [ ] AI-powered dispute detection (flags suspicious messages)
- [ ] Smart reply suggestions

---

## Troubleshooting

### "Chat button not appearing"

**Possible Causes:**
1. Trade not yet accepted by vendor
2. Frontend not fetching message threads
3. MessageRegistry not initialized

**Solutions:**
1. Wait for vendor to accept trade
2. Check browser console for errors
3. Verify MESSAGE_REGISTRY_ID is correct

### "Messages not updating"

**Possible Causes:**
1. Polling interval not running
2. Network connectivity issues
3. Wallet not connected

**Solutions:**
1. Refresh the page
2. Check internet connection
3. Reconnect wallet

### "Cannot send message"

**Possible Causes:**
1. Message too long (> 1000 chars)
2. Insufficient gas
3. Not a participant in trade

**Solutions:**
1. Shorten message
2. Add more SUI to wallet
3. Verify you are buyer or seller

---

## Example Usage Scenarios

### Scenario 1: Buyer Asks About Payment Method

```
[System Message]
🤖 Trade started. Use this chat to communicate about payment and any issues.

[Buyer - 2:30 PM]
Hi! What payment method do you accept?

[Vendor - 2:32 PM]
I accept PayPal or Bank Transfer. Which do you prefer?

[Buyer - 2:33 PM]
Bank transfer works for me. Can you share your account details?

[Vendor - 2:34 PM]
Sure! Bank: Chase, Account ending in 4567. Please use reference "ESCRW-123"

[Buyer - 2:40 PM]
Sent! It should arrive in 1-2 hours.

[Vendor - 3:15 PM]
Received! Releasing funds now.

[System Message]
🤖 Funds released to vendor at 3:15:42 PM
```

### Scenario 2: Seller Informs Buyer of Delay

```
[System Message]
🤖 Offer accepted. Use this chat to coordinate the trade and resolve any concerns.

[Seller - 9:00 AM]
Hi! I've locked the funds. Please send $500 to my account.

[Seller - 11:30 AM]
Sorry for the delay! I'm having some bank issues. Will confirm payment by 2 PM.

[Buyer - 11:35 AM]
No problem! Take your time. Let me know when it's sorted out.

[Seller - 2:10 PM]
All good now! Payment sent. Reference: TRF-9876

[Buyer - 2:25 PM]
Confirmed! Releasing funds.
```

### Scenario 3: Dispute with Chat Evidence

```
[Buyer - 10:00 AM]
I've sent the payment. Reference: PAY-555. Please confirm.

[Buyer - 12:00 PM]
Hello? Did you receive the payment?

[Buyer - 2:00 PM]
It's been 4 hours. Can you please check?

[Buyer - 4:00 PM]
Opening a dispute. I have proof of payment but no response from you.

[System Message]
🤖 Dispute opened by 0x123... Reason: "Payment sent but no response from vendor"

[Admin Reviews Chat]
- Buyer sent multiple messages
- Buyer claims payment sent
- Vendor not responding
→ Admin refunds buyer
```

---

## Best Practices

### For Buyers

✅ **Do:**
- Confirm payment details before sending money
- Share payment reference codes
- Keep messages professional
- Screenshot important confirmations
- Ask questions if unsure

❌ **Don't:**
- Share full bank account numbers
- Send payment before funds are locked
- Use offensive language
- Spam the chat
- Share personal information unnecessarily

### For Sellers/Vendors

✅ **Do:**
- Respond promptly to messages
- Confirm payment receipt quickly
- Be transparent about delays
- Provide clear payment instructions
- Mark payment sent when done

❌ **Don't:**
- Ignore buyer messages
- Provide fake payment information
- Pressure buyers
- Request off-platform payments
- Disappear after accepting trade

### For Admins

✅ **Do:**
- Read full chat history before resolving disputes
- Consider both sides of the story
- Look for evidence of good faith
- Document decisions
- Be impartial

❌ **Don't:**
- Make hasty decisions
- Favor one party without evidence
- Ignore chat evidence
- Resolve without full context

---

## API Reference

### Create Thread

```move
public entry fun create_thread(
    registry: &mut MessageRegistry,
    trade_id: address,
    thread_type: u8,
    participant_a: address,
    participant_b: address,
    clock: &Clock,
    ctx: &mut TxContext
)
```

**Parameters:**
- `registry`: Shared MessageRegistry object
- `trade_id`: ID of the escrow or offer trade
- `thread_type`: 0 for escrow, 1 for offer
- `participant_a`: First participant (buyer)
- `participant_b`: Second participant (vendor/seller)
- `clock`: Sui clock object (0x6)
- `ctx`: Transaction context

**Emits:** `MessageThreadCreated` event

### Send Message

```move
public entry fun send_message(
    thread: &mut MessageThread,
    content: vector<u8>,
    clock: &Clock,
    ctx: &mut TxContext
)
```

**Parameters:**
- `thread`: Message thread object
- `content`: Message text as bytes (UTF-8 encoded, max 1000 chars)
- `clock`: Sui clock object (0x6)
- `ctx`: Transaction context

**Emits:** `MessageSent` event

**Errors:**
- `ENotAuthorized`: Sender is not a participant
- `EMessageTooLong`: Message exceeds 1000 characters

### Mark Messages Read

```move
public entry fun mark_messages_read(
    thread: &mut MessageThread,
    clock: &Clock,
    ctx: &mut TxContext
)
```

**Parameters:**
- `thread`: Message thread object
- `clock`: Sui clock object (0x6)
- `ctx`: Transaction context

**Emits:** `MessagesMarkedRead` event

---

## Conclusion

The P2P Escrow Messaging System provides a **secure, transparent, and user-friendly** way for buyers and sellers to communicate during trades. By storing messages on-chain, the system ensures **accountability** and provides **dispute resolution evidence** while maintaining the **trustless** nature of the escrow protocol.

For support or questions, please refer to the main PRD document or contact the development team.

---

**Document Version:** 1.0
**Last Updated:** 2026-01-12
**Author:** Claude Sonnet 4.5
**License:** MIT
