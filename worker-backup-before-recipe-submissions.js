// 20261221 cloud worker backup prior to recipe submission intergration

const ALLOWED_ORIGINS = [
  "https://claudescookbook.com",
  "https://www.claudescookbook.com",
  "https://nguyenchloet.github.io",
  "http://127.0.0.1:5500",
  "http://localhost:5500"
];

function getCorsHeaders(origin) {
  const headers = {
    "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Content-Type": "application/json"
  };

  if (ALLOWED_ORIGINS.includes(origin)) {
    headers["Access-Control-Allow-Origin"] = origin;
  }

  return headers;
}

function jsonResponse(data, status, headers) {
  return Response.json(data, { status, headers });
}

function cleanText(value) {
  if (typeof value !== "string") return value;

  return value
    .replace(/<[^>]*>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&nbsp;/g, " ")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, " ")
    .trim();
}

function findRecipe(data) {
  if (!data || typeof data !== "object") return null;

  if (Array.isArray(data)) {
    for (const item of data) {
      const result = findRecipe(item);
      if (result) return result;
    }
    return null;
  }

  const types = Array.isArray(data["@type"])
    ? data["@type"]
    : [data["@type"]];

  if (types.includes("Recipe")) return data;

  if (data["@graph"]) {
    const result = findRecipe(data["@graph"]);
    if (result) return result;
  }

  return null;
}

function extractInstructions(instructions) {
  if (!instructions) return [];

  if (typeof instructions === "string") {
    return [cleanText(instructions)];
  }

  if (Array.isArray(instructions)) {
    return instructions.flatMap(extractInstructions);
  }

  if (typeof instructions === "object") {
    if (instructions.text) {
      return [cleanText(instructions.text)];
    }

    if (instructions.itemListElement) {
      return extractInstructions(instructions.itemListElement);
    }

    if (instructions.name) {
      return [cleanText(instructions.name)];
    }
  }

  return [];
}

function normalizeImage(image) {
  if (typeof image === "string") return image;
  if (Array.isArray(image)) return normalizeImage(image[0]);

  if (image && typeof image === "object") {
    return image.url || image.contentUrl || null;
  }

  return null;
}

function isPrivateHost(hostname) {
  const host = hostname.toLowerCase();

  return (
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host === "metadata.google.internal" ||
    /^127\./.test(host) ||
    /^10\./.test(host) ||
    /^192\.168\./.test(host) ||
    /^169\.254\./.test(host) ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(host) ||
    host === "::1" ||
    host.startsWith("fc") ||
    host.startsWith("fd") ||
    host.startsWith("fe80:")
  );
}

// Generate a random private token for note ownership.
function generateEditToken() {
  const bytes = crypto.getRandomValues(new Uint8Array(32));

  return Array.from(bytes)
    .map(byte => byte.toString(16).padStart(2, "0"))
    .join("");
}

// Store only a SHA-256 hash of the private token.
async function hashEditToken(token) {
  const data = new TextEncoder().encode(token);
  const hash = await crypto.subtle.digest("SHA-256", data);

  return Array.from(new Uint8Array(hash))
    .map(byte => byte.toString(16).padStart(2, "0"))
    .join("");
}

async function readJson(request) {
  try {
    return await request.json();
  } catch {
    throw new Error("Invalid JSON request.");
  }
}

// Existing recipe importer.
async function importRecipe(request, headers) {
  try {
    const body = await readJson(request);

    if (typeof body.url !== "string") {
      throw new Error("Please provide a recipe URL.");
    }

    const url = new URL(body.url);

    if (
      !["http:", "https:"].includes(url.protocol) ||
      url.username ||
      url.password ||
      isPrivateHost(url.hostname)
    ) {
      throw new Error("Please provide a valid public recipe URL.");
    }

    const response = await fetch(url.toString(), {
      headers: {
        "User-Agent": "Mozilla/5.0 (compatible; ClaudesCookbook/1.0)",
        "Accept": "text/html"
      },
      redirect: "follow"
    });

    if (!response.ok) {
      throw new Error(
        `The recipe website returned HTTP ${response.status}.`
      );
    }

    const contentType = response.headers.get("content-type") || "";

    if (!contentType.includes("text/html")) {
      throw new Error("The URL did not return an HTML webpage.");
    }

    const html = await response.text();

    if (html.length > 5_000_000) {
      throw new Error("The webpage is too large to import.");
    }

    const scripts = [
      ...html.matchAll(
        /<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi
      )
    ];

    let recipe = null;

    for (const match of scripts) {
      try {
        const data = JSON.parse(match[1].trim());
        recipe = findRecipe(data);
        if (recipe) break;
      } catch {
        continue;
      }
    }

    if (!recipe) {
      throw new Error(
        "No structured recipe data was found. This website may not support automatic importing."
      );
    }

    const result = {
      title: cleanText(recipe.name || ""),
      image: normalizeImage(recipe.image),
      yield: recipe.recipeYield || "",
      ingredients: Array.isArray(recipe.recipeIngredient)
        ? recipe.recipeIngredient.map(cleanText)
        : [],
      directions: extractInstructions(recipe.recipeInstructions),
      sourceUrl: url.toString()
    };

    return jsonResponse(result, 200, headers);

  } catch (error) {
    return jsonResponse(
      { error: error.message || "Recipe import failed." },
      400,
      headers
    );
  }
}

