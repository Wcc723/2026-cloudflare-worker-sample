/**
 * Cloudflare Worker 部署教學 — 頁面互動
 *
 * 這支檔案是「靜態資源」：它由 Cloudflare 直接送出，Worker 完全不會被執行。
 * 但它用 fetch() 呼叫的 /api/hello 與 /api/edge，則會真的進到 src/index.js。
 * 打開 DevTools 的 Network 分頁對照看，這兩條路徑的差別會非常明顯。
 */

'use strict';

/* =========================================================================
   1. Hero 卡片：載入時問一次「是誰在服務你」
   ========================================================================= */

async function loadLiveCard() {
  const card = document.getElementById('live-card');
  if (!card) return;

  const status = card.querySelector('.live-status');
  const set = (key, value, isDim = false) => {
    const el = card.querySelector(`[data-live="${key}"]`);
    if (!el) return;
    el.textContent = value;
    el.classList.toggle('mono-sm', isDim);
  };

  try {
    const res = await fetch('/api/edge', { headers: { accept: 'application/json' } });
    const data = await readJson(res);

    const edge = data.edge ?? {};
    const conn = data.connection ?? {};

    card.dataset.state = 'ok';
    status.textContent = `Worker 回應了，狀態碼 ${res.status}`;

    set('colo', edge.colo ?? '（無法取得）');
    set('place', [edge.country, edge.city].filter(Boolean).join(' / ') || '（無法取得）');
    set('proto', conn.httpProtocol ?? '（無法取得）');
    set('ray', data.rayId ?? '（本機開發環境沒有 Ray ID）', true);
  } catch (err) {
    card.dataset.state = 'error';
    status.textContent = '呼叫 /api/edge 失敗';
    set('colo', '—');
    set('place', '—');
    set('proto', '—');
    set('ray', describeError(err), true);
  }
}

/* =========================================================================
   2. 互動 Demo：兩顆按鈕
   ========================================================================= */

/** JSON 欄位 → 中文標籤與說明。沒列到的欄位會原樣顯示 key。 */
const FIELD_LABELS = {
  // /api/hello
  message: '訊息',
  serverTime: '伺服器時間（UTC）',
  method: 'HTTP 方法',
  path: '請求路徑',
  runtime: '執行環境',
  // /api/edge → edge
  colo: '資料中心（IATA 三碼）',
  country: '國家代碼',
  city: '城市',
  region: '一級行政區',
  continent: '洲別',
  timezone: '時區',
  latitude: '緯度（字串型別）',
  longitude: '經度（字串型別）',
  // /api/edge → connection
  httpProtocol: 'HTTP 協定',
  tlsVersion: 'TLS 版本',
  asOrganization: '網路服務商（ISP）',
  asn: 'ASN（數字型別）',
  clientTcpRtt: 'TCP 往返延遲（ms）',
  // /api/edge → 頂層
  rayId: 'Ray ID（無資料中心後綴）',
  rayIdColo: 'Ray ID 尾碼（線上為 null 是正常的）',
};

function initDemo() {
  const buttons = document.querySelectorAll('[data-api]');
  const meta = document.getElementById('demo-meta');
  const pretty = document.getElementById('demo-pretty');
  const raw = document.getElementById('demo-raw');
  if (!buttons.length || !pretty || !raw) return;

  buttons.forEach((btn) => {
    btn.addEventListener('click', () => callApi(btn, btn.dataset.api, { meta, pretty, raw }));
  });
}

async function callApi(btn, path, ui) {
  const { meta, pretty, raw } = ui;

  // 鎖住按鈕，避免連點造成結果錯亂
  document.querySelectorAll('[data-api]').forEach((b) => { b.disabled = true; });
  meta.classList.remove('is-error');
  meta.textContent = `正在呼叫 ${path} …`;
  pretty.replaceChildren(placeholder('等待 Worker 回應…'));
  raw.textContent = '// 請求發送中';

  // 量測往返時間。這是「瀏覽器 ↔ 邊緣節點」的來回時間，
  // 不是 Worker 的 CPU time，兩者概念不同，課堂上值得澄清。
  const started = performance.now();

  try {
    const res = await fetch(path, {
      headers: { accept: 'application/json' },
      cache: 'no-store',
    });
    const data = await readJson(res);
    const elapsed = Math.round(performance.now() - started);

    meta.textContent = `${path} → ${res.status} ${res.statusText || ''}｜往返 ${elapsed} ms`;
    raw.textContent = JSON.stringify(data, null, 2);
    pretty.replaceChildren(renderPretty(data));
  } catch (err) {
    const elapsed = Math.round(performance.now() - started);
    meta.classList.add('is-error');
    meta.textContent = `${path} 呼叫失敗（${elapsed} ms）`;
    raw.textContent = `// ${describeError(err)}`;
    pretty.replaceChildren(placeholder(describeError(err)));
  } finally {
    document.querySelectorAll('[data-api]').forEach((b) => { b.disabled = false; });
  }
}

