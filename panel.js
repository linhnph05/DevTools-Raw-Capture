const state = {
  requests: [],
  selectedId: null,
  methods: new Set()
};

const els = {
  filterInput: document.getElementById("filterInput"),
  methodFilter: document.getElementById("methodFilter"),
  typeFilter: document.getElementById("typeFilter"),
  clearButton: document.getElementById("clearButton"),
  autoSelectLatest: document.getElementById("autoSelectLatest"),
  copyButton: document.getElementById("copyButton"),
  requestCount: document.getElementById("requestCount"),
  captureState: document.getElementById("captureState"),
  requestList: document.getElementById("requestList"),
  selectedTitle: document.getElementById("selectedTitle"),
  selectedMeta: document.getElementById("selectedMeta"),
  rawOutput: document.getElementById("rawOutput"),
  toast: document.getElementById("toast")
};

chrome.devtools.network.onRequestFinished.addListener((entry) => {
  const request = normalizeRequest(entry);

  state.requests.push(request);
  state.methods.add(request.method);

  updateMethodFilter();

  if (els.autoSelectLatest.checked || state.selectedId === null) {
    state.selectedId = request.id;
  }

  render();
});

chrome.devtools.network.onNavigated.addListener(() => {
  els.captureState.textContent = "Capturing";
});

els.filterInput.addEventListener("input", render);
els.methodFilter.addEventListener("change", render);
els.typeFilter.addEventListener("change", render);

els.clearButton.addEventListener("click", () => {
  state.requests = [];
  state.selectedId = null;
  state.methods.clear();
  els.filterInput.value = "";
  els.methodFilter.value = "";
  els.typeFilter.value = "";
  updateMethodFilter();
  render();
});

els.copyButton.addEventListener("click", async () => {
  if (!els.rawOutput.value) {
    showToast("No request selected");
    return;
  }

  try {
    await copyText(els.rawOutput.value);
    showToast("Raw request copied");
  } catch (error) {
    showToast(`Copy failed: ${error.message}`);
  }
});

function normalizeRequest(entry) {
  const request = entry.request || {};
  const response = entry.response || {};
  const url = new URL(request.url);
  const headers = normalizeHeaders(request.headers || []);
  const body = getRequestBody(request);
  const method = request.method || "GET";
  const httpVersion = request.httpVersion || "HTTP/1.1";
  const raw = buildRawRequest({
    method,
    url,
    httpVersion,
    headers,
    body
  });

  return {
    id: `${Date.now()}-${Math.random().toString(16).slice(2)}`,
    method,
    url: request.url,
    host: url.host,
    path: `${url.pathname}${url.search}`,
    status: response.status || 0,
    type: getRequestType(entry, response),
    mimeType: response.content?.mimeType || "",
    startedDateTime: entry.startedDateTime || new Date().toISOString(),
    headers,
    body,
    raw
  };
}

function buildRawRequest({ method, url, httpVersion, headers, body }) {
  const version = httpVersion.startsWith("HTTP/") ? httpVersion : "HTTP/1.1";
  const path = `${url.pathname || "/"}${url.search || ""}`;
  const lines = [`${method} ${path} ${version}`];

  if (!hasHeader(headers, "Host")) {
    lines.push(`Host: ${url.host}`);
  }

  for (const header of headers) {
    if (header.name.startsWith(":")) {
      continue;
    }

    lines.push(`${header.name}: ${header.value}`);
  }

  if (body && !hasHeader(headers, "Content-Length")) {
    lines.push(`Content-Length: ${new Blob([body]).size}`);
  }

  return `${lines.join("\r\n")}\r\n\r\n${body || ""}`;
}

function normalizeHeaders(headers) {
  const normalized = [];

  for (const header of headers) {
    const name = String(header.name || "").trim();

    if (!name) {
      continue;
    }

    normalized.push({
      name,
      value: String(header.value ?? "")
    });
  }

  return normalized;
}

function hasHeader(headers, targetName) {
  return headers.some((header) => header.name.localeCompare(targetName, undefined, { sensitivity: "accent" }) === 0);
}

function getRequestBody(request) {
  const postData = request.postData;

  if (!postData) {
    return "";
  }

  if (typeof postData.text === "string") {
    return postData.text;
  }

  if (Array.isArray(postData.params)) {
    return postData.params
      .map((param) => `${encodeURIComponent(param.name)}=${encodeURIComponent(param.value || "")}`)
      .join("&");
  }

  return "";
}

