import { Hono } from "hono";
import { AppEnv } from "../types";

export const distributionRoutes = new Hono<AppEnv>();

distributionRoutes.get("/pack/:contentId", async (c) => {
  const { DB } = c.env;
  const doc = await DB.prepare("SELECT * FROM content_documents WHERE id=?").bind(c.req.param("contentId")).first<any>();
  if (!doc) return c.json({ error:"not_found", message:"Content document not found" }, 404);
  const site = await DB.prepare("SELECT id,name,domain FROM websites WHERE id=?").bind(doc.website_id).first<any>();
  let kws: string[] = []; try { kws = JSON.parse(doc.target_keywords || "[]"); } catch {}
  const primary = kws[0] || doc.seo_title || doc.title;
  const url = doc.publish_url || (site?.domain || "") ;
  const title = doc.seo_title || doc.title;
  const desc = doc.seo_description || "";
  const pack = {
    linkedin: `${title}\n\n${desc}\n\n${url ? "Read: " + url : "Draft ready in BlueFluteX Growth Engine (not published yet)."}\n\n#SEO #ContentMarketing`,
    x: `${title}\n${url || ""}`.slice(0, 270),
    newsletter: { subject: title, preheader: desc.slice(0, 120), body: `## ${title}\n\n${desc}\n\n${url ? `Link: ${url}` : "Publish the draft to generate a public URL."}` },
    checklist: [
      { item: "Review draft for factual accuracy", done: false },
      { item: "Confirm target keyword placement", done: !!primary },
      { item: "Publish to GitHub/site", done: doc.status === "published" },
      { item: "Share LinkedIn post (manual)", done: false },
      { item: "Share X post (manual)", done: false },
      { item: "Send newsletter (manual)", done: false },
    ],
  };
  return c.json({
    ok: true,
    website: site ? { id: site.id, name: site.name, domain: site.domain } : null,
    document: { id: doc.id, title: doc.title, status: doc.status, publish_url: doc.publish_url, slug: doc.slug },
    pack,
    note: "Distribution pack generated from real stored content. No social APIs are connected; posting is manual by design.",
  });
});

export default distributionRoutes;
