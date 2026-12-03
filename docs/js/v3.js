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
    "function sweepToken(address token, uint256 amountMinimum, address recipient) payable"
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
    quotedOut: null,
    needsApproval: false,
    quoteSeq: 0,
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

  function sqrtPriceFromHuman(text, decimals0, decimals1) {
    const parsed = parsePositiveDecimal(text);
    if (!parsed) throw new Error("Enter a price greater than 0.");
    const exp = decimals1 - decimals0;
    let num = parsed.num;
    let den = parsed.den;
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

  function formatHumanPrice(tick, decimals0, decimals1) {
    const sqrt = getSqrtRatioAtTick(tick);
    const exp = decimals0 - decimals1;
    let num = sqrt * sqrt;
    let den = 1n << 192n;
    if (exp >= 0) num *= 10n ** BigInt(exp);
    else den *= 10n ** BigInt(-exp);
    return formatRatio(num, den, 8);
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
    if (state.picking === "mintA") state.mintA = token;
    if (state.picking === "mintB") state.mintB = token;
    $("tokenModal").classList.remove("open");
    renderTokenButtons();
    refreshBalances();
    scheduleQuote();
    scheduleMintPreview();
  }

  function updatePriceLabels() {
    const pair = alignedPair(state.mintA, state.mintB);
    const label = pair
      ? pair.meta1.symbol + " per 1 " + pair.meta0.symbol
      : "token1 per 1 token0";
    $("priceMinLabel").textContent = "Min price (" + label + ")";
    $("priceMaxLabel").textContent = "Max price (" + label + ")";
    if ($("initPriceLabel")) $("initPriceLabel").textContent = "Starting price (" + label + ")";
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
    if (!state.fees.some((tier) => tier.fee === state.fee)) {
      const preferred = state.fees.find((tier) => tier.fee === 3000) || state.fees[0];
      state.fee = preferred ? preferred.fee : null;
    }
    renderFees();
    $("feeHint").textContent = state.fees.length
      ? "Enabled tiers come from factory.feeAmountTickSpacing. The 0.25% tier is listed only when that call returns a tick spacing."
      : "The factory did not report an enabled fee tier.";
  }

  function renderFees() {
    paintFeeRow("feeRow");
    paintFeeRow("mintFeeRow");
  }

  function paintFeeRow(id) {
    const row = $(id);
    row.textContent = "";
    if (!state.fees.length) return;
    state.fees.forEach((tier) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "btn-ghost";
      button.textContent = tier.label;
      button.setAttribute("aria-pressed", state.fee === tier.fee ? "true" : "false");
      button.onclick = () => {
        state.fee = tier.fee;
        renderFees();
        scheduleQuote();
        scheduleMintPreview();
      };
      row.appendChild(button);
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

  async function quoteExact(tokenIn, tokenOut, amountIn, fee) {
    if (!state.spacing[fee] || state.spacing[fee] <= 0) {
      throw new Error("This fee tier is not enabled on the factory.");
    }
    const pool = await poolAt(tokenIn, tokenOut, fee);
    if (!pool || pool.liquidity === 0n) {
      const error = new Error("No liquidity yet.");
      error.code = "NO_POOL";
      throw error;
    }
    const quoter = new ethers.Contract(V3_CONFIG.QuoterV2, QUOTER_ABI, state.rpc);
    const result = await withTimeout(
      quoter.quoteExactInputSingle.staticCall(
        [tokenIn, tokenOut, amountIn, fee, 0],
        { gasLimit: 1000000 }
      ),
      RPC_TIMEOUT_MS,
      "Quote timed out."
    );
    return result[0];
  }

  let quoteTimer = 0;
  function scheduleQuote() {
    clearTimeout(quoteTimer);
    quoteTimer = setTimeout(runQuote, 300);
  }

  async function runQuote() {
    const seq = ++state.quoteSeq;
    state.quotedOut = null;
    state.needsApproval = false;
    $("amountOut").value = "";
    $("rateDisplay").textContent = "—";
    $("minReceivedDisplay").textContent = "—";
    if (!contractsReady() || !state.rpc || !state.tokenIn || !state.tokenOut || state.fee == null) {
      syncButtons();
      return;
    }
    if (sameToken(state.tokenIn, state.tokenOut)) {
      setStatus("swapStatus", "Choose two different tokens.");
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
      syncButtons();
      return;
    }
    try {
      let amountOut;
      if (isWrap()) amountOut = amountIn;
      else {
        const inAddr = routeAddress(state.tokenIn);
        const outAddr = routeAddress(state.tokenOut);
        amountOut = await quoteExact(inAddr, outAddr, amountIn, state.fee);
      }
      if (seq !== state.quoteSeq) return;
      state.quotedOut = amountOut;
      $("amountOut").value = amountOut === 0n ? "0" : trimUnits(amountOut, state.tokenOut.decimals);
      const bps = readSlippageBps();
      const minimum = isWrap() ? amountOut : applySlippage(amountOut, bps);
      $("minReceivedDisplay").textContent = trimUnits(minimum, state.tokenOut.decimals) + " " + state.tokenOut.symbol;
      const rate = formatRatio(
        amountOut * (10n ** BigInt(state.tokenIn.decimals)),
        amountIn * (10n ** BigInt(state.tokenOut.decimals)),
        8
      );
      $("rateDisplay").textContent = "1 " + state.tokenIn.symbol + " = " + rate + " " + state.tokenOut.symbol;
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
    else swapBtn.textContent = "Swap";
    mintBtn.disabled = state.busy || state.fee == null;
    mintBtn.textContent = state.mintIsNewPool ? "Create pool & mint position" : "Mint position";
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

  function formatSqrtPriceHuman(sqrtPrice, decimals0, decimals1) {
    const exp = decimals0 - decimals1;
    let num = sqrtPrice * sqrtPrice;
    let den = 1n << 192n;
    if (exp >= 0) num *= 10n ** BigInt(exp);
    else den *= 10n ** BigInt(-exp);
    return formatRatio(num, den, 8);
  }

  function formatCleanNumber(n) {
    if (!Number.isFinite(n) || n <= 0) return "";
    if (n >= 1000) return n.toFixed(2).replace(/\.?0+$/, "");
    if (n >= 1) return n.toFixed(6).replace(/\.?0+$/, "");
    return n.toPrecision(6).replace(/\.?0+$/, "");
  }

  async function applyRangePreset(mode) {
    state.rangePreset = mode;
    if (mode === "full") {
      state.fullRange = true;
      $("priceMin").value = "0";
      $("priceMax").value = "∞";
      syncRangePresets();
      scheduleMintPreview();
      return;
    }
    state.fullRange = false;
    syncRangePresets();
    const pair = alignedPair(state.mintA, state.mintB);
    if (!pair) {
      setStatus("mintStatus", "Choose two different tokens first.");
      return;
    }
    let centerText = null;
    if (state.mintPool && state.mintPool.sqrtPrice > 0n) {
      centerText = formatSqrtPriceHuman(state.mintPool.sqrtPrice, pair.meta0.decimals, pair.meta1.decimals);
    } else if ($("initPrice") && $("initPrice").value.trim()) {
      centerText = $("initPrice").value.trim().replace(",", ".");
    }
    const center = centerText ? Number(centerText) : NaN;
    if (!Number.isFinite(center) || center <= 0) {
      setStatus("mintStatus", "Enter a starting price first to calculate a ±" + mode + "% range.");
      return;
    }
    const pct = Number(mode) / 100;
    $("priceMin").value = formatCleanNumber(center * (1 - pct));
    $("priceMax").value = formatCleanNumber(center * (1 + pct));
    setStatus("mintStatus", "");
    scheduleMintPreview();
  }

  async function describeMint() {
    if (!contractsReady() || !state.rpc || state.fee == null) return null;
    const pair = alignedPair(state.mintA, state.mintB);
    if (!pair) throw new Error("Choose two different tokens.");
    const spacing = state.spacing[state.fee];
    if (!spacing || spacing <= 0) throw new Error("This fee tier is not enabled on the factory.");
    const existing = await poolAt(pair.token0, pair.token1, state.fee);
    const hasInit = !!(existing && existing.sqrtPrice > 0n);
    state.mintPool = hasInit ? existing : null;
    state.mintIsNewPool = !hasInit;
    let pool;
    if (hasInit) {
      pool = existing;
    } else {
      const initText = $("initPrice") ? $("initPrice").value : "";
      const initSqrt = sqrtPriceFromHuman(initText, pair.meta0.decimals, pair.meta1.decimals);
      if (initSqrt < MIN_SQRT_RATIO || initSqrt >= MAX_SQRT_RATIO) {
        throw new Error("Starting price is outside the supported range.");
      }
      pool = {
        address: existing ? existing.address : null,
        sqrtPrice: initSqrt,
        tick: getTickAtSqrtRatio(initSqrt),
        liquidity: 0n
      };
    }
    let ticks;
    if (state.fullRange) {
      const bounds = usableTicks(spacing);
      ticks = { tickLower: bounds.min, tickUpper: bounds.max };
    } else {
      ticks = roundTicks($("priceMin").value, $("priceMax").value, spacing, pair.meta0.decimals, pair.meta1.decimals);
    }
    const amountA = parseAmount($("mintAmountA").value, state.mintA.decimals);
    const amountB = parseAmount($("mintAmountB").value, state.mintB.decimals);
    if (amountA == null || amountB == null) throw new Error("Enter valid amounts.");
    const amounts = pair.amountSide(amountA, amountB);
    const sqrtA = getSqrtRatioAtTick(ticks.tickLower);
    const sqrtB = getSqrtRatioAtTick(ticks.tickUpper);
    const liquidity = liquidityForAmounts(pool.sqrtPrice, sqrtA, sqrtB, amounts.amount0, amounts.amount1);
    const [used0, used1] = liquidity === 0n
      ? [0n, 0n]
      : amountsForLiquidity(pool.sqrtPrice, sqrtA, sqrtB, liquidity);
    const bps = readSlippageBps();
    return {
      pair, ticks, pool, isNewPool: !hasInit, amounts, liquidity,
      min0: applySlippage(used0, bps),
      min1: applySlippage(used1, bps),
      used0, used1
    };
  }

  async function runMintPreview() {
    if (!contractsReady()) {
      $("tickPreview").textContent = "—";
      $("mintMinPreview").textContent = "—";
      return;
    }
    const pair = alignedPair(state.mintA, state.mintB);
    const poolInfo = $("mintPoolInfo");
    const initBox = $("initPriceBox");
    if (!pair || state.fee == null || !state.rpc) {
      state.mintPool = null;
      state.mintIsNewPool = false;
      if (poolInfo) poolInfo.textContent = "Select two different tokens to check the pool price.";
      if (initBox) initBox.hidden = true;
      $("tickPreview").textContent = "—";
      $("mintMinPreview").textContent = "—";
      syncButtons();
      return;
    }
    try {
      const existing = await poolAt(pair.token0, pair.token1, state.fee);
      const hasInit = !!(existing && existing.sqrtPrice > 0n);
      state.mintPool = hasInit ? existing : null;
      state.mintIsNewPool = !hasInit;
      if (hasInit) {
        const cur = formatSqrtPriceHuman(existing.sqrtPrice, pair.meta0.decimals, pair.meta1.decimals);
        if (poolInfo) {
          poolInfo.textContent = "Current pool price: 1 " + pair.meta0.symbol + " = " + cur + " " + pair.meta1.symbol
            + (existing.liquidity === 0n ? " (no liquidity yet)" : "");
        }
        if (initBox) initBox.hidden = true;
      } else {
        if (poolInfo) {
          poolInfo.textContent = "No pool exists yet for " + pair.meta0.symbol + " / " + pair.meta1.symbol
            + " (" + feeLabel(state.fee) + "). Enter a starting price below to create and initialize it.";
        }
        if (initBox) initBox.hidden = false;
      }
      syncButtons();
    } catch (error) {
      if (poolInfo) poolInfo.textContent = "Could not check pool status: " + explain(error);
    }

    try {
      const plan = await describeMint();
      if (!plan) return;
      const rangeText = state.fullRange
        ? "Full range (0 – ∞)"
        : formatHumanPrice(plan.ticks.tickLower, plan.pair.meta0.decimals, plan.pair.meta1.decimals)
          + " – " + formatHumanPrice(plan.ticks.tickUpper, plan.pair.meta0.decimals, plan.pair.meta1.decimals);
      const inside = plan.pool.tick >= plan.ticks.tickLower && plan.pool.tick < plan.ticks.tickUpper;
      $("tickPreview").textContent = plan.ticks.tickLower + " to " + plan.ticks.tickUpper
        + " (" + rangeText + ", " + (inside ? "price inside" : "price outside") + ")";
      $("mintMinPreview").textContent = trimUnits(plan.min0, plan.pair.meta0.decimals) + " " + plan.pair.meta0.symbol
        + " and " + trimUnits(plan.min1, plan.pair.meta1.decimals) + " " + plan.pair.meta1.symbol;
      if (plan.liquidity === 0n && (plan.amounts.amount0 > 0n || plan.amounts.amount1 > 0n)) {
        setStatus("mintStatus", "Those amounts do not add liquidity at this price.");
      } else {
        setStatus("mintStatus", "");
      }
    } catch (error) {
      $("tickPreview").textContent = "—";
      $("mintMinPreview").textContent = "—";
      if (state.fullRange || $("priceMin").value || $("priceMax").value || $("mintAmountA").value || $("mintAmountB").value || ($("initPrice") && $("initPrice").value)) {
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
      const plan = await describeMint();
      if (!plan || plan.liquidity === 0n) throw new Error("Those amounts do not add liquidity at the current price.");
      const nativeValue = (state.mintA.native ? (state.mintA === plan.pair.meta0 ? plan.amounts.amount0 : plan.amounts.amount1) : 0n)
        + (state.mintB.native ? (state.mintB === plan.pair.meta0 ? plan.amounts.amount0 : plan.amounts.amount1) : 0n);
      const first = state.mintA.native ? null : state.mintA;
      const second = state.mintB.native ? null : state.mintB;
      const amountFor = (token) => {
        if (!token) return 0n;
        return token === plan.pair.meta0 ? plan.amounts.amount0 : plan.amounts.amount1;
      };
      if (first) {
        const ok = await ensureAllowance(first, amountFor(first), V3_CONFIG.NonfungiblePositionManager, "mintStatus");
        if (!ok) { setStatus("mintStatus", "Approval cancelled."); return; }
      }
      if (second) {
        const ok = await ensureAllowance(second, amountFor(second), V3_CONFIG.NonfungiblePositionManager, "mintStatus");
        if (!ok) { setStatus("mintStatus", "Approval cancelled."); return; }
      }
      const again = await describeMint();
      if (!again || again.used0 < plan.min0 || again.used1 < plan.min1) {
        setStatus("mintStatus", "The price moved. Review the new minimum, then submit again.");
        await runMintPreview();
        return;
      }
      const npm = new ethers.Contract(V3_CONFIG.NonfungiblePositionManager, NPM_ABI, state.signer);
      const mintArgs = [
        plan.pair.token0,
        plan.pair.token1,
        state.fee,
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
          state.fee,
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
    if (!contractsReady()) {
      list.textContent = state.verifyingContracts ? "Verifying contracts on BNB Chain…" : "Contracts not ready.";
      return;
    }
    if (!state.user) {
      list.textContent = "Not connected. Connect a wallet to see your positions.";
      return;
    }
    if (state.chainId !== V3_CONFIG.chainId) {
      list.textContent = "Wrong network. Switch to BNB Chain (chain id 56) to read positions.";
      return;
    }
    if (!state.rpc) {
      list.textContent = "Public RPC unavailable.";
      return;
    }
    list.textContent = "Reading positions…";
    try {
      const npm = new ethers.Contract(V3_CONFIG.NonfungiblePositionManager, NPM_ABI, state.rpc);
      const count = await withTimeout(npm.balanceOf(state.user), RPC_TIMEOUT_MS, "Timed out reading positions.");
      const total = BigInt(count);
      if (total === 0n) {
        state.positions = [];
        list.textContent = "No liquidity positions in this wallet.";
        return;
      }
      const cap = total > 50n ? 50n : total;
      const ids = [];
      for (let i = 0n; i < cap; i++) {
        ids.push(await withTimeout(npm.tokenOfOwnerByIndex(state.user, i), RPC_TIMEOUT_MS, "Timed out reading position list."));
      }
      const rows = [];
      for (let i = 0; i < ids.length; i++) {
        try {
          rows.push(await readPosition(npm, ids[i]));
        } catch (error) {
          rows.push({ tokenId: ids[i], refused: explain(error) });
        }
      }
      state.positions = rows;
      renderPositions(total > cap);
    } catch (error) {
      state.positions = [];
      list.textContent = "";
      setStatus("positionStatus", "Failed: " + explain(error));
    }
  }

  async function readPosition(npm, tokenId) {
    const pos = await npm.positions(tokenId);
    const meta0 = await tokenMeta(pos.token0);
    const meta1 = await tokenMeta(pos.token1);
    let pool = null;
    try { pool = await poolAt(pos.token0, pos.token1, Number(pos.fee)); } catch (error) { pool = null; }
    let fees = null;
    try {
      const collected = await npm.collect.staticCall(
        [tokenId, state.user, MAX_UINT128, MAX_UINT128],
        { from: state.user }
      );
      fees = [collected[0], collected[1]];
    } catch (error) {
      fees = null;
    }
    const tickLower = Number(pos.tickLower);
    const tickUpper = Number(pos.tickUpper);
    const current = pool ? pool.tick : null;
    return {
      tokenId: BigInt(tokenId),
      meta0, meta1,
      fee: Number(pos.fee),
      tickLower, tickUpper,
      liquidity: BigInt(pos.liquidity),
      sqrtPrice: pool ? pool.sqrtPrice : null,
      currentTick: current,
      inRange: current == null ? null : current >= tickLower && current < tickUpper,
      fees
    };
  }

  function renderPositions(truncated) {
    const list = $("positionList");
    list.textContent = "";
    if (truncated) {
      const note = document.createElement("p");
      note.className = "v3-note";
      note.textContent = "Showing the first 50 positions in this wallet.";
      list.appendChild(note);
    }
    state.positions.forEach((position) => list.appendChild(positionCard(position)));
  }

  function feeLabel(fee) {
    const found = FEE_CANDIDATES.find((tier) => tier.fee === fee);
    return found ? found.label : (fee / 10000) + "%";
  }

  function positionCard(position) {
    const card = document.createElement("article");
    card.className = "glass-panel";
    if (position.refused) {
      card.textContent = position.refused;
      return card;
    }
    const spacing = state.spacing[position.fee];
    const bounds = spacing ? usableTicks(spacing) : null;
    const isFull = !!(bounds && position.tickLower === bounds.min && position.tickUpper === bounds.max);
    const low = formatHumanPrice(position.tickLower, position.meta0.decimals, position.meta1.decimals);
    const high = formatHumanPrice(position.tickUpper, position.meta0.decimals, position.meta1.decimals);
    const rangeLabel = isFull
      ? "Full range (0 – ∞)"
      : low + " – " + high + " " + position.meta1.symbol + " per " + position.meta0.symbol;
    const rangeState = position.inRange == null ? "—" : (position.inRange ? "In range" : "Out of range");
    const feeText = position.fees
      ? trimUnits(position.fees[0], position.meta0.decimals) + " " + position.meta0.symbol
        + " and " + trimUnits(position.fees[1], position.meta1.decimals) + " " + position.meta1.symbol
      : "—";
    card.innerHTML = ""
      + '<div class="v3-pos-head"><strong>#' + esc(position.tokenId.toString()) + " "
      + esc(position.meta0.symbol) + " / " + esc(position.meta1.symbol) + "</strong><span>"
      + esc(feeLabel(position.fee)) + "</span></div>"
      + '<div class="detail-row"><span>Range</span><span>' + esc(rangeLabel) + "</span></div>"
      + '<div class="detail-row"><span>Status</span><span class="' + (position.inRange == null ? "" : (position.inRange ? "tag-ok" : "tag-bad")) + '">'
      + esc(rangeState) + "</span></div>"
      + '<div class="detail-row"><span>Liquidity</span><span class="mono">' + esc(position.liquidity.toString()) + "</span></div>"
      + '<div class="detail-row"><span>Uncollected fees</span><span>' + esc(feeText) + "</span></div>"
      + '<div class="v3-actions">'
      + '<button type="button" class="btn-ghost" data-act="add">Add liquidity</button>'
      + '<button type="button" class="btn-ghost" data-act="remove">Remove liquidity</button>'
      + '<button type="button" class="btn-primary" data-act="collect">Collect</button>'
      + "</div>"
      + '<div class="v3-subform" data-form="add">'
      + '<label>Amount ' + esc(position.meta0.symbol) + '</label><input data-field="add0" inputmode="decimal" autocomplete="off" placeholder="0">'
      + '<label>Amount ' + esc(position.meta1.symbol) + '</label><input data-field="add1" inputmode="decimal" autocomplete="off" placeholder="0">'
      + (isWethAddress(position.meta0.address) || isWethAddress(position.meta1.address)
        ? '<label class="v3-note"><input type="checkbox" data-field="useBnb" checked> Pay '
          + esc(isWethAddress(position.meta0.address) ? position.meta0.symbol : position.meta1.symbol)
          + ' as BNB. Unused BNB is refunded.</label>'
        : '')
      + '<button type="button" class="btn-primary-pro" data-act="confirm-add">Add</button>'
      + "</div>"
      + '<div class="v3-subform" data-form="remove">'
      + '<label>Percent to remove</label><input data-field="pct" inputmode="numeric" autocomplete="off" value="100">'
      + '<div class="v3-fees"><button type="button" class="btn-ghost" data-pct="25">25%</button>'
      + '<button type="button" class="btn-ghost" data-pct="50">50%</button>'
      + '<button type="button" class="btn-ghost" data-pct="100">100%</button></div>'
      + '<button type="button" class="btn-primary-pro" data-act="confirm-remove">Remove</button>'
      + '<p class="v3-note">Removing liquidity leaves the tokens on the position. Collect sends them to your wallet. Minimum amounts use your slippage.</p>'
      + "</div>";
    card.querySelectorAll("[data-act]").forEach((button) => {
      button.disabled = !canSign() || state.busy;
      button.onclick = () => onPositionAction(position, button.getAttribute("data-act"), card);
    });
    card.querySelectorAll("[data-pct]").forEach((button) => {
      button.onclick = () => { card.querySelector("[data-field=pct]").value = button.getAttribute("data-pct"); };
    });
    return card;
  }

  async function onPositionAction(position, action, card) {
    if (action === "add" || action === "remove") {
      const form = card.querySelector('[data-form="' + (action === "add" ? "add" : "remove") + '"]');
      form.classList.toggle("open");
      return;
    }
    if (!canSign()) {
      setStatus("positionStatus", "Connect a wallet on BNB Chain after the contracts are set.");
      return;
    }
    if (state.busy) return;
    state.busy = true;
    try {
      await ensureChain();
      if (action === "collect") await collectPosition(position);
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
    const liquidity = pct === 100 ? position.liquidity : position.liquidity * BigInt(pct) / 100n;
    if (liquidity === 0n) throw new Error("That percent is too small to remove.");
    await ensureChain();
    const sqrtPrice = await freshSqrtPrice(position);
    const sqrtA = getSqrtRatioAtTick(position.tickLower);
    const sqrtB = getSqrtRatioAtTick(position.tickUpper);
    const [out0, out1] = amountsForLiquidity(sqrtPrice, sqrtA, sqrtB, liquidity);
    const bps = readSlippageBps();
    const npm = new ethers.Contract(V3_CONFIG.NonfungiblePositionManager, NPM_ABI, state.signer);
    setStatus("positionStatus", "Waiting for signature…");
    const tx = await npm.decreaseLiquidity([
      position.tokenId, liquidity, applySlippage(out0, bps), applySlippage(out1, bps), deadline()
    ]);
    setStatus("positionStatus", "Pending…", tx.hash);
    await withTimeout(tx.wait(), TX_WAIT_TIMEOUT_MS, "Remove liquidity confirmation timed out. Check BscScan.");
    setStatus("positionStatus", "Confirmed. Collect to receive the tokens.", tx.hash);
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
    if (state.balances.in == null || !state.tokenIn) return;
    const amount = state.balances.in * BigInt(numer) / BigInt(denom);
    $("amountIn").value = trimUnits(amount, state.tokenIn.decimals);
    scheduleQuote();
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
      $(id).addEventListener("input", () => {
        state.fullRange = false;
        state.rangePreset = null;
        syncRangePresets();
        scheduleMintPreview();
      });
    });
    ["mintAmountA", "mintAmountB", "initPrice"].forEach((id) => {
      if ($(id)) $(id).addEventListener("input", scheduleMintPreview);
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
    // TVL, volume, and APR stay "—" until a live on-chain read can fill them.
    // This page does not invent those figures.
    $("statTvl").textContent = "—";
    $("statVol").textContent = "—";
    $("statApr").textContent = "—";
    try {
      await connectRpc();
    } catch (error) {
      setStatus("swapStatus", "Public RPC unavailable.");
    }
    await verifyContracts();
    renderBanners();
    await loadTokenList();
    await loadFees();
    syncButtons();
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
