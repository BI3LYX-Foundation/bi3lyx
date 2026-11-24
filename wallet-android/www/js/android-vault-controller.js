(() => {
  const api = window.bi3Wallet;
  let walletUnlocked = false;

  function addPasswordField(parent, id, labelText, autocomplete) {
    const label = document.createElement("label");
    label.htmlFor = id;
    label.textContent = labelText;
    const input = document.createElement("input");
    input.id = id;
    input.type = "password";
    input.autocomplete = autocomplete;
    input.minLength = 12;
    parent.append(label, input);
    return input;
  }

  function addSetupControls() {
    const createButton = document.getElementById("create");
    const createPassword = addPasswordField(
      createButton.parentElement,
      "vault-password-create",
      "Mot de passe du portefeuille local (12 caractères minimum)",
      "new-password",
    );
    const createHelp = document.createElement("p");
    createHelp.className = "field-help";
    createHelp.textContent =
      "Nécessaire pour déverrouiller ce portefeuille sur cet appareil. En cas d’oubli, restaurez votre phrase de récupération.";
    createButton.parentElement.insertBefore(createPassword.previousElementSibling, createButton);
    createButton.parentElement.insertBefore(createPassword, createButton);
    createButton.parentElement.insertBefore(createHelp, createButton);

    const restoreButton = document.getElementById("restore-phrase");
    const restorePassword = addPasswordField(
      restoreButton.parentElement,
      "vault-password-restore",
      "Mot de passe du portefeuille local (12 caractères minimum)",
      "new-password",
    );
    restoreButton.parentElement.insertBefore(restorePassword.previousElementSibling, restoreButton);
    restoreButton.parentElement.insertBefore(restorePassword, restoreButton);

    const unlockCard = document.createElement("section");
    unlockCard.className = "card setup-card";
    const step = document.createElement("span");
    step.className = "step-label";
    step.textContent = "PORTEFEUILLE EXISTANT SUR CET APPAREIL";
    const heading = document.createElement("h2");
    heading.textContent = "Déverrouiller";
    const vaultSelectLabel = document.createElement("label");
    vaultSelectLabel.htmlFor = "vault-list";
    vaultSelectLabel.textContent = "Portefeuille local chiffré";
    const vaultList = document.createElement("select");
    vaultList.id = "vault-list";
    const password = addPasswordField(
      unlockCard,
      "vault-password-unlock",
      "Mot de passe local",
      "current-password",
    );
    const unlockButton = document.createElement("button");
    unlockButton.type = "button";
    unlockButton.className = "button secondary full-width";
    unlockButton.textContent = "Déverrouiller le portefeuille";
    const status = document.createElement("p");
    status.id = "vault-status";
    status.className = "field-help";
    status.setAttribute("role", "status");
    unlockCard.prepend(step, heading, vaultSelectLabel, vaultList);
    unlockCard.append(unlockButton, status);
    document.querySelector("#setup .setup-grid").append(unlockCard);

    async function refreshVaults() {
      try {
        const vaults = await api.listVaults();
        vaultList.replaceChildren();
        for (const vault of vaults) {
          const option = document.createElement("option");
          option.value = vault.name;
          option.textContent = vault.network === "main" ? "Mainnet expérimental" : "Regtest";
          vaultList.append(option);
        }
        if (vaults.length === 0) {
          const option = document.createElement("option");
          option.value = "";
          option.textContent = "Aucun portefeuille local";
          vaultList.append(option);
        }
        unlockButton.disabled = vaults.length === 0;
        status.textContent = "";
      } catch (error) {
        status.textContent = error instanceof Error ? error.message : "Impossible de lire les portefeuilles locaux.";
      }
    }

    unlockButton.addEventListener("click", async () => {
      try {
        if (!vaultList.value) throw new Error("Aucun portefeuille local à déverrouiller.");
        const summary = await api.unlock(vaultList.value, password.value);
        password.value = "";
        walletUnlocked = true;
        status.textContent = "";
        window.dispatchEvent(new CustomEvent("bi3lyx-vault-unlocked", { detail: summary }));
      } catch (error) {
        password.value = "";
        status.textContent = error instanceof Error ? error.message : "Impossible de déverrouiller le portefeuille.";
      }
    });

    window.addEventListener("bi3lyx-ready", refreshVaults);
    window.addEventListener("bi3lyx-refresh-vaults", refreshVaults);
    return { createPassword, restorePassword };
  }

  const { createPassword, restorePassword } = addSetupControls();

  async function lockWallet() {
    if (!walletUnlocked) return;
    try {
      await api.lock();
      walletUnlocked = false;
      window.dispatchEvent(new Event("bi3lyx-wallet-locked"));
    } catch (error) {
      const status = document.getElementById("status");
      status.textContent = error instanceof Error ? error.message : "Impossible de verrouiller le portefeuille.";
      status.className = "toast error";
    }
  }

  const lockButton = document.createElement("button");
  lockButton.type = "button";
  lockButton.className = "button secondary full-width";
  lockButton.textContent = "Verrouiller ce portefeuille";
  lockButton.addEventListener("click", () => void lockWallet());
  document.querySelector("#security .security-panel").append(lockButton);

  window.bi3Wallet = Object.freeze({
    ...api,
    create: async (network, passphrase) => {
      try {
        const result = await api.create(network, passphrase, createPassword.value);
        walletUnlocked = true;
        return result;
      } finally {
        createPassword.value = "";
      }
    },
    restoreMnemonic: async (mnemonic, network, passphrase) => {
      try {
        const result = await api.restoreMnemonic(
          mnemonic,
          network,
          passphrase,
          restorePassword.value,
        );
        walletUnlocked = true;
        return result;
      } finally {
        restorePassword.value = "";
      }
    },
    restoreBackup: async (...args) => {
      const result = await api.restoreBackup(...args);
      walletUnlocked = true;
      return result;
    },
    lock: lockWallet,
  });

  document.addEventListener("pause", () => void lockWallet(), false);
})();
