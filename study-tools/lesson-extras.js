/* Catalog extras: direct-launch cards, imported-game filter and empty-search form. */
(function () {
  "use strict";

  var directGames = {
    "ragdoll-playground": "/lessons/chemistry-unit-640d13/index.html",
    "orbit-kick": "/lessons/philosophy-guide-2796cd/index.html"
  };

  /* A live call owns this tab, so these two cards must open a new one. */
  function callRunning() {
    var live = false;
    try {
      if (typeof window.__nxv === 'function') {
        var state = window.__nxv();
        live = !!(state && state.joined);
      }
    } catch (e) {}
    if (!live) {
      try {
        live = !!(window.NXCall && typeof window.NXCall.live === 'function' && window.NXCall.live());
      } catch (e) {}
    }
    return live;
  }

  /* ------------------------------------------------ games imported from azgames */

  var importedGames = [
    {
      id: "ragdoll-playground",
      title: "Ragdoll Playground",
      url: "/lessons/chemistry-unit-640d13/index.html",
      desc: "A physics sandbox where you fling, drop, drag and torture a helpless ragdoll across a playground full of traps, props and weapons.",
      image: "https://azgames.io/upload/cache/upload/imgs/ragdollplayground-m180x180.png",
      tags: ["Sandbox", "Casual", "Action"]
    },
    {
      id: "orbit-kick",
      title: "Orbit Kick",
      url: "/lessons/philosophy-guide-2796cd/index.html",
      desc: "Curve, bounce and blast a football past the keeper, then spend your cash on power and bounce upgrades between shots.",
      image: "https://azgames.io/upload/cache/upload/imgs/orbitkick3-m180x180.png",
      tags: ["Sports", "Casual"]
    },
    {
      id: "1v1-lol",
      title: "1v1.LOL",
      url: "/lessons/logic-reading-2cc1c0/index.html",
      desc: "Build, box fight and drop into battle royale in a fast browser shooter with 1v1 Clash, Zone Wars and creative mode.",
      image: "/lessons/logic-reading-2cc1c0/cover.webp",
      tags: ["Shooter", "Multiplayer", "Action"]
    },
    {
      id: "shell-survivor",
      title: "Shell Survivor",
      url: "/lessons/debate-drill-9a562f/index.html",
      desc: "Pick an egg hero, dodge ghostly axes and blast through waves of enemies in a fast, unlock-heavy survival shooter.",
      image: "https://azgames.io/upload/cache/upload/imgs/sheelsurvivor-m180x180.png",
      tags: ["Shooter", "Survival", "Action"]
    },
    {
      id: "car-destruction-king",
      title: "Car Destruction King: Mayhem",
      url: "/lessons/philosophy-notes-f3c39d/index.html",
      desc: "Drive through hammer traps, presses and catapults, slow time for cinematic crashes and chase records across three maps.",
      image: "/lessons/philosophy-notes-f3c39d/cover.svg",
      tags: ["Driving", "Sandbox", "Action"]
    },
    {
      id: "zombie-derby-2",
      title: "Zombie Derby Part II",
      url: "/lessons/french-drill-9d4b29/index.html",
      desc: "Mount a minigun on a rusted monster truck and grind through zombie hordes across dusty arenas.",
      image: "/lessons/french-drill-9d4b29/cover.svg",
      tags: ["Driving", "Action", "Survival"]
    },
    {
      id: "ragdoll-archers",
      title: "Ragdoll Archers",
      url: "/lessons/spelling-notes-02b27d/index.html",
      desc: "Physics archery with floppy stickmen: solo waves, local PvP and co-op, plus upgrade builds.",
      image: "/lessons/spelling-notes-02b27d/cover.svg",
      tags: ["Archery", "Physics", "2 Player"]
    },
    {
      id: "mr-mine",
      title: "Mr.Mine",
      url: "/lessons/geometry-drill-6c5051/index.html",
      desc: "Dig deeper, hire managers, unlock drills and rebuild your mining empire in the long-running idle mining game.",
      image: "/lessons/geometry-drill-6c5051/cover.svg",
      tags: ["Idle", "Mining", "Simulation"]
    },
    {
      /* Self-hosted build: GLAXYIAS/melon-sandbox mirrors the official Unity
         build with a workflow, so this never embeds melonsandbox.com. */
      id: "melon-sandbox",
      title: "Melon Sandbox",
      url: "https://glaxyias.github.io/melon-sandbox/",
      desc: "The official Melon Sandbox web build: drop melons and ragdolls into a physics playground, build contraptions, and blow everything up.",
      image: "https://glaxyias.github.io/melon-sandbox/icon-512.png",
      popular: true,
      tags: ["Sandbox", "Simulation", "Casual"]
    }
  ];

  function addImportedGames() {
    if (typeof _0xData === "undefined" || !Array.isArray(_0xData)) return 0;
    var added = 0;
    for (var i = 0; i < importedGames.length; i++) {
      var game = importedGames[i];
      var exists = false;
      for (var j = 0; j < _0xData.length; j++) {
        if (_0xData[j] && String(_0xData[j].id) === game.id) { exists = true; break; }
      }
      if (!exists) { _0xData.push(game); added++; }
    }
    return added;
  }

  document.addEventListener("click", function (event) {
    var node = event.target;
    var card = node && node.closest ? node.closest("[data-game-id]") : null;
    if (!card) return;
    var url = directGames[String(card.getAttribute("data-game-id"))];
    if (!url) return;
    if (callRunning()) {
      event.preventDefault();
      event.stopImmediatePropagation();
      var gameTab = null;
      try { gameTab = window.open(url, '_blank'); } catch (e) {}
      if (gameTab) { try { gameTab.opener = null; } catch (e) {} }
      return;
    }
    event.preventDefault();
    event.stopImmediatePropagation();
    if (!window.NXAuth || !window.NXAuth.isSignedIn()) {
      if (window.NXAuth) window.NXAuth.open('Sign in to continue.');
      else window.location.assign((location.origin || '') + '/h/main.html?nxauth=required&next=' + encodeURIComponent(url));
      return;
    }
    window.location.assign(url);
  }, true);

  /* ------------------------------------------------- imported (non-HTML) games */

  var NON_HTML_ID = "Non-HTML";
  var NON_HTML_IDS = [
    "17-and-0",
    "build-a-17-0-team",
    "firstdown-82-0",
    "firstdown-162-0",
    "firstdown-goat",
    "fragen",
    "veck-io",
    "undead_corridor",
    "ragdoll-playground",
    "orbit-kick",
    "1v1-lol",
    "shell-survivor",
    "car-destruction-king",
    "mr-mine",
    "zombie-derby-2",
    "ragdoll-archers",
    "melon-sandbox",
  ];

  function tagNonHtml() {
    if (typeof _0xData === "undefined" || !Array.isArray(_0xData)) return 0;
    var wanted = Object.create(null);
    for (var i = 0; i < NON_HTML_IDS.length; i++) wanted[NON_HTML_IDS[i]] = true;
    var count = 0;
    for (var j = 0; j < _0xData.length; j++) {
      var game = _0xData[j];
      if (!game || !wanted[String(game.id)]) continue;
      if (!Array.isArray(game.tags)) game.tags = [];
      if (game.tags.indexOf(NON_HTML_ID) === -1) game.tags.push(NON_HTML_ID);
      count++;
    }
    return count;
  }

  function watchBarVisibility(bar) {
    if (bar.closest(".filters-modal")) return;
    var grid = document.getElementById("gameGrid");
    if (!grid) return;
    var sync = function () {
      var showing = !!grid.style.display && grid.style.display !== "none";
      bar.style.setProperty("display", showing ? "flex" : "none", "important");
    };
    new MutationObserver(sync).observe(grid, { attributes: true, attributeFilter: ["style"] });
    sync();
  }

  function addNonHtmlFilter() {
    var bar = document.getElementById("nx-filter-bar");
    var tagSel = document.getElementById("nx-filter-tag");
    if (!bar || !tagSel) return false;
    if (document.getElementById("nx-filter-nonhtml")) return true;

    var count = 0;
    if (typeof _0xData !== "undefined" && Array.isArray(_0xData)) {
      for (var i = 0; i < _0xData.length; i++) {
        if (_0xData[i] && String(_0xData[i].id) && NON_HTML_IDS.indexOf(String(_0xData[i].id)) !== -1) count++;
      }
    }

    var option = tagSel.querySelector('option[value="' + NON_HTML_ID + '"]');
    if (!option) {
      option = document.createElement("option");
      option.value = NON_HTML_ID;
      tagSel.appendChild(option);
    }
    option.textContent = "Non-HTML games (" + count + ")";

    var btn = document.createElement("button");
    btn.type = "button";
    btn.id = "nx-filter-nonhtml";
    btn.setAttribute("aria-pressed", "false");
    btn.textContent = "Non-HTML games";

    var recent = document.getElementById("nx-filter-recent");
    if (recent && recent.parentNode === bar) bar.insertBefore(btn, recent);
    else bar.appendChild(btn);

    btn.addEventListener("click", function () {
      var on = btn.getAttribute("aria-pressed") !== "true";
      btn.setAttribute("aria-pressed", on ? "true" : "false");
      tagSel.value = on ? NON_HTML_ID : "";
      if (typeof applyLibraryFilters === "function") applyLibraryFilters();
    });

    tagSel.addEventListener("change", function () {
      btn.setAttribute("aria-pressed", tagSel.value === NON_HTML_ID ? "true" : "false");
    });

    var clear = document.getElementById("nx-filter-clear");
    if (clear) {
      clear.addEventListener("click", function () {
        btn.setAttribute("aria-pressed", "false");
      });
    }

    watchBarVisibility(bar);
    return true;
  }

  function bootImportedFilter() {
    addImportedGames();
    tagNonHtml();
    if (addNonHtmlFilter()) return;
    var tries = 0;
    var timer = setInterval(function () {
      tries++;
      addImportedGames();
      tagNonHtml();
      if (addNonHtmlFilter() || tries >= 100) clearInterval(timer);
    }, 50);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", bootImportedFilter);
  } else {
    bootImportedFilter();
  }

  /* ---------------------------------------------------------------- form link */

  var FORM_URL = "https://forms.gle/LD8McR66wwQtc9Nf6";
  var search = document.getElementById("searchBar");
  var grid = document.getElementById("gameGrid");
  if (!search || !grid || document.getElementById("nx-add-game-panel")) return;

  var panel = document.createElement("div");
  panel.id = "nx-add-game-panel";
  panel.setAttribute("role", "status");
  panel.setAttribute("aria-live", "polite");
  panel.style.cssText = [
    "display:none",
    "margin:0 0 18px",
    "padding:18px 20px",
    "border:1px solid rgba(216,180,254,.35)",
    "border-radius:14px",
    "background:rgba(24,14,38,.92)",
    "color:#f5e9ff",
    "font-family:inherit",
    "text-align:center",
    "box-sizing:border-box"
  ].join(";");

  var title = document.createElement("strong");
  title.style.cssText = "display:block;font-size:1.05rem;margin-bottom:6px;";

  var line = document.createElement("p");
  line.style.cssText = "margin:0 0 10px;opacity:.85;";
  line.textContent = "Want to add this game? Fill out this Google form:";

  var link = document.createElement("a");
  link.href = FORM_URL;
  link.target = "_blank";
  link.rel = "noopener noreferrer";
  link.textContent = FORM_URL;
  link.style.cssText = "color:#d8b4fe;font-weight:700;word-break:break-all;";

  panel.appendChild(title);
  panel.appendChild(line);
  panel.appendChild(link);
  grid.parentNode.insertBefore(panel, grid);

  var poll = 0;
  function hide() {
    clearInterval(poll);
    panel.style.display = "none";
  }

  function evaluate() {
    var query = search.value.trim();
    if (!query) return hide();
    var tries = 0;
    clearInterval(poll);
    poll = setInterval(function () {
      if (grid.querySelectorAll("[data-game-id]").length > 0) {
        hide();
        return;
      }
      if (++tries >= 20) {
        clearInterval(poll);
        title.textContent = 'No game found for "' + query + '"';
        panel.style.display = "block";
      }
    }, 50);
  }

  var timer = 0;
  search.addEventListener("input", function () {
    clearTimeout(timer);
    timer = setTimeout(evaluate, 120);
  });
  search.addEventListener("search", function () {
    clearTimeout(timer);
    evaluate();
  });
})();


