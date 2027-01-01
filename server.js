require("dotenv").config();

const express = require("express");
const helmet = require("helmet");
const path = require("path");
const crypto = require("crypto");
const {
  Client,
  GatewayIntentBits,
  Events,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  EmbedBuilder
} = require("discord.js");
const { createClient } = require("@supabase/supabase-js");
const supabaseAuth = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_SECRET_KEY,
  {
    auth: {
      autoRefreshToken: false,
      persistSession: false
    }
  }
);
const MERCADOPAGO_ACCESS_TOKEN = process.env.MERCADOPAGO_ACCESS_TOKEN;
const PAID_PACKAGES = {
  start: { name: "START", likes: 100, amount: 2.00 },
  bronze: { name: "BRONZE", likes: 250, amount: 4.00 },
  prata: { name: "PRATA", likes: 500, amount: 7.00 },
  ouro: { name: "OURO", likes: 1000, amount: 12.00 },
  diamante: { name: "DIAMANTE", likes: 2000, amount: 20.00 }
};
const app = express();
const PORT = process.env.PORT || 3000;

app.use(helmet({
  contentSecurityPolicy: false
}));
app.use(express.json({ limit: "10kb" }));

// Proteção do painel administrativo
function adminAuth(req, res, next) {
  const password = process.env.ADMIN_PASSWORD;
  const auth = req.headers.authorization || "";

  if (!password) {
    return res.status(503).send("Painel indisponível.");
  }

  if (!auth.startsWith("Basic ")) {
    res.set("WWW-Authenticate", 'Basic realm="SANTTS ADMIN"');
    return res.status(401).send("Acesso restrito.");
  }

  try {
    const decoded = Buffer.from(auth.slice(6), "base64").toString();
    const separator = decoded.indexOf(":");
    const username = decoded.slice(0, separator);
    const submitted = decoded.slice(separator + 1);

    const a = Buffer.from(submitted);
    const b = Buffer.from(password);

    if (
      username !== "admin" ||
      separator < 0 ||
      a.length !== b.length ||
      !crypto.timingSafeEqual(a, b)
    ) {
      return res.status(401).send("Senha incorreta.");
    }

    next();
  } catch {
    return res.status(401).send("Acesso negado.");
  }
}

// Rotas protegidas do painel
app.get(["/admin", "/admin.html"], adminAuth, (req, res) => {
  res.sendFile(path.join(__dirname, "admin.html"));
});

// Arquivos públicos
app.use(express.static(path.join(__dirname, "public")));

app.get("/api/health", (req, res) => {
  res.json({
    success: true,
    service: "SANTT'S LIKES",
    status: "online"
  });
});

app.get("/api", (req, res) => {
  res.json({
    success: true,
    message: "API SANTT'S LIKES",
    version: "1.0.0"
  });
});
async function requireUser(req, res, next) {
  try {
    const authorization = req.headers.authorization || "";

    if (!authorization.startsWith("Bearer ")) {
      return res.status(401).json({
        success: false,
        message: "Faça login para continuar."
      });
    }

    const token = authorization.slice(7);

    const { data, error } = await supabaseAuth.auth.getUser(token);

    if (error || !data.user) {
      return res.status(401).json({
        success: false,
        message: "Sessão inválida. Entre novamente."
      });
    }

    req.user = data.user;
    next();

  } catch (error) {
    return res.status(401).json({
      success: false,
      message: "Não foi possível validar seu login."
    });
  }
}
app.post("/api/free-requests", async (req, res) => {
  try {
    const playerId = String(req.body.playerId || "").trim();

    if (!/^[0-9]{5,20}$/.test(playerId)) {
      return res.status(400).json({
        success: false,
        message: "Digite um ID válido."
      });
    }

    const response = await fetch(
      `${process.env.SUPABASE_URL}/rest/v1/rpc/request_free_likes`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "apikey": process.env.SUPABASE_SECRET_KEY,
          "Authorization": `Bearer ${process.env.SUPABASE_SECRET_KEY}`
        },
        body: JSON.stringify({ p_player_id: playerId })
      }
    );

    const result = await response.json();

    if (!response.ok) {
      console.error("Erro Supabase:", result);
      return res.status(500).json({
        success: false,
        message: "Não foi possível registrar a solicitação."
      });
    }

    return res.status(result.success ? 201 : 429).json(result);

  } catch (error) {
    console.error("Erro:", error);
    return res.status(500).json({
      success: false,
      message: "Erro interno. Tente novamente."
    });
  }
});

