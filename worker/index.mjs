const MAX_UPLOAD_BYTES = 15 * 1024 * 1024;
const MAX_PREVIEW_BYTES = 2 * 1024 * 1024;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const IMAGE_TYPES = new Map([
  ["image/jpeg", { extension: "jpg", category: "Portrait" }],
  ["image/png", { extension: "png", category: "Artwork" }],
  ["image/webp", { extension: "webp", category: "Artwork" }]
]);
const CATEGORIES = new Map([
  ["portrait", "Portrait"],
  ["fashion", "Fashion"],
  ["lifestyle", "Lifestyle"],
  ["editorial", "Editorial"],
  ["artwork", "Artwork"]
]);
const PUBLIC_SITE_IMAGES = new Map([
  ["hero", "7594ab64-4552-46fe-805b-21e7f54bf493-0.png"],
  ["elegant-one", "c5900a62-6ff7-48a1-8787-a1170daf504a-0.png"],
  ["sunshine-girl", "c7844972-3526-42f7-9d42-779027d30416-0.png"],
  ["mysterious-one", "Botanical Grunge Ink.png"],
  ["night-study", "7594ab64-4552-46fe-805b-21e7f54bf493-0.png"],
  ["sunlight", "c7844972-3526-42f7-9d42-779027d30416-0.png"],
  ["close", "19704435-9d85-4871-a6e4-c40264839b28-0.png"],
  ["after-hours", "Botanical Grunge Ink.png"]
]);

function jsonResponse(body, status = 200, headers = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Cache-Control": "no-store",
      "Content-Type": "application/json; charset=utf-8",
      "X-Content-Type-Options": "nosniff",
      ...headers
    }
  });
}

function getAccessToken(request) {
  const authorization = request.headers.get("Authorization") || "";
  const match = authorization.match(/^Bearer\s+(\S+)$/i);
  return match ? match[1] : null;
}

function getSupabaseHeaders(env, accessToken, extraHeaders = {}) {
  const headers = {
    apikey: env.SUPABASE_PUBLISHABLE_KEY,
    ...extraHeaders
  };
  if (accessToken) headers.Authorization = `Bearer ${accessToken}`;
  return headers;
}

async function authorizeAdmin(request, env) {
  if (!env.SUPABASE_URL || !env.SUPABASE_PUBLISHABLE_KEY) {
    return { response: jsonResponse({ error: "Authentication service is not configured." }, 503) };
  }

  const accessToken = getAccessToken(request);
  if (!accessToken) {
    return { response: jsonResponse({ error: "Authentication required." }, 401) };
  }

  let userResponse;
  try {
    userResponse = await fetch(`${env.SUPABASE_URL}/auth/v1/user`, {
      headers: getSupabaseHeaders(env, accessToken)
    });
  } catch (error) {
    console.error("Supabase user verification request failed.", error);
    return { response: jsonResponse({ error: "Could not verify the signed-in user." }, 502) };
  }

  if (userResponse.status === 401 || userResponse.status === 403) {
    return { response: jsonResponse({ error: "The sign-in session is invalid." }, 401) };
  }
  if (!userResponse.ok) {
    console.error("Supabase user verification returned HTTP", userResponse.status);
    return { response: jsonResponse({ error: "Could not verify the signed-in user." }, 502) };
  }

  const user = await userResponse.json();
  if (!user || typeof user.id !== "string" || !UUID_PATTERN.test(user.id)) {
    return { response: jsonResponse({ error: "The signed-in user is invalid." }, 401) };
  }

  let roleResponse;
  try {
    roleResponse = await fetch(`${env.SUPABASE_URL}/rest/v1/rpc/is_nocturne_admin`, {
      method: "POST",
      headers: getSupabaseHeaders(env, accessToken, { "Content-Type": "application/json" }),
      body: "{}"
    });
  } catch (error) {
    console.error("Supabase administrator check request failed.", error);
    return { response: jsonResponse({ error: "Could not verify administrator access." }, 502) };
  }

  if (!roleResponse.ok) {
    console.error("Supabase administrator check returned HTTP", roleResponse.status);
    return { response: jsonResponse({ error: "Could not verify administrator access." }, 502) };
  }

  if ((await roleResponse.json()) !== true) {
    return { response: jsonResponse({ error: "Administrator access required." }, 403) };
  }

  return { user, accessToken };
}

