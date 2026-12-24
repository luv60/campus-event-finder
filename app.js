const events = [
  { "id": 1, "title": "Git & GitHub Basics", "category": "Coding", "date": "2027-01-12", "seatsLeft": 8 },
  { "id": 2, "title": "Figma Wireframing Jam", "category": "Design", "date": "2027-01-14", "seatsLeft": 0 },
  { "id": 3, "title": "Intro to REST APIs", "category": "Coding", "date": "2027-01-16", "seatsLeft": 5 },
  { "id": 4, "title": "Campus Photo Walk", "category": "Clubs", "date": "2027-01-18", "seatsLeft": 12 },
  { "id": 5, "title": "CSS Grid Clinic", "category": "Design", "date": "2027-01-20", "seatsLeft": 3 },
  { "id": 6, "title": "Open Source Night", "category": "Coding", "date": "2027-01-22", "seatsLeft": 0 }
];

const eventPhotos = {
  1: "git-and-github.jpg",
  2: "figma-wireframing.jpg",
  3: "rest-apis.jpg",
  4: "campus-photo-walk.jpg",
  5: "css-grid.jpg",
  6: "open-source-night.jpg"
};

const dateFormat = new Intl.DateTimeFormat("en-US", {
  weekday: "short",
  month: "short",
  day: "numeric",
  year: "numeric",
  timeZone: "UTC"
});

const activityDateFormat = new Intl.DateTimeFormat("en-US", {
  dateStyle: "medium",
  timeStyle: "short"
});

const activityKey = "campus-event-finder:activity";
const sessionKey = "campus-event-finder:email";
const savedKeyPrefix = "campus-event-finder:saved:";
const eventById = new Map(events.map((event) => [event.id, event]));
const grid = document.querySelector("#event-grid");
const cardTemplate = document.querySelector("#event-card");
const searchInput = document.querySelector("#event-search");
const filterButtons = document.querySelectorAll(".category-filters button");
const openSeatsFilter = document.querySelector("#open-seats-filter");
const savedFilter = document.querySelector("#saved-filter");
const resultCount = document.querySelector("#result-count");
const emptyState = document.querySelector("#empty-state");
const emptyTitle = document.querySelector("#empty-title");
const emptyDescription = document.querySelector("#empty-description");
const eventStatus = document.querySelector("#event-status");
const accountAction = document.querySelector("#account-action");
const signInDialog = document.querySelector("#signin-dialog");
const signInForm = document.querySelector("#signin-form");
const signInEmail = document.querySelector("#signin-email");
const signInError = document.querySelector("#signin-error");
const historyDialog = document.querySelector("#history-dialog");
const historyList = document.querySelector("#history-list");
const historyEmpty = document.querySelector("#history-empty");
const historyTemplate = document.querySelector("#history-entry");
const ticketDialog = document.querySelector("#ticket-dialog");

let activeCategory = "All";
let activeEmail = "";
let afterSignIn = null;
let activity = [];
let reservations = collectReservations(activity);
let displayedTicket = null;
let savedEvents = new Set();

function readActivity() {
  const entries = JSON.parse(localStorage.getItem(activityKey) ?? "[]");
  return entries.filter((entry) => entry && eventById.has(entry.eventId) &&
    typeof entry.email === "string" && Number.isFinite(Date.parse(entry.recordedAt)) &&
    ["enrolled", "canceled"].includes(entry.status));
}

function collectReservations(entries) {
  const result = new Map(events.map((event) => [event.id, new Set()]));

  for (const entry of entries) {
    const members = result.get(entry.eventId);
    if (entry.status === "enrolled") {
      members.add(entry.email);
    } else {
      members.delete(entry.email);
    }
  }

  return result;
}

function showEventStatus(message, isError = false) {
  eventStatus.classList.toggle("visually-hidden", !isError);
  eventStatus.textContent = message;
}

function remainingSeats(event) {
  return Math.max(0, event.seatsLeft - reservations.get(event.id).size);
}

function refreshActivity(entries) {
  activity = entries;
  reservations = collectReservations(activity);
  cards.forEach(({ updateAvailability }) => updateAvailability());
  updateResults();
  if (historyDialog.open) renderHistory();

  if (ticketDialog.open) {
    const latest = activity.findLast((entry) =>
      entry.email === displayedTicket.email && entry.eventId === displayedTicket.eventId);
    if (latest?.status !== "enrolled" || latest.recordedAt !== displayedTicket.recordedAt) {
      ticketDialog.close();
    }
  }
}

