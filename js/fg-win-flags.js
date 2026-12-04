/* FriesGo Global V5.3 — Windows Country Flag SVG & Badge Enhancer
 * Windows Chrome/Edge/Firefox omit country flag glyphs in Segoe UI Emoji (rendering monochrome "VN"/"SA").
 * On Windows (or when html[data-flag-mode="svg"] is set), replaces regional-indicator flag pairs in visible
 * DOM text nodes with crisp zero-network inline SVG flags (top 36 trade markets) or styled ISO pills.
 */
(function (w, d) {
  "use strict";

  var FLAG_SVG = {
    VN: '<rect width="20" height="14" fill="#da251d"/><polygon points="10,3 11.2,6.5 15,6.5 11.9,8.7 13,12.2 10,10 7,12.2 8.1,8.7 5,6.5 8.8,6.5" fill="#ff0"/>',
    SA: '<rect width="20" height="14" fill="#006c35"/><rect x="4" y="5" width="12" height="2" rx="1" fill="#fff"/><rect x="5" y="9" width="10" height="1.2" rx=".6" fill="#fff"/>',
    AE: '<rect width="20" height="14" fill="#00732f"/><rect y="4.7" width="20" height="4.6" fill="#fff"/><rect y="9.3" width="20" height="4.7" fill="#000"/><rect width="5.5" height="14" fill="#ff0000"/>',
    MX: '<rect width="6.7" height="14" fill="#006847"/><rect x="6.7" width="6.6" height="14" fill="#fff"/><rect x="13.3" width="6.7" height="14" fill="#ce1126"/><circle cx="10" cy="7" r="1.7" fill="#9a6b32"/>',
    BR: '<rect width="20" height="14" fill="#009c3b"/><polygon points="10,2 18,7 10,12 2,7" fill="#ffdf00"/><circle cx="10" cy="7" r="2.7" fill="#002776"/>',
    ID: '<rect width="20" height="7" fill="#ce1126"/><rect y="7" width="20" height="7" fill="#fff"/>',
    TH: '<rect width="20" height="14" fill="#a51931"/><rect y="2.3" width="20" height="9.4" fill="#f4f5f8"/><rect y="4.7" width="20" height="4.6" fill="#2d2a4a"/>',
    MY: '<rect width="20" height="14" fill="#fff"/><rect width="20" height="2" fill="#cc0001"/><rect y="4" width="20" height="2" fill="#cc0001"/><rect y="8" width="20" height="2" fill="#cc0001"/><rect y="12" width="20" height="2" fill="#cc0001"/><rect width="10" height="8" fill="#010066"/><circle cx="4.5" cy="4" r="2.1" fill="#fc0"/>',
    PH: '<rect width="20" height="7" fill="#0038a8"/><rect y="7" width="20" height="7" fill="#ce1126"/><polygon points="0,0 8.5,7 0,14" fill="#fff"/><circle cx="3.2" cy="7" r="1.4" fill="#fcd116"/>',
    IN: '<rect width="20" height="4.7" fill="#ff9933"/><rect y="4.7" width="20" height="4.6" fill="#fff"/><rect y="9.3" width="20" height="4.7" fill="#138808"/><circle cx="10" cy="7" r="1.5" fill="none" stroke="#000080" stroke-width="1"/>',
    DE: '<rect width="20" height="4.7" fill="#000"/><rect y="4.7" width="20" height="4.6" fill="#dd0000"/><rect y="9.3" width="20" height="4.7" fill="#ffce00"/>',
    US: '<rect width="20" height="14" fill="#fff"/><rect width="20" height="2" fill="#b22234"/><rect y="4" width="20" height="2" fill="#b22234"/><rect y="8" width="20" height="2" fill="#b22234"/><rect y="12" width="20" height="2" fill="#b22234"/><rect width="9" height="8" fill="#3c3b6e"/>',
    GB: '<rect width="20" height="14" fill="#012169"/><path d="M0,0 20,14 M20,0 0,14" stroke="#fff" stroke-width="2.5"/><path d="M10,0 V14 M0,7 H20" stroke="#fff" stroke-width="3.6"/><path d="M10,0 V14 M0,7 H20" stroke="#c8102e" stroke-width="2"/>',
    FR: '<rect width="6.7" height="14" fill="#002395"/><rect x="6.7" width="6.6" height="14" fill="#fff"/><rect x="13.3" width="6.7" height="14" fill="#ed2939"/>',
    IT: '<rect width="6.7" height="14" fill="#009246"/><rect x="6.7" width="6.6" height="14" fill="#fff"/><rect x="13.3" width="6.7" height="14" fill="#ce2b37"/>',
    ES: '<rect width="20" height="14" fill="#aa151b"/><rect y="3.5" width="20" height="7" fill="#f1bf00"/>',
    RU: '<rect width="20" height="4.7" fill="#fff"/><rect y="4.7" width="20" height="4.6" fill="#0039a6"/><rect y="9.3" width="20" height="4.7" fill="#d52b1e"/>',
    KZ: '<rect width="20" height="14" fill="#00afca"/><circle cx="10" cy="6.6" r="2.3" fill="#fec50c"/>',
    UZ: '<rect width="20" height="4.5" fill="#0099b5"/><rect y="4.5" width="20" height="5" fill="#fff"/><rect y="9.5" width="20" height="4.5" fill="#1eb53a"/>',
    TR: '<rect width="20" height="14" fill="#e30a17"/><circle cx="8.5" cy="7" r="3" fill="#fff"/><circle cx="9.6" cy="7" r="2.4" fill="#e30a17"/><circle cx="13" cy="7" r="1.1" fill="#fff"/>',
    EG: '<rect width="20" height="4.7" fill="#ce1126"/><rect y="4.7" width="20" height="4.6" fill="#fff"/><rect y="9.3" width="20" height="4.7" fill="#000"/><circle cx="10" cy="7" r="1.2" fill="#c09300"/>',
    IQ: '<rect width="20" height="4.7" fill="#ce1126"/><rect y="4.7" width="20" height="4.6" fill="#fff"/><rect y="9.3" width="20" height="4.7" fill="#000"/><rect x="6" y="6.2" width="8" height="1.6" fill="#007a3d"/>',
    QA: '<rect width="20" height="14" fill="#8a1538"/><polygon points="0,0 6,0 8,1.7 6,3.5 8,5.2 6,7 8,8.7 6,10.5 8,12.2 6,14 0,14" fill="#fff"/>',
    KW: '<rect width="20" height="4.7" fill="#007a3d"/><rect y="4.7" width="20" height="4.6" fill="#fff"/><rect y="9.3" width="20" height="4.7" fill="#ce1126"/><polygon points="0,0 5.5,4.7 5.5,9.3 0,14" fill="#000"/>',
    OM: '<rect width="20" height="4.7" fill="#fff"/><rect y="4.7" width="20" height="4.6" fill="#db161b"/><rect y="9.3" width="20" height="4.7" fill="#008000"/><rect width="6" height="14" fill="#db161b"/>',
    NG: '<rect width="6.7" height="14" fill="#008751"/><rect x="6.7" width="6.6" height="14" fill="#fff"/><rect x="13.3" width="6.7" height="14" fill="#008751"/>',
    ZA: '<rect width="20" height="7" fill="#e03c31"/><rect y="7" width="20" height="7" fill="#001489"/><polygon points="0,0 9,7 0,14" fill="#007749"/><polygon points="0,2.5 5.5,7 0,11.5" fill="#000"/>',
    CL: '<rect width="20" height="7" fill="#fff"/><rect y="7" width="20" height="7" fill="#d52b1e"/><rect width="7" height="7" fill="#0039a6"/>',
    PE: '<rect width="6.7" height="14" fill="#d91023"/><rect x="6.7" width="6.6" height="14" fill="#fff"/><rect x="13.3" width="6.7" height="14" fill="#d91023"/>',
    CO: '<rect width="20" height="7" fill="#fcd116"/><rect y="7" width="20" height="3.5" fill="#003893"/><rect y="10.5" width="20" height="3.5" fill="#ce1126"/>',
    KR: '<rect width="20" height="14" fill="#fff"/><circle cx="10" cy="7" r="3" fill="#cd2e3a"/><path d="M7,7 a3,3 0 0,0 6,0 z" fill="#0047a0"/>',
    JP: '<rect width="20" height="14" fill="#fff"/><circle cx="10" cy="7" r="3.6" fill="#bc002d"/>',
    AU: '<rect width="20" height="14" fill="#012169"/><rect width="9" height="7" fill="#00247d"/><path d="M4.5,0 V7 M0,3.5 H9" stroke="#fff" stroke-width="1.8"/><path d="M4.5,0 V7 M0,3.5 H9" stroke="#cf142b" stroke-width="1"/><circle cx="15" cy="9" r="1.2" fill="#fff"/>',
    CN: '<rect width="20" height="14" fill="#de2910"/><circle cx="4.5" cy="4.2" r="1.8" fill="#ffde00"/>',
    EU: '<rect width="20" height="14" fill="#003399"/><circle cx="10" cy="7" r="4" fill="none" stroke="#ffcc00" stroke-width="1.3" stroke-dasharray="1.3 1.5"/>',
    DZ: '<rect width="10" height="14" fill="#006233"/><rect x="10" width="10" height="14" fill="#fff"/><circle cx="10" cy="7" r="2.8" fill="#d21034"/><circle cx="11" cy="7" r="2.2" fill="#fff"/>',
    MM: '<rect width="20" height="4.7" fill="#fecb00"/><rect y="4.7" width="20" height="4.6" fill="#34b233"/><rect y="9.3" width="20" height="4.7" fill="#ea2839"/><polygon points="10,3.5 11.1,6.5 14,6.5 11.7,8.3 12.5,11 10,9.3 7.5,11 8.3,8.3 6,6.5 8.9,6.5" fill="#fff"/>',
    KH: '<rect width="20" height="14" fill="#032ea1"/><rect y="3.5" width="20" height="7" fill="#e00025"/><rect x="7.5" y="5.2" width="5" height="3.6" fill="#fff"/>',
  };

  function isWindowsClient() {
    if (d.documentElement && d.documentElement.getAttribute("data-flag-mode") === "svg") return true;
    var ua = (navigator && (navigator.userAgent || navigator.platform)) || "";
    return /\bWindows\b|Win32|Win64/i.test(ua);
  }

  function injectFlagStyles() {
    if (d.getElementById("fgWinFlagStyles")) return;
    var st = d.createElement("style");
    st.id = "fgWinFlagStyles";
    st.textContent =
      ".fg-win-flag{display:inline-flex;align-items:center;justify-content:center;vertical-align:-2px;margin-right:3px;line-height:1;user-select:none}" +
      ".fg-win-flag svg{width:18px;height:13px;border-radius:2px;box-shadow:0 0 0 1px rgba(15,23,42,.15);display:block}" +
      ".fg-win-flag-pill{display:inline-flex;align-items:center;justify-content:center;height:15px;min-width:22px;padding:0 4px;border-radius:3px;background:var(--surface2,#f1f5f9);border:1px solid var(--line,#cbd5e1);color:var(--brown,#0f172a);font-size:9.5px;font-weight:800;letter-spacing:.3px;vertical-align:1px;margin-right:3px;font-family:ui-monospace,Consolas,monospace}";
    d.head.appendChild(st);
  }

  function decodeFlagPair(pair) {
    var cp1 = pair.codePointAt(0);
    var cp2 = pair.codePointAt(2);
    if (cp1 >= 0x1f1e6 && cp1 <= 0x1f1ff && cp2 >= 0x1f1e6 && cp2 <= 0x1f1ff) {
      return String.fromCharCode(65 + (cp1 - 0x1f1e6), 65 + (cp2 - 0x1f1e6));
    }
    return "";
  }

  function renderFlagBadgeHtml(iso2) {
    var code = String(iso2 || "").toUpperCase().slice(0, 2);
    if (!code) return "";
    if (FLAG_SVG[code]) {
      return '<span class="fg-win-flag" data-flag-iso="' + code + '" role="img" aria-label="' + code + '"><svg viewBox="0 0 20 14" aria-hidden="true">' + FLAG_SVG[code] + "</svg></span>";
    }
    return '<span class="fg-win-flag-pill" data-flag-iso="' + code + '" aria-label="' + code + '">' + code + "</span>";
  }

  var FLAG_RE = /(?:\uD83C[\uDDE6-\uDDFF]){2}/g;
  var SKIP_TAGS = { SCRIPT: 1, STYLE: 1, TEXTAREA: 1, INPUT: 1, OPTION: 1, SELECT: 1, CODE: 1, PRE: 1, SVG: 1 };

  function upgradeFlagsInTree(root) {
    if (!root || !isWindowsClient()) return 0;
    injectFlagStyles();
    var count = 0;
    var walker = d.createTreeWalker(root, NodeFilter.SHOW_TEXT, null);
    var targets = [];
    var n;
    while ((n = walker.nextNode())) {
      var p = n.parentNode;
      if (!p || SKIP_TAGS[p.nodeName] || (p.classList && (p.classList.contains("fg-win-flag") || p.classList.contains("fg-win-flag-pill")))) continue;
      if (n.nodeValue && FLAG_RE.test(n.nodeValue)) {
        FLAG_RE.lastIndex = 0;
        targets.push(n);
      }
    }
    targets.forEach(function (txtNode) {
      var str = txtNode.nodeValue || "";
      var frag = d.createDocumentFragment();
      var lastIdx = 0;
      FLAG_RE.lastIndex = 0;
      var m;
      while ((m = FLAG_RE.exec(str))) {
        if (m.index > lastIdx) frag.appendChild(d.createTextNode(str.slice(lastIdx, m.index)));
        var iso2 = decodeFlagPair(m[0]);
        var holder = d.createElement("span");
        holder.innerHTML = renderFlagBadgeHtml(iso2);
        if (holder.firstChild) {
          frag.appendChild(holder.firstChild);
          count++;
        }
        lastIdx = m.index + m[0].length;
      }
      if (lastIdx < str.length) frag.appendChild(d.createTextNode(str.slice(lastIdx)));
      if (txtNode.parentNode) txtNode.parentNode.replaceChild(frag, txtNode);
    });
    return count;
  }

  /* Universal A11y label safety sweep for any unlabeled form control */
  function ensureAccessibleLabels(root) {
    if (!root || !root.querySelectorAll) return;
    root.querySelectorAll("input,select,textarea").forEach(function (el) {
      if (el.type === "hidden" || el.getAttribute("aria-label") || el.getAttribute("aria-labelledby")) return;
      if (el.id && d.querySelector('label[for="' + el.id.replace(/"/g, '\\"') + '"]')) return;
      if (el.closest("label")) return;
      var hint = (el.getAttribute("placeholder") || el.getAttribute("title") || el.getAttribute("name") || el.id || "").trim();
      if (hint) el.setAttribute("aria-label", hint);
    });
  }

  var _rafPending = false;
  function boot() {
    ensureAccessibleLabels(d.body);
    if (isWindowsClient()) {
      upgradeFlagsInTree(d.body);
      if (typeof MutationObserver === "function") {
        var obs = new MutationObserver(function () {
          if (_rafPending) return;
          _rafPending = true;
          requestAnimationFrame(function () {
            _rafPending = false;
            upgradeFlagsInTree(d.body);
            ensureAccessibleLabels(d.body);
          });
        });
        obs.observe(d.body, { childList: true, subtree: true });
      }
    }
  }

  w.FG_FLAGS = {
    VERSION: "5.3.0",
    isWindowsClient: isWindowsClient,
    renderFlagBadgeHtml: renderFlagBadgeHtml,
    upgradeFlagsInTree: upgradeFlagsInTree,
    ensureAccessibleLabels: ensureAccessibleLabels,
  };

  if (d.readyState === "loading") d.addEventListener("DOMContentLoaded", boot);
  else boot();
})(window, document);
