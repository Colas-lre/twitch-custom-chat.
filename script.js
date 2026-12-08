const chatContainer = document.getElementById("chat-messages");

const MAX_MESSAGES = 50;
const messageRegistry = new Map();

// Mémorise les couleurs Twitch observées dans les messages du chat.
const userColorRegistry = new Map();

const EVENT_FALLBACK_COLORS = [
  "#D65A5A",
  "#3F86D9",
  "#269B78",
  "#A06AD6",
  "#C17A2C",
  "#C04F91",
  "#368E9B",
  "#7777D8"
];

// Empêche l'affichage en double des messages accompagnant une récompense
// de points de chaîne, qu'ils arrivent avant ou après l'événement de récompense.
const channelPointMessages = new Map();

function getChannelPointMessageKey(username, message) {
  return String(username || "").trim().toLocaleLowerCase() +
    "::" +
    String(message || "").trim();
}

function registerChannelPointMessage(username, message) {
  const cleanMessage = String(message || "").trim();
  if (!cleanMessage) return;

  const key = getChannelPointMessageKey(username, cleanMessage);
  channelPointMessages.set(key, true);

  // Nettoyage automatique pour ne pas affecter un message ultérieur.
  setTimeout(() => channelPointMessages.delete(key), 10000);

  // Si le message natif est déjà apparu, on le retire.
  Array.from(chatContainer.querySelectorAll(".chat-message")).forEach(element => {
    if (
      element.dataset.rawUsername === String(username || "").trim().toLocaleLowerCase() &&
      element.dataset.rawMessage === cleanMessage
    ) {
      const messageId = element.dataset.messageId;
      if (messageId) messageRegistry.delete(messageId);
      element.remove();
    }
  });
}

/* =========================================
   GESTION DES EMOTES
========================================= */

function addEmotes(element, message, emotes) {
  if (!Array.isArray(emotes) || emotes.length === 0) {
    element.textContent = message;
    return;
  }

  const sortedEmotes = [...emotes].sort(
    (a, b) => Number(a.start) - Number(b.start)
  );

  let cursor = 0;

  sortedEmotes.forEach(emote => {
    const start = Number(emote.start);
    const end = Number(emote.end);

    if (
      !Number.isInteger(start) ||
      !Number.isInteger(end) ||
      start < cursor ||
      end < start ||
      end > message.length
    ) {
      return;
    }

    if (start > cursor) {
      element.appendChild(
        document.createTextNode(message.slice(cursor, start))
      );
    }

    const image = document.createElement("img");
    image.className = "chat-emote";

    const urls = emote.urls || {};

    image.src =
      urls["2"] ||
      urls["1"] ||
      urls["4"] ||
      "";

    image.alt = emote.name || "";
    image.title = emote.name || "";

    if (image.src) {
      element.appendChild(image);
    } else {
      element.appendChild(
        document.createTextNode(message.slice(start, end))
      );
    }

    cursor = end + 1;
  });

  if (cursor < message.length) {
    element.appendChild(
      document.createTextNode(message.slice(cursor))
    );
  }
}

/* =========================================
   AFFICHAGE DES MESSAGES
========================================= */