app.post("/api/webhooks/mercadopago", async (req, res) => {
    console.log("WEBHOOK MERCADO PAGO RECEBIDO", {
    dataId: req.query["data.id"],
    action: req.body?.action,
    requestId: req.headers["x-request-id"]
  });
  try {
    const secret = process.env.MERCADOPAGO_WEBHOOK_SECRET;
    const signature = req.headers["x-signature"] || "";
    const requestId = req.headers["x-request-id"] || "";
    const dataId = String(req.query["data.id"] || "").toLowerCase();

    if (!secret || !MERCADOPAGO_ACCESS_TOKEN) {
      return res.sendStatus(503);
    }

    const parts = Object.fromEntries(
      signature.split(",").map(part => {
        const [key, ...value] = part.trim().split("=");
        return [key, value.join("=")];
      })
    );

    const ts = parts.ts;
    const receivedHash = parts.v1;

    if (!ts || !receivedHash || !requestId || !dataId) {
      return res.sendStatus(400);
    }

    const manifest = `id:${dataId};request-id:${requestId};ts:${ts};`;

    const expectedHash = crypto
      .createHmac("sha256", secret)
      .update(manifest)
      .digest("hex");

    const received = Buffer.from(receivedHash, "hex");
    const expected = Buffer.from(expectedHash, "hex");

    if (
      received.length !== expected.length ||
      !crypto.timingSafeEqual(received, expected)
    ) {
      return res.sendStatus(401);
    }
   console.log("ASSINATURA DO WEBHOOK VALIDADA", { dataId });
    const paymentResponse = await fetch(
      `https://api.mercadopago.com/v1/payments/${encodeURIComponent(dataId)}`,
      {
        headers: {
          Authorization: `Bearer ${MERCADOPAGO_ACCESS_TOKEN}`
        }
      }
    );

    const payment = await paymentResponse.json();
    console.log("PAGAMENTO CONSULTADO", {
  id: payment.id,
  status: payment.status,
  external_reference: payment.external_reference
});
    if (!paymentResponse.ok) {
      return res.sendStatus(502);
    }

    if (
      String(payment.id) !== dataId ||
      payment.status !== "approved" ||
      payment.live_mode !== true
    ) {
      return res.sendStatus(200);
    }

    const match = /^santts_(\d+)$/.exec(
      String(payment.external_reference || "")
    );

    if (!match || payment.currency_id !== "BRL") {
      return res.sendStatus(200);
    }
   console.log("PAGAMENTO APROVADO E REFERENCIA VALIDADA", {
  orderId: match[1],
  amount: payment.transaction_amount
});
    const orderId = match[1];

    const baseUrl =
      `${process.env.SUPABASE_URL}/rest/v1/paid_orders`;

    const headers = {
      apikey: process.env.SUPABASE_SECRET_KEY,
      Authorization: `Bearer ${process.env.SUPABASE_SECRET_KEY}`,
      "Content-Type": "application/json"
    };

    const orderResponse = await fetch(
      `${baseUrl}?id=eq.${orderId}&select=id,amount,payment_id,payment_status,player_id,package_name,delivery_status`,
      { headers }
    );

    const orders = await orderResponse.json();

    if (!orderResponse.ok || !orders.length) {
      return res.sendStatus(500);
    }

    const order = orders[0];
    console.log("PEDIDO ENCONTRADO NO SUPABASE", {
  orderId: order.id,
  payment_status: order.payment_status,
  delivery_status: order.delivery_status,
  payment_id: order.payment_id
});
    if (
      Math.round(Number(payment.transaction_amount) * 100) !==
      Math.round(Number(order.amount) * 100)
    ) {
      return res.sendStatus(200);
    }

    if (order.payment_status === "approved") {
      if (String(order.payment_id) !== dataId) {
        return res.sendStatus(409);
      }
    } else if (
      order.payment_status !== "pending" ||
      order.payment_id
    ) {
      return res.sendStatus(409);
    }

    if (order.delivery_status !== "pending") {
      return res.sendStatus(200);
    }

    const claimUrl =
      order.payment_status === "pending"
        ? `${baseUrl}?id=eq.${orderId}&payment_status=eq.pending&payment_id=is.null&delivery_status=eq.pending`
        : `${baseUrl}?id=eq.${orderId}&payment_status=eq.approved&payment_id=eq.${dataId}&delivery_status=eq.pending`;

    const claimBody =
      order.payment_status === "pending"
        ? {
            payment_id: dataId,
            payment_status: "approved",
            delivery_status: "processing"
          }
        : {
            delivery_status: "processing"
          };

    const claimResponse = await fetch(claimUrl, {
      method: "PATCH",
      headers: {
        ...headers,
        Prefer: "return=representation"
      },
      body: JSON.stringify(claimBody)
    });

    const claimed = await claimResponse.json();

    if (!claimResponse.ok) {
      return res.sendStatus(500);
    }

    if (!claimed.length) {
      return res.sendStatus(200);
    }

    const finishDelivery = async (body) => {
      const response = await fetch(
        `${baseUrl}?id=eq.${orderId}&delivery_status=eq.processing`,
        {
          method: "PATCH",
          headers: {
            ...headers,
            Prefer: "return=minimal"
          },
          body: JSON.stringify(body)
        }
      );

      if (!response.ok) {
        console.error("Não foi possível registrar a entrega.");
      }
    };

    const uid = String(order.player_id || "");

    if (!/^\d{5,15}$/.test(uid)) {
      await finishDelivery({
        delivery_status: "failed",
        delivery_error: "UID inválido."
      });
      return res.sendStatus(200);
    }

    if (!process.env.FREEFIRE_API_KEY) {
      await finishDelivery({
        delivery_status: "failed",
        delivery_error: "Chave da API não configurada."
      });
      return res.sendStatus(200);
    }

    const params = new URLSearchParams({
      region: "br",
      uid
    });

    let likesResult;

    try {
      const likesResponse = await fetch(
        `https://developers.freefirecommunity.com/api/v1/likes?${params}`,
        {
          method: "GET",
          headers: {
            "x-api-key": process.env.FREEFIRE_API_KEY,
            "User-Agent":
              "SANTTSLikes/1.0 (+https://santt-likes-41tz.onrender.com)"
          },
          signal: AbortSignal.timeout(30000)
        }
      );

      const responseText = await likesResponse.text();

console.log(
  "RESPOSTA COMPLETA FREE FIRE:",
  likesResponse.status,
  `https://developers.freefirecommunity.com/api/v1/likes?${params}`,
  responseText
);

try {
  likesResult = JSON.parse(responseText);
} catch {
  likesResult = { message: responseText };
}

      if (!likesResponse.ok) {
        const uncertain = [502, 503, 504].includes(
          likesResponse.status
        );

        await finishDelivery({
          delivery_status: uncertain ? "unknown" : "failed",
          delivery_error: `API Free Fire retornou HTTP ${likesResponse.status}.`
        });

        return res.sendStatus(200);
      }
    } catch (error) {
      await finishDelivery({
        delivery_status: "unknown",
        delivery_error: "Resultado da chamada à API não confirmado. Não repetir automaticamente."
      });

      return res.sendStatus(200);
    }

    const result = likesResult?.response;
    const delivered = Number(result?.LikesCreditedToAccount);

    if (
      likesResult?.status !== 1 ||
      String(result?.UID) !== uid ||
      !Number.isInteger(delivered) ||
      delivered < 0
    ) {
      await finishDelivery({
        delivery_status: "unknown",
        delivery_error: "Resposta da API não pôde ser validada."
      });

      return res.sendStatus(200);
    }

    await finishDelivery({
      delivery_status: "completed",
      likes_delivered: delivered,
      delivered_at: new Date().toISOString(),
      delivery_error: null
    });

    return res.sendStatus(200);

  } catch (error) {
    console.error("Erro no webhook:", error.message);
    return res.sendStatus(500);
  }
});

