const panel = document.getElementById("requestPanel");
const panelTitle = document.getElementById("panelTitle");
const panelDescription = document.getElementById("panelDescription");
const form = document.getElementById("requestForm");
const playerId = document.getElementById("playerId");
const feedback = document.getElementById("feedback");
const submitButton = document.getElementById("submitButton");

let selectedService = null;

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

  if (service === "free") {
    panelTitle.textContent = "Likes grátis";
    panelDescription.textContent =
      "Você poderá solicitar até 200 likes a cada 24 horas por jogador.";
    submitButton.textContent = "SOLICITAR LIKES";
  } else {
    panelTitle.textContent = "Likes premium";
    panelDescription.textContent =
      "Estamos preparando os pacotes e o pagamento seguro por Pix e cartão.";
    submitButton.textContent = "PACOTES EM CONFIGURAÇÃO";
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
    feedback.textContent = "Os pacotes premium ainda estão sendo configurados.";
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
