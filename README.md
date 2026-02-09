# P2P Escrow Platform - Frontend

A decentralized peer-to-peer escrow platform built on Sui blockchain with integrated messaging system.

## 🚀 Features

✅ **Secure Escrow Trades** - Lock SUI with smart contracts
✅ **Non-Custodial Sell Offers** - Sell SUI without locking funds upfront
✅ **Vendor Staking System** - Reputation-based collateral mechanism
✅ **Built-in Messaging** - Communicate directly with trade partners
✅ **Dispute Resolution** - Admin arbitration for problematic trades
✅ **Multi-Currency Ready** - Architecture supports SUI, USDT, USDC
✅ **Responsive Design** - Works on mobile, tablet, and desktop

---

## 📋 Prerequisites

- **Node.js** >= 18.x
- **npm** or **yarn**
- **Sui Wallet** (Browser extension)
- **Sui CLI** (for smart contract deployment)

---

## 🛠️ Installation

### 1. Clone the Repository

```bash
git clone <your-repo-url>
cd "my escrow frontend/escrow-frontend"
```

### 2. Install Dependencies

```bash
npm install
```

### 3. Configure Constants

Update `src/lib/constants.ts` with your deployed contract addresses:

```typescript
export const PACKAGE_ID = "0x...";           // Your deployed package ID
export const VENDOR_REGISTRY_ID = "0x...";   // Vendor registry shared object
export const MESSAGE_REGISTRY_ID = "0x...";  // Message registry shared object
export const VENDOR_ADMINCAP_ID = "0x...";   // Vendor admin capability
export const ESCROW_ADMINCAP_ID = "0x...";   // Escrow admin capability
export const CLOCK_ID = "0x6";               // Sui clock (always 0x6)
```

### 4. Run Development Server

```bash
npm run dev
```

Open [http://localhost:5173](http://localhost:5173) in your browser.

---

## 📦 Smart Contract Deployment

### Prerequisites

1. Install Sui CLI:
```bash
cargo install --locked --git https://github.com/MystenLabs/sui.git --branch mainnet sui
```

2. Configure for testnet:
```bash
sui client new-env --alias testnet --rpc https://fullnode.testnet.sui.io:443
sui client switch --env testnet
```

3. Get testnet SUI:
```bash
sui client faucet
```

### Deploy Contracts

```bash
cd "../../My escrow P2P/escrow"
sui move build
sui client publish --gas-budget 100000000
```

**Save these IDs from deployment output:**
- `PackageID` → `PACKAGE_ID`
- `MessageRegistry` → `MESSAGE_REGISTRY_ID`
- `VendorRegistry` → `VENDOR_REGISTRY_ID`
- `AdminCap` objects → `VENDOR_ADMINCAP_ID`, `ESCROW_ADMINCAP_ID`

Update `src/lib/constants.ts` with these values.

---

## 📂 Project Structure

```
escrow-frontend/
├── src/
│   ├── components/
│   │   ├── App.tsx                 # Main app
│   │   ├── Marketplace.tsx         # Buy SUI
│   │   ├── CreateSellOffer.tsx     # Sell SUI
│   │   ├── MySellOffers.tsx        # Manage offers
│   │   ├── MyTrades.tsx            # View trades
│   │   ├── VendorRegistration.tsx  # Become vendor
│   │   ├── VendorDashboard.tsx     # Vendor stats
│   │   ├── MessageThread.tsx       # Chat UI
│   │   └── Disputes.tsx            # Disputes
│   ├── types/
│   │   └── escrow.ts              # TypeScript types
│   ├── lib/
│   │   └── constants.ts           # Contract addresses
│   ├── main.tsx                   # Entry point
│   └── index.css                  # Styles
├── PRD.md                         # Product docs
├── MESSAGING_SYSTEM.md            # Messaging docs
└── README.md                      # This file
```

---

## 🎯 Key Features

### Escrow Trades
1. Browse sell offers
2. Accept offer
3. Seller locks funds
4. Chat opens automatically
5. Complete trade

### Messaging System
- Auto-created on trade acceptance
- 1000 char limit per message
- On-chain storage
- System notifications
- Unread tracking

### Vendor System
- Minimum 1 SUI stake
- Capacity = stake amount
- Reputation tracking
- Active trade monitoring

---

## 🔧 Configuration

### Network

Default: Sui Testnet

Change in `src/main.tsx`:
```typescript
const networks = {
  testnet: { url: getFullnodeUrl("testnet") },
  mainnet: { url: getFullnodeUrl("mainnet") },
};
```

### Constants

| Constant | Value | Description |
|----------|-------|-------------|
| MIN_TIMEOUT | 1 hour | Minimum trade timeout |
| MAX_TIMEOUT | 30 days | Maximum trade timeout |
| FEE | 0.5% | Platform fee |
| MIN_STAKE | 1 SUI | Minimum vendor stake |
| MAX_MESSAGE | 1000 chars | Max message length |

---

## 🐛 Troubleshooting

### Wallet Not Connected
Install Sui Wallet extension and connect.

### Insufficient Gas
Get testnet SUI: `sui client faucet`

### Chat Not Appearing
- Verify trade is ACCEPTED state
- Check MESSAGE_REGISTRY_ID is set
- Ensure messaging module is deployed

### Transaction Failed
Check browser console for detailed error message.

---

## 🚀 Build & Deploy

### Build

```bash
npm run build
```

### Deploy to Vercel

```bash
npm i -g vercel
vercel --prod
```

### Deploy to Netlify

```bash
npm run build
netlify deploy --prod --dir=dist
```

---

## 📊 Trade States

| State | Code | Description |
|-------|------|-------------|
| CREATED | 0 | Funds locked, awaiting vendor |
| ACCEPTED | 1 | Vendor accepted, chat opens |
| PAYMENT_SENT | 2 | Vendor marked payment sent |
| RELEASED | 3 | Trade completed |
| REFUNDED | 4 | Funds returned |
| DISPUTED | 5 | Under admin review |

---

## 🔐 Security

✅ Smart contract access control
✅ Wallet-based authentication
✅ Timeout protection
✅ Dispute arbitration
✅ On-chain message storage

**Never share:**
- Wallet seed phrases
- Private keys
- Full bank account numbers

---

## 📱 Responsive Breakpoints

- **Mobile:** < 768px
- **Tablet:** 768px - 1023px
- **Desktop:** >= 1024px

---

## 📚 Additional Docs

- [Product Requirements](./PRD.md)
- [Messaging System](./MESSAGING_SYSTEM.md)
- [Kid-Friendly Guide](./FRONTEND_EXPLAINED_FOR_KIDS.md)

---

## 🗺️ Roadmap

### Current
- [x] Escrow & sell offers
- [x] Vendor staking
- [x] In-app messaging
- [x] Dispute resolution

### Next
- [ ] Multi-currency (USDT, USDC)
- [ ] Pyth oracle
- [ ] Notifications
- [ ] Trade analytics

---

## 📄 License

MIT License

---

**Built with ❤️ on Sui Blockchain**

*Last Updated: January 2026*
