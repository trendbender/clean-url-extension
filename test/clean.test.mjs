// Node test harness for the URL cleaner.
// Run: node test/clean.test.mjs
//
// cleanUrl is deliberately synchronous and takes its rules as an argument, so
// the core is testable here without any browser API.

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { compileRules, cleanUrl, DEFAULT_SETTINGS } from "../cleaner.js";

const here = dirname(fileURLToPath(import.meta.url));
const rules = compileRules(JSON.parse(readFileSync(join(here, "..", "rules.json"), "utf8")));

let pass = 0;
const failures = [];

// `gone` = params that must disappear. `kept` = params that must survive.
function check(label, url, { gone = [], kept = [] }, settings = DEFAULT_SETTINGS) {
  const out = cleanUrl(url, settings, rules);
  const params = new URL(out.clean).searchParams;
  const problems = [];
  for (const p of gone) if (params.has(p)) problems.push(`"${p}" should be stripped but survived`);
  for (const p of kept) if (!params.has(p)) problems.push(`"${p}" must be kept but was stripped`);
  if (!out.safe) problems.push("fail-safe triggered");
  if (problems.length) failures.push(`${label}\n    ${url}\n    ${problems.join("\n    ")}`);
  else pass++;
}

// ── Regressions: existing behaviour must not change ─────────────────────────
check("utm + gclid are global", "https://example.com/a?utm_source=x&utm_medium=y&gclid=123&keep=1",
  { gone: ["utm_source", "utm_medium", "gclid"], kept: ["keep"] });
check("Google keeps the query, drops telemetry", "https://www.google.com/search?q=test&ved=2ab&ei=xyz&sca_esv=9",
  { gone: ["ved", "ei", "sca_esv"], kept: ["q"] });
check("YouTube keeps v and t", "https://www.youtube.com/watch?v=abc&t=42&si=trackme&feature=share",
  { gone: ["si", "feature"], kept: ["v", "t"] });
check("Amazon strips ref_ and psc", "https://www.amazon.de/dp/B01?ref_=x&psc=1&th=1",
  { gone: ["ref_", "psc", "th"] });
check("X strips the s/t share pair", "https://x.com/user/status/1?s=20&t=abc",
  { gone: ["s", "t"] });
check("bare ref survives globally (1.5.1 fix)", "https://shop.example.com/p?ref=friend-invite",
  { kept: ["ref"] });
check("Facebook still strips its host-scoped ref", "https://www.facebook.com/story?ref=share&mibextid=x",
  { gone: ["ref", "mibextid"] });

// ── New: Baidu Ads click id is global, like gclid ───────────────────────────
check("bd_vid is stripped on any host", "https://anysite.cn/landing?bd_vid=99887766&id=5",
  { gone: ["bd_vid"], kept: ["id"] });
check("isappinstalled (WeChat share) is global", "https://example.com/p?isappinstalled=0&x=1",
  { gone: ["isappinstalled"], kept: ["x"] });

// ── New: Chinese host rules ─────────────────────────────────────────────────
check("Taobao strips spm/scm/pvid, keeps id and skuId",
  "https://item.taobao.com/item.htm?id=654321&skuId=99&spm=a1z10.3&scm=1007.x&pvid=abc&acm=03",
  { gone: ["spm", "scm", "pvid", "acm"], kept: ["id", "skuId"] });
check("Taobao keeps the params two reviews flagged as functional",
  "https://s.taobao.com/search?q=shoes&price=10,50&scene=promo&activity_id=A7&spm=a1z10",
  { gone: ["spm"], kept: ["q", "price", "scene", "activity_id"] });
check("Bilibili strips share cruft, keeps p and t",
  "https://www.bilibili.com/video/BV1x?p=2&t=90&spm_id_from=333&vd_source=deadbeef&share_source=copy_web",
  { gone: ["spm_id_from", "vd_source", "share_source"], kept: ["p", "t"] });
check("Xiaohongshu strips share cruft, keeps xsec_token and type",
  "https://www.xiaohongshu.com/explore/65e?xsec_token=ABC123&type=video&xhsshare=CopyLink&appuid=5f&apptime=17",
  { gone: ["xhsshare", "appuid", "apptime"], kept: ["xsec_token", "type"] });
check("Weibo strips its navigation chain",
  "https://weibo.com/1234/ABCD?sudaref=google.com&wm=9006&luicode=10000011&lfid=1076",
  { gone: ["sudaref", "wm", "luicode", "lfid"] });