/**
 * 把 Worker 回傳的 JSON 攤平成中文對照的 key-value 清單。
 * 一律用 textContent 寫入，不用 innerHTML —— 回應內容不該被當成 HTML 解析。
 */
function renderPretty(data) {
  const dl = document.createElement('dl');
  dl.className = 'demo-kv';

  const rows = [];
  const collect = (obj) => {
    for (const [key, value] of Object.entries(obj)) {
      if (key === 'ok') continue;
      // edge / connection 這種巢狀物件攤平成同一層，方便對照
      if (value && typeof value === 'object' && !Array.isArray(value)) {
        collect(value);
        continue;
      }
      rows.push([key, value]);
    }
  };
  collect(data);

  for (const [key, value] of rows) {
    const row = document.createElement('div');

    const dt = document.createElement('dt');
    dt.textContent = FIELD_LABELS[key] ?? key;

    const dd = document.createElement('dd');
    if (value === null || value === undefined) {
      dd.textContent = 'null';
      dd.classList.add('is-null');
    } else if (key === 'serverTime') {
      // Worker 的執行環境時區固定是 UTC，這裡順手換算成瀏覽器所在時區，
      // 讓學員看到「同一個時間點，兩種表示法」。
      dd.textContent = `${value}（本地 ${new Date(value).toLocaleString()}）`;
    } else {
      dd.textContent = String(value);
    }

    row.append(dt, dd);
    dl.append(row);
  }

  return dl;
}

function placeholder(text) {
  const p = document.createElement('p');
  p.className = 'demo-placeholder';
  p.textContent = text;
  return p;
}

/* =========================================================================
   3. 共用：安全地把回應解析成 JSON
   ========================================================================= */

/**
 * 這個函式存在的理由，本身就是一堂課。
 *
 * 直接寫 res.json() 在教學現場很危險：一旦路由設定錯了，Worker 沒被執行，
 * 回來的其實是 index.html，res.json() 只會丟出一句
 * 「Unexpected token '<'」，完全看不出真正的原因。
 * 這裡先檢查 content-type，把「收到的是 HTML 不是 JSON」這件事明講出來。
 */
async function readJson(res) {
  const contentType = res.headers.get('content-type') ?? '';

  if (!contentType.includes('application/json')) {
    const preview = (await res.text()).slice(0, 80).replace(/\s+/g, ' ');
    throw new Error(
      `收到的不是 JSON（content-type: ${contentType || '未提供'}）。` +
      `開頭長這樣：${preview}… ` +
      '如果看到的是 HTML，代表這個請求根本沒進到 Worker，請檢查 wrangler.jsonc 的 run_worker_first 與 not_found_handling。',
    );
  }

  const data = await res.json();

  // 4xx / 5xx 但格式正確：這是 Worker 自己回的錯誤，訊息可以直接用
  if (!res.ok) {
    throw new Error(`${res.status} ${res.statusText}：${data.message ?? data.error ?? '未提供訊息'}`);
  }

  return data;
}

function describeError(err) {
  // 用 file:// 直接打開 index.html 時最常見的狀況
  if (location.protocol === 'file:') {
    return '偵測到你是用 file:// 直接打開這個檔案，瀏覽器不會有 /api/* 可以呼叫。請改用 npx wrangler dev，或看部署後的線上網址。';
  }
  if (err instanceof TypeError) {
    return `無法連線到 Worker（${err.message}）。確認開發伺服器有在跑，或線上部署是否成功。`;
  }
  return err.message ?? String(err);
}

/* =========================================================================
   4. 程式碼區塊：一鍵複製
   ========================================================================= */

function initCopyButtons() {
  document.querySelectorAll('.code-block').forEach((block) => {
    const code = block.querySelector('code');
    if (!code) return;

    // Demo 的原始 JSON 區塊內容會一直變，不掛複製按鈕
    if (code.id === 'demo-raw') return;

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'copy-btn';
    btn.textContent = '複製';
    btn.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(code.textContent);
        btn.textContent = '已複製';
        btn.classList.add('is-done');
      } catch {
        btn.textContent = '複製失敗';
      }
      setTimeout(() => {
        btn.textContent = '複製';
        btn.classList.remove('is-done');
      }, 1600);
    });

    block.append(btn);
  });
}

/* =========================================================================
   5. 導覽列：捲到哪個區塊就高亮哪一項
   ========================================================================= */

function initNavHighlight() {
  const links = [...document.querySelectorAll('.site-nav a')];
  const sections = links
    .map((link) => document.querySelector(link.getAttribute('href')))
    .filter(Boolean);

  if (!sections.length || !('IntersectionObserver' in window)) return;

  const observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        links.forEach((link) => {
          link.classList.toggle('is-current', link.getAttribute('href') === `#${entry.target.id}`);
        });
      }
    },
    // 只在區塊標題進入畫面上半部時才算「目前位置」
    { rootMargin: '-72px 0px -70% 0px', threshold: 0 },
  );

  sections.forEach((section) => observer.observe(section));
}

/* =========================================================================
   啟動
   ========================================================================= */

loadLiveCard();
initDemo();
initCopyButtons();
initNavHighlight();
