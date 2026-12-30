const feedback = document.getElementById("adminFeedback");
const list = document.getElementById("requestsList");
const button = document.getElementById("refreshButton");

async function loadRequests() {
  button.disabled = true;
  feedback.textContent = "Carregando pedidos...";
  list.replaceChildren();

  try {
    const response = await fetch("/api/admin/free-requests", {
      credentials: "same-origin"
    });

    if (!response.ok) {
      throw new Error("Erro ao carregar pedidos. Verifique seu acesso.");
    }

    const data = await response.json();

    if (!data.success) {
      throw new Error("Erro ao consultar pedidos.");
    }

    if (data.requests.length === 0) {
      feedback.textContent = "Nenhum pedido registrado.";
      return;
    }

    data.requests.forEach(request => {
      const row = document.createElement("tr");

      const values = [
        request.id,
        request.player_id,
        new Date(request.created_at).toLocaleString("pt-BR"),
        request.status
      ];

      values.forEach(value => {
        const cell = document.createElement("td");
        cell.textContent = value;
        row.appendChild(cell);
      });

      row.lastChild.className = "status";
      list.appendChild(row);
    });

    feedback.textContent =
      `${data.requests.length} solicitação(ões) encontrada(s).`;

  } catch (error) {
    feedback.textContent = error.message;
  } finally {
    button.disabled = false;
  }
}

button.addEventListener("click", loadRequests);
loadRequests();
