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

Los genera `scripts/v3/flatten.sh`. No son el fuente upstream. El fuente que hay que auditar está en `contracts/v3/core/contracts` y `contracts/v3/periphery/contracts`.

Abre en Remix el archivo de la columna «Archivo a compilar». El workspace tiene que incluir la carpeta del bundle, porque los `import` son relativos. Antes de compilar, carga el JSON de esa fila como `compiler_config.json`.

| Contrato | JSON | Archivo a compilar |
| --- | --- | --- |
| `UniswapV3Factory` | `contracts/v3/remix/core-optimizer-800.json` | `contracts/v3/flattened/UniswapV3Factory.sol` |
| `SwapRouter` | `contracts/v3/remix/periphery-optimizer-1000000.json` | `contracts/v3/flattened/SwapRouter/periphery/SwapRouter.sol` |
| `QuoterV2` | `contracts/v3/remix/periphery-optimizer-1000000.json` | `contracts/v3/flattened/QuoterV2/periphery/lens/QuoterV2.sol` |
| `NonfungiblePositionManager` | `contracts/v3/remix/periphery-optimizer-2000.json` | `contracts/v3/flattened/NonfungiblePositionManager/periphery/NonfungiblePositionManager.sol` |
| `NFTDescriptor` | `contracts/v3/remix/periphery-optimizer-1000.json` | `contracts/v3/flattened/descriptor/periphery/libraries/NFTDescriptor.sol` |
| `NonfungibleTokenPositionDescriptor` | `contracts/v3/remix/periphery-optimizer-1000.json` | `contracts/v3/flattened/descriptor/periphery/NonfungibleTokenPositionDescriptor.sol` |

`UniswapV3Factory.sol` es un solo archivo. Esa concatenación, con 800 runs y `bytecodeHash: none`, produce el mismo bytecode de creación y el mismo runtime que la compilación multi-archivo. Dentro de ese archivo está `UniswapV3Pool`. Su bytecode de creación hashea al `POOL_INIT_CODE_HASH` de arriba.

Los otros cuatro son carpetas. El script copia el fuente y reescribe solo los imports de npm (`@uniswap/...`, `@openzeppelin/...`, `base64-sol/...`) a rutas relativas. No cambia la lógica. solc 0.7.6 no da el mismo bytecode si se concatena todo en un archivo, y en `NFTDescriptor` esa concatenación ni siquiera compila (`Stack too deep`). Con el JSON de la tabla, el bytecode de creación y el runtime de cada contrato coinciden con la compilación multi-archivo. `scripts/v3/check-remix-bytecode.py` lo comprueba.

La única librería que hay que enlazar es `NFTDescriptor`. `Base64` y `SafeERC20Namer` son `internal` y el compilador las mete dentro del bytecode. No se despliegan aparte.

En Remix, al desplegar el descriptor aparece un campo para la dirección de `NFTDescriptor`. Pega la dirección del despliegue de la librería.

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

1. **`UniswapV3Factory`**. Sin argumentos. JSON: `core-optimizer-800.json`. Abre `contracts/v3/flattened/UniswapV3Factory.sol`.
2. **`SwapRouter`**. Argumentos: `(factory, WBNB)`. WBNB = `0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c`. JSON: `periphery-optimizer-1000000.json`. Abre `contracts/v3/flattened/SwapRouter/periphery/SwapRouter.sol`.
3. **`NFTDescriptor`** (librería, sin argumentos) y después **`NonfungibleTokenPositionDescriptor`**, enlazando la librería. Argumentos del descriptor: `(WBNB, nativeCurrencyLabelBytes)`. JSON de los dos: `periphery-optimizer-1000.json`. Abre primero `contracts/v3/flattened/descriptor/periphery/libraries/NFTDescriptor.sol` y después `contracts/v3/flattened/descriptor/periphery/NonfungibleTokenPositionDescriptor.sol`.

   `nativeCurrencyLabelBytes` para `'BNB'` es el ASCII rellenado a la derecha con ceros:

   `0x424e420000000000000000000000000000000000000000000000000000000000`

   El constructor de v1.3.0 es `(address _WETH9, bytes32 _nativeCurrencyLabelBytes)`. `nativeCurrencyLabel()` devuelve `BNB`.

4. **`NonfungiblePositionManager`**. Argumentos: `(factory, WBNB, descriptor)`. JSON: `periphery-optimizer-2000.json`. Abre `contracts/v3/flattened/NonfungiblePositionManager/periphery/NonfungiblePositionManager.sol`.
5. **`QuoterV2`**. Argumentos: `(factory, WBNB)`. JSON: `periphery-optimizer-1000000.json`. Abre `contracts/v3/flattened/QuoterV2/periphery/lens/QuoterV2.sol`.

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
