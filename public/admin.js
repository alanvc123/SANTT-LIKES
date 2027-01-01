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
      throw new Error("Erro ao carregar pedidos.");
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
        new Date(request.created_at).toLocaleString("pt-BR")
      ];

      values.forEach(value => {
        const cell = document.createElement("td");
        cell.textContent = value;
        row.appendChild(cell);
      });

      const statusCell = document.createElement("td");
      const select = document.createElement("select");

      const statuses = {
  pending: "Pendente",
  processing: "Processando",
  completed: "Concluído",
  rejected: "Rejeitado",
};

Object.entries(statuses).forEach(([value, label]) => {
  const option = document.createElement("option");
  option.value = value;
  option.textContent = label;
  select.appendChild(option);
});

select.value = request.status;
if (
  request.status === "completed" ||
  request.delivery_attempted_at ||
  request.delivered_at
) {
  select.disabled = true;
}

select.addEventListener("change", async () => {
  const previousStatus = request.status;
  select.disabled = true;

  try {
    const update = await fetch(
      `/api/admin/free-requests/${request.id}`,
      {
        method: "PATCH",
        credentials: "same-origin",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({ status: select.value })
      }
    );

    const result = await update.json();

    if (!update.ok || !result.success) {
      throw new Error("Não foi possível atualizar.");
    }

    request.status = select.value;
    feedback.textContent = "Status atualizado!";
    loadRequests();

  } catch (error) {
    select.value = previousStatus;
    feedback.textContent = error.message;
    select.disabled = false;
  }
});

statusCell.appendChild(select);

if (
  request.status === "processing" &&
  !request.delivery_attempted_at
) {
  const sendButton = document.createElement("button");
  sendButton.textContent = "ENVIAR LIKES";

  sendButton.addEventListener("click", async () => {
    if (!confirm("Enviar Likes reais? Esta ação pode consumir 1 crédito e não será repetida automaticamente.")) {
      return;
    }

    sendButton.disabled = true;
    sendButton.textContent = "ENVIANDO...";

    try {
      const response = await fetch(
        `/api/admin/free-requests/${request.id}/send`,
        {
          method: "POST",
          credentials: "same-origin"
        }
      );

      const result = await response.json();

      if (!response.ok || !result.success) {
        throw new Error(result.message || "Falha no envio.");
      }

      feedback.textContent = result.message;
      loadRequests();

    } catch (error) {
      feedback.textContent = error.message;
      sendButton.textContent = "TENTATIVA REGISTRADA";
    }
  });

  statusCell.appendChild(sendButton);
}

row.appendChild(statusCell);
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
const loadVisitorsButton = document.getElementById("loadVisitors");
const visitorsList = document.getElementById("visitorsList");

async function loadVisitors() {
  loadVisitorsButton.disabled = true;
  visitorsList.textContent = "Carregando visitantes...";

  try {
    const response = await fetch("/api/admin/visitors", {
      credentials: "same-origin"
    });

    if (!response.ok) {
      throw new Error("Erro ao carregar visitantes.");
    }

    const visitors = await response.json();
    visitorsList.replaceChildren();

    if (visitors.length === 0) {
      visitorsList.textContent = "Nenhum visitante registrado.";
      return;
    }

    visitors.forEach(visitor => {
      const item = document.createElement("p");
      item.textContent =
        visitor.full_name + " — " +
        new Date(visitor.created_at).toLocaleString("pt-BR");

      visitorsList.appendChild(item);
    });

  } catch (error) {
    visitorsList.textContent = error.message;
  } finally {
    loadVisitorsButton.disabled = false;
  }
}

loadVisitorsButton.addEventListener("click", loadVisitors);
loadVisitors();
