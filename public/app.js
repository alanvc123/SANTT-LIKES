const supabaseClient = window.supabase.createClient(
  "https://euovddbxnbxaewqofbjk.supabase.co",
  "sb_publishable_JgrbuuV0bU7lb6v_cV4t3Q_XYcPx40n"
);
const panel = document.getElementById("requestPanel");
const panelTitle = document.getElementById("panelTitle");
const panelDescription = document.getElementById("panelDescription");
const form = document.getElementById("requestForm");
const playerId = document.getElementById("playerId");
const feedback = document.getElementById("feedback");
const submitButton = document.getElementById("submitButton");

let selectedService = null;
let selectedPackage = null;
document.getElementById("freeButton").addEventListener("click", () => openService("free"));
document.getElementById("paidButton").addEventListener("click", () => {
  const packages = document.getElementById("paidPackages");
  packages.hidden = false;
  packages.scrollIntoView({ behavior: "smooth", block: "start" });
});

function openService(service) {
  selectedService = service;
  panel.hidden = false;
  feedback.textContent = "";
  form.reset();

  const emailField = document.getElementById("emailField");
  const buyerEmail = document.getElementById("buyerEmail");

  emailField.hidden = service !== "paid";
  buyerEmail.required = service === "paid";

  if (service === "free") {
    panelTitle.textContent = "Likes grátis";
    panelDescription.textContent =
      "Você poderá solicitar até 200 likes a cada 24 horas por jogador.";
    submitButton.textContent = "SOLICITAR LIKES";
  } else {
    panelTitle.textContent = "Likes premium";
    panelDescription.textContent =
      "Escolha seu pacote e informe seu e-mail para o pagamento.";
    submitButton.textContent = "CONTINUAR";
  }

  panel.scrollIntoView({ behavior: "smooth", block: "start" });
}

form.addEventListener("submit", async function (event) {
  event.preventDefault();

  const id = playerId.value.trim();

  if (!/^[0-9]{5,20}$/.test(id)) {
    feedback.textContent = "Digite um ID válido, usando apenas números.";
    return;
  }

  if (selectedService === "paid") {
  const email = document.getElementById("buyerEmail").value.trim();

  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    feedback.textContent = "Digite um e-mail válido para continuar.";
    return;
  }

  if (!selectedPackage || !selectedPackage.key) {
    feedback.textContent = "Escolha um pacote.";
    return;
  }

  submitButton.disabled = true;
  submitButton.textContent = "CRIANDO PAGAMENTO...";
  feedback.textContent = "";

  try {
    const response = await fetch("/api/create-payment", {
      method: "POST",
      headers: {
  "Content-Type": "application/json",
  "Authorization": `Bearer ${(await supabaseClient.auth.getSession()).data.session?.access_token || ""}`
},
      body: JSON.stringify({
        playerId: id,
        email: email,
        package: selectedPackage.key
      })
    });

    const result = await response.json();

    if (!response.ok || !result.success || !result.checkoutUrl) {
      feedback.textContent =
        result.message || "Não foi possível criar o pagamento.";
      submitButton.disabled = false;
      submitButton.textContent = "CONTINUAR";
      return;
    }

    window.location.href = result.checkoutUrl;

  } catch (error) {
    feedback.textContent = "Erro de conexão. Tente novamente.";
    submitButton.disabled = false;
    submitButton.textContent = "CONTINUAR";
  }

  return;
}

  if (selectedService !== "free") return;

  submitButton.disabled = true;
  submitButton.textContent = "ENVIANDO...";
  feedback.textContent = "";

  try {
    const response = await fetch("/api/free-requests", {
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify({ playerId: id })
    });

    const result = await response.json();

    feedback.textContent = result.message ||
      "Não foi possível processar sua solicitação.";

    feedback.style.color = result.success ? "#20e58a" : "#f5c66c";

  } catch (error) {
    feedback.textContent = "Erro de conexão. Tente novamente.";
    feedback.style.color = "#f5c66c";
  } finally {
    submitButton.disabled = false;
    submitButton.textContent = "SOLICITAR LIKES";
  }
});
const packageDetails = {
  start: { name: "START", likes: "100 likes", price: "R$ 2,00" },
  bronze: { name: "BRONZE", likes: "250 likes", price: "R$ 4,00" },
  prata: { name: "PRATA", likes: "500 likes", price: "R$ 7,00" },
  ouro: { name: "OURO", likes: "1.000 likes", price: "R$ 12,00" },
  diamante: { name: "DIAMANTE", likes: "2.000 likes", price: "R$ 20,00" }
};