function displayMessage(data) {
  if (!data) return;

  const username = data.displayName || data.nick || "Utilisateur";
  const message = data.text || "";
  const userId = data.userId || "";
  const messageId = data.msgId || "";
  const channelPointKey = getChannelPointMessageKey(username, message);

  // Masquer les commandes de chat (préfixe habituel Twitch).
  if (String(message).trim().startsWith("!")) return;

  // Masquer les bots connus et les comptes explicitement signalés comme bots.
  const normalizedUsername = String(username).trim().toLowerCase();
  const knownBots = new Set([
    "nightbot",
    "streamelements",
    "moobot",
    "fossabot",
    "wizebot",
    "streamlabs",
    "soundalerts",
    "sery_bot",
    "colaasbot"
  ]);
  const tags = data.tags || {};
  const isBot = Boolean(
    data.isBot ||
    data.bot ||
    data.userType === "bot" ||
    tags.bot ||
    tags["user-type"] === "bot" ||
    knownBots.has(normalizedUsername)
  );

  if (isBot) return;

  // Twitch ajoute ce tag aux messages envoyés via une récompense avec saisie de texte.
  // On les ignore avant même de créer leur élément dans le chat.
  const isChannelPointMessage = Boolean(
    tags["custom-reward-id"] ||
    tags.customRewardId ||
    data.customRewardId ||
    data.customReward
  );

  if (isChannelPointMessage) return;

  // Filet de sécurité si le tag n'est pas transmis par StreamElements.
  if (channelPointMessages.has(channelPointKey)) return;

  const hasTwitchColor = /^#[0-9a-f]{6}$/i.test(data.displayColor || "");
  const color = hasTwitchColor ? data.displayColor : "#FFFFFF";

  // Mémorise la vraie couleur Twitch sous toutes les variantes du pseudo.
  // Les événements StreamElements utilisent souvent le nom de compte (nick/name),
  // tandis que les messages classiques fournissent aussi le nom d'affichage.
  if (hasTwitchColor) {
    const possibleNames = [
      username,
      data.displayName,
      data.nick,
      data.name,
      data.username,
      data.tags && data.tags["display-name"]
    ];

    possibleNames.forEach((name) => {
      const normalizedName = String(name || "").trim().toLowerCase();
      if (normalizedName) {
        userColorRegistry.set(normalizedName, data.displayColor);
      }
    });
  }

  // Cadre principal
  const messageElement = document.createElement("div");
  messageElement.className = "chat-message";

  messageElement.dataset.messageId = messageId;
  messageElement.dataset.userId = userId;
  messageElement.dataset.rawUsername = String(username).trim().toLocaleLowerCase();
  messageElement.dataset.rawMessage = message.trim();

  // Contenu
  const contentElement = document.createElement("div");
  contentElement.className = "message-content";

  // Pseudo
  const metaElement = document.createElement("div");
  metaElement.className = "meta";

  const usernameElement = document.createElement("span");
  usernameElement.className = "name";
  usernameElement.textContent = username;
  usernameElement.style.color = color;

  metaElement.appendChild(usernameElement);

  // Texte du message
  const textElement = document.createElement("div");
  textElement.className = "message";

  addEmotes(textElement, message, data.emotes);

  // Assemblage
  contentElement.appendChild(metaElement);
  contentElement.appendChild(textElement);

  messageElement.appendChild(contentElement);

  chatContainer.appendChild(messageElement);

  // Enregistrement pour les suppressions
  if (messageId) {
    messageRegistry.set(messageId, {
      element: messageElement,
      userId: userId
    });
  }

  // Limite du nombre de messages
  while (chatContainer.children.length > MAX_MESSAGES) {
    const oldestMessage = chatContainer.firstElementChild;
    const oldId = oldestMessage.dataset.messageId;

    if (oldId) {
      messageRegistry.delete(oldId);
    }

    chatContainer.removeChild(oldestMessage);
  }

  chatContainer.scrollTop = chatContainer.scrollHeight;
}


/* =========================================
   AFFICHAGE DES ÉVÉNEMENTS TWITCH
========================================= */

function getEventDisplayName(data) {
  // Préfère le nom d'affichage Twitch (casse choisie par le viewer)
  // au login, généralement fourni en minuscules.
  return data && (data.displayName || data.display_name || data.username || data.name) || "Utilisateur";
}

function truncateUsername(username) {
  const name = String(username || "Utilisateur");
  return name.length > 14 ? name.slice(0, 14) + "..." : name;
}