function isValidImage(type, bytes) {
  if (type === "image/jpeg") {
    return bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  }
  if (type === "image/png") {
    return bytes.length >= 8
      && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47
      && bytes[4] === 0x0d && bytes[5] === 0x0a && bytes[6] === 0x1a && bytes[7] === 0x0a;
  }
  if (type === "image/webp") {
    return bytes.length >= 12
      && String.fromCharCode(...bytes.slice(0, 4)) === "RIFF"
      && String.fromCharCode(...bytes.slice(8, 12)) === "WEBP";
  }
  return false;
}

function getWebpDimensions(bytes) {
  if (!isValidImage("image/webp", bytes)) return null;

  const readUint24 = (offset) => bytes[offset] | (bytes[offset + 1] << 8) | (bytes[offset + 2] << 16);
  let offset = 12;
  while (offset + 8 <= bytes.length) {
    const chunkType = String.fromCharCode(...bytes.slice(offset, offset + 4));
    const chunkSize = bytes[offset + 4]
      | (bytes[offset + 5] << 8)
      | (bytes[offset + 6] << 16)
      | (bytes[offset + 7] << 24);
    const payload = offset + 8;
    if (chunkSize < 0 || payload + chunkSize > bytes.length) return null;

    if (chunkType === "VP8X" && chunkSize >= 10) {
      return { width: readUint24(payload + 4) + 1, height: readUint24(payload + 7) + 1 };
    }
    if (chunkType === "VP8L" && chunkSize >= 5 && bytes[payload] === 0x2f) {
      const width = 1 + bytes[payload + 1] + ((bytes[payload + 2] & 0x3f) << 8);
      const height = 1 + ((bytes[payload + 2] & 0xc0) >> 6)
        + (bytes[payload + 3] << 2)
        + ((bytes[payload + 4] & 0x0f) << 10);
      return { width, height };
    }
    if (chunkType === "VP8 " && chunkSize >= 10
      && bytes[payload + 3] === 0x9d
      && bytes[payload + 4] === 0x01
      && bytes[payload + 5] === 0x2a) {
      const width = bytes[payload + 6] | ((bytes[payload + 7] & 0x3f) << 8);
      const height = bytes[payload + 8] | ((bytes[payload + 9] & 0x3f) << 8);
      return width && height ? { width, height } : null;
    }

    offset = payload + chunkSize + (chunkSize % 2);
  }
  return null;
}

function tableUrl(env, table, query) {
  const url = new URL(`${env.SUPABASE_URL}/rest/v1/${table}`);
  url.search = query.toString();
  return url;
}

function mediaTableUrl(env, query) {
  return tableUrl(env, "media_assets", query);
}

async function deleteStoredMediaObjects(env, storageKeys, context) {
  for (const storageKey of storageKeys) {
    try {
      await env.MEDIA_BUCKET.delete(storageKey);
    } catch (error) {
      console.error(`${context} Could not remove R2 object ${storageKey}.`, error);
    }
  }
}

async function rollbackUploadedAsset(env, accessToken, assetId, storageKeys) {
  try {
    const response = await fetch(mediaTableUrl(env, new URLSearchParams({ id: `eq.${assetId}` })), {
      method: "DELETE",
      headers: getSupabaseHeaders(env, accessToken)
    });
    if (!response.ok) {
      console.error("Could not remove media metadata after upload failure; HTTP", response.status);
    }
  } catch (error) {
    console.error("Could not remove media metadata after upload failure.", error);
  }
  await deleteStoredMediaObjects(env, storageKeys, "Upload rollback failed.");
}

