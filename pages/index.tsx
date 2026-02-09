import { useCurrentAccount } from "@mysten/dapp-kit";
import { PACKAGE_ID, VENDOR_REGISTRY_ID, NETWORK } from "../lib/constants";
import Link from "next/link";

export default function Home() {
  const account = useCurrentAccount();

  return (
    <div className="max-w-6xl mx-auto">
      <div className="bg-white rounded-lg shadow-lg p-8 mb-8">
        <h1 className="text-4xl font-bold text-gray-900 mb-4">
          Welcome to Sui Escrow Protocol
        </h1>
        <p className="text-lg text-gray-600 mb-6">
          A decentralized escrow system with vendor staking for secure
          peer-to-peer transactions on Sui blockchain.
        </p>

        {!account && (
          <div className="bg-yellow-50 border border-yellow-200 rounded-lg p-4">
            <p className="text-yellow-800">
              Please connect your wallet to interact with the escrow protocol.
            </p>
          </div>
        )}
      </div>

      <div className="grid md:grid-cols-2 gap-6 mb-8">
        <div className="bg-white rounded-lg shadow p-6">
          <h2 className="text-2xl font-bold text-gray-900 mb-4">For Buyers</h2>
          <ul className="space-y-3 text-gray-600">
            <li className="flex items-start">
              <span className="text-green-500 mr-2">✓</span>
              <span>Create escrow trades with SUI tokens</span>
            </li>
            <li className="flex items-start">
              <span className="text-green-500 mr-2">✓</span>
              <span>Wait for eligible vendors to accept</span>
            </li>
            <li className="flex items-start">
              <span className="text-green-500 mr-2">✓</span>
              <span>Release funds after service completion</span>
            </li>
            <li className="flex items-start">
              <span className="text-green-500 mr-2">✓</span>
              <span>Request refund if timeout expires</span>
            </li>
          </ul>
          <Link
            href="/create-escrow"
            className="mt-6 block w-full bg-sui-blue text-white text-center py-3 rounded-lg hover:bg-blue-600 transition"
          >
            Create Escrow
          </Link>
        </div>

        <div className="bg-white rounded-lg shadow p-6">
          <h2 className="text-2xl font-bold text-gray-900 mb-4">For Vendors</h2>
          <ul className="space-y-3 text-gray-600">
            <li className="flex items-start">
              <span className="text-blue-500 mr-2">✓</span>
              <span>Stake SUI to become eligible vendor</span>
            </li>
            <li className="flex items-start">
              <span className="text-blue-500 mr-2">✓</span>
              <span>Accept open escrow trades</span>
            </li>
            <li className="flex items-start">
              <span className="text-blue-500 mr-2">✓</span>
              <span>Provide services to buyers</span>
            </li>
            <li className="flex items-start">
              <span className="text-blue-500 mr-2">✓</span>
              <span>Receive payment after buyer releases funds</span>
            </li>
          </ul>
          <Link
            href="/vendor-registry"
            className="mt-6 block w-full bg-purple-600 text-white text-center py-3 rounded-lg hover:bg-purple-700 transition"
          >
            Vendor Registry
          </Link>
        </div>
      </div>

      <div className="bg-white rounded-lg shadow p-6 mb-8">
        <h2 className="text-2xl font-bold text-gray-900 mb-4">How It Works</h2>
        <div className="grid md:grid-cols-4 gap-4">
          <div className="text-center">
            <div className="w-12 h-12 bg-blue-100 rounded-full flex items-center justify-center mx-auto mb-3">
              <span className="text-2xl">1</span>
            </div>
            <h3 className="font-semibold mb-2">Create Escrow</h3>
            <p className="text-sm text-gray-600">
              Buyer locks SUI in escrow contract
            </p>
          </div>
          <div className="text-center">
            <div className="w-12 h-12 bg-blue-100 rounded-full flex items-center justify-center mx-auto mb-3">
              <span className="text-2xl">2</span>
            </div>
            <h3 className="font-semibold mb-2">Vendor Accepts</h3>
            <p className="text-sm text-gray-600">
              Staked vendor accepts the trade
            </p>
          </div>
          <div className="text-center">
            <div className="w-12 h-12 bg-blue-100 rounded-full flex items-center justify-center mx-auto mb-3">
              <span className="text-2xl">3</span>
            </div>
            <h3 className="font-semibold mb-2">Service Provided</h3>
            <p className="text-sm text-gray-600">
              Vendor completes the service
            </p>
          </div>
          <div className="text-center">
            <div className="w-12 h-12 bg-blue-100 rounded-full flex items-center justify-center mx-auto mb-3">
              <span className="text-2xl">4</span>
            </div>
            <h3 className="font-semibold mb-2">Funds Released</h3>
            <p className="text-sm text-gray-600">
              Buyer releases payment to vendor
            </p>
          </div>
        </div>
      </div>

      <div className="bg-gray-50 rounded-lg p-6">
        <h2 className="text-xl font-bold text-gray-900 mb-4">Configuration</h2>
        <div className="space-y-2 text-sm font-mono">
          <div className="flex justify-between">
            <span className="text-gray-600">Network:</span>
            <span className="text-gray-900 font-semibold">{NETWORK}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-gray-600">Package ID:</span>
            <span className="text-gray-900 break-all">
              {PACKAGE_ID || "Not configured"}
            </span>
          </div>
          <div className="flex justify-between">
            <span className="text-gray-600">Registry ID:</span>
            <span className="text-gray-900 break-all">
              {VENDOR_REGISTRY_ID || "Not configured"}
            </span>
          </div>
        </div>
        {(!PACKAGE_ID || !VENDOR_REGISTRY_ID) && (
          <div className="mt-4 bg-red-50 border border-red-200 rounded p-3">
            <p className="text-red-800 text-sm">
              ⚠️ Package not configured. Please set NEXT_PUBLIC_PACKAGE_ID and
              NEXT_PUBLIC_VENDOR_REGISTRY_ID in .env.local
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