function ensureReadableEventUsernameColor(color) {
  if (!/^#[0-9a-f]{6}$/i.test(color || "")) return "#000000";

  const red = parseInt(color.slice(1, 3), 16);
  const green = parseInt(color.slice(3, 5), 16);
  const blue = parseInt(color.slice(5, 7), 16);

  // Remplace les blancs et gris très clairs par du noir sur les fonds blancs.
  const brightest = Math.max(red, green, blue);
  const darkest = Math.min(red, green, blue);
  const isLightGrayOrWhite = brightest >= 175 && (brightest - darkest) <= 55;

  return isLightGrayOrWhite ? "#000000" : color;
}

function getEventUsernameColor(data, username) {
  // Même source que pour les messages classiques : la couleur Twitch displayColor.
  const eventColor = data && /^#[0-9a-f]{6}$/i.test(data.displayColor || "")
    ? data.displayColor
    : null;

  // Selon le type d'événement, StreamElements peut fournir name, username
  // ou displayName. On essaie toutes les variantes connues du même utilisateur.
  const possibleNames = [
    username,
    data && data.name,
    data && data.username,
    data && data.displayName,
    data && data.nick,
    data && data.sender
  ];

  let cachedColor = null;
  for (const name of possibleNames) {
    const normalizedName = String(name || "").trim().toLowerCase();
    if (normalizedName && userColorRegistry.has(normalizedName)) {
      cachedColor = userColorRegistry.get(normalizedName);
      break;
    }
  }

  const actualTwitchColor = eventColor || cachedColor || "#FFFFFF";
  return ensureReadableEventUsernameColor(actualTwitchColor);
}

function appendEventTextWithUsername(container, text, username, usernameColor) {
  const usernameIndex = username ? text.lastIndexOf(username) : -1;

  const textElement = document.createElement("span");
  textElement.className = "chat-event-text";

  if (usernameIndex === -1) {
    textElement.textContent = text;
    container.appendChild(textElement);
    return;
  }

  const prefix = text.slice(0, usernameIndex);
  const suffix = text.slice(usernameIndex + username.length);

  // Le pseudo et l'annonce partagent un seul flux de texte.
  if (prefix) textElement.appendChild(document.createTextNode(prefix));

  const nameElement = document.createElement("span");
  nameElement.className = "chat-event-username";
  nameElement.textContent = username;
  nameElement.style.color = usernameColor;
  textElement.appendChild(nameElement);

  // Le suffixe conserve son véritable espace initial après le pseudo.
  if (suffix) textElement.appendChild(document.createTextNode(suffix));

  container.appendChild(textElement);

  // Réserve la largeur nécessaire au texte fixe, puis tronque uniquement le pseudo.
  const availableWidth = textElement.clientWidth;
  const style = window.getComputedStyle(textElement);
  const canvas = document.createElement("canvas");
  const context = canvas.getContext("2d");
  context.font = style.font;

  const fixedTextWidth =
    context.measureText(prefix).width +
    context.measureText(suffix).width;

  const usernameWidth = Math.max(0, availableWidth - fixedTextWidth - 1);
  nameElement.style.maxWidth = usernameWidth + "px";
}
function addEventBlock(className, text, message = "", username = "", usernameColor = "#FFFFFF", iconPath = "") {
  const eventElement = document.createElement("div");
  eventElement.className = "chat-event " + className;

  const header = document.createElement("div");
  header.className = message ? "chat-event-header" : "chat-event-title";

  if (iconPath) {
    const icon = document.createElement("img");
    icon.className = "chat-event-icon";
    icon.src = iconPath;
    icon.alt = "";
    icon.setAttribute("aria-hidden", "true");
    header.appendChild(icon);
  }

  appendEventTextWithUsername(header, text, username, usernameColor);
  eventElement.appendChild(header);

  if (message) {
    const body = document.createElement("div");
    body.className = "chat-event-message";
    body.textContent = message;
    eventElement.appendChild(body);
  }

  chatContainer.appendChild(eventElement);

  while (chatContainer.children.length > MAX_MESSAGES) {
    const oldestMessage = chatContainer.firstElementChild;
    const oldId = oldestMessage.dataset.messageId;

    if (oldId) {
      messageRegistry.delete(oldId);
    }

    chatContainer.removeChild(oldestMessage);
  }

  chatContainer.scrollTop = chatContainer.scrollHeight;
}

function displayFollow(data) {
  if (!data) return;

  const username = truncateUsername(getEventDisplayName(data));
  addEventBlock(
    "chat-event-filled",
    username + " vient de se follow",
    "",
    username,
    getEventUsernameColor(data, data.name),
    "https://colas-lre.github.io/twitch-custom-chat./assets/icon-follow.svg"
  );
}

function displaySubscription(data) {
  if (!data) return;

  const username = truncateUsername(getEventDisplayName(data));
  const months = Math.max(1, Number(data.amount) || 1);
  const message = String(data.message || "").trim();
  const isResub = months > 1;

  const text = username + (isResub
    ? " vient de se resub ⠂" + months + " mois"
    : " vient de se sub");

  const iconPath = "https://colas-lre.github.io/twitch-custom-chat./assets/icon-sub.svg";

  if (message) {
    addEventBlock("chat-event-outlined", text, message, username, getEventUsernameColor(data, data.name), iconPath);
  } else {
    addEventBlock("chat-event-filled", text, "", username, getEventUsernameColor(data, data.name), iconPath);
  }
}


/* =========================================
   AFFICHAGE DES POINTS DE CHAÎNE
========================================= */

function displayChannelPointsRedemption(data) {
  if (!data) return;

  const username = truncateUsername(
    data.displayName || data.username || data.name
  );
  const rewardName = String(data.redemption || data.reward || "Récompense");
  const price = Number(data.amount);
  const formattedPrice = Number.isFinite(price)
    ? price.toLocaleString("fr-FR") + " pts"
    : "";

  const hasMessage = Boolean(
    data.message && String(data.message).trim()
  );

  // Enregistre le message pour ignorer sa copie envoyée comme message de chat.
  if (hasMessage) {
    registerChannelPointMessage(
      data.displayName || data.username || data.name,
      data.message
    );
  }

  const eventElement = document.createElement("div");
  eventElement.className = hasMessage
    ? "chat-event chat-event-outlined chat-event-channel-points"
    : "chat-event chat-event-filled chat-event-channel-points";

  const header = document.createElement("div");
  header.className = hasMessage
    ? "chat-event-header chat-event-channel-points-header"
    : "chat-event-channel-points-header";

  const description = document.createElement("span");
  description.className = "chat-event-channel-points-name";

  const nameElement = document.createElement("span");
  nameElement.textContent = username;
  nameElement.style.color = getEventUsernameColor(data, data.displayName || data.username || data.name);
  description.appendChild(nameElement);
  description.appendChild(document.createTextNode(" : " + rewardName));

  const cost = document.createElement("span");
  cost.className = "chat-event-channel-points-cost";
  cost.textContent = formattedPrice;

  header.appendChild(description);
  header.appendChild(cost);
  eventElement.appendChild(header);

  if (hasMessage) {
    const message = document.createElement("div");
    message.className = "chat-event-message";
    message.textContent = String(data.message).trim();
    eventElement.appendChild(message);
  }

  chatContainer.appendChild(eventElement);

  while (chatContainer.children.length > MAX_MESSAGES) {
    const oldestMessage = chatContainer.firstElementChild;
    const oldId = oldestMessage.dataset.messageId;

    if (oldId) {
      messageRegistry.delete(oldId);
    }

    chatContainer.removeChild(oldestMessage);
  }

  chatContainer.scrollTop = chatContainer.scrollHeight;
}

/* =========================================
   SUPPRESSION D'UN MESSAGE
========================================= */

function deleteMessage(messageId) {
  if (!messageId) return;

  const message = messageRegistry.get(String(messageId));

  if (!message) return;

  message.element.remove();
  messageRegistry.delete(String(messageId));
}

/* =========================================
   SUPPRESSION DES MESSAGES D'UN UTILISATEUR
========================================= */

function deleteUserMessages(userId) {
  if (!userId) return;

  const targetUserId = String(userId);

  messageRegistry.forEach((message, messageId) => {
    if (String(message.userId) === targetUserId) {
      message.element.remove();
      messageRegistry.delete(messageId);
    }
  });
}

/* =========================================
   RÉCEPTION DES ÉVÉNEMENTS STREAM ELEMENTS
========================================= */

window.addEventListener("onEventReceived", function(obj) {
  const listener = obj.detail.listener;
  const event = obj.detail.event;

  // Diagnostic temporaire : inspecte les champs d'identité/couleur transmis
  // par StreamElements, sans afficher le contenu des messages des utilisateurs.
  if (["message", "follower-latest", "subscriber-latest", "event"].includes(listener)) {
    const payload = listener === "message"
      ? (event && event.data)
      : listener === "event" && event && event.data
        ? event.data
        : event;

    console.log("[Twitch Custom Chat - diagnostic]", {
      listener,
      eventKeys: event && typeof event === "object" ? Object.keys(event) : [],
      payloadKeys: payload && typeof payload === "object" ? Object.keys(payload) : [],
      name: payload && payload.name,
      username: payload && payload.username,
      displayName: payload && payload.displayName,
      nick: payload && payload.nick,
      userId: payload && payload.userId,
      providerId: payload && payload.providerId,
      displayColor: payload && payload.displayColor,
      tagsKeys: payload && payload.tags && typeof payload.tags === "object"
        ? Object.keys(payload.tags)
        : []
    });
  }

  if (
    listener === "event" &&
    event &&
    event.type === "channelPointsRedemption"
  ) {
    displayChannelPointsRedemption(event.data);
    return;
  }

  if (listener === "follower-latest") {
    displayFollow(event);
    return;
  }

  if (listener === "subscriber-latest") {
    displaySubscription(event);
    return;
  }

  if (listener === "message") {
    displayMessage(event.data);
    return;
  }

  if (listener === "delete-message") {
    const messageId =
      event.msgId || event.messageId || event.id;

    deleteMessage(messageId);
    return;
  }

  if (listener === "delete-messages") {
    const userId = event.userId || event.user_id;

    deleteUserMessages(userId);
    return;
  }
});

/* =========================================
   ANIMATIONS DES MESSAGES
========================================= */

function initializeChatAnimations() {
  const log = document.getElementById("chat-messages");

  if (!log) return;

  const DURATION = 400;
  const NEW_MESSAGE_DELAY = 80;
  const EASING = "cubic-bezier(0.22, 1, 0.36, 1)";

  let previousPositions = new Map();

  function getPositions() {
    const positions = new Map();

    Array.from(log.children).forEach(element => {
      if (!element.classList.contains("deleted")) {
        positions.set(
          element,
          element.getBoundingClientRect().top
        );
      }
    });

    return positions;
  }

  previousPositions = getPositions();

  const observer = new MutationObserver(() => {
    const currentPositions = getPositions();

    currentPositions.forEach((newTop, element) => {
      const oldTop = previousPositions.get(element);

      // NOUVEAU MESSAGE
      if (oldTop === undefined) {
        element.animate(
          [
            {
              transform: "translateY(calc(100% + 12px))"
            },
            {
              transform: "translateY(0)"
            }
          ],
          {
            duration: DURATION,
            delay: NEW_MESSAGE_DELAY,
            easing: EASING,
            fill: "backwards"
          }
        );

        return;
      }

      // DÉPLACEMENT DES ANCIENS MESSAGES
      const difference = oldTop - newTop;

      if (Math.abs(difference) > 1) {
        element.animate(
          [
            {
              transform: `translateY(${difference}px)`
            },
            {
              transform: "translateY(0)"
            }
          ],
          {
            duration: DURATION,
            easing: EASING,
            fill: "both"
          }
        );
      }
    });

    previousPositions = currentPositions;
  });

  observer.observe(log, {
    childList: true
  });

  function updatePositions() {
    previousPositions = getPositions();
    requestAnimationFrame(updatePositions);
  }

  requestAnimationFrame(updatePositions);
}

/* =========================================
   INITIALISATION
========================================= */

if (document.readyState === "loading") {
  document.addEventListener(
    "DOMContentLoaded",
    initializeChatAnimations
  );
} else {
  initializeChatAnimations();
}

console.log("Twitch Custom Chat - StreamElements chargé !");
