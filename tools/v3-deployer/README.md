# Uniswap V3 local deployer (BNB Chain)

This folder is a one-button page that deploys Uniswap V3 to BNB Chain (chain ID 56). Open it on your own machine. MetaMask signs every transaction through `window.ethereum`. The page does not take a private key, does not use a hosted RPC, and does not call `enableFeeAmount`, `setFeeProtocol`, `setOwner`, or any other admin function.

It is not part of the docs site. Nothing under `docs/` is involved.

## Run it

From the repository root:

```bash
python3 -m http.server 8765 --bind 127.0.0.1 --directory tools/v3-deployer
```

Open http://127.0.0.1:8765/

Switch MetaMask to BNB Chain (chain ID 56) and press **Deploy all**. Each transaction waits for its receipt. The gas estimate is shown on the step before MetaMask opens.

The six contracts, in order:

1. UniswapV3Factory
2. SwapRouter, with the factory address and WBNB
3. NFTDescriptor library
4. NonfungibleTokenPositionDescriptor, with WBNB and the bytes32 label `BNB`, after the NFTDescriptor link placeholder is replaced with the library address
5. NonfungiblePositionManager, with the factory, WBNB, and the descriptor
6. QuoterV2, with the factory and WBNB

WBNB is `0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c`. The label bytes are `0x424e42` followed by 29 zero bytes.

Addresses and transaction hashes are stored in this browser's localStorage. Press **Deploy all** again after a failed run. Finished steps are not deployed again. **Reset saved progress** asks for confirmation, then clears that saved list. Contracts already on chain stay there.

At the end the page lists every address and transaction hash with copy buttons, and offers a JSON download.

## Vendored ethers

File: `ethers-6.17.0.umd.min.js`

Version: 6.17.0

sha256: 532950515fd29ae9f7a21ceb2b68100815024d7944c3d5a92246d5b900bd703b

`index.html` loads that file from this folder with a matching SRI integrity attribute. The page does not load it from a CDN.

## Bytecode

`bytecode.json` is generated. Do not paste bytecode into it by hand.

The source is the Foundry profile `v3` build (`forge build --profile v3`), which writes `out/v3`. That build is solc 0.7.6, EVM istanbul, metadata bytecode hash none. Optimizer runs are 800 for UniswapV3Factory, 1000000 for SwapRouter and QuoterV2, 2000 for NonfungiblePositionManager, and 1000 for NFTDescriptor and NonfungibleTokenPositionDescriptor.

```bash
forge build --profile v3
python3 scripts/v3/generate-deployer-bytecode.py
```

CI runs the same build, then `python3 scripts/v3/generate-deployer-bytecode.py --check`. The check fails if the committed `bytecode.json` differs from the creation bytecode in `out/v3`, or if the keccak256 of that creation bytecode differs from the pinned hashes in `deploy.js`. It also fails if this sha256 or the SRI attribute does not match the vendored ethers file.

The descriptor bytecode still contains the `NFTDescriptor` link placeholder. The page checks that the placeholder is present, writes the step 3 address over every site, and refuses to send the transaction if any placeholder remains.
