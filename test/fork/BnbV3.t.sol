// SPDX-License-Identifier: MIT
pragma solidity ^0.8.30;

import {Test} from "forge-std/Test.sol";
import {BnbDex} from "./BnbDex.t.sol";

interface IWBNB {
    function deposit() external payable;
    function balanceOf(address) external view returns (uint256);
}

interface IUniswapV3Factory {
    function owner() external view returns (address);
    function feeAmountTickSpacing(uint24) external view returns (int24);
    function getPool(address, address, uint24) external view returns (address);
    function createPool(address tokenA, address tokenB, uint24 fee) external returns (address pool);
}

interface IUniswapV3Pool {
    function initialize(uint160 sqrtPriceX96) external;
    function liquidity() external view returns (uint128);
    function token0() external view returns (address);
    function token1() external view returns (address);
    function slot0()
        external
        view
        returns (uint160 sqrtPriceX96, int24 tick, uint16, uint16, uint16, uint8, bool);
}

interface ISwapRouter {
    struct ExactInputSingleParams {
        address tokenIn;
        address tokenOut;
        uint24 fee;
        address recipient;
        uint256 deadline;
        uint256 amountIn;
        uint256 amountOutMinimum;
        uint160 sqrtPriceLimitX96;
    }

    function exactInputSingle(ExactInputSingleParams calldata params) external payable returns (uint256 amountOut);
    function factory() external view returns (address);
    function WETH9() external view returns (address);
}

interface INonfungiblePositionManager {
    struct MintParams {
        address token0;
        address token1;
        uint24 fee;
        int24 tickLower;
        int24 tickUpper;
        uint256 amount0Desired;
        uint256 amount1Desired;
        uint256 amount0Min;
        uint256 amount1Min;
        address recipient;
        uint256 deadline;
    }

    function mint(MintParams calldata params)
        external
        payable
        returns (uint256 tokenId, uint128 liquidity, uint256 amount0, uint256 amount1);
    function factory() external view returns (address);
    function WETH9() external view returns (address);
    function ownerOf(uint256 tokenId) external view returns (address);
}

interface INonfungibleTokenPositionDescriptor {
    function WETH9() external view returns (address);
    function nativeCurrencyLabelBytes() external view returns (bytes32);
    function nativeCurrencyLabel() external view returns (string memory);
}

interface IQuoterV2 {
    struct QuoteExactInputSingleParams {
        address tokenIn;
        address tokenOut;
        uint256 amountIn;
        uint24 fee;
        uint160 sqrtPriceLimitX96;
    }

    function quoteExactInputSingle(QuoteExactInputSingleParams memory params)
        external
        returns (uint256 amountOut, uint160 sqrtPriceX96After, uint32 initializedTicksCrossed, uint256 gasEstimate);
    function factory() external view returns (address);
    function WETH9() external view returns (address);
}

