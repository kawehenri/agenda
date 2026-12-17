import { isSupabaseConfigured } from "../config.js";
import { showToast } from "../ui/toast.js";
import {
  clearAuthCallbackError,
  consumeAuthCallbackError,
  linkProvider,
  linkedProviders,
  requestPasswordReset,
  signIn,
  signInWithProvider,
  signUp,
  updatePassword,
} from "./session.js";

function googleIcon() {
  return `<svg viewBox="0 0 18 18" aria-hidden="true">
    <path fill="#4285F4" d="M17.64 9.2c0-.637-.057-1.251-.164-1.84H9v3.481h4.844c-.209 1.125-.843 2.078-1.796 2.717v2.258h2.908c1.702-1.567 2.684-3.875 2.684-6.616z"/>
    <path fill="#34A853" d="M9 18c2.43 0 4.467-.806 5.956-2.18l-2.908-2.259c-.806.54-1.837.86-3.048.86-2.344 0-4.328-1.584-5.036-3.711H.957v2.332C2.438 15.983 5.482 18 9 18z"/>
    <path fill="#FBBC05" d="M3.964 10.71A5.41 5.41 0 0 1 3.682 9c0-.593.102-1.17.282-1.71V4.958H.957A8.996 8.996 0 0 0 0 9c0 1.452.348 2.827.957 4.042l3.007-2.332z"/>
    <path fill="#EA4335" d="M9 3.58c1.321 0 2.508.454 3.44 1.345l2.582-2.58C13.463.891 11.426 0 9 0 5.482 0 2.438 2.017.957 4.958L3.964 7.29C4.672 5.163 6.656 3.58 9 3.58z"/>
  </svg>`;
}

/**
 * @param {HTMLElement} root
 * @param {{ onSuccess: () => void }} handlers
 */
