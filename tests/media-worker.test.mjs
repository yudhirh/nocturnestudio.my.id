import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import worker from "../worker/index.mjs";

const originalFetch = globalThis.fetch;
const userId = "123e4567-e89b-42d3-a456-426614174000";
const mediaId = "223e4567-e89b-42d3-a456-426614174000";
const collectionId = "323e4567-e89b-42d3-a456-426614174000";
const pngBytes = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

function makeWebpHeader(width, height) {
  const widthMinusOne = width - 1;
  const heightMinusOne = height - 1;
  const widthBytes = [widthMinusOne & 0xff, (widthMinusOne >>> 8) & 0xff, (widthMinusOne >>> 16) & 0xff];
  const heightBytes = [heightMinusOne & 0xff, (heightMinusOne >>> 8) & 0xff, (heightMinusOne >>> 16) & 0xff];
  return Uint8Array.from([
    0x52, 0x49, 0x46, 0x46, 0x16, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50,
    0x56, 0x50, 0x38, 0x58, 0x0a, 0x00, 0x00, 0x00,
    0, 0, 0, 0, ...widthBytes, ...heightBytes
  ]);
}

const webpBytes = makeWebpHeader(800, 600);

afterEach(() => {
  globalThis.fetch = originalFetch;
});

function createBucket() {
  const objects = new Map();
  return {
    objects,
    async put(key, value, options) {
      objects.set(key, { value: new Uint8Array(value), options });
    },
    async get(key) {
      const object = objects.get(key);
      if (!object) return null;
      return {
        body: new Response(object.value).body,
        size: object.value.byteLength
      };
    },
    async delete(key) {
      objects.delete(key);
    }
  };
}

function createEnv(bucket = createBucket()) {
  return {
    SUPABASE_URL: "https://nocturne-test.supabase.co",
    SUPABASE_PUBLISHABLE_KEY: "sb_publishable_test",
    MEDIA_BUCKET_NAME: "nocturne-studio-asset",
    MEDIA_BUCKET: bucket,
    ASSETS: { fetch: async () => new Response("static asset") }
  };
}

function mockAuth({ isAdmin = true, user = { id: userId }, onRequest } = {}) {
  return async (input, init = {}) => {
    const url = new URL(input);
    if (url.pathname === "/auth/v1/user") {
      return new Response(JSON.stringify(user), { status: 200 });
    }
    if (url.pathname === "/rest/v1/rpc/is_nocturne_admin") {
      return new Response(JSON.stringify(isAdmin), { status: 200 });
    }
    return onRequest ? onRequest(url, init) : new Response("unexpected request", { status: 500 });
  };
}

function uploadRequest(fileBytes = pngBytes, type = "image/png", personaId = userId, includePreview = true, previewBytes = webpBytes) {
  const form = new FormData();
  form.append("file", new Blob([fileBytes], { type }), "nocturne.png");
  if (includePreview) form.append("preview", new Blob([previewBytes], { type: "image/webp" }), "preview.webp");
  form.append("title", "Night Study");
  form.append("description", "A test image");
  form.append("persona_id", personaId);
  form.append("category", "portrait");
  return new Request("https://nocturnestudio.test/api/media", {
    method: "POST",
    headers: { Authorization: "Bearer test-access-token" },
    body: form
  });
}

test("upload requires an authenticated administrator", async () => {
  const bucket = createBucket();
  const env = createEnv(bucket);
  let userLookups = 0;
  globalThis.fetch = async () => {
    userLookups += 1;
    return new Response(JSON.stringify({ id: userId }), { status: 200 });
  };

  const response = await worker.fetch(
    new Request("https://nocturnestudio.test/api/media", { method: "POST" }),
    env
  );

  assert.equal(response.status, 401);
  assert.equal(userLookups, 0);
  assert.equal(bucket.objects.size, 0);
});

test("non-admin upload is rejected before writing to R2", async () => {
  const bucket = createBucket();
  const env = createEnv(bucket);
  globalThis.fetch = mockAuth({ isAdmin: false });

  const response = await worker.fetch(uploadRequest(), env);

  assert.equal(response.status, 403);
  assert.equal(bucket.objects.size, 0);
});

