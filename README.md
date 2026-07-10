# Raw HTTP Request Copier

A minimal Chrome DevTools extension that captures requests from the Network stream and converts the selected entry to a raw HTTP request.

## Install

1. Open `chrome://extensions`.
2. Enable **Developer mode**.
3. Click **Load unpacked**.
4. Select this directory.
5. Open DevTools and use the **Raw HTTP** panel.

## Usage

Keep DevTools open, reload or use the target page, optionally filter by method or type, select a request in the **Raw HTTP** panel, then click **Copy Raw**.

Type filters include:

- **Fetch/XHR**
- **Doc**
- **JS**

The generated request includes:

- Request line, path, query string, and HTTP version.
- `Host` when Chrome did not expose one.
- Request headers exposed by the DevTools HAR entry.
- Request body from `request.postData`, when Chrome includes it.
- `Content-Length` when a body exists and the header is absent.

Chrome extensions cannot currently inject a custom context-menu command into the built-in Network request table, so this extension provides a dedicated DevTools panel fed by `chrome.devtools.network.onRequestFinished`.
