# Despliegue de Uniswap V3 en BNB Chain con Remix

Código sin modificar de Uniswap: `v3-core` etiqueta `v1.0.0` (commit `e3589b192d0be27e100cd0daaf6c97204fdb1899`) y `v3-periphery` etiqueta `v1.3.0` (commit `80f26c86c57b8a5e4b913f42844d4c8bd274d058`). Cadena: BNB Chain, chainId 56. No se despliega nada desde este repositorio. No hay cambios de PancakeSwap ni se altera ninguna comisión del código.

WBNB: `0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c`.

## bytecodeHash: Remix usa `ipfs` si no lo cambias

Remix, por defecto, compila con `metadata.bytecodeHash = "ipfs"`. Eso añade al bytecode un sufijo CBOR con el hash IPFS de los metadatos. El bytecode de creación deja de ser el de Uniswap.

`PoolAddress.POOL_INIT_CODE_HASH` está fijado en el fuente y no se toca:

`0xe34f199b19b2b4f47f68442619d555527d244f78a3297ea89325f843f87b8b54`

Ese valor es `keccak256` del bytecode de creación de `UniswapV3Pool` compilado con solc `0.7.6+commit.7338295f`, optimizer activado, **800 runs**, `evmVersion` `istanbul` y `metadata.bytecodeHash` **`none`**. Con el `ipfs` de Remix el hash no coincide. `SwapRouter`, `NonfungiblePositionManager` y `QuoterV2` calculan una dirección de pool distinta de la que crea la factory, y los swaps, los mints y las cotizaciones revierten.

Hay que forzar `none` con un JSON de compilador. El desplegable de Remix no tiene esa opción.

## Cómo cargar el JSON en Remix

1. En el explorador de archivos de Remix, en la raíz del workspace, crea un archivo que se llame exactamente `compiler_config.json`.
2. Copia dentro el contenido del JSON del grupo que vas a compilar (tabla de abajo). Los cuatro están en `contracts/v3/remix/`.
3. Pestaña Solidity Compiler → Advanced Configurations → marca **Use configuration file**.
4. En el desplegable del compilador elige **0.7.6**. El JSON no elige el binario de solc. Si el desplegable no es 0.7.6, el bytecode no sirve.
5. Compila solo el contrato de ese grupo. Antes del siguiente grupo, sustituye `compiler_config.json` por el JSON siguiente y vuelve a compilar.

Los cuatro JSON ponen `optimizer.enabled = true`, `evmVersion = "istanbul"` (el valor por defecto de solc 0.7.6; no uses otra EVM) y `metadata.bytecodeHash = "none"`. Lo único que cambia entre grupos es `optimizer.runs`.

| Grupo | Archivo Remix | Runs | Contrato |
| --- | --- | --- | --- |
| Core | `contracts/v3/remix/core-optimizer-800.json` | 800 | `UniswapV3Factory` (y el `UniswapV3Pool` que va dentro) |
| Periferia por defecto | `contracts/v3/remix/periphery-optimizer-1000000.json` | 1 000 000 | `SwapRouter`, `QuoterV2` |
| NPM | `contracts/v3/remix/periphery-optimizer-2000.json` | 2 000 | `NonfungiblePositionManager` |
| Descriptor | `contracts/v3/remix/periphery-optimizer-1000.json` | 1 000 | librería `NFTDescriptor` y `NonfungibleTokenPositionDescriptor` |

Estos runs son los de `hardhat.config.ts` de cada repo, incluidos los overrides por contrato. No subas los runs de la factory, del NPM ni de `NFTDescriptor`: el contrato pasa de 24 576 bytes y BNB Chain rechaza el despliegue (límite EIP-170).

## Archivos para Remix

Un archivo por contrato, generados por `scripts/v3/flatten.sh`. No son el fuente upstream; el fuente que hay que auditar está en `contracts/v3/core/contracts` y `contracts/v3/periphery/contracts`.

| Contrato | Archivo |
| --- | --- |
| `UniswapV3Factory` | `contracts/v3/flattened/UniswapV3Factory.sol` |
| `SwapRouter` | `contracts/v3/flattened/SwapRouter.sol` |
| `NonfungiblePositionManager` | `contracts/v3/flattened/NonfungiblePositionManager.sol` |
| `QuoterV2` | `contracts/v3/flattened/QuoterV2.sol` |

`UniswapV3Factory.sol` aplanado, compilado con 800 runs y `bytecodeHash: none`, produce el mismo bytecode que la compilación multi-archivo. El init code hash del pool sale de ese bytecode.

`SwapRouter`, `NonfungiblePositionManager` y `QuoterV2` aplanados compilan con los mismos ajustes, pero solc 0.7.6 no emite el mismo bytecode cuando todo el fuente está en un solo archivo. La lógica es la del fuente upstream. Siguen por debajo de 24 KB con los runs de la tabla. El hash del pool no depende de esos bytecodes: está escrito en `PoolAddress.sol` y el pool lo crea la factory.

### Descriptor: no uses un solo archivo

solc 0.7.6 aborta al concatenar `NFTDescriptor` en un solo archivo (`Compiler error: Stack too deep`). No es un warning. El archivo no compila con ningún número de runs.

El bundle `contracts/v3/flattened/descriptor/` es el mismo fuente con los imports de npm reescritos a rutas relativas, para que Remix los resuelva sin remappings. El bytecode de la librería y del descriptor, con 1 000 runs y `bytecodeHash: none`, coincide con la compilación multi-archivo.

Abre la carpeta en Remix y compila, con `periphery-optimizer-1000.json`:

