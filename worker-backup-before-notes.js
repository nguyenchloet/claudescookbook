// 20261221 cloud worker backup prior to user note integration

const ALLOWED_ORIGINS = [
  "https://claudescookbook.com",
  "https://www.claudescookbook.com",
  "https://nguyenchloet.github.io",
  "http://127.0.0.1:5500",
  "http://localhost:5500"
];

function getCorsHeaders(origin) {
  return {
    "Access-Control-Allow-Origin": ALLOWED_ORIGINS.includes(origin) ? origin : "",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Content-Type": "application/json"
  };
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

export default {
  async fetch(request) {
    const origin = request.headers.get("Origin") || "";
    const corsHeaders = getCorsHeaders(origin);

    if (request.method === "OPTIONS") {
      return new Response(null, { headers: corsHeaders });
    }

    if (request.method !== "POST") {
      return Response.json(
        { error: "Use POST to import a recipe." },
        { status: 405, headers: corsHeaders }
      );
    }

    if (!ALLOWED_ORIGINS.includes(origin)) {
      return Response.json(
        { error: "This website is not authorized to use the importer." },
        { status: 403, headers: corsHeaders }
      );
    }

    try {
      const body = await request.json();
      const url = new URL(body.url);

      if (!["http:", "https:"].includes(url.protocol) ||
          url.username || url.password ||
          isPrivateHost(url.hostname)) {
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

      return Response.json(result, { headers: corsHeaders });

    } catch (error) {
      return Response.json(
        { error: error.message || "Recipe import failed." },
        { status: 400, headers: corsHeaders }
      );
    }
  }
};