test("valid admin upload writes a private object and RLS-authorized metadata", async () => {
  const bucket = createBucket();
  const env = createEnv(bucket);
  let insertedMetadata;
  globalThis.fetch = mockAuth({
    onRequest: async (url, init) => {
      assert.equal(url.pathname, "/rest/v1/media_assets");
      assert.equal(init.method, "POST");
      insertedMetadata = JSON.parse(init.body);
      return new Response(JSON.stringify([{ id: mediaId, ...insertedMetadata }]), { status: 201 });
    }
  });

  const response = await worker.fetch(uploadRequest(), env);
  const result = await response.json();

  assert.equal(response.status, 201);
  assert.equal(result.asset.id, insertedMetadata.id);
  assert.equal(insertedMetadata.title, "Night Study");
  assert.equal(insertedMetadata.persona_id, userId);
  assert.equal(insertedMetadata.category, "Portrait");
  assert.equal(insertedMetadata.status, "draft");
  assert.equal(insertedMetadata.id, result.asset.id);
  assert.equal(insertedMetadata.uploaded_by, userId);
  assert.equal(insertedMetadata.storage_bucket, "nocturne-studio-asset");
  assert.equal(bucket.objects.size, 2);
  assert.deepEqual(bucket.objects.get(`previews/${result.asset.id}.webp`).value, webpBytes);
});

test("upload requires a watermarked preview before storing an original", async () => {
  const bucket = createBucket();
  const env = createEnv(bucket);
  globalThis.fetch = mockAuth();

  const response = await worker.fetch(uploadRequest(pngBytes, "image/png", userId, false), env);
  const result = await response.json();

  assert.equal(response.status, 400);
  assert.equal(result.error, "A watermarked public preview is required.");
  assert.equal(bucket.objects.size, 0);
});

test("upload rejects public previews larger than 800 pixels", async () => {
  const bucket = createBucket();
  const env = createEnv(bucket);
  globalThis.fetch = mockAuth();

  const response = await worker.fetch(
    uploadRequest(pngBytes, "image/png", userId, true, makeWebpHeader(801, 600)),
    env
  );
  const result = await response.json();

  assert.equal(response.status, 400);
  assert.equal(result.error, "The public preview must be 800 px or smaller on its longest side.");
  assert.equal(bucket.objects.size, 0);
});

test("upload rejects image bytes that do not match the declared type", async () => {
  const bucket = createBucket();
  const env = createEnv(bucket);
  globalThis.fetch = mockAuth();

  const response = await worker.fetch(uploadRequest(Uint8Array.from([1, 2, 3])), env);

  assert.equal(response.status, 415);
  assert.equal(bucket.objects.size, 0);
});

test("metadata insert failure removes both original and preview objects", async () => {
  const bucket = createBucket();
  const env = createEnv(bucket);
  globalThis.fetch = mockAuth({
    onRequest: async (url, init) => {
      if (init.method === "POST") return new Response("insert failed", { status: 500 });
      if (init.method === "DELETE") return new Response("[]", { status: 200 });
      return new Response("unexpected request", { status: 500 });
    }
  });

  const response = await worker.fetch(uploadRequest(), env);

  assert.equal(response.status, 502);
  assert.equal(bucket.objects.size, 0);
});

test("upload rejects a persona slug instead of a database UUID", async () => {
  const bucket = createBucket();
  const env = createEnv(bucket);
  globalThis.fetch = mockAuth();

  const response = await worker.fetch(uploadRequest(pngBytes, "image/png", "sunshine"), env);
  const result = await response.json();

  assert.equal(response.status, 400);
  assert.equal(result.error, "The selected persona is invalid.");
  assert.equal(bucket.objects.size, 0);
});

test("new public media delivery returns the preview instead of the original", async () => {
  const bucket = createBucket();
  const env = createEnv(bucket);
  const key = "media/test/published.png";
  bucket.objects.set(key, { value: pngBytes });
  bucket.objects.set(`previews/${mediaId}.webp`, { value: webpBytes });
  let restHeaders;
  globalThis.fetch = mockAuth({
    onRequest: async (url, init) => {
      restHeaders = new Headers(init.headers);
      return new Response(JSON.stringify([{
        id: mediaId,
        storage_bucket: "nocturne-studio-asset",
        storage_key: key,
        mime_type: "image/png"
      }]), { status: 200 });
    }
  });

  const response = await worker.fetch(
    new Request(`https://nocturnestudio.test/api/media/${mediaId}`),
    env
  );

  assert.equal(response.status, 200);
  assert.equal(restHeaders.get("apikey"), "sb_publishable_test");
  assert.equal(restHeaders.has("Authorization"), false);
  assert.equal(response.headers.get("Cache-Control"), "private, no-store");
  assert.equal(response.headers.get("Content-Type"), "image/webp");
  assert.deepEqual(new Uint8Array(await response.arrayBuffer()), webpBytes);
});

