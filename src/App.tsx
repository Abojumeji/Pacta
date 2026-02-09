// App.tsx - Pacta P2P Escrow Platform
import { WalletProvider, ConnectButton } from "@mysten/dapp-kit";
import { SuiClientProvider, createNetworkConfig } from "@mysten/dapp-kit";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import "@mysten/dapp-kit/dist/index.css";
import { useState, useEffect } from "react";
import pactaLogo from "./assets/pacta logo.jpeg";
import TradeBoard from "./components/TradeBoard";
import VendorRegistration from "./components/VendorRegistration";
import CreateTrade from "./components/CreateTrade";
import MyTrades from "./components/MyTrades";
import SellOffersBoard from "./components/SellOffersBoard";
import CreateSellOffer from "./components/CreateSellOffer";
import MySellOffers from "./components/MySellOffers";
import Footer from "./components/Footer";
import { ThemeProvider, useTheme } from "./context/ThemeContext";

const { networkConfig } = createNetworkConfig({
  testnet: { url: "https://fullnode.testnet.sui.io" },
});

const queryClient = new QueryClient();

// Custom hook for responsive design
function useIsMobile() {
  const [isMobile, setIsMobile] = useState(window.innerWidth < 768);

  useEffect(() => {
    const handleResize = () => {
      setIsMobile(window.innerWidth < 768);
    };

    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, []);

  return isMobile;
}

function AppContent() {
  const [activeTab, setActiveTab] = useState<
    "marketplace" | "my-trades" | "register" | "sell-offers" | "my-offers"
  >("marketplace");

  const isMobile = useIsMobile();
  const { darkMode, setDarkMode, colors } = useTheme();

  return (
    <div
      style={{
        minHeight: "100vh",
        backgroundColor: colors.bg,
        transition: "background-color 0.3s",
      }}
    >
      <header
        style={{
          padding: isMobile ? "12px 15px" : "15px 20px",
          backgroundColor: colors.headerBg,
          borderBottom: `2px solid ${colors.border}`,
          boxShadow: darkMode
            ? "0 2px 4px rgba(0,0,0,0.3)"
            : "0 2px 4px rgba(0,0,0,0.1)",
          transition: "all 0.3s",
        }}
      >
        <div
          style={{
            maxWidth: "1400px",
            margin: "0 auto",
            display: "flex",
            flexDirection: isMobile ? "column" : "row",
            justifyContent: "space-between",
            alignItems: isMobile ? "stretch" : "center",
            gap: isMobile ? "12px" : "15px",
          }}
        >
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "flex-start",
              gap: "10px",
            }}
          >
            <img
              src={pactaLogo}
              alt="Pacta Logo"
              style={{
                height: isMobile ? "32px" : "40px",
                width: "auto",
                borderRadius: "6px",
              }}
            />
            <h1
              style={{
                margin: 0,
                color: colors.text,
                fontSize: isMobile ? "20px" : "28px",
                transition: "color 0.3s",
              }}
            >
              Pacta
            </h1>
          </div>
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: "10px",
              justifyContent: isMobile ? "center" : "flex-end",
            }}
          >
            <button
              onClick={() => setDarkMode(!darkMode)}
              style={{
                padding: "8px 12px",
                border: "none",
                borderRadius: "8px",
                backgroundColor: darkMode ? "#3b82f6" : "#e5e5e5",
                color: darkMode ? "#fff" : "#333",
                cursor: "pointer",
                fontSize: "16px",
                transition: "all 0.3s",
              }}
              title={darkMode ? "Switch to Light Mode" : "Switch to Dark Mode"}
            >
              {darkMode ? "☀️" : "🌙"}
            </button>
            <ConnectButton />
          </div>
        </div>
      </header>

      <nav
        style={{
          backgroundColor: colors.navBg,
          borderBottom: `1px solid ${colors.border}`,
          padding: "0",
          overflowX: "auto",
          WebkitOverflowScrolling: "touch",
          transition: "all 0.3s",
        }}
      >
        <div
          style={{
            maxWidth: "1400px",
            margin: "0 auto",
            display: "flex",
            gap: "0",
            minWidth: "max-content",
          }}
        >
          <button
            onClick={() => setActiveTab("marketplace")}
            style={{
              padding: isMobile ? "12px 12px" : "15px 25px",
              border: "none",
              backgroundColor:
                activeTab === "marketplace" ? "#3b82f6" : "transparent",
              color: activeTab === "marketplace" ? "#fff" : colors.textMuted,
              cursor: "pointer",
              fontWeight: "500",
              fontSize: isMobile ? "12px" : "15px",
              borderBottom:
                activeTab === "marketplace"
                  ? "3px solid #3b82f6"
                  : "3px solid transparent",
              transition: "all 0.2s",
              whiteSpace: "nowrap",
            }}
          >
            🏪 {isMobile ? "sell" : "Marketplace"}
          </button>
          <button
            onClick={() => setActiveTab("sell-offers")}
            style={{
              padding: isMobile ? "12px 12px" : "15px 25px",
              border: "none",
              backgroundColor:
                activeTab === "sell-offers" ? "#10b981" : "transparent",
              color: activeTab === "sell-offers" ? "#fff" : colors.textMuted,
              cursor: "pointer",
              fontWeight: "500",
              fontSize: isMobile ? "12px" : "15px",
              borderBottom:
                activeTab === "sell-offers"
                  ? "3px solid #10b981"
                  : "3px solid transparent",
              transition: "all 0.2s",
              whiteSpace: "nowrap",
            }}
          >
            💰 {isMobile ? "buy" : "Sell Offers"}
          </button>
          <button
            onClick={() => setActiveTab("my-trades")}
            style={{
              padding: isMobile ? "12px 12px" : "15px 25px",
              border: "none",
              backgroundColor:
                activeTab === "my-trades" ? "#3b82f6" : "transparent",
              color: activeTab === "my-trades" ? "#fff" : colors.textMuted,
              cursor: "pointer",
              fontWeight: "500",
              fontSize: isMobile ? "12px" : "15px",
              borderBottom:
                activeTab === "my-trades"
                  ? "3px solid #3b82f6"
                  : "3px solid transparent",
              transition: "all 0.2s",
              whiteSpace: "nowrap",
            }}
          >
            📋 {isMobile ? "Trades" : "My Trades"}
          </button>
          <button
            onClick={() => setActiveTab("my-offers")}
            style={{
              padding: isMobile ? "12px 12px" : "15px 25px",
              border: "none",
              backgroundColor:
                activeTab === "my-offers" ? "#10b981" : "transparent",
              color: activeTab === "my-offers" ? "#fff" : colors.textMuted,
              cursor: "pointer",
              fontWeight: "500",
              fontSize: isMobile ? "12px" : "15px",
              borderBottom:
                activeTab === "my-offers"
                  ? "3px solid #10b981"
                  : "3px solid transparent",
              transition: "all 0.2s",
              whiteSpace: "nowrap",
            }}
          >
            📊 {isMobile ? "Offers" : "My Offers"}
          </button>
          <button
            onClick={() => setActiveTab("register")}
            style={{
              padding: isMobile ? "12px 12px" : "15px 25px",
              border: "none",
              backgroundColor:
                activeTab === "register" ? "#3b82f6" : "transparent",
              color: activeTab === "register" ? "#fff" : colors.textMuted,
              cursor: "pointer",
              fontWeight: "500",
              fontSize: isMobile ? "12px" : "15px",
              borderBottom:
                activeTab === "register"
                  ? "3px solid #3b82f6"
                  : "3px solid transparent",
              transition: "all 0.2s",
              whiteSpace: "nowrap",
            }}
          >
            ⭐ {isMobile ? "Register" : "Become Vendor"}
          </button>
        </div>
      </nav>

      <main
        style={{
          padding: isMobile ? "12px" : "20px",
          maxWidth: "1400px",
          margin: "0 auto",
        }}
      >
        {activeTab === "marketplace" && (
          <>
            <div
              style={{
                backgroundColor: darkMode ? "#1e3a5f" : "#dbeafe",
                padding: isMobile ? "12px" : "15px",
                borderRadius: "8px",
                marginBottom: isMobile ? "15px" : "20px",
                border: `1px solid ${darkMode ? "#3b82f6" : "#3b82f6"}`,
              }}
            >
              <h3
                style={{
                  margin: "0 0 8px 0",
                  color: darkMode ? "#93c5fd" : "#1e40af",
                  fontSize: isMobile ? "15px" : "18px",
                }}
              >
                🏪 Buy SUI (Buyer Creates Trade Request)
              </h3>
              <p
                style={{
                  margin: 0,
                  fontSize: isMobile ? "13px" : "14px",
                  color: darkMode ? "#93c5fd" : "#1e40af",
                }}
              >
                Lock your SUI in escrow and wait for a vendor to accept your
                trade.
              </p>
            </div>
            <CreateTrade />
            <TradeBoard />
          </>
        )}
        {activeTab === "sell-offers" && (
          <>
            <div
              style={{
                backgroundColor: darkMode ? "#1a4a3a" : "#d1fae5",
                padding: isMobile ? "12px" : "15px",
                borderRadius: "8px",
                marginBottom: isMobile ? "15px" : "20px",
                border: `1px solid ${darkMode ? "#10b981" : "#10b981"}`,
              }}
            >
              <h3
                style={{
                  margin: "0 0 8px 0",
                  color: darkMode ? "#6ee7b7" : "#065f46",
                  fontSize: isMobile ? "15px" : "18px",
                }}
              >
                💰 Sell SUI (Create Non-Custodial Offer)
              </h3>
              <p
                style={{
                  margin: 0,
                  fontSize: isMobile ? "13px" : "14px",
                  color: darkMode ? "#6ee7b7" : "#065f46",
                }}
              >
                List SUI for sale without locking funds. Lock only when buyer
                accepts!
              </p>
            </div>
            <CreateSellOffer />
            <SellOffersBoard />
          </>
        )}
        {activeTab === "my-trades" && <MyTrades />}
        {activeTab === "my-offers" && <MySellOffers />}
        {activeTab === "register" && <VendorRegistration />}
      </main>

      <Footer />
    </div>
  );
}

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <SuiClientProvider networks={networkConfig} defaultNetwork="testnet">
        <WalletProvider>
          <ThemeProvider>
            <AppContent />
          </ThemeProvider>
        </WalletProvider>
      </SuiClientProvider>
    </QueryClientProvider>
  );
}