function render() {
  const visibleRequests = getVisibleRequests();
  const selected = getSelectedRequest();

  els.requestCount.textContent = `${visibleRequests.length} of ${state.requests.length} requests`;
  els.copyButton.disabled = !selected;

  renderRequestList(visibleRequests);
  renderDetails(selected);
}

function renderRequestList(requests) {
  els.requestList.replaceChildren();

  for (const request of requests) {
    const button = document.createElement("button");
    const statusClass = request.status >= 400 || request.status === 0 ? " request__status--error" : "";

    button.type = "button";
    button.className = "request";
    button.setAttribute("role", "option");
    button.setAttribute("aria-selected", String(request.id === state.selectedId));
    button.title = request.url;
    button.innerHTML = `
      <span class="request__method"></span>
      <span class="request__main">
        <span class="request__url"></span>
        <span class="request__host"></span>
      </span>
      <span class="request__status${statusClass}"></span>
    `;

    button.querySelector(".request__method").textContent = request.method;
    button.querySelector(".request__url").textContent = request.path;
    button.querySelector(".request__host").textContent = request.host;
    button.querySelector(".request__status").textContent = request.status || request.type || "-";

    button.addEventListener("click", () => {
      state.selectedId = request.id;
      els.autoSelectLatest.checked = false;
      render();
    });

    els.requestList.append(button);
  }
}

function renderDetails(selected) {
  if (!selected) {
    els.selectedTitle.textContent = "No request selected";
    els.selectedMeta.textContent = "Open or reload a page while DevTools is open.";
    els.rawOutput.value = "";
    return;
  }

  els.selectedTitle.textContent = `${selected.method} ${selected.path}`;
  els.selectedMeta.textContent = `${selected.host} · ${selected.type || "other"} · ${selected.headers.length} headers · ${selected.body.length} body chars`;
  els.rawOutput.value = selected.raw;
}

function getVisibleRequests() {
  const query = els.filterInput.value.trim();
  const method = els.methodFilter.value;
  const type = els.typeFilter.value;

  return state.requests.filter((request) => {
    if (method && request.method !== method) {
      return false;
    }

    if (type && !matchesTypeFilter(request.type, type)) {
      return false;
    }

    if (!query) {
      return true;
    }

    const haystack = [
      request.method,
      request.url,
      request.host,
      request.path,
      request.mimeType,
      request.headers.map((header) => `${header.name}: ${header.value}`).join("\n")
    ].join("\n");

    return haystack.includes(query);
  });
}

function getRequestType(entry, response) {
  const resourceType = entry._resourceType || entry.resourceType || entry.type || "";
  const mimeType = response.content?.mimeType || "";

  if (resourceType === "fetch" || resourceType === "xhr") {
    return "fetch-xhr";
  }

  if (resourceType === "document" || resourceType === "main_frame" || resourceType === "sub_frame") {
    return "doc";
  }

  if (resourceType === "script") {
    return "js";
  }

  if (mimeType.includes("javascript") || mimeType.includes("ecmascript")) {
    return "js";
  }

  if (mimeType.includes("text/html")) {
    return "doc";
  }

  return resourceType || "";
}

function matchesTypeFilter(requestType, filterType) {
  return requestType === filterType;
}

function getSelectedRequest() {
  return state.requests.find((request) => request.id === state.selectedId) || null;
}

function updateMethodFilter() {
  const currentValue = els.methodFilter.value;
  const options = [new Option("All methods", "")];

  for (const method of [...state.methods].sort()) {
    options.push(new Option(method, method));
  }

  els.methodFilter.replaceChildren(...options);
  els.methodFilter.value = state.methods.has(currentValue) ? currentValue : "";
}

function showToast(message) {
  els.toast.textContent = message;
  els.toast.classList.add("is-visible");
  window.clearTimeout(showToast.timeout);
  showToast.timeout = window.setTimeout(() => {
    els.toast.classList.remove("is-visible");
  }, 1800);
}

async function copyText(value) {
  if (navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(value);
    return;
  }

  els.rawOutput.focus();
  els.rawOutput.select();

  if (!document.execCommand("copy")) {
    throw new Error("clipboard unavailable");
  }

  window.getSelection()?.removeAllRanges();
}

render();
