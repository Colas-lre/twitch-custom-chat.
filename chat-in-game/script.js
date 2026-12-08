const chatContainer = document.getElementById("chat-messages");

const MAX_MESSAGES = 50;
const messageRegistry = new Map();

const KNOWN_BOTS = new Set([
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

/* =========================================
   LIMITER LE NOMBRE DE MESSAGES
========================================= */

function enforceMessageLimit() {
  while (chatContainer.children.length > MAX_MESSAGES) {
    const oldestMessage = chatContainer.firstElementChild;
    const oldId = oldestMessage.dataset.messageId;

    if (oldId) messageRegistry.delete(oldId);
    chatContainer.removeChild(oldestMessage);
  }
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
    image.src = urls["2"] || urls["1"] || urls["4"] || "";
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

  // Masquer les commandes de chat.
  if (String(message).trim().startsWith("!")) return;

  // Masquer les bots connus et les comptes signalés comme bots.
  const normalizedUsername = String(username).trim().toLowerCase();
  const tags = data.tags || {};

  const isBot = Boolean(
    data.isBot ||
    data.bot ||
    data.userType === "bot" ||
    tags.bot ||
    tags["user-type"] === "bot" ||
    KNOWN_BOTS.has(normalizedUsername)
  );

  if (isBot) return;

  // Masquer les messages écrits avec une récompense de points de chaîne.
  const isChannelPointMessage = Boolean(
    tags["custom-reward-id"] ||
    tags.customRewardId ||
    data.customRewardId ||
    data.customReward
  );

  if (isChannelPointMessage) return;

  // Cadre principal
  const messageElement = document.createElement("div");
  messageElement.className = "chat-message";
  messageElement.dataset.messageId = messageId;
  messageElement.dataset.userId = userId;

  // Un seul flux de texte : le message continue naturellement sous le pseudo
  // lorsqu'il passe à la ligne.
  const contentElement = document.createElement("div");
  contentElement.className = "message-content";

  const usernameElement = document.createElement("span");
  usernameElement.className = "name";
  usernameElement.textContent = username;

  const textElement = document.createElement("span");
  textElement.className = "message";
  textElement.appendChild(document.createTextNode(" "));
  addEmotes(textElement, message, data.emotes);

  contentElement.appendChild(usernameElement);
  contentElement.appendChild(textElement);
  messageElement.appendChild(contentElement);

  chatContainer.appendChild(messageElement);

  // Enregistrement pour permettre les suppressions individuelles.
  if (messageId) {
    messageRegistry.set(messageId, {
      element: messageElement,
      userId: userId
    });
  }

  enforceMessageLimit();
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

  if (listener === "message") {
    displayMessage(event.data);
    return;
  }

  if (listener === "delete-message") {
    const messageId = event.msgId || event.messageId || event.id;
    deleteMessage(messageId);
    return;
  }

  if (listener === "delete-messages") {
    const userId = event.userId || event.user_id;
    deleteUserMessages(userId);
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
      positions.set(element, element.offsetTop);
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
            { transform: "translateY(calc(100% + 7px))" },
            { transform: "translateY(0)" }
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
        element.getAnimations().forEach(animation => animation.cancel());

        element.animate(
          [
            { transform: `translateY(${difference}px)` },
            { transform: "translateY(0)" }
          ],
          {
            duration: DURATION,
            easing: EASING,
            fill: "none"
          }
        );
      }
    });

    previousPositions = currentPositions;
  });

  observer.observe(log, { childList: true });
}

/* =========================================
   INITIALISATION
========================================= */

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", initializeChatAnimations);
} else {
  initializeChatAnimations();
}

console.log("Twitch In-Game Chat - StreamElements chargé !");