// Retrieve notes for one recipe.
async function getNotes(request, env, headers) {
  const recipeId = new URL(request.url).searchParams.get("recipeId");

  if (
    !recipeId ||
    recipeId.length > 100 ||
    !/^[a-zA-Z0-9_-]+$/.test(recipeId)
  ) {
    return jsonResponse(
      { error: "A valid recipe ID is required." },
      400,
      headers
    );
  }

  const result = await env.DB.prepare(`
    SELECT id, recipe_id, author, content, created_at, updated_at
    FROM recipe_notes
    WHERE recipe_id = ?
    ORDER BY created_at ASC
  `).bind(recipeId).all();

  return jsonResponse({ notes: result.results }, 200, headers);
}

// Create a new note.
async function createNote(request, env, headers) {
  const body = await readJson(request);

  const recipeId = typeof body.recipeId === "string"
    ? body.recipeId.trim()
    : "";

  const author = typeof body.author === "string"
    ? body.author.trim()
    : "";

  const content = typeof body.content === "string"
    ? body.content.trim()
    : "";

  if (
    !recipeId ||
    recipeId.length > 100 ||
    !/^[a-zA-Z0-9_-]+$/.test(recipeId)
  ) {
    return jsonResponse(
      { error: "A valid recipe ID is required." },
      400,
      headers
    );
  }

  if (!author || author.length > 60) {
    return jsonResponse(
      { error: "Name must be between 1 and 60 characters." },
      400,
      headers
    );
  }

  if (!content || content.length > 2000) {
    return jsonResponse(
      { error: "Note must be between 1 and 2000 characters." },
      400,
      headers
    );
  }

  const id = crypto.randomUUID();
  const editToken = generateEditToken();
  const tokenHash = await hashEditToken(editToken);
  const createdAt = new Date().toISOString();

  await env.DB.prepare(`
    INSERT INTO recipe_notes
      (id, recipe_id, author, content, created_at, updated_at, edit_token_hash)
    VALUES (?, ?, ?, ?, ?, NULL, ?)
  `).bind(
    id,
    recipeId,
    author,
    content,
    createdAt,
    tokenHash
  ).run();

  return jsonResponse({
    note: {
      id,
      recipe_id: recipeId,
      author,
      content,
      created_at: createdAt,
      updated_at: null
    },
    editToken
  }, 201, headers);
}

// Verify ownership before editing or deleting.
async function verifyNoteOwnership(noteId, token, env) {
  if (typeof token !== "string" || token.length !== 64) {
    return false;
  }

  const note = await env.DB.prepare(`
    SELECT edit_token_hash
    FROM recipe_notes
    WHERE id = ?
  `).bind(noteId).first();

  if (!note || !note.edit_token_hash) return false;

  const submittedHash = await hashEditToken(token);

  return submittedHash === note.edit_token_hash;
}

// Edit an existing note.
async function updateNote(noteId, request, env, headers) {
  const body = await readJson(request);

  const content = typeof body.content === "string"
    ? body.content.trim()
    : "";

  if (!content || content.length > 2000) {
    return jsonResponse(
      { error: "Note must be between 1 and 2000 characters." },
      400,
      headers
    );
  }

  if (!await verifyNoteOwnership(noteId, body.editToken, env)) {
    return jsonResponse(
      { error: "You are not authorized to edit this note." },
      403,
      headers
    );
  }

  const updatedAt = new Date().toISOString();

  await env.DB.prepare(`
    UPDATE recipe_notes
    SET content = ?, updated_at = ?
    WHERE id = ?
  `).bind(content, updatedAt, noteId).run();

  return jsonResponse({
    success: true,
    updatedAt
  }, 200, headers);
}

// Delete an existing note.
async function deleteNote(noteId, request, env, headers) {
  const body = await readJson(request);

  if (!await verifyNoteOwnership(noteId, body.editToken, env)) {
    return jsonResponse(
      { error: "You are not authorized to delete this note." },
      403,
      headers
    );
  }

  await env.DB.prepare(`
    DELETE FROM recipe_notes
    WHERE id = ?
  `).bind(noteId).run();

  return jsonResponse({ success: true }, 200, headers);
}

export default {
  async fetch(request, env) {
    const origin = request.headers.get("Origin") || "";
    const headers = getCorsHeaders(origin);

    if (!ALLOWED_ORIGINS.includes(origin)) {
      return jsonResponse(
        { error: "This website is not authorized to use the API." },
        403,
        headers
      );
    }

    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers });
    }

    const url = new URL(request.url);
    const path = url.pathname.replace(/\/+$/, "") || "/";

    try {
      // Keep the existing importer at the Worker root.
      if (path === "/" && request.method === "POST") {
        return await importRecipe(request, headers);
      }

      if (path === "/notes" && request.method === "GET") {
        return await getNotes(request, env, headers);
      }

      if (path === "/notes" && request.method === "POST") {
        return await createNote(request, env, headers);
      }

      const noteMatch = path.match(/^\/notes\/([a-f0-9-]+)$/i);

      if (noteMatch && request.method === "PUT") {
        return await updateNote(noteMatch[1], request, env, headers);
      }

      if (noteMatch && request.method === "DELETE") {
        return await deleteNote(noteMatch[1], request, env, headers);
      }

      return jsonResponse(
        { error: "Endpoint not found." },
        404,
        headers
      );

    } catch (error) {
      return jsonResponse(
        { error: error.message || "An unexpected error occurred." },
        500,
        headers
      );
    }
  }
};