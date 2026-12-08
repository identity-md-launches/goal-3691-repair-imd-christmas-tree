// Neutral wallet glyph for connectors without an announced icon.
const glyph = (bg: string) => `<svg width="28" height="28" viewBox="0 0 28 28" fill="none" xmlns="http://www.w3.org/2000/svg"><rect width="28" height="28" rx="6" fill="${bg}"/><path d="M7 10.5A2.5 2.5 0 0 1 9.5 8H19a2 2 0 0 1 2 2v1H9.5a.5.5 0 0 0 0 1H21v6a2 2 0 0 1-2 2H9.5A2.5 2.5 0 0 1 7 17.5v-7Z" fill="white"/><circle cx="18" cy="15.5" r="1.3" fill="${bg}"/></svg>`;
export const WALLET_ICONS: Record<string, string> = {
  coinbaseWalletSDK: glyph("#2C5FF6"),
  coinbase: "",
  metamask: glyph("#F6851B"),
  rabby: glyph("#7084FF"),
  phantom: glyph("#AB9FF2"),
  injected: glyph("#0F6B47"),
};
WALLET_ICONS.coinbase = WALLET_ICONS.coinbaseWalletSDK;