/// @notice Deploys unmodified Uniswap V3 (core v1.0.0, periphery v1.3.0) on a BNB Chain fork.
contract BnbV3Test is Test {
    bytes32 internal constant POOL_INIT_CODE_HASH =
        0xe34f199b19b2b4f47f68442619d555527d244f78a3297ea89325f843f87b8b54;
    /// @dev Right-padded ASCII "BNB". Same encoding as Solidity `bytes32("BNB")`.
    bytes32 internal constant BNB_LABEL =
        0x424e420000000000000000000000000000000000000000000000000000000000;
    address internal constant USDT_WHALE = 0xF977814e90dA44bFA03b6295A0616a897441aceC;
    uint24 internal constant FEE = 3000;
    int24 internal constant TICK_LOWER = -887220;
    int24 internal constant TICK_UPPER = 887220;

    IUniswapV3Factory internal factory;
    ISwapRouter internal router;
    INonfungiblePositionManager internal npm;
    IQuoterV2 internal quoter;

    function test_poolInitCodeHashMatchesArtifactAndSource() public view {
        bytes memory creation =
            vm.parseJsonBytes(vm.readFile("out/v3/UniswapV3Pool.sol/UniswapV3Pool.json"), ".bytecode.object");
        assertEq(keccak256(creation), POOL_INIT_CODE_HASH);

        string memory poolAddress = vm.readFile("contracts/v3/periphery/contracts/libraries/PoolAddress.sol");
        assertTrue(
            _contains(poolAddress, "0xe34f199b19b2b4f47f68442619d555527d244f78a3297ea89325f843f87b8b54"),
            "PoolAddress.POOL_INIT_CODE_HASH changed"
        );
    }

    function test_fork_deployMintSwapAndQuote() public {
        vm.createSelectFork(BnbDex.rpc(vm));
        assertEq(block.chainid, 56);
        _deployStack();
        address pool = _createPool();
        _fundAndMint(pool);
        _quoteAndSwap();
    }

    function _deployStack() internal {
        address factoryAddr = _deploy("out/v3/UniswapV3Factory.sol/UniswapV3Factory.json", hex"");
        address routerAddr = _deploy("out/v3/SwapRouter.sol/SwapRouter.json", abi.encode(factoryAddr, BnbDex.WBNB));
        address nftDescriptor = _deploy("out/v3/NFTDescriptor.sol/NFTDescriptor.json", hex"");
        address descriptor = _deploy(
            "out/v3/NonfungibleTokenPositionDescriptor.sol/NonfungibleTokenPositionDescriptor.json",
            abi.encode(BnbDex.WBNB, BNB_LABEL),
            nftDescriptor
        );
        address npmAddr = _deploy(
            "out/v3/NonfungiblePositionManager.sol/NonfungiblePositionManager.json",
            abi.encode(factoryAddr, BnbDex.WBNB, descriptor)
        );
        address quoterAddr = _deploy("out/v3/QuoterV2.sol/QuoterV2.json", abi.encode(factoryAddr, BnbDex.WBNB));

        factory = IUniswapV3Factory(factoryAddr);
        router = ISwapRouter(routerAddr);
        npm = INonfungiblePositionManager(npmAddr);
        quoter = IQuoterV2(quoterAddr);

        assertEq(factory.owner(), address(this));
        assertEq(factory.feeAmountTickSpacing(500), 10);
        assertEq(factory.feeAmountTickSpacing(FEE), 60);
        assertEq(factory.feeAmountTickSpacing(10000), 200);
        assertEq(factory.feeAmountTickSpacing(2500), 0);
        assertEq(router.factory(), factoryAddr);
        assertEq(router.WETH9(), BnbDex.WBNB);
        assertEq(npm.factory(), factoryAddr);
        assertEq(npm.WETH9(), BnbDex.WBNB);
        assertEq(quoter.factory(), factoryAddr);
        assertEq(quoter.WETH9(), BnbDex.WBNB);
        assertEq(INonfungibleTokenPositionDescriptor(descriptor).WETH9(), BnbDex.WBNB);
        assertEq(INonfungibleTokenPositionDescriptor(descriptor).nativeCurrencyLabelBytes(), BNB_LABEL);
        assertEq(INonfungibleTokenPositionDescriptor(descriptor).nativeCurrencyLabel(), "BNB");
    }

    function _createPool() internal returns (address pool) {
        (address token0, address token1) =
            BnbDex.USDT < BnbDex.WBNB ? (BnbDex.USDT, BnbDex.WBNB) : (BnbDex.WBNB, BnbDex.USDT);
        pool = factory.createPool(token0, token1, FEE);
        assertEq(pool, _computePool(address(factory), token0, token1, FEE));
        assertEq(factory.getPool(BnbDex.WBNB, BnbDex.USDT, FEE), pool);

        uint160 sqrtPriceX96 = uint160(uint256(1) << 96);
        IUniswapV3Pool(pool).initialize(sqrtPriceX96);
        (uint160 slotPrice,,,,,,) = IUniswapV3Pool(pool).slot0();
        assertEq(slotPrice, sqrtPriceX96);
    }

    function _fundAndMint(address pool) internal {
        (address token0, address token1) =
            BnbDex.USDT < BnbDex.WBNB ? (BnbDex.USDT, BnbDex.WBNB) : (BnbDex.WBNB, BnbDex.USDT);
        uint256 amount = 5 ether;
        vm.deal(address(this), amount);
        IWBNB(BnbDex.WBNB).deposit{value: amount}();
        vm.prank(USDT_WHALE, USDT_WHALE);
        _call(BnbDex.USDT, abi.encodeWithSignature("transfer(address,uint256)", address(this), amount), "usdt transfer");
        assertGe(IWBNB(BnbDex.WBNB).balanceOf(address(this)), amount);
        assertGe(_balance(BnbDex.USDT, address(this)), amount);

        _approve(token0, address(npm), type(uint256).max);
        _approve(token1, address(npm), type(uint256).max);
        (uint256 tokenId, uint128 liquidity, uint256 amount0, uint256 amount1) = npm.mint(
            INonfungiblePositionManager.MintParams({
                token0: token0,
                token1: token1,
                fee: FEE,
                tickLower: TICK_LOWER,
                tickUpper: TICK_UPPER,
                amount0Desired: amount,
                amount1Desired: amount,
                amount0Min: 0,
                amount1Min: 0,
                recipient: address(this),
                deadline: block.timestamp + 1 hours
            })
        );
        assertEq(tokenId, 1);
        assertGt(liquidity, 0);
        assertGt(amount0, 0);
        assertGt(amount1, 0);
        assertGt(IUniswapV3Pool(pool).liquidity(), 0);
        assertEq(npm.ownerOf(tokenId), address(this));
    }

    function _quoteAndSwap() internal {
        uint256 amountIn = 0.1 ether;
        _approve(BnbDex.USDT, address(router), amountIn);
        uint256 tokenOutBefore = _balance(BnbDex.WBNB, address(this));
        (uint256 quoted,,,) = quoter.quoteExactInputSingle(
            IQuoterV2.QuoteExactInputSingleParams({
                tokenIn: BnbDex.USDT,
                tokenOut: BnbDex.WBNB,
                amountIn: amountIn,
                fee: FEE,
                sqrtPriceLimitX96: 0
            })
        );
        uint256 swapped = router.exactInputSingle(
            ISwapRouter.ExactInputSingleParams({
                tokenIn: BnbDex.USDT,
                tokenOut: BnbDex.WBNB,
                fee: FEE,
                recipient: address(this),
                deadline: block.timestamp + 1 hours,
                amountIn: amountIn,
                amountOutMinimum: 0,
                sqrtPriceLimitX96: 0
            })
        );
        assertGt(quoted, 0);
        assertEq(swapped, quoted);
        assertEq(_balance(BnbDex.WBNB, address(this)) - tokenOutBefore, swapped);
        assertLt(swapped, amountIn);
    }

    function _computePool(address factoryAddr, address token0, address token1, uint24 fee)
        internal
        pure
        returns (address)
    {
        bytes32 salt = keccak256(abi.encode(token0, token1, fee));
        return address(
            uint160(uint256(keccak256(abi.encodePacked(bytes1(0xff), factoryAddr, salt, POOL_INIT_CODE_HASH))))
        );
    }

    function _deploy(string memory artifact, bytes memory args) internal returns (address) {
        return _deploy(artifact, args, address(0));
    }

    function _deploy(string memory artifact, bytes memory args, address linkedLibrary) internal returns (address addr) {
        string memory hexCode = vm.parseJsonString(vm.readFile(artifact), ".bytecode.object");
        bytes memory raw = bytes(hexCode);
        if (raw.length >= 2 && raw[0] == "0" && raw[1] == "x") hexCode = _slice(hexCode, 2);
        if (linkedLibrary != address(0)) hexCode = _link(hexCode, linkedLibrary);
        bytes memory creation = vm.parseBytes(string.concat("0x", hexCode));
        bytes memory initcode = bytes.concat(creation, args);
        assembly {
            addr := create(0, add(initcode, 0x20), mload(initcode))
        }
        require(addr != address(0), "create failed");
    }

    function _link(string memory hexCode, address lib) internal pure returns (string memory) {
        bytes memory code = bytes(hexCode);
        bytes memory addr = _addrHex(lib);
        for (uint256 i = 0; i + 40 <= code.length; i++) {
            if (code[i] == "_" && code[i + 1] == "_" && code[i + 2] == "$") {
                for (uint256 j = 0; j < 40; j++) code[i + j] = addr[j];
                i += 39;
            }
        }
        return string(code);
    }

    function _addrHex(address account) internal pure returns (bytes memory) {
        bytes memory alphabet = "0123456789abcdef";
        bytes memory out = new bytes(40);
        uint160 value = uint160(account);
        for (uint256 i = 0; i < 20; i++) {
            uint8 b = uint8(uint160(value >> (8 * (19 - i))));
            out[i * 2] = alphabet[b >> 4];
            out[i * 2 + 1] = alphabet[b & 0x0f];
        }
        return out;
    }

    function _slice(string memory s, uint256 start) internal pure returns (string memory) {
        bytes memory b = bytes(s);
        bytes memory out = new bytes(b.length - start);
        for (uint256 i = start; i < b.length; i++) out[i - start] = b[i];
        return string(out);
    }

    function _contains(string memory haystack, string memory needle) internal pure returns (bool) {
        bytes memory h = bytes(haystack);
        bytes memory n = bytes(needle);
        if (n.length == 0 || n.length > h.length) return false;
        for (uint256 i = 0; i <= h.length - n.length; i++) {
            bool ok = true;
            for (uint256 j = 0; j < n.length; j++) {
                if (h[i + j] != n[j]) {
                    ok = false;
                    break;
                }
            }
            if (ok) return true;
        }
        return false;
    }

    function _approve(address token, address spender, uint256 amount) internal {
        _call(token, abi.encodeWithSelector(bytes4(keccak256("approve(address,uint256)")), spender, amount), "approve");
    }

    function _balance(address token, address account) internal view returns (uint256) {
        (bool ok, bytes memory data) = token.staticcall(abi.encodeWithSignature("balanceOf(address)", account));
        require(ok && data.length >= 32, "balanceOf");
        return abi.decode(data, (uint256));
    }

    function _call(address target, bytes memory data, string memory what) internal {
        (bool ok, bytes memory ret) = target.call(data);
        if (!ok) {
            assembly {
                revert(add(ret, 0x20), mload(ret))
            }
        }
        require(ret.length == 0 || abi.decode(ret, (bool)), what);
    }
}
