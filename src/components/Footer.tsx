// components/Footer.tsx
import { useState } from "react";
import { useTheme } from "../context/ThemeContext";
import pactaLogo from "../assets/pacta logo.jpeg";

interface FAQItem {
  question: string;
  answer: string;
}

const faqs: FAQItem[] = [
  {
    question: "What is Pacta?",
    answer:
      "Pacta is a decentralized P2P escrow platform built on the Sui blockchain. It allows users to safely buy and sell cryptocurrencies (SUI, USDT, USDC) using fiat payments, with funds held securely in smart contract escrow until both parties fulfill their obligations.",
  },
  {
    question: "How does the escrow process work?",
    answer:
      "1) A seller creates an offer listing their tokens for sale. 2) A buyer accepts the offer and the seller locks tokens in escrow. 3) The buyer sends fiat payment to the seller using the provided payment details. 4) The seller confirms receipt and releases the tokens to the buyer. The escrow ensures neither party can cheat.",
  },
  {
    question: "How do I become a vendor?",
    answer:
      "Go to the 'Become Vendor' tab and stake the minimum required SUI. This stake acts as collateral showing your commitment to honest trading. Once staked, you can accept trades from buyers and start earning by facilitating P2P transactions.",
  },
  {
    question: "What currencies are supported?",
    answer:
      "Pacta currently supports three cryptocurrencies: SUI (native token), USDT (Tether stablecoin), and USDC (USD Coin stablecoin). Each currency has different decimal precision and is clearly labeled throughout the platform.",
  },
  {
    question: "Is my money safe?",
    answer:
      "Yes! All trades are protected by smart contract escrow. Tokens are locked in a secure contract that can only be released when both parties agree or through admin dispute resolution. Neither the buyer, seller, nor even Pacta can access funds without following the proper process.",
  },
  {
    question: "What happens if there's a dispute?",
    answer:
      "If either party believes something went wrong, they can open a dispute. Both parties can submit evidence, and an admin will review the case. The admin can then decide to release funds to the rightful party based on the evidence provided.",
  },
  {
    question: "What fees does Pacta charge?",
    answer:
      "Pacta charges minimal blockchain transaction fees (gas fees) for operations on the Sui network. The platform itself aims to keep trading costs low while ensuring security through the escrow mechanism.",
  },
  {
    question: "How do I get SUI for gas fees?",
    answer:
      "For testnet, you can get free SUI from the Sui faucet at https://faucet.sui.io. For mainnet, you can purchase SUI from exchanges and transfer it to your wallet.",
  },
];

