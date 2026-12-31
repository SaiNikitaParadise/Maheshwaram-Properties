import { createFileRoute } from "@tanstack/react-router";
// Serve the existing static blog post shell at clean URLs like /blog/my-post
import postHtml from "../../public/blog/post.html?raw";

const SANITY_PROJECT_ID = "b70je72l";
const SANITY_DATASET = "production";
const SANITY_API_VERSION = "2024-01-01";
const SITE = "https://www.maheshwaramproperties.in";
const FALLBACK_IMAGE = `${SITE}/images/ventures_bg.jpg`;

const SLUG_REDIRECTS: Record<string, string> = {
  "hyderabad-property-rates-2026": "/blog/hyderabad-property-rates-2027",
};

const QUERY = `*[_type == "post" && slug.current == $slug][0]{
  title, excerpt, publishedAt, _createdAt, metaTitle, metaDescription,
  "category": category->title,
  "authorName": author->name,
  "imageUrl": mainImage.asset->url,
  "imageAlt": mainImage.alt,
  body[]{
    ...,
    _type == "image" => { "assetUrl": asset->url }
  }
}`;

interface SanitySpan {
  text?: string;
  marks?: string[];
}

interface SanityMarkDef {
  _key?: string;
  _type?: string;
  href?: string;
}

interface SanityBlock {
  _type?: string;
  style?: string;
  listItem?: string;
  assetUrl?: string;
  alt?: string;
  children?: SanitySpan[];
  markDefs?: SanityMarkDef[];
}

interface SanityPost {
  title?: string;
  excerpt?: string;
  publishedAt?: string;
  _createdAt?: string;
  metaTitle?: string;
  metaDescription?: string;
  category?: string;
  authorName?: string;
  imageUrl?: string;
  imageAlt?: string;
  body?: SanityBlock[];
}

function esc(value: string) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function renderSpan(span: SanitySpan, markDefs?: SanityMarkDef[]) {
  let text = esc(span.text || "");
  for (const mark of span.marks || []) {
    if (mark === "strong") text = `<strong>${text}</strong>`;
    else if (mark === "em") text = `<em>${text}</em>`;
    else {
      const def = (markDefs || []).find((d) => d._key === mark);
      if (def && def._type === "link" && def.href) {
        const isInternal =
          def.href.startsWith("/") ||
          def.href.includes("maheshwaramproperties.in");
        text = isInternal
          ? `<a href="${esc(def.href)}">${text}</a>`
          : `<a href="${esc(def.href)}" target="_blank" rel="noopener">${text}</a>`;
      }
    }
  }
  return text;
}

function renderBlock(block: SanityBlock) {
  if (block._type === "image" && block.assetUrl) {
    return `<img src="${esc(block.assetUrl)}" alt="${esc(block.alt || "")}" loading="lazy" style="width:100%;border-radius:12px;margin:24px 0;" />`;
  }
  if (block._type !== "block") return "";
  const inner = (block.children || [])
    .map((span) => renderSpan(span, block.markDefs))
    .join("");
  switch (block.style) {
    case "h2":
      return `<h2>${inner}</h2>`;
    case "h3":
      return `<h3>${inner}</h3>`;
    case "h4":
      return `<h4>${inner}</h4>`;
    case "blockquote":
      return `<blockquote>${inner}</blockquote>`;
    default:
      return `<p>${inner}</p>`;
  }
}

function renderPortableText(blocks?: SanityBlock[]) {
  if (!Array.isArray(blocks)) return "";
  let html = "";
  let listBuffer: string[] = [];
  let listType: string | null = null;

  const flushList = () => {
    if (listBuffer.length) {
      const tag = listType === "number" ? "ol" : "ul";
      html += `<${tag}>${listBuffer.join("")}</${tag}>`;
      listBuffer = [];
      listType = null;
    }
  };

  for (const block of blocks) {
    if (block._type === "block" && block.listItem) {
      const inner = (block.children || [])
        .map((span) => renderSpan(span, block.markDefs))
        .join("");
      listType = block.listItem;
      listBuffer.push(`<li>${inner}</li>`);
    } else {
      flushList();
      html += renderBlock(block);
    }
  }
  flushList();
  return html;
}

async function fetchPost(slug: string): Promise<SanityPost | null> {
  const url = new URL(
    `https://${SANITY_PROJECT_ID}.apicdn.sanity.io/v${SANITY_API_VERSION}/data/query/${SANITY_DATASET}`,
  );
  url.searchParams.set("query", QUERY);
  url.searchParams.set("$slug", JSON.stringify(slug));
  const res = await fetch(url.toString());
  if (!res.ok) return null;
  const json = (await res.json()) as { result?: SanityPost | null };
  return json.result ?? null;
}

