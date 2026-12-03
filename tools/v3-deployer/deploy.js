// Local Uniswap V3 deployer for BNB Chain (chain ID 56).
// Signs only with window.ethereum. Creation bytecode comes from ./bytecode.json.

(function () {
  "use strict";

  const CHAIN_ID = 56n;
  const WBNB = "0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c";
  const NATIVE_CURRENCY_LABEL_BYTES =
    "0x424e420000000000000000000000000000000000000000000000000000000000";
  const STORAGE_KEY = "sonevibe.uniswap-v3.bnb.56";
  const RECEIPT_WAIT_MS = 120000;

  const STEPS = [
    {
      id: "factory",
      name: "UniswapV3Factory",
      title: "UniswapV3Factory",
      runs: 800,
      runtimeBytes: 24535,
      types: [],
      link: false,
    },
    {
      id: "swapRouter",
      name: "SwapRouter",
      title: "SwapRouter",
      runs: 1000000,
      runtimeBytes: 12070,
      types: ["address", "address"],
      link: false,
    },
    {
      id: "nftDescriptor",
      name: "NFTDescriptor",
      title: "NFTDescriptor library",
      runs: 1000,
      runtimeBytes: 24541,
      types: [],
      link: false,
    },
    {
      id: "tokenDescriptor",
      name: "NonfungibleTokenPositionDescriptor",
      title: "NonfungibleTokenPositionDescriptor",
      runs: 1000,
      runtimeBytes: 5311,
      types: ["address", "bytes32"],
      link: true,
    },
    {
      id: "positionManager",
      name: "NonfungiblePositionManager",
      title: "NonfungiblePositionManager",
      runs: 2000,
      runtimeBytes: 24384,
      types: ["address", "address", "address"],
      link: false,
    },
    {
      id: "quoterV2",
      name: "QuoterV2",
      title: "QuoterV2",
      runs: 1000000,
      runtimeBytes: 8273,
      types: ["address", "address"],
      link: false,
    },
  ];

  // keccak256 of the creation bytecode before constructor arguments and before linking.
  // Hex bytecode is hashed as bytes. The descriptor still contains its link placeholder,
  // so its hash is keccak256 of that unlinked bytecode text.
  const PINNED_CREATION_HASH = {
    factory: "0xa9cb11ffa1b1bf9a9a2b70b66f6a22db3e8328b37ec44e6ce602749081efdb6d",
    swapRouter: "0x4ab2bb678b8aa5c9267d00ec2ac6e6603909f2a6c9e8c59daaaf5f4af1ba6710",
    nftDescriptor: "0xc1522fac8234bdf6e3ee55d2a8e230159e1886822874dc20f605c5cd36534d78",
    tokenDescriptor: "0x83dbf4ad2c948076ae22e49703f170f48527ae67e0f360edba0259c64de075ad",
    positionManager: "0x6d4a795ab08d4b4737c563d58af66cd9c1fe56a4ff3258fec16fd7c5eeade093",
    quoterV2: "0x807900529037b0db5b299ed312e4b1820210b5e9922b6c4fcd4c23de67ee5f1a",
  };

  const deployButton = document.getElementById("deploy");
  const resetButton = document.getElementById("reset");
  const downloadButton = document.getElementById("download");
  const stepsEl = document.getElementById("steps");
  const messageEl = document.getElementById("message");
  const walletEl = document.getElementById("wallet");
  const compilerEl = document.getElementById("compiler");
  const resultsEl = document.getElementById("results");
  const summaryEl = document.getElementById("summary");
  const recoverButton = el("button", "Recover tx hash", "secondary");
  recoverButton.id = "recover";
  recoverButton.type = "button";
  recoverButton.disabled = true;
  resetButton.insertAdjacentElement("beforebegin", recoverButton);

  const stepEls = new Map();
  let contracts = null;
  let progress = emptyState();
  let running = false;
  let chainOk = false;

  resetButton.addEventListener("click", onReset);
  recoverButton.addEventListener("click", function () {
    recoverNextStep();
  });
  deployButton.addEventListener("click", function () {
    deployAll();
  });
  downloadButton.addEventListener("click", downloadJson);

  function emptyState() {
    return { version: 1, chainId: 56, deployer: null, steps: {} };
  }

  function setMessage(text, isError) {
    messageEl.textContent = text || "";
    messageEl.className = isError ? "error" : "";
  }

  function explain(error) {
    const code = error && (error.code || (error.error && error.error.code));
    if (code === 4001 || code === "ACTION_REJECTED") {
      return "The wallet rejected the transaction. Finished steps were kept. Press Deploy all to continue.";
    }
    if (error && error.shortMessage) return error.shortMessage;
    if (error && error.message) return error.message;
    return String(error);
  }

  function parseChainId(value) {
    if (typeof value === "bigint") return value;
    if (typeof value === "number") return BigInt(value);
    if (typeof value !== "string" || value.length === 0) {
      throw new Error("The wallet returned an unreadable chain ID.");
    }
    return BigInt(value);
  }

  function assertConstants() {
    if (ethers.getAddress(WBNB) !== WBNB) {
      throw new Error("WBNB checksum is wrong.");
    }
    if (!/^0x424e42(?:00){29}$/.test(NATIVE_CURRENCY_LABEL_BYTES)) {
      throw new Error("The BNB label is not 32 bytes.");
    }
  }

  function assertBytecodeFile(data) {
    if (!data || data.solc !== "0.7.6+commit.7338295f") {
      throw new Error("bytecode.json was not built with solc 0.7.6.");
    }
    if (data.evmVersion !== "istanbul" || data.bytecodeHash !== "none") {
      throw new Error("bytecode.json does not use EVM istanbul and bytecode hash none.");
    }
    if (!Array.isArray(data.contracts) || data.contracts.length !== STEPS.length) {
      throw new Error("bytecode.json does not list the six deploy contracts.");
    }
    const byId = {};
    data.contracts.forEach(function (contract, index) {
      const step = STEPS[index];
      if (!contract || contract.id !== step.id || contract.name !== step.name) {
        throw new Error("bytecode.json is not in deploy order.");
      }
      if (contract.optimizerRuns !== step.runs || contract.runtimeBytes !== step.runtimeBytes) {
        throw new Error(step.name + " does not match the expected optimizer run or size.");
      }
      if (JSON.stringify(contract.constructorTypes) !== JSON.stringify(step.types)) {
        throw new Error(step.name + " constructor does not match.");
      }
      if (typeof contract.bytecode !== "string" || !contract.bytecode.startsWith("0x")) {
        throw new Error(step.name + " is missing creation bytecode.");
      }
      const hasPlaceholder = contract.bytecode.includes("__$");
      if (step.link) {
        if (!/^__\$[0-9a-fA-F]{34}\$__$/.test(contract.linkPlaceholder)) {
          throw new Error("The NFTDescriptor link placeholder is missing.");
        }
        if (!hasPlaceholder || contract.linkPlaceholderCount < 1) {
          throw new Error("The descriptor bytecode has no link placeholder.");
        }
        if (!Array.isArray(contract.linkPlaceholderOffsets) || contract.linkPlaceholderOffsets.length !== contract.linkPlaceholderCount) {
          throw new Error("The descriptor link offsets are incomplete.");
        }
      } else if (hasPlaceholder || contract.linkPlaceholder != null || contract.linkPlaceholderCount !== 0 || (contract.linkPlaceholderOffsets && contract.linkPlaceholderOffsets.length)) {
        throw new Error(step.name + " should not contain a library placeholder.");
      }
      byId[contract.id] = contract;
    });
    return byId;
  }

  function nonEmptyCode(code) {
    return typeof code === "string" && /^0x[0-9a-fA-F]{2,}$/.test(code);
  }

  function isHexHash(value) {
    return typeof value === "string" && /^0x[0-9a-fA-F]{64}$/.test(value);
  }

  function sleep(ms) {
    return new Promise(function (resolve) {
      setTimeout(resolve, ms);
    });
  }

  function creationBytecodeHash(bytecode) {
    if (/^0x[0-9a-fA-F]+$/.test(bytecode)) return ethers.keccak256(bytecode);
    return ethers.keccak256(ethers.toUtf8Bytes(bytecode));
  }

  function assertPinnedBytecode(step, bytecode) {
    const actual = creationBytecodeHash(bytecode);
    const expected = PINNED_CREATION_HASH[step.id];
    if (!expected || actual.toLowerCase() !== expected.toLowerCase()) {
      throw new Error(step.name + " bytecode does not match the pinned hash. This page will not send it.");
    }
  }

  function sameNonce(left, right) {
    try {
      return BigInt(left) === BigInt(right);
    } catch (error) {
      return false;
    }
  }

  function chainIdOf(tx) {
    if (!tx || tx.chainId == null || tx.chainId === "") return null;
    try {
      return BigInt(tx.chainId);
    } catch (error) {
      return -1n;
    }
  }

  function hasUnverifiedChainId(tx) {
    const id = chainIdOf(tx);
    return id === null || id === 0n;
  }

  function txProblem(tx, deployer, expectedData) {
    if (!tx) return "the transaction was not found";
    if (!tx.from || tx.from.toLowerCase() !== deployer.toLowerCase()) {
      return "the transaction was not sent by the connected account";
    }
    if (tx.to != null) return "the transaction is not a contract creation";
    const id = chainIdOf(tx);
    if (id !== null && id !== 0n && id !== CHAIN_ID) {
      return "the transaction chain ID is not 56";
    }
    if (!tx.data || tx.data.toLowerCase() !== expectedData.toLowerCase()) {
      return "the transaction data does not match this contract";
    }
    return "";
  }

  function receiptProblem(receipt, savedAddress) {
    if (!receipt || Number(receipt.status) !== 1) return "the transaction did not succeed";
    if (!receipt.contractAddress || ethers.getAddress(receipt.contractAddress) !== ethers.getAddress(savedAddress)) {
      return "the receipt contract address does not match the saved address";
    }
    return "";
  }

  function discardFrom(state, step) {
    const index = STEPS.findIndex(function (item) { return item.id === step.id; });
    if (index < 0) return;
    for (let i = index; i < STEPS.length; i += 1) delete state.steps[STEPS[i].id];
    if (Object.keys(state.steps).length === 0) state.deployer = null;
    saveState(state);
  }

  function rejectSaved(state, step, reason) {
    discardFrom(state, step);
    const error = new Error(step.name + " saved progress is invalid: " + reason + ". That step was discarded and will not be reused. Reset saved progress to clear every saved step.");
    error.stepId = step.id;
    throw error;
  }

  function assertDistinctHashes(state) {
    const seen = {};
    STEPS.forEach(function (step) {
      const item = state.steps[step.id];
      if (!item || !item.txHash) return;
      const key = item.txHash.toLowerCase();
      if (seen[key]) {
        rejectSaved(state, step, "it uses the same transaction hash as " + seen[key]);
      }
      seen[key] = step.name;
    });
  }

  function loadState() {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return emptyState();
    let parsed;
    try {
      parsed = JSON.parse(raw);
    } catch (error) {
      throw new Error("Saved progress could not be read. Reset saved progress.");
    }
    if (!parsed || parsed.version !== 1 || parsed.chainId !== 56 || typeof parsed.steps !== "object" || parsed.steps == null) {
      throw new Error("Saved progress is not for this deployer. Reset saved progress.");
    }
    const steps = {};
    let blocked = false;
    STEPS.forEach(function (step) {
      const item = parsed.steps[step.id];
      if (!item) {
        blocked = true;
        return;
      }
      if (blocked) {
        throw new Error("Saved progress is out of order. Reset saved progress.");
      }
      if (!isHexHash(item.txHash)) {
        throw new Error("Saved progress has a bad transaction hash. Reset saved progress.");
      }
      if (item.address) {
        steps[step.id] = { address: ethers.getAddress(item.address), txHash: item.txHash };
      } else {
        steps[step.id] = { address: null, txHash: item.txHash };
        blocked = true;
      }
    });
    const deployer = parsed.deployer ? ethers.getAddress(parsed.deployer) : null;
    if (Object.keys(steps).length > 0 && !deployer) {
      throw new Error("Saved progress has no deployer account. Reset saved progress.");
    }
    return { version: 1, chainId: 56, deployer: deployer, steps: steps };
  }

  function saveState(state) {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    progress = state;
  }

  function el(tag, text, className) {
    const node = document.createElement(tag);
    if (text != null) node.textContent = text;
    if (className) node.className = className;
    return node;
  }

  function copyButton(value) {
    const button = el("button", "Copy", "copy");
    button.type = "button";
    button.addEventListener("click", function () {
      copyText(value, button);
    });
    return button;
  }

  function copyText(value, button) {
    const previous = button.textContent;
    function mark(text) {
      button.textContent = text;
      setTimeout(function () {
        button.textContent = previous;
      }, 1200);
    }
    function fallback() {
      const area = document.createElement("textarea");
      area.value = value;
      area.setAttribute("readonly", "");
      document.body.append(area);
      area.select();
      let ok = false;
      try {
        ok = document.execCommand("copy");
      } catch (error) {
        ok = false;
      }
      area.remove();
      mark(ok ? "Copied" : "Copy failed");
    }
    if (!navigator.clipboard || !navigator.clipboard.writeText) {
      fallback();
      return;
    }
    navigator.clipboard.writeText(value).then(function () {
      mark("Copied");
    }).catch(fallback);
  }

  function valueRow(label, value) {
    const wrap = el("p");
    wrap.append(el("span", label + " "), el("code", value), copyButton(value));
    return wrap;
  }

  function buildList() {
    STEPS.forEach(function (step, index) {
      const item = el("li");
      const status = el("p", "", "status");
      status.setAttribute("aria-live", "polite");
      const gas = el("p", "", "gas");
      const detail = el("div", "", "detail");
      item.append(
        el("h2", (index + 1) + ". " + step.title),
        el("p", "Optimizer runs: " + step.runs.toLocaleString("en-US"), "meta"),
        status,
        gas,
        detail
      );
      stepsEl.append(item);
      stepEls.set(step.id, { status: status, gas: gas, detail: detail });
    });
  }

  function renderStep(step, statusText) {
    const nodes = stepEls.get(step.id);
    const saved = progress.steps[step.id];
    nodes.detail.textContent = "";
    const label = typeof statusText === "string" ? statusText : "";
    if (!saved) {
      nodes.status.textContent = label || "Waiting.";
      return;
    }
    if (saved.address) {
      nodes.status.textContent = label || "Saved in this browser. Code is checked again when you press Deploy all.";
      nodes.detail.append(valueRow("Address", saved.address), valueRow("Transaction", saved.txHash));
      return;
    }
    nodes.status.textContent = label || "Transaction submitted. Press Deploy all to wait for the receipt.";
    nodes.detail.append(valueRow("Transaction", saved.txHash));
  }

  function renderAll() {
    STEPS.forEach(function (step) {
      renderStep(step);
    });
    renderResults();
  }

  function allDeployed() {
    return STEPS.every(function (step) {
      const saved = progress.steps[step.id];
      return saved && saved.address && saved.txHash;
    });
  }

  function report() {
    return {
      chainId: 56,
      deployer: progress.deployer,
      wbnb: WBNB,
      nativeCurrencyLabelBytes: NATIVE_CURRENCY_LABEL_BYTES,
      contracts: STEPS.map(function (step) {
        const saved = progress.steps[step.id];
        return { name: step.name, address: saved.address, txHash: saved.txHash };
      }),
    };
  }

  function renderResults() {
    summaryEl.textContent = "";
    if (!allDeployed()) {
      resultsEl.hidden = true;
      return;
    }
    STEPS.forEach(function (step) {
      const saved = progress.steps[step.id];
      const row = document.createElement("tr");
      const nameCell = el("td", step.name);
      const addressCell = el("td");
      const txCell = el("td");
      addressCell.append(el("code", saved.address), copyButton(saved.address));
      txCell.append(el("code", saved.txHash), copyButton(saved.txHash));
      row.append(nameCell, addressCell, txCell);
      summaryEl.append(row);
    });
    resultsEl.hidden = false;
  }

  function downloadJson() {
    if (!allDeployed()) return;
    const blob = new Blob([JSON.stringify(report(), null, 2) + "\n"], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "uniswap-v3-bnb-chain.json";
    document.body.append(link);
    link.click();
    setTimeout(function () {
      URL.revokeObjectURL(url);
      link.remove();
    }, 1500);
  }

  function setBusy(isBusy) {
    running = isBusy;
    resetButton.disabled = isBusy;
    deployButton.disabled = isBusy || !contracts || !chainOk;
    recoverButton.disabled = isBusy || !contracts || !chainOk || allDeployed();
  }

  async function assertChain() {
    if (!window.ethereum || typeof window.ethereum.request !== "function") {
      throw new Error("MetaMask is not available. This page only signs with window.ethereum.");
    }
    const id = parseChainId(await window.ethereum.request({ method: "eth_chainId" }));
    if (id !== CHAIN_ID) {
      throw new Error("Wrong network (chain ID " + id.toString() + "). Switch MetaMask to BNB Chain (chain ID 56).");
    }
  }

  async function refreshWallet() {
    if (!window.ethereum || typeof window.ethereum.request !== "function") {
      chainOk = false;
      walletEl.textContent = "MetaMask is not available. This page only signs with window.ethereum.";
      deployButton.disabled = true;
      recoverButton.disabled = true;
      return;
    }
    try {
      const id = parseChainId(await window.ethereum.request({ method: "eth_chainId" }));
      const accounts = await window.ethereum.request({ method: "eth_accounts" });
      const account = accounts && accounts[0] ? ethers.getAddress(accounts[0]) : null;
      chainOk = id === CHAIN_ID;
      if (!chainOk) {
        walletEl.textContent = "Wrong network (chain ID " + id.toString() + "). Switch MetaMask to BNB Chain (chain ID 56).";
      } else if (account) {
        walletEl.textContent = "Connected account " + account + " on BNB Chain (chain ID 56).";
      } else {
        walletEl.textContent = "BNB Chain (chain ID 56). Press Deploy all to connect MetaMask.";
      }
    } catch (error) {
      chainOk = false;
      walletEl.textContent = "Could not read the wallet network.";
    }
    if (!running) {
      deployButton.disabled = !contracts || !chainOk;
      recoverButton.disabled = !contracts || !chainOk || allDeployed();
    }
  }

  function paint() {
    return new Promise(function (resolve) {
      requestAnimationFrame(function () {
        requestAnimationFrame(resolve);
      });
    });
  }

  function linkLibrary(contract, libraryAddress) {
    const placeholder = contract.linkPlaceholder;
    if (!/^__\$[0-9a-fA-F]{34}\$__$/.test(placeholder)) {
      throw new Error("The NFTDescriptor link placeholder is missing or invalid.");
    }
    const body = contract.bytecode.slice(2);
    const parts = body.split(placeholder);
    const found = parts.length - 1;
    if (found < 1) throw new Error("The NFTDescriptor link placeholder is missing from the bytecode.");
    if (found !== contract.linkPlaceholderCount) {
      throw new Error("The NFTDescriptor link placeholder count does not match the bytecode.");
    }
    const offsets = contract.linkPlaceholderOffsets;
    if (!Array.isArray(offsets) || offsets.length !== found) {
      throw new Error("The NFTDescriptor link offsets do not match the bytecode.");
    }
    offsets.forEach(function (offset) {
      if (body.slice(offset * 2, offset * 2 + placeholder.length) !== placeholder) {
        throw new Error("The NFTDescriptor link placeholder is missing at a recorded offset.");
      }
    });
    const bare = ethers.getAddress(libraryAddress).slice(2).toLowerCase();
    if (!/^[\da-f]{40}$/.test(bare)) throw new Error("The NFTDescriptor address is not 20 bytes.");
    const linked = parts.join(bare);
    if (linked.includes(placeholder) || linked.includes("__$") || linked.length !== body.length) {
      throw new Error("The NFTDescriptor link placeholder was not fully replaced.");
    }
    if (!/^[\da-f]+$/.test(linked)) throw new Error("The linked bytecode is not hex.");
    offsets.forEach(function (offset) {
      if (linked.slice(offset * 2, offset * 2 + 40) !== bare) {
        throw new Error("The NFTDescriptor address was not written at a link offset.");
      }
    });
    return "0x" + linked;
  }

  function appendConstructor(bytecode, types, values) {
    if (!/^0x(?:[0-9a-fA-F]{2})+$/.test(bytecode)) {
      throw new Error("Creation bytecode is not hex.");
    }
    if (types.length !== values.length) throw new Error("Wrong number of constructor arguments.");
    if (types.length === 0) return bytecode;
    const encoded = ethers.AbiCoder.defaultAbiCoder().encode(types, values);
    if (!/^0x(?:[0-9a-fA-F]{64})+$/.test(encoded)) throw new Error("Constructor encoding failed.");
    return bytecode + encoded.slice(2);
  }

  function constructorArgs(step, addresses) {
    if (step.id === "factory" || step.id === "nftDescriptor") return [];
    if (step.id === "swapRouter" || step.id === "quoterV2") return [addresses.factory, WBNB];
    if (step.id === "tokenDescriptor") return [WBNB, NATIVE_CURRENCY_LABEL_BYTES];
    if (step.id === "positionManager") return [addresses.factory, WBNB, addresses.tokenDescriptor];
    throw new Error("Unknown deploy step " + step.id);
  }

  function creationData(step, addresses) {
    const contract = contracts[step.id];
    assertPinnedBytecode(step, contract.bytecode);
    let bytecode = contract.bytecode;
    if (step.link) {
      if (!addresses.nftDescriptor) throw new Error("NFTDescriptor is not deployed yet.");
      bytecode = linkLibrary(contract, addresses.nftDescriptor);
    } else if (bytecode.includes("__$")) {
      throw new Error(step.name + " still contains a library placeholder.");
    }
    return appendConstructor(bytecode, step.types, constructorArgs(step, addresses));
  }

  async function codeAt(provider, address) {
    let code = "0x";
    for (let attempt = 0; attempt < 5; attempt += 1) {
      code = await provider.getCode(address);
      if (nonEmptyCode(code)) return code;
      await sleep(400);
    }
    return code;
  }

  async function loadTx(provider, hash) {
    let tx = null;
    for (let attempt = 0; attempt < 5; attempt += 1) {
      tx = await provider.getTransaction(hash);
      if (tx) return tx;
      await sleep(400);
    }
    return null;
  }

  async function finishReceipt(provider, step, state, txHash, receipt, deployer, tx) {
    if (!receipt || Number(receipt.status) !== 1) {
      delete state.steps[step.id];
      saveState(state);
      throw new Error(step.name + " transaction reverted. Press Deploy all to try that step again.");
    }
    await assertChain();
    const sent = tx || await loadTx(provider, txHash);
    const sentChainId = chainIdOf(sent);
    if (sentChainId !== null && sentChainId !== 0n && sentChainId !== CHAIN_ID) {
      rejectSaved(state, step, "the transaction chain ID is not 56");
    }
    let verifiedReceipt = receipt;
    if (hasUnverifiedChainId(sent)) {
      await assertChain();
      verifiedReceipt = await provider.getTransactionReceipt(txHash);
      if (!verifiedReceipt || Number(verifiedReceipt.status) !== 1) {
        rejectSaved(state, step, "the transaction receipt was not confirmed with status 1 on chain ID 56");
      }
    }
    let deployed = verifiedReceipt.contractAddress || receipt.contractAddress;
    if (!deployed) {
      if (!sent || sent.to != null || !sent.from || sent.from.toLowerCase() !== deployer.toLowerCase()) {
        rejectSaved(state, step, "the receipt has no contract address from the connected account on chain ID 56");
      }
      deployed = ethers.getCreateAddress({ from: sent.from, nonce: sent.nonce });
    }
    deployed = ethers.getAddress(deployed);
    await assertChain();
    const code = await codeAt(provider, deployed);
    if (!nonEmptyCode(code)) {
      rejectSaved(state, step, "the address " + deployed + " has no code");
    }
    state.steps[step.id] = { address: deployed, txHash: txHash };
    assertDistinctHashes(state);
    saveState(state);
    return deployed;
  }

  async function waitForMined(tx, step, deployer, expectedData, state) {
    let watched = tx;
    if (tx.blockNumber == null && typeof tx.replaceableTransaction === "function") {
      const current = Number(await tx.provider.getBlockNumber());
      watched = tx.replaceableTransaction(current);
    }
    try {
      const receipt = await watched.wait(1, RECEIPT_WAIT_MS);
      return { receipt: receipt, hash: tx.hash, tx: tx };
    } catch (error) {
      if (error && error.code === "TIMEOUT") {
        const stopped = new Error(step.name + " is still pending (" + tx.hash + "). Check MetaMask, then press Deploy all to resume.");
        stopped.stepId = step.id;
        throw stopped;
      }
      if (error && error.code === "TRANSACTION_REPLACED" && error.reason === "repriced" && error.replacement && error.receipt) {
        const replacement = error.replacement;
        const accepted = sameNonce(replacement.nonce, tx.nonce)
          && BigInt(replacement.value || 0) === 0n
          && !txProblem(replacement, deployer, expectedData)
          && Number(error.receipt.status) === 1;
        if (accepted) {
          await assertChain();
          const nextHash = replacement.hash || error.hash;
          if (!isHexHash(nextHash)) rejectSaved(state, step, "the replacement transaction hash is unreadable");
          if (nextHash.toLowerCase() !== String(tx.hash).toLowerCase()) {
            const previous = state.steps[step.id];
            state.steps[step.id] = { address: null, txHash: nextHash };
            try {
              assertDistinctHashes(state);
            } catch (distinctError) {
              state.steps[step.id] = previous;
              saveState(state);
              throw distinctError;
            }
            saveState(state);
          }
          return { receipt: error.receipt, hash: nextHash, tx: replacement };
        }
      }
      if (error && error.code === "TRANSACTION_REPLACED") {
        const stopped = new Error(step.name + " was replaced in MetaMask (" + tx.hash + "). Check MetaMask, then press Deploy all to resume. Reset saved progress if that transaction was cancelled.");
        stopped.stepId = step.id;
        throw stopped;
      }
      if (error && error.code === "CALL_EXCEPTION") {
        delete state.steps[step.id];
        saveState(state);
        throw new Error(step.name + " transaction reverted. Press Deploy all to try that step again.");
      }
      throw error;
    }
  }

  async function recoverNextStep() {
    if (running || !contracts) return;
    setMessage("");
    let state;
    try {
      state = loadState();
    } catch (error) {
      setMessage(explain(error), true);
      return;
    }
    progress = state;
    const nextIndex = STEPS.findIndex(function (step) {
      const saved = state.steps[step.id];
      return !saved || !saved.address;
    });
    if (nextIndex < 0) {
      setMessage("All six contracts are already saved.");
      return;
    }
    const step = STEPS[nextIndex];
    const defaultHash = (state.steps[step.id] && state.steps[step.id].txHash) || "";
    const input = window.prompt(
      "Enter the BNB Chain transaction hash for step " + (nextIndex + 1) + " (" + step.name + "):",
      defaultHash
    );
    if (input == null) return;
    const txHash = input.trim();
    if (!isHexHash(txHash)) {
      setMessage("That is not a valid transaction hash (0x followed by 64 hex characters).", true);
      return;
    }
    setBusy(true);
    try {
      assertConstants();
      await assertChain();
      const accounts = await window.ethereum.request({ method: "eth_requestAccounts" });
      if (!accounts || !accounts[0]) throw new Error("The wallet did not return an account.");
      const account = ethers.getAddress(accounts[0]);
      if (state.deployer && state.deployer !== account) {
        throw new Error("Saved progress belongs to " + state.deployer + ". Switch to that account, or reset saved progress.");
      }
      const provider = new ethers.BrowserProvider(window.ethereum);
      const signer = await provider.getSigner();
      if (ethers.getAddress(await signer.getAddress()) !== account) {
        throw new Error("The signing account does not match the connected account.");
      }
      for (let i = 0; i < nextIndex; i += 1) {
        const prior = state.steps[STEPS[i].id];
        if (prior && prior.txHash && prior.txHash.toLowerCase() === txHash.toLowerCase()) {
          throw new Error("That transaction hash is already used by " + STEPS[i].name + ".");
        }
      }
      const addresses = {};
      for (let i = 0; i < nextIndex; i += 1) {
        addresses[STEPS[i].id] = state.steps[STEPS[i].id].address;
      }
      const expected = creationData(step, addresses);
      const nodes = stepEls.get(step.id);
      nodes.status.textContent = "Checking the transaction on BNB Chain.";
      await assertChain();
      const tx = await loadTx(provider, txHash);
      const problem = txProblem(tx, account, expected);
      if (problem) throw new Error(step.name + " cannot be recovered: " + problem + ".");
      const receipt = await provider.getTransactionReceipt(txHash);
      if (!receipt || Number(receipt.status) !== 1) {
        throw new Error(step.name + " cannot be recovered: the transaction did not succeed on BNB Chain.");
      }
      if (!receipt.contractAddress) {
        throw new Error(step.name + " cannot be recovered: the receipt has no contract address.");
      }
      const deployed = ethers.getAddress(receipt.contractAddress);
      await assertChain();
      const code = await codeAt(provider, deployed);
      if (!nonEmptyCode(code)) {
        throw new Error(step.name + " cannot be recovered: the address " + deployed + " has no code.");
      }
      state.deployer = account;
      state.steps[step.id] = { address: deployed, txHash: txHash };
      assertDistinctHashes(state);
      saveState(state);
      renderAll();
      renderStep(step, "Recovered from chain.");
      setMessage(step.name + " recovered at " + deployed + ". Press Deploy all to continue.");
    } catch (error) {
      setMessage(explain(error), true);
      renderAll();
    } finally {
      setBusy(false);
      refreshWallet();
    }
  }

  async function deployAll() {
    if (running || !contracts) return;
    setMessage("");
    setBusy(true);
    try {
      assertConstants();
      await assertChain();
      const accounts = await window.ethereum.request({ method: "eth_requestAccounts" });
      if (!accounts || !accounts[0]) throw new Error("The wallet did not return an account.");
      const account = ethers.getAddress(accounts[0]);
      const state = loadState();
      progress = state;
      if (state.deployer && state.deployer !== account) {
        throw new Error("Saved progress belongs to " + state.deployer + ". Switch to that account, or reset saved progress.");
      }
      const provider = new ethers.BrowserProvider(window.ethereum);
      const signer = await provider.getSigner();
      if (ethers.getAddress(await signer.getAddress()) !== account) {
        throw new Error("The signing account does not match the connected account.");
      }
      assertDistinctHashes(state);
      const addresses = {};
      for (let index = 0; index < STEPS.length; index += 1) {
        const step = STEPS[index];
        const nodes = stepEls.get(step.id);
        const saved = state.steps[step.id];
        const expected = creationData(step, addresses);
        if (saved && saved.address) {
          await assertChain();
          nodes.status.textContent = "Checking the saved transaction.";
          const tx = await loadTx(provider, saved.txHash);
          const problem = txProblem(tx, account, expected);
          if (problem) rejectSaved(state, step, problem);
          const receipt = await provider.getTransactionReceipt(saved.txHash);
          const receiptError = receiptProblem(receipt, saved.address);
          if (receiptError) rejectSaved(state, step, receiptError);
          await assertChain();
          const code = await codeAt(provider, saved.address);
          if (!nonEmptyCode(code)) rejectSaved(state, step, "the saved address has no code");
          addresses[step.id] = saved.address;
          renderStep(step, "Already deployed. Skipped.");
          continue;
        }
        let pendingHash = saved && saved.txHash;
        let justSent = false;
        let sentTx = null;
        if (!pendingHash) {
          await assertChain();
          nodes.status.textContent = "Estimating gas.";
          const gas = await provider.estimateGas({ from: account, data: expected });
          nodes.gas.textContent = "Estimated gas: " + gas.toLocaleString("en-US");
          await paint();
          await assertChain();
          const current = await window.ethereum.request({ method: "eth_accounts" });
          if (!current || ethers.getAddress(current[0]) !== account) {
            throw new Error("The wallet account changed. Press Deploy all again with the same account.");
          }
          nodes.status.textContent = "Estimated gas: " + gas.toLocaleString("en-US") + ". Confirm the transaction in MetaMask.";
          sentTx = await signer.sendTransaction({ data: expected, chainId: 56 });
          pendingHash = sentTx.hash;
          if (!isHexHash(pendingHash)) throw new Error("The wallet did not return a transaction hash.");
          state.deployer = account;
          state.steps[step.id] = { address: null, txHash: pendingHash };
          saveState(state);
          assertDistinctHashes(state);
          justSent = true;
          renderStep(step);
        }
        const pending = sentTx || await loadTx(provider, pendingHash);
        if (!pending) {
          if (justSent) {
            const missing = new Error(step.name + " was submitted (" + pendingHash + "). Check MetaMask, then press Deploy all to resume.");
            missing.stepId = step.id;
            throw missing;
          }
          rejectSaved(state, step, "transaction " + pendingHash + " was not found");
        }
        const pendingProblem = txProblem(pending, account, expected);
        if (pendingProblem) rejectSaved(state, step, pendingProblem);
        let mined;
        const existingReceipt = !justSent ? await provider.getTransactionReceipt(pendingHash) : null;
        if (existingReceipt) {
          await assertChain();
          mined = { receipt: existingReceipt, hash: pendingHash, tx: pending };
        } else {
          nodes.status.textContent = "Waiting for the receipt.";
          await assertChain();
          mined = await waitForMined(pending, step, account, expected, state);
        }
        const deployed = await finishReceipt(provider, step, state, mined.hash, mined.receipt, account, mined.tx);
        addresses[step.id] = deployed;
        renderStep(step, existingReceipt ? "Recovered from chain." : "Confirmed.");
      }
      renderResults();
      setMessage("All six contracts are deployed. No further transactions were sent.");
    } catch (error) {
      setMessage(explain(error), true);
      renderAll();
      if (error && error.stepId && stepEls.has(error.stepId)) {
        stepEls.get(error.stepId).status.textContent = explain(error);
      }
    } finally {
      setBusy(false);
      refreshWallet();
    }
  }

  function onReset() {
    if (running) return;
    const ok = window.confirm(
      "Reset saved progress? This deletes the addresses and transaction hashes stored in this browser. Contracts already deployed on BNB Chain stay there."
    );
    if (!ok) return;
    localStorage.removeItem(STORAGE_KEY);
    progress = emptyState();
    stepEls.forEach(function (nodes) {
      nodes.status.textContent = "Waiting.";
      nodes.gas.textContent = "";
      nodes.detail.textContent = "";
    });
    resultsEl.hidden = true;
    summaryEl.textContent = "";
    recoverButton.disabled = !contracts || !chainOk;
    setMessage("Saved progress was reset.");
  }

  async function init() {
    if (!window.ethers || !window.ethers.BrowserProvider || !window.ethers.AbiCoder) {
      throw new Error("The ethers library did not load. From the repository root run python3 -m http.server 8765 --bind 127.0.0.1 --directory tools/v3-deployer and reload.");
    }
    assertConstants();
    buildList();
    const response = await fetch("./bytecode.json", { cache: "no-store" });
    if (!response.ok) throw new Error("Could not load bytecode.json.");
    contracts = assertBytecodeFile(await response.json());
    compilerEl.textContent = "Bytecode from solc " + "0.7.6+commit.7338295f" + ", EVM istanbul, bytecode hash none.";
    progress = loadState();
    renderAll();
    if (window.ethereum && window.ethereum.on) {
      window.ethereum.on("chainChanged", refreshWallet);
      window.ethereum.on("accountsChanged", refreshWallet);
    }
    await refreshWallet();
  }

  init().catch(function (error) {
    setMessage(explain(error), true);
    deployButton.disabled = true;
    recoverButton.disabled = true;
  });
})();
