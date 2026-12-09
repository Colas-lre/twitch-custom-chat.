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
  addEmotes(textElement, message, data.emotes);

  contentElement.appendChild(usernameElement);
  contentElement.appendChild(textElement);
  messageElement.appendChild(contentElement);

  // Ajouter un léger espace vertical uniquement si le message passe sous le pseudo.
  requestAnimationFrame(() => {
    if (textElement.offsetTop > usernameElement.offsetTop) {
      contentElement.classList.add("is-wrapped");
    }
  });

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
   AFFICHAGE DES ÉVÉNEMENTS TWITCH
========================================= */

const FOLLOW_ICON = "https://colas-lre.github.io/twitch-custom-chat./assets/icon-follow.svg";
const SUB_ICON = "https://colas-lre.github.io/twitch-custom-chat./assets/icon-sub.svg";

function getEventUsername(data) {
  return String(
    data.displayName ||
    data.display_name ||
    data.username ||
    data.name ||
    data.nick ||
    "Utilisateur"
  );
}

function createEventBlock(iconUrl, announcement, username, optionalMessage = "") {
  const eventElement = document.createElement("div");
  eventElement.className = "chat-event";

  if (iconUrl) {
    const icon = document.createElement("img");
    icon.className = "chat-event-icon";
    icon.src = iconUrl;
    icon.alt = "";
    icon.setAttribute("aria-hidden", "true");
    eventElement.appendChild(icon);
  }

  const textElement = document.createElement("span");
  textElement.className = "chat-event-text";

  const nameElement = document.createElement("span");
  nameElement.className = "chat-event-username";
  nameElement.textContent = username;

  textElement.appendChild(nameElement);
  textElement.appendChild(document.createTextNode(announcement));
  eventElement.appendChild(textElement);

  if (optionalMessage) {
    const messageElement = document.createElement("span");
    messageElement.className = "chat-event-message";
    messageElement.textContent = optionalMessage;
    eventElement.appendChild(messageElement);
  }

  chatContainer.appendChild(eventElement);
  enforceMessageLimit();
  chatContainer.scrollTop = chatContainer.scrollHeight;
}

// StreamElements peut transmettre le même événement via plusieurs listeners.
// On filtre les doublons rapprochés sans bloquer les événements ultérieurs.
const recentEventKeys = new Map();
const EVENT_DEDUPE_WINDOW = 5000;

function shouldDisplayEvent(type, data, details = []) {
  const eventData = data || {};
  const explicitId =
    eventData.eventId ||
    eventData.event_id ||
    eventData.redemptionId ||
    eventData.redemption_id ||
    eventData.transactionId ||
    eventData.transaction_id ||
    eventData.id;

  const key = explicitId
    ? type + ":id:" + String(explicitId)
    : type + ":data:" + JSON.stringify([
        getEventUsername(eventData).trim().toLowerCase(),
        ...details.map(value => String(value || "").trim().toLowerCase())
      ]);

  const now = Date.now();

  for (const [storedKey, timestamp] of recentEventKeys) {
    if (now - timestamp > EVENT_DEDUPE_WINDOW) {
      recentEventKeys.delete(storedKey);
    }
  }

  const previousTime = recentEventKeys.get(key);
  if (previousTime && now - previousTime <= EVENT_DEDUPE_WINDOW) {
    return false;
  }

  recentEventKeys.set(key, now);
  return true;
}

function displayFollow(data) {
  const username = getEventUsername(data || {});
  if (!shouldDisplayEvent("follow", data, [])) return;
  createEventBlock(SUB_ICON, " vient de se follow", username);
}

function getEventCount(data, fields, fallback = 0) {
  for (const field of fields) {
    const value = Number(data && data[field]);
    if (Number.isFinite(value) && value > 0) return value;
  }
  return fallback;
}

function displayGiftSubscription(data) {
  const username = getEventUsername(data || {});
  const count = getEventCount(data, [
    "giftCount", "gift_count", "quantity", "count", "total", "amount"
  ], 1);

  if (!shouldDisplayEvent("gift-subscription", data, [count])) return;

  createEventBlock(
    SUB_ICON,
    " vient d'offrir " + count + " subs",
    username
  );
}

function displaySubscription(data, forceResub = false) {
  data = data || {};
  const username = getEventUsername(data);
  const months = getEventCount(data, [
    "months", "streakMonths", "streak_months",
    "cumulativeMonths", "cumulative_months", "totalMonths", "amount"
  ], 1);
  const plan = String(data.subPlan || data.sub_plan || data.plan || data.tier || "").toLowerCase();
  const isPrime = plan.includes("prime");
  const isResub = !isPrime && (
    forceResub ||
    Boolean(data.isResub || data.is_resub) ||
    months > 1
  );
  const message = String(data.message || "").trim();

  if (!shouldDisplayEvent("subscription", data, [plan, months, message, isResub])) return;

  let announcement;
  if (isPrime) {
    announcement = " vient de se sub prime";
  } else if (isResub) {
    announcement = " vient de se resub · " + months + " mois";
  } else {
    announcement = " vient de se sub";
  }

  createEventBlock(SUB_ICON, announcement, username, message);
}

