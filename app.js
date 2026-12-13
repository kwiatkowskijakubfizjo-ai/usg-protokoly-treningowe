// BARK - protokół treningowy
// Adresy: #/1 (zakładka Obraz), #/1/nagranie (zakładka Nagranie) ... #/8
(function () {
  "use strict";

  var data = null;
  var $ = function (id) { return document.getElementById(id); };

  // ---------- formatowanie tekstu z data.json ----------
  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  // ==żółty==  __podkreślenie__  _kursywa_
  function fmt(s) {
    return esc(s)
      .replace(/==(.+?)==/g, '<span class="hl">$1</span>')
      .replace(/__(.+?)__/g, "<u>$1</u>")
      .replace(/(^|[\s(])_(.+?)_(?=[\s).,;:!?]|$)/g, "$1<em>$2</em>");
  }
  function paras(list) {
    return (list || []).map(function (p) { return "<p>" + fmt(p) + "</p>"; }).join("");
  }

  // ---------- wideo ----------
  function videoHtml(n) {
    var v = (n && n.wideo) || "";
    var poster = n && n.kadr ? esc(n.kadr) : "";
    var yt = v.match(/(?:youtube\.com\/(?:watch\?v=|embed\/|shorts\/)|youtu\.be\/)([\w-]{11})/);
    if (yt) {
      return '<iframe src="https://www.youtube-nocookie.com/embed/' + yt[1] +
        '" title="Nagranie" allow="accelerometer; encrypted-media; picture-in-picture; fullscreen" allowfullscreen></iframe>';
    }
    var vm = v.match(/vimeo\.com\/(?:video\/)?(\d+)/);
    if (vm) {
      return '<iframe src="https://player.vimeo.com/video/' + vm[1] +
        '" title="Nagranie" allow="fullscreen; picture-in-picture" allowfullscreen></iframe>';
    }
    if (v) {
      return '<video controls playsinline preload="metadata" poster="' + poster + '" src="' + esc(v) + '"></video>';
    }
    return '<img class="zoomable" src="' + poster + '" alt="Kadr z nagrania" loading="lazy">' +
      '<span class="video__note">Kadr z nagrania</span>';
  }

  // ---------- widoki ----------
  function viewObraz(s) {
    var o = s.obraz || {};
    return '<div class="obraz">' +
      '<div class="obraz__photos"><img class="zoomable" src="' + esc(o.zdjecia) +
        '" alt="Ustawienie głowicy i prowadzący" loading="lazy"></div>' +
      '<figure class="obraz__usg" style="margin:0">' +
        (o.os ? "<figcaption>" + fmt(o.os) + "</figcaption>" : "") +
        '<img class="zoomable" src="' + esc(o.usg) + '" alt="Obraz USG: ' + esc(s.tytul) + '">' +
      "</figure>" +
      (o.legenda && o.legenda.length
        ? '<div class="card legend"><div class="card__body">' + paras(o.legenda) + "</div></div>"
        : "") +
      "</div>";
  }

  function viewNagranie(s) {
    return '<div class="nagranie">' +
      '<div class="nagranie__side">' +
        '<section class="card"><div class="card__head"><span class="card__label">PW pacjenta:</span></div>' +
          '<div class="card__body"><p>' + fmt(s.pozycja || "") + "</p></div></section>" +
        '<section class="card card--grow"><div class="card__head"><span class="card__label">Badanie:</span></div>' +
          '<div class="card__body">' + paras(s.badanie) + "</div></section>" +
      "</div>" +
      '<section class="card nagranie__video">' +
        '<div class="card__head"><span class="card__label">Nagranie</span><span class="card__sub">' +
          s.id + ". " + fmt(s.tytul) + "</span></div>" +
        '<div class="video">' + videoHtml(s.nagranie) + "</div>" +
      "</section>" +
      "</div>";
  }

  function viewSoon(s) {
    return '<div class="card soon"><strong>' + s.id + ". " + fmt(s.tytul) +
      "</strong>Ta część protokołu jest jeszcze w przygotowaniu.</div>";
  }

  // ---------- menu ----------
  function buildMenu() {
    $("app-title").textContent = data.tytul;
    $("menu-list").innerHTML = data.sekcje.map(function (s) {
      return '<li><a href="#/' + s.id + '" data-id="' + s.id + '"' +
        (s.wkrotce ? ' class="is-soon"' : "") + ">" + s.id + ". " + fmt(s.tytul) + "</a></li>";
    }).join("");
  }

  function setMenuOpen(open) {
    $("menu").classList.toggle("is-open", open);
    $("menu-toggle").setAttribute("aria-expanded", String(open));
  }

  // ---------- router ----------
  function parse() {
    var m = location.hash.match(/^#\/(\d+)(?:\/(obraz|nagranie))?/);
    var id = m ? +m[1] : 1;
    var idx = data.sekcje.findIndex(function (s) { return s.id === id; });
    if (idx < 0) idx = 0;
    return { idx: idx, tab: (m && m[2]) || "obraz" };
  }

  function render() {
    var r = parse();
    var s = data.sekcje[r.idx];
    var tab = r.tab;

    // menu
    Array.prototype.forEach.call(document.querySelectorAll(".menu__list a"), function (a) {
      if (+a.dataset.id === s.id) a.setAttribute("aria-current", "page");
      else a.removeAttribute("aria-current");
    });
    $("menu-current").textContent = s.id + " / " + data.sekcje.length;
    setMenuOpen(false);
    $("lightbox").hidden = true;

    // zakładki
    var tO = $("tab-obraz"), tN = $("tab-nagranie");
    tO.href = "#/" + s.id;
    tN.href = "#/" + s.id + "/nagranie";
    tO.hidden = tN.hidden = !!s.wkrotce;
    tO.setAttribute("aria-selected", String(tab === "obraz"));
    tN.setAttribute("aria-selected", String(tab === "nagranie"));

    // treść
    $("view").innerHTML = s.wkrotce ? viewSoon(s) : tab === "nagranie" ? viewNagranie(s) : viewObraz(s);

    // poprzednia / następna (ta sama zakładka)
    var suffix = tab === "nagranie" ? "/nagranie" : "";
    var prev = data.sekcje[r.idx - 1], next = data.sekcje[r.idx + 1];
    $("prev").href = prev ? "#/" + prev.id + suffix : "#";
    $("prev").setAttribute("aria-disabled", String(!prev));
    $("next").href = next ? "#/" + next.id + suffix : "#";
    $("next").setAttribute("aria-disabled", String(!next));
    $("pager-pos").textContent = s.id + " / " + data.sekcje.length;
    $("prev").title = prev ? prev.id + ". " + prev.tytul : "";
    $("next").title = next ? next.id + ". " + next.tytul : "";

    document.title = s.id + ". " + s.tytul.replace(/==|__|_/g, "") + " – " + data.tytul;
    window.scrollTo(0, 0);
  }

  // ---------- lightbox ----------
  function initLightbox() {
    var lb = $("lightbox"), img = lb.querySelector("img");
    document.addEventListener("click", function (e) {
      var t = e.target;
      if (t.classList && t.classList.contains("zoomable")) {
        img.src = t.currentSrc || t.src;
        img.alt = t.alt;
        lb.hidden = false;
      } else if (!lb.hidden && lb.contains(t)) {
        lb.hidden = true;
      }
    });
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape") { lb.hidden = true; setMenuOpen(false); }
      var inField = e.target && e.target.closest && e.target.closest("input,textarea,select,[contenteditable]");
      if (!lb.hidden || inField ||e.ctrlKey || e.metaKey || e.altKey) return;
      var k = e.key.toLowerCase();
      if (k === "o" && !$("tab-obraz").hidden) location.hash = $("tab-obraz").hash;
      if (k === "n" && !$("tab-nagranie").hidden) location.hash = $("tab-nagranie").hash;
      if (/^[1-9]$/.test(k) && data && data.sekcje.some(function (s) { return s.id === +k; })) {
        location.hash = "#/" + k + (parse().tab === "nagranie" ? "/nagranie" : "");
      }
      if (e.key === "ArrowLeft" && $("prev").getAttribute("aria-disabled") === "false") location.hash = $("prev").hash;
      if (e.key === "ArrowRight" && $("next").getAttribute("aria-disabled") === "false") location.hash = $("next").hash;
    });
  }

  // ---------- start ----------
  $("menu-toggle").addEventListener("click", function () {
    setMenuOpen(!$("menu").classList.contains("is-open"));
  });
  initLightbox();

  fetch("data.json", { cache: "no-cache" })
    .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
    .then(function (json) {
      data = json;
      buildMenu();
      window.addEventListener("hashchange", render);
      render();
    })
    .catch(function (err) {
      $("view").innerHTML = '<div class="card soon"><strong>Nie udało się wczytać data.json</strong>' +
        "Otwórz stronę przez serwer (GitHub Pages albo <code>python -m http.server</code>), " +
        "a nie przez dwuklik na pliku. (" + esc(err.message) + ")</div>";
    });
})();