async function handleUpload(request, env) {
  if (!env.MEDIA_BUCKET || !env.MEDIA_BUCKET_NAME) {
    return jsonResponse({ error: "Media storage is not configured." }, 503);
  }

  const auth = await authorizeAdmin(request, env);
  if (auth.response) return auth.response;

  const contentLength = Number(request.headers.get("Content-Length"));
  if (Number.isFinite(contentLength) && contentLength > MAX_UPLOAD_BYTES + MAX_PREVIEW_BYTES + 128 * 1024) {
    return jsonResponse({ error: "The upload exceeds the 15 MB limit." }, 413);
  }

  let form;
  try {
    form = await request.formData();
  } catch (error) {
    return jsonResponse({ error: "The upload form could not be read." }, 400);
  }

  const file = form.get("file");
  if (!file || typeof file.arrayBuffer !== "function" || typeof file.size !== "number") {
    return jsonResponse({ error: "Choose an image file to upload." }, 400);
  }
  if (file.size < 1 || file.size > MAX_UPLOAD_BYTES) {
    return jsonResponse({ error: "The image must be smaller than 15 MB." }, 413);
  }

  const imageType = IMAGE_TYPES.get(file.type);
  if (!imageType) {
    return jsonResponse({ error: "Only JPEG, PNG, and WebP images are supported." }, 415);
  }

  const bytes = new Uint8Array(await file.arrayBuffer());
  if (!isValidImage(file.type, bytes)) {
    return jsonResponse({ error: "The file content does not match its image type." }, 415);
  }

  const preview = form.get("preview");
  if (!preview || typeof preview.arrayBuffer !== "function" || typeof preview.size !== "number") {
    return jsonResponse({ error: "A watermarked public preview is required." }, 400);
  }
  if (preview.size < 1 || preview.size > MAX_PREVIEW_BYTES) {
    return jsonResponse({ error: "The public preview must be smaller than 2 MB." }, 413);
  }
  if (preview.type !== "image/webp") {
    return jsonResponse({ error: "The public preview must be a WebP image." }, 415);
  }
  const previewBytes = new Uint8Array(await preview.arrayBuffer());
  if (!isValidImage("image/webp", previewBytes)) {
    return jsonResponse({ error: "The preview content does not match WebP format." }, 415);
  }
  const previewDimensions = getWebpDimensions(previewBytes);
  if (!previewDimensions) {
    return jsonResponse({ error: "The WebP preview dimensions could not be verified." }, 415);
  }
  if (Math.max(previewDimensions.width, previewDimensions.height) > 800) {
    return jsonResponse({ error: "The public preview must be 800 px or smaller on its longest side." }, 400);
  }

  const rawTitle = form.get("title");
  const title = typeof rawTitle === "string" && rawTitle.trim()
    ? rawTitle.trim()
    : file.name.replace(/\.[^.]+$/, "").trim();
  const rawDescription = form.get("description");
  const description = typeof rawDescription === "string" ? rawDescription.trim() : "";
  const rawPersonaId = form.get("persona_id");
  const personaId = typeof rawPersonaId === "string" && rawPersonaId ? rawPersonaId : null;
  const rawCategory = form.get("category");
  const category = typeof rawCategory === "string" ? CATEGORIES.get(rawCategory.toLowerCase()) : null;

  if (!title || title.length > 200) {
    return jsonResponse({ error: "Title must be between 1 and 200 characters." }, 400);
  }
  if (description.length > 2000) {
    return jsonResponse({ error: "Description must not exceed 2,000 characters." }, 400);
  }
  if (personaId && !UUID_PATTERN.test(personaId)) {
    return jsonResponse({ error: "The selected persona is invalid." }, 400);
  }
  if (!category) {
    return jsonResponse({ error: "Choose a valid media category." }, 400);
  }

  const assetId = crypto.randomUUID();
  const storageKey = `media/${new Date().toISOString().slice(0, 10)}/${assetId}.${imageType.extension}`;
  const previewKey = `previews/${assetId}.webp`;
  const storedKeys = [];
  try {
    await env.MEDIA_BUCKET.put(storageKey, bytes, {
      httpMetadata: {
        cacheControl: "private, no-store",
        contentType: file.type
      }
    });
    storedKeys.push(storageKey);
    await env.MEDIA_BUCKET.put(previewKey, previewBytes, {
      httpMetadata: {
        cacheControl: "private, no-store",
        contentType: "image/webp"
      }
    });
    storedKeys.push(previewKey);
  } catch (error) {
    console.error("Original or preview could not be stored in R2.", error);
    await deleteStoredMediaObjects(env, storedKeys, "Upload cleanup failed.");
    return jsonResponse({ error: "The image could not be stored." }, 502);
  }

  const metadata = {
    id: assetId,
    title,
    description: description || null,
    persona_id: personaId,
    category,
    status: "draft",
    storage_bucket: env.MEDIA_BUCKET_NAME,
    storage_key: storageKey,
    mime_type: file.type,
    file_size: file.size,
    uploaded_by: auth.user.id
  };

  let insertResponse;
  try {
    insertResponse = await fetch(mediaTableUrl(env, new URLSearchParams({ select: "*" })), {
      method: "POST",
      headers: getSupabaseHeaders(env, auth.accessToken, {
        "Content-Type": "application/json",
        Prefer: "return=representation"
      }),
      body: JSON.stringify(metadata)
    });
  } catch (error) {
    console.error("Media metadata insert request failed.", error);
    await rollbackUploadedAsset(env, auth.accessToken, assetId, storedKeys);
    return jsonResponse({ error: "The image was stored, but its metadata could not be saved." }, 502);
  }

  if (!insertResponse.ok) {
    console.error("Media metadata insert returned HTTP", insertResponse.status);
    await rollbackUploadedAsset(env, auth.accessToken, assetId, storedKeys);
    return jsonResponse({ error: "The image metadata could not be saved." }, 502);
  }

  let rows;
  try {
    rows = await insertResponse.json();
  } catch (error) {
    console.error("Media metadata insert response was not valid JSON.", error);
    await rollbackUploadedAsset(env, auth.accessToken, assetId, storedKeys);
    return jsonResponse({ error: "The image was stored, but the saved record could not be read." }, 502);
  }

  if (!Array.isArray(rows) || !rows[0] || rows[0].id !== assetId) {
    await rollbackUploadedAsset(env, auth.accessToken, assetId, storedKeys);
    return jsonResponse({ error: "The image was stored, but no media record was returned." }, 502);
  }

  return jsonResponse({ asset: rows[0] }, 201);
}

