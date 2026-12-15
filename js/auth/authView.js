import { isSupabaseConfigured } from "../config.js";
import { showToast } from "../ui/toast.js";
import { requestPasswordReset, signIn, signUp, updatePassword } from "./session.js";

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
    </div>
  `;

  const form = /** @type {HTMLFormElement} */ (root.querySelector("#auth-form"));
  const errorEl = /** @type {HTMLElement} */ (root.querySelector("#auth-error"));
  const submit = /** @type {HTMLButtonElement} */ (root.querySelector("#auth-submit"));
  let mode = "signin";

  const showError = (message) => {
    errorEl.hidden = !message;
    errorEl.textContent = message || "";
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

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const email = String(new FormData(form).get("email") || "").trim();
    const password = String(new FormData(form).get("password") || "");
    if (!email || password.length < 6) {
      showError("Informe e-mail e uma senha com pelo menos 6 caracteres.");
      return;
    }
    submit.disabled = true;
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
      submit.disabled = false;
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