// ── IMDb: `ref_` is Amazon-family tracking (store review, 2026-09-19) ───────
check("IMDb strips ref_, keeps the title path",
  "https://www.imdb.com/title/tt0111161/?ref_=nv_sr_srsg_0_tt_8_nm_0_in_0_q_shawshank",
  { gone: ["ref_"] });
check("IMDb strips the pf_rd_ family",
  "https://www.imdb.com/chart/top/?ref_=nv_mv_250&pf_rd_p=abc&pf_rd_r=XYZ&pf_rd_m=A2F",
  { gone: ["ref_", "pf_rd_p", "pf_rd_r", "pf_rd_m"] });
check("IMDb keeps functional search filters",
  "https://www.imdb.com/search/title/?title_type=feature&genres=drama&sort=user_rating,desc&ref_=nv_sr",
  { gone: ["ref_"], kept: ["title_type", "genres", "sort"] });
check("IMDb keeps the search scope s",
  "https://www.imdb.com/find/?q=shawshank&s=tt&ref_=nv_sr_sm",
  { gone: ["ref_"], kept: ["q", "s"] });

// ── Live-verified 2026-10-03 (rules 2026-10-03) ─────────────────────────────
// Every case below was checked against the real site before the rule was added.

// Baidu: the strippable block came from a URL Baidu's own search box produced.
check("Baidu strips its telemetry block, keeps the query",
  "https://www.baidu.com/s?wd=test&rsv_pq=f2724e0a&rsv_t=e914bWW&rsv_bp=1&rsv_enter=1&rsv_dl=tb&rsv_spt=3&inputT=512&usm=1&rsf=1",
  { gone: ["rsv_pq", "rsv_t", "rsv_bp", "rsv_enter", "rsv_dl", "rsv_spt", "inputT", "usm", "rsf"], kept: ["wd"] });
check("Baidu strips the previous query out of oq and bs",
  "https://www.baidu.com/s?wd=now&oq=what+i+searched+before&bs=older+query&rsv_sug3=5&rsv_sug1=3&rsv_sug7=100",
  { gone: ["oq", "bs", "rsv_sug3", "rsv_sug1", "rsv_sug7"], kept: ["wd"] });
check("Baidu KEEPS tn: it selects the vertical (tn=news renders the news tab)",
  "https://www.baidu.com/s?wd=movie&tn=news&rsv_pq=abc",
  { gone: ["rsv_pq"], kept: ["wd", "tn"] });
check("Baidu KEEPS pn (pagination) and ie (query encoding)",
  "https://www.baidu.com/s?wd=movie&pn=10&ie=gbk&rsv_t=abc",
  { gone: ["rsv_t"], kept: ["wd", "pn", "ie"] });
check("Baidu KEEPS the result filters rqlang and rn",
  "https://www.baidu.com/s?wd=movie&rqlang=cn&rn=50&f=8",
  { gone: ["f"], kept: ["wd", "rqlang", "rn"] });
check("pan.baidu.com is excluded, so a share link keeps its password",
  "https://pan.baidu.com/s/1abcdef?pwd=k3n9&f=8",
  { kept: ["pwd", "f"] });

// Bilibili: trackid and from_spmid were found on bilibili's own links.
check("Bilibili strips trackid (per-session request id) and from_spmid",
  "https://www.bilibili.com/video/BV1r4a96KEfn/?p=2&t=30&trackid=web_related_0.router-related-2589621.1791041059482.607&from_spmid=666.4.0.1",
  { gone: ["trackid", "from_spmid"], kept: ["p", "t"] });
check("Bilibili KEEPS from and callback (no identifier / JSONP plumbing)",
  "https://www.bilibili.com/video/BV1x?from=search&callback=mycb&vd_source=dead",
  { gone: ["vd_source"], kept: ["from", "callback"] });
check("Bilibili KEEPS theme (movie layout on /bangumi)",
  "https://www.bilibili.com/bangumi/play/ss48001?theme=movie&from_spmid=666.4.0.1",
  { gone: ["from_spmid"], kept: ["theme"] });

// Xiaohongshu: the note renders with xsec_source removed - the site re-adds it.
check("Xiaohongshu strips xsec_source but never the token",
  "https://www.xiaohongshu.com/explore/6aa1e476?xsec_token=AB5ffU0jOhDX&xsec_source=pc_feed&channel_type=explore_feed&parent_page_channel_type=web_profile_board",
  { gone: ["xsec_source", "channel_type", "parent_page_channel_type"], kept: ["xsec_token"] });