async function changeReservation(event, enroll) {
  const email = activeEmail;

  function saveReservation() {
    if (activeEmail !== email) return;

    const entries = readActivity();
    const members = collectReservations(entries).get(event.id);
    const reserved = members.has(email);
    const full = enroll && !reserved && members.size >= event.seatsLeft;

    if (!full && reserved !== enroll) {
      entries.push({
        eventId: event.id,
        email,
        status: enroll ? "enrolled" : "canceled",
        recordedAt: new Date().toISOString()
      });
      localStorage.setItem(activityKey, JSON.stringify(entries));
    }

    refreshActivity(entries);
    if (full) {
      showEventStatus(`${event.title} is full.`, true);
    } else {
      showEventStatus(`RSVP ${enroll ? "confirmed" : "canceled"} for ${event.title}.`);
    }
  }

  try {
    if (navigator.locks) {
      await navigator.locks.request(activityKey, saveReservation);
    } else {
      saveReservation();
    }
  } catch {
    showEventStatus("We couldn’t save your RSVP. Check that browser storage is available and try again.", true);
  }
}

function savedEventKey(eventId) {
  return `${savedKeyPrefix}${encodeURIComponent(activeEmail)}:${eventId}`;
}

function renderSavedEvents() {
  cards.forEach(({ updateBookmark }) => updateBookmark());
  updateResults();
}

function refreshSavedEvents() {
  savedEvents = new Set();
  try {
    if (activeEmail) {
      for (const { id } of events) {
        if (localStorage.getItem(savedEventKey(id)) === "1") savedEvents.add(id);
      }
    }
  } catch {
    showEventStatus("We couldn’t load your saved events.", true);
  }
  renderSavedEvents();
}

function changeBookmark(event, save) {
  const key = savedEventKey(event.id);
  try {
    if (save) {
      localStorage.setItem(key, "1");
      savedEvents.add(event.id);
    } else {
      localStorage.removeItem(key);
      savedEvents.delete(event.id);
    }
  } catch {
    showEventStatus("We couldn’t update your saved events. Check that browser storage is available and try again.", true);
    return;
  }

  renderSavedEvents();
  showEventStatus(save ? `${event.title} saved.` : `${event.title} removed from saved events.`);
}

function openSignIn(description, onSuccess = null) {
  afterSignIn = onSuccess;
  signInForm.reset();
  signInError.hidden = true;
  document.querySelector("#signin-description").textContent = description;
  signInDialog.showModal();
  signInEmail.focus();
}

function renderHistory() {
  const entries = activity.filter((entry) => entry.email === activeEmail).reverse();
  const seenEvents = new Set();
  const rows = entries.map((entry) => {
    const event = eventById.get(entry.eventId);
    const row = historyTemplate.content.firstElementChild.cloneNode(true);
    const eventDate = row.querySelector(".history-event-date");
    const actionDate = row.querySelector(".history-timestamp");
    const status = row.querySelector(".history-status");
    const ticketButton = row.querySelector(".history-ticket-trigger");

    row.querySelector("img").src = `images/${eventPhotos[event.id]}`;
    row.querySelector(".history-event-title").textContent = event.title;
    eventDate.dateTime = event.date;
    eventDate.textContent = dateFormat.format(new Date(event.date));
    actionDate.dateTime = entry.recordedAt;
    actionDate.textContent = activityDateFormat.format(new Date(entry.recordedAt));
    status.dataset.status = entry.status;
    status.textContent = entry.status === "enrolled" ? "Enrolled" : "Canceled";

    if (!seenEvents.has(event.id) && entry.status === "enrolled") {
      row.classList.add("has-ticket");
      ticketButton.hidden = false;
      ticketButton.dataset.eventId = event.id;
      ticketButton.setAttribute("aria-label", `View ticket for ${event.title}`);
      row.addEventListener("click", () => openTicket(event, entry));
    }
    seenEvents.add(event.id);
    return row;
  });

  document.querySelector("#history-email").textContent = activeEmail;
  historyList.replaceChildren(...rows);
  historyList.hidden = rows.length === 0;
  historyEmpty.hidden = rows.length > 0;
}

function openHistory() {
  renderHistory();
  historyDialog.showModal();
}

