export function formatSuiAmount(amount: number) {
  return (amount / 1_000_000_000).toFixed(2);
}

export function formatAddress(address: string, chars = 6) {
  return `${address.slice(0, chars)}...${address.slice(-chars)}`;
}

export function getTimeRemaining(createdAt: number, timeoutMs: number) {
  const end = createdAt + timeoutMs;
  const remaining = end - Date.now();

  if (remaining <= 0) return "Expired";

  const minutes = Math.floor(remaining / 60000);
  const seconds = Math.floor((remaining % 60000) / 1000);

  return `${minutes}m ${seconds}s`;
}

export function isTimeoutExpired(createdAt: number, timeoutMs: number) {
  return Date.now() > createdAt + timeoutMs;
}
