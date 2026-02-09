interface SuiWallet {
  requestAccounts: () => Promise<string[]>;
  signTransaction: (tx: any) => Promise<any>;
}

interface Window {
  sui?: SuiWallet;
}
