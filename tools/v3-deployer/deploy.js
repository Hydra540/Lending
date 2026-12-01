// Local Uniswap V3 deployer for BNB Chain (chain ID 56).
// Signs only with window.ethereum. Creation bytecode comes from ./bytecode.json.

(function () {
  "use strict";

  const CHAIN_ID = 56n;
  const WBNB = "0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c";
  const NATIVE_CURRENCY_LABEL_BYTES =
    "0x424e420000000000000000000000000000000000000000000000000000000000";
  const STORAGE_KEY = "sonevibe.uniswap-v3.bnb.56";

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

  const deployButton = document.getElementById("deploy");
  const resetButton = document.getElementById("reset");
  const downloadButton = document.getElementById("download");
  const stepsEl = document.getElementById("steps");
  const messageEl = document.getElementById("message");
  const walletEl = document.getElementById("wallet");
  const compilerEl = document.getElementById("compiler");
  const resultsEl = document.getElementById("results");
  const summaryEl = document.getElementById("summary");

  const stepEls = new Map();
  let contracts = null;
  let progress = emptyState();
  let running = false;
  let chainOk = false;

  resetButton.addEventListener("click", onReset);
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
    if (!running) deployButton.disabled = !contracts || !chainOk;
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
      await new Promise(function (resolve) {
        setTimeout(resolve, 400);
      });
    }
    return code;
  }

  async function finishReceipt(provider, step, state, txHash, receipt) {
    if (!receipt || Number(receipt.status) !== 1) {
      delete state.steps[step.id];
      saveState(state);
      throw new Error(step.name + " transaction reverted. Press Deploy all to try that step again.");
    }
    let deployed = receipt.contractAddress;
    if (!deployed) {
      const sent = await provider.getTransaction(txHash);
      deployed = ethers.getCreateAddress({ from: sent.from, nonce: sent.nonce });
    }
    deployed = ethers.getAddress(deployed);
    await assertChain();
    const code = await codeAt(provider, deployed);
    if (!nonEmptyCode(code)) {
      throw new Error(step.name + " at " + deployed + " has no code. The step was not marked finished.");
    }
    state.steps[step.id] = { address: deployed, txHash: txHash };
    saveState(state);
    return deployed;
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
      const addresses = {};
      for (let index = 0; index < STEPS.length; index += 1) {
        const step = STEPS[index];
        const nodes = stepEls.get(step.id);
        const saved = state.steps[step.id];
        if (saved && saved.address) {
          await assertChain();
          nodes.status.textContent = "Checking code already on chain.";
          const code = await codeAt(provider, saved.address);
          if (!nonEmptyCode(code)) {
            throw new Error(step.name + " was saved at " + saved.address + ", but that address has no code. This page will not deploy it again. Reset saved progress if you want a new deployment.");
          }
          addresses[step.id] = saved.address;
          renderStep(step, "Already deployed. Skipped.");
          continue;
        }
        let txHash = saved && saved.txHash;
        if (!txHash) {
          await assertChain();
          const data = creationData(step, addresses);
          nodes.status.textContent = "Estimating gas.";
          const gas = await provider.estimateGas({ from: account, data: data });
          nodes.gas.textContent = "Estimated gas: " + gas.toLocaleString("en-US");
          await paint();
          await assertChain();
          const current = await window.ethereum.request({ method: "eth_accounts" });
          if (!current || ethers.getAddress(current[0]) !== account) {
            throw new Error("The wallet account changed. Press Deploy all again with the same account.");
          }
          nodes.status.textContent = "Estimated gas: " + gas.toLocaleString("en-US") + ". Confirm the transaction in MetaMask.";
          const tx = await signer.sendTransaction({ data: data });
          txHash = tx.hash;
          if (!isHexHash(txHash)) throw new Error("The wallet did not return a transaction hash.");
          state.deployer = account;
          state.steps[step.id] = { address: null, txHash: txHash };
          saveState(state);
          renderStep(step);
        }
        nodes.status.textContent = "Waiting for the receipt.";
        await assertChain();
        const receipt = await provider.waitForTransaction(txHash);
        const deployed = await finishReceipt(provider, step, state, txHash, receipt);
        addresses[step.id] = deployed;
        renderStep(step, "Confirmed.");
      }
      renderResults();
      setMessage("All six contracts are deployed. No further transactions were sent.");
    } catch (error) {
      setMessage(explain(error), true);
      renderAll();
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
    setMessage("Saved progress was reset.");
  }

  async function init() {
    if (!window.ethers || !window.ethers.BrowserProvider || !window.ethers.AbiCoder) {
      throw new Error("The ethers library did not load. Serve this folder with python3 -m http.server and reload.");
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
  });
})();
