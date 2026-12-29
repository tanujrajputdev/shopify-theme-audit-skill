// Fingerprints for third-party code. `embed` matches the app handle Shopify writes into
// settings_data.json; `code` matches the hosts and globals the app leaves in markup.
export const APPS = [
  { name: 'Klaviyo', type: 'popup', embed: /klaviyo/, code: /klaviyo\.com|_learnq|klaviyo_subscribe/i },
  { name: 'Privy', type: 'popup', embed: /privy/, code: /widget\.privy\.com/i },
  { name: 'Justuno', type: 'popup', embed: /justuno/, code: /justuno\.com/i },
  { name: 'Judge.me', type: 'reviews', embed: /judge-me/, code: /judge\.me\/|jdgm-widget|jdgm\.js/i },
  { name: 'Loox', type: 'reviews', embed: /loox/, code: /loox\.io|loox-reviews|LooxReviews/ },
  { name: 'Yotpo', type: 'reviews', embed: /yotpo/, code: /yotpo\.com|yotpo-widget/i },
  { name: 'Stamped', type: 'reviews', embed: /stamped/, code: /stamped\.io/i },
  { name: 'Okendo', type: 'reviews', embed: /okendo/, code: /okendo\.io|data-oke-/i },
  { name: 'Rebuy', type: 'upsell', embed: /rebuy/, code: /rebuyengine\.com|data-rebuy-id/i },
  { name: 'ReConvert', type: 'upsell', embed: /reconvert/, code: /reconvert\.io/i },
  { name: 'Nosto', type: 'recommendations', embed: /nosto/, code: /connect\.nosto\.com|nostojs/i },
  { name: 'LimeSpot', type: 'recommendations', embed: /limespot/, code: /limespot\.com/i },
  { name: 'Gorgias', type: 'chat', embed: /gorgias/, code: /gorgias\.chat|gorgias-chat/i },
  { name: 'Tidio', type: 'chat', embed: /tidio/, code: /code\.tidio\.co|tidioChatApi/i },
  { name: 'Zendesk', type: 'chat', embed: /zendesk/, code: /static\.zdassets\.com|zEACLoader/i },
  { name: 'Smile.io', type: 'loyalty', embed: /smile-io|smile-rewards/, code: /smile\.io\/|smile-launcher/i },
  { name: 'LoyaltyLion', type: 'loyalty', embed: /loyaltylion/, code: /loyaltylion\.(net|com)/i },
  { name: 'Recharge', type: 'subscriptions', embed: /recharge/, code: /rechargecdn\.com|rechargepayments\.com/i },
  { name: 'Bold', type: 'subscriptions', embed: /bold-/, code: /boldcommerce\.com|boldapps\.net/i },
  { name: 'Searchanise', type: 'search', embed: /searchanise/, code: /searchanise|snize_/i },
  { name: 'Boost', type: 'search', embed: /boost-(ai|commerce|product)/, code: /boost-commerce|boostPFSFilterApp/i },
  { name: 'Hotjar', type: 'recording', embed: /hotjar/, code: /static\.hotjar\.com/i },
  { name: 'Microsoft Clarity', type: 'recording', embed: /clarity/, code: /clarity\.ms/i },
  { name: 'PageFly', type: 'builder', embed: /pagefly/, code: /pagefly\.io|__pagefly/i },
  { name: 'Shogun', type: 'builder', embed: /shogun/, code: /getshogun\.com|shogun\.site/i },
  { name: 'GemPages', type: 'builder', embed: /gempages/, code: /gempages\.net|gemPagesConfig/i },
  { name: 'LayoutHub', type: 'builder', embed: /layouthub/, code: /layouthub\.com/i },
  { name: 'Replo', type: 'builder', embed: /replo/, code: /replo\.app|data-replo-id/i },
  { name: 'accessiBe', type: 'overlay', embed: /accessibe/, code: /acsbapp\.com|acsb\.js/i },
  { name: 'UserWay', type: 'overlay', embed: /userway/, code: /userway\.org/i },
  { name: 'AudioEye', type: 'overlay', embed: /audioeye/, code: /audioeye\.com/i },
  { name: 'EqualWeb', type: 'overlay', embed: /equalweb/, code: /equalweb\.com|nagich\.co/i },
];

/** Hosts Shopify serves itself. Scripts from these are not third-party. */
export const FIRST_PARTY = /(^|\.)(shopify\.com|shopifycdn\.com|shopifycdn\.net|shopifycloud\.com|shop\.app|myshopify\.com|shopify-assets\.shopifycdn\.com)$/i;

export function hostOf(src) {
  return src?.match(/^\s*(?:https?:)?\/\/([^/"'\s:?#{]+)/i)?.[1]?.toLowerCase() ?? null;
}