document.getElementById("paidPackages").addEventListener("click", (event) => {
  const button = event.target.closest("[data-package]");
  if (!button) return;

  const selected = packageDetails[button.dataset.package];
  if (!selected) return;

  selectedPackage = {
  ...selected,
  key: button.dataset.package
};
  openService("paid");

  panelTitle.textContent = "PACOTE " + selected.name;
  panelDescription.textContent =
    selected.likes + " por " + selected.price + ". Informe seu ID do Free Fire.";

  submitButton.textContent = "CONTINUAR";
  panel.scrollIntoView({ behavior: "smooth", block: "start" });
});

// ATUALIZAR TELA DA CONTA
function updateAccountUI(session) {
  const loggedIn = document.getElementById("loggedInPanel");
  const accountEmail = document.getElementById("accountEmail");
  const registerForm = document.getElementById("registerForm");
  const loginForm = document.getElementById("loginForm");

  if (session) {
    loggedIn.hidden = false;
    accountEmail.textContent = session.user.email || "";
    registerForm.hidden = true;
    loginForm.hidden = true;
  } else {
    loggedIn.hidden = true;
    accountEmail.textContent = "";
    registerForm.hidden = false;
    loginForm.hidden = false;
  }
}

// CADASTRO DE CLIENTES
document.getElementById("registerForm").addEventListener("submit", async (event) => {
  event.preventDefault();

  const name = document.getElementById("registerName").value.trim();
  const email = document.getElementById("registerEmail").value.trim();
  const password = document.getElementById("registerPassword").value;
  const message = document.getElementById("accountFeedback");

  message.textContent = "Criando sua conta...";

  const { data, error } = await supabaseClient.auth.signUp({
    email,
    password,
    options: {
      data: { full_name: name }
    }
  });

  if (error) {
    message.textContent = error.message;
    return;
  }

  updateAccountUI(data.session);

  message.textContent = data.session
    ? "Conta criada com sucesso! Você já está conectado."
    : "Conta criada! Confira seu e-mail para confirmar o cadastro.";
});

// LOGIN DE CLIENTES
document.getElementById("loginForm").addEventListener("submit", async (event) => {
  event.preventDefault();

  const email = document.getElementById("loginEmail").value.trim();
  const password = document.getElementById("loginPassword").value;
  const message = document.getElementById("accountFeedback");

  message.textContent = "Entrando...";

  const { data, error } = await supabaseClient.auth.signInWithPassword({
    email,
    password
  });

  if (error) {
    message.textContent = error.message;
    return;
  }

  updateAccountUI(data.session);
  message.textContent = "Login realizado! Você está conectado.";
});