async function fetchPublicRows(env, table, query) {
  let response;
  try {
    response = await fetch(tableUrl(env, table, query), {
      headers: getSupabaseHeaders(env, null)
    });
  } catch (error) {
    console.error(`Public ${table} request failed.`, error);
    throw new Error(`Public ${table} request failed.`);
  }

  if (!response.ok) {
    console.error(`Public ${table} request returned HTTP`, response.status);
    throw new Error(`Public ${table} request failed.`);
  }

  let rows;
  try {
    rows = await response.json();
  } catch (error) {
    console.error(`Public ${table} response was not valid JSON.`, error);
    throw new Error(`Public ${table} response was invalid.`);
  }

  if (!Array.isArray(rows)) {
    throw new Error(`Public ${table} response was invalid.`);
  }
  return rows;
}

async function handlePublicContent(env) {
  if (!env.SUPABASE_URL || !env.SUPABASE_PUBLISHABLE_KEY) {
    return jsonResponse({ error: "Public content is not configured." }, 503);
  }

  try {
    const [personas, media] = await Promise.all([
      fetchPublicRows(env, "personas", new URLSearchParams({
        select: "id,slug,name,tagline,bio,is_active",
        is_active: "eq.true",
        order: "name.asc"
      })),
      fetchPublicRows(env, "media_assets", new URLSearchParams({
        select: "id,title,description,persona_id,category,created_at",
        status: "eq.published",
        order: "created_at.desc",
        limit: "12"
      }))
    ]);
    return jsonResponse({ personas, media });
  } catch (error) {
    console.error("Public content could not be loaded.", error);
    return jsonResponse({ error: "Public content could not be loaded." }, 502);
  }
}

async function handlePublicSiteImage(env, name) {
  if (!env.MEDIA_BUCKET || !env.MEDIA_BUCKET_NAME) {
    return jsonResponse({ error: "Media storage is not configured." }, 503);
  }

  const key = PUBLIC_SITE_IMAGES.get(name);
  if (!key) return jsonResponse({ error: "Image not found." }, 404);

  let object;
  try {
    object = await env.MEDIA_BUCKET.get(key);
  } catch (error) {
    console.error("Public site image read failed.", error);
    return jsonResponse({ error: "Image could not be loaded." }, 502);
  }
  if (!object) return jsonResponse({ error: "Image not found." }, 404);

  return new Response(object.body, {
    headers: {
      "Cache-Control": "public, max-age=86400, stale-while-revalidate=604800",
      "Content-Length": String(object.size),
      "Content-Type": "image/png",
      "X-Content-Type-Options": "nosniff"
    }
  });
}