function updateCalendarDownload(event, enrolledAt) {
  const calendarDate = event.date.replaceAll("-", "");
  const timestamp = new Date(enrolledAt).toISOString().replace(/[-:]|\.\d{3}/g, "");
  const summary = event.title.replaceAll("\\", "\\\\").replace(/\r\n?|\n/g, "\\n").replace(/[,;]/g, "\\$&");
  const calendar = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Campus Event Finder//EN",
    "BEGIN:VEVENT",
    `UID:event-${event.id}@campus-event-finder.example`,
    `DTSTAMP:${timestamp}`,
    `DTSTART;VALUE=DATE:${calendarDate}`,
    `SUMMARY:${summary}`,
    "END:VEVENT",
    "END:VCALENDAR",
    ""
  ].join("\r\n");

  const link = document.querySelector("#ticket-calendar");
  link.download = `campus-event-${event.id}.ics`;
  link.href = `data:text/calendar;charset=utf-8,${encodeURIComponent(calendar)}`;
}

function openTicket(event, entry) {
  displayedTicket = entry;
  const category = document.querySelector("#ticket-category");
  const date = document.querySelector("#ticket-date");
  const enrolledOn = document.querySelector("#ticket-enrolled-on");

  document.querySelector("#ticket-photo").src = `images/${eventPhotos[event.id]}`;
  document.querySelector("#ticket-title").textContent = event.title;
  document.querySelector("#ticket-attendee").textContent = entry.email;
  category.textContent = event.category;
  category.dataset.category = event.category;
  date.dateTime = event.date;
  date.textContent = dateFormat.format(new Date(event.date));
  enrolledOn.dateTime = entry.recordedAt;
  enrolledOn.textContent = activityDateFormat.format(new Date(entry.recordedAt));
  updateCalendarDownload(event, entry.recordedAt);
  ticketDialog.showModal();
}

ticketDialog.addEventListener("close", () => {
  if (ticketDialog.open || !displayedTicket) return;

  const { eventId } = displayedTicket;
  displayedTicket = null;
  if (!historyDialog.open) return;

  const trigger = historyList.querySelector(`[data-event-id="${eventId}"]`);
  const focusTarget = trigger ?? historyDialog.querySelector(".dialog-close");
  focusTarget.focus();
});

function updateAccount() {
  accountAction.textContent = activeEmail ? "Sign out" : "Sign in";
  cards.forEach(({ updateAvailability }) => updateAvailability());
  if (!activeEmail) savedFilter.checked = false;
  refreshSavedEvents();
}

function createCard(event) {
  const card = cardTemplate.content.firstElementChild.cloneNode(true);
  const category = card.querySelector(".category-label");
  const date = card.querySelector("time");
  const availability = card.querySelector(".availability");
  const button = card.querySelector(".rsvp-button");
  const bookmark = card.querySelector(".bookmark-button");

  card.querySelector(".event-photo").src = `images/${eventPhotos[event.id]}`;
  card.querySelector(".event-title").textContent = event.title;
  category.textContent = event.category;
  category.dataset.category = event.category;
  date.dateTime = event.date;
  date.textContent = dateFormat.format(new Date(event.date));
  bookmark.setAttribute("aria-label", `Save ${event.title}`);

  function updateBookmark() {
    const saved = savedEvents.has(event.id);
    bookmark.setAttribute("aria-pressed", String(saved));
    bookmark.title = saved ? "Remove from saved events" : "Save event";
  }

  bookmark.addEventListener("click", () => {
    if (!activeEmail) {
      openSignIn(`Sign in to save ${event.title}.`, () => changeBookmark(event, true));
      return;
    }
    changeBookmark(event, !savedEvents.has(event.id));
  });

  function updateAvailability() {
    const members = reservations.get(event.id);
    const reserved = members.has(activeEmail);
    const seatsLeft = remainingSeats(event);
    const full = seatsLeft === 0;
    const action = reserved ? "Cancel RSVP" : full ? "Full" : "RSVP";
    const seatCount = `${seatsLeft} ${seatsLeft === 1 ? "seat" : "seats"} left`;

    availability.textContent = full && reserved ? `${seatCount} · Full` : seatCount;
    availability.classList.toggle("sold-out", full);
    button.textContent = action;
    button.disabled = full && !reserved;
    button.classList.toggle("is-reserved", reserved);
    button.setAttribute("aria-label", `${action} · ${event.title}`);
  }

  button.addEventListener("click", () => {
    if (!activeEmail) {
      openSignIn(`Sign in to RSVP for ${event.title}.`, () => changeReservation(event, true));
      return;
    }

    changeReservation(event, !reservations.get(event.id).has(activeEmail));
  });

  return { card, updateAvailability, updateBookmark };
}