1. `contracts/v3/flattened/descriptor/periphery/libraries/NFTDescriptor.sol`
2. `contracts/v3/flattened/descriptor/periphery/NonfungibleTokenPositionDescriptor.sol`

La única librería que hay que enlazar es `NFTDescriptor`. `Base64` y `SafeERC20Namer` son `internal` y el compilador las mete dentro del bytecode. No se despliegan aparte.

En Remix, al desplegar el descriptor aparece un campo para la dirección de `NFTDescriptor`. Pega la dirección del paso anterior.

## Tamaño y el límite de 24 KB

El límite de bytecode desplegado es 24 576 bytes. Más runs optimizan gas y alargan el bytecode. Menos runs lo acortan. Con los runs de Uniswap, medido con solc 0.7.6, `istanbul` y `bytecodeHash: none`:

| Contrato | Runs | Bytes | Margen bajo 24 576 |
| --- | ---: | ---: | ---: |
| `UniswapV3Factory` | 800 | 24 535 | 41 |
| `UniswapV3Pool` | 800 | 22 142 | 2 434 |
| `SwapRouter` | 1 000 000 | 12 070 | 12 506 |
| `QuoterV2` | 1 000 000 | 8 273 | 16 303 |
| `NFTDescriptor` | 1 000 | 24 541 | 35 |
| `NonfungibleTokenPositionDescriptor` | 1 000 | 5 311 | 19 265 |
| `NonfungiblePositionManager` | 2 000 | 24 384 | 192 |

La factory incluye el bytecode de creación del pool. Por eso roza el límite. Con los mismos ajustes y otros runs, el desplegado ya no cabe:

| Contrato | Runs | Bytes | Resultado |
| --- | ---: | ---: | --- |
| `UniswapV3Factory` | 2 000 | 26 108 | no desplegable |
| `UniswapV3Factory` | 1 000 000 | 33 337 | no desplegable |
| `NFTDescriptor` | 2 000 | 25 629 | no desplegable |
| `NFTDescriptor` | 1 000 000 | 29 740 | no desplegable |
| `NonfungiblePositionManager` | 1 000 000 | 28 653 | no desplegable |

`NonfungiblePositionManager` con 1 000 runs cabe (23 808 bytes). Uniswap lo publica a 2 000, que también cabe (24 384). Usa 2 000, que es el override del `hardhat.config.ts`.

## Orden de despliegue

Compila cada contrato con su JSON antes de desplegarlo. Red: BNB Chain, chainId 56. La cuenta que envía la factory queda como `owner`.

1. **`UniswapV3Factory`**. Sin argumentos. JSON: `core-optimizer-800.json`. Archivo: `contracts/v3/flattened/UniswapV3Factory.sol`.
2. **`SwapRouter`**. Argumentos: `(factory, WBNB)`. WBNB = `0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c`. JSON: `periphery-optimizer-1000000.json`. Archivo: `contracts/v3/flattened/SwapRouter.sol`.
3. **`NFTDescriptor`** (librería, sin argumentos) y después **`NonfungibleTokenPositionDescriptor`**, enlazando la librería. Argumentos del descriptor: `(WBNB, nativeCurrencyLabelBytes)`. JSON de los dos: `periphery-optimizer-1000.json`. Archivos del bundle de arriba.

   `nativeCurrencyLabelBytes` para `'BNB'` es el ASCII rellenado a la derecha con ceros:

   `0x424e420000000000000000000000000000000000000000000000000000000000`

   El constructor de v1.3.0 es `(address _WETH9, bytes32 _nativeCurrencyLabelBytes)`. `nativeCurrencyLabel()` devuelve `BNB`.

4. **`NonfungiblePositionManager`**. Argumentos: `(factory, WBNB, descriptor)`. JSON: `periphery-optimizer-2000.json`. Archivo: `contracts/v3/flattened/NonfungiblePositionManager.sol`.
5. **`QuoterV2`**. Argumentos: `(factory, WBNB)`. JSON: `periphery-optimizer-1000000.json`. Archivo: `contracts/v3/flattened/QuoterV2.sol`.

`QuoterV2` no está en periphery v1.0.0. Está en v1.3.0, que es el fuente de este árbol. El constructor es el mismo `(factory, WETH9)`.

## Owner de la factory

El constructor hace `owner = msg.sender` y emite `OwnerChanged`. El deployer es el owner. No hay otro admin.

El owner puede:

- `setOwner(address)` para pasar el rol. `setOwner(address(0))` lo deja en cero. No hay función de recuperación: a partir de ahí nadie llama `enableFeeAmount`, `setFeeProtocol` ni `collectProtocol`.
- `enableFeeAmount(uint24 fee, int24 tickSpacing)` para abrir un nivel de comisión nuevo. No se puede quitar un nivel ya abierto.

En cada pool, `setFeeProtocol` y `collectProtocol` exigen `msg.sender == factory.owner()`. La comisión de protocolo nace en 0. Hasta que el owner llame `setFeeProtocol` en ese pool, el protocolo no retiene nada del swap. `collectProtocol` solo retira esa comisión de protocolo ya acumulada. No mueve la liquidez de las posiciones ni las reservas por encima de esa comisión.

El constructor deja abiertos tres niveles, y no otros:

| Comisión | tick spacing |
| ---: | ---: |
| 500 | 10 |
| 3000 | 60 |
| 10000 | 200 |

`enableFeeAmount(2500, 50)` es una llamada que el owner puede hacer después, con la factory ya desplegada. Este despliegue no la hace. El fuente no la incluye. 2500 no queda habilitado.
