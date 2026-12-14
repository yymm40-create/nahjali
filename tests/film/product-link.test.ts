import { describe, expect, it } from "vitest";
import { parseProductPage, productPageLines, readProductPage } from "@/lib/film/product-link";
import { adStudioLines } from "@config/film-ad";
import { normalizeAdPlan } from "@/lib/film/intake";

// «🔗 رابط المنتج»: a product page is read once — JSON-LD first, then its meta tags — and only its facts reach سجاد.
describe("a product page read into the ad", () => {
  const ld = `<html><head><title>متجر · جهاز</title>
<meta property="og:title" content="جهاز من og" /><meta property="og:image" content="/img/og.png" /><meta name="description" content="وصف &amp; قصير" />
<script type="application/ld+json">{"@context":"https://schema.org","@graph":[{"@type":"Organization","name":"x"},{"@type":["Product"],"name":"جهاز تحلية ٧ مراحل","brand":{"@type":"Brand","name":"البوخضر"},"description":"يصفّي الماء على ٧ مراحل","image":["https://cdn.example.com/a.png",{"url":"https://cdn.example.com/b.png"}],"offers":{"@type":"Offer","price":695,"priceCurrency":"SAR"}}]}</script>
</head><body></body></html>`;

  it("takes the product from JSON-LD (in a graph), with its brand, price and pictures", () => {
    const p = parseProductPage(ld, "https://shop.example.com/p/1");
    expect(p.name).toBe("جهاز تحلية ٧ مراحل");
    expect(p.brand).toBe("البوخضر");
    expect(p.price).toBe("695 SAR");
    expect(p.description).toBe("يصفّي الماء على ٧ مراحل");
    expect(p.images).toEqual(["https://cdn.example.com/a.png", "https://cdn.example.com/b.png", "https://shop.example.com/img/og.png"]);
  });

  it("falls back to the meta tags, and a broken JSON-LD block breaks nothing", () => {
    const html = `<head><meta content="عنوان" property="og:title"><meta property="og:site_name" content="متجري"><meta property="product:price:amount" content="40"><meta property="product:price:currency" content="SAR"><meta name="description" content="وصف &amp; قصير"><script type="application/ld+json">{broken</script></head>`;
    const p = parseProductPage(html, "https://shop.example.com/x");
    expect(p).toMatchObject({ name: "عنوان", brand: "متجري", price: "40 SAR", description: "وصف & قصير", images: [] });
  });

  it("only a real http(s) page comes back from the browser, and its facts are said as the page's", () => {
    expect(readProductPage({ url: "javascript:alert(1)" })).toBeNull();
    expect(readProductPage(null)).toBeNull();
    const back = readProductPage({ url: "https://shop.example.com/p", name: "ج", images: ["https://a/b.png", "ftp://x"] })!;
    expect(back.images).toEqual(["https://a/b.png"]);
    expect(productPageLines(back)).toContain("معلومات من الصفحة نفسها");
  });

  it("«هويتي» and the page reach the plan's lines; only real colours are kept", () => {
    const plan = normalizeAdPlan({ productUrl: "https://shop.example.com/p", colors: ["#23287A", "blue", "#3ab5e6"], voice: "ودود وواضح" })!;
    expect(plan.colors).toEqual(["#23287A", "#3ab5e6"]);
    const lines = adStudioLines(plan).join("\n");
    expect(lines).toContain("#23287A");
    expect(lines).toContain("ودود وواضح");
    expect(lines).toContain("https://shop.example.com/p");
    expect(normalizeAdPlan({ productUrl: "javascript:x" })!.productUrl).toBe("");
  });
});