async function handlePublicCollections(env) {
  if (!env.SUPABASE_URL || !env.SUPABASE_PUBLISHABLE_KEY) {
    return jsonResponse({ error: "Public content is not configured." }, 503);
  }

  try {
    const collections = await fetchPublicRows(env, "collections", new URLSearchParams({
      select: "id,title,slug,description,cover_media_id,created_at",
      status: "eq.published",
      order: "created_at.desc",
      limit: "12"
    }));
    return jsonResponse({ collections });
  } catch (error) {
    console.error("Public collections could not be loaded.", error);
    return jsonResponse({ error: "Public collections could not be loaded." }, 502);
  }
}

async function handlePublicWebsiteContent(env) {
  if (!env.SUPABASE_URL || !env.SUPABASE_PUBLISHABLE_KEY) {
    return jsonResponse({ error: "Public content is not configured." }, 503);
  }

  try {
    const rows = await fetchPublicRows(env, "site_content", new URLSearchParams({
      select: "content_value",
      content_key: "eq.homepage",
      status: "eq.published",
      limit: "1"
    }));
    const value = rows[0]?.content_value;
    const content = value && typeof value === "object" && !Array.isArray(value) ? value : null;
    return jsonResponse({ content });
  } catch (error) {
    console.error("Public website content could not be loaded.", error);
    return jsonResponse({ error: "Public website content could not be loaded." }, 502);
  }
}

async function handlePublicCollection(env, slug) {
  if (!env.SUPABASE_URL || !env.SUPABASE_PUBLISHABLE_KEY) {
    return jsonResponse({ error: "Public content is not configured." }, 503);
  }
  if (!slug || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) {
    return jsonResponse({ error: "A valid collection slug is required." }, 400);
  }

  try {
    const collections = await fetchPublicRows(env, "collections", new URLSearchParams({
      select: "id,title,slug,description,cover_media_id,created_at",
      slug: `eq.${slug}`,
      status: "eq.published",
      limit: "1"
    }));
    const collection = collections[0];
    if (!collection || !UUID_PATTERN.test(collection.id)) {
      return jsonResponse({ error: "Collection not found." }, 404);
    }

    const collectionItems = await fetchPublicRows(env, "collection_items", new URLSearchParams({
      select: "id,collection_id,media_id,sort_order",
      collection_id: `eq.${collection.id}`,
      order: "sort_order.asc"
    }));
    const mediaIds = [...new Set(collectionItems
      .map((item) => item.media_id)
      .filter((id) => typeof id === "string" && UUID_PATTERN.test(id)))];
    let media = [];

    if (mediaIds.length) {
      media = await fetchPublicRows(env, "media_assets", new URLSearchParams({
        select: "id,title,description,persona_id,category,created_at",
        id: `in.(${mediaIds.join(",")})`,
        status: "eq.published"
      }));
    }

    const mediaById = new Map(media.map((asset) => [asset.id, asset]));
    const items = collectionItems
      .map((item) => {
        const asset = mediaById.get(item.media_id);
        return asset ? { ...asset, sort_order: item.sort_order } : null;
      })
      .filter(Boolean);

    return jsonResponse({ collection, items });
  } catch (error) {
    console.error("Public collection could not be loaded.", error);
    return jsonResponse({ error: "Public collection could not be loaded." }, 502);
  }
}