test("legacy public media without a preview keeps its existing delivery", async () => {
  const bucket = createBucket();
  const env = createEnv(bucket);
  const key = "media/test/legacy.png";
  bucket.objects.set(key, { value: pngBytes });
  globalThis.fetch = mockAuth({
    onRequest: async () => new Response(JSON.stringify([{
      id: mediaId,
      storage_bucket: "nocturne-studio-asset",
      storage_key: key,
      mime_type: "image/png"
    }]), { status: 200 })
  });

  const response = await worker.fetch(
    new Request(`https://nocturnestudio.test/api/media/${mediaId}`),
    env
  );

  assert.equal(response.status, 200);
  assert.equal(response.headers.get("Content-Type"), "image/png");
  assert.deepEqual(new Uint8Array(await response.arrayBuffer()), pngBytes);
});

test("preview-only delivery never falls back to a legacy original", async () => {
  const bucket = createBucket();
  const env = createEnv(bucket);
  const key = "media/test/legacy.png";
  bucket.objects.set(key, { value: pngBytes });
  globalThis.fetch = mockAuth({
    onRequest: async () => new Response(JSON.stringify([{
      id: mediaId,
      storage_bucket: "nocturne-studio-asset",
      storage_key: key,
      mime_type: "image/png"
    }]), { status: 200 })
  });

  const response = await worker.fetch(
    new Request(`https://nocturne.test/api/media/${mediaId}/preview`),
    env
  );

  assert.equal(response.status, 404);
  assert.deepEqual(await response.json(), { error: "Public preview not found." });
});

test("preview-only delivery returns the watermarked preview", async () => {
  const bucket = createBucket();
  const env = createEnv(bucket);
  bucket.objects.set(`previews/${mediaId}.webp`, { value: webpBytes });
  globalThis.fetch = mockAuth({
    onRequest: async () => new Response(JSON.stringify([{
      id: mediaId,
      storage_bucket: "nocturne-studio-asset",
      storage_key: "media/test/published.png",
      mime_type: "image/png"
    }]), { status: 200 })
  });

  const response = await worker.fetch(
    new Request(`https://nocturne.test/api/media/${mediaId}/preview`),
    env
  );

  assert.equal(response.status, 200);
  assert.equal(response.headers.get("Content-Type"), "image/webp");
  assert.deepEqual(new Uint8Array(await response.arrayBuffer()), webpBytes);
});

test("full-size originals require an authenticated administrator", async () => {
  const bucket = createBucket();
  const env = createEnv(bucket);
  const key = "media/test/original.png";
  bucket.objects.set(key, { value: pngBytes });
  globalThis.fetch = mockAuth({
    onRequest: async () => new Response(JSON.stringify([{
      id: mediaId,
      storage_bucket: "nocturne-studio-asset",
      storage_key: key,
      mime_type: "image/png"
    }]), { status: 200 })
  });

  const anonymousResponse = await worker.fetch(
    new Request(`https://nocturnestudio.test/api/media/${mediaId}/original`),
    env
  );
  assert.equal(anonymousResponse.status, 401);

  globalThis.fetch = mockAuth({
    isAdmin: false,
    onRequest: async () => new Response("unexpected request", { status: 500 })
  });
  const nonAdminResponse = await worker.fetch(
    new Request(`https://nocturnestudio.test/api/media/${mediaId}/original`, {
      headers: { Authorization: "Bearer test-access-token" }
    }),
    env
  );
  assert.equal(nonAdminResponse.status, 403);

  globalThis.fetch = mockAuth({
    onRequest: async () => new Response(JSON.stringify([{
      id: mediaId,
      storage_bucket: "nocturne-studio-asset",
      storage_key: key,
      mime_type: "image/png"
    }]), { status: 200 })
  });
  const adminResponse = await worker.fetch(
    new Request(`https://nocturnestudio.test/api/media/${mediaId}/original`, {
      headers: { Authorization: "Bearer test-access-token" }
    }),
    env
  );

  assert.equal(adminResponse.status, 200);
  assert.equal(adminResponse.headers.get("Content-Type"), "image/png");
  assert.match(adminResponse.headers.get("Content-Disposition"), /attachment/);
  assert.deepEqual(new Uint8Array(await adminResponse.arrayBuffer()), pngBytes);
});