// SAIR DA CONTA
document.getElementById("logoutButton").addEventListener("click", async () => {
  const message = document.getElementById("accountFeedback");
  message.textContent = "Saindo da conta...";

  const { error } = await supabaseClient.auth.signOut();

  if (error) {
    message.textContent = "Não foi possível sair da conta.";
    return;
  }

  updateAccountUI(null);
  message.textContent = "Você saiu da sua conta.";
});
// HISTÓRICO DE COMPRAS
async function loadPurchaseHistory() {
  const feedback = document.getElementById("historyFeedback");
  const list = document.getElementById("historyList");

  const { data: sessionData } = await supabaseClient.auth.getSession();
  const session = sessionData.session;

  list.replaceChildren();

  if (!session) {
    feedback.textContent = "Entre na sua conta para visualizar seus pedidos.";
    return;
  }

  feedback.textContent = "Carregando suas compras...";

  const { data, error } = await supabaseClient
    .from("paid_orders")
    .select("id, player_id, package_name, amount, payment_status, payment_id")
    .eq("user_id", session.user.id)
    .order("id", { ascending: false });

  if (error) {
    console.error("Erro ao carregar histórico:", error);
    feedback.textContent = "Não foi possível carregar suas compras.";
    return;
  }

  if (!data || data.length === 0) {
    feedback.textContent = "Você ainda não possui compras registradas.";
    return;
  }

  feedback.textContent = "Suas compras:";

  const statusInfo = {
    pending: ["Aguardando pagamento", "pending"],
    approved: ["Pagamento aprovado", "approved"],
    paid: ["Pagamento aprovado", "approved"],
    processing: ["Processando pedido", "processing"],
    completed: ["Pedido concluído", "completed"],
    rejected: ["Pagamento recusado", "failed"],
    cancelled: ["Pedido cancelado", "failed"],
    failed: ["Pedido com problema", "failed"]
  };

  const packageLikes = {
    START: "100 likes",
    BRONZE: "250 likes",
    PRATA: "500 likes",
    OURO: "1.000 likes",
    DIAMANTE: "2.000 likes"
  };

  data.forEach(order => {
    const status = String(order.payment_status || "").toLowerCase();
    const info = statusInfo[status] || ["Status: " + status, "pending"];

    const card = document.createElement("article");
    card.className = "order-card";

    const heading = document.createElement("div");
    heading.className = "order-card-heading";

    const title = document.createElement("h3");
    title.textContent = "PEDIDO #" + order.id;

    const badge = document.createElement("span");
    badge.className = "order-status " + info[1];
    badge.textContent = info[0];

    heading.append(title, badge);

    const packageName = String(order.package_name || "").toUpperCase();

    const details = document.createElement("p");
    details.textContent =
      "Pacote: " + packageName + " • " +
      (packageLikes[packageName] || "Quantidade não informada");

    const player = document.createElement("p");
    player.textContent = "ID do jogador: " + order.player_id;

    const amount = document.createElement("strong");
    amount.className = "order-amount";
    amount.textContent = Number(order.amount).toLocaleString("pt-BR", {
      style: "currency",
      currency: "BRL"
    });

    card.append(heading, details, player, amount);
    list.appendChild(card);
  });
}

// RESTAURAR CONTA E ATUALIZAR HISTÓRICO
supabaseClient.auth.onAuthStateChange((event, session) => {
  updateAccountUI(session);

  setTimeout(() => {
    loadPurchaseHistory();
  }, 0);
});

// VERIFICAR SESSÃO AO ABRIR O SITE
supabaseClient.auth.getSession().then(({ data, error }) => {
  if (error) {
    console.error("Erro ao verificar sessão:", error);
    return;
  }

  updateAccountUI(data.session);
});

// CARREGAR HISTÓRICO AO ABRIR O SITE
loadPurchaseHistory();

// NAVEGAÇÃO INFERIOR
const navItems = document.querySelectorAll(".bottom-nav [data-page]");
const pageButtons = document.querySelectorAll("[data-page]");

function showPage(targetPage) {
  const target = document.getElementById(targetPage);
  if (!target || !target.classList.contains("page")) return;

  document.querySelectorAll("main .page").forEach(page => {
    page.hidden = page.id !== targetPage;
  });

  navItems.forEach(item => {
    const active = item.dataset.page === targetPage;
    item.classList.toggle("active", active);
    item.setAttribute("aria-current", active ? "page" : "false");
  });

  window.scrollTo({ top: 0, behavior: "smooth" });
}

pageButtons.forEach(button => {
  button.addEventListener("click", () => {
    const targetPage = button.dataset.page;
    if (targetPage) showPage(targetPage);
  });
});
