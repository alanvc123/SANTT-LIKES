const panel = document.getElementById("requestPanel");
const panelTitle = document.getElementById("panelTitle");
const panelDescription = document.getElementById("panelDescription");
const form = document.getElementById("requestForm");
const playerId = document.getElementById("playerId");
const feedback = document.getElementById("feedback");
const submitButton = document.getElementById("submitButton");

let selectedService = null;
document.getElementById("freeButton").addEventListener("click", () => openService("free"));
document.getElementById("paidButton").addEventListener("click", () => openService("paid"));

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

form.addEventListener("submit", function (event) {
  event.preventDefault();

  const id = playerId.value.trim();

  if (!/^\d+$/.test(id)) {
    feedback.textContent = "Digite um ID válido, usando apenas números.";
    return;
  }

  if (selectedService === "paid") {
    feedback.textContent =
      "Os pacotes premium ainda estão sendo configurados.";
    return;
  }

  if (selectedService === "free") {
    feedback.textContent =
      "O sistema de envio está em configuração. Nenhum like foi enviado ainda.";
  }
});
