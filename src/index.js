/**
 * Cloudflare Worker 進入點（教學範例）
 *
 * 只做兩件事：回應 /api/hello 與 /api/edge，其餘請求交還給靜態資源（public/）。
 *
 * 注意「靜態檔優先」是 Workers Static Assets 的預設行為：只要請求對得上 public/ 底下的檔案，
 * Cloudflare 會直接送出檔案，這支 Worker 不會被執行（也不計入 Workers 的請求配額）。
 * 也就是說 index.html、styles.css、app.js 都不會經過這裡；會走到這裡的只有
 * wrangler.jsonc 中 run_worker_first 指定的 /api/*，以及 public/ 裡找不到的路徑。
 */

export default {
  /**
   * @param {Request} request  進來的請求（Cloudflare 會在上面掛一個 cf 物件）
   * @param {{ ASSETS: { fetch: (req: Request | URL | string) => Promise<Response> } }} env
   *        wrangler.jsonc 裡宣告的 bindings，這裡只有靜態資源的 ASSETS
   * @param {ExecutionContext} ctx  可用 ctx.waitUntil() 在回應之後繼續做事
   */
  async fetch(request, env, ctx) {
    const url = new URL(request.url);

    switch (url.pathname) {
      case '/api/hello':
        return handleHello(request);
      case '/api/edge':
        return handleEdge(request);
    }

    // 其他 /api/* 路徑：明確回一個 JSON 格式的 404。
    // 少了這一段，打錯的 API 路徑會掉進下面的 ASSETS.fetch() 拿到 HTML，
    // 前端 res.json() 會直接炸掉，而且錯誤訊息看不出真正原因。
    if (url.pathname.startsWith('/api/')) {
      return json(
        {
          ok: false,
          error: 'Not Found',
          message: `找不到這支 API：${url.pathname}`,
          availableEndpoints: ['/api/hello', '/api/edge'],
        },
        404,
      );
    }

    // 交還給靜態資源。走到這裡代表是 public/ 裡找不到的路徑，
    // 接下來會套用 wrangler.jsonc 的 not_found_handling（本範例是 "none" → 404）。
    return env.ASSETS.fetch(request);
  },
};

/**
 * GET /api/hello
 *
 * 最小可用的 Worker 回應，價值在於排除法：看得到這段 JSON
 * 就代表 main 有生效、路由有落到 Worker、部署也成功了。
 */
function handleHello(request) {
  return json({
    ok: true,
    message: '哈囉！這段文字是由 Cloudflare Worker 即時產生的，不是靜態檔案。',
    // Worker 執行環境的時區固定是 UTC，要顯示台灣時間請在前端轉換（見 public/app.js）
    serverTime: new Date().toISOString(),
    method: request.method,
    path: new URL(request.url).pathname,
    runtime: 'Cloudflare Workers',
  });
}

/**
 * GET /api/edge
 *
 * 回傳這次請求「實際由哪個 Cloudflare 節點處理」。
 *
 * 資料來源有兩個，別搞混：
 *   - request.cf     Cloudflare 掛在請求上的物件（地理位置、連線資訊）
 *   - cf-ray header  Ray ID，不在 request.cf 裡面，只能從 headers 讀
 */
function handleEdge(request) {
  // request.cf 在 Dashboard 的線上編輯器與 Playground 預覽中不存在，
  // 所以先給一個空物件當防護網，避免整支 API 爆掉。
  const cf = request.cf ?? {};

  // Ray ID 只能從 header 讀，不在 request.cf 裡（寫成 request.cf.rayId 會是 undefined）。
  //
  // ⚠️ Worker 本身就是請求的終點，在 incoming request 上讀到的 cf-ray 只有 16 位十六進位、
  //    沒有資料中心後綴。官方文件出現的 a21a0866dbb540af-SIN 那種格式是回給瀏覽器的
  //    response header，要開 DevTools → Network → Response Headers 才看得到。
  //    想知道是哪個資料中心，看 cf.colo 就好。
  //
  // ⚠️ Ray ID 不保證每個請求都唯一，不要拿來當資料庫主鍵；本機 wrangler dev 讀到 null。
  const rayId = request.headers.get('cf-ray');

  return json({
    ok: true,
    // 這些欄位不少的官方型別是 string | null，所以一律寫 fallback。
    edge: {
      colo: cf.colo ?? null, // 資料中心代碼（IATA 機場三碼）
      country: cf.country ?? null, // 國家代碼（ISO 3166-1 alpha-2）
      city: cf.city ?? null, // 城市（查不到時為 null）
      region: cf.region ?? null, // 一級行政區（台灣 IP 可能回舊式羅馬拼音）
      continent: cf.continent ?? null, // 洲別代碼
      timezone: cf.timezone ?? null, // 時區
      // latitude / longitude 的官方型別是「字串」不是數字，要算數學得先 parseFloat()。
      // 精度只到城市級，不是精準定位。
      latitude: cf.latitude ?? null,
      longitude: cf.longitude ?? null,
    },
    connection: {
      httpProtocol: cf.httpProtocol ?? null, // 線上是 HTTP/2 或 HTTP/3，本機是 HTTP/1.1
      tlsVersion: cf.tlsVersion ?? null,
      asOrganization: cf.asOrganization ?? null, // 你的 ISP，展示效果最好的欄位
      asn: cf.asn ?? null, // 自治系統編號（這個是數字型別）
      // clientTcpRtt 只在走 TCP（HTTP/1、HTTP/2）時才有值，HTTP/3 會是 undefined。
      clientTcpRtt: cf.clientTcpRtt ?? null,
    },
    rayId,
    // 從 Ray ID 尾碼反推資料中心。線上是 null 才正常（見上方），留著純粹是對照組。
    rayIdColo: rayId?.includes('-') ? rayId.split('-')[1] : null,
    serverTime: new Date().toISOString(),
  });
}

/**
 * 統一的 JSON 回應格式。
 *
 * 靜態資源的 header 設定（public/_headers 那類）「不會」套用到 Worker 產生的回應，
 * 所以 content-type、cache-control 都得在這裡自己補。
 */
function json(data, status = 200) {
  return new Response(JSON.stringify(data, null, 2), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      // Demo 要看到每次請求的即時結果，所以明確關閉快取。
      'cache-control': 'no-store',
    },
  });
}