async function getVisibleMedia(request, env, id, previewOnly = false) {
  if (!env.SUPABASE_URL || !env.SUPABASE_PUBLISHABLE_KEY || !env.MEDIA_BUCKET) {
    return jsonResponse({ error: "Media service is not configured." }, 503);
  }

  const accessToken = getAccessToken(request);
  const query = new URLSearchParams({
    select: "id,storage_bucket,storage_key,mime_type",
    id: `eq.${id}`,
    limit: "1"
  });

  let response;
  try {
    response = await fetch(mediaTableUrl(env, query), {
      headers: getSupabaseHeaders(env, accessToken)
    });
  } catch (error) {
    console.error("Media metadata read request failed.", error);
    return jsonResponse({ error: "Media metadata could not be loaded." }, 502);
  }

  if (!response.ok) {
    console.error("Media metadata read returned HTTP", response.status);
    return jsonResponse({ error: "Media metadata could not be loaded." }, 502);
  }

  const rows = await response.json();
  const asset = Array.isArray(rows) ? rows[0] : null;
  if (!asset || asset.storage_bucket !== env.MEDIA_BUCKET_NAME || typeof asset.storage_key !== "string") {
    return jsonResponse({ error: "Media not found." }, 404);
  }

  const previewKey = `previews/${id}.webp`;
  let object;
  let contentType;
  try {
    object = await env.MEDIA_BUCKET.get(previewKey);
    if (object) {
      contentType = "image/webp";
    } else if (previewOnly) {
      return jsonResponse({ error: "Public preview not found." }, 404);
    } else {
      object = await env.MEDIA_BUCKET.get(asset.storage_key);
      contentType = IMAGE_TYPES.has(asset.mime_type) ? asset.mime_type : "application/octet-stream";
    }
  } catch (error) {
    console.error("R2 media read failed.", error);
    return jsonResponse({ error: "Media could not be loaded." }, 502);
  }
  if (!object) {
    return jsonResponse({ error: "Media not found." }, 404);
  }

  return new Response(object.body, {
    headers: {
      "Cache-Control": "private, no-store",
      "Content-Length": String(object.size),
      "Content-Type": contentType,
      "X-Content-Type-Options": "nosniff"
    }
  });
}

async function handleOriginalMedia(request, env, id) {
  if (!env.MEDIA_BUCKET || !env.MEDIA_BUCKET_NAME) {
    return jsonResponse({ error: "Media storage is not configured." }, 503);
  }

  const auth = await authorizeAdmin(request, env);
  if (auth.response) return auth.response;

  const query = new URLSearchParams({
    select: "id,storage_bucket,storage_key,mime_type",
    id: `eq.${id}`,
    limit: "1"
  });
  let response;
  try {
    response = await fetch(mediaTableUrl(env, query), {
      headers: getSupabaseHeaders(env, auth.accessToken)
    });
  } catch (error) {
    console.error("Original media metadata request failed.", error);
    return jsonResponse({ error: "Original media could not be loaded." }, 502);
  }
  if (!response.ok) {
    console.error("Original media metadata request returned HTTP", response.status);
    return jsonResponse({ error: "Original media could not be loaded." }, 502);
  }

  const rows = await response.json();
  const asset = Array.isArray(rows) ? rows[0] : null;
  if (!asset || asset.storage_bucket !== env.MEDIA_BUCKET_NAME || typeof asset.storage_key !== "string") {
    return jsonResponse({ error: "Media not found." }, 404);
  }

  let object;
  try {
    object = await env.MEDIA_BUCKET.get(asset.storage_key);
  } catch (error) {
    console.error("R2 original media read failed.", error);
    return jsonResponse({ error: "Original media could not be loaded." }, 502);
  }
  if (!object) return jsonResponse({ error: "Media not found." }, 404);

  const imageType = IMAGE_TYPES.get(asset.mime_type);
  const extension = imageType?.extension || "bin";
  return new Response(object.body, {
    headers: {
      "Cache-Control": "private, no-store",
      "Content-Disposition": `attachment; filename="${id}.${extension}"`,
      "Content-Length": String(object.size),
      "Content-Type": imageType ? asset.mime_type : "application/octet-stream",
      "X-Content-Type-Options": "nosniff"
    }
  });
}