test("an RLS-filtered media row is returned as not found", async () => {
  const env = createEnv();
  globalThis.fetch = mockAuth({
    onRequest: async () => new Response("[]", { status: 200 })
  });

  const response = await worker.fetch(
    new Request(`https://nocturnestudio.test/api/media/${mediaId}`),
    env
  );

  assert.equal(response.status, 404);
});

test("public content endpoint requests only active personas and published media", async () => {
  const env = createEnv();
  const seenRequests = [];
  globalThis.fetch = mockAuth({
    onRequest: async (url, init) => {
      seenRequests.push({ url, headers: new Headers(init.headers) });
      if (url.pathname === "/rest/v1/personas") {
        return new Response(JSON.stringify([{ id: userId, name: "The Sunshine Girl" }]), { status: 200 });
      }
      if (url.pathname === "/rest/v1/media_assets") {
        return new Response(JSON.stringify([{ id: mediaId, title: "Sunlight" }]), { status: 200 });
      }
      return new Response("unexpected request", { status: 500 });
    }
  });

  const response = await worker.fetch(
    new Request("https://nocturnestudio.test/api/public/content"),
    env
  );
  const result = await response.json();

  assert.equal(response.status, 200);
  assert.equal(result.personas[0].name, "The Sunshine Girl");
  assert.equal(result.media[0].title, "Sunlight");
  assert.equal(seenRequests.length, 2);
  const personaRequest = seenRequests.find((request) => request.url.pathname.endsWith("/personas"));
  const mediaRequest = seenRequests.find((request) => request.url.pathname.endsWith("/media_assets"));
  assert.equal(personaRequest.url.searchParams.get("is_active"), "eq.true");
  assert.equal(mediaRequest.url.searchParams.get("status"), "eq.published");
  for (const request of seenRequests) {
    assert.equal(request.headers.get("apikey"), "sb_publishable_test");
    assert.equal(request.headers.has("Authorization"), false);
  }
});

test("public site image route serves only allowlisted R2 images", async () => {
  const bucket = createBucket();
  const env = createEnv(bucket);
  const key = "7594ab64-4552-46fe-805b-21e7f54bf493-0.png";
  bucket.objects.set(key, { value: pngBytes });
  const originalGet = bucket.get.bind(bucket);
  const requestedKeys = [];
  bucket.get = async (storageKey) => {
    requestedKeys.push(storageKey);
    return originalGet(storageKey);
  };

  const response = await worker.fetch(
    new Request("https://nocturnestudio.test/api/public/site-image/hero"),
    env
  );

  assert.equal(response.status, 200);
  assert.equal(response.headers.get("Content-Type"), "image/png");
  assert.equal(response.headers.get("Cache-Control"), "public, max-age=86400, stale-while-revalidate=604800");
  assert.deepEqual(new Uint8Array(await response.arrayBuffer()), pngBytes);

  const unknownResponse = await worker.fetch(
    new Request("https://nocturnestudio.test/api/public/site-image/private-original"),
    env
  );

  assert.equal(unknownResponse.status, 404);
  assert.deepEqual(requestedKeys, [key]);
});

test("public collections endpoint requests only published collections", async () => {
  const env = createEnv();
  let requestUrl;
  let requestHeaders;
  globalThis.fetch = mockAuth({
    onRequest: async (url, init) => {
      requestUrl = url;
      requestHeaders = new Headers(init.headers);
      return new Response(JSON.stringify([{ id: collectionId, slug: "night-studies" }]), { status: 200 });
    }
  });

  const response = await worker.fetch(
    new Request("https://nocturnestudio.test/api/public/collections"),
    env
  );
  const result = await response.json();

  assert.equal(response.status, 200);
  assert.equal(result.collections[0].slug, "night-studies");
  assert.equal(requestUrl.pathname, "/rest/v1/collections");
  assert.equal(requestUrl.searchParams.get("status"), "eq.published");
  assert.equal(requestHeaders.get("apikey"), "sb_publishable_test");
  assert.equal(requestHeaders.has("Authorization"), false);
});