app.post("/api/create-payment", requireUser, async (req, res) => {
  try {
    const playerId = String(req.body.playerId || "").trim();
    const email = String(req.body.email || "").trim().toLowerCase();
    const packageKey = String(req.body.package || "").trim();
    const selected = PAID_PACKAGES[packageKey];

    if (!/^[0-9]{5,20}$/.test(playerId)) {
      return res.status(400).json({
        success: false,
        message: "ID do jogador inválido."
      });
    }

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return res.status(400).json({
        success: false,
        message: "E-mail inválido."
      });
    }

    if (!selected || !MERCADOPAGO_ACCESS_TOKEN) {
      return res.status(400).json({
        success: false,
        message: "Pacote ou pagamento inválido."
      });
    }

    const supabaseHeaders = {
      apikey: process.env.SUPABASE_SECRET_KEY,
      Authorization: `Bearer ${process.env.SUPABASE_SECRET_KEY}`,
      "Content-Type": "application/json"
    };

    const savedOrder = await fetch(
      `${process.env.SUPABASE_URL}/rest/v1/paid_orders?select=id,user_id`,
      {
        method: "POST",
        headers: {
          ...supabaseHeaders,
          Prefer: "return=representation"
        },
        body: JSON.stringify({
  user_id: req.user.id,
  player_id: playerId,
  package_name: selected.name,
  amount: selected.amount,
  payment_status: "pending"
})
      }
    );

    const savedResult = await savedOrder.json();

    if (!savedOrder.ok || !savedResult.length) {
      console.error("Erro Supabase:", savedResult);
      return res.status(500).json({
        success: false,
        message: "Não foi possível registrar o pedido."
      });
    }

    const orderId = savedResult[0].id;

    const mpResponse = await fetch(
      "https://api.mercadopago.com/checkout/preferences",
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${MERCADOPAGO_ACCESS_TOKEN}`,
          "Content-Type": "application/json",
          "X-Idempotency-Key": crypto.randomUUID()
        },
        body: JSON.stringify({
          items: [{
            id: packageKey,
            title: `SANTT'S LIKES - ${selected.name}`,
            quantity: 1,
            currency_id: "BRL",
            unit_price: selected.amount
          }],
          payer: {
            email: email
          },
          external_reference: `santts_${orderId}`,
          statement_descriptor: "SANTTS LIKES",
          notification_url:
            "https://santt-likes-41tz.onrender.com/api/webhooks/mercadopago",
          back_urls: {
            success: "https://santt-likes-41tz.onrender.com/",
            failure: "https://santt-likes-41tz.onrender.com/",
            pending: "https://santt-likes-41tz.onrender.com/"
          }
        })
      }
    );
        const mpResult = await mpResponse.json();
      console.log("Resposta Mercado Pago:", JSON.stringify(mpResult));
    if (!mpResponse.ok || !mpResult.id || !mpResult.init_point) {
      console.error("Erro Mercado Pago:", mpResult);
      return res.status(502).json({
        success: false,
        message: "Não foi possível criar o pagamento."
      });
    }

    const updateOrder = await fetch(
      `${process.env.SUPABASE_URL}/rest/v1/paid_orders?id=eq.${orderId}`,
      {
        method: "PATCH",
        headers: supabaseHeaders,
        body: JSON.stringify({
          preference_id: mpResult.id
        })
      }
    );

    if (!updateOrder.ok) {
      console.error("Erro ao salvar preferência.");
      return res.status(500).json({
        success: false,
        message: "Erro ao registrar o pagamento."
      });
    }

    return res.status(201).json({
      success: true,
      checkoutUrl: mpResult.init_point
    });

  } catch (error) {
    console.error("Erro ao criar pagamento:", error);
    return res.status(500).json({
      success: false,
      message: "Erro interno ao criar pagamento."
    });
  }
});
app.get("/api/admin/payment-methods", adminAuth, async (req, res) => {
  try {
    const response = await fetch(
      "https://api.mercadopago.com/v1/payment_methods",
      {
        headers: {
          Authorization: `Bearer ${MERCADOPAGO_ACCESS_TOKEN}`
        }
      }
    );

    const methods = await response.json();

    if (!response.ok) {
      console.error("Erro ao consultar meios de pagamento.");
      return res.status(502).json({
        success: false,
        message: "Não foi possível consultar os meios de pagamento."
      });
    }

    const pix = methods;

    return res.json({
      success: true,
      pixDisponivel: pix.length > 0,
      metodos: pix.map(method => ({
        id: method.id,
        nome: method.name,
        tipo: method.payment_type_id,
        status: method.status
      }))
    });

  } catch (error) {
    console.error("Erro na consulta de pagamentos:", error.message);
    return res.status(500).json({
      success: false,
      message: "Erro interno."
    });
  }
});
app.get("/api/admin/free-requests", adminAuth, async (req, res) => {
  try {
    const response = await fetch(
      `${process.env.SUPABASE_URL}/rest/v1/free_requests?select=id,player_id,created_at,status,likes_delivered,delivery_attempted_at,delivered_at,delivery_error&order=created_at.desc&limit=100`,
      {
        headers: {
          "apikey": process.env.SUPABASE_SECRET_KEY,
          "Authorization": `Bearer ${process.env.SUPABASE_SECRET_KEY}`
        }
      }
    );

    const result = await response.json();

    if (!response.ok) {
      console.error("Erro Supabase:", result);
      return res.status(500).json({
        success: false,
        message: "Erro ao consultar solicitações."
      });
    }

    res.json({
      success: true,
      requests: result
    });
  } catch (error) {
    console.error("Erro:", error);
    res.status(500).json({
      success: false,
      message: "Erro interno."
    });
  }
});
 app.patch("/api/admin/free-requests/:id", adminAuth, async (req, res) => {
  const { status } = req.body;
  const id = req.params.id;

  const allowed = ["pending", "processing", "rejected"];

  if (!/^\d+$/.test(id) || !allowed.includes(status)) {
    return res.status(400).json({
      success: false,
      message: "Dados inválidos."
    });
  }

  try {
    const baseUrl =
      `${process.env.SUPABASE_URL}/rest/v1/free_requests`;

    const headers = {
      "apikey": process.env.SUPABASE_SECRET_KEY,
      "Authorization": `Bearer ${process.env.SUPABASE_SECRET_KEY}`,
      "Content-Type": "application/json",
      "Prefer": "return=representation"
    };

    const currentResponse = await fetch(
      `${baseUrl}?id=eq.${id}&select=id,status,delivery_attempted_at,delivered_at`,
      { headers }
    );

    const current = await currentResponse.json();

    if (!currentResponse.ok || !current.length) {
      return res.status(404).json({
        success: false,
        message: "Pedido não encontrado."
      });
    }

    const request = current[0];

    if (
      request.delivery_attempted_at ||
      request.delivered_at ||
      request.status === "completed"
    ) {
      return res.status(409).json({
        success: false,
        message: "Este pedido já teve tentativa de envio ou foi concluído. O status não pode ser alterado."
      });
    }

    const response = await fetch(
      `${baseUrl}?id=eq.${id}&delivery_attempted_at=is.null&delivered_at=is.null&status=eq.${request.status}`,
      {
        method: "PATCH",
        headers,
        body: JSON.stringify({ status })
      }
    );

    const result = await response.json();

    if (!response.ok || result.length === 0) {
      return res.status(409).json({
        success: false,
        message: "Não foi possível atualizar. O pedido pode ter sido alterado."
      });
    }

    return res.json({
      success: true,
      request: result[0]
    });

  } catch (error) {
    console.error("Erro ao atualizar pedido:", error);

    return res.status(500).json({
      success: false,
      message: "Erro interno."
    });
  }
});
app.get("/api/admin/paid-orders", adminAuth, async (req, res) => {
  try {
    const response = await fetch(
      `${process.env.SUPABASE_URL}/rest/v1/paid_orders?select=id,player_id,package_name,amount,payment_status,payment_id,delivery_status,likes_delivered,delivery_error,created_at&order=id.desc&limit=100`,
      {
        headers: {
          apikey: process.env.SUPABASE_SECRET_KEY,
          Authorization: `Bearer ${process.env.SUPABASE_SECRET_KEY}`
        }
      }
    );

    const orders = await response.json();

    if (!response.ok) {
      console.error("Erro ao consultar pedidos pagos:", orders);
      return res.status(500).json({
        success: false,
        message: "Erro ao consultar pedidos."
      });
    }

    return res.json({
      success: true,
      orders
    });

  } catch (error) {
    console.error("Erro:", error.message);
    return res.status(500).json({
      success: false,
      message: "Erro interno."
    });
  }
});