// Redirect targets seen while testing: JD and Zhihu bounce through a login that
// carries the whole original URL, so these names must survive everywhere.
check("JD login bounce keeps ReturnUrl",
  "https://passport.jd.com/new/login.aspx?ReturnUrl=https%3A%2F%2Fsearch.jd.com%2FSearch%3Fkeyword%3Dx&czLogin=1",
  { kept: ["ReturnUrl"] });
check("Zhihu security bounce keeps next",
  "https://www.zhihu.com/account/unhuman?type=U4E3Z1&need_login=true&next=%2Fsignin",
  { kept: ["next"] });

// ── Audit finding: parameter names must match case-insensitively ────────────
check("capitalised rule entries still match (sourceType, trackInfo)",
  "https://item.taobao.com/item.htm?id=1&sourceType=item&trackInfo=abc&utkn=zz",
  { gone: ["sourceType", "trackInfo", "utkn"], kept: ["id"] });

// ── Audit finding: service subdomains must be excluded ──────────────────────
check("space.bilibili.com keeps mid (it is the profile id)",
  "https://space.bilibili.com/?mid=123456",
  { kept: ["mid"] });
check("www.bilibili.com strips mid (it is the sharer id)",
  "https://www.bilibili.com/video/BV1x?mid=123456",
  { gone: ["mid"] });
check("api.weibo.com keeps the OAuth dialog params",
  "https://api.weibo.com/oauth2/authorize?client_id=1&display=mobile&wm=9006",
  { kept: ["display", "wm"] });
check("shop.taobao.com keeps user_number_id",
  "https://shop.taobao.com/shop/view_shop.htm?user_number_id=987654&spm=a1z10",
  { kept: ["user_number_id", "spm"] });

// ── neverStrip: destinations and access tokens ──────────────────────────────
check("redirect wrapper destination survives", "https://link.zhihu.com/?target=https%3A%2F%2Fexample.com",
  { kept: ["target"] });
check("weibo sinaurl destination survives", "https://weibo.cn/sinaurl?u=https%3A%2F%2Fexample.com&luicode=10000011",
  { gone: ["luicode"], kept: ["u"] });
check("OAuth code/state survive even with trackers present",
  "https://example.com/cb?code=AUTH&state=XYZ&utm_source=mail&fbclid=9",
  { gone: ["utm_source", "fbclid"], kept: ["code", "state"] });
check("WeChat article signature survives",
  "https://mp.weixin.qq.com/s?__biz=Mz1&mid=222&idx=1&sn=abcdef&utm_source=x",
  { gone: ["utm_source"], kept: ["__biz", "mid", "idx", "sn"] });

// ── Host matching must not be fooled by a lookalike domain ──────────────────
check("google.com.evil.io does not get Google's rules",
  "https://google.com.evil.io/search?q=x&ved=1&ei=2",
  { kept: ["ved", "ei", "q"] });

// ── Fail-safe ───────────────────────────────────────────────────────────────
const noRules = cleanUrl("https://example.com/?utm_source=x", DEFAULT_SETTINGS, null);
if (noRules.clean === "https://example.com/?utm_source=x" && noRules.safe === false) pass++;
else failures.push("missing rules must fail safe to the original URL");

const nonHttp = cleanUrl("chrome://settings", DEFAULT_SETTINGS, rules);
if (nonHttp.clean === "chrome://settings" && nonHttp.safe === true) pass++;
else failures.push("non-http URLs must pass through untouched");

// ── Tracking that lives behind the # ───────────────────────────────────────
// Only an exact-output check proves the fragment was rebuilt correctly.

function checkExact(label, url, expected, settings = DEFAULT_SETTINGS) {
  const out = cleanUrl(url, settings, rules);
  if (out.clean === expected && out.safe) pass++;
  else failures.push(`${label}\n    got      ${out.clean}\n    expected ${expected}${out.safe ? "" : "\n    fail-safe triggered"}`);
}

const STRICT = { ...DEFAULT_SETTINGS, strictMode: true };

checkExact("UTM in the fragment is removed, the rest of the fragment stays",
  "https://example.com/p#utm_source=mail&view=grid",
  "https://example.com/p#view=grid");
checkExact("an OAuth implicit-flow fragment keeps its token",
  "https://app.example.com/#access_token=ya29.secret&token_type=bearer&utm_source=mail",
  "https://app.example.com/#access_token=ya29.secret&token_type=bearer");
checkExact("strict mode never allowlists the fragment, so the token survives there too",
  "https://app.example.com/#access_token=ya29.secret&token_type=bearer&utm_source=mail",
  "https://app.example.com/#access_token=ya29.secret&token_type=bearer", STRICT);
