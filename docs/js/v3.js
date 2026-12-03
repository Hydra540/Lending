/* Uniswap V3 on BNB Chain (chain id 56).
   Standalone page. Same ethers build as swap.html. No private keys. */
(function () {
  "use strict";

  // ===========================================================================
  // CONTRACT ADDRESSES
  // Paste the deployed Uniswap v3-core 1.0.0 / v3-periphery addresses.
  // Leave every address as "" until then. Do not guess.
  // An empty address keeps the page in the "Contracts not deployed yet" state
  // and turns contract actions off.
  // ===========================================================================
  const V3_CONFIG = {
    chainId: 56,
    chainName: "BNB Mainnet",
    nativeSymbol: "BNB",
    explorer: "https://bscscan.com",
    // Public RPCs only. The first one is the same endpoint the rest of the site uses.
    rpcUrls: [
      "https://bsc-dataseed.binance.org/",
      "https://bsc-dataseed1.defibit.io/",
      "https://bsc-dataseed1.ninicoin.io/"
    ],
    deadlineSeconds: 20 * 60,
    defaultSlippagePercent: 0.5,
    UniswapV3Factory: "0xE8F28c9702526A309EF7B74c3B9d7579861b5fe0",
    NonfungiblePositionManager: "0x15E861a0b6f6AD1646a3002cfA924D59b114663C",
    SwapRouter: "0xfb1c199B8C6F906F86961E9b6943edE918Bf454c",
    QuoterV2: "0x923dc2618Ba7ADe88f9e8CF41b9dF8ea581b3F94",
    WETH9: "0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c"
  };

  const RPC_TIMEOUT_MS = 20000;
  const TX_WAIT_TIMEOUT_MS = 180000;

  const ADDRESS_KEYS = [
    "UniswapV3Factory",
    "NonfungiblePositionManager",
    "SwapRouter",
    "QuoterV2",
    "WETH9"
  ];

  const FEE_CANDIDATES = [
    { fee: 500, label: "0.05%" },
    { fee: 2500, label: "0.25%" },
    { fee: 3000, label: "0.3%" },
    { fee: 10000, label: "1%" }
  ];

  // Quote-currency preference for the human price direction.
  // Stablecoins are the best quote ("USDT per 1 BNB"), then major assets.
  const STABLE_SYMBOLS = ["USDT", "USDC", "BUSD", "SVUSD", "USD1", "FDUSD", "DAI", "TUSD", "USDD", "USD₮0"];
  const MAJOR_SYMBOLS = ["WBNB", "BNB", "ETH", "WETH", "BTCB"];
  // Reference pool for the overview price card. The pool address itself is read from the factory.
  const REFERENCE_PAIR = {
    tokenA: "0x55d398326f99059fF775485246999027B3197955", // USDT (BSC-USD)
    tokenB: "0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c", // WBNB
    fee: 500
  };
  // BNB kept back by "Max" for native BNB so the transaction can still pay gas.
  const GAS_RESERVE_WEI = 3000000000000000n; // 0.003 BNB
  const IMPACT_WARN_PPM = 30000n; // 3%
  const IMPACT_DANGER_PPM = 100000n; // 10%

  const KIND_KEY = "V3_WALLET_KIND";
  const MIN_TICK = -887272;
  const MAX_TICK = 887272;
  const MIN_SQRT_RATIO = 4295128739n;
  const MAX_SQRT_RATIO = 1461446703485210103287273052203988822378723970342n;
  const Q96 = 1n << 96n;
  const MAX_UINT128 = (1n << 128n) - 1n;
  const MAX_UINT256 = (1n << 256n) - 1n;

  const FACTORY_ABI = [
    "function owner() view returns (address)",
    "function feeAmountTickSpacing(uint24 fee) view returns (int24)",
    "function getPool(address tokenA, address tokenB, uint24 fee) view returns (address)"
  ];
  const POOL_ABI = [
    "function slot0() view returns (uint160 sqrtPriceX96, int24 tick, uint16 observationIndex, uint16 observationCardinality, uint16 observationCardinalityNext, uint8 feeProtocol, bool unlocked)",
    "function liquidity() view returns (uint128)"
  ];
  const QUOTER_ABI = [
    "function quoteExactInputSingle((address tokenIn, address tokenOut, uint256 amountIn, uint24 fee, uint160 sqrtPriceLimitX96) params) returns (uint256 amountOut, uint160 sqrtPriceX96After, uint32 initializedTicksCrossed, uint256 gasEstimate)"
  ];
  const ROUTER_ABI = [
    "function exactInputSingle((address tokenIn, address tokenOut, uint24 fee, address recipient, uint256 deadline, uint256 amountIn, uint256 amountOutMinimum, uint160 sqrtPriceLimitX96) params) payable returns (uint256 amountOut)",
    "function multicall(bytes[] data) payable returns (bytes[] results)",
    "function unwrapWETH9(uint256 amountMinimum, address recipient) payable",
    "function refundETH() payable"
  ];
  const NPM_ABI = [
    "function balanceOf(address owner) view returns (uint256)",
    "function tokenOfOwnerByIndex(address owner, uint256 index) view returns (uint256)",
    "function positions(uint256 tokenId) view returns (uint96 nonce, address operator, address token0, address token1, uint24 fee, int24 tickLower, int24 tickUpper, uint128 liquidity, uint256 feeGrowthInside0LastX128, uint256 feeGrowthInside1LastX128, uint128 tokensOwed0, uint128 tokensOwed1)",
    "function createAndInitializePoolIfNecessary(address token0, address token1, uint24 fee, uint160 sqrtPriceX96) payable returns (address pool)",
    "function mint((address token0, address token1, uint24 fee, int24 tickLower, int24 tickUpper, uint256 amount0Desired, uint256 amount1Desired, uint256 amount0Min, uint256 amount1Min, address recipient, uint256 deadline) params) payable returns (uint256 tokenId, uint128 liquidity, uint256 amount0, uint256 amount1)",
    "function increaseLiquidity((uint256 tokenId, uint256 amount0Desired, uint256 amount1Desired, uint256 amount0Min, uint256 amount1Min, uint256 deadline) params) payable returns (uint128 liquidity, uint256 amount0, uint256 amount1)",
    "function decreaseLiquidity((uint256 tokenId, uint128 liquidity, uint256 amount0Min, uint256 amount1Min, uint256 deadline) params) payable returns (uint256 amount0, uint256 amount1)",
    "function collect((uint256 tokenId, address recipient, uint128 amount0Max, uint128 amount1Max) params) payable returns (uint256 amount0, uint256 amount1)",
    "function multicall(bytes[] data) payable returns (bytes[] results)",
    "function unwrapWETH9(uint256 amountMinimum, address recipient) payable",
    "function refundETH() payable",
    "function sweepToken(address token, uint256 amountMinimum, address recipient) payable",
    "function burn(uint256 tokenId) payable"
  ];
  const ERC20_ABI = [
    "function allowance(address owner, address spender) view returns (uint256)",
    "function approve(address spender, uint256 amount) returns (bool)",
    "function balanceOf(address owner) view returns (uint256)",
    "function decimals() view returns (uint8)",
    "function symbol() view returns (string)",
    "function name() view returns (string)"
  ];
  const WETH_ABI = [
    "function deposit() payable",
    "function withdraw(uint256 amount)"
  ];

  const NATIVE = {
    native: true,
    symbol: "BNB",
    name: "BNB",
    decimals: 18,
    logoURI: "icons/bnb.png"
  };

  const announced = [];
  const state = {
    rpc: null,
    eth: null,
    provider: null,
    signer: null,
    user: null,
    kind: null,
    chainId: null,
    startale: null,
    tokens: [],
    tokenIn: NATIVE,
    tokenOut: null,
    mintA: NATIVE,
    mintB: null,
    picking: null,
    fees: [],
    spacing: {},
    fee: null,
    feeAuto: true,
    mintFee: null,
    quotedOut: null,
    quotedIn: null,
    swapPool: null,
    impactPpm: null,
    rateFlip: false,
    needsApproval: false,
    quoteSeq: 0,
    mintSeq: 0,
    mintInvert: false,
    mintInvertPair: null,
    mintPrice: null,
    range: null,
    mintIndependent: "A",
    mintNeeds: { A: true, B: true },
    watch: null,
    posInvert: {},
    overviewPool: null,
    balances: {},
    positions: [],
    tab: "swap",
    busy: false,
    mathOk: true,
    contractsVerified: false,
    verifyingContracts: true,
    verifyError: null,
    fullRange: false,
    rangePreset: null,
    mintPool: null,
    mintIsNewPool: false,
    approveWait: null
  };

  const $ = (id) => document.getElementById(id);

  function withTimeout(promise, ms, message) {
    let timer;
    const timeout = new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error(message || "Request timed out. Please try again.")), ms);
    });
    return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
  }

  function isSet(addr) {
    return typeof addr === "string"
      && typeof ethers !== "undefined"
      && ethers.isAddress(addr)
      && ethers.getAddress(addr) !== ethers.ZeroAddress;
  }

  function allAddressesConfigured() {
    return ADDRESS_KEYS.every((key) => isSet(V3_CONFIG[key]));
  }

  function contractsReady() {
    return state.mathOk && state.contractsVerified && allAddressesConfigured();
  }

  function canSign() {
    return contractsReady() && !!state.user && state.chainId === V3_CONFIG.chainId && !!state.rpc;
  }

  function esc(value) {
    return String(value).replace(/[&<>"']/g, (ch) => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
    }[ch]));
  }

  function setStatus(id, text, hash) {
    const el = $(id);
    if (!el) return;
    el.textContent = text || "";
    if (hash) {
      el.appendChild(document.createTextNode(" "));
      const link = document.createElement("a");
      link.href = V3_CONFIG.explorer + "/tx/" + hash;
      link.target = "_blank";
      link.rel = "noopener";
      link.textContent = "View transaction";
      el.appendChild(link);
    }
  }

  function explain(error) {
    if (!error) return "Something went wrong.";
    if (error.code === 4001 || error.code === "ACTION_REJECTED") return "Request cancelled in the wallet.";
    const msg = error.shortMessage || error.reason || error.message || "Something went wrong.";
    if (/user rejected|user denied|cancelled|canceled/i.test(String(msg))) return "Request cancelled in the wallet.";
    return String(msg).replace(/^execution reverted:?\s*/i, "").slice(0, 280);
  }

  // ---------------------------------------------------------------------------
  // Tick math. Port of Uniswap v3-core 1.0.0 TickMath, plus amount helpers
  // from v3-periphery LiquidityAmounts. Integer only, so the ticks we send
  // match the contracts.
  // ---------------------------------------------------------------------------
  function getSqrtRatioAtTick(tick) {
    const absTick = tick < 0 ? -tick : tick;
    if (absTick > MAX_TICK) throw new Error("Tick is outside the V3 range.");
    let ratio = (absTick & 0x1) !== 0
      ? 0xfffcb933bd6fad37aa2d162d1a594001n
      : 0x100000000000000000000000000000000n;
    if (absTick & 0x2) ratio = (ratio * 0xfff97272373d413259a46990580e213an) >> 128n;
    if (absTick & 0x4) ratio = (ratio * 0xfff2e50f5f656932ef12357cf3c7fdccn) >> 128n;
    if (absTick & 0x8) ratio = (ratio * 0xffe5caca7e10e4e61c3624eaa0941cd0n) >> 128n;
    if (absTick & 0x10) ratio = (ratio * 0xffcb9843d60f6159c9db58835c926644n) >> 128n;
    if (absTick & 0x20) ratio = (ratio * 0xff973b41fa98c081472e6896dfb254c0n) >> 128n;
    if (absTick & 0x40) ratio = (ratio * 0xff2ea16466c96a3843ec78b326b52861n) >> 128n;
    if (absTick & 0x80) ratio = (ratio * 0xfe5dee046a99a2a811c461f1969c3053n) >> 128n;
    if (absTick & 0x100) ratio = (ratio * 0xfcbe86c7900a88aedcffc83b479aa3a4n) >> 128n;
    if (absTick & 0x200) ratio = (ratio * 0xf987a7253ac413176f2b074cf7815e54n) >> 128n;
    if (absTick & 0x400) ratio = (ratio * 0xf3392b0822b70005940c7a398e4b70f3n) >> 128n;
    if (absTick & 0x800) ratio = (ratio * 0xe7159475a2c29b7443b29c7fa6e889d9n) >> 128n;
    if (absTick & 0x1000) ratio = (ratio * 0xd097f3bdfd2022b8845ad8f792aa5825n) >> 128n;
    if (absTick & 0x2000) ratio = (ratio * 0xa9f746462d870fdf8a65dc1f90e061e5n) >> 128n;
    if (absTick & 0x4000) ratio = (ratio * 0x70d869a156d2a1b890bb3df62baf32f7n) >> 128n;
    if (absTick & 0x8000) ratio = (ratio * 0x31be135f97d08fd981231505542fcfa6n) >> 128n;
    if (absTick & 0x10000) ratio = (ratio * 0x9aa508b5b7a84e1c677de54f3e99bc9n) >> 128n;
    if (absTick & 0x20000) ratio = (ratio * 0x5d6af8dedb81196699c329225ee604n) >> 128n;
    if (absTick & 0x40000) ratio = (ratio * 0x2216e584f5fa1ea926041bedfe98n) >> 128n;
    if (absTick & 0x80000) ratio = (ratio * 0x48a170391f7dc42444e8fa2n) >> 128n;
    if (tick > 0) ratio = MAX_UINT256 / ratio;
    const remainder = ratio % (1n << 32n);
    return (ratio >> 32n) + (remainder === 0n ? 0n : 1n);
  }

  function floorLog2(value) {
    if (value <= 0n) throw new Error("Cannot take log of 0.");
    let n = value;
    let acc = 0n;
    for (const shift of [256n, 128n, 64n, 32n, 16n, 8n, 4n, 2n, 1n]) {
      if (n >= (1n << shift)) {
        n >>= shift;
        acc += shift;
      }
    }
    return acc;
  }

  function getTickAtSqrtRatio(sqrtPriceX96) {
    if (sqrtPriceX96 < MIN_SQRT_RATIO || sqrtPriceX96 >= MAX_SQRT_RATIO) {
      throw new Error("Price is outside the V3 range.");
    }
    const ratio = sqrtPriceX96 << 32n;
    const msb = floorLog2(ratio);
    let r = msb >= 128n ? ratio >> (msb - 127n) : ratio << (127n - msb);
    let log2 = (msb - 128n) << 64n;
    for (let i = 0; i < 14; i++) {
      r = (r * r) >> 127n;
      const f = r >> 128n;
      log2 = log2 | (f << BigInt(63 - i));
      if (i < 13) r = r >> f;
    }
    const logSqrt = log2 * 255738958999603826347141n;
    const tickLow = Number((logSqrt - 3402992956809132418596140100660247210n) >> 128n);
    const tickHi = Number((logSqrt + 291339464771989622907027621153398088495n) >> 128n);
    if (tickLow === tickHi) return tickLow;
    return getSqrtRatioAtTick(tickHi) <= sqrtPriceX96 ? tickHi : tickLow;
  }

  function isqrt(value) {
    if (value < 0n) throw new Error("Square root of a negative number.");
    if (value < 2n) return value;
    let x = value;
    let y = (x + 1n) / 2n;
    while (y < x) {
      x = y;
      y = (x + value / x) / 2n;
    }
    return x;
  }

  function parsePositiveDecimal(text) {
    const raw = String(text == null ? "" : text).trim().replace(",", ".");
    if (!/^\d+(\.\d+)?$/.test(raw)) return null;
    const [whole, frac = ""] = raw.split(".");
    if (frac.length > 36) return null;
    const digits = (whole + frac).replace(/^0+/, "") || "0";
    const num = BigInt(digits);
    if (num === 0n) return null;
    const den = 10n ** BigInt(frac.length);
    return { num, den };
  }

  // `text` is token1 per token0, or token0 per token1 when `invert` is true.
  function sqrtPriceFromHuman(text, decimals0, decimals1, invert) {
    const parsed = parsePositiveDecimal(text);
    if (!parsed) throw new Error("Enter a price greater than 0.");
    const exp = decimals1 - decimals0;
    let num = invert ? parsed.den : parsed.num;
    let den = invert ? parsed.num : parsed.den;
    if (exp >= 0) num *= 10n ** BigInt(exp);
    else den *= 10n ** BigInt(-exp);
    const target = num << 192n;
    let root = isqrt(target / den);
    while ((root + 1n) * (root + 1n) * den <= target) root += 1n;
    while (root > 0n && root * root * den > target) root -= 1n;
    return root;
  }

  function usableTicks(spacing) {
    const min = Math.ceil(MIN_TICK / spacing) * spacing;
    const max = Math.floor(MAX_TICK / spacing) * spacing;
    return { min, max };
  }

  function roundTicks(minText, maxText, spacing, decimals0, decimals1) {
    if (!spacing || spacing <= 0) throw new Error("This fee tier has no tick spacing.");
    const sqrtMin = sqrtPriceFromHuman(minText, decimals0, decimals1);
    const sqrtMax = sqrtPriceFromHuman(maxText, decimals0, decimals1);
    let lower = getTickAtSqrtRatio(sqrtMin);
    let upper = getTickAtSqrtRatio(sqrtMax);
    lower = Math.floor(lower / spacing) * spacing;
    upper = Math.ceil(upper / spacing) * spacing;
    const bounds = usableTicks(spacing);
    if (lower < bounds.min) lower = bounds.min;
    if (upper > bounds.max) upper = bounds.max;
    if (upper <= lower) throw new Error("Price range is too narrow for this fee tier.");
    return { tickLower: lower, tickUpper: upper };
  }

  function formatRatio(num, den, places) {
    if (den === 0n) return "—";
    if (num === 0n) return "0";
    let digits = places;
    while (digits <= 18) {
      const scale = 10n ** BigInt(digits);
      const scaled = (num * scale) / den;
      if (scaled !== 0n) {
        const whole = scaled / scale;
        const frac = (scaled % scale).toString().padStart(digits, "0").replace(/0+$/, "");
        return frac ? whole.toString() + "." + frac : whole.toString();
      }
      digits += 4;
    }
    return "< 0.000000000000000001";
  }

  // Human price as an exact ratio: token1 per token0, or token0 per token1 when inverted.
  function priceRatio(sqrtPrice, decimals0, decimals1, invert) {
    const exp = decimals0 - decimals1;
    let num = sqrtPrice * sqrtPrice;
    let den = 1n << 192n;
    if (exp >= 0) num *= 10n ** BigInt(exp);
    else den *= 10n ** BigInt(-exp);
    return invert ? { num: den, den: num } : { num, den };
  }

  // Rounds a positive ratio to `sig` significant digits for display.
  function formatSig(num, den, sig) {
    if (den === 0n || num === 0n) return "0";
    const digits = sig || 6;
    let shift = 0;
    let whole = num / den;
    if (whole > 0n) {
      shift = whole.toString().length - digits;
    } else {
      let probe = num * 10n;
      let zeros = 0;
      while (probe / den === 0n && zeros < 60) { probe *= 10n; zeros += 1; }
      shift = -(zeros + digits);
    }
    let scaled;
    if (shift >= 0) {
      scaled = (num + (den * (10n ** BigInt(shift))) / 2n) / (den * (10n ** BigInt(shift)));
      return (scaled * (10n ** BigInt(shift))).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",");
    }
    const scale = 10n ** BigInt(-shift);
    scaled = (num * scale + den / 2n) / den;
    let text = scaled.toString().padStart(-shift + 1, "0");
    const intPart = text.slice(0, text.length + shift) || "0";
    const frac = text.slice(text.length + shift).replace(/0+$/, "");
    const intText = intPart.replace(/^0+(?=\d)/, "").replace(/\B(?=(\d{3})+(?!\d))/g, ",");
    return frac ? intText + "." + frac : intText;
  }

  function formatPrice(sqrtPrice, decimals0, decimals1, invert) {
    const r = priceRatio(sqrtPrice, decimals0, decimals1, invert);
    return formatSig(r.num, r.den, 6);
  }

  // Plain number text (no thousands separators) suitable for an input field.
  function formatPriceInput(sqrtPrice, decimals0, decimals1, invert) {
    return formatPrice(sqrtPrice, decimals0, decimals1, invert).replace(/,/g, "");
  }

  function formatHumanPrice(tick, decimals0, decimals1, invert) {
    return formatPrice(getSqrtRatioAtTick(tick), decimals0, decimals1, invert);
  }

  function priceFloat(sqrtPrice, decimals0, decimals1, invert) {
    const s = Number(sqrtPrice) / 2 ** 96;
    const p = s * s * 10 ** (decimals0 - decimals1);
    return invert ? 1 / p : p;
  }

  function tickFloat(sqrtPrice) {
    return 2 * Math.log(Number(sqrtPrice) / 2 ** 96) / Math.log(1.0001);
  }

  function quotePriority(token) {
    const symbol = String((token && token.symbol) || "").toUpperCase();
    if (STABLE_SYMBOLS.includes(symbol)) return 2;
    if (MAJOR_SYMBOLS.includes(symbol)) return 1;
    return 0;
  }

  // True when the intuitive display is token0 per token1 (e.g. USDT is token0 of USDT/WBNB).
  function defaultInvert(meta0, meta1) {
    return quotePriority(meta0) > quotePriority(meta1);
  }

  // Display units for a price: "QUOTE per BASE".
  function priceUnit(meta0, meta1, invert) {
    return invert ? meta0.symbol + " per " + meta1.symbol : meta1.symbol + " per " + meta0.symbol;
  }

  function divUp(a, b) {
    return (a + b - 1n) / b;
  }

  function amount0ForLiquidityUp(sqrtA, sqrtB, liquidity) {
    if (sqrtA > sqrtB) { const swap = sqrtA; sqrtA = sqrtB; sqrtB = swap; }
    return divUp(divUp((liquidity << 96n) * (sqrtB - sqrtA), sqrtB), sqrtA);
  }

  function amount1ForLiquidityUp(sqrtA, sqrtB, liquidity) {
    if (sqrtA > sqrtB) { const swap = sqrtA; sqrtA = sqrtB; sqrtB = swap; }
    return divUp(liquidity * (sqrtB - sqrtA), Q96);
  }

  // Rounds an integer amount up to `sig` significant digits (keeps linked inputs readable).
  function ceilSig(amount, sig) {
    const len = amount.toString().length;
    if (len <= sig) return amount;
    const factor = 10n ** BigInt(len - sig);
    return divUp(amount, factor) * factor;
  }

  function fmtAmount(amount, decimals, sig) {
    if (amount == null) return "—";
    if (amount === 0n) return "0";
    return formatSig(amount, 10n ** BigInt(decimals), sig || 6);
  }

  function mulDiv(a, b, denominator) {
    return (a * b) / denominator;
  }

  function getAmount0ForLiquidity(sqrtA, sqrtB, liquidity) {
    if (sqrtA > sqrtB) { const swap = sqrtA; sqrtA = sqrtB; sqrtB = swap; }
    return mulDiv(liquidity << 96n, sqrtB - sqrtA, sqrtB) / sqrtA;
  }

  function getAmount1ForLiquidity(sqrtA, sqrtB, liquidity) {
    if (sqrtA > sqrtB) { const swap = sqrtA; sqrtA = sqrtB; sqrtB = swap; }
    return mulDiv(liquidity, sqrtB - sqrtA, Q96);
  }

  function getLiquidityForAmount0(sqrtA, sqrtB, amount0) {
    if (sqrtA > sqrtB) { const swap = sqrtA; sqrtA = sqrtB; sqrtB = swap; }
    const intermediate = mulDiv(sqrtA, sqrtB, Q96);
    return mulDiv(amount0, intermediate, sqrtB - sqrtA);
  }

  function getLiquidityForAmount1(sqrtA, sqrtB, amount1) {
    if (sqrtA > sqrtB) { const swap = sqrtA; sqrtA = sqrtB; sqrtB = swap; }
    return mulDiv(amount1, Q96, sqrtB - sqrtA);
  }

  function liquidityForAmounts(sqrtPrice, sqrtA, sqrtB, amount0, amount1) {
    if (sqrtA > sqrtB) { const swap = sqrtA; sqrtA = sqrtB; sqrtB = swap; }
    if (sqrtPrice <= sqrtA) return getLiquidityForAmount0(sqrtA, sqrtB, amount0);
    if (sqrtPrice >= sqrtB) return getLiquidityForAmount1(sqrtA, sqrtB, amount1);
    const from0 = getLiquidityForAmount0(sqrtPrice, sqrtB, amount0);
    const from1 = getLiquidityForAmount1(sqrtA, sqrtPrice, amount1);
    return from0 < from1 ? from0 : from1;
  }

  function amountsForLiquidity(sqrtPrice, sqrtA, sqrtB, liquidity) {
    if (sqrtA > sqrtB) { const swap = sqrtA; sqrtA = sqrtB; sqrtB = swap; }
    if (sqrtPrice <= sqrtA) return [getAmount0ForLiquidity(sqrtA, sqrtB, liquidity), 0n];
    if (sqrtPrice >= sqrtB) return [0n, getAmount1ForLiquidity(sqrtA, sqrtB, liquidity)];
    return [
      getAmount0ForLiquidity(sqrtPrice, sqrtB, liquidity),
      getAmount1ForLiquidity(sqrtA, sqrtPrice, liquidity)
    ];
  }

  function applySlippage(amount, bps) {
    return amount * (10000n - bps) / 10000n;
  }

  function checkTickMath() {
    const errors = [];
    const expect = (name, ok) => { if (!ok) errors.push(name); };
    try {
      expect("tick 0", getSqrtRatioAtTick(0) === (1n << 96n));
      expect("min tick", getSqrtRatioAtTick(MIN_TICK) === MIN_SQRT_RATIO);
      expect("max tick", getSqrtRatioAtTick(MAX_TICK) === MAX_SQRT_RATIO);
      [MIN_TICK, -200000, -60, -1, 0, 1, 60, 6931, 200000, MAX_TICK - 1].forEach((tick) => {
        expect("roundtrip " + tick, getTickAtSqrtRatio(getSqrtRatioAtTick(tick)) === tick);
      });
      expect("price 1", getTickAtSqrtRatio(sqrtPriceFromHuman("1", 18, 18)) === 0);
      ["1.0001", "2", "0.5"].forEach((price) => {
        const sqrt = sqrtPriceFromHuman(price, 18, 18);
        const tick = getTickAtSqrtRatio(sqrt);
        const inside = getSqrtRatioAtTick(tick) <= sqrt && sqrt < getSqrtRatioAtTick(tick + 1);
        expect("price " + price, inside);
      });
      const price2 = getTickAtSqrtRatio(sqrtPriceFromHuman("2", 18, 18));
      expect("price 2", price2 === 6931);
      const range = roundTicks("1", "2", 60, 18, 18);
      expect("range lower", range.tickLower === 0 && range.tickLower % 60 === 0);
      expect("range upper", range.tickUpper === 6960 && range.tickUpper % 60 === 0);
      expect("range order", range.tickLower < range.tickUpper);
    } catch (error) {
      errors.push(error.message || "tick math threw");
    }
    return errors;
  }

  // ---------------------------------------------------------------------------
  // Chain, tokens, wallets
  // ---------------------------------------------------------------------------
  function isWethAddress(address) {
    if (!isSet(V3_CONFIG.WETH9) || !address) return false;
    return address.toLowerCase() === V3_CONFIG.WETH9.toLowerCase();
  }

  function routeAddress(token) {
    if (!token) return null;
    if (token.native) return isSet(V3_CONFIG.WETH9) ? ethers.getAddress(V3_CONFIG.WETH9) : null;
    if (!isSet(token.address)) return null;
    return ethers.getAddress(token.address);
  }

  function sameToken(a, b) {
    if (!a || !b) return false;
    if (a.native && b.native) return true;
    const left = routeAddress(a);
    const right = routeAddress(b);
    if (left && right) return left.toLowerCase() === right.toLowerCase();
    if (a.native || b.native) return false;
    return (a.address || "").toLowerCase() === (b.address || "").toLowerCase();
  }

  function trimUnits(amount, decimals) {
    const text = ethers.formatUnits(amount, decimals);
    if (!text.includes(".")) return text;
    return text.replace(/\.?0+$/, "");
  }

  function parseAmount(text, decimals) {
    const raw = String(text == null ? "" : text).trim().replace(",", ".");
    if (raw === "" || raw === "0" || raw === "0.") return 0n;
    if (!/^\d+(\.\d+)?$/.test(raw)) return null;
    const frac = raw.split(".")[1] || "";
    if (frac.length > decimals) return null;
    return ethers.parseUnits(raw.endsWith(".") ? raw.slice(0, -1) : raw, decimals);
  }

  function readSlippageBps() {
    const raw = String($("slippageInput").value).trim().replace(",", ".");
    if (!/^\d+(\.\d+)?$/.test(raw)) throw new Error("Enter a slippage from 0 to 5.");
    const percent = Number(raw);
    if (percent < 0 || percent > 5) throw new Error("Slippage cannot be higher than 5%.");
    const bps = BigInt(Math.round(percent * 100));
    if (bps > 500n) throw new Error("Slippage cannot be higher than 5%.");
    return bps;
  }

  function decimalsFromChain(value) {
    if (typeof value === "bigint") {
      if (value < 0n || value > 36n) return null;
      return Number(value);
    }
    if (typeof value !== "number" || !Number.isInteger(value) || value < 0 || value > 36) return null;
    return value;
  }

  function deadline() {
    return BigInt(Math.floor(Date.now() / 1000) + V3_CONFIG.deadlineSeconds);
  }

  function allowedSpender(spender) {
    const ok = [V3_CONFIG.SwapRouter, V3_CONFIG.NonfungiblePositionManager]
      .filter(isSet)
      .map((addr) => ethers.getAddress(addr).toLowerCase());
    return ok.includes(ethers.getAddress(spender).toLowerCase());
  }

  async function connectRpc() {
    let lastError = null;
    for (const url of V3_CONFIG.rpcUrls) {
      try {
        const provider = new ethers.JsonRpcProvider(url, V3_CONFIG.chainId, { staticNetwork: true });
        const hex = await withTimeout(provider.send("eth_chainId", []), RPC_TIMEOUT_MS, "RPC timed out.");
        if (parseInt(hex, 16) !== V3_CONFIG.chainId) throw new Error("RPC is not BNB Chain.");
        await withTimeout(provider.getBlockNumber(), RPC_TIMEOUT_MS, "RPC timed out.");
        state.rpc = provider;
        return;
      } catch (error) {
        lastError = error;
      }
    }
    state.rpc = null;
    throw lastError || new Error("No public RPC responded.");
  }

  async function verifyContracts() {
    state.verifyingContracts = true;
    state.contractsVerified = false;
    state.verifyError = null;
    if (!allAddressesConfigured()) {
      state.verifyingContracts = false;
      state.verifyError = "One or more V3 contract addresses are missing.";
      return false;
    }
    if (!state.rpc) {
      state.verifyingContracts = false;
      state.verifyError = "Could not reach a BNB Chain RPC to verify the deployed contracts.";
      return false;
    }
    try {
      const codes = await withTimeout(
        Promise.all(ADDRESS_KEYS.map((key) => state.rpc.getCode(V3_CONFIG[key]))),
        RPC_TIMEOUT_MS,
        "Timed out while verifying contract bytecode on BNB Chain."
      );
      for (let i = 0; i < ADDRESS_KEYS.length; i++) {
        const code = codes[i];
        if (!code || code === "0x" || code.length <= 2) {
          state.verifyError = ADDRESS_KEYS[i] + " has no contract code at " + V3_CONFIG[ADDRESS_KEYS[i]] + " on BNB Chain.";
          return false;
        }
      }
      const owner = await withTimeout(
        factory().owner(),
        RPC_TIMEOUT_MS,
        "Timed out while reading factory.owner() on BNB Chain."
      );
      if (!isSet(owner)) {
        state.verifyError = "UniswapV3Factory.owner() returned an invalid address.";
        return false;
      }
      state.contractsVerified = true;
      state.verifyError = null;
      return true;
    } catch (error) {
      state.contractsVerified = false;
      state.verifyError = "Contract verification failed: " + explain(error);
      return false;
    } finally {
      state.verifyingContracts = false;
    }
  }

  function factory() {
    return new ethers.Contract(V3_CONFIG.UniswapV3Factory, FACTORY_ABI, state.rpc);
  }

  function listener6963(event) {
    const detail = event.detail;
    if (!detail || !detail.info || !detail.provider) return;
    if (!announced.some((item) => item.info.uuid === detail.info.uuid)) announced.push(detail);
  }

  function walletConnectProvider() {
    const list = [];
    if (window.ethereum && window.ethereum.providers) list.push.apply(list, window.ethereum.providers);
    if (window.ethereum) list.push(window.ethereum);
    for (let i = 0; i < list.length; i++) {
      const provider = list[i];
      if (provider && (provider.isWalletConnect || provider.isWalletConnectProvider)) return provider;
    }
    for (let i = 0; i < announced.length; i++) {
      const info = announced[i].info || {};
      const blob = (info.name + " " + (info.rdns || "")).toLowerCase();
      if (blob.indexOf("walletconnect") !== -1) return announced[i].provider;
    }
    return null;
  }

  function startaleProvider() {
    if (state.startale) return state.startale;
    if (typeof window.createStartaleAccountSDK !== "function") return null;
    const sdk = window.createStartaleAccountSDK({
      appName: "SoneVibe",
      appLogoUrl: "https://sonevibe.github.io/Lending/icons/sonevibe.png",
      appChainIds: [V3_CONFIG.chainId],
      preference: { telemetry: false }
    });
    state.startale = sdk.getProvider();
    return state.startale;
  }

  function walletChoices() {
    return [
      {
        id: "metamask",
        name: "MetaMask",
        icon: "icons/metamask.svg",
        installUrl: "https://metamask.io/download/",
        check: () => !!(window.ethereum && window.ethereum.isMetaMask),
        getProvider: () => window.ethereum
      },
      {
        id: "walletconnect",
        name: "WalletConnect",
        icon: "icons/walletconnect.svg",
        installUrl: "https://walletconnect.com/",
        check: () => !!walletConnectProvider(),
        getProvider: () => walletConnectProvider()
      },
      {
        id: "startale",
        name: "Startale",
        icon: "icons/vibe.svg",
        installUrl: "https://app.startale.com/",
        check: () => typeof window.createStartaleAccountSDK === "function",
        getProvider: () => startaleProvider()
      }
    ];
  }

  function onWalletEvent() {
    window.location.reload();
  }

  async function walletChainId() {
    const hex = await state.eth.request({ method: "eth_chainId" });
    return parseInt(hex, 16);
  }

  async function connect(kind, eth, interactive) {
    const accounts = await eth.request({ method: interactive ? "eth_requestAccounts" : "eth_accounts" });
    if (!accounts || !accounts.length) {
      if (!interactive) {
        sessionStorage.removeItem(KIND_KEY);
        return;
      }
      throw new Error("The wallet did not return an account.");
    }
    state.kind = kind;
    state.eth = eth;
    state.user = ethers.getAddress(accounts[0]);
    state.provider = new ethers.BrowserProvider(eth);
    state.signer = await state.provider.getSigner();
    sessionStorage.setItem(KIND_KEY, kind);
    if (window.SessionManager && (kind === "metamask" || kind === "walletconnect")) window.SessionManager.save();
    if (eth.removeListener) {
      eth.removeListener("chainChanged", onWalletEvent);
      eth.removeListener("accountsChanged", onWalletEvent);
    }
    if (eth.on) {
      eth.on("chainChanged", onWalletEvent);
      eth.on("accountsChanged", onWalletEvent);
    }
    state.chainId = await walletChainId();
    renderWallet();
    renderBanners();
    await refreshBalances();
    syncButtons();
    scheduleQuote();
    if (state.tab === "positions") loadPositions();
  }

  async function restoreWallet() {
    const kind = sessionStorage.getItem(KIND_KEY);
    if (!kind) return;
    try {
      if (kind === "metamask" && window.ethereum) await connect("metamask", window.ethereum, false);
      if (kind === "walletconnect" && walletConnectProvider()) await connect("walletconnect", walletConnectProvider(), false);
      if (kind === "startale" && startaleProvider()) await connect("startale", startaleProvider(), false);
    } catch (error) {
      sessionStorage.removeItem(KIND_KEY);
    }
  }

  async function switchToBnb() {
    if (!state.eth) {
      openWallet();
      return;
    }
    const hex = "0x" + V3_CONFIG.chainId.toString(16);
    try {
      await state.eth.request({ method: "wallet_switchEthereumChain", params: [{ chainId: hex }] });
    } catch (error) {
      const code = error && (error.code || (error.error && error.error.code));
      if (code === 4902) {
        await state.eth.request({
          method: "wallet_addEthereumChain",
          params: [{
            chainId: hex,
            chainName: V3_CONFIG.chainName,
            nativeCurrency: { name: "BNB", symbol: "BNB", decimals: 18 },
            rpcUrls: V3_CONFIG.rpcUrls,
            blockExplorerUrls: [V3_CONFIG.explorer]
          }]
        });
      } else {
        throw error;
      }
    }
    state.chainId = await walletChainId();
    renderBanners();
    syncButtons();
  }

  async function ensureChain() {
    if (!state.user || !state.eth) throw new Error("Not connected. Connect a wallet first.");
    state.chainId = await walletChainId();
    renderBanners();
    if (state.chainId === V3_CONFIG.chainId) return;
    await switchToBnb();
    state.chainId = await walletChainId();
    renderBanners();
    if (state.chainId !== V3_CONFIG.chainId) {
      throw new Error("Wrong network. Switch to BNB Chain (chain id 56).");
    }
  }

  function openWallet() {
    window.dispatchEvent(new Event("eip6963:requestProvider"));
    const list = $("walletList");
    list.textContent = "";
    walletChoices().forEach((wallet) => {
      const ready = !!wallet.check();
      const button = document.createElement("button");
      button.type = "button";
      button.className = "wallet-btn";
      button.innerHTML = '<div class="wallet-info"><img alt="" src="' + esc(wallet.icon) + '" width="32" height="32"><span>'
        + esc(wallet.name) + '</span></div><span class="' + (ready ? "" : "wallet-badge") + '">'
        + (ready ? "›" : "Install") + "</span>";
      button.onclick = async () => {
        $("walletModal").classList.remove("open");
        if (!wallet.check()) {
          window.open(wallet.installUrl, "_blank", "noopener");
          return;
        }
        try {
          const provider = wallet.getProvider();
          if (!provider) throw new Error(wallet.name + " is not available in this browser.");
          setStatus("swapStatus", "Confirm the connection in " + wallet.name + ".");
          await connect(wallet.id, provider, true);
          setStatus("swapStatus", "Wallet connected.");
        } catch (error) {
          setStatus("swapStatus", explain(error));
        }
      };
      list.appendChild(button);
    });
    $("walletModal").classList.add("open");
  }

  function renderWallet() {
    const button = $("btnConnect");
    if (!state.user) {
      button.textContent = "Connect Wallet";
      button.className = "btn-primary";
      return;
    }
    button.className = "btn-connected";
    button.textContent = state.user.slice(0, 6) + "..." + state.user.slice(38);
    $("dropdownAddress").textContent = state.user.slice(0, 8) + "..." + state.user.slice(38);
  }

  function renderBanners() {
    const banner = $("deployBanner");
    banner.hidden = contractsReady();
    if (!contractsReady()) {
      banner.textContent = "";
      const strong = document.createElement("strong");
      const span = document.createElement("span");
      if (!state.mathOk) {
        strong.textContent = "Contracts not ready. ";
        span.textContent = "Price math failed a local check. Actions stay off.";
      } else if (state.verifyingContracts) {
        strong.textContent = "Verifying contracts on BNB Chain… ";
        span.textContent = "Checking deployed bytecode and factory owner before enabling actions.";
      } else if (state.verifyError) {
        strong.textContent = "Contracts not ready. ";
        span.textContent = state.verifyError;
      } else {
        strong.textContent = "Contracts not deployed yet. ";
        span.textContent = "Swap, mint, and position actions stay off until the factory, position manager, router, quoter, and WBNB addresses are verified.";
      }
      banner.appendChild(strong);
      banner.appendChild(span);
    }
    const wrong = !!(state.user && state.chainId !== V3_CONFIG.chainId);
    $("chainBanner").hidden = !wrong;
    const dot = $("statusDot");
    const text = $("connStatus");
    if (!state.rpc) {
      dot.style.color = "var(--danger)";
      text.textContent = "Public RPC unavailable";
    } else if (state.verifyingContracts) {
      dot.style.color = "var(--warning)";
      text.textContent = "Verifying contracts…";
    } else if (!contractsReady()) {
      dot.style.color = "var(--danger)";
      text.textContent = "Contracts not ready";
    } else if (wrong) {
      dot.style.color = "var(--warning)";
      text.textContent = "Wrong network";
    } else {
      dot.style.color = "var(--success)";
      text.textContent = state.user ? "Connected · BNB Chain" : "Not connected · BNB Chain";
    }
    const spender = contractsReady() ? V3_CONFIG.SwapRouter : "—";
    $("spenderDisplay").textContent = spender;
    $("mintSpender").textContent = contractsReady() ? V3_CONFIG.NonfungiblePositionManager : "—";
  }

  async function loadTokenList() {
    state.tokens = [NATIVE];
    try {
      const response = await fetch("token-list.json");
      if (!response.ok) throw new Error("Token list failed");
      const body = await response.json();
      (body.tokens || []).forEach((token) => {
        if (token.chainId !== V3_CONFIG.chainId || !isSet(token.address)) return;
        state.tokens.push({
          native: false,
          address: ethers.getAddress(token.address),
          symbol: token.symbol || "TOKEN",
          name: token.name || token.symbol || "Token",
          decimals: Number(token.decimals),
          logoURI: token.logoURI || "icons/token.svg"
        });
      });
    } catch (error) {
      setStatus("swapStatus", "Token list did not load. Paste a token address.");
    }
    if (!state.tokenOut) {
      state.tokenOut = state.tokens.find((token) => !token.native) || null;
    }
    if (!state.mintB) state.mintB = state.tokenOut;
    renderTokenButtons();
  }

  function renderTokenButtons() {
    paintToken("symIn", "imgIn", state.tokenIn);
    paintToken("symOut", "imgOut", state.tokenOut);
    paintToken("symMintA", "imgMintA", state.mintA);
    paintToken("symMintB", "imgMintB", state.mintB);
    updatePriceLabels();
  }

  function paintToken(symbolId, imageId, token) {
    const symbol = $(symbolId);
    const image = $(imageId);
    if (!token) {
      symbol.textContent = "Select";
      image.src = "icons/token.svg";
      return;
    }
    symbol.textContent = token.symbol;
    image.src = token.logoURI || "icons/token.svg";
    image.onerror = () => { image.src = "icons/token.svg"; };
  }

  function openTokenModal(target) {
    state.picking = target;
    $("tokenSearch").value = "";
    renderTokenChoices("");
    $("tokenModal").classList.add("open");
    setTimeout(() => $("tokenSearch").focus(), 30);
  }

  function renderTokenChoices(query) {
    const list = $("tokenList");
    list.textContent = "";
    const q = query.trim().toLowerCase();
    const matches = state.tokens.filter((token) => {
      if (!q) return true;
      return token.symbol.toLowerCase().indexOf(q) !== -1
        || (token.name || "").toLowerCase().indexOf(q) !== -1
        || (token.address || "").toLowerCase() === q;
    });
    matches.forEach((token) => list.appendChild(tokenRow(token)));
    if (typeof ethers !== "undefined" && ethers.isAddress(q)) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "wallet-btn";
      button.textContent = "Use address " + ethers.getAddress(q);
      button.onclick = () => usePastedAddress(ethers.getAddress(q));
      list.appendChild(button);
    }
    if (!list.children.length) {
      const empty = document.createElement("p");
      empty.className = "v3-note";
      empty.textContent = "No token matches.";
      list.appendChild(empty);
    }
  }

  function tokenRow(token) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "wallet-btn";
    const img = document.createElement("img");
    img.alt = "";
    img.width = 32;
    img.height = 32;
    img.src = token.logoURI || "icons/token.svg";
    img.onerror = () => { img.src = "icons/token.svg"; };
    const info = document.createElement("div");
    info.className = "wallet-info";
    const label = document.createElement("span");
    label.textContent = token.symbol + (token.name ? " · " + token.name : "");
    info.appendChild(img);
    info.appendChild(label);
    button.appendChild(info);
    button.onclick = () => chooseToken(token);
    return button;
  }

  async function usePastedAddress(address) {
    if (!state.rpc) {
      setStatus("swapStatus", "Public RPC unavailable.");
      return;
    }
    try {
      const contract = new ethers.Contract(address, ERC20_ABI, state.rpc);
      const [symbol, rawDecimals, name] = await Promise.all([
        contract.symbol(),
        contract.decimals().catch(() => null),
        contract.name().catch(() => "Token")
      ]);
      const decimals = decimalsFromChain(rawDecimals);
      if (decimals == null) {
        setStatus("swapStatus", "This token was refused. Decimals must be a whole number from 0 to 36.");
        return;
      }
      const token = {
        native: false,
        address: ethers.getAddress(address),
        symbol: String(symbol),
        name: String(name),
        decimals: decimals,
        logoURI: "icons/token.svg"
      };
      if (!state.tokens.some((item) => !item.native && item.address.toLowerCase() === token.address.toLowerCase())) {
        state.tokens.push(token);
      }
      chooseToken(token);
    } catch (error) {
      setStatus("swapStatus", "That address did not return token details.");
    }
  }

  function chooseToken(token) {
    if (state.picking === "in") state.tokenIn = token;
    if (state.picking === "out") state.tokenOut = token;
    if (state.picking === "mintA" || state.picking === "mintB") {
      if (state.picking === "mintA") state.mintA = token;
      else state.mintB = token;
      $("mintAmountA").value = "";
      $("mintAmountB").value = "";
    }
    $("tokenModal").classList.remove("open");
    renderTokenButtons();
    refreshBalances();
    scheduleQuote();
    scheduleMintPreview();
  }

  function updatePriceLabels() {
    const pair = alignedPair(state.mintA, state.mintB);
    paintToken("symDepA", "imgDepA", state.mintA);
    paintToken("symDepB", "imgDepB", state.mintB);
    if (!pair) {
      $("mintDirLabel").textContent = "Select a pair";
      $("priceMinUnit").textContent = "—";
      $("priceMaxUnit").textContent = "—";
      $("initPriceLabel").textContent = "Starting price";
      return;
    }
    const key = pair.token0 + pair.token1;
    if (state.mintInvertPair !== key) {
      state.mintInvertPair = key;
      state.mintInvert = defaultInvert(pair.meta0, pair.meta1);
    }
    const unit = priceUnit(pair.meta0, pair.meta1, state.mintInvert);
    $("mintDirLabel").textContent = unit;
    $("priceMinUnit").textContent = unit;
    $("priceMaxUnit").textContent = unit;
    const base = state.mintInvert ? pair.meta1 : pair.meta0;
    const quote = state.mintInvert ? pair.meta0 : pair.meta1;
    $("initPriceLabel").textContent = "Starting price (" + quote.symbol + " per 1 " + base.symbol + ")";
  }

  function alignedPair(tokenA, tokenB) {
    const left = routeAddress(tokenA);
    const right = routeAddress(tokenB);
    if (!tokenA || !tokenB || !left || !right || left.toLowerCase() === right.toLowerCase()) return null;
    const token0 = left.toLowerCase() < right.toLowerCase() ? left : right;
    const meta0 = token0.toLowerCase() === left.toLowerCase() ? tokenA : tokenB;
    const meta1 = meta0 === tokenA ? tokenB : tokenA;
    const amountSide = (amountA, amountB) => (
      meta0 === tokenA
        ? { amount0: amountA, amount1: amountB }
        : { amount0: amountB, amount1: amountA }
    );
    return { token0, token1: token0 === left ? right : left, meta0, meta1, amountSide };
  }

  async function balanceOf(token) {
    if (!state.rpc || !state.user || !token) return null;
    try {
      if (token.native) return await state.rpc.getBalance(state.user);
      if (!isSet(token.address)) return null;
      const contract = new ethers.Contract(token.address, ERC20_ABI, state.rpc);
      return await contract.balanceOf(state.user);
    } catch (error) {
      return null;
    }
  }

  function showBalance(id, amount, token) {
    const el = $(id);
    if (amount == null || !token) {
      el.textContent = "—";
      return;
    }
    el.textContent = trimUnits(amount, token.decimals);
  }

  async function refreshBalances() {
    const [bin, bout, ba, bb] = await Promise.all([
      balanceOf(state.tokenIn),
      balanceOf(state.tokenOut),
      balanceOf(state.mintA),
      balanceOf(state.mintB)
    ]);
    state.balances = { in: bin, out: bout, mintA: ba, mintB: bb };
    showBalance("balIn", bin, state.tokenIn);
    showBalance("balOut", bout, state.tokenOut);
    showBalance("balMintA", ba, state.mintA);
    showBalance("balMintB", bb, state.mintB);
  }

  // ---------------------------------------------------------------------------
  // Quotes, swap, mint, positions
  // ---------------------------------------------------------------------------
  async function loadFees() {
    state.fees = [];
    state.spacing = {};
    if (!contractsReady() || !state.rpc) {
      renderFees();
      return;
    }
    const reader = factory();
    for (let i = 0; i < FEE_CANDIDATES.length; i++) {
      const tier = FEE_CANDIDATES[i];
      try {
        const spacing = Number(await withTimeout(
          reader.feeAmountTickSpacing(tier.fee),
          RPC_TIMEOUT_MS,
          "Fee tier lookup timed out."
        ));
        if (spacing > 0) {
          state.fees.push(tier);
          state.spacing[tier.fee] = spacing;
        }
      } catch (error) {
        // This tier stays hidden. We do not assume it is enabled.
      }
    }
    const preferred = state.fees.find((tier) => tier.fee === 3000) || state.fees[0];
    if (!state.fees.some((tier) => tier.fee === state.fee)) state.fee = preferred ? preferred.fee : null;
    if (!state.fees.some((tier) => tier.fee === state.mintFee)) state.mintFee = preferred ? preferred.fee : null;
    renderFees();
    $("feeHint").textContent = state.fees.length
      ? "Enabled tiers come from factory.feeAmountTickSpacing (tiers with spacing 0 stay hidden). Auto quotes every enabled tier and picks the best output."
      : "The factory did not report an enabled fee tier.";
    $("statTiers").textContent = state.fees.length ? state.fees.map((tier) => tier.label).join(" · ") : "None";
  }

  function renderFees() {
    paintSwapFees();
    paintMintFees();
  }

  function feeButton(label, pressed, onClick, tag) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "btn-ghost";
    button.textContent = label;
    if (tag) {
      const span = document.createElement("span");
      span.className = "v3-best";
      span.textContent = tag;
      button.appendChild(span);
    }
    button.setAttribute("aria-pressed", pressed ? "true" : "false");
    button.onclick = onClick;
    return button;
  }

  function paintSwapFees() {
    const row = $("feeRow");
    row.textContent = "";
    $("feeChosen").textContent = "";
    if (!state.fees.length) return;
    row.appendChild(feeButton("Auto", state.feeAuto, () => {
      state.feeAuto = true;
      renderFees();
      scheduleQuote();
    }));
    state.fees.forEach((tier) => {
      const best = state.feeAuto && state.fee === tier.fee && state.quotedOut != null && !isWrap() ? "best" : "";
      row.appendChild(feeButton(tier.label, !state.feeAuto && state.fee === tier.fee, () => {
        state.feeAuto = false;
        state.fee = tier.fee;
        renderFees();
        scheduleQuote();
      }, best));
    });
    if (state.fee != null && !isWrap()) {
      $("feeChosen").textContent = (state.feeAuto ? "Auto · " : "Manual · ") + feeLabel(state.fee);
    }
  }

  function paintMintFees() {
    const row = $("mintFeeRow");
    row.textContent = "";
    state.fees.forEach((tier) => {
      const info = state.mintFeeInfo && state.mintFeeInfo[tier.fee];
      const tag = info ? (info.exists ? (info.liquidity > 0n ? "active" : "no liquidity") : "new") : "";
      row.appendChild(feeButton(tier.label, state.mintFee === tier.fee, () => {
        if (state.mintFee === tier.fee) return;
        state.mintFee = tier.fee;
        state.rangeStale = true;
        renderFees();
        scheduleMintPreview();
      }, tag));
    });
  }

  function isWrap() {
    if (!state.tokenIn || !state.tokenOut || !isSet(V3_CONFIG.WETH9)) return false;
    const weth = ethers.getAddress(V3_CONFIG.WETH9).toLowerCase();
    const inAddr = routeAddress(state.tokenIn);
    const outAddr = routeAddress(state.tokenOut);
    if (!inAddr || !outAddr) return false;
    const nativeIn = !!state.tokenIn.native;
    const nativeOut = !!state.tokenOut.native;
    return (nativeIn && outAddr.toLowerCase() === weth) || (nativeOut && inAddr.toLowerCase() === weth);
  }

  async function poolAt(tokenA, tokenB, fee) {
    if (!state.spacing[fee] || state.spacing[fee] <= 0) return null;
    const addr = await withTimeout(factory().getPool(tokenA, tokenB, fee), RPC_TIMEOUT_MS, "Pool lookup timed out.");
    if (!isSet(addr)) return null;
    const pool = new ethers.Contract(addr, POOL_ABI, state.rpc);
    const [slot0, liq] = await withTimeout(
      Promise.all([pool.slot0(), pool.liquidity()]),
      RPC_TIMEOUT_MS,
      "Pool state lookup timed out."
    );
    return { address: ethers.getAddress(addr), sqrtPrice: slot0[0], tick: Number(slot0[1]), liquidity: BigInt(liq) };
  }

  async function quoteWithPool(tokenIn, tokenOut, amountIn, fee) {
    if (!state.spacing[fee] || state.spacing[fee] <= 0) {
      throw new Error("This fee tier is not enabled on the factory.");
    }
    const pool = await poolAt(tokenIn, tokenOut, fee);
    if (!pool || pool.liquidity === 0n) {
      const error = new Error("No liquidity in the " + feeLabel(fee) + " pool for this pair yet.");
      error.code = "NO_POOL";
      throw error;
    }
    const quoter = new ethers.Contract(V3_CONFIG.QuoterV2, QUOTER_ABI, state.rpc);
    const result = await withTimeout(
      quoter.quoteExactInputSingle.staticCall(
        [tokenIn, tokenOut, amountIn, fee, 0]
      ),
      RPC_TIMEOUT_MS,
      "Quote timed out."
    );
    return { amountOut: result[0], pool, fee };
  }

  async function quoteExact(tokenIn, tokenOut, amountIn, fee) {
    return (await quoteWithPool(tokenIn, tokenOut, amountIn, fee)).amountOut;
  }

  // Quotes every enabled tier that has a pool with liquidity and keeps the largest output.
  async function bestQuote(tokenIn, tokenOut, amountIn) {
    const results = await Promise.all(state.fees.map((tier) => (
      quoteWithPool(tokenIn, tokenOut, amountIn, tier.fee).catch(() => null)
    )));
    let best = null;
    results.forEach((item) => {
      if (item && (!best || item.amountOut > best.amountOut)) best = item;
    });
    if (!best) {
      const error = new Error("No SoneVibe V3 pool with liquidity for this pair yet.");
      error.code = "NO_POOL";
      throw error;
    }
    return best;
  }

  // Price impact in parts per million: pool slot0 mid price (after the LP fee) versus the QuoterV2 output.
  function priceImpactPpm(tokenIn, tokenOut, amountIn, quote) {
    const sqrt = quote.pool ? quote.pool.sqrtPrice : 0n;
    if (!sqrt) return null;
    const inAfterFee = amountIn * (1000000n - BigInt(quote.fee)) / 1000000n;
    const zeroForOne = tokenIn.toLowerCase() < tokenOut.toLowerCase();
    const ideal = zeroForOne ? (inAfterFee * sqrt * sqrt) >> 192n : (inAfterFee << 192n) / (sqrt * sqrt);
    if (ideal === 0n) return null;
    if (quote.amountOut >= ideal) return 0n;
    return (ideal - quote.amountOut) * 1000000n / ideal;
  }

  function formatPpm(ppm) {
    if (ppm == null) return "—";
    if (ppm < 100n) return "< 0.01%";
    return (Number(ppm) / 10000).toFixed(2) + "%";
  }

  function renderRate() {
    const el = $("rateDisplay");
    const q = state.lastQuote;
    if (!q || q.amountOut === 0n || q.amountIn === 0n) {
      el.textContent = "—";
      return;
    }
    let flip = quotePriority(q.tokenIn) > quotePriority(q.tokenOut);
    if (state.rateFlip) flip = !flip;
    const base = flip ? { token: q.tokenOut, amount: q.amountOut } : { token: q.tokenIn, amount: q.amountIn };
    const other = flip ? { token: q.tokenIn, amount: q.amountIn } : { token: q.tokenOut, amount: q.amountOut };
    const rate = formatSig(
      other.amount * (10n ** BigInt(base.token.decimals)),
      base.amount * (10n ** BigInt(other.token.decimals)),
      6
    );
    el.textContent = "1 " + base.token.symbol + " = " + rate + " " + other.token.symbol + " ⇄";
  }

  function renderImpact() {
    const el = $("impactDisplay");
    const warn = $("impactWarn");
    const button = $("btnSwapAction");
    const ppm = state.impactPpm;
    const danger = ppm != null && ppm >= IMPACT_DANGER_PPM;
    const high = ppm != null && ppm >= IMPACT_WARN_PPM;
    el.textContent = formatPpm(ppm);
    el.className = ppm == null ? "" : (danger ? "v3-impact-bad" : (high ? "v3-impact-warn" : "v3-impact-ok"));
    button.classList.toggle("is-warning", high && !danger);
    button.classList.toggle("is-danger", danger);
    if (!high) {
      warn.hidden = true;
      warn.textContent = "";
      return;
    }
    warn.hidden = false;
    warn.className = "v3-alert " + (danger ? "bad" : "warn");
    warn.textContent = danger
      ? "Very high price impact (" + formatPpm(ppm) + "). This trade is large for the pool's liquidity and you would receive much less than the pool price. You will be asked to confirm."
      : "High price impact (" + formatPpm(ppm) + "). Consider a smaller amount.";
  }

  function renderRoute(quote) {
    const el = $("routeDisplay");
    el.textContent = "";
    if (!quote || !state.tokenIn || !state.tokenOut) {
      el.textContent = "—";
      return;
    }
    if (isWrap()) {
      el.textContent = state.tokenIn.native ? "Wrap BNB → WBNB (1:1, no fee)" : "Unwrap WBNB → BNB (1:1, no fee)";
      return;
    }
    el.appendChild(document.createTextNode(
      state.tokenIn.symbol + " → " + state.tokenOut.symbol + " · SoneVibe V3 " + feeLabel(quote.fee) + " · "
    ));
    const link = document.createElement("a");
    link.href = V3_CONFIG.explorer + "/address/" + quote.pool.address;
    link.target = "_blank";
    link.rel = "noopener";
    link.textContent = quote.pool.address.slice(0, 6) + "…" + quote.pool.address.slice(-4);
    link.title = "Pool " + quote.pool.address + " on BscScan";
    el.appendChild(link);
  }

  let quoteTimer = 0;
  function scheduleQuote() {
    clearTimeout(quoteTimer);
    quoteTimer = setTimeout(runQuote, 300);
  }

  function resetQuoteView() {
    state.quotedOut = null;
    state.lastQuote = null;
    state.swapPool = null;
    state.impactPpm = null;
    state.needsApproval = false;
    $("amountOut").value = "";
    $("minReceivedDisplay").textContent = "—";
    renderRate();
    renderImpact();
    renderRoute(null);
  }

  async function runQuote() {
    const seq = ++state.quoteSeq;
    resetQuoteView();
    if (!contractsReady() || !state.rpc || !state.tokenIn || !state.tokenOut || state.fee == null) {
      renderFees();
      syncButtons();
      return;
    }
    if (sameToken(state.tokenIn, state.tokenOut)) {
      setStatus("swapStatus", "Choose two different tokens.");
      renderFees();
      syncButtons();
      return;
    }
    const amountIn = parseAmount($("amountIn").value, state.tokenIn.decimals);
    if (amountIn == null) {
      setStatus("swapStatus", "Enter a valid amount.");
      syncButtons();
      return;
    }
    if (amountIn === 0n) {
      setStatus("swapStatus", "");
      renderFees();
      syncButtons();
      return;
    }
    try {
      const inAddr = routeAddress(state.tokenIn);
      const outAddr = routeAddress(state.tokenOut);
      let quote;
      if (isWrap()) quote = { amountOut: amountIn, pool: null, fee: null };
      else if (state.feeAuto) quote = await bestQuote(inAddr, outAddr, amountIn);
      else quote = await quoteWithPool(inAddr, outAddr, amountIn, state.fee);
      if (seq !== state.quoteSeq) return;
      const amountOut = quote.amountOut;
      if (isWrap()) {
        state.impactPpm = 0n;
      } else {
        state.fee = quote.fee;
        state.swapPool = quote.pool;
        state.impactPpm = priceImpactPpm(inAddr, outAddr, amountIn, quote);
      }
      state.quotedOut = amountOut;
      state.lastQuote = { amountIn, amountOut, tokenIn: state.tokenIn, tokenOut: state.tokenOut };
      $("amountOut").value = amountOut === 0n ? "0" : trimUnits(amountOut, state.tokenOut.decimals);
      const bps = readSlippageBps();
      const minimum = isWrap() ? amountOut : applySlippage(amountOut, bps);
      $("minReceivedDisplay").textContent = trimUnits(minimum, state.tokenOut.decimals) + " " + state.tokenOut.symbol;
      renderRate();
      renderImpact();
      renderRoute(quote);
      renderFees();
      state.needsApproval = false;
      if (state.user && !isWrap() && !state.tokenIn.native && amountOut > 0n) {
        try {
          const erc20 = new ethers.Contract(state.tokenIn.address, ERC20_ABI, state.rpc);
          const current = await erc20.allowance(state.user, V3_CONFIG.SwapRouter);
          if (seq !== state.quoteSeq) return;
          state.needsApproval = current < amountIn;
        } catch (error) {
          state.needsApproval = false;
        }
      }
      setStatus("swapStatus", amountOut === 0n ? "The quote is zero." : "");
    } catch (error) {
      if (seq !== state.quoteSeq) return;
      $("amountOut").value = "";
      renderFees();
      setStatus("swapStatus", explain(error));
    }
    syncButtons();
  }

  function slippageLabel() {
    const msg = $("slippageMsg");
    try {
      readSlippageBps();
      const raw = String($("slippageInput").value).trim() || String(V3_CONFIG.defaultSlippagePercent);
      $("slippageDisplay").textContent = raw + "%";
      $("slippageSmall").textContent = raw + "% slippage";
      $("slipDetail").textContent = raw + "%";
      if (msg) msg.textContent = "";
    } catch (error) {
      if (msg) msg.textContent = error.message;
    }
  }

  function syncButtons() {
    const swapBtn = $("btnSwapAction");
    const mintBtn = $("btnMint");
    if (!contractsReady()) {
      swapBtn.disabled = true;
      mintBtn.disabled = true;
      const label = state.verifyingContracts ? "Verifying contracts…" : "Contracts not ready";
      swapBtn.textContent = label;
      mintBtn.textContent = label;
      return;
    }
    if (!state.user) {
      swapBtn.disabled = false;
      mintBtn.disabled = false;
      swapBtn.textContent = "Connect wallet";
      mintBtn.textContent = "Connect wallet";
      return;
    }
    if (state.chainId !== V3_CONFIG.chainId) {
      swapBtn.disabled = false;
      mintBtn.disabled = false;
      swapBtn.textContent = "Switch to BNB Chain";
      mintBtn.textContent = "Switch to BNB Chain";
      return;
    }
    swapBtn.disabled = state.busy || state.quotedOut == null || state.quotedOut === 0n || state.fee == null;
    if (isWrap()) swapBtn.textContent = state.tokenIn.native ? "Wrap BNB" : "Unwrap WBNB";
    else if (state.needsApproval) swapBtn.textContent = "Approve exact amount";
    else if (state.impactPpm != null && state.impactPpm >= IMPACT_DANGER_PPM) swapBtn.textContent = "Swap anyway";
    else swapBtn.textContent = "Swap";
    mintBtn.disabled = state.busy || state.mintFee == null;
    mintBtn.textContent = state.mintIsNewPool ? "Create pool & add liquidity" : "Add liquidity";
  }

  async function askApproval(symbol, amountText, spender, extra) {
    $("approveToken").textContent = symbol;
    $("approveAmount").textContent = amountText;
    $("approveSpender").textContent = spender;
    $("approveExtra").textContent = extra || "";
    $("approveModal").classList.add("open");
    return new Promise((resolve) => { state.approveWait = resolve; });
  }

  function closeApproval(accepted) {
    $("approveModal").classList.remove("open");
    if (state.approveWait) {
      const resolve = state.approveWait;
      state.approveWait = null;
      resolve(accepted);
    }
  }

  async function ensureAllowance(token, amount, spender, statusId) {
    const status = statusId || "swapStatus";
    if (!token || token.native || amount === 0n) return true;
    if (!token.address || !allowedSpender(spender)) throw new Error("Unexpected spender.");
    await ensureChain();
    const reader = new ethers.Contract(token.address, ERC20_ABI, state.rpc);
    const current = await withTimeout(reader.allowance(state.user, spender), RPC_TIMEOUT_MS, "Allowance check timed out.");
    if (current >= amount) return true;
    const needsReset = current > 0n;
    const accepted = await askApproval(
      token.symbol,
      trimUnits(amount, token.decimals) + " " + token.symbol,
      ethers.getAddress(spender),
      needsReset
        ? "This token already has a smaller allowance. It will be set to 0, then to this exact amount."
        : "The wallet will ask you to approve this exact amount. It is not an unlimited approval."
    );
    if (!accepted) return false;
    await ensureChain();
    const erc20 = new ethers.Contract(token.address, ERC20_ABI, state.signer);
    if (needsReset) {
      setStatus(status, "Approving (reset to 0) — waiting for signature…");
      const resetTx = await erc20.approve(spender, 0);
      setStatus(status, "Approving (reset to 0) — pending…", resetTx.hash);
      await withTimeout(resetTx.wait(), TX_WAIT_TIMEOUT_MS, "Approval reset confirmation timed out. Check BscScan.");
    }
    setStatus(status, "Approving — waiting for signature…");
    const tx = await erc20.approve(spender, amount);
    setStatus(status, "Approving — pending…", tx.hash);
    await withTimeout(tx.wait(), TX_WAIT_TIMEOUT_MS, "Approval confirmation timed out. Check BscScan.");
    setStatus(status, "Approval confirmed.", tx.hash);
    return true;
  }

  async function onSwapClick() {
    if (state.busy) return;
    if (!contractsReady()) return;
    if (!state.user) { openWallet(); return; }
    if (state.chainId !== V3_CONFIG.chainId) {
      try { await switchToBnb(); } catch (error) { setStatus("swapStatus", "Failed: " + explain(error)); }
      return;
    }
    state.busy = true;
    syncButtons();
    try {
      await ensureChain();
      const amountIn = parseAmount($("amountIn").value, state.tokenIn.decimals);
      if (amountIn == null || amountIn === 0n) throw new Error("Enter an amount.");
      if (sameToken(state.tokenIn, state.tokenOut)) throw new Error("Choose two different tokens.");
      if (state.balances.in != null && amountIn > state.balances.in) throw new Error("Amount is larger than your balance.");
      const bps = readSlippageBps();
      if (isWrap()) {
        const weth = new ethers.Contract(V3_CONFIG.WETH9, WETH_ABI, state.signer);
        setStatus("swapStatus", "Waiting for signature…");
        const tx = state.tokenIn.native
          ? await weth.deposit({ value: amountIn })
          : await weth.withdraw(amountIn);
        setStatus("swapStatus", "Pending…", tx.hash);
        await withTimeout(tx.wait(), TX_WAIT_TIMEOUT_MS, "Transaction confirmation timed out. Check BscScan.");
        setStatus("swapStatus", "Confirmed.", tx.hash);
        await refreshBalances();
        scheduleQuote();
        return;
      }
      const inAddr = routeAddress(state.tokenIn);
      const outAddr = routeAddress(state.tokenOut);
      const fresh = await quoteExact(inAddr, outAddr, amountIn, state.fee);
      if (fresh === 0n) throw new Error("The quote is zero.");
      if (state.quotedOut != null && fresh < applySlippage(state.quotedOut, bps)) {
        state.quotedOut = fresh;
        $("amountOut").value = trimUnits(fresh, state.tokenOut.decimals);
        $("minReceivedDisplay").textContent = trimUnits(applySlippage(fresh, bps), state.tokenOut.decimals) + " " + state.tokenOut.symbol;
        setStatus("swapStatus", "The price moved. Review the new minimum, then submit again.");
        return;
      }
      state.quotedOut = fresh;
      const minimum = applySlippage(fresh, bps);
      $("minReceivedDisplay").textContent = trimUnits(minimum, state.tokenOut.decimals) + " " + state.tokenOut.symbol;
      if (state.impactPpm != null && state.impactPpm >= IMPACT_DANGER_PPM) {
        const proceed = window.confirm(
          "Price impact is " + formatPpm(state.impactPpm) + ". You will receive much less than the pool price. Continue anyway?"
        );
        if (!proceed) {
          setStatus("swapStatus", "Swap cancelled because of high price impact.");
          return;
        }
      }
      const allowed = await ensureAllowance(state.tokenIn, amountIn, V3_CONFIG.SwapRouter, "swapStatus");
      if (!allowed) {
        setStatus("swapStatus", "Approval cancelled.");
        return;
      }
      await ensureChain();
      const latest = await quoteExact(inAddr, outAddr, amountIn, state.fee);
      if (latest < minimum) {
        state.quotedOut = latest;
        $("amountOut").value = trimUnits(latest, state.tokenOut.decimals);
        $("minReceivedDisplay").textContent = trimUnits(applySlippage(latest, bps), state.tokenOut.decimals) + " " + state.tokenOut.symbol;
        setStatus("swapStatus", "The price moved. Review the new minimum, then submit again.");
        return;
      }
      const router = new ethers.Contract(V3_CONFIG.SwapRouter, ROUTER_ABI, state.signer);
      const dl = deadline();
      const nativeIn = !!state.tokenIn.native;
      const nativeOut = !!state.tokenOut.native;
      const value = nativeIn ? amountIn : 0n;
      // Official SwapRouter only has multicall(bytes[]). The deadline stays inside exactInputSingle.
      // Native output is delivered to the router, then unwrapped to the user.
      // Native input sends msg.value. refundETH returns any BNB the swap does not spend.
      const calls = [
        router.interface.encodeFunctionData("exactInputSingle", [[
          inAddr,
          nativeOut ? V3_CONFIG.WETH9 : outAddr,
          state.fee,
          nativeOut ? V3_CONFIG.SwapRouter : state.user,
          dl,
          amountIn,
          minimum,
          0
        ]])
      ];
      if (nativeOut) calls.push(router.interface.encodeFunctionData("unwrapWETH9", [minimum, state.user]));
      if (value > 0n) calls.push(router.interface.encodeFunctionData("refundETH", []));
      setStatus("swapStatus", "Waiting for signature…");
      const tx = calls.length === 1
        ? await router.exactInputSingle([
            inAddr, outAddr, state.fee, state.user, dl, amountIn, minimum, 0
          ])
        : await router.multicall(calls, { value });
      setStatus("swapStatus", "Pending…", tx.hash);
      await withTimeout(tx.wait(), TX_WAIT_TIMEOUT_MS, "Swap confirmation timed out. Check BscScan.");
      setStatus("swapStatus", "Confirmed.", tx.hash);
      $("amountIn").value = "";
      await refreshBalances();
      scheduleQuote();
    } catch (error) {
      setStatus("swapStatus", "Failed: " + explain(error));
    } finally {
      state.busy = false;
      syncButtons();
    }
  }

  let mintTimer = 0;
  function scheduleMintPreview() {
    clearTimeout(mintTimer);
    mintTimer = setTimeout(runMintPreview, 300);
  }

  function syncRangePresets() {
    document.querySelectorAll("#rangePresetRow [data-range]").forEach((btn) => {
      const mode = btn.getAttribute("data-range");
      btn.setAttribute("aria-pressed", state.rangePreset === mode ? "true" : "false");
    });
  }

  function mintPair() {
    return alignedPair(state.mintA, state.mintB);
  }

  function mintSpacing() {
    return state.mintFee != null ? state.spacing[state.mintFee] || null : null;
  }

  // Price used for the new-position math: live slot0, or the starting price for a new pool.
  function mintSqrtPrice(pair) {
    if (!pair) return null;
    if (state.mintPool && state.mintPool.sqrtPrice > 0n) return state.mintPool.sqrtPrice;
    if (!state.mintIsNewPool) return null;
    try {
      const sqrt = sqrtPriceFromHuman($("initPrice").value, pair.meta0.decimals, pair.meta1.decimals, state.mintInvert);
      if (sqrt < MIN_SQRT_RATIO || sqrt >= MAX_SQRT_RATIO) return null;
      return sqrt;
    } catch (error) {
      return null;
    }
  }

  function setFullRange() {
    const spacing = mintSpacing();
    if (!spacing) {
      state.range = null;
      return;
    }
    const bounds = usableTicks(spacing);
    state.range = { lower: bounds.min, upper: bounds.max };
  }

  function isFullRange() {
    const spacing = mintSpacing();
    if (!spacing || !state.range) return false;
    const bounds = usableTicks(spacing);
    return state.range.lower <= bounds.min && state.range.upper >= bounds.max;
  }

  function alignTick(tick, spacing, up) {
    const aligned = (up ? Math.ceil(tick / spacing) : Math.floor(tick / spacing)) * spacing;
    return aligned === 0 ? 0 : aligned;
  }

  function clampRange(lower, upper, spacing) {
    const bounds = usableTicks(spacing);
    let lo = Math.max(bounds.min, Math.min(lower, bounds.max - spacing));
    let hi = Math.min(bounds.max, Math.max(upper, bounds.min + spacing));
    if (hi <= lo) hi = lo + spacing;
    return { lower: lo, upper: hi };
  }

  // Presets are relative to the displayed price, so the inverted view mirrors them in tick space.
  function applyPresetTicks(mode) {
    const spacing = mintSpacing();
    if (!spacing) return false;
    if (mode === "full") {
      setFullRange();
      return true;
    }
    const sqrt = mintSqrtPrice(mintPair());
    if (!sqrt) return false;
    const center = tickFloat(sqrt);
    const pct = Number(mode) / 100;
    const down = Math.log(1 - pct) / Math.log(1.0001);
    const up = Math.log(1 + pct) / Math.log(1.0001);
    const lo = state.mintInvert ? center - up : center + down;
    const hi = state.mintInvert ? center - down : center + up;
    state.range = clampRange(alignTick(lo, spacing, false), alignTick(hi, spacing, true), spacing);
    return true;
  }

  function realignRange() {
    const spacing = mintSpacing();
    state.rangeStale = false;
    if (!spacing) {
      state.range = null;
      return;
    }
    if (state.rangePreset && state.rangePreset !== "full") {
      if (applyPresetTicks(state.rangePreset)) return;
      state.rangePreset = "full";
    }
    if (!state.range || state.rangePreset === "full") {
      state.rangePreset = "full";
      setFullRange();
      return;
    }
    state.range = clampRange(alignTick(state.range.lower, spacing, false), alignTick(state.range.upper, spacing, true), spacing);
  }

  function applyRangePreset(mode) {
    state.rangePreset = mode;
    syncRangePresets();
    if (!applyPresetTicks(mode)) {
      setStatus("mintStatus", mintPair()
        ? "Enter a starting price first to calculate a ±" + mode + "% range."
        : "Choose two different tokens first.");
      return;
    }
    setStatus("mintStatus", "");
    renderRange();
    relinkAmounts();
    scheduleMintPreview();
  }

  function fmtFloat(value) {
    if (value === Infinity) return "∞";
    if (!Number.isFinite(value) || value <= 0) return "0";
    if (value >= 1e15 || value < 1e-12) return value.toExponential(2);
    if (value >= 1000) return Math.round(value).toLocaleString("en-US");
    if (value >= 1) return String(Number(value.toPrecision(5)));
    return String(Number(value.toPrecision(4)));
  }

  function setPct(id, value) {
    const el = $(id);
    el.className = "v3-pct";
    if (value == null || Number.isNaN(value)) {
      el.textContent = "";
      return;
    }
    if (value === Infinity) {
      el.textContent = "+∞";
      el.classList.add("pos");
      return;
    }
    const rounded = Math.abs(value) < 0.005 ? 0 : value;
    el.textContent = (rounded > 0 ? "+" : "") + (Math.abs(rounded) >= 1000 ? Math.round(rounded).toLocaleString("en-US") : rounded.toFixed(2)) + "%";
    if (rounded < 0) el.classList.add("neg");
    if (rounded > 0) el.classList.add("pos");
  }

  // Shared range bar: values are display prices, positioned on a log scale.
  function renderRangeBar(el, view) {
    el.textContent = "";
    const make = (cls, text) => {
      const node = document.createElement("div");
      node.className = cls;
      if (text != null) node.textContent = text;
      el.appendChild(node);
      return node;
    };
    if (!view) {
      make("v3-rangebar-empty", "Select a pair and fee tier to see the range.");
      return;
    }
    make("v3-rangebar-track");
    const hasMin = Number.isFinite(view.min) && view.min > 0;
    const hasMax = Number.isFinite(view.max);
    const points = [view.cur, hasMin ? view.min : null, hasMax ? view.max : null]
      .filter((v) => v != null && Number.isFinite(v) && v > 0);
    if (!points.length) {
      make("v3-rangebar-fill full").style.cssText = "left:0;width:100%";
      return;
    }
    let lo = Math.log(Math.min.apply(null, points));
    let hi = Math.log(Math.max.apply(null, points));
    if (hi - lo < 1e-6) { lo -= 0.05; hi += 0.05; }
    const pad = (hi - lo) * 0.2;
    lo -= pad;
    hi += pad;
    const pos = (v) => Math.max(0, Math.min(100, (Math.log(v) - lo) / (hi - lo) * 100));
    const left = hasMin ? pos(view.min) : 0;
    const right = hasMax ? pos(view.max) : 100;
    const inRange = view.cur == null || ((!hasMin || view.cur >= view.min) && (!hasMax || view.cur <= view.max));
    const fill = make("v3-rangebar-fill" + (view.full ? " full" : (inRange ? "" : " out")));
    fill.style.left = left + "%";
    fill.style.width = Math.max(0.6, right - left) + "%";
    const label = (cls, text, at) => {
      const node = make(cls, text);
      node.style.left = at + "%";
      node.style.transform = at < 25 ? "translateX(0)" : (at > 75 ? "translateX(-100%)" : "translateX(-50%)");
    };
    if (hasMin) make("v3-rangebar-edge").style.left = left + "%";
    if (hasMax) make("v3-rangebar-edge").style.left = right + "%";
    label("v3-rangebar-label", "Min " + (hasMin ? fmtFloat(view.min) : "0"), hasMin ? left : 0);
    label("v3-rangebar-label", "Max " + (hasMax ? fmtFloat(view.max) : "∞"), hasMax ? right : 100);
    if (view.cur != null && Number.isFinite(view.cur) && view.cur > 0) {
      const at = pos(view.cur);
      make("v3-rangebar-dot").style.left = at + "%";
      label("v3-rangebar-label cur", "Current " + fmtFloat(view.cur), at);
    }
  }

  function rangeView(pair, ticks, spacing, invert, sqrtPrice) {
    const bounds = usableTicks(spacing);
    const d0 = pair.meta0.decimals;
    const d1 = pair.meta1.decimals;
    const lowAtMin = ticks.lower <= bounds.min;
    const upAtMax = ticks.upper >= bounds.max;
    // Display min comes from tickLower, or from tickUpper when the view is inverted.
    const minTick = invert ? ticks.upper : ticks.lower;
    const maxTick = invert ? ticks.lower : ticks.upper;
    const minIsZero = invert ? upAtMax : lowAtMin;
    const maxIsInf = invert ? lowAtMin : upAtMax;
    return {
      full: lowAtMin && upAtMax,
      minIsZero,
      maxIsInf,
      minText: minIsZero ? "0" : formatPriceInput(getSqrtRatioAtTick(minTick), d0, d1, invert),
      maxText: maxIsInf ? "∞" : formatPriceInput(getSqrtRatioAtTick(maxTick), d0, d1, invert),
      min: minIsZero ? 0 : priceFloat(getSqrtRatioAtTick(minTick), d0, d1, invert),
      max: maxIsInf ? Infinity : priceFloat(getSqrtRatioAtTick(maxTick), d0, d1, invert),
      cur: sqrtPrice ? priceFloat(sqrtPrice, d0, d1, invert) : null
    };
  }

  function renderRange(skipInputs) {
    const pair = mintPair();
    const spacing = mintSpacing();
    const bar = $("mintRangeBar");
    syncRangePresets();
    if (!pair || !spacing || !state.range) {
      if (!skipInputs) {
        $("priceMin").value = "";
        $("priceMax").value = "";
      }
      setPct("priceMinPct", null);
      setPct("priceMaxPct", null);
      renderRangeBar(bar, null);
      return;
    }
    const view = rangeView(pair, state.range, spacing, state.mintInvert, mintSqrtPrice(pair));
    if (!skipInputs) {
      $("priceMin").value = view.minText;
      $("priceMax").value = view.maxText;
    }
    setPct("priceMinPct", view.minIsZero ? -100 : (view.cur ? (view.min / view.cur - 1) * 100 : null));
    setPct("priceMaxPct", view.maxIsInf ? Infinity : (view.cur ? (view.max / view.cur - 1) * 100 : null));
    renderRangeBar(bar, view);
  }

  function commitPriceInput(which, final) {
    const pair = mintPair();
    const spacing = mintSpacing();
    if (!pair || !spacing) return;
    if (!state.range) setFullRange();
    const bounds = usableTicks(spacing);
    const input = $(which === "min" ? "priceMin" : "priceMax");
    const text = String(input.value).trim().replace(",", ".");
    if (!text) {
      if (final) renderRange();
      return;
    }
    const inv = state.mintInvert;
    const rawSide = (which === "min") !== inv ? "lower" : "upper";
    const next = { lower: state.range.lower, upper: state.range.upper };
    const extreme = (which === "min" && /^0+(\.0*)?$/.test(text)) || (which === "max" && /^(∞|inf(inity)?)$/i.test(text));
    if (extreme) {
      next[rawSide] = rawSide === "lower" ? bounds.min : bounds.max;
    } else {
      let sqrt;
      try {
        sqrt = sqrtPriceFromHuman(text, pair.meta0.decimals, pair.meta1.decimals, inv);
      } catch (error) {
        if (final) {
          setStatus("mintStatus", explain(error));
          renderRange();
        }
        return;
      }
      if (sqrt < MIN_SQRT_RATIO) sqrt = MIN_SQRT_RATIO;
      if (sqrt >= MAX_SQRT_RATIO) sqrt = MAX_SQRT_RATIO - 1n;
      const tick = getTickAtSqrtRatio(sqrt);
      next[rawSide] = rawSide === "lower"
        ? Math.max(bounds.min, alignTick(tick, spacing, false))
        : Math.min(bounds.max, alignTick(tick, spacing, true));
    }
    if (next.upper <= next.lower) {
      if (final) {
        setStatus("mintStatus", "Min price must be lower than max price.");
        renderRange();
      }
      return;
    }
    setStatus("mintStatus", "");
    state.range = next;
    state.rangePreset = isFullRange() ? "full" : null;
    renderRange(!final);
    relinkAmounts();
    scheduleMintPreview();
  }

  function stepPrice(which, dir) {
    const spacing = mintSpacing();
    if (!spacing || !mintPair()) return;
    if (!state.range) setFullRange();
    const inv = state.mintInvert;
    const rawSide = (which === "min") !== inv ? "lower" : "upper";
    const next = { lower: state.range.lower, upper: state.range.upper };
    next[rawSide] += (inv ? -dir : dir) * spacing;
    const bounds = usableTicks(spacing);
    if (next.lower < bounds.min || next.upper > bounds.max || next.upper <= next.lower) return;
    state.range = next;
    state.rangePreset = isFullRange() ? "full" : null;
    renderRange();
    relinkAmounts();
    scheduleMintPreview();
  }

  function setDepositNeeds(needA, needB) {
    state.mintNeeds = { A: needA, B: needB };
    [["A", needA], ["B", needB]].forEach(([side, need]) => {
      const box = $("depBox" + side);
      const input = $("mintAmount" + side);
      box.classList.toggle("v3-disabled", !need);
      input.disabled = !need;
      if (!need) input.value = "";
      box.querySelectorAll("[data-fill]").forEach((chip) => { chip.disabled = !need; });
    });
  }

  // Keeps the two deposit inputs linked to the price and range. The edited side stays fixed;
  // the other side is rounded up so the edited side limits the liquidity.
  function relinkAmounts() {
    const pair = mintPair();
    const note = $("mintSideNote");
    const sqrt = pair ? mintSqrtPrice(pair) : null;
    if (!pair || !state.range || !sqrt) {
      setDepositNeeds(true, true);
      note.textContent = pair && state.mintIsNewPool && !sqrt
        ? "Enter a starting price to link the two deposit amounts."
        : "";
      return;
    }
    const sqrtA = getSqrtRatioAtTick(state.range.lower);
    const sqrtB = getSqrtRatioAtTick(state.range.upper);
    const need0 = sqrt < sqrtB;
    const need1 = sqrt > sqrtA;
    const aIs0 = pair.meta0 === state.mintA;
    const needA = aIs0 ? need0 : need1;
    const needB = aIs0 ? need1 : need0;
    setDepositNeeds(needA, needB);
    if (!needA || !needB) {
      const only = needA ? state.mintA : state.mintB;
      const skip = needA ? state.mintB : state.mintA;
      state.mintIndependent = needA ? "A" : "B";
      note.textContent = "Single-sided deposit: the current price is outside your range, so only "
        + only.symbol + " is needed. The position starts converting to " + skip.symbol
        + " only if the price moves into your range. It earns no fees while out of range.";
      return;
    }
    note.textContent = "";
    const indep = state.mintIndependent === "B" ? "B" : "A";
    const dep = indep === "A" ? "B" : "A";
    const indepToken = indep === "A" ? state.mintA : state.mintB;
    const depToken = indep === "A" ? state.mintB : state.mintA;
    const depInput = $("mintAmount" + dep);
    const amount = parseAmount($("mintAmount" + indep).value, indepToken.decimals);
    if (amount == null) return;
    if (amount === 0n) {
      depInput.value = "";
      return;
    }
    const indepIs0 = (indep === "A") === aIs0;
    let other;
    if (indepIs0) {
      const liquidity = getLiquidityForAmount0(sqrt, sqrtB, amount);
      other = amount1ForLiquidityUp(sqrtA, sqrt, liquidity);
    } else {
      const liquidity = getLiquidityForAmount1(sqrtA, sqrt, amount);
      other = amount0ForLiquidityUp(sqrt, sqrtB, liquidity);
    }
    other = ceilSig(other, 10);
    depInput.value = other === 0n ? "0" : trimUnits(other, depToken.decimals);
  }

  function fillMint(side, pct) {
    const token = side === "A" ? state.mintA : state.mintB;
    const balance = side === "A" ? state.balances.mintA : state.balances.mintB;
    if (!token || balance == null) {
      setStatus("mintStatus", state.user ? "Balance not loaded yet." : "Connect a wallet to use your balance.");
      return;
    }
    let amount = balance * BigInt(pct) / 100n;
    if (token.native && pct === 100) amount = balance > GAS_RESERVE_WEI ? balance - GAS_RESERVE_WEI : 0n;
    $("mintAmount" + side).value = amount === 0n ? "0" : trimUnits(amount, token.decimals);
    state.mintIndependent = side;
    relinkAmounts();
    scheduleMintPreview();
  }

  function toggleMintDirection() {
    const pair = mintPair();
    if (!pair) return;
    let initSqrt = null;
    if (state.mintIsNewPool) {
      try {
        initSqrt = sqrtPriceFromHuman($("initPrice").value, pair.meta0.decimals, pair.meta1.decimals, state.mintInvert);
      } catch (error) {
        initSqrt = null;
      }
    }
    state.mintInvert = !state.mintInvert;
    if (initSqrt) $("initPrice").value = formatPriceInput(initSqrt, pair.meta0.decimals, pair.meta1.decimals, state.mintInvert);
    if (state.rangePreset && state.rangePreset !== "full") applyPresetTicks(state.rangePreset);
    updatePriceLabels();
    renderPoolInfo();
    renderRange();
    relinkAmounts();
    scheduleMintPreview();
  }

  function renderPoolInfo() {
    const el = $("mintPoolInfo");
    const pair = mintPair();
    el.textContent = "";
    if (!pair) {
      el.textContent = "Select two different tokens to check the pool price.";
      return;
    }
    if (state.mintFee == null) {
      el.textContent = "No enabled fee tier.";
      return;
    }
    const inv = state.mintInvert;
    const base = inv ? pair.meta1 : pair.meta0;
    const quote = inv ? pair.meta0 : pair.meta1;
    if (state.mintPool) {
      el.appendChild(document.createTextNode(
        "Current price: 1 " + base.symbol + " = "
        + formatPrice(state.mintPool.sqrtPrice, pair.meta0.decimals, pair.meta1.decimals, inv) + " " + quote.symbol
        + (state.mintPool.liquidity === 0n ? " · no active liquidity" : "") + " · "
      ));
      const link = document.createElement("a");
      link.href = V3_CONFIG.explorer + "/address/" + state.mintPool.address;
      link.target = "_blank";
      link.rel = "noopener";
      link.textContent = feeLabel(state.mintFee) + " pool on BscScan";
      el.appendChild(link);
      return;
    }
    el.textContent = "No " + feeLabel(state.mintFee) + " pool exists yet for " + pair.meta0.symbol + " / " + pair.meta1.symbol
      + ". Set a starting price below. The pool is created, initialized and funded in one transaction.";
  }

  async function scanMintTiers(pair, seq) {
    const infos = await Promise.all(state.fees.map((tier) => (
      poolAt(pair.token0, pair.token1, tier.fee)
        .then((pool) => ({ fee: tier.fee, pool }))
        .catch(() => ({ fee: tier.fee, pool: null }))
    )));
    if (seq !== state.mintSeq) return false;
    const map = {};
    let best = null;
    infos.forEach((info) => {
      const exists = !!(info.pool && info.pool.sqrtPrice > 0n);
      map[info.fee] = { exists, liquidity: info.pool ? info.pool.liquidity : 0n };
      if (exists && (best == null || map[info.fee].liquidity > map[best].liquidity)) best = info.fee;
    });
    state.mintFeeInfo = map;
    if (best != null) state.mintFee = best;
    return true;
  }

  async function refreshMintPool() {
    const pair = mintPair();
    if (!pair || state.mintFee == null) throw new Error("Choose two different tokens.");
    const existing = await poolAt(pair.token0, pair.token1, state.mintFee);
    const hasInit = !!(existing && existing.sqrtPrice > 0n);
    state.mintPool = hasInit ? existing : null;
    state.mintIsNewPool = !hasInit;
    return existing;
  }

  function describeMint() {
    if (!contractsReady() || !state.rpc || state.mintFee == null) return null;
    const pair = mintPair();
    if (!pair) throw new Error("Choose two different tokens.");
    const spacing = mintSpacing();
    if (!spacing) throw new Error("This fee tier is not enabled on the factory.");
    if (!state.range) throw new Error("Set a price range.");
    const sqrtPrice = mintSqrtPrice(pair);
    if (!sqrtPrice) {
      throw new Error(state.mintIsNewPool ? "Enter a starting price for the new pool." : "The pool price could not be read.");
    }
    const ticks = { tickLower: state.range.lower, tickUpper: state.range.upper };
    if (ticks.tickLower % spacing !== 0 || ticks.tickUpper % spacing !== 0 || ticks.tickUpper <= ticks.tickLower) {
      throw new Error("The price range does not match the fee tier tick spacing.");
    }
    const amountA = state.mintNeeds.A ? parseAmount($("mintAmountA").value, state.mintA.decimals) : 0n;
    const amountB = state.mintNeeds.B ? parseAmount($("mintAmountB").value, state.mintB.decimals) : 0n;
    if (amountA == null || amountB == null) throw new Error("Enter valid amounts.");
    const amounts = pair.amountSide(amountA, amountB);
    const sqrtA = getSqrtRatioAtTick(ticks.tickLower);
    const sqrtB = getSqrtRatioAtTick(ticks.tickUpper);
    const liquidity = liquidityForAmounts(sqrtPrice, sqrtA, sqrtB, amounts.amount0, amounts.amount1);
    const [used0, used1] = liquidity === 0n
      ? [0n, 0n]
      : amountsForLiquidity(sqrtPrice, sqrtA, sqrtB, liquidity);
    const bps = readSlippageBps();
    return {
      pair, ticks,
      pool: { sqrtPrice, tick: getTickAtSqrtRatio(sqrtPrice) },
      isNewPool: state.mintIsNewPool,
      amounts, amountA, amountB, liquidity,
      min0: applySlippage(used0, bps),
      min1: applySlippage(used1, bps),
      used0, used1
    };
  }

  function clearMintDetails() {
    $("rangePreview").textContent = "—";
    $("tickPreview").textContent = "—";
    $("mintMinPreview").textContent = "—";
  }

  async function runMintPreview() {
    const seq = ++state.mintSeq;
    updatePriceLabels();
    if (!contractsReady()) {
      clearMintDetails();
      return;
    }
    const pair = mintPair();
    const initBox = $("initPriceBox");
    if (!pair || !state.rpc || state.mintFee == null) {
      state.mintPool = null;
      state.mintIsNewPool = false;
      state.mintFeeInfo = null;
      state.mintPairKey = null;
      initBox.hidden = true;
      renderPoolInfo();
      renderRange();
      relinkAmounts();
      paintMintFees();
      clearMintDetails();
      syncButtons();
      return;
    }
    const key = pair.token0 + pair.token1;
    if (state.mintPairKey !== key) {
      if (!(await scanMintTiers(pair, seq))) return;
      state.mintPairKey = key;
      state.range = null;
      if (!state.rangePreset) state.rangePreset = "full";
      paintMintFees();
    }
    try {
      await refreshMintPool();
    } catch (error) {
      if (seq !== state.mintSeq) return;
      $("mintPoolInfo").textContent = "Could not check pool status: " + explain(error);
      return;
    }
    if (seq !== state.mintSeq) return;
    initBox.hidden = !state.mintIsNewPool;
    if (!state.range || state.rangeStale) realignRange();
    renderPoolInfo();
    const active = document.activeElement;
    renderRange(active === $("priceMin") || active === $("priceMax"));
    relinkAmounts();
    syncButtons();

    try {
      const plan = describeMint();
      if (!plan) return;
      const view = rangeView(pair, state.range, mintSpacing(), state.mintInvert, plan.pool.sqrtPrice);
      const unit = priceUnit(pair.meta0, pair.meta1, state.mintInvert);
      $("rangePreview").textContent = view.full
        ? "Full range (0 – ∞)"
        : fmtFloat(view.min) + " – " + fmtFloat(view.max) + " " + unit;
      const inside = plan.pool.tick >= plan.ticks.tickLower && plan.pool.tick < plan.ticks.tickUpper;
      $("tickPreview").textContent = plan.ticks.tickLower + " to " + plan.ticks.tickUpper
        + " (" + (inside ? "price inside range" : "price outside range") + ")";
      $("mintMinPreview").textContent = fmtAmount(plan.min0, pair.meta0.decimals, 8) + " " + pair.meta0.symbol
        + " + " + fmtAmount(plan.min1, pair.meta1.decimals, 8) + " " + pair.meta1.symbol;
      const short = [];
      if (state.user) {
        if (state.balances.mintA != null && plan.amountA > state.balances.mintA) short.push(state.mintA.symbol);
        if (state.balances.mintB != null && plan.amountB > state.balances.mintB) short.push(state.mintB.symbol);
      }
      if (short.length) setStatus("mintStatus", "Insufficient " + short.join(" and ") + " balance.");
      else if (plan.liquidity === 0n && (plan.amounts.amount0 > 0n || plan.amounts.amount1 > 0n)) {
        setStatus("mintStatus", "Those amounts do not add liquidity at this price.");
      } else setStatus("mintStatus", "");
    } catch (error) {
      clearMintDetails();
      if ($("mintAmountA").value || $("mintAmountB").value || $("initPrice").value) {
        setStatus("mintStatus", explain(error));
      }
    }
  }

  async function onMintClick() {
    if (state.busy) return;
    if (!contractsReady()) return;
    if (!state.user) { openWallet(); return; }
    if (state.chainId !== V3_CONFIG.chainId) {
      try { await switchToBnb(); } catch (error) { setStatus("mintStatus", explain(error)); }
      return;
    }
    state.busy = true;
    syncButtons();
    try {
      await ensureChain();
      await refreshMintPool();
      const plan = describeMint();
      if (!plan || plan.liquidity === 0n) throw new Error("Those amounts do not add liquidity at the current price.");
      if (state.balances.mintA != null && plan.amountA > state.balances.mintA) throw new Error("Amount is larger than your " + state.mintA.symbol + " balance.");
      if (state.balances.mintB != null && plan.amountB > state.balances.mintB) throw new Error("Amount is larger than your " + state.mintB.symbol + " balance.");
      const fee = state.mintFee;
      const amountFor = (token) => (token === plan.pair.meta0 ? plan.amounts.amount0 : plan.amounts.amount1);
      const nativeValue = (state.mintA.native ? amountFor(state.mintA) : 0n) + (state.mintB.native ? amountFor(state.mintB) : 0n);
      const first = state.mintA.native ? null : state.mintA;
      const second = state.mintB.native ? null : state.mintB;
      if (first) {
        const ok = await ensureAllowance(first, amountFor(first), V3_CONFIG.NonfungiblePositionManager, "mintStatus");
        if (!ok) { setStatus("mintStatus", "Approval cancelled."); return; }
      }
      if (second) {
        const ok = await ensureAllowance(second, amountFor(second), V3_CONFIG.NonfungiblePositionManager, "mintStatus");
        if (!ok) { setStatus("mintStatus", "Approval cancelled."); return; }
      }
      await refreshMintPool();
      const again = describeMint();
      if (!again || state.mintFee !== fee || again.used0 < plan.min0 || again.used1 < plan.min1) {
        setStatus("mintStatus", "The price moved. Review the new minimum, then submit again.");
        await runMintPreview();
        return;
      }
      const npm = new ethers.Contract(V3_CONFIG.NonfungiblePositionManager, NPM_ABI, state.signer);
      const mintArgs = [
        plan.pair.token0,
        plan.pair.token1,
        fee,
        plan.ticks.tickLower,
        plan.ticks.tickUpper,
        plan.amounts.amount0,
        plan.amounts.amount1,
        plan.min0,
        plan.min1,
        state.user,
        deadline()
      ];
      // The manager only wraps the BNB it uses. refundETH sends the rest back to the caller.
      await ensureChain();
      const calls = [];
      if (again.isNewPool) {
        calls.push(npm.interface.encodeFunctionData("createAndInitializePoolIfNecessary", [
          plan.pair.token0,
          plan.pair.token1,
          fee,
          again.pool.sqrtPrice
        ]));
      }
      calls.push(npm.interface.encodeFunctionData("mint", [mintArgs]));
      if (nativeValue > 0n) calls.push(npm.interface.encodeFunctionData("refundETH", []));
      setStatus("mintStatus", "Waiting for signature…");
      const tx = calls.length > 1
        ? await npm.multicall(calls, nativeValue > 0n ? { value: nativeValue } : {})
        : await npm.mint(mintArgs);
      setStatus("mintStatus", "Pending…", tx.hash);
      await withTimeout(tx.wait(), TX_WAIT_TIMEOUT_MS, "Mint confirmation timed out. Check BscScan.");
      setStatus("mintStatus", "Confirmed.", tx.hash);
      await refreshBalances();
      state.mintPairKey = null;
      await runMintPreview();
      if (state.tab === "positions") loadPositions();
    } catch (error) {
      setStatus("mintStatus", "Failed: " + explain(error));
    } finally {
      state.busy = false;
      syncButtons();
    }
  }

  async function tokenMeta(address) {
    const key = address.toLowerCase();
    const known = state.tokens.find((token) => !token.native && token.address && token.address.toLowerCase() === key);
    if (known) return known;
    if (!state.metaCache) state.metaCache = {};
    if (state.metaCache[key]) return state.metaCache[key];
    const contract = new ethers.Contract(address, ERC20_ABI, state.rpc);
    let symbol = "TOKEN";
    try { symbol = await contract.symbol(); } catch (error) { symbol = "TOKEN"; }
    let rawDecimals = null;
    try { rawDecimals = await contract.decimals(); } catch (error) { rawDecimals = null; }
    const decimals = decimalsFromChain(rawDecimals);
    if (decimals == null) {
      throw new Error("Token " + ethers.getAddress(address) + " was refused. Decimals must be a whole number from 0 to 36.");
    }
    const meta = {
      native: false,
      address: ethers.getAddress(address),
      symbol: String(symbol),
      decimals: decimals,
      logoURI: "icons/token.svg"
    };
    state.metaCache[key] = meta;
    return meta;
  }

  async function loadPositions() {
    const list = $("positionList");
    const seq = state.posSeq = (state.posSeq || 0) + 1;
    setStatus("positionStatus", "");
    if (!contractsReady()) {
      list.textContent = state.verifyingContracts ? "Verifying contracts on BNB Chain…" : "Contracts not ready.";
      return;
    }
    const owner = state.watch || state.user;
    if (!owner) {
      list.textContent = "Not connected. Connect a wallet, or view any address read-only above.";
      return;
    }
    if (!state.rpc) {
      list.textContent = "Public RPC unavailable.";
      return;
    }
    list.textContent = "Reading positions from BNB Chain…";
    try {
      const npm = new ethers.Contract(V3_CONFIG.NonfungiblePositionManager, NPM_ABI, state.rpc);
      const total = BigInt(await withTimeout(npm.balanceOf(owner), RPC_TIMEOUT_MS, "Timed out reading positions."));
      if (seq !== state.posSeq) return;
      if (total === 0n) {
        state.positions = [];
        list.textContent = state.watch && !sameAddress(state.watch, state.user)
          ? "No SoneVibe V3 positions for this address."
          : "No liquidity positions in this wallet.";
        return;
      }
      const cap = total > 50n ? 50n : total;
      const indexes = [];
      for (let i = 0n; i < cap; i++) indexes.push(i);
      const ids = await Promise.all(indexes.map((i) => (
        withTimeout(npm.tokenOfOwnerByIndex(owner, i), RPC_TIMEOUT_MS, "Timed out reading position list.")
      )));
      const rows = await Promise.all(ids.map((id) => (
        readPosition(npm, id, owner).catch((error) => ({ tokenId: BigInt(id), refused: explain(error) }))
      )));
      if (seq !== state.posSeq) return;
      state.positions = rows;
      state.positionsOwner = owner;
      renderPositions(total > cap);
    } catch (error) {
      if (seq !== state.posSeq) return;
      state.positions = [];
      list.textContent = "";
      setStatus("positionStatus", "Failed: " + explain(error));
    }
  }

  function sameAddress(a, b) {
    return !!(a && b && a.toLowerCase() === b.toLowerCase());
  }

  async function readPosition(npm, tokenId, owner) {
    const pos = await npm.positions(tokenId);
    const [meta0, meta1] = await Promise.all([tokenMeta(pos.token0), tokenMeta(pos.token1)]);
    const fee = Number(pos.fee);
    const [pool, fees] = await Promise.all([
      poolAt(pos.token0, pos.token1, fee).catch(() => null),
      npm.collect.staticCall([tokenId, owner, MAX_UINT128, MAX_UINT128], { from: owner })
        .then((r) => [r[0], r[1]])
        .catch(() => null)
    ]);
    const tickLower = Number(pos.tickLower);
    const tickUpper = Number(pos.tickUpper);
    const liquidity = BigInt(pos.liquidity);
    const current = pool ? pool.tick : null;
    let amounts = null;
    if (pool && pool.sqrtPrice > 0n) {
      amounts = liquidity === 0n
        ? [0n, 0n]
        : amountsForLiquidity(pool.sqrtPrice, getSqrtRatioAtTick(tickLower), getSqrtRatioAtTick(tickUpper), liquidity);
    }
    return {
      tokenId: BigInt(tokenId),
      meta0, meta1, fee,
      tickLower, tickUpper,
      liquidity,
      poolAddress: pool ? pool.address : null,
      sqrtPrice: pool ? pool.sqrtPrice : null,
      currentTick: current,
      inRange: current == null ? null : current >= tickLower && current < tickUpper,
      amounts,
      fees
    };
  }

  function renderPositions(truncated) {
    const list = $("positionList");
    list.textContent = "";
    if (state.watch && !sameAddress(state.watch, state.user)) {
      const note = document.createElement("p");
      note.className = "v3-note";
      note.textContent = "Read-only view of " + state.watch + ". Actions are only available for your connected wallet.";
      list.appendChild(note);
    }
    if (truncated) {
      const note = document.createElement("p");
      note.className = "v3-note";
      note.textContent = "Showing the first 50 positions for this address.";
      list.appendChild(note);
    }
    state.positions.forEach((position) => list.appendChild(positionCard(position)));
  }

  function feeLabel(fee) {
    const found = FEE_CANDIDATES.find((tier) => tier.fee === fee);
    return found ? found.label : (fee / 10000) + "%";
  }

  function pairAmounts(position, a0, a1) {
    return fmtAmount(a0, position.meta0.decimals, 6) + " " + position.meta0.symbol
      + " + " + fmtAmount(a1, position.meta1.decimals, 6) + " " + position.meta1.symbol;
  }

  function positionInvert(position) {
    if (!state.posInvert) state.posInvert = {};
    const key = position.tokenId.toString();
    if (state.posInvert[key] == null) state.posInvert[key] = defaultInvert(position.meta0, position.meta1);
    return state.posInvert[key];
  }

  function removeAmounts(position, pct) {
    if (!position.amounts || position.liquidity === 0n) return null;
    const liquidity = pct === 100 ? position.liquidity : position.liquidity * BigInt(pct) / 100n;
    if (liquidity === 0n) return null;
    const [out0, out1] = amountsForLiquidity(
      position.sqrtPrice, getSqrtRatioAtTick(position.tickLower), getSqrtRatioAtTick(position.tickUpper), liquidity
    );
    return { liquidity, out0, out1 };
  }

  function positionCard(position) {
    const card = document.createElement("article");
    card.className = "glass-panel v3-pcard";
    if (position.refused) {
      card.textContent = "#" + position.tokenId.toString() + ": " + position.refused;
      return card;
    }
    const m0 = position.meta0;
    const m1 = position.meta1;
    const spacing = state.spacing[position.fee] || ({ 500: 10, 3000: 60, 10000: 200 })[position.fee] || 1;
    const bounds = usableTicks(spacing);
    const isFull = position.tickLower <= bounds.min && position.tickUpper >= bounds.max;
    const closed = position.liquidity === 0n;
    const invert = positionInvert(position);
    const view = rangeView(
      { meta0: m0, meta1: m1 },
      { lower: position.tickLower, upper: position.tickUpper },
      spacing, invert, position.sqrtPrice
    );
    const unit = priceUnit(m0, m1, invert);
    const hasWeth = isWethAddress(m0.address) || isWethAddress(m1.address);
    const own = sameAddress(state.positionsOwner, state.user);
    const feesZero = !!(position.fees && position.fees[0] === 0n && position.fees[1] === 0n);
    const badges = [];
    if (closed) badges.push('<span class="v3-badge muted">Closed</span>');
    else if (position.inRange != null) {
      badges.push(position.inRange
        ? '<span class="v3-badge ok">● In range</span>'
        : '<span class="v3-badge bad">● Out of range</span>');
    }
    if (isFull) badges.push('<span class="v3-badge full">Full range</span>');
    const feeText = position.fees ? pairAmounts(position, position.fees[0], position.fees[1]) : "—";
    const amountText = position.amounts ? pairAmounts(position, position.amounts[0], position.amounts[1]) : "—";
    const nftUrl = V3_CONFIG.explorer + "/nft/" + V3_CONFIG.NonfungiblePositionManager + "/" + position.tokenId.toString();
    card.innerHTML = ""
      + '<div class="v3-pos-head"><div class="v3-pcard-title">' + esc(m0.symbol) + " / " + esc(m1.symbol)
      + ' <span class="v3-badge">' + esc(feeLabel(position.fee)) + '</span>'
      + ' <span class="v3-badge muted">#' + esc(position.tokenId.toString()) + "</span></div>"
      + '<div class="v3-badges">' + badges.join("") + "</div></div>"
      + '<div class="v3-rangebar" data-bar aria-hidden="true"></div>'
      + '<div class="v3-split"><span class="v3-note" style="margin:0">Prices in ' + esc(unit) + '</span>'
      + '<button type="button" class="v3-mini" data-invert aria-label="Invert price direction">⇄ Invert</button></div>'
      + '<div class="v3-pstats">'
      + '<div class="v3-pstat"><span>Min price</span><strong>' + esc(view.minIsZero ? "0" : fmtFloat(view.min)) + "</strong></div>"
      + '<div class="v3-pstat"><span>Current price</span><strong>' + esc(view.cur != null ? fmtFloat(view.cur) : "—") + "</strong></div>"
      + '<div class="v3-pstat"><span>Max price</span><strong>' + esc(view.maxIsInf ? "∞" : fmtFloat(view.max)) + "</strong></div>"
      + "</div>"
      + '<div class="detail-row"><span>Liquidity</span><span>' + esc(amountText) + "</span></div>"
      + '<div class="detail-row"><span>Uncollected fees</span><span>' + esc(feeText) + "</span></div>"
      + '<div class="detail-row"><span>Liquidity units</span><span class="mono">' + esc(position.liquidity.toString()) + "</span></div>"
      + '<div class="v3-links">'
      + (position.poolAddress
        ? '<a href="' + esc(V3_CONFIG.explorer + "/address/" + position.poolAddress) + '" target="_blank" rel="noopener">Pool on BscScan ↗</a>'
        : "")
      + '<a href="' + esc(nftUrl) + '" target="_blank" rel="noopener">NFT #' + esc(position.tokenId.toString()) + " on BscScan ↗</a></div>"
      + '<div class="v3-actions">'
      + (closed ? "" : '<button type="button" class="btn-ghost" data-act="add">Add liquidity</button>')
      + (closed ? "" : '<button type="button" class="btn-ghost" data-act="remove">Remove liquidity</button>')
      + '<button type="button" class="btn-primary" data-act="collect" data-sign>Collect fees</button>'
      + (closed && feesZero ? '<button type="button" class="btn-ghost" data-act="burn" data-sign>Burn empty NFT</button>' : "")
      + "</div>"
      + '<div class="v3-subform" data-form="add">'
      + "<label>Amount " + esc(m0.symbol) + '</label><input data-field="add0" inputmode="decimal" autocomplete="off" placeholder="0">'
      + "<label>Amount " + esc(m1.symbol) + '</label><input data-field="add1" inputmode="decimal" autocomplete="off" placeholder="0">'
      + (hasWeth
        ? '<label class="v3-check"><input type="checkbox" data-field="useBnb" checked> Pay '
          + esc(isWethAddress(m0.address) ? m0.symbol : m1.symbol) + " as BNB. Unused BNB is refunded.</label>"
        : "")
      + '<button type="button" class="btn-primary-pro" data-act="confirm-add" data-sign>Add</button>'
      + "</div>"
      + '<div class="v3-subform" data-form="remove">'
      + "<label>Percent to remove</label>"
      + '<div class="v3-fees">'
      + [25, 50, 75, 100].map((p) => '<button type="button" class="btn-ghost" data-pct="' + p + '" aria-pressed="' + (p === 100) + '">' + p + "%</button>").join("")
      + '<input class="v3-pct-input" data-field="pct" inputmode="numeric" autocomplete="off" value="100" aria-label="Percent to remove"></div>'
      + '<label class="v3-check"><input type="checkbox" data-field="collectOut" checked> Collect tokens and fees to my wallet in the same transaction</label>'
      + (hasWeth ? '<label class="v3-check"><input type="checkbox" data-field="asBnb" checked> Receive WBNB as native BNB</label>' : "")
      + '<label class="v3-check"><input type="checkbox" data-field="burn"> Burn the empty NFT (only at 100% with collect)</label>'
      + '<div class="v3-preview" data-preview>—</div>'
      + '<button type="button" class="btn-primary-pro" data-act="confirm-remove" data-sign>Remove</button>'
      + '<p class="v3-note">Minimum amounts use your slippage setting (' + esc(slippageLabel()) + "). Deadline: 20 minutes.</p>"
      + "</div>";
    renderRangeBar(card.querySelector("[data-bar]"), view);
    card.querySelector("[data-invert]").onclick = () => {
      state.posInvert[position.tokenId.toString()] = !invert;
      card.replaceWith(positionCard(position));
    };
    const signOk = canSign() && own && !state.busy;
    card.querySelectorAll("[data-act]").forEach((button) => {
      if (button.hasAttribute("data-sign")) {
        button.disabled = !signOk;
        if (!signOk) button.title = own ? "Connect a wallet on BNB Chain to sign." : "Read-only view.";
      }
      button.onclick = () => onPositionAction(position, button.getAttribute("data-act"), card);
    });
    const pctInput = card.querySelector("[data-field=pct]");
    const collectBox = card.querySelector("[data-field=collectOut]");
    const burnBox = card.querySelector("[data-field=burn]");
    const bnbBox = card.querySelector("[data-field=asBnb]");
    const updatePreview = () => {
      const raw = String(pctInput.value).trim();
      const pct = /^\d+$/.test(raw) ? Number(raw) : NaN;
      card.querySelectorAll("[data-pct]").forEach((b) => b.setAttribute("aria-pressed", String(Number(b.getAttribute("data-pct")) === pct)));
      const burnAllowed = pct === 100 && collectBox.checked;
      burnBox.disabled = !burnAllowed;
      if (!burnAllowed) burnBox.checked = false;
      if (bnbBox) bnbBox.disabled = !collectBox.checked;
      const preview = card.querySelector("[data-preview]");
      if (!(pct >= 1 && pct <= 100)) {
        preview.textContent = "Enter a whole percent from 1 to 100.";
        return;
      }
      const out = removeAmounts(position, pct);
      if (!out) {
        preview.textContent = "Nothing to remove at this percent.";
        return;
      }
      const bps = readSlippageBps();
      const sym = (meta) => (bnbBox && bnbBox.checked && collectBox.checked && isWethAddress(meta.address) ? "BNB" : meta.symbol);
      const fmt = (a0, a1) => fmtAmount(a0, m0.decimals, 6) + " " + sym(m0) + " + " + fmtAmount(a1, m1.decimals, 6) + " " + sym(m1);
      preview.textContent = "You receive ≈ " + fmt(out.out0, out.out1)
        + (collectOut(collectBox) && position.fees ? " plus fees " + fmt(position.fees[0], position.fees[1]) : "")
        + ". Minimum: " + fmt(applySlippage(out.out0, bps), applySlippage(out.out1, bps)) + "."
        + (collectBox.checked ? "" : " Tokens stay on the position until you collect.");
    };
    const collectOut = (box) => box.checked;
    card.querySelectorAll("[data-pct]").forEach((button) => {
      button.onclick = () => {
        pctInput.value = button.getAttribute("data-pct");
        updatePreview();
      };
    });
    pctInput.oninput = updatePreview;
    collectBox.onchange = updatePreview;
    burnBox.onchange = updatePreview;
    if (bnbBox) bnbBox.onchange = updatePreview;
    updatePreview();
    return card;
  }

  async function onPositionAction(position, action, card) {
    if (action === "add" || action === "remove") {
      const form = card.querySelector('[data-form="' + action + '"]');
      const other = card.querySelector('[data-form="' + (action === "add" ? "remove" : "add") + '"]');
      other.classList.remove("open");
      form.classList.toggle("open");
      return;
    }
    if (!canSign() || !sameAddress(state.positionsOwner, state.user)) {
      setStatus("positionStatus", "Connect the owner wallet on BNB Chain to manage this position.");
      return;
    }
    if (state.busy) return;
    state.busy = true;
    try {
      await ensureChain();
      if (action === "collect") await collectPosition(position);
      if (action === "burn") await burnPosition(position);
      if (action === "confirm-add") await increasePosition(position, card);
      if (action === "confirm-remove") await decreasePosition(position, card);
      await loadPositions();
    } catch (error) {
      setStatus("positionStatus", "Failed: " + explain(error));
    } finally {
      state.busy = false;
      syncButtons();
    }
  }

  async function increasePosition(position, card) {
    const amount0 = parseAmount(card.querySelector("[data-field=add0]").value, position.meta0.decimals);
    const amount1 = parseAmount(card.querySelector("[data-field=add1]").value, position.meta1.decimals);
    if (amount0 == null || amount1 == null) throw new Error("Enter valid amounts.");
    if (amount0 === 0n && amount1 === 0n) throw new Error("Enter an amount.");
    const sqrtPrice = await freshSqrtPrice(position);
    const sqrtA = getSqrtRatioAtTick(position.tickLower);
    const sqrtB = getSqrtRatioAtTick(position.tickUpper);
    const liquidity = liquidityForAmounts(sqrtPrice, sqrtA, sqrtB, amount0, amount1);
    if (liquidity === 0n) throw new Error("Those amounts do not add liquidity at the current price.");
    const [before0, before1] = amountsForLiquidity(sqrtPrice, sqrtA, sqrtB, liquidity);
    const bps = readSlippageBps();
    const min0 = applySlippage(before0, bps);
    const min1 = applySlippage(before1, bps);
    const useBnb = !!(card.querySelector("[data-field=useBnb]") && card.querySelector("[data-field=useBnb]").checked);
    const nativeValue = useBnb
      ? (isWethAddress(position.meta0.address) ? amount0 : 0n) + (isWethAddress(position.meta1.address) ? amount1 : 0n)
      : 0n;
    if (!(useBnb && isWethAddress(position.meta0.address))) {
      const ok0 = await ensureAllowance(position.meta0, amount0, V3_CONFIG.NonfungiblePositionManager, "positionStatus");
      if (!ok0) throw new Error("Approval cancelled.");
    }
    if (!(useBnb && isWethAddress(position.meta1.address))) {
      const ok1 = await ensureAllowance(position.meta1, amount1, V3_CONFIG.NonfungiblePositionManager, "positionStatus");
      if (!ok1) throw new Error("Approval cancelled.");
    }
    await ensureChain();
    const sqrtNow = await freshSqrtPrice(position);
    const liquidityNow = liquidityForAmounts(sqrtNow, sqrtA, sqrtB, amount0, amount1);
    if (liquidityNow === 0n) throw new Error("Those amounts do not add liquidity at the current price.");
    const [used0, used1] = amountsForLiquidity(sqrtNow, sqrtA, sqrtB, liquidityNow);
    if (used0 < min0 || used1 < min1) throw new Error("The price moved. Review the amounts, then submit again.");
    const npm = new ethers.Contract(V3_CONFIG.NonfungiblePositionManager, NPM_ABI, state.signer);
    const increaseArgs = [position.tokenId, amount0, amount1, min0, min1, deadline()];
    setStatus("positionStatus", "Waiting for signature…");
    const tx = nativeValue > 0n
      ? await npm.multicall([
          npm.interface.encodeFunctionData("increaseLiquidity", [increaseArgs]),
          npm.interface.encodeFunctionData("refundETH", [])
        ], { value: nativeValue })
      : await npm.increaseLiquidity(increaseArgs);
    setStatus("positionStatus", "Pending…", tx.hash);
    await withTimeout(tx.wait(), TX_WAIT_TIMEOUT_MS, "Add liquidity confirmation timed out. Check BscScan.");
    setStatus("positionStatus", "Confirmed.", tx.hash);
    await refreshBalances();
  }

  async function decreasePosition(position, card) {
    const raw = String(card.querySelector("[data-field=pct]").value).trim();
    if (!/^\d+$/.test(raw)) throw new Error("Enter a whole percent from 1 to 100.");
    const pct = Number(raw);
    if (pct < 1 || pct > 100) throw new Error("Enter a whole percent from 1 to 100.");
    if (position.liquidity === 0n) throw new Error("This position has no liquidity.");
    const collectOut = card.querySelector("[data-field=collectOut]").checked;
    const bnbBox = card.querySelector("[data-field=asBnb]");
    const asBnb = collectOut && !!(bnbBox && bnbBox.checked);
    const burn = collectOut && pct === 100 && card.querySelector("[data-field=burn]").checked;
    if (burn && !window.confirm("Burn NFT #" + position.tokenId.toString() + " after removing all liquidity and collecting? This cannot be undone.")) {
      throw new Error("Cancelled.");
    }
    const liquidity = pct === 100 ? position.liquidity : position.liquidity * BigInt(pct) / 100n;
    if (liquidity === 0n) throw new Error("That percent is too small to remove.");
    await ensureChain();
    const sqrtPrice = await freshSqrtPrice(position);
    const sqrtA = getSqrtRatioAtTick(position.tickLower);
    const sqrtB = getSqrtRatioAtTick(position.tickUpper);
    const [out0, out1] = amountsForLiquidity(sqrtPrice, sqrtA, sqrtB, liquidity);
    const bps = readSlippageBps();
    const min0 = applySlippage(out0, bps);
    const min1 = applySlippage(out1, bps);
    const npm = new ethers.Contract(V3_CONFIG.NonfungiblePositionManager, NPM_ABI, state.signer);
    const decreaseCall = npm.interface.encodeFunctionData("decreaseLiquidity", [[
      position.tokenId, liquidity, min0, min1, deadline()
    ]]);
    setStatus("positionStatus", "Waiting for signature…");
    let tx;
    if (!collectOut) {
      tx = await npm.decreaseLiquidity([position.tokenId, liquidity, min0, min1, deadline()]);
    } else {
      const calls = [decreaseCall];
      const weth0 = isWethAddress(position.meta0.address);
      const weth1 = isWethAddress(position.meta1.address);
      if (asBnb && (weth0 || weth1)) {
        // Collect to the manager (address 0), then unwrap WBNB and sweep the other token with minimums.
        calls.push(npm.interface.encodeFunctionData("collect", [[position.tokenId, ethers.ZeroAddress, MAX_UINT128, MAX_UINT128]]));
        calls.push(npm.interface.encodeFunctionData("unwrapWETH9", [weth0 ? min0 : min1, state.user]));
        calls.push(npm.interface.encodeFunctionData("sweepToken", [weth0 ? position.meta1.address : position.meta0.address, weth0 ? min1 : min0, state.user]));
      } else {
        calls.push(npm.interface.encodeFunctionData("collect", [[position.tokenId, state.user, MAX_UINT128, MAX_UINT128]]));
      }
      if (burn) calls.push(npm.interface.encodeFunctionData("burn", [position.tokenId]));
      tx = await npm.multicall(calls);
    }
    setStatus("positionStatus", "Pending…", tx.hash);
    await withTimeout(tx.wait(), TX_WAIT_TIMEOUT_MS, "Remove liquidity confirmation timed out. Check BscScan.");
    setStatus("positionStatus", collectOut
      ? (burn ? "Confirmed. Tokens sent to your wallet and the NFT was burned." : "Confirmed. Tokens sent to your wallet.")
      : "Confirmed. Collect to receive the tokens.", tx.hash);
    await refreshBalances();
  }

  async function burnPosition(position) {
    if (position.liquidity !== 0n) throw new Error("Remove all liquidity before burning.");
    if (position.fees && (position.fees[0] > 0n || position.fees[1] > 0n)) throw new Error("Collect the remaining tokens before burning.");
    if (!window.confirm("Burn empty NFT #" + position.tokenId.toString() + "? This cannot be undone.")) throw new Error("Cancelled.");
    await ensureChain();
    const npm = new ethers.Contract(V3_CONFIG.NonfungiblePositionManager, NPM_ABI, state.signer);
    setStatus("positionStatus", "Waiting for signature…");
    const tx = await npm.burn(position.tokenId);
    setStatus("positionStatus", "Pending…", tx.hash);
    await withTimeout(tx.wait(), TX_WAIT_TIMEOUT_MS, "Burn confirmation timed out. Check BscScan.");
    setStatus("positionStatus", "Confirmed. The NFT was burned.", tx.hash);
  }

  async function freshSqrtPrice(position) {
    const pool = await poolAt(position.meta0.address, position.meta1.address, position.fee);
    if (!pool) throw new Error("The pool price could not be read.");
    return pool.sqrtPrice;
  }

  async function collectPosition(position) {
    if (position.fees && position.fees[0] === 0n && position.fees[1] === 0n) {
      throw new Error("There are no fees to collect.");
    }
    await ensureChain();
    const npm = new ethers.Contract(V3_CONFIG.NonfungiblePositionManager, NPM_ABI, state.signer);
    const weth0 = isWethAddress(position.meta0.address);
    const weth1 = isWethAddress(position.meta1.address);
    let tx;
    setStatus("positionStatus", "Waiting for signature…");
    if (weth0 || weth1) {
      const wethMin = position.fees ? (weth0 ? position.fees[0] : position.fees[1]) : 0n;
      const other = weth0 ? position.meta1.address : position.meta0.address;
      // address(0) tells the manager to keep the tokens, so unwrap and sweep can pay the user.
      tx = await npm.multicall([
        npm.interface.encodeFunctionData("collect", [[position.tokenId, ethers.ZeroAddress, MAX_UINT128, MAX_UINT128]]),
        npm.interface.encodeFunctionData("unwrapWETH9", [wethMin, state.user]),
        npm.interface.encodeFunctionData("sweepToken", [other, 0, state.user])
      ]);
    } else {
      tx = await npm.collect([position.tokenId, state.user, MAX_UINT128, MAX_UINT128]);
    }
    setStatus("positionStatus", "Pending…", tx.hash);
    await withTimeout(tx.wait(), TX_WAIT_TIMEOUT_MS, "Collect confirmation timed out. Check BscScan.");
    setStatus("positionStatus", (weth0 || weth1) ? "Confirmed. WBNB was paid out as BNB." : "Confirmed.", tx.hash);
    await refreshBalances();
  }

  function showTab(name) {
    state.tab = name;
    const panels = { swap: "panelSwap", positions: "panelPositions", mint: "panelNew" };
    const tabs = { swap: "tabSwap", positions: "tabPositions", mint: "tabNew" };
    Object.keys(panels).forEach((key) => {
      $(panels[key]).hidden = key !== name;
      $(tabs[key]).setAttribute("aria-selected", key === name ? "true" : "false");
    });
    $("panelPositions").classList.toggle("wide", name === "positions");
    if (name === "positions") loadPositions();
    if (name === "mint") scheduleMintPreview();
  }

  function fillFraction(numer, denom) {
    if (state.balances.in == null || !state.tokenIn) {
      setStatus("swapStatus", state.user ? "Balance not loaded yet." : "Connect a wallet to use your balance.");
      return;
    }
    let amount = state.balances.in * BigInt(numer) / BigInt(denom);
    if (state.tokenIn.native && numer === denom) {
      amount = state.balances.in > GAS_RESERVE_WEI ? state.balances.in - GAS_RESERVE_WEI : 0n;
    }
    $("amountIn").value = amount === 0n ? "0" : trimUnits(amount, state.tokenIn.decimals);
    scheduleQuote();
  }

  function setWatch() {
    const text = String($("watchAddress").value).trim();
    const note = $("watchNote");
    if (!text) {
      state.watch = null;
      note.textContent = "Showing positions for the connected wallet.";
      loadPositions();
      return;
    }
    if (!ethers.isAddress(text)) {
      note.textContent = "That is not a valid address.";
      return;
    }
    state.watch = ethers.getAddress(text);
    note.textContent = "Read-only view. Nothing can be signed for this address.";
    loadPositions();
  }

  function renderVerifiedStat() {
    const value = $("statVerified");
    const sub = $("statVerifiedSub");
    if (state.contractsVerified) {
      value.textContent = ADDRESS_KEYS.length + " / " + ADDRESS_KEYS.length + " verified";
      sub.textContent = "Bytecode + factory owner checked on load";
    } else if (state.verifyingContracts) {
      value.textContent = "Checking…";
      sub.textContent = "Reading BNB Chain";
    } else {
      value.textContent = "Not verified";
      sub.textContent = state.verifyError || "Contracts not ready";
    }
  }

  // Live reference price from the USDT/WBNB pool (slot0 only, nothing invented).
  async function loadOverview() {
    const value = $("statPrice");
    const sub = $("statPriceSub");
    if (!contractsReady() || !state.rpc) return;
    try {
      const usdt = state.tokens.find((t) => t.address && t.address.toLowerCase() === REFERENCE_PAIR.tokenA.toLowerCase())
        || await tokenMeta(REFERENCE_PAIR.tokenA);
      const wbnb = await tokenMeta(REFERENCE_PAIR.tokenB);
      const pair = alignedPair(usdt, wbnb);
      const pool = await poolAt(pair.token0, pair.token1, REFERENCE_PAIR.fee);
      if (!pool || pool.sqrtPrice === 0n) {
        value.textContent = "—";
        sub.textContent = "Reference pool not initialized";
        return;
      }
      state.overviewPool = pool;
      const invert = defaultInvert(pair.meta0, pair.meta1);
      value.textContent = formatPrice(pool.sqrtPrice, pair.meta0.decimals, pair.meta1.decimals, invert);
      sub.textContent = "";
      sub.appendChild(document.createTextNode(priceUnit(pair.meta0, pair.meta1, invert) + " · " + feeLabel(REFERENCE_PAIR.fee) + " pool · "));
      const link = document.createElement("a");
      link.href = V3_CONFIG.explorer + "/address/" + pool.address;
      link.target = "_blank";
      link.rel = "noopener";
      link.textContent = "BscScan ↗";
      sub.appendChild(link);
    } catch (error) {
      value.textContent = "—";
      sub.textContent = "Could not read the reference pool";
    }
  }

  function bind() {
    $("btnConnect").onclick = (event) => {
      event.stopPropagation();
      if (state.user) $("accountDropdown").classList.toggle("show");
      else openWallet();
    };
    $("btnCopyAddress").onclick = async () => {
      if (!state.user) return;
      try {
        await navigator.clipboard.writeText(state.user);
        $("btnCopyAddress").textContent = "Copied";
      } catch (error) {
        setStatus("swapStatus", "Could not copy the address.");
      }
    };
    $("btnViewExplorer").onclick = () => {
      if (!state.user) return;
      window.open(V3_CONFIG.explorer + "/address/" + state.user, "_blank", "noopener");
    };
    $("btnDisconnect").onclick = async () => {
      sessionStorage.removeItem(KIND_KEY);
      if (window.SessionManager) window.SessionManager.clear();
      try { if (state.eth && state.eth.disconnect) await state.eth.disconnect(); } catch (error) {}
      window.location.reload();
    };
    $("closeWallet").onclick = () => $("walletModal").classList.remove("open");
    $("closeToken").onclick = () => $("tokenModal").classList.remove("open");
    $("closeApprove").onclick = () => closeApproval(false);
    $("approveCancel").onclick = () => closeApproval(false);
    $("approveConfirm").onclick = () => closeApproval(true);
    $("btnSwitchChain").onclick = async () => {
      try { await switchToBnb(); } catch (error) { setStatus("swapStatus", explain(error)); }
    };
    $("tabSwap").onclick = () => showTab("swap");
    $("tabPositions").onclick = () => showTab("positions");
    $("tabNew").onclick = () => showTab("mint");
    $("tokenInBtn").onclick = () => openTokenModal("in");
    $("tokenOutBtn").onclick = () => openTokenModal("out");
    $("mintTokenABtn").onclick = () => openTokenModal("mintA");
    $("mintTokenBBtn").onclick = () => openTokenModal("mintB");
    $("btnSwitchTokens").onclick = () => {
      const next = state.tokenIn;
      state.tokenIn = state.tokenOut || NATIVE;
      state.tokenOut = next;
      const amount = $("amountOut").value;
      $("amountIn").value = amount && amount !== "—" ? amount : "";
      renderTokenButtons();
      refreshBalances();
      scheduleQuote();
    };
    $("amountIn").addEventListener("input", scheduleQuote);
    $("btnHalf").onclick = () => fillFraction(1, 2);
    $("btnMax").onclick = () => fillFraction(1, 1);
    $("btnSwapAction").onclick = onSwapClick;
    $("btnMint").onclick = onMintClick;
    $("btnRefreshPositions").onclick = () => loadPositions();
    ["priceMin", "priceMax"].forEach((id) => {
      const which = id === "priceMin" ? "min" : "max";
      $(id).addEventListener("input", () => commitPriceInput(which, false));
      $(id).addEventListener("change", () => commitPriceInput(which, true));
    });
    document.querySelectorAll(".v3-step").forEach((button) => {
      button.onclick = () => stepPrice(button.getAttribute("data-step"), Number(button.getAttribute("data-dir")));
    });
    document.querySelectorAll("[data-fill]").forEach((chip) => {
      chip.onclick = () => fillMint(chip.getAttribute("data-fill"), Number(chip.getAttribute("data-pct")));
    });
    ["A", "B"].forEach((side) => {
      $("mintAmount" + side).addEventListener("input", () => {
        state.mintIndependent = side;
        relinkAmounts();
        scheduleMintPreview();
      });
    });
    $("initPrice").addEventListener("input", () => {
      if (state.rangePreset && state.rangePreset !== "full") applyPresetTicks(state.rangePreset);
      renderRange();
      relinkAmounts();
      scheduleMintPreview();
    });
    $("mintInvertBtn").onclick = toggleMintDirection;
    $("rateDisplay").onclick = () => {
      state.rateFlip = !state.rateFlip;
      renderRate();
    };
    $("btnWatch").onclick = setWatch;
    $("watchAddress").addEventListener("keydown", (event) => {
      if (event.key === "Enter") setWatch();
    });
    document.querySelectorAll("#rangePresetRow [data-range]").forEach((button) => {
      button.onclick = () => applyRangePreset(button.getAttribute("data-range"));
    });
    $("slippageInput").addEventListener("input", () => {
      slippageLabel();
      scheduleQuote();
      scheduleMintPreview();
    });
    document.querySelectorAll("[data-slip]").forEach((button) => {
      button.onclick = () => {
        $("slippageInput").value = button.getAttribute("data-slip");
        slippageLabel();
        scheduleQuote();
        scheduleMintPreview();
      };
    });
    $("tokenSearch").addEventListener("input", () => renderTokenChoices($("tokenSearch").value));
    document.addEventListener("click", (event) => {
      if (!event.target.closest("#btnConnect") && !event.target.closest("#accountDropdown")) {
        $("accountDropdown").classList.remove("show");
      }
      if (event.target.classList && event.target.classList.contains("modal-overlay")) {
        if (event.target.id === "approveModal") closeApproval(false);
        else event.target.classList.remove("open");
      }
    });
    document.addEventListener("keydown", (event) => {
      if (event.key !== "Escape") return;
      closeApproval(false);
      $("walletModal").classList.remove("open");
      $("tokenModal").classList.remove("open");
    });
    window.addEventListener("eip6963:announceProvider", listener6963);
    window.dispatchEvent(new Event("eip6963:requestProvider"));
  }

  async function boot() {
    if (typeof ethers === "undefined") {
      $("deployBanner").hidden = false;
      $("connStatus").textContent = "Ethers library did not load";
      return;
    }
    const mathErrors = checkTickMath();
    state.mathOk = mathErrors.length === 0;
    if (!state.mathOk) {
      $("deployBanner").hidden = false;
      $("deployBanner").textContent = "Price math failed a local check. Actions are off.";
      console.error(mathErrors);
    }
    bind();
    slippageLabel();
    renderWallet();
    renderBanners();
    // No TVL, volume or APR figures: this page shows only values read from the chain.
    state.verifyingContracts = true;
    renderVerifiedStat();
    try {
      await connectRpc();
    } catch (error) {
      setStatus("swapStatus", "Public RPC unavailable.");
    }
    await verifyContracts();
    renderVerifiedStat();
    renderBanners();
    await loadTokenList();
    await loadFees();
    syncButtons();
    loadOverview();
    scheduleQuote();
    scheduleMintPreview();
    await restoreWallet();
    renderBanners();
    syncButtons();
  }

  const api = {
    checkTickMath: checkTickMath,
    getSqrtRatioAtTick: getSqrtRatioAtTick,
    getTickAtSqrtRatio: getTickAtSqrtRatio,
    sqrtPriceFromHuman: sqrtPriceFromHuman,
    roundTicks: roundTicks,
    V3_CONFIG: V3_CONFIG
  };
  if (typeof window !== "undefined") window.V3_PAGE = api;
  else globalThis.V3_PAGE = api;

  if (typeof document !== "undefined" && document.getElementById) {
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
    else boot();
  }
})();