app.get("/api/admin/dashboard", adminAuth, async (req, res) => {
  try {
    let customers = 0;
    let page = 1;
    const perPage = 1000;

    while (true) {
      const { data, error } =
        await supabaseAuth.auth.admin.listUsers({
          page,
          perPage
        });

      if (error) throw error;

      customers += data.users.length;

      if (data.users.length < perPage) break;

      page++;
    }

    let totalOrders = 0;
    let approvedOrders = 0;
    let pendingOrders = 0;
    let revenue = 0;
    let offset = 0;
    const batchSize = 1000;

    while (true) {
      const response = await fetch(
        `${process.env.SUPABASE_URL}/rest/v1/paid_orders?select=amount,payment_status&order=id.asc&limit=${batchSize}&offset=${offset}`,
        {
          headers: {
            apikey: process.env.SUPABASE_SECRET_KEY,
            Authorization: `Bearer ${process.env.SUPABASE_SECRET_KEY}`
          }
        }
      );

      const orders = await response.json();

      if (!response.ok) {
        throw new Error("Erro ao consultar pedidos pagos.");
      }

      totalOrders += orders.length;

      orders.forEach(order => {
        if (order.payment_status === "approved") {
          approvedOrders++;
          revenue += Number(order.amount) || 0;
        }

        if (order.payment_status === "pending") {
          pendingOrders++;
        }
      });

      if (orders.length < batchSize) break;

      offset += batchSize;
    }

    return res.json({
      success: true,
      customers,
      totalOrders,
      approvedOrders,
      pendingOrders,
      revenue
    });

  } catch (error) {
    console.error("Erro no dashboard:", error);

    return res.status(500).json({
      success: false,
      message: "Não foi possível carregar os indicadores."
    });
  }
});

