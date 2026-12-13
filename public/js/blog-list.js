/* ===========================================
   Blog listing — fetches posts from Sanity
   Fast: CDN cached, sessionStorage cached, deferred
   =========================================== */

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function sortPostsNewestFirst(posts) {
  return [...posts].sort((first, second) => {
    const firstDate = Date.parse(first.publishedAt || first._createdAt || "");
    const secondDate = Date.parse(second.publishedAt || second._createdAt || "");
    const firstTimestamp = Number.isFinite(firstDate) ? firstDate : 0;
    const secondTimestamp = Number.isFinite(secondDate) ? secondDate : 0;
    return secondTimestamp - firstTimestamp;
  });
}

document.addEventListener("DOMContentLoaded", async () => {
  const grid = document.getElementById("blog-grid");
  const stateEl = document.getElementById("blog-state");
  if (!grid) return;

  if (SANITY_CONFIG.projectId === "YOUR_PROJECT_ID") {
    stateEl.innerHTML = `Blog isn't connected yet — add your Sanity project ID in <code>js/sanity-config.js</code>.`;
    return;
  }

  // ── Cache: serve from sessionStorage so repeat visits are instant ──
  const CACHE_KEY = "mp_blog_posts_v3";
  try {
    const cached = sessionStorage.getItem(CACHE_KEY);
    if (cached) {
      const posts = JSON.parse(cached);
      if (posts && posts.length > 0) {
        if (stateEl) stateEl.remove();
        grid.innerHTML = posts.map(postCardHtml).join("");
        return;
      }
    }
  } catch (_) { /* ignore bad cache */ }

  // ── Only fetch the fields we need ──
  const query = `*[_type == "post"] | order(coalesce(publishedAt, _createdAt) desc){
    title,
    "slug": slug.current,
    excerpt,
    _createdAt,
    publishedAt,
    "category": category->title,
    "authorName": author->name,
    "imageUrl": mainImage.asset->url,
    "imageAlt": mainImage.alt
  }`;

  try {
    const posts = await sanityFetch(query);
    if (!posts || posts.length === 0) {
      stateEl.textContent = "No blog posts published yet — check back soon.";
      return;
    }
    const sorted = sortPostsNewestFirst(posts);
    // Cache for this session
    try { sessionStorage.setItem(CACHE_KEY, JSON.stringify(sorted)); } catch(_) {}
    if (stateEl) stateEl.remove();
    grid.innerHTML = sorted.map(postCardHtml).join("");
  } catch (err) {
    console.error(err);
    stateEl.textContent = "Couldn't load blog posts right now. Please try again shortly.";
  }
});

function postCardHtml(post) {
  const dateStr = post.publishedAt
    ? new Date(post.publishedAt).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })
    : "";
  const metaParts = [post.category || "Article"];
  if (post.authorName) metaParts.push(post.authorName);
  if (dateStr) metaParts.push(dateStr);
  const img = post.imageUrl || "/images/ventures_bg.jpg";
  const imgAlt = post.imageAlt || post.title || "";
  const postUrl = `/blog/${encodeURIComponent(post.slug)}`;
  return `
    <div class="blog-card">
      <a href="${postUrl}" class="blog-card-img-link" aria-label="Read ${escapeHtml(post.title || "article")}">
        <div class="blog-card-img-wrap">
          <img src="${img}" alt="${escapeHtml(imgAlt)}" class="blog-card-img" loading="lazy" width="480" height="300" />
        </div>
      </a>
      <div class="blog-card-body">
        <span class="blog-meta">${escapeHtml(metaParts.join(" · "))}</span>
        <h3>${escapeHtml(post.title || "Untitled")}</h3>
        <p class="blog-excerpt">${escapeHtml(post.excerpt || "")}</p>
        <a href="/blog/${encodeURIComponent(post.slug)}" class="btn btn-gold-sm">Read Article →</a>
      </div>
    </div>
  `;
}