const cards = events.map(createCard);
grid.append(...cards.map(({ card }) => card));

accountAction.addEventListener("click", () => {
  if (!activeEmail) {
    openSignIn("Sign in to reserve seats and view your enrollment history.");
    return;
  }

  try {
    sessionStorage.removeItem(sessionKey);
    activeEmail = "";
    updateAccount();
    showEventStatus("Signed out.");
  } catch {
    showEventStatus("We couldn’t sign you out. Try again.", true);
  }
});

document.querySelector("#open-history").addEventListener("click", () => {
  if (activeEmail) {
    openHistory();
  } else {
    openSignIn("Sign in to view your enrollment history.", openHistory);
  }
});

signInForm.addEventListener("submit", (event) => {
  event.preventDefault();
  const email = signInEmail.value.trim().toLowerCase();

  try {
    sessionStorage.setItem(sessionKey, email);
  } catch {
    signInError.textContent = "We couldn’t sign you in. Check that browser storage is available and try again.";
    signInError.hidden = false;
    return;
  }

  activeEmail = email;
  showEventStatus("Signed in.");
  updateAccount();
  signInDialog.close();
  afterSignIn?.();
});

document.querySelectorAll("[data-close-dialog]").forEach((control) => {
  control.addEventListener("click", () => control.closest("dialog").close());
});

window.addEventListener("storage", (event) => {
  if (event.storageArea !== localStorage) return;

  if (event.key === activityKey || event.key === null) {
    try {
      refreshActivity(readActivity());
    } catch {
      showEventStatus("We couldn’t load the latest RSVPs.", true);
    }
  }

  if (activeEmail && (event.key === null || event.key.startsWith(savedKeyPrefix))) {
    refreshSavedEvents();
  }
});

function updateResults() {
  const query = searchInput.value.trim().toLowerCase();
  const focusedCard = document.activeElement?.closest(".event-card");
  let matches = 0;

  events.forEach((event, index) => {
    const matchesCategory = activeCategory === "All" || event.category === activeCategory;
    const matchesTitle = event.title.toLowerCase().includes(query);
    const matchesAvailability = !openSeatsFilter.checked || remainingSeats(event) > 0;
    const matchesSaved = !savedFilter.checked || savedEvents.has(event.id);
    const visible = matchesCategory && matchesTitle && matchesAvailability && matchesSaved;

    cards[index].card.hidden = !visible;
    matches += Number(visible);
  });

  grid.hidden = matches === 0;
  emptyState.hidden = matches > 0;

  if (matches === 0) {
    const noBookmarks = savedFilter.checked && savedEvents.size === 0;
    emptyTitle.textContent = noBookmarks ? "No saved events yet" : "No events found";
    emptyDescription.textContent = noBookmarks
      ? "Use the bookmark button on an event to save it for later."
      : "Try another search or clear a filter.";
  }

  if (focusedCard?.hidden) {
    const nextControl = savedFilter.checked ? savedFilter : openSeatsFilter;
    nextControl.focus();
  }

  const countLabel = `${matches} ${matches === 1 ? "event" : "events"}`;
  if (resultCount.textContent !== countLabel) resultCount.textContent = countLabel;
}

function selectCategory(category) {
  activeCategory = category;
  filterButtons.forEach((button) => {
    button.setAttribute("aria-pressed", String(button.dataset.category === category));
  });
  updateResults();
}

searchInput.addEventListener("input", updateResults);
openSeatsFilter.addEventListener("change", updateResults);
savedFilter.addEventListener("change", () => {
  if (savedFilter.checked && !activeEmail) {
    savedFilter.checked = false;
    openSignIn("Sign in to view your saved events.", () => {
      savedFilter.checked = true;
      updateResults();
    });
    return;
  }
  updateResults();
});
filterButtons.forEach((button) => {
  button.addEventListener("click", () => selectCategory(button.dataset.category));
});

document.querySelector("#clear-filters").addEventListener("click", () => {
  searchInput.value = "";
  openSeatsFilter.checked = false;
  savedFilter.checked = false;
  selectCategory("All");
  searchInput.focus();
});

try {
  activeEmail = sessionStorage.getItem(sessionKey) ?? "";
  refreshActivity(readActivity());
} catch {
  showEventStatus("We couldn’t load saved RSVPs from this browser.", true);
}

updateAccount();