app.post("/api/admin/free-requests/:id/send", adminAuth, async (req, res) => {
  const id = req.params.id;

  if (!/^\d+$/.test(id)) {
    return res.status(400).json({
      success: false,
      message: "ID do pedido inválido."
    });
  }

  if (!process.env.FREEFIRE_API_KEY) {
    return res.status(503).json({
      success: false,
      message: "Chave da API não configurada."
    });
  }

  const headers = {
    "apikey": process.env.SUPABASE_SECRET_KEY,
    "Authorization": `Bearer ${process.env.SUPABASE_SECRET_KEY}`,
    "Content-Type": "application/json"
  };

  const saveError = async (message) => {
    try {
      await fetch(
        `${process.env.SUPABASE_URL}/rest/v1/free_requests?id=eq.${id}`,
        {
          method: "PATCH",
          headers,
          body: JSON.stringify({ delivery_error: message })
        }
      );
    } catch (error) {
      console.error("Erro ao registrar falha:", error);
    }
  };

  try {
    const claim = await fetch(
      `${process.env.SUPABASE_URL}/rest/v1/free_requests?id=eq.${id}&status=eq.processing&delivery_attempted_at=is.null`,
      {
        method: "PATCH",
        headers: {
          ...headers,
          "Prefer": "return=representation"
        },
        body: JSON.stringify({
          delivery_attempted_at: new Date().toISOString(),
          delivery_error: null
        })
      }
    );

    if (!claim.ok) {
      throw new Error("Não foi possível reservar o pedido no banco.");
    }

    const claimed = await claim.json();

    if (!Array.isArray(claimed) || claimed.length === 0) {
      return res.status(409).json({
        success: false,
        message: "Pedido não está aprovado ou já teve uma tentativa de envio."
      });
    }

    const playerId = String(claimed[0].player_id || "");

    if (!/^\d{5,15}$/.test(playerId)) {
      await saveError("UID inválido.");
      return res.status(400).json({
        success: false,
        message: "UID do jogador inválido."
      });
    }

    const url = new URL(
      "https://developers.freefirecommunity.com/api/v1/likes"
    );

    url.searchParams.set("region", "br");
    url.searchParams.set("uid", playerId);

    let apiResponse;
    let apiData;

    try {
      apiResponse = await fetch(url, {
        method: "GET",
        headers: {
          "x-api-key": process.env.FREEFIRE_API_KEY,
          "User-Agent": "SANTTSLikes/1.0 (+https://santt-likes-41tz.onrender.com)"
        },
        signal: AbortSignal.timeout(35000)
      });

      apiData = await apiResponse.json();
      console.log(
  "Resposta detalhada Free Fire:",
  apiResponse.status,
  JSON.stringify(apiData)
);
    } catch (error) {
      const message =
        "Resultado da API não confirmado. Não tente enviar novamente automaticamente.";

      await saveError(message);

      return res.status(502).json({
        success: false,
        message
      });
    }

    const result = apiData?.response;
    const likes = Number(result?.LikesCreditedToAccount);

    if (
      !apiResponse.ok ||
      apiData?.status !== 1 ||
      String(result?.UID) !== playerId ||
      !Number.isInteger(likes) ||
      likes <= 0
    ) {
      const message =
        `API não confirmou a entrega. HTTP ${apiResponse.status}. Não repetir automaticamente.`;

      await saveError(message);

      return res.status(502).json({
        success: false,
        message
      });
    }

    const update = await fetch(
      `${process.env.SUPABASE_URL}/rest/v1/free_requests?id=eq.${id}`,
      {
        method: "PATCH",
        headers,
        body: JSON.stringify({
          status: "completed",
          likes_delivered: likes,
          delivered_at: new Date().toISOString(),
          delivery_error: null
        })
      }
    );

    if (!update.ok) {
      console.error("API confirmou os Likes, mas o banco não atualizou.");

      return res.status(500).json({
        success: false,
        message: "A API confirmou os Likes, mas o banco não atualizou. Não tente enviar novamente."
      });
    }

    return res.json({
      success: true,
      message: `${likes} Likes foram confirmados pela API.`,
      likes_delivered: likes
    });

  } catch (error) {
    console.error("Erro no envio grátis:", error);

    return res.status(500).json({
      success: false,
      message: error.message
    });
  }
});
app.post("/api/admin/paid-orders/:id/reprocess", adminAuth, async (req, res) => {
  try {
    const id = req.params.id;

    if (!/^\d+$/.test(id)) {
      return res.status(400).json({
        success: false,
        message: "ID inválido."
      });
    }

    if (!process.env.FREEFIRE_API_KEY) {
      return res.status(503).json({
        success: false,
        message: "API Free Fire não configurada."
      });
    }

    const baseUrl = `${process.env.SUPABASE_URL}/rest/v1/paid_orders`;

    const headers = {
      apikey: process.env.SUPABASE_SECRET_KEY,
      Authorization: `Bearer ${process.env.SUPABASE_SECRET_KEY}`,
      "Content-Type": "application/json"
    };

    const orderResponse = await fetch(
      `${baseUrl}?id=eq.${id}&select=id,player_id,payment_status,delivery_status,delivery_error`,
      { headers }
    );

    const orders = await orderResponse.json();

    if (!orderResponse.ok || !orders.length) {
      return res.status(404).json({
        success: false,
        message: "Pedido não encontrado."
      });
    }

    const order = orders[0];

    if (
      order.payment_status !== "approved" ||
      order.delivery_status !== "failed" ||
      order.delivery_error !== "API Free Fire retornou HTTP 402."
    ) {
      return res.status(409).json({
        success: false,
        message: "Este pedido não pode ser reprocessado."
      });
    }

    const uid = String(order.player_id || "");

    if (!/^\d{5,15}$/.test(uid)) {
      return res.status(400).json({
        success: false,
        message: "UID inválido."
      });
    }

    const claimResponse = await fetch(
      `${baseUrl}?id=eq.${id}&payment_status=eq.approved&delivery_status=eq.failed`,
      {
        method: "PATCH",
        headers: {
          ...headers,
          Prefer: "return=representation"
        },
        body: JSON.stringify({
          delivery_status: "processing",
          delivery_error: null
        })
      }
    );

    const claimed = await claimResponse.json();

    if (!claimResponse.ok || !claimed.length) {
      return res.status(409).json({
        success: false,
        message: "Pedido já está sendo processado ou não pode ser alterado."
      });
    }

    const params = new URLSearchParams({
      region: "br",
      uid
    });

    let apiResponse;

    try {
      apiResponse = await fetch(
        `https://developers.freefirecommunity.com/api/v1/likes?${params}`,
        {
          headers: {
            "x-api-key": process.env.FREEFIRE_API_KEY,
            "User-Agent":
              "SANTTSLikes/1.0 (+https://santt-likes-41tz.onrender.com)"
          },
          signal: AbortSignal.timeout(30000)
        }
      );
    } catch {
      await fetch(`${baseUrl}?id=eq.${id}&delivery_status=eq.processing`, {
        method: "PATCH",
        headers,
        body: JSON.stringify({
          delivery_status: "unknown",
          delivery_error: "Resultado da API não confirmado. Não repetir automaticamente."
        })
      });

      return res.status(502).json({
        success: false,
        message: "Resultado da entrega não confirmado."
      });
    }

    const responseText = await apiResponse.text();
console.log("Resposta detalhada Free Fire:", responseText);
const result = JSON.parse(responseText);

    if (!apiResponse.ok) {
      await fetch(`${baseUrl}?id=eq.${id}&delivery_status=eq.processing`, {
        method: "PATCH",
        headers,
        body: JSON.stringify({
          delivery_status: [502, 503, 504].includes(apiResponse.status)
            ? "unknown"
            : "failed",
          delivery_error: `API Free Fire retornou HTTP ${apiResponse.status}.`
        })
      });

      return res.status(502).json({
        success: false,
        message: `API Free Fire retornou HTTP ${apiResponse.status}.`
      });
    }

    const delivered = Number(
      result?.response?.LikesCreditedToAccount
    );

    if (
      result?.status !== 1 ||
      String(result?.response?.UID) !== uid ||
      !Number.isInteger(delivered) ||
      delivered < 0
    ) {
      await fetch(`${baseUrl}?id=eq.${id}&delivery_status=eq.processing`, {
        method: "PATCH",
        headers,
        body: JSON.stringify({
          delivery_status: "unknown",
          delivery_error: "Resposta da API não pôde ser validada."
        })
      });

      return res.status(502).json({
        success: false,
        message: "Resposta da API não confirmada."
      });
    }

    await fetch(`${baseUrl}?id=eq.${id}&delivery_status=eq.processing`, {
      method: "PATCH",
      headers,
      body: JSON.stringify({
        delivery_status: "completed",
        likes_delivered: delivered,
        delivered_at: new Date().toISOString(),
        delivery_error: null
      })
    });

    return res.json({
      success: true,
      likes_delivered: delivered,
      message: "Entrega confirmada."
    });

  } catch (error) {
    console.error("Erro ao reprocessar:", error.message);

    return res.status(500).json({
      success: false,
      message: "Erro interno ao reprocessar pedido."
    });
  }
});
app.post("/api/admin/test-likes", adminAuth, async (req, res) => {
  const uid = String(req.body.uid || "").trim();

  if (!/^\d{5,15}$/.test(uid)) {
    return res.status(400).json({
      success: false,
      message: "UID inválido."
    });
  }

  if (!process.env.FREEFIRE_API_KEY) {
    return res.status(503).json({
      success: false,
      message: "API não configurada."
    });
  }

  try {
    const params = new URLSearchParams({
      region: "br",
      uid
    });

    const response = await fetch(
      `https://developers.freefirecommunity.com/api/v1/likes?${params}`,
      {
        headers: {
          "x-api-key": process.env.FREEFIRE_API_KEY,
          "User-Agent": "SANTTSLikes/1.0 (+https://santt-likes-41tz.onrender.com)"
        },
        signal: AbortSignal.timeout(30000)
      }
    );

    const responseText = await response.text();

    console.log("TESTE LIKES:", response.status, responseText);

    return res.status(200).json({
      success: response.ok,
      http_status: response.status,
      response: responseText
    });

  } catch (error) {
    console.error("Erro no teste de Likes:", error.message);

    return res.status(502).json({
      success: false,
      message: "Não foi possível confirmar a resposta da API."
    });
  }
});
app.post("/api/admin/check-player", adminAuth, async (req, res) => {
  const uid = String(req.body.uid || "").trim();

  if (!/^\d{5,15}$/.test(uid)) {
    return res.status(400).json({
      success: false,
      message: "UID inválido."
    });
  }

  if (!process.env.FREEFIRE_API_KEY) {
    return res.status(503).json({
      success: false,
      message: "API não configurada."
    });
  }

  try {
    const params = new URLSearchParams({
      region: "br",
      uid
    });

    const response = await fetch(
      `https://developers.freefirecommunity.com/api/v1/info?${params}`,
      {
        method: "GET",
        headers: {
          "x-api-key": process.env.FREEFIRE_API_KEY,
          "User-Agent": "SANTTSLikes/1.0"
        },
        signal: AbortSignal.timeout(30000)
      }
    );

    const responseText = await response.text();

    console.log("CONSULTA INFO FREE FIRE:", response.status, responseText);

    return res.status(200).json({
      success: response.ok,
      http_status: response.status,
      response: responseText
    });

  } catch (error) {
    console.error("Erro na consulta INFO:", error.message);

    return res.status(502).json({
      success: false,
      message: "Não foi possível consultar o jogador."
    });
  }
});
app.post("/api/visitors", async (req, res) => {
  try {
    const { visitor_id, full_name } = req.body || {};

    if (
      typeof visitor_id !== "string" ||
      !/^[a-f0-9-]{36}$/i.test(visitor_id) ||
      typeof full_name !== "string" ||
      full_name.trim().length < 3 ||
      full_name.trim().length > 100
    ) {
      return res.status(400).json({ success: false });
    }

    const { error } = await supabaseAuth
      .from("site_visitors")
      .insert({
        visitor_id,
        full_name: full_name.trim()
      });

    if (error && error.code !== "23505") {
      console.error("Erro ao registrar visitante:", error);
      return res.status(500).json({ success: false });
    }

    return res.json({ success: true });
  } catch (error) {
    console.error("Erro ao registrar visitante:", error);
    return res.status(500).json({ success: false });
  }
});