test("public website content endpoint requests only the published homepage record", async () => {
  const env = createEnv();
  let requestUrl;
  let requestHeaders;
  globalThis.fetch = mockAuth({
    onRequest: async (url, init) => {
      requestUrl = url;
      requestHeaders = new Headers(init.headers);
      return new Response(JSON.stringify([{ content_value: { heroTitle: "A world of" } }]), { status: 200 });
    }
  });

  const response = await worker.fetch(
    new Request("https://nocturne-test.test/api/public/site-content"),
    env
  );
  const result = await response.json();

  assert.equal(response.status, 200);
  assert.equal(result.content.heroTitle, "A world of");
  assert.equal(requestUrl.pathname, "/rest/v1/site_content");
  assert.equal(requestUrl.searchParams.get("content_key"), "eq.homepage");
  assert.equal(requestUrl.searchParams.get("status"), "eq.published");
  assert.equal(requestUrl.searchParams.get("limit"), "1");
  assert.equal(requestHeaders.get("apikey"), "sb_publishable_test");
  assert.equal(requestHeaders.has("Authorization"), false);
});

test("public website content endpoint returns an empty value when homepage has no published record", async () => {
  const env = createEnv();
  globalThis.fetch = mockAuth({
    onRequest: async () => new Response("[]", { status: 200 })
  });

  const response = await worker.fetch(
    new Request("https://nocturne-test.test/api/public/site-content"),
    env
  );

  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { content: null });
});

test("public collection detail only returns media visible under RLS", async () => {
  const env = createEnv();
  const seenRequests = [];
  globalThis.fetch = mockAuth({
    onRequest: async (url, init) => {
      seenRequests.push({ url, headers: new Headers(init.headers) });
      if (url.pathname === "/rest/v1/collections") {
        return new Response(JSON.stringify([{
          id: collectionId,
          title: "Night Studies",
          slug: "night-studies",
          status: "published"
        }]), { status: 200 });
      }
      if (url.pathname === "/rest/v1/collection_items") {
        return new Response(JSON.stringify([{
          id: "423e4567-e89b-42d3-a456-426614174000",
          collection_id: collectionId,
          media_id: mediaId,
          sort_order: 0
        }]), { status: 200 });
      }
      if (url.pathname === "/rest/v1/media_assets") {
        return new Response(JSON.stringify([{
          id: mediaId,
          title: "Night Portrait",
          status: "published"
        }]), { status: 200 });
      }
      return new Response("unexpected request", { status: 500 });
    }
  });

  const response = await worker.fetch(
    new Request("https://nocturnestudio.test/api/public/collection?slug=night-studies"),
    env
  );
  const result = await response.json();

  assert.equal(response.status, 200);
  assert.equal(result.collection.slug, "night-studies");
  assert.equal(result.items.length, 1);
  assert.equal(result.items[0].title, "Night Portrait");
  assert.equal(seenRequests.length, 3);
  assert.equal(seenRequests[0].url.searchParams.get("status"), "eq.published");
  assert.equal(seenRequests[2].url.searchParams.get("status"), "eq.published");
  assert.ok(seenRequests.every((request) => !request.headers.has("Authorization")));
});

test("public collection detail validates slugs and hides unpublished collections", async () => {
  const env = createEnv();
  let requestCount = 0;
  globalThis.fetch = mockAuth({
    onRequest: async () => {
      requestCount += 1;
      return new Response("[]", { status: 200 });
    }
  });

  const invalidResponse = await worker.fetch(
    new Request("https://nocturnestudio.test/api/public/collection?slug=../draft"),
    env
  );
  assert.equal(invalidResponse.status, 400);
  assert.equal(requestCount, 0);

  const hiddenResponse = await worker.fetch(
    new Request("https://nocturnestudio.test/api/public/collection?slug=private-draft"),
    env
  );
  assert.equal(hiddenResponse.status, 404);
  assert.equal(requestCount, 1);
});

test("delete removes the RLS-authorized row and its R2 object", async () => {
  const bucket = createBucket();
  const env = createEnv(bucket);
  const key = "media/test/to-delete.png";
  bucket.objects.set(key, { value: pngBytes });
  bucket.objects.set(`previews/${mediaId}.webp`, { value: webpBytes });
  globalThis.fetch = mockAuth({
    onRequest: async (url, init) => {
      if (init.method === "DELETE") {
        return new Response(JSON.stringify([{ id: mediaId }]), { status: 200 });
      }
      return new Response(JSON.stringify([{
        id: mediaId,
        storage_bucket: "nocturne-studio-asset",
        storage_key: key
      }]), { status: 200 });
    }
  });

  const response = await worker.fetch(
    new Request(`https://nocturnestudio.test/api/media/${mediaId}`, {
      method: "DELETE",
      headers: { Authorization: "Bearer test-access-token" }
    }),
    env
  );

  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { deleted: true });
  assert.equal(bucket.objects.has(key), false);
  assert.equal(bucket.objects.has(`previews/${mediaId}.webp`), false);
});