function optimizeOgImage(url?: string) {
  if (!url) return FALLBACK_IMAGE;
  if (url.includes("cdn.sanity.io/images/")) {
    const sep = url.includes("?") ? "&" : "?";
    return `${url}${sep}w=1200&h=630&fit=crop&fm=jpg&q=80`;
  }
  return url;
}

function linkFirstInParagraph(html: string, phrase: string, href: string): string {
  const escaped = phrase.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  let replaced = false;
  return html.replace(/<p>([\s\S]*?)<\/p>/g, (full, inner) => {
    if (replaced || inner.includes("<a ")) return full;
    const next = inner.replace(
      new RegExp(`\\b(${escaped})\\b`),
      `<a href="${href}">$1</a>`,
    );
    if (next !== inner) {
      replaced = true;
      return `<p>${next}</p>`;
    }
    return full;
  });
}

function injectMetaAndContent(html: string, slug: string, post: SanityPost) {
  const rawTitle = post.title ?? "Article";
  const title = esc(post.metaTitle || `${rawTitle} | Maheshwaram Properties`);
  const description = esc(post.metaDescription || post.excerpt || "");
  const image = esc(optimizeOgImage(post.imageUrl));
  const canonical = `${SITE}/blog/${encodeURIComponent(slug)}`;

  const dateSource = post.publishedAt || post._createdAt;
  const dateStr = dateSource
    ? new Date(dateSource).toLocaleDateString("en-IN", {
        day: "numeric",
        month: "short",
        year: "numeric",
      })
    : "";
  const metaParts = [post.category || "Article"];
  if (post.authorName) metaParts.push(post.authorName);
  if (dateStr) metaParts.push(dateStr);

  const metaHtml = `<p class="blog-post-meta">${metaParts.map((p) => `<span>${esc(p)}</span>`).join("")}</p>`;
  let bodyHtml = renderPortableText(post.body);

  const karvySlugs = [
    "karvy-nova",
    "karvy-nova-real-estate",
    "karvy-nova-real-estate-maheshwaram-road-venture-and-location-guide",
    "karvy-nova-toopra-khurd-plots-2027-a-simple-buyer-s-guide",
  ];

  if (bodyHtml && slug === "karvy-nova" && !bodyHtml.includes("Karvy Nova Ameerpet")) {
    bodyHtml += `<h2>Karvy Nova Real Estate: Ameerpet &amp; Shamshabad Corridor Overview</h2><p>Buyers exploring <strong>Karvy Nova real estate</strong> often search for <strong>Karvy Nova Ameerpet</strong> because the 130-acre layout is situated in Ameerpet Village (Tupra Khurd), Maheshwaram Mandal. Its 15-minute drive to Rajiv Gandhi International Airport also makes <strong>Karvy Nova Shamshabad</strong> a popular choice for NRI and frequent-traveller plot buyers along the ORR belt.</p>`;
  }

  if (bodyHtml && karvySlugs.includes(slug)) {
    const missingLinks: string[] = [];
    if (!bodyHtml.includes("/ventures/karvy-nova.html")) {
      missingLinks.push(
        `<a href="/ventures/karvy-nova.html">Karvy Nova Venture Details</a>`,
      );
    }
    if (
      slug !== "karvy-nova" &&
      !bodyHtml.includes('"/blog/karvy-nova"') &&
      !bodyHtml.includes('maheshwaramproperties.in/blog/karvy-nova"')
    ) {
      missingLinks.push(`<a href="/blog/karvy-nova">Karvy Nova Overview</a>`);
    }
    if (
      slug !== "karvy-nova-real-estate-maheshwaram-road-venture-and-location-guide" &&
      !bodyHtml.includes("karvy-nova-real-estate-maheshwaram-road-venture-and-location-guide")
    ) {
      missingLinks.push(
        `<a href="/blog/karvy-nova-real-estate-maheshwaram-road-venture-and-location-guide">Karvy Nova Maheshwaram Road Location Guide</a>`,
      );
    }
    if (
      slug !== "karvy-nova-toopra-khurd-plots-2027-a-simple-buyer-s-guide" &&
      !bodyHtml.includes("karvy-nova-toopra-khurd-plots-2027-a-simple-buyer-s-guide")
    ) {
      missingLinks.push(
        `<a href="/blog/karvy-nova-toopra-khurd-plots-2027-a-simple-buyer-s-guide">Karvy Nova Toopra Khurd Plots 2027 Guide</a>`,
      );
    }
    if (
      slug !== "karvy-nova-real-estate" &&
      !bodyHtml.includes('"/blog/karvy-nova-real-estate"') &&
      !bodyHtml.includes('maheshwaramproperties.in/blog/karvy-nova-real-estate"')
    ) {
      missingLinks.push(
        `<a href="/blog/karvy-nova-real-estate">Karvy Nova Real Estate</a>`,
      );
    }
    if (missingLinks.length > 0) {
      bodyHtml += `<p><strong>Related Karvy Nova Pages:</strong> ${missingLinks.join(" &middot; ")}.</p>`;
    }
  }

  if (
    bodyHtml &&
    slug === "mansanpally-x-road-real-estate-open-plots-and-location-guide" &&
    !bodyHtml.includes("501359")
  ) {
    bodyHtml += `<h2>Quick Location &amp; Market Snapshot: Mansanpally X Road</h2><p>For buyers researching <strong>Mansanpally X Road real estate</strong>, knowing the basic administrative and pricing details helps when verifying layout approvals and comparing ventures across South Hyderabad:</p><ul><li><strong>Location &amp; District:</strong> Situated in <strong>Mansanpally X Road, Ranga Reddy Dist</strong> (Maheshwaram Mandal), serving as a key junction on the <strong>Mansanpally X Roads Hyderabad</strong> growth corridor.</li><li><strong>Pincode:</strong> When verifying layout documents or searching for the <strong>Mansanpalli X Roads pincode</strong>, the area falls under <strong>501359</strong> (Maheshwaram).</li><li><strong>Pricing Overview:</strong> <strong>Mansanpally X Road plot rates</strong> depend on HMDA or DTCP approval status, internal road width, and proximity to the Outer Ring Road (ORR) and Srisailam Highway.</li></ul>`;
  }

  if (
    bodyHtml &&
    (slug === "maheshwaram-real-estate" ||
      slug === "maheshwaram-real-estate-agents") &&
    !bodyHtml.includes("501359")
  ) {
    bodyHtml += `<h2>Maheshwaram Location &amp; Real Estate Quick Guide</h2><p>Whether you are exploring <strong>Maheshwaram real estate</strong> for family living or long-term land investment, here are the key local details for <strong>Maheshwaram Hyderabad</strong>:</p><ul><li><strong>Jurisdiction:</strong> Located in <strong>Maheshwaram Mandal</strong>, Ranga Reddy District, <strong>Maheshwaram Telangana</strong>.</li><li><strong>Pincode:</strong> The official <strong>Maheshwaram pincode</strong> is <strong>501359</strong>.</li><li><strong>Connectivity:</strong> Well connected via <strong>Maheshwaram Road</strong>, Srisailam Highway, and ORR Exits 14 &amp; 15 toward Shamshabad Airport.</li><li><strong>Plot Options:</strong> Browse verified HMDA &amp; DTCP <a href="/ventures.html">open plots in Maheshwaram</a> on our ventures page.</li></ul>`;
  }

  if (
    bodyHtml &&
    slug === "how-to-check-hmda-and-dtcp-approval-online-in-telangana-step-by-step-2026"
  ) {
    bodyHtml = linkFirstInParagraph(bodyHtml, "Buying a plot", "/ventures.html");
    bodyHtml = linkFirstInParagraph(bodyHtml, "Registration", "/services.html");
    bodyHtml = linkFirstInParagraph(bodyHtml, "Hyderabad", "/blog/hyderabad-property-rates-2027");
    bodyHtml = linkFirstInParagraph(bodyHtml, "Rangareddy", "/blog/maheshwaram-real-estate");
    bodyHtml = linkFirstInParagraph(bodyHtml, "HMDA", "/blog/hmda-plots-in-maheshwaram");
    if (!bodyHtml.includes("/ventures/shreya-green-meadows.html")) {
      bodyHtml += `<h2>Verified HMDA &amp; DTCP Approved Ventures in Maheshwaram</h2><p>Looking for plots with verified government approvals? Explore our <a href="/ventures.html">HMDA &amp; DTCP approved Maheshwaram plots</a>, including <a href="/ventures/shreya-green-meadows.html">Shreya Green Meadows</a> (HMDA &amp; TG-RERA approved), <a href="/ventures/suvidha-shathabdhi.html">Suvidha – Shathabdhi Townships</a> (HMDA approved), and <a href="/ventures/chalapathi-paradise.html">Chalapathi Paradise</a> (DTCP LP No. 15/2009/H) — or check our <a href="/services.html">plot verification &amp; registration services</a>.</p>`;
    }
  }

  const jsonLd = JSON.stringify({
    "@context": "https://schema.org",
    "@type": "BlogPosting",
    headline: rawTitle,
    description: post.metaDescription || post.excerpt || "",
    image: post.imageUrl || FALLBACK_IMAGE,
    datePublished: dateSource || undefined,
    author: {
      "@type": "Person",
      name: post.authorName || "Mahender",
    },
    publisher: {
      "@type": "Organization",
      name: "Maheshwaram Properties",
      url: SITE,
    },
    mainEntityOfPage: canonical,
  });

  let out = html
    .replace(/<title>[\s\S]*?<\/title>/, `<title>${title}</title>`)
    .replace(
      /<meta name="description" content="[\s\S]*?" \/>/,
      `<meta name="description" content="${description}" />`,
    )
    .replace(
      /<link rel="canonical" href="[\s\S]*?" \/>/,
      `<link rel="canonical" href="${canonical}" />`,
    )
    .replace(
      /<meta property="og:url" content="[\s\S]*?" \/>/,
      `<meta property="og:url" content="${canonical}" />`,
    )
    .replace(
      /<meta property="og:title" content="[\s\S]*?" \/>/,
      `<meta property="og:title" content="${title}" />`,
    )
    .replace(
      /<meta property="og:description" content="[\s\S]*?" \/>/,
      `<meta property="og:description" content="${description}" />`,
    )
    .replace(
      /<meta property="og:image" content="[\s\S]*?" \/>/,
      `<meta property="og:image" content="${image}" />\n  <meta property="og:image:secure_url" content="${image}" />\n  <meta property="og:image:type" content="image/jpeg" />\n  <meta property="og:image:width" content="1200" />\n  <meta property="og:image:height" content="630" />`,
    )
    .replace(
      /<meta property="og:image:alt" content="[\s\S]*?" \/>/,
      `<meta property="og:image:alt" content="${esc(post.imageAlt || rawTitle)}" />`,
    )
    .replace(
      /<meta name="twitter:title" content="[\s\S]*?" \/>/,
      `<meta name="twitter:title" content="${title}" />`,
    )
    .replace(
      /<meta name="twitter:description" content="[\s\S]*?" \/>/,
      `<meta name="twitter:description" content="${description}" />`,
    )
    .replace(
      /<meta name="twitter:image" content="[\s\S]*?" \/>/,
      `<meta name="twitter:image" content="${image}" />\n  <script type="application/ld+json">${jsonLd}</script>`,
    )
    .replace(
      /<h1 id="post-hero-title">[\s\S]*?<\/h1>/,
      `<h1 id="post-hero-title">${esc(rawTitle)}</h1>`,
    )
    .replace(
      /<span id="post-breadcrumb-title">[\s\S]*?<\/span>/,
      `<span id="post-breadcrumb-title">${esc(rawTitle)}</span>`,
    );

  if (post.imageUrl) {
    out = out.replace(
      /<div class="page-hero-bg" id="post-hero-bg" style="[^"]*"><\/div>/,
      `<div class="page-hero-bg" id="post-hero-bg" style="background-image: url('${esc(post.imageUrl)}');"></div>`,
    );
  }

  if (bodyHtml) {
    out = out
      .replace(/<p id="post-state"[^>]*>[\s\S]*?<\/p>\s*/, "")
      .replace(
        /<div id="post-content"><\/div>/,
        `<div id="post-content">${metaHtml}${bodyHtml}</div>`,
      );
  }

  return out;
}

export const Route = createFileRoute("/blog/$slug")({
  staticData: { sitemap: true },
  server: {
    handlers: {
      GET: async ({ params }: { params: { slug: string } }) => {
        const redirectTarget = SLUG_REDIRECTS[params.slug];
        if (redirectTarget) {
          return new Response(null, {
            status: 301,
            headers: {
              Location: `${SITE}${redirectTarget}`,
              "cache-control": "public, max-age=3600",
            },
          });
        }
        let html = postHtml;
        try {
          const post = await fetchPost(params.slug);
          if (post) html = injectMetaAndContent(postHtml, params.slug, post);
        } catch {
          // fall back to the static shell
        }
        return new Response(html, {
          headers: {
            "content-type": "text/html; charset=utf-8",
            "cache-control": "public, max-age=0, must-revalidate",
          },
        });
      },
    },
  },
});