app.get("/api/admin/visitors", adminAuth, async (req, res) => {
  const { data, error } = await supabaseAuth
    .from("site_visitors")
    .select("full_name, created_at")
    .order("created_at", { ascending: false });

  if (error) {
    return res.status(500).json({ error: "Erro ao consultar visitantes." });
  }

  res.json(data);
});
// ===== LOGIN E SOLICITAÇÃO DE SUPORTE DISCORD =====

app.get("/auth/discord", (req, res) => {
  const state = crypto.randomBytes(32).toString("hex");

  res.setHeader("Set-Cookie",
    `discord_oauth_state=${state}; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=600`
  );

  const params = new URLSearchParams({
    client_id: process.env.DISCORD_CLIENT_ID,
    redirect_uri: process.env.DISCORD_REDIRECT_URI,
    response_type: "code",
    scope: "identify",
    state
  });

  res.redirect(
    "https://discord.com/oauth2/authorize?" + params.toString()
  );
});

app.get("/auth/discord/callback", async (req, res) => {
  try {
    const cookies = (req.headers.cookie || "").split(";").map(c => c.trim());
    const savedState = cookies.find(c =>
      c.startsWith("discord_oauth_state=")
    )?.split("=")[1];

    res.setHeader("Set-Cookie",
      "discord_oauth_state=; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=0"
    );

    const receivedState = req.query.state;

    if (
      !savedState ||
      typeof receivedState !== "string" ||
      savedState.length !== receivedState.length ||
      !crypto.timingSafeEqual(
        Buffer.from(savedState),
        Buffer.from(receivedState)
      )
    ) {
      return res.status(403).send("Autorização inválida. Tente novamente.");
    }

    if (!req.query.code || typeof req.query.code !== "string") {
      return res.status(400).send("Autorização do Discord não concluída.");
    }

    const tokenResponse = await fetch(
      "https://discord.com/api/oauth2/token",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded"
        },
        body: new URLSearchParams({
          client_id: process.env.DISCORD_CLIENT_ID,
          client_secret: process.env.DISCORD_CLIENT_SECRET,
          grant_type: "authorization_code",
          code: req.query.code,
          redirect_uri: process.env.DISCORD_REDIRECT_URI
        })
      }
    );

    const tokenData = await tokenResponse.json();

    if (!tokenResponse.ok || !tokenData.access_token) {
      throw new Error("Não foi possível autenticar no Discord.");
    }

    const userResponse = await fetch(
      "https://discord.com/api/users/@me",
      {
        headers: {
          Authorization: `Bearer ${tokenData.access_token}`
        }
      }
    );

    const user = await userResponse.json();

    if (!userResponse.ok || !user.id) {
      throw new Error("Não foi possível identificar sua conta Discord.");
    }

    const guild = await discordClient.guilds.fetch(
      process.env.DISCORD_GUILD_ID
    );

    await guild.members.fetch(user.id);

    const { data: request, error } = await supabaseAuth
      .from("discord_support_requests")
      .insert({
        discord_user_id: user.id,
        discord_username: user.username,
        status: "pending"
      })
      .select("id")
      .single();

    if (error) {
      if (error.code === "23505") {
        return res.send("💚 Você já possui uma solicitação aguardando análise.");
      }
      throw error;
    }

    const channel = await discordClient.channels.fetch(
      process.env.DISCORD_REVIEW_CHANNEL_ID
    );

    if (!channel || !channel.isTextBased()) {
      throw new Error("Canal de análise não encontrado.");
    }

    const buttons = new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId(`accept:${request.id}`)
        .setLabel("ACEITAR")
        .setStyle(ButtonStyle.Success),

      new ButtonBuilder()
        .setCustomId(`reject:${request.id}`)
        .setLabel("RECUSAR")
        .setStyle(ButtonStyle.Danger)
    );

    await channel.send({
      content: "💚 NOVA SOLICITAÇÃO DE SUPORTE",
      embeds: [
        new EmbedBuilder()
          .setColor(0x2ecc71)
          .setTitle("Solicitação de entrada")
          .addFields(
            { name: "Usuário", value: user.username },
            { name: "ID Discord", value: user.id },
            { name: "Solicitação", value: request.id }
          )
          .setTimestamp()
      ],
      components: [buttons]
    });

    res.send(`
      <h2>💚 SOLICITAÇÃO ENVIADA!</h2>
      <p>Aguarde enquanto nossa equipe aceita sua entrada no suporte.</p>
      <p>Obrigado por escolher a SANTT IMPORTS! 💚</p>
    `);

  } catch (error) {
    console.error("Erro no suporte Discord:", error);
    res.status(500).send(
      "Não foi possível enviar sua solicitação. Verifique se você está no servidor SANTT IMPORTS e tente novamente."
    );
  }
});
// ===== SISTEMA DE SUPORTE DISCORD =====

