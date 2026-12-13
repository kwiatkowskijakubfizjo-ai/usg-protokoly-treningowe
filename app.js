// Protokoły treningowe
// Adresy:  #/                      strona startowa (wybór protokołu)
//          #/bark/1                protokół BARK, sekcja 1, zakładka Obraz
//          #/bark/1/nagranie       ta sama sekcja, zakładka Nagranie
// Dane:    protokoly.json (lista)  +  protokoly/<id>/data.json (treść, ścieżki obrazów względem tego folderu)
(function () {
  "use strict";

  var list = null;        // protokoly.json
  var cache = {};         // id -> data.json
  var pid = null;         // bieżący protokół
  var data = null;        // jego data.json
  var $ = function (id) { return document.getElementById(id); };

  // ---------- pomocnicze ----------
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
  function plain(s) { return String(s).replace(/==|__|_/g, ""); }
  function paras(arr) {
    return (arr || []).map(function (p) { return "<p>" + fmt(p) + "</p>"; }).join("");
  }
  // ścieżka obrazu/filmu względem folderu protokołu
  function src(id, path) {
    if (!path) return "";
    if (/^(https?:)?\/\//.test(path) || path.charAt(0) === "/") return path;
    return "protokoly/" + id + "/" + path;
  }
  function getJSON(url) {
    return fetch(url, { cache: "no-cache" }).then(function (r) {
      if (!r.ok) throw new Error(url + " (" + r.status + ")");
      return r.json();
    });
  }
  function findProt(id) {
    return list.protokoly.filter(function (p) { return p.id === id; })[0];
  }

  // ---------- strona startowa ----------
  function renderHome() {
    $("home-title").textContent = list.tytul;
    $("home-sub").textContent = list.podtytul || "";
    $("home-grid").innerHTML = list.protokoly.map(function (p, i) {
      var cover = p.okladka
        ? '<img src="' + esc(src(p.id, p.okladka)) + '" alt="" loading="lazy">'
        : '<span class="tile__placeholder">' + esc(p.nazwa.charAt(0)) + "</span>";
      var inner =
        '<span class="tile__cover">' + cover + "</span>" +
        '<span class="tile__body">' +
          '<span class="tile__num">' + String(i + 1).padStart(2, "0") + "</span>" +
          '<span class="tile__name">' + fmt(p.nazwa) + "</span>" +
          '<span class="tile__desc">' + fmt(p.opis || "") + "</span>" +
        "</span>";
      return "<li>" + (p.wkrotce
        ? '<div class="tile is-soon" aria-disabled="true">' + inner + "</div>"
        : '<a class="tile" href="#/' + esc(p.id) + '/1">' + inner + "</a>") + "</li>";
    }).join("");
    $("home").hidden = false;
    $("protocol").hidden = true;
    document.title = plain(list.tytul);
  }

  // ---------- wideo ----------
  function videoHtml(n) {
    var v = (n && n.wideo) || "";
    var poster = n && n.kadr ? esc(src(pid, n.kadr)) : "";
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
      return '<video controls playsinline preload="metadata" poster="' + poster + '" src="' + esc(src(pid, v)) + '"></video>';
    }
    return '<img class="zoomable" src="' + poster + '" alt="Kadr z nagrania" loading="lazy">' +
      '<span class="video__note">Kadr z nagrania</span>';
  }

  // ---------- widoki sekcji ----------
  function viewObraz(s) {
    var o = s.obraz || {};
    // Stałe wymiary grafik: zdjęcia 660×1200 px, USG 1600×1000 px (16:10)
    return '<div class="obraz">' +
      '<div class="obraz__stage">' +
        '<div class="obraz__photos"><img class="zoomable" src="' + esc(src(pid, o.zdjecia)) +
          '" alt="Ustawienie głowicy i prowadzący" loading="lazy"></div>' +
        '<figure class="obraz__usg">' +
          (o.os ? "<figcaption>" + fmt(o.os) + "</figcaption>" : "") +
          '<img class="zoomable" src="' + esc(src(pid, o.usg)) + '" alt="Obraz USG: ' + esc(plain(s.tytul)) + '">' +
        "</figure>" +
      "</div>" +
      '<div class="card legend"><div class="card__body">' + paras(o.legenda) + "</div></div>" +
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

  // ---------- protokół ----------
  function base() { return "#/" + pid + "/"; }

  function buildMenu() {
    $("app-title").textContent = data.tytul;
    $("menu-list").innerHTML = data.sekcje.map(function (s) {
      return '<li><a href="' + base() + s.id + '" data-id="' + s.id + '"' +
        (s.wkrotce ? ' class="is-soon"' : "") + ">" + s.id + ". " + fmt(s.tytul) + "</a></li>";
    }).join("");
  }

  function setMenuOpen(open) {
    $("menu").classList.toggle("is-open", open);
    $("menu-toggle").setAttribute("aria-expanded", String(open));
  }

  function renderProtocol(sectionId, tab) {
    var idx = data.sekcje.findIndex(function (s) { return s.id === sectionId; });
    if (idx < 0) idx = 0;
    var s = data.sekcje[idx];

    $("home").hidden = true;
    $("protocol").hidden = false;

    // menu
    Array.prototype.forEach.call(document.querySelectorAll(".menu__list a"), function (a) {
      if (+a.dataset.id === s.id) a.setAttribute("aria-current", "page");
      else a.removeAttribute("aria-current");
    });
    $("menu-current").textContent = s.id + " / " + data.sekcje.length;
    setMenuOpen(false);

    // zakładki
    var tO = $("tab-obraz"), tN = $("tab-nagranie");
    tO.href = base() + s.id;
    tN.href = base() + s.id + "/nagranie";
    tO.hidden = tN.hidden = !!s.wkrotce;
    tO.setAttribute("aria-selected", String(tab === "obraz"));
    tN.setAttribute("aria-selected", String(tab === "nagranie"));

    // treść
    $("view").innerHTML = s.wkrotce ? viewSoon(s) : tab === "nagranie" ? viewNagranie(s) : viewObraz(s);

    // poprzednia / następna (ta sama zakładka)
    var suffix = tab === "nagranie" ? "/nagranie" : "";
    var prev = data.sekcje[idx - 1], next = data.sekcje[idx + 1];
    $("prev").href = prev ? base() + prev.id + suffix : "#";
    $("prev").setAttribute("aria-disabled", String(!prev));
    $("prev").title = prev ? prev.id + ". " + plain(prev.tytul) : "";
    $("next").href = next ? base() + next.id + suffix : "#";
    $("next").setAttribute("aria-disabled", String(!next));
    $("next").title = next ? next.id + ". " + plain(next.tytul) : "";
    $("pager-pos").textContent = s.id + " / " + data.sekcje.length;

    document.title = s.id + ". " + plain(s.tytul) + " – " + plain(data.tytul);
  }

  // ---------- router ----------
  function route() {
    $("lightbox").hidden = true;
    var h = location.hash.replace(/^#\/?/, "");

    // stare adresy (#/1, #/1/nagranie) -> #/bark/...
    if (/^\d+(\/|$)/.test(h)) { location.replace("#/bark/" + h); return; }

    var m = h.match(/^([\w-]+)(?:\/(\d+))?(?:\/(obraz|nagranie))?/);
    var p = m && findProt(m[1]);
    if (!p || p.wkrotce) {
      if (h) { location.replace("#/"); return; }
      renderHome();
      window.scrollTo(0, 0);
      return;
    }
    var sectionId = m[2] ? +m[2] : 1;
    var tab = m[3] || "obraz";

    var ready = cache[p.id] ? Promise.resolve(cache[p.id]) : getJSON(src(p.id, "data.json"));
    ready.then(function (json) {
      cache[p.id] = json;
      if (pid !== p.id) { pid = p.id; data = json; buildMenu(); }
      renderProtocol(sectionId, tab);
      window.scrollTo(0, 0);
    }).catch(showError);
  }

  function showError(err) {
    $("home").hidden = false;
    $("protocol").hidden = true;
    $("home-grid").innerHTML = '<li class="home__error"><strong>Nie udało się wczytać danych</strong>' +
      "Otwórz stronę przez serwer (GitHub Pages albo <code>python -m http.server</code>), " +
      "a nie przez dwuklik na pliku. (" + esc(err.message) + ")</li>";
  }

  // ---------- lightbox + klawiatura ----------
  function initEvents() {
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
    $("menu-toggle").addEventListener("click", function () {
      setMenuOpen(!$("menu").classList.contains("is-open"));
    });

    document.addEventListener("keydown", function (e) {
      var inField = e.target && e.target.closest && e.target.closest("input,textarea,select,[contenteditable]");
      if (inField || e.ctrlKey || e.metaKey || e.altKey || !list) return;
      var onHome = !$("home").hidden;

      if (e.key === "Escape") {
        if (!lb.hidden) { lb.hidden = true; return; }
        if ($("menu").classList.contains("is-open")) { setMenuOpen(false); return; }
        if (!onHome) location.hash = "#/";
        return;
      }
      if (!lb.hidden) return;
      var k = e.key.toLowerCase();

      if (onHome) {
        var p = /^[1-9]$/.test(k) && list.protokoly[+k - 1];
        if (p && !p.wkrotce) location.hash = "#/" + p.id + "/1";
        return;
      }
      if (/^[1-9]$/.test(k) && data && data.sekcje.some(function (s) { return s.id === +k; })) {
        location.hash = base() + k + ($("tab-nagranie").getAttribute("aria-selected") === "true" ? "/nagranie" : "");
      }
      // ← → : zakładki Obraz / Nagranie
      if (e.key === "ArrowLeft" && !$("tab-obraz").hidden) { e.preventDefault(); location.hash = $("tab-obraz").hash; }
      if (e.key === "ArrowRight" && !$("tab-nagranie").hidden) { e.preventDefault(); location.hash = $("tab-nagranie").hash; }
      // ↑ ↓ : poprzednia / następna sekcja
      if (e.key === "ArrowUp" && $("prev").getAttribute("aria-disabled") === "false") { e.preventDefault(); location.hash = $("prev").hash; }
      if (e.key === "ArrowDown" && $("next").getAttribute("aria-disabled") === "false") { e.preventDefault(); location.hash = $("next").hash; }
    });
  }

  // ---------- start ----------
  initEvents();
  getJSON("protokoly.json")
    .then(function (json) {
      list = json;
      window.addEventListener("hashchange", route);
      route();
    })
    .catch(showError);
})();
