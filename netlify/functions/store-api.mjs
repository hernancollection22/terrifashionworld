import { getStore } from "@netlify/blobs";
import { randomUUID, createHmac, timingSafeEqual } from "node:crypto";

const productsStore = () => getStore("terri-fashion-data");
const imagesStore = () => getStore("terri-fashion-images");
const COOKIE = "terri_admin_session";
const SESSION_SECONDS = 60 * 60 * 8;

function json(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...headers }
  });
}
function secret() {
  const value = process.env.SESSION_SECRET;
  if (!value || value.length < 32) throw new Error("SESSION_SECRET must be at least 32 characters.");
  return value;
}
function sign(value) {
  return createHmac("sha256", secret()).update(value).digest("base64url");
}
function makeCookie(payload) {
  const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const token = `${body}.${sign(body)}`;
  return `${COOKIE}=${token}; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=${SESSION_SECONDS}`;
}
function clearCookie() {
  return `${COOKIE}=; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=0`;
}
function isLoggedIn(req) {
  try {
    const raw = (req.headers.get("cookie") || "").split(";").map(x => x.trim())
      .find(x => x.startsWith(COOKIE + "="))?.slice(COOKIE.length + 1);
    if (!raw) return false;
    const [body, signature] = raw.split(".");
    if (!body || !signature) return false;
    const expected = Buffer.from(sign(body));
    const supplied = Buffer.from(signature);
    if (expected.length !== supplied.length || !timingSafeEqual(expected, supplied)) return false;
    const payload = JSON.parse(Buffer.from(body, "base64url").toString("utf8"));
    return payload.exp > Date.now() && payload.email === process.env.ADMIN_EMAIL;
  } catch { return false; }
}
async function readProducts() {
  return (await productsStore().get("products", { type: "json" })) || [];
}
async function saveProducts(items) {
  await productsStore().setJSON("products", items);
}
function safeProduct(p) {
  return {
    id: String(p.id || randomUUID()),
    name: String(p.name || "").trim().slice(0, 100),
    category: String(p.category || "Other").trim().slice(0, 60),
    description: String(p.description || "").trim().slice(0, 500),
    price: String(p.price || "").trim().slice(0, 40),
    quantity: Math.max(0, Math.min(100000, Number.parseInt(p.quantity ?? "0", 10) || 0)),
    image: String(p.image || ""),
    published: p.published !== false,
    updatedAt: new Date().toISOString()
  };
}
function validImageKey(key) {
  return /^images\/[a-f0-9-]+\.(jpg|jpeg|png|webp)$/.test(key);
}

export default async (req) => {
  try {
    const url = new URL(req.url);

    // Product photos are served by an unguessable UUID key. Only published products expose their image URLs.
    const imageKey = url.searchParams.get("image");
    if (req.method === "GET" && imageKey) {
      if (!validImageKey(imageKey)) return new Response("Not found", { status: 404 });
      const blob = await imagesStore().get(imageKey, { type: "arrayBuffer" });
      if (!blob) return new Response("Not found", { status: 404 });
      const ext = imageKey.split(".").pop();
      const type = ext === "png" ? "image/png" : ext === "webp" ? "image/webp" : "image/jpeg";
      return new Response(blob, { headers: { "Content-Type": type, "Cache-Control": "public, max-age=31536000, immutable", "X-Content-Type-Options": "nosniff" } });
    }

    if (req.method === "GET") {
      if (url.searchParams.get("admin") === "1") {
        if (!isLoggedIn(req)) return json({ error: "Please log in again." }, 401);
        return json({ products: await readProducts() });
      }
      const products = await readProducts();
      return json({ products: products.filter(p => p.published) });
    }

    if (req.method !== "POST") return json({ error: "Method not allowed." }, 405);

    const contentType = req.headers.get("content-type") || "";
    if (contentType.includes("application/json")) {
      const body = await req.json();

      if (body.action === "login") {
        const email = String(body.email || "").trim().toLowerCase();
        const password = String(body.password || "");
        const expectedEmail = String(process.env.ADMIN_EMAIL || "").trim().toLowerCase();
        const expectedPassword = String(process.env.ADMIN_PASSWORD || "");
        if (!expectedEmail || !expectedPassword || !process.env.SESSION_SECRET) {
          return json({ error: "Admin login has not been configured in Netlify yet." }, 503);
        }
        const a = Buffer.from(password);
        const b = Buffer.from(expectedPassword);
        const passwordMatches = a.length === b.length && timingSafeEqual(a, b);
        if (email !== expectedEmail || !passwordMatches) return json({ error: "Email or password is incorrect." }, 401);
        return json({ ok: true }, 200, { "Set-Cookie": makeCookie({ email: expectedEmail, exp: Date.now() + SESSION_SECONDS * 1000 }) });
      }

      if (body.action === "logout") {
        return json({ ok: true }, 200, { "Set-Cookie": clearCookie() });
      }
      return json({ error: "Unknown action." }, 400);
    }

    if (!isLoggedIn(req)) return json({ error: "Please log in again." }, 401);

    const form = await req.formData();
    const action = String(form.get("action") || "");
    let products = await readProducts();

    if (action === "save") {
      const id = String(form.get("id") || randomUUID());
      const name = String(form.get("name") || "").trim();
      if (!name) return json({ error: "Please enter a product name." }, 400);

      let image = String(form.get("existingImage") || "");
      const file = form.get("photo");
      if (file && typeof file.arrayBuffer === "function" && file.size > 0) {
        if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
          return json({ error: "Please upload a JPG, PNG or WEBP image." }, 400);
        }
        if (file.size > 5 * 1024 * 1024) return json({ error: "Image must be 5 MB or smaller." }, 400);
        const ext = file.type === "image/png" ? "png" : file.type === "image/webp" ? "webp" : "jpg";
        const key = `images/${randomUUID()}.${ext}`;
        await imagesStore().set(key, file, { metadata: { contentType: file.type } });
        image = `/.netlify/functions/store-api?image=${encodeURIComponent(key)}`;
      }

      const old = products.find(p => p.id === id);
      const item = safeProduct({
        id, name,
        category: form.get("category"),
        description: form.get("description"),
        price: form.get("price"),
        quantity: form.get("quantity"),
        image: image || (old?.image || ""),
        published: form.get("published") === "true"
      });
      const index = products.findIndex(p => p.id === id);
      if (index >= 0) products[index] = item;
      else products.unshift(item);
      await saveProducts(products);
      return json({ ok: true, product: item });
    }

    if (action === "delete") {
      const id = String(form.get("id") || "");
      products = products.filter(p => p.id !== id);
      await saveProducts(products);
      return json({ ok: true });
    }

    if (action === "toggle") {
      const id = String(form.get("id") || "");
      const item = products.find(p => p.id === id);
      if (!item) return json({ error: "Product not found." }, 404);
      item.published = !item.published;
      item.updatedAt = new Date().toISOString();
      await saveProducts(products);
      return json({ ok: true, published: item.published });
    }

    return json({ error: "Unknown action." }, 400);
  } catch (error) {
    console.error("store-api error:", error);
    return json({ error: "Something went wrong. Please try again." }, 500);
  }
};