const discordClient = new Client({
  intents: [
  GatewayIntentBits.Guilds,
  GatewayIntentBits.GuildMembers
]
});

discordClient.once(Events.ClientReady, (client) => {
  console.log(`Discord conectado como ${client.user.tag}`);
});

discordClient.on(Events.InteractionCreate, async (interaction) => {
  if (!interaction.isButton()) return;

  const [action, requestId] = interaction.customId.split(":");

  if (!["accept", "reject"].includes(action)) return;

  try {
    const guild = await discordClient.guilds.fetch(
      process.env.DISCORD_GUILD_ID
    );

    const member = await guild.members.fetch(interaction.user.id);

    const staffNames = (
      process.env.DISCORD_STAFF_ROLE_NAMES || "SUP,DONO"
    ).split(",").map(name => name.trim());

    const allowed = member.roles.cache.some(role =>
      staffNames.includes(role.name)
    );

    if (!allowed) {
      return interaction.reply({
        content: "Você não tem permissão para analisar solicitações.",
        ephemeral: true
      });
    }

    const status = action === "accept" ? "accepted" : "rejected";

    const { data, error } = await supabaseAuth
      .from("discord_support_requests")
      .update({
        status,
        reviewed_by: interaction.user.id,
        reviewed_at: new Date().toISOString()
      })
      .eq("id", requestId)
      .eq("status", "pending")
      .select("discord_user_id")
      .single();

    if (error || !data) {
      return interaction.reply({
        content: "Esta solicitação já foi analisada ou não foi encontrada.",
        ephemeral: true
      });
    }

    if (action === "accept") {
      const role = guild.roles.cache.find(
        role => role.name === process.env.DISCORD_SUPPORT_ROLE_NAME
      );

      if (!role) {
        throw new Error("Cargo SUP não encontrado.");
      }

      const target = await guild.members.fetch(data.discord_user_id);
      await target.roles.add(role);
    }

    await interaction.update({
      content: action === "accept"
        ? "💚 Solicitação aceita! Cargo SUP concedido."
        : "❌ Solicitação recusada.",
      components: []
    });

  } catch (error) {
    console.error("Erro ao analisar suporte Discord:", error);

    if (!interaction.replied && !interaction.deferred) {
      await interaction.reply({
        content: "Ocorreu um erro ao processar esta solicitação.",
        ephemeral: true
      });
    }
  }
});

if (process.env.DISCORD_BOT_TOKEN) {
  discordClient.login(process.env.DISCORD_BOT_TOKEN)
    .catch(error => console.error("Erro ao conectar Discord:", error));
}
app.get("*", (req, res) => {
  res.sendFile(path.join(__dirname, "public", "index.html"));
});

app.listen(PORT, () => {
  console.log(`SANTT'S LIKES online na porta ${PORT}`);
});