function displayRaid(data) {
  const username = getEventUsername(data || {});
  const viewers = getEventCount(data, [
    "viewers", "viewerCount", "viewer_count", "amount", "count"
  ], 0);

  if (!shouldDisplayEvent("raid", data, [viewers])) return;

  createEventBlock(
    SUB_ICON,
    " nous raids avec " + viewers + " viewers",
    username
  );
}

function displayBits(data) {
  const username = getEventUsername(data || {});
  const bits = getEventCount(data, ["bits", "amount", "quantity", "count"], 0);

  if (!shouldDisplayEvent("bits", data, [bits])) return;

  createEventBlock(
    SUB_ICON,
    " vient d'offrir " + bits + " bits",
    username
  );
}

function displayChannelPointsRedemption(data) {
  const username = getEventUsername(data || {});
  const rewardName = String(data.redemption || data.reward || data.rewardName || "Récompense");
  const points = Number(data.amount || data.cost || data.rewardCost);
  const hasPoints = Number.isFinite(points) && points > 0;
  const message = String(data.message || "").trim();

  if (!shouldDisplayEvent("channel-points", data, [rewardName, points, message])) return;

  const eventElement = document.createElement("div");
  eventElement.className = "chat-event";

  const rewardIcon = data.rewardImage || data.image || data.imageUrl;
  if (rewardIcon) {
    const icon = document.createElement("img");
    icon.className = "chat-event-icon";
    icon.src = rewardIcon;
    icon.alt = "";
    icon.setAttribute("aria-hidden", "true");
    eventElement.appendChild(icon);
  }

  const textElement = document.createElement("span");
  textElement.className = "chat-event-text";

  const nameElement = document.createElement("span");
  nameElement.className = "chat-event-username";
  nameElement.textContent = username;

  textElement.appendChild(nameElement);
  textElement.appendChild(
    document.createTextNode(
      " : " + rewardName + " - " +
      (hasPoints ? points.toLocaleString("fr-FR") + " points" : "prix inconnu")
    )
  );

  eventElement.appendChild(textElement);

  if (message) {
    const messageElement = document.createElement("span");
    messageElement.className = "chat-event-message";
    messageElement.textContent = message;
    eventElement.appendChild(messageElement);
  }

  chatContainer.appendChild(eventElement);
  enforceMessageLimit();
  chatContainer.scrollTop = chatContainer.scrollHeight;
}

function handleTwitchEvent(listener, event) {
  if (!event) return false;

  const normalizedListener = String(listener || "").toLowerCase();
  const eventType = String(event.type || event.eventType || "").toLowerCase();
  const data = event.data || event;

  const eventName = (normalizedListener + " " + eventType)
    .replace(/[_\s]+/g, "-");

  if (eventName.includes("channelpointsredemption") ||
      eventName.includes("channel-points-redemption") ||
      eventName.includes("channel-points")) {
    displayChannelPointsRedemption(data);
    return true;
  }

  if (eventName.includes("follow") || eventName.includes("follower-latest")) {
    displayFollow(data);
    return true;
  }

  if (eventName.includes("raid")) {
    displayRaid(data);
    return true;
  }

  if (eventName.includes("cheer") || eventName.includes("bits")) {
    displayBits(data);
    return true;
  }

  const giftFlag = [
    data.gifted, data.isGift, data.gift, data.communityGift,
    data.isCommunityGift, data.giftedSub, data.is_gift
  ].some(value =>
    value === true || value === 1 || String(value).toLowerCase() === "true"
  );

  if (
    eventName.includes("sub-gift") ||
    eventName.includes("subscription-gift") ||
    eventName.includes("community-gift") ||
    eventName.includes("gifted-sub") ||
    eventName.includes("giftedsub") ||
    giftFlag
  ) {
    displayGiftSubscription(data);
    return true;
  }

  if (
    eventName.includes("resub") ||
    eventName.includes("re-sub")
  ) {
    displaySubscription(data, true);
    return true;
  }

  if (
    eventName.includes("subscription") ||
    eventName.includes("subscriber") ||
    eventName.includes("sub-latest") ||
    eventName.includes("sub")
  ) {
    displaySubscription(data, false);
    return true;
  }

  return false;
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

  if (handleTwitchEvent(listener, event)) return;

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
            { transform: "translateY(calc(100% + 15px))" },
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