/* ------------------------------------------------ all-of-eaglercraft builds */
/* Every playable build from MilkdromedaStudios/all-of-eaglercraft. GitHub Pages hosts each file with a real HTML content type. Every
   title starts with "Eaglercraft" so one search finds them all. */
(function () {
  "use strict";
  if (typeof _0xData === "undefined" || !Array.isArray(_0xData)) return;

  var BATCHES = [
    { repo: "eaglercraft-games-1", files: [
      "Eaglercraft 26.2 Modded.html",
      "Eaglercraft 26.2 Official 2026-11.html",
      "Astra JS.html",
      "Best Hacked Minecraft No AI.html",
      "EaglercraftZ 1.20 u4 Beta Intl.html",
      "NX Eaglercraft Mobile 1.21.11 WASM.html",
      "TungSahur1.21.11.html",
      "Eagler Modpack 1.12.2 New.html",
      "EaglercraftZ 1.20u3 WASM.html",
      "EaglyMC u6 JS.html",
      "Astra 1.8.html",
      "Eaglercraft IR 1.12.2.html",
      "RavenA NotAnOrange.html",
      "EaglyMC u6 WASM.html",
      "EaglercraftX 1.12 WASM Official 2026-11.html",
      "DeathClient 1.4.1 1.8 WASM.html",
      "EaglercraftX 1.8 Intl.html",
      "Kerosene Client.html",
      "CoderCraft.html",
      "EaglercraftX 1.7.10 EN.html",
      "eClient 1 5 2.html",
      "Eaglercraft Vanilla.html",
      "Eaglercraft IR 1.2.5.html",
      "clMinceraft I NotMine V6.html",
    ] },
    { repo: "eaglercraft-games-2", files: [
      "Eaglercraft 26.3.html",
      "Precision Client 1.5.2.html",
      "EaglerForge v1 1.8 EN.html",
      "Eaglercraft WASM JSPI Ultimate.html",
      "EaglercraftX 1.20.6 WASM.html",
      "EVILcraft 1.21.11.html",
      "Resent Client 1.8 JS.html",
      "v1.0.7 WASM 1.html",
      "Astra 1.8 New.html",
      "DeathClient 1.4.1 1.8 Intl.html",
      "Crystal Client 1.12 JS.html",
      "Resent Client 1.8 WASM.html",
      "GX Client.html",
      "3TERN4L Client V2.1.html",
      "Camo Client.html",
      "Crystal Client 1.12 WASM.html",
      "DragonX Outspect.html",
      "EntropyX 1.8.html",
      "Nit Client.html",
      "LiquidBounce.html",
      "Mega Client.html",
      "Eaglercraft WASM JSPI Vanilla.html",
      "Eaglercraft Weird Chest Thing.html",
    ] },
    { repo: "eaglercraft-games-3", files: [
      "ForestX Client.html",
      "Eaglercraft Ultimate.html",
      "Shadow Client 4.0.html",
      "Eaglercraft Explore.html",
      "EaglercraftZ 1.20u3 Intl.html",
      "Eaglercraft Magic.html",
      "Eaglercraft 1.16 u3.html",
      "Prism Client.html",
      "Eaglercraft 1.14.4 WASM.html",
      "Eaglercraft 1.14 Aether.html",
      "AuraClientBeta.html",
      "Eaglercraft IR 1.6.4.html",
      "Eaglercraft IR 1.5.2.html",
      "Eaglercraft Custom 1.12.2 Beta.html",
      "Astra 1.12.html",
      "Reborn Client.html",
      "DragonX V4.html",
      "Solar Client.html",
      "EaglercraftX 1.8 EN (2).html",
      "EaglercraftX 194.html",
      "Eaglercraft 1.5.2 Legacy.html",
      "Pixel Client 1.8.html",
      "Eaglercraft IR b1.3.html",
      "Eaglercraft IR c0.30 WASM.html",
      "Eaglercraft Indev.html",
    ] },
    { repo: "eaglercraft-games-4", files: [
      "EclipseClient 1.19 JS.html",
      "WispCraft Eaglercraft 26.2 u2.html",
      "Eaglercraft 26.2 u2.html",
      "Astra WASM.html",
      "Eaglercraft WASM JSPI Explore.html",
      "Archimedes Client.html",
      "Eaglercraft Lite.html",
      "v1.0.7 JS 1.html",
      "Eaglercraft 1.4.7.html",
      "DragonX Intl V6.html",
      "Eclipse WASM.html",
      "Starlike Client.html",
      "Lambda Client.html",
      "Eaglercraft 1.12.2 WASM.html",
      "EaglercraftX 1.10.2.html",
      "EaglercraftX 1.8 Intl (2).html",
      "JEI Biomes O Plenty 1.8.8.html",
      "Pi Client.html",
      "DragonX Client.html",
      "Eaglercraft IR PixelClient 1.8.8 WASM.html",
      "Nova Client.html",
      "RavenBS.html",
      "Eaglercraft IR a1.2.6.html",
      "Alpha 1.0.1 01 JS.html",
    ] },
    { repo: "eaglercraft-games-5", files: [
      "Eaglercraft 1.12 Intl.html",
      "ArchMC Eaglercraft 26.3.html",
      "EaglerForge v1 1.8 Intl.html",
      "Eaglercraft 1.15.2 JS EN.html",
      "1.21.11 17 WASM.html",
      "Eaglercraft 1.17.html",
      "Eaglercraft Skyfactory.html",
      "Immersive Engineering 1.12 New.html",
      "UwU Client.html",
      "Eaglercraft WASM JSPI Skyfactory.html",
      "Eaglercraft WASM JSPI Lite.html",
      "Eaglercraft 1.3.2.html",
      "EaglercraftX 1.8 EN copy.html",
      "EaglerCreate fast WASM.html",
      "Eaglercraft 1.5.2 sp2.01.html",
      "AutoClient.html",
      "EB Client Nextgen CU7.html",
      "Justin Client.html",
      "EaglercraftX 1.8 EN.html",
      "Eaglercraft IR 1.8.8.html",
      "EaglercraftX 1.8 WASM.html",
      "Eaglercraft IR 1.8.8 WASM.html",
      "Eaglercraft 1.11.2.html",
      "EaglerLite v1.7.2.html",
    ] },
    { repo: "eaglercraft-games-6", files: [
      "Aerospace Client 26.3.html",
      "Eaglercraft 1.12 EN.html",
      "ArchMC Eaglercraft 26.2.html",
      "Eaglercraft 1.13.2 EN.html",
      "EaglercraftX 1.13 WASM.html",
      "Eaglercraft 1.15.2 WASM.html",
      "Eaglercraft Tech.html",
      "Eaglercraft WASM JSPI Magic.html",
      "Eaglercraft WASM JSPI Tech.html",
      "EaglercraftX 1.8 Official 2026-11.html",
      "Tuff Client 1.12 WASM.html",
      "Wurst Client.html",
      "Eaglercraft IR Winston Horror.html",
      "Zeta Client.html",
      "Eaglercraft IR b1.1.html",
      "Pixel Client 1.12.2 WASM.html",
      "demon.html",
      "EntropyX 1.8 WASM.html",
      "Eaglercraft IR 1.12.2 WASM.html",
      "Resent Client v5 WASM.html",
      "Eaglercraft IR b1.7.3.html",
      "ActX WASM v1.8.0.html",
      "EaglercraftX 1.7.10 WASM.html",
    ] }
  ];
  var FILES = [];
  for (var bi = 0; bi < BATCHES.length; bi++) {
    for (var fi = 0; fi < BATCHES[bi].files.length; fi++) {
      FILES.push({ file: BATCHES[bi].files[fi], repo: BATCHES[bi].repo });
    }
  }
  var COVERS = [
    "/lessons/book-covers/photos/de6dfd9b7b47.jpg",
    "/lessons/book-covers/photos/81d78b78dc11.jpg",
    "/lessons/book-covers/photos/65a93523fa66.jpg"
  ];
  var CLIENT_COVER = "/lessons/book-covers/photos/35d9557a0bce.jpg";
  var WASM_COVER = "/lessons/book-covers/photos/1e90d7cdbf23.jpg";

  var used = Object.create(null);
  for (var i = 0; i < _0xData.length; i++) {
    if (_0xData[i] && _0xData[i].id) used[String(_0xData[i].id)] = true;
  }

  for (var k = 0; k < FILES.length; k++) {
    var entry = FILES[k];
    var file = entry.file;
    var base = file.replace(/\.html$/i, "");
    var title;
    if (/^eaglercraft/i.test(base)) {
      title = base;
    } else {
      var rest = base.replace(/\beaglercraft\b/ig, "").replace(/\s+/g, " ").replace(/^[\s_-]+|[\s_-]+$/g, "");
      title = "Eaglercraft " + (rest || base);
    }
    var isClient = /\bclient\b/i.test(title);
    var isWasm = title.indexOf("WASM") !== -1;
    var slug = title.replace(/^eaglercraftx?[\s_.-]*/i, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "game";
    var id = "eaglercraft-" + slug;
    var n = 2;
    while (used[id]) { id = "eaglercraft-" + slug + "-" + n; n += 1; }
    used[id] = true;
    var tags = ["Eaglercraft", "Minecraft", "Survival", "Simulation"];
    if (isClient) tags.push("Client");
    _0xData.push({
      id: id,
      title: title,
      url: "https://glaeesas.github.io/" + entry.repo + "/" + encodeURIComponent(file),
      desc: isClient
        ? "Play " + title + " in your browser. It is a client build of Eaglercraft, the free web version of Minecraft."
        : (isWasm
          ? "Play " + title + " in your browser. It is a fast WASM build of Eaglercraft, the free web version of Minecraft."
          : "Play " + title + " in your browser. It is a web build of Minecraft that runs on Eaglercraft."),
      image: isClient ? CLIENT_COVER : (isWasm ? WASM_COVER : COVERS[k % COVERS.length]),
      tags: tags,
      playerModes: ["single", "multiplayer"]
    });
  }
})();
