// Read-only check that the SoneVibe V3 contracts on BNB Chain run the bytecode built from contracts/v3.
// It simulates each creation with eth_call and compares the returned runtime code with eth_getCode.
// Usage: cd scripts/v3-stats && npm ci && npm run verify-deployment
import { ethers } from "ethers";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const deployment = JSON.parse(fs.readFileSync(path.join(root, "docs/deployments/bsc.json"), "utf8"));
const build = JSON.parse(fs.readFileSync(path.join(root, "tools/v3-deployer/bytecode.json"), "utf8"));
const byName = Object.fromEntries(build.contracts.map((c) => [c.name, c]));
const A = deployment.contracts;

const rpcs = (process.env.BSC_RPC_URLS || "https://bsc-dataseed.binance.org,https://bsc-rpc.publicnode.com,https://bsc-dataseed1.defibit.io")
  .split(",").map((s) => s.trim()).filter(Boolean);
const provider = new ethers.FallbackProvider(
  rpcs.map((url, i) => ({ provider: new ethers.JsonRpcProvider(url, 56, { staticNetwork: true }), priority: i + 1, weight: 1 })),
  56, { quorum: 1 }
);
const coder = ethers.AbiCoder.defaultAbiCoder();
const FROM = "0x000000000000000000000000000000000000dEaD";
const hex = (a) => a.toLowerCase().slice(2);

async function simulate(initCode) {
  const nonce = await provider.getTransactionCount(FROM);
  const created = ethers.getCreateAddress({ from: FROM, nonce });
  const runtime = await provider.call({ from: FROM, data: initCode });
  return { runtime: runtime.toLowerCase(), created: hex(created) };
}

async function check(name, address, args = "0x", patch = (s) => s) {
  const onchain = (await provider.getCode(address)).toLowerCase();
  if (onchain === "0x") return { name, address, ok: false, detail: "no code" };
  const sim = await simulate(patch(byName[name].bytecode) + args.slice(2));
  // Libraries and contracts that embed address(this) see the simulated address.
  const expected = sim.runtime.split(sim.created).join(hex(address));
  const ok = expected === onchain;
  return { name, address, ok, detail: ok ? `runtime ${(onchain.length - 2) / 2} bytes` : `differs (${(onchain.length - 2) / 2} vs ${(expected.length - 2) / 2} bytes)` };
}

const factoryWeth = coder.encode(["address", "address"], [A.UniswapV3Factory, A.WETH9]);
const label = ethers.encodeBytes32String(deployment.nativeCurrencyLabel);
const results = [
  await check("UniswapV3Factory", A.UniswapV3Factory),
  await check("SwapRouter", A.SwapRouter, factoryWeth),
  await check("QuoterV2", A.QuoterV2, factoryWeth),
  await check("NonfungiblePositionManager", A.NonfungiblePositionManager,
    coder.encode(["address", "address", "address"], [A.UniswapV3Factory, A.WETH9, A.NonfungibleTokenPositionDescriptor])),
  await check("NFTDescriptor", A.NFTDescriptor),
  await check("NonfungibleTokenPositionDescriptor", A.NonfungibleTokenPositionDescriptor,
    coder.encode(["address", "bytes32"], [A.WETH9, label]),
    (code) => code.split(byName.NonfungibleTokenPositionDescriptor.linkPlaceholder).join(hex(A.NFTDescriptor)))
];

const factory = new ethers.Contract(A.UniswapV3Factory, ["function getPool(address,address,uint24) view returns (address)", "function owner() view returns (address)"], provider);
for (const pool of deployment.pools) {
  const got = await factory.getPool(pool.token0.address, pool.token1.address, pool.fee);
  results.push({ name: `pool ${pool.token0.symbol}/${pool.token1.symbol} ${pool.fee}`, address: pool.address, ok: got.toLowerCase() === pool.address.toLowerCase(), detail: `factory.getPool = ${got}` });
}
const owner = await factory.owner();
results.push({ name: "factory owner", address: deployment.factoryOwner, ok: owner.toLowerCase() === deployment.factoryOwner.toLowerCase(), detail: `owner() = ${owner}` });

for (const r of results) console.log(`${r.ok ? "OK  " : "FAIL"} ${r.name.padEnd(36)} ${r.address} ${r.detail}`);
if (results.some((r) => !r.ok)) {
  console.error("Deployment check failed.");
  process.exit(1);
}
console.log("All checks passed.");