export function renderAuthScreen(root, { onSuccess }) {
  root.hidden = false;
  root.innerHTML = `
    <div class="auth-card">
      <p class="auth-card__mark">Agenda</p>
      <h1 class="auth-card__title">Sua conta</h1>
      <p class="auth-card__lead">Compromissos, kanban e contas ficam ligados ao seu usuário.</p>
      <div class="auth-tabs" role="tablist">
        <button type="button" class="auth-tabs__btn" data-tab="signin" role="tab" aria-selected="true">Entrar</button>
        <button type="button" class="auth-tabs__btn" data-tab="signup" role="tab" aria-selected="false">Criar conta</button>
      </div>
      ${
        isSupabaseConfigured()
          ? ""
          : `<p class="auth-card__note">Supabase ainda não configurado. Preencha <code>js/config.js</code> depois da Etapa 2. A tela já está pronta.</p>`
      }
      <div class="auth-social">
        <button type="button" class="auth-social__btn auth-social__btn--google" data-provider="google">
          ${googleIcon()}
          <span class="auth-social__label">Continuar com Google</span>
        </button>
      </div>
      <div class="auth-divider">ou</div>
      <form class="form-grid" id="auth-form" novalidate>
        <div class="field">
          <label for="auth-email">E-mail</label>
          <input id="auth-email" name="email" type="email" autocomplete="username" required />
        </div>
        <div class="field">
          <label for="auth-password">Senha</label>
          <input id="auth-password" name="password" type="password" autocomplete="current-password" minlength="6" required />
        </div>
        <p class="form-error" id="auth-error" hidden></p>
        <button type="submit" class="btn btn--primary" id="auth-submit">Entrar</button>
      </form>
      <button type="button" class="btn btn--text" id="auth-forgot">Esqueci a senha</button>
      <p class="auth-card__note"><a href="./privacidade.html">Política de privacidade</a></p>
    </div>
  `;

  const form = /** @type {HTMLFormElement} */ (root.querySelector("#auth-form"));
  const errorEl = /** @type {HTMLElement} */ (root.querySelector("#auth-error"));
  const submit = /** @type {HTMLButtonElement} */ (root.querySelector("#auth-submit"));
  const socialButtons = [...root.querySelectorAll("[data-provider]")];
  let mode = "signin";
  let socialBusy = false;

  const showError = (message) => {
    errorEl.hidden = !message;
    errorEl.textContent = message || "";
  };

  const callbackError = consumeAuthCallbackError();
  if (callbackError) showError(callbackError);

  const setSocialBusy = (busy, active) => {
    socialBusy = busy;
    socialButtons.forEach((button) => {
      button.disabled = busy;
      button.setAttribute("aria-busy", busy && button === active ? "true" : "false");
    });
    submit.disabled = busy;
  };

  root.querySelectorAll(".auth-tabs__btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      mode = /** @type {HTMLElement} */ (btn).dataset.tab || "signin";
      root.querySelectorAll(".auth-tabs__btn").forEach((tab) => {
        tab.setAttribute("aria-selected", tab === btn ? "true" : "false");
      });
      submit.textContent = mode === "signup" ? "Criar conta" : "Entrar";
      const password = /** @type {HTMLInputElement} */ (root.querySelector("#auth-password"));
      password.autocomplete = mode === "signup" ? "new-password" : "current-password";
      showError("");
    });
  });

  socialButtons.forEach((button) => {
    button.addEventListener("click", async () => {
      if (socialBusy) return;
      const provider = "google";
      const label = button.querySelector(".auth-social__label");
      const previous = label?.textContent || "";
      showError("");
      setSocialBusy(true, button);
      if (label) label.textContent = "Conectando…";
      try {
        await signInWithProvider(provider);
      } catch (err) {
        if (label) label.textContent = previous;
        setSocialBusy(false, button);
        showError(err instanceof Error ? err.message : "Não foi possível autenticar. Tente de novo.");
      }
    });
  });

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const email = String(new FormData(form).get("email") || "").trim();
    const password = String(new FormData(form).get("password") || "");
    if (socialBusy) return;
    if (!email || password.length < 6) {
      showError("Informe e-mail e uma senha com pelo menos 6 caracteres.");
      return;
    }
    submit.disabled = true;
    socialButtons.forEach((button) => {
      button.disabled = true;
    });
    try {
      if (mode === "signup") {
        const result = await signUp(email, password);
        if (!result.session) {
          showError("Conta criada. Confirme o e-mail se o projeto exigir, e depois entre.");
          return;
        }
      } else {
        await signIn(email, password);
      }
      showError("");
      onSuccess();
    } catch (err) {
      showError(err instanceof Error ? err.message : "Não foi possível autenticar.");
    } finally {
      submit.disabled = socialBusy;
      if (!socialBusy) {
        socialButtons.forEach((button) => {
          button.disabled = false;
        });
      }
    }
  });

  root.querySelector("#auth-forgot")?.addEventListener("click", async () => {
    const email = String(/** @type {HTMLInputElement} */ (root.querySelector("#auth-email")).value || "").trim();
    if (!email) {
      showError("Informe o e-mail para receber o link de recuperação.");
      return;
    }
    try {
      await requestPasswordReset(email);
      showError("Se o e-mail existir, o link de recuperação foi enviado.");
    } catch (err) {
      showError(err instanceof Error ? err.message : "Não foi possível enviar o e-mail.");
    }
  });
}

export function hideAuthScreen(root) {
  clearAuthCallbackError();
  root.hidden = true;
  root.innerHTML = "";
}