async function handleDelete(request, env, id) {
  if (!env.MEDIA_BUCKET || !env.MEDIA_BUCKET_NAME) {
    return jsonResponse({ error: "Media storage is not configured." }, 503);
  }

  const auth = await authorizeAdmin(request, env);
  if (auth.response) return auth.response;

  const query = new URLSearchParams({
    select: "id,storage_bucket,storage_key",
    id: `eq.${id}`,
    limit: "1"
  });
  let lookupResponse;
  try {
    lookupResponse = await fetch(mediaTableUrl(env, query), {
      headers: getSupabaseHeaders(env, auth.accessToken)
    });
  } catch (error) {
    console.error("Media delete lookup request failed.", error);
    return jsonResponse({ error: "The media record could not be loaded." }, 502);
  }
  if (!lookupResponse.ok) {
    console.error("Media delete lookup returned HTTP", lookupResponse.status);
    return jsonResponse({ error: "The media record could not be loaded." }, 502);
  }

  const rows = await lookupResponse.json();
  const asset = Array.isArray(rows) ? rows[0] : null;
  if (!asset) return jsonResponse({ error: "Media not found." }, 404);
  if (asset.storage_bucket !== env.MEDIA_BUCKET_NAME || typeof asset.storage_key !== "string") {
    return jsonResponse({ error: "The media record does not use the configured storage bucket." }, 409);
  }

  let deleteResponse;
  try {
    deleteResponse = await fetch(mediaTableUrl(env, new URLSearchParams({ id: `eq.${id}` })), {
      method: "DELETE",
      headers: getSupabaseHeaders(env, auth.accessToken, { Prefer: "return=representation" })
    });
  } catch (error) {
    console.error("Media metadata delete request failed.", error);
    return jsonResponse({ error: "The media record could not be deleted." }, 502);
  }
  if (!deleteResponse.ok) {
    console.error("Media metadata delete returned HTTP", deleteResponse.status);
    return jsonResponse({ error: "The media record could not be deleted." }, 502);
  }

  const deletedRows = await deleteResponse.json();
  if (!Array.isArray(deletedRows) || deletedRows.length === 0) {
    return jsonResponse({ error: "Media not found." }, 404);
  }

  try {
    await env.MEDIA_BUCKET.delete(asset.storage_key);
    await env.MEDIA_BUCKET.delete(`previews/${asset.id}.webp`);
  } catch (error) {
    console.error("Media metadata was deleted, but R2 cleanup failed.", error);
    return jsonResponse({
      deleted: true,
      warning: "The media record was deleted, but its original or preview file needs cleanup."
    }, 202);
  }

  return jsonResponse({ deleted: true });
}

export default {
  async fetch(request, env) {
    try {
      const url = new URL(request.url);
      if (url.pathname === "/api/public/content" && request.method === "GET") {
        return await handlePublicContent(env);
      }
      const siteImageMatch = url.pathname.match(/^\/api\/public\/site-image\/([a-z0-9-]+)$/i);
      if (siteImageMatch && request.method === "GET") {
        return await handlePublicSiteImage(env, siteImageMatch[1].toLowerCase());
      }
      if (url.pathname === "/api/public/collections" && request.method === "GET") {
        return await handlePublicCollections(env);
      }
      if (url.pathname === "/api/public/site-content" && request.method === "GET") {
        return await handlePublicWebsiteContent(env);
      }
      if (url.pathname === "/api/public/collection" && request.method === "GET") {
        return await handlePublicCollection(env, url.searchParams.get("slug"));
      }
      if (url.pathname === "/api/media" && request.method === "POST") {
        return await handleUpload(request, env);
      }

      const previewMatch = url.pathname.match(/^\/api\/media\/([0-9a-f-]+)\/preview$/i);
      if (previewMatch && !UUID_PATTERN.test(previewMatch[1])) {
        return jsonResponse({ error: "Invalid media id." }, 400);
      }
      if (previewMatch && request.method === "GET") {
        return await getVisibleMedia(request, env, previewMatch[1], true);
      }

      const originalMatch = url.pathname.match(/^\/api\/media\/([0-9a-f-]+)\/original$/i);
      if (originalMatch && !UUID_PATTERN.test(originalMatch[1])) {
        return jsonResponse({ error: "Invalid media id." }, 400);
      }
      if (originalMatch && request.method === "GET") {
        return await handleOriginalMedia(request, env, originalMatch[1]);
      }

      const mediaMatch = url.pathname.match(/^\/api\/media\/([0-9a-f-]+)$/i);
      if (mediaMatch && !UUID_PATTERN.test(mediaMatch[1])) {
        return jsonResponse({ error: "Invalid media id." }, 400);
      }
      if (mediaMatch && request.method === "GET") {
        return await getVisibleMedia(request, env, mediaMatch[1]);
      }
      if (mediaMatch && request.method === "DELETE") {
        return await handleDelete(request, env, mediaMatch[1]);
      }
      if (url.pathname.startsWith("/api/")) {
        return jsonResponse({ error: "Not found." }, 404);
      }

      return await env.ASSETS.fetch(request);
    } catch (error) {
      console.error("Unhandled Worker request error.", error);
      return jsonResponse({ error: "The request could not be completed." }, 500);
    }
  }
};