export default function Footer() {
  const { darkMode, colors } = useTheme();
  const [openIndex, setOpenIndex] = useState<number | null>(null);

  const toggleFAQ = (index: number) => {
    setOpenIndex(openIndex === index ? null : index);
  };

  return (
    <footer
      style={{
        marginTop: "40px",
        borderTop: `2px solid ${colors.border}`,
        backgroundColor: darkMode ? "#0f0f1a" : "#f8fafc",
        transition: "all 0.3s",
      }}
    >
      {/* FAQ Section */}
      <div
        style={{
          maxWidth: "1400px",
          margin: "0 auto",
          padding: "40px 20px",
        }}
      >
        <h2
          style={{
            textAlign: "center",
            marginBottom: "30px",
            color: colors.text,
            fontSize: "24px",
          }}
        >
          Frequently Asked Questions
        </h2>

        <div
          style={{
            maxWidth: "800px",
            margin: "0 auto",
          }}
        >
          {faqs.map((faq, index) => (
            <div
              key={index}
              style={{
                marginBottom: "10px",
                border: `1px solid ${colors.border}`,
                borderRadius: "8px",
                overflow: "hidden",
                backgroundColor: colors.cardBg,
              }}
            >
              <button
                onClick={() => toggleFAQ(index)}
                style={{
                  width: "100%",
                  padding: "16px 20px",
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  backgroundColor: "transparent",
                  border: "none",
                  cursor: "pointer",
                  textAlign: "left",
                  color: colors.text,
                  fontSize: "15px",
                  fontWeight: "500",
                }}
              >
                <span>{faq.question}</span>
                <span
                  style={{
                    fontSize: "20px",
                    fontWeight: "300",
                    transform: openIndex === index ? "rotate(45deg)" : "rotate(0deg)",
                    transition: "transform 0.2s",
                    color: colors.textMuted,
                  }}
                >
                  +
                </span>
              </button>
              {openIndex === index && (
                <div
                  style={{
                    padding: "0 20px 16px 20px",
                    color: colors.textMuted,
                    fontSize: "14px",
                    lineHeight: "1.7",
                    borderTop: `1px solid ${colors.border}`,
                    paddingTop: "16px",
                  }}
                >
                  {faq.answer}
                </div>
              )}
            </div>
          ))}
        </div>
      </div>

      {/* Bottom Section with Logo and Tagline */}
      <div
        style={{
          borderTop: `1px solid ${colors.border}`,
          backgroundColor: darkMode ? "#0a0a12" : "#f1f5f9",
          padding: "30px 20px",
        }}
      >
        <div
          style={{
            maxWidth: "1400px",
            margin: "0 auto",
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            gap: "15px",
          }}
        >
          {/* Logo and Name */}
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: "12px",
            }}
          >
            <img
              src={pactaLogo}
              alt="Pacta Logo"
              style={{
                height: "45px",
                width: "auto",
                borderRadius: "8px",
              }}
            />
            <span
              style={{
                fontSize: "24px",
                fontWeight: "700",
                color: colors.text,
              }}
            >
              Pacta
            </span>
          </div>

          {/* Tagline - Latin Principle */}
          <p
            style={{
              margin: 0,
              fontSize: "18px",
              color: darkMode ? "#93c5fd" : "#3b82f6",
              fontStyle: "italic",
              fontWeight: "600",
            }}
          >
            "Pacta sunt servanda"
          </p>

          {/* Translation */}
          <p
            style={{
              margin: 0,
              fontSize: "14px",
              color: colors.textMuted,
            }}
          >
            Agreements must be kept
          </p>

          {/* Social Links */}
          <div
            style={{
              display: "flex",
              gap: "15px",
              marginTop: "5px",
            }}
          >
            {/* X (Twitter) */}
            <a
              href="https://x.com/PactaLab?s=20"
              target="_blank"
              rel="noopener noreferrer"
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                width: "44px",
                height: "44px",
                backgroundColor: darkMode ? "#1a1a2e" : "#f1f5f9",
                border: `1px solid ${colors.border}`,
                borderRadius: "50%",
                textDecoration: "none",
                color: colors.text,
                transition: "all 0.2s",
              }}
              onMouseEnter={(e) => {
                e.currentTarget.style.backgroundColor = darkMode ? "#2a2a4a" : "#e2e8f0";
                e.currentTarget.style.transform = "scale(1.1)";
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.backgroundColor = darkMode ? "#1a1a2e" : "#f1f5f9";
                e.currentTarget.style.transform = "scale(1)";
              }}
              title="Follow us on X"
            >
              <svg
                viewBox="0 0 24 24"
                width="20"
                height="20"
                fill="currentColor"
              >
                <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
              </svg>
            </a>

            {/* Telegram */}
            <a
              href="#"
              target="_blank"
              rel="noopener noreferrer"
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                width: "44px",
                height: "44px",
                backgroundColor: darkMode ? "#1a1a2e" : "#f1f5f9",
                border: `1px solid ${colors.border}`,
                borderRadius: "50%",
                textDecoration: "none",
                color: colors.text,
                transition: "all 0.2s",
              }}
              onMouseEnter={(e) => {
                e.currentTarget.style.backgroundColor = darkMode ? "#2a2a4a" : "#e2e8f0";
                e.currentTarget.style.transform = "scale(1.1)";
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.backgroundColor = darkMode ? "#1a1a2e" : "#f1f5f9";
                e.currentTarget.style.transform = "scale(1)";
              }}
              title="Join us on Telegram"
            >
              <svg
                viewBox="0 0 24 24"
                width="20"
                height="20"
                fill="currentColor"
              >
                <path d="M11.944 0A12 12 0 0 0 0 12a12 12 0 0 0 12 12 12 12 0 0 0 12-12A12 12 0 0 0 12 0a12 12 0 0 0-.056 0zm4.962 7.224c.1-.002.321.023.465.14a.506.506 0 0 1 .171.325c.016.093.036.306.02.472-.18 1.898-.962 6.502-1.36 8.627-.168.9-.499 1.201-.82 1.23-.696.065-1.225-.46-1.9-.902-1.056-.693-1.653-1.124-2.678-1.8-1.185-.78-.417-1.21.258-1.91.177-.184 3.247-2.977 3.307-3.23.007-.032.014-.15-.056-.212s-.174-.041-.249-.024c-.106.024-1.793 1.14-5.061 3.345-.48.33-.913.49-1.302.48-.428-.008-1.252-.241-1.865-.44-.752-.245-1.349-.374-1.297-.789.027-.216.325-.437.893-.663 3.498-1.524 5.83-2.529 6.998-3.014 3.332-1.386 4.025-1.627 4.476-1.635z" />
              </svg>
            </a>
          </div>

          {/* Copyright */}
          <p
            style={{
              margin: "15px 0 0 0",
              fontSize: "13px",
              color: colors.textMuted,
            }}
          >
            &copy; {new Date().getFullYear()} Pacta. Secure P2P Trading on Sui Blockchain.
          </p>

          {/* Network Badge */}
          <div
            style={{
              display: "flex",
              gap: "10px",
              marginTop: "10px",
            }}
          >
            <span
              style={{
                padding: "6px 14px",
                backgroundColor: darkMode ? "#1e3a5f" : "#dbeafe",
                color: darkMode ? "#93c5fd" : "#1e40af",
                borderRadius: "20px",
                fontSize: "12px",
                fontWeight: "500",
              }}
            >
              Sui Testnet
            </span>
            <span
              style={{
                padding: "6px 14px",
                backgroundColor: darkMode ? "#064e3b" : "#dcfce7",
                color: darkMode ? "#6ee7b7" : "#166534",
                borderRadius: "20px",
                fontSize: "12px",
                fontWeight: "500",
              }}
            >
              SUI | USDT | USDC
            </span>
          </div>
        </div>
      </div>
    </footer>
  );
}
