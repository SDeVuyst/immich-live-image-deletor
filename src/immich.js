function toApiBase(serverUrl) {
  const raw = String(serverUrl || "").trim();
  if (!raw) throw new Error("IMMICH_SERVER_URL is required");
  const noTrailing = raw.replace(/\/+$/, "");
  // Immich OpenAPI server is "/api"
  return noTrailing.endsWith("/api") ? noTrailing : `${noTrailing}/api`;
}

export function createImmichClient({ serverUrl, apiKey }) {
  const baseUrl = toApiBase(serverUrl);
  const key = String(apiKey || "").trim();
  if (!key) throw new Error("IMMICH_API_KEY is required");

  async function request(path, { method = "GET", body } = {}) {
    // Important: `new URL("/x", "http://host/api")` drops the "/api" part.
    // So we ensure the base ends with "/" and the path is relative (no leading "/").
    const base = baseUrl.endsWith("/") ? baseUrl : `${baseUrl}/`;
    const relPath = String(path).replace(/^\/+/, "");
    const url = new URL(relPath, base);
    const res = await fetch(url, {
      method,
      headers: {
        "x-api-key": key,
        ...(body ? { "content-type": "application/json" } : {})
      },
      body: body ? JSON.stringify(body) : undefined
    });

    if (res.status === 204) return null;

    const text = await res.text();
    const data = text ? safeJson(text) : null;
    if (!res.ok) {
      const msg = data?.message || data?.error || text || `${res.status} ${res.statusText}`;
      throw new Error(`Immich API error ${res.status}: ${msg}`);
    }
    return data;
  }

  return {
    /**
     * POST /search/metadata
     * Returns: SearchResponseDto { assets: { items: AssetResponseDto[], total, ... } }
     */
    searchAssets: (metadataSearchDto) => request("/search/metadata", { method: "POST", body: metadataSearchDto }),

    /**
     * PUT /assets/{id}
     * Body: UpdateAssetDto (supports livePhotoVideoId: null)
     */
    updateAsset: (id, updateAssetDto) =>
      request(`/assets/${encodeURIComponent(id)}`, { method: "PUT", body: updateAssetDto }),

    /**
     * DELETE /assets
     * Body: AssetBulkDeleteDto { ids: string[], force?: boolean }
     */
    deleteAssets: (assetBulkDeleteDto) => request("/assets", { method: "DELETE", body: assetBulkDeleteDto })
  };
}

function safeJson(text) {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