export function openPasswordDialog() {
  const host = document.getElementById("modal-root");
  if (!host) return;
  const backdrop = document.createElement("div");
  backdrop.className = "modal-backdrop is-open";
  backdrop.innerHTML = `
    <div class="modal" role="dialog" aria-modal="true" aria-labelledby="pwd-title">
      <h2 class="modal__title" id="pwd-title">Nova senha</h2>
      <form class="form-grid" id="pwd-form">
        <div class="field">
          <label for="pwd-new">Senha</label>
          <input id="pwd-new" name="password" type="password" minlength="6" autocomplete="new-password" required />
        </div>
        <p class="form-error" id="pwd-error" hidden></p>
        <div class="modal__actions">
          <span></span>
          <div style="display:flex;gap:0.5rem;margin-left:auto">
            <button type="button" class="btn btn--ghost" data-action="cancel">Cancelar</button>
            <button type="submit" class="btn btn--primary">Salvar</button>
          </div>
        </div>
      </form>
    </div>
  `;
  const close = () => backdrop.remove();
  backdrop.addEventListener("click", (event) => {
    if (event.target === backdrop) close();
  });
  backdrop.querySelector('[data-action="cancel"]')?.addEventListener("click", close);
  backdrop.querySelector("#pwd-form")?.addEventListener("submit", async (event) => {
    event.preventDefault();
    const password = String(new FormData(/** @type {HTMLFormElement} */ (event.currentTarget)).get("password") || "");
    const errorEl = /** @type {HTMLElement} */ (backdrop.querySelector("#pwd-error"));
    if (password.length < 6) {
      errorEl.hidden = false;
      errorEl.textContent = "Use pelo menos 6 caracteres.";
      return;
    }
    try {
      await updatePassword(password);
      close();
      showToast("Senha atualizada.");
    } catch (err) {
      errorEl.hidden = false;
      errorEl.textContent = err instanceof Error ? err.message : "Não foi possível trocar a senha.";
    }
  });
  host.appendChild(backdrop);
}

export async function openAccountsDialog() {
  const host = document.getElementById("modal-root");
  if (!host || host.querySelector("[data-dialog='accounts']")) return;

  const backdrop = document.createElement("div");
  backdrop.className = "modal-backdrop is-open";
  backdrop.dataset.dialog = "accounts";
  backdrop.innerHTML = `
    <div class="modal" role="dialog" aria-modal="true" aria-labelledby="accounts-title">
      <h2 class="modal__title" id="accounts-title">Contas</h2>
      <p class="auth-card__lead">O Google entra na mesma conta. Defina uma senha pelo botão Senha se quiser usar e-mail e senha.</p>
      <div class="account-links" id="accounts-list">
        <p class="auth-card__lead">Carregando…</p>
      </div>
      <p class="form-error" id="accounts-error" hidden></p>
      <div class="modal__actions">
        <span></span>
        <button type="button" class="btn btn--ghost" data-action="close">Fechar</button>
      </div>
    </div>
  `;
  const close = () => backdrop.remove();
  backdrop.addEventListener("click", (event) => {
    if (event.target === backdrop) close();
  });
  backdrop.querySelector("[data-action='close']")?.addEventListener("click", close);
  host.appendChild(backdrop);

  const list = /** @type {HTMLElement} */ (backdrop.querySelector("#accounts-list"));
  const errorEl = /** @type {HTMLElement} */ (backdrop.querySelector("#accounts-error"));
  const showError = (message) => {
    errorEl.hidden = !message;
    errorEl.textContent = message || "";
  };

  let providers = [];
  try {
    providers = await linkedProviders();
  } catch (err) {
    list.innerHTML = "";
    showError(err instanceof Error ? err.message : "Não foi possível consultar as contas vinculadas.");
    return;
  }

  const rows = [{ id: "google", label: "Google" }];
  list.innerHTML = rows
    .map((row) => {
      const linked = providers.includes(row.id);
      return `<div class="account-links__row">
        <span>${row.label}</span>
        <button type="button" class="btn btn--ghost" data-link="${row.id}" ${linked ? "disabled" : ""}>
          ${linked ? "Vinculada" : "Vincular"}
        </button>
      </div>`;
    })
    .join("");

  list.querySelectorAll("[data-link]").forEach((button) => {
    button.addEventListener("click", async () => {
      const provider = "google";
      const control = /** @type {HTMLButtonElement} */ (button);
      if (control.disabled) return;
      showError("");
      list.querySelectorAll("[data-link]").forEach((item) => {
        item.disabled = true;
      });
      control.textContent = "Conectando…";
      control.setAttribute("aria-busy", "true");
      try {
        await linkProvider(provider);
      } catch (err) {
        control.textContent = "Vincular";
        control.setAttribute("aria-busy", "false");
        list.querySelectorAll("[data-link]").forEach((item) => {
          if (item.textContent !== "Vinculada") item.disabled = false;
        });
        showError(err instanceof Error ? err.message : "Não foi possível vincular.");
      }
    });
  });
}