checkExact("a plain anchor is not a parameter list",
  "https://example.com/doc#section-3", "https://example.com/doc#section-3");
checkExact("an SPA route keeps its path and its own query string",
  "https://app.example.com/#/dashboard/42?tab=stats&utm_campaign=x",
  "https://app.example.com/#/dashboard/42?tab=stats");
checkExact("fragment encoding is preserved for the pairs that stay",
  "https://example.com/#where=S%C3%A3o%20Paulo&gclid=123",
  "https://example.com/#where=S%C3%A3o%20Paulo");

// ── Latin America ──────────────────────────────────────────────────────────

const ML = "https://www.mercadolivre.com.br/apple-iphone-15/p/MLB1021989556" +
  "?pdp_filters=item_id%3AMLB387&matt_tool=19967814&matt_word=&cq_src=google_ads&gad_source=1" +
  "#polycard_client=search-nordic&searchVariation=MLB102&position=1&search_layout=stack" +
  "&type=product&tracking_id=5a0cd04e&wid=MLB387&sid=search";
checkExact("Mercado Livre: ad block and search telemetry go, the seller offer stays",
  ML, "https://www.mercadolivre.com.br/apple-iphone-15/p/MLB1021989556?pdp_filters=item_id%3AMLB387#wid=MLB387");
check("Mercado Libre matches across country TLDs",
  "https://www.mercadolibre.com.ar/producto/p/MLA1?matt_tool=1&cq_cmp=2&position=3",
  { gone: ["matt_tool", "cq_cmp", "position"] });
check("api.mercadolibre.com is excluded", "https://api.mercadolibre.com/items?position=3&type=x",
  { kept: ["position", "type"] });
checkExact("Shopee: share tokens go, the product path is untouched",
  "https://shopee.com.br/Fone-i.345.678?sp_atk=9f1a&xptdk=9f1a&is_from_login=true&uls_trackid=51b2",
  "https://shopee.com.br/Fone-i.345.678");
checkExact("Americanas: affiliate tag and the pfm_ shelf block go",
  "https://www.americanas.com.br/produto/123?opn=YSMESP&epar=bp_pl&pfm_carac=todas&pfm_index=0&pfm_pos=grid",
  "https://www.americanas.com.br/produto/123");
check("Magazine Luiza keeps the seller, drops the affiliate",
  "https://www.magazineluiza.com.br/geladeira/p/2351234/ed/refr/?partner_id=47325&seller_id=magazineluiza",
  { gone: ["partner_id"], kept: ["seller_id"] });
check("the current Instagram share id is a click id",
  "https://example.com/post?igsh=MzRlODBiNWFlZA%3D%3D&keep=1",
  { gone: ["igsh"], kept: ["keep"] });
check("e-mail platforms identify the subscriber",
  "https://example.com/?_kx=abc&ml_subscriber=42&vgo_ee=x%40y.z&keep=1",
  { gone: ["_kx", "ml_subscriber", "vgo_ee"], kept: ["keep"] });

// ── Strict mode (opt-in allowlist) ─────────────────────────────────────────

check("strict mode drops the Amazon affiliate tag and unknown params",
  "https://www.amazon.com.br/dp/B01?tag=affiliate-20&k=iphone&mysteryparam=1",
  { gone: ["tag", "mysteryparam"], kept: ["k"] }, STRICT);
check("strict mode keeps what a page needs",
  "https://www.youtube.com/watch?v=abc&t=42&list=PL1&index=3&si=x",
  { gone: ["si"], kept: ["v", "t", "list", "index"] }, STRICT);
check("strict mode never touches tokens or the search query",
  "https://example.com/callback?code=abc&state=xyz&q=test&utm_source=mail&junk=1",
  { gone: ["utm_source", "junk"], kept: ["code", "state", "q"] }, STRICT);
check("the blocklist still wins over the keep-list in strict mode",
  "https://x.com/user/status/1?s=20&t=abc", { gone: ["s", "t"] }, STRICT);
check("default mode keeps an unknown parameter",
  "https://example.com/?mysteryparam=1&utm_source=x", { gone: ["utm_source"], kept: ["mysteryparam"] });

// ── Report ──────────────────────────────────────────────────────────────────
console.log(`rules ${rules.rulesVersion} | ${pass} passed, ${failures.length} failed`);
if (failures.length) {
  console.log("\nFAILURES:\n" + failures.map((f) => "  - " + f).join("\n\n"));
  process.exit(1);
}
