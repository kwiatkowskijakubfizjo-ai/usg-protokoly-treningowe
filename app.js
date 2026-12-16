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
  var prevHash = null, nextHash = null;   // sąsiednie sekcje (strzałki ↑ ↓)
  var labelsOn = true;                    // czy opisy na obrazie są widoczne
  try { labelsOn = localStorage.getItem("usg-opisy") !== "0"; } catch (e) {}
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
        : '<a class="tile" href="#/' + esc(p.id) + '">' + inner + "</a>") + "</li>";
    }).join("");
    $("home").hidden = false;
    $("protocol").hidden = true;
    document.title = plain(list.tytul);
  }

  // ---------- wideo ----------
  // "1:05" / "0:31" / "95" -> sekundy (0, gdy puste)
  function secs(x) {
    if (x == null || x === "") return 0;
    var parts = String(x).split(":").map(Number);
    if (parts.some(isNaN)) return 0;
    return parts.reduce(function (acc, v) { return acc * 60 + v; }, 0);
  }

  function videoHtml(n) {
    var v = (n && n.wideo) || "";
    var poster = n && n.kadr ? esc(src(pid, n.kadr)) : "";
    var yt = v.match(/(?:youtube\.com\/(?:watch\?v=|embed\/|shorts\/)|youtu\.be\/)([\w-]{11})/);
    if (yt) {
      var q = "?rel=0&playsinline=1";
      var t0 = secs(n.od), t1 = secs(n["do"]);
      if (t0) q += "&start=" + t0;
      if (t1) q += "&end=" + t1;
      return '<iframe src="https://www.youtube-nocookie.com/embed/' + yt[1] + q +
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
  // Opisy na obrazie USG to osobna warstwa: przyciski ustawione w % współrzędnych grafiki 2000×1000.
  var STAR = '<svg viewBox="-10 -10 20 20" aria-hidden="true"><path d="M0-8V8M-6.9-4L6.9 4M-6.9 4L6.9-4" ' +
    'fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round"/></svg>';

  // Legenda symboli we wprowadzeniu: 'legenda_symboli' = lista {symbol: gwiazdka | grot | grot-pusty, nazwa, opis}
  var SYM = {
    "gwiazdka": STAR,
    "grot": '<svg viewBox="-10 -10 20 20" aria-hidden="true"><path d="M-6 6L7 0L-6 -6Z" fill="currentColor"/></svg>',
    "grot-pusty": '<svg viewBox="-10 -10 20 20" aria-hidden="true"><path d="M-6 6L7 0L-6 -6Z" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round"/></svg>'
  };
  function legendaHtml(s) {
    var l = s.legenda_symboli; if (!l || !l.length) return "";
    return '<ul class="symleg">' + l.map(function (x) {
      return '<li><span class="symleg__ico">' + (SYM[x.symbol] || "") + '</span><span><b>' + fmt(x.nazwa) + "</b>" + (x.opis ? "<br>" + fmt(x.opis) : "") + "</span></li>";
    }).join("") + "</ul>";
  }

  function labelsHtml(list) {
    return (list || []).map(function (l) {
      var star = l.t === "*";
      var cls = "lab" + (star ? " lab--ast lab--" + (l.kolor || "bialy") : "");
      if (l.x > 84) cls += " lab--r"; else if (l.x < 43) cls += " lab--l";   // podpowiedź nie wychodzi poza panel USG
      if (l.y > 72) cls += " lab--up";
      var name = l.opis ? (star ? "" : l.t + " – ") + l.opis : (star ? "gwiazdka" : l.t);
      return '<button type="button" class="' + cls + '" style="left:' + l.x + "%;top:" + l.y + "%" + (l.rozm ? ";--z:" + l.rozm : "") + '" aria-label="' + esc(name) + '">' +
        (star ? STAR : '<span class="lab__t">' + esc(l.t) + "</span>") +
        (l.opis ? '<span class="lab__tip" aria-hidden="true">' + esc(l.opis) + "</span>" : "") +
        "</button>";
    }).join("");
  }

  // zestawy obrazów: pierwszy = pola „grafika/etykiety/legenda”, kolejne w „zestawy”
  var zIdx = 0, zSec = null, kIdx = 0;
  // kierunek obrazowania: pierwszy kierunek = pola samej sekcji „obraz”, kolejne w „kierunki”
  function kierunekObj(o, k) { return (k > 0 && o.kierunki && o.kierunki[k]) ? o.kierunki[k] : o; }
  function kierunkiHtml(o) {
    var ks = o.kierunki; if (!ks || ks.length < 2) return "";
    return '<section class="card obraz__kier"><div class="card__head"><span class="card__label">Kierunek obrazowania</span></div>' +
      '<div class="obraz__kierbody"><div class="seg" role="group" aria-label="Kierunek obrazowania (K)">' +
      ks.map(function (x, i) { return '<button type="button" class="seg__btn" data-k="' + i + '" aria-pressed="' + (i === kIdx) + '">' + fmt(x.nazwa) + "</button>"; }).join("") +
      "</div></div></section>";
  }
  // „Oś”: przycisk z podpowiedzią w żółtym pasku USG ("os" może być tekstem albo listą linii; brak = „W przygotowaniu”)
  function osHtml(s) {
    var os = s.obraz && s.obraz.os;
    return '<div class="hint hint--os"><button class="hint__btn" type="button" aria-haspopup="true"><svg class="hint__ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M3.5 12H20.5M7 8.5L3.5 12L7 15.5M17 8.5L20.5 12L17 15.5"/></svg><span class="btxt">Oś</span></button>' +
      '<div class="hint__pop hint__pop--text hint__pop--short">' + (os ? "<p>" + [].concat(os).map(fmt).join("<br>") + "</p>" : TODO) + "</div></div>";
  }
  // ten sam przełącznik w żółtym pasku USG – pokazywany zamiast karty na niskich oknach (CSS)
  function kierunkiHeadHtml(o) {
    var ks = o.kierunki; if (!ks || ks.length < 2) return "";
    return '<div class="seg seg--head" role="group" aria-label="Kierunek obrazowania (K)">' +
      ks.map(function (x, i) { return '<button type="button" class="seg__btn" data-k="' + i + '" aria-pressed="' + (i === kIdx) + '">' + fmt(x.nazwa) + "</button>"; }).join("") + "</div>";
  }
  // pełny ekran widoku Obraz (bez menu i paska przycisków)
  function setZoom(on) {
    var ob = document.querySelector(".obraz"); if (!ob) return;
    ob.classList.toggle("is-zoom", !!on);
    document.documentElement.classList.toggle("zoom-open", !!on);
    unpin();
  }
  function zoomOn() { return !!document.querySelector(".obraz.is-zoom"); }
  function setKierunek(i) {
    var s = data && data.sekcje.find(function (x) { return x.id === zSec; });
    var ob = document.querySelector(".obraz");
    if (!s || !ob || !s.obraz || !s.obraz.kierunki || s.obraz.kierunki.length < 2) return;
    var n = s.obraz.kierunki.length;
    i = ((i % n) + n) % n; if (i === kIdx) return;
    kIdx = i; zIdx = 0;
    var wasZoom = ob.classList.contains("is-zoom");
    var tmp = document.createElement("div"); tmp.innerHTML = viewObraz(s);
    ob.parentNode.replaceChild(tmp.firstChild, ob);
    if (wasZoom) setZoom(true);
  }
  function zestawy(o) {
    var zs = [{ grafika: o.grafika, etykiety: o.etykiety, legenda: o.legenda }].concat(o.zestawy || []);
    // legenda sekcji zostaje w pasku legendy na każdej pozycji suwaka (chyba że zestaw ma własną)
    zs = zs.map(function (z) { return (z.legenda && z.legenda.length) ? z : { grafika: z.grafika, etykiety: z.etykiety, legenda: o.legenda }; });
    return zs;
  }
  // suwak pod zdjęciem przyłożenia głowicy: imituje przesuwanie głowicy (każda pozycja = zestaw zdjęć)
  function zestawHtml(n, cur) {
    if (n < 2) return "";
    var ticks = "";
    // przy wielu pozycjach (> 15) tylko kropka na początku i na końcu, po drodze płaska linia
    for (var i = 0; i < n; i++) if (n <= 15 || i === 0 || i === n - 1) ticks += '<span class="zslide__tick" style="left:calc(11px + (100% - 22px) * ' + (i / (n - 1)) + ')"></span>';
    return '<div class="zslide"><div class="zslide__track">' + ticks +
      '<input type="range" class="zslide__input" min="0" max="' + (n - 1) + '" step="1" value="' + cur +
      '" aria-label="Pozycja głowicy (Z)" title="Przesuń, aby zmienić pozycję głowicy (Z)"></div>' +
      '<div class="zslide__lbl">Pozycja głowicy <b class="zslide__n">' + (cur + 1) + " / " + n + "</b></div></div>";
  }
  function viewObraz(s) {
    var o0 = s.obraz || {};
    if (zSec !== s.id) { zSec = s.id; zIdx = 0; kIdx = 0; }
    if (!o0.kierunki || kIdx >= o0.kierunki.length) kIdx = 0;
    var zs = zestawy(kierunekObj(o0, kIdx));
    if (zIdx >= zs.length) zIdx = 0;
    var o = zs[zIdx], sw = zestawHtml(zs.length, zIdx);
    // wczytaj z wyprzedzeniem pozostałe zestawy, żeby przesuwanie było płynne
    zs.forEach(function (z) { if (z.grafika) { var p = new Image(); p.src = src(pid, z.grafika); } });
    (o0.kierunki || []).forEach(function (kd) { if (kd.grafika) { var p = new Image(); p.src = src(pid, kd.grafika); } });
    // sekcja z samym nagraniem: w zakładce Obraz informacja zamiast pustej grafiki
    if (!o.grafika) return '<div class="card soon"><strong>' + s.id + ". " + fmt(s.tytul) +
      '</strong>Obraz do tej sekcji jest jeszcze w przygotowaniu. Nagranie znajdziesz w zakładce <a href="' + base() + s.id + '/nagranie">Nagranie</a>.</div>';
    var img = esc(src(pid, o.grafika));
    fhWarm();
    // Jedna grafika 2000×1000 px, pokazana w dwóch panelach: lewe 550 px (przyłożenie głowicy)
    // i prawe 1450 px (USG). Warstwa opisów ma rozmiar całej grafiki, więc współrzędne zostają w % całości.
    return '<div class="obraz' + (labelsOn ? "" : " labels-off") + (o0.kierunki && o0.kierunki.length > 1 ? " has-kier" : "") + '">' +
      '<figure class="obraz__stage">' +
        '<div class="obraz__left">' +
        '<section class="card obraz__part obraz__part--foto" data-fh="' + esc(fhKey(s, kIdx)) + '"' +
          (fhCache[fhKey(s, kIdx)] ? ' style="--foto-h:' + fhCache[fhKey(s, kIdx)] + '"' : "") + ">" +
          '<div class="card__head"><span class="card__label">Przyłożenie głowicy</span></div>' +
          '<div class="obraz__frame obraz__frame--foto"><div class="obraz__full">' +
            '<img class="zoomable" src="' + img + '" alt="Przyłożenie głowicy: ' + esc(plain(s.tytul)) + '">' +
          "</div></div>" +
          sw +
        "</section>" + kierunkiHtml(o0) +
        "</div>" +
        '<section class="card obraz__part obraz__part--usg">' +
          '<div class="card__head"><span class="card__label">USG</span>' + osHtml(s) + kierunkiHeadHtml(o0) +
            '<button type="button" class="obraz__close" aria-label="Zamknij pełny ekran (Esc)" title="Zamknij pełny ekran (Esc / Backspace)">×</button></div>' +
          '<div class="obraz__frame obraz__frame--usg"><div class="obraz__full">' +
            '<img class="zoomable" src="' + img + '" alt="Obraz USG: ' + esc(plain(s.tytul)) + '">' +
            '<div class="labels">' + labelsHtml(o.etykiety) + "</div>" +
          "</div></div>" +
        "</section>" +
      "</figure>" +
      '<div class="card legend"><div class="card__body">' + paras(o.legenda) + "</div></div>" +
      "</div>";
  }

  function setZestaw(i) {
    var s = data && data.sekcje.find(function (x) { return x.id === zSec; });
    if (!s || !document.querySelector(".obraz")) return;
    var n = zestawy(kierunekObj(s.obraz || {}, kIdx)).length;
    zIdx = ((i % n) + n) % n;
    // podmiana na miejscu (bez przebudowy widoku), żeby nie przerwać przeciągania suwaka
    var o = zestawy(kierunekObj(s.obraz || {}, kIdx))[zIdx], url = src(pid, o.grafika);
    Array.prototype.forEach.call(document.querySelectorAll(".obraz__part img"), function (im) { im.src = url; });
    var lab = document.querySelector(".obraz .labels"); if (lab) lab.innerHTML = labelsHtml(o.etykiety);
    var leg = document.querySelector(".obraz .legend .card__body"); if (leg) leg.innerHTML = paras(o.legenda);
    var r = document.querySelector(".zslide__input"); if (r && +r.value !== zIdx) r.value = zIdx;
    var nEl = document.querySelector(".zslide__n"); if (nEl) nEl.textContent = (zIdx + 1) + " / " + n;
  }

  // wysokość widocznego zdjęcia w karcie „Przyłożenie głowicy”: ostatni niepusty (nieczarny) wiersz lewych 550 px grafiki.
  // Wynik jest pamiętany dla każdej sekcji i kierunku (także między wizytami), a przy pierwszym widoku Obraz
  // liczony z wyprzedzeniem dla wszystkich sekcji – dzięki temu karta i suwak nie podskakują przy zmianie sekcji.
  var fhCache = {};
  try { fhCache = JSON.parse(localStorage.getItem("usg-foto-h") || "{}") || {}; } catch (e) {}
  function fhKey(s, k) { return pid + "|" + s.id + "|" + (k || 0) + "|" + (kierunekObj(s.obraz || {}, k || 0).grafika || ""); }  // pierwsza grafika w kluczu: nowe klatki = nowy pomiar
  function fhMeasure(im) {
    var W = 55, H = 500, c = document.createElement("canvas"); c.width = W; c.height = H;
    var x = c.getContext("2d"); x.drawImage(im, 0, 0, im.naturalWidth * .275, im.naturalHeight, 0, 0, W, H);
    var d = x.getImageData(0, 0, W, H).data, last = H - 1;
    for (var y = H - 1; y >= 0; y--) { var hit = false; for (var k = 5; k < W - 5; k++) { var j = (y * W + k) * 4; if (d[j] + d[j + 1] + d[j + 2] > 60) { hit = true; break; } } if (hit) { last = y; break; } }
    return ((last + 1) / H).toFixed(3);
  }
  function fhStore(key, v) {
    if (fhCache[key] === v) return;
    fhCache[key] = v;
    try { localStorage.setItem("usg-foto-h", JSON.stringify(fhCache)); } catch (e) {}
  }
  var fhWarmed = {};
  function fhWarm() {
    if (!data || fhWarmed[pid]) return;
    fhWarmed[pid] = true;
    data.sekcje.forEach(function (s) {
      var o0 = s.obraz; if (!o0) return;
      var ks = (o0.kierunki && o0.kierunki.length > 1) ? o0.kierunki : [null];
      ks.forEach(function (kd, k) {
        var g = kierunekObj(o0, k).grafika, key = fhKey(s, k);
        if (!g || fhCache[key]) return;
        var im = new Image();
        im.onload = function () { try { fhStore(key, fhMeasure(im)); } catch (e) {} };
        im.src = src(pid, g);
      });
    });
  }
  document.addEventListener("load", function (e) {
    var im = e.target;
    if (!im.closest || !im.closest(".obraz__frame--foto") || !im.naturalWidth) return;
    try {
      var v = fhMeasure(im), ob = im.closest(".obraz__part--foto");
      if (ob) { ob.style.setProperty("--foto-h", v); if (ob.dataset.fh) fhStore(ob.dataset.fh, v); }
    } catch (err) {}
  }, true);

  // pokaż / ukryj warstwę opisów (pamiętane w przeglądarce)
  function setLabels(on) {
    labelsOn = on;
    try { localStorage.setItem("usg-opisy", on ? "1" : "0"); } catch (e) {}
    $("toggle-labels").setAttribute("aria-pressed", String(on));
    var ob = document.querySelector(".obraz");
    if (ob) ob.classList.toggle("labels-off", !on);
    unpin();
  }
  function closeInfo() {
    Array.prototype.forEach.call(document.querySelectorAll(".hint--info.is-open"), function (h) { h.classList.remove("is-open"); });
  }
  function unpin() {
    Array.prototype.forEach.call(document.querySelectorAll(".lab.is-pinned"), function (b) { b.classList.remove("is-pinned"); });
  }

  // PW pacjenta i Badanie są przyciskami w górnym pasku (tekst po najechaniu) – całe pole zajmuje nagranie
  function viewNagranie(s) {
    return '<div class="nagranie">' +
      '<section class="card nagranie__video">' +
        '<div class="card__head"><span class="card__label">Fragment nagrania z YT prezentujący zagadnienie</span></div>' +
        '<div class="video">' + videoHtml(s.nagranie) + "</div>" +
      "</section>" +
      "</div>";
  }

  // poziom opanowania każdej sekcji (zapamiętany w przeglądarce, osobno dla każdego protokołu)
  var LEVELS = ["Słabo", "Średnio", "Dobrze", "Bardzo dobrze"];
  function getLevels() {
    try { return JSON.parse(localStorage.getItem("usg-poziom-" + pid)) || {}; } catch (e) { return {}; }
  }
  function setLevel(id, lvl, keep) {
    var all = getLevels();
    if (lvl === null || (!keep && all[id] === lvl)) delete all[id]; else all[id] = lvl;   // ponowne kliknięcie czyści wybór
    try { localStorage.setItem("usg-poziom-" + pid, JSON.stringify(all)); } catch (e) {}
    return all[id];
  }
  function getNotes() {
    try { return JSON.parse(localStorage.getItem("usg-notatki-" + pid)) || {}; } catch (e) { return {}; }
  }
  function setNote(id, text) {
    var all = getNotes();
    if (text) all[id] = text; else delete all[id];
    try { localStorage.setItem("usg-notatki-" + pid, JSON.stringify(all)); } catch (e) {}
  }

  // sekcja 0: wprowadzenie (tekst z "tresc" + spis treści: sekcja | poziom opanowania | notatka)
  // Wprowadzenie → zakładka „Spis treści”: lista sekcji
  function viewToc(s) {
    var items = data.sekcje.filter(function (x) { return x.id !== s.id; }).map(function (x) {
      return '<li' + (x.wkrotce ? ' class="is-soon"' : "") + '><a href="' + base() + x.id + '"><span class="toc__nr">' + x.id + ".</span>" + fmt(x.tytul) + "</a></li>";
    }).join("");
    return '<section class="card intro">' +
      '<div class="card__head"><span class="card__label">Spis treści</span></div>' +
      '<div class="card__body">' + paras(s.tresc) + '<ol class="toclist">' + items + "</ol></div></section>";
  }

  function sliderHtml(id, v) {
    var has = typeof v === "number";
    return '<div class="lvs' + (has ? " lvs--" + v : "") + '" role="slider" tabindex="0" data-sec="' + id + '" aria-label="Poziom zaawansowania – sekcja ' + id +
      '" aria-valuemin="0" aria-valuemax="3"' + (has ? ' aria-valuenow="' + v + '" aria-valuetext="' + LEVELS[v] + '"' : ' aria-valuetext="nie wybrano"') + '>' +
      '<div class="lvs__track"><div class="lvs__fill" style="width:' + (has ? v / 3 * 100 : 0) + '%"></div>' +
      LEVELS.map(function (name, i) { return '<span class="lvs__dot' + (has && i <= v ? " is-on" : "") + '" style="left:' + (i / 3 * 100) + '%" title="' + name + '"></span>'; }).join("") +
      '</div><span class="lvs__name">' + (has ? LEVELS[v] : "—") + "</span></div>";
  }
  function updateSlider(el, v) {
    var has = typeof v === "number";
    el.className = "lvs" + (has ? " lvs--" + v : "");
    el.querySelector(".lvs__fill").style.width = (has ? v / 3 * 100 : 0) + "%";
    Array.prototype.forEach.call(el.querySelectorAll(".lvs__dot"), function (d, i) { d.classList.toggle("is-on", has && i <= v); });
    el.querySelector(".lvs__name").textContent = has ? LEVELS[v] : "—";
    el.setAttribute("aria-valuetext", has ? LEVELS[v] : "nie wybrano");
    if (has) el.setAttribute("aria-valuenow", v); else el.removeAttribute("aria-valuenow");
  }
  function sliderAt(el, clientX) {
    var r = el.querySelector(".lvs__track").getBoundingClientRect();
    return Math.max(0, Math.min(3, Math.round((clientX - r.left) / r.width * 3)));
  }

  // Wprowadzenie → zakładka „Postęp”: sekcja | poziom opanowania | notatka
  function viewIntro(s) {
    var lv = getLevels(), notes = getNotes();
    var rows = data.sekcje.filter(function (x) { return x.id !== s.id; }).map(function (x) {
      // suwak: 4 punkty = 4 poziomy; brak wyboru = szary
      var cells = '<td class="toc__lv">' + (x.wkrotce ? "" : sliderHtml(x.id, lv[x.id])) + "</td>";
      return '<tr' + (x.wkrotce ? ' class="is-soon"' : "") + '>' +
        '<td class="toc__name"><a href="' + base() + x.id + '"><span class="toc__nr">' + x.id + ".</span>" + fmt(x.tytul) + "</a></td>" +
        cells +
        '<td class="toc__note">' + (x.wkrotce && !notes[x.id] ? "" :
          '<button type="button" class="note' + (notes[x.id] ? " has-note" : " is-empty") + '" data-sec="' + x.id + '" aria-label="Notatka do sekcji ' + x.id + '">' +
          (notes[x.id] ? "Pokaż" : "Dodaj notatkę…") + "</button>") + "</td></tr>";
    }).join("");
    return '<section class="card intro">' +
      '<div class="card__head"><span class="card__label">Postęp</span></div>' +
      '<div class="card__body">' +
        '<table class="toc"><thead><tr><th class="toc__name">Sekcja</th>' +
          '<th class="toc__lv">Poziom zaawansowania</th>' +
          '<th class="toc__note">Notatka</th></tr></thead><tbody>' + rows + "</tbody></table>" +
      "</div></section>";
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

  var tabHtml = null;
  var ICO_TOC = '<svg class="hint__ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6.5H20M9 12H20M9 17.5H20"/><path d="M4.5 6.5H5M4.5 12H5M4.5 17.5H5"/></svg>';
  var ICO_POSTEP = '<svg class="hint__ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20H20"/><path d="M7 16V12M12 16V8M17 16V4.5"/></svg>';
  function renderProtocol(sectionId, tab) {
    var idx = sectionId === null ? 0 : data.sekcje.findIndex(function (s) { return s.id === sectionId; });
    if (idx < 0) idx = 0;
    var s = data.sekcje[idx];

    $("home").hidden = true;
    $("protocol").hidden = false;

    // menu
    // menu: kliknięcie innej sekcji zostawia tę samą zakładkę (Obraz / Nagranie)
    Array.prototype.forEach.call(document.querySelectorAll(".menu__list a"), function (a) {
      a.setAttribute("href", base() + a.dataset.id + (tab === "nagranie" ? "/nagranie" : ""));
      if (+a.dataset.id === s.id) { a.setAttribute("aria-current", "page"); a.scrollIntoView({ block: "nearest" }); }
      else a.removeAttribute("aria-current");
    });
    $("menu-current").textContent = s.id + " / " + data.sekcje[data.sekcje.length - 1].id;
    setMenuOpen(false);

    // zakładki
    var tO = $("tab-obraz"), tN = $("tab-nagranie");
    tO.href = base() + s.id;
    tN.href = base() + s.id + "/nagranie";
    var bare = !!s.wstep;   // wprowadzenie: bez przycisków sekcji; pozostałe sekcje (też „w przygotowaniu”) mają pełny pasek
    var TODO = '<p class="hint__todo">W przygotowaniu</p>';
    // we wprowadzeniu zakładki to „Spis treści” i „Postęp”
    if (!tabHtml) tabHtml = [tO.innerHTML, tN.innerHTML];
    if (s.wstep) {
      tO.innerHTML = ICO_TOC + "Spis treści";
      tN.innerHTML = ICO_POSTEP + "Postęp";
      tN.href = base() + s.id + "/postep";
      tO.title = "Skrót: ←"; tN.title = "Skrót: →";
    } else {
      tO.innerHTML = tabHtml[0]; tN.innerHTML = tabHtml[1];
    }
    if (s.wstep && tab === "nagranie") tab = "obraz";
    tO.hidden = tN.hidden = false;
    $("toggle-labels").hidden = bare;
    $("toggle-labels").setAttribute("aria-pressed", String(labelsOn));
    $("hint-pw").hidden = bare;
    $("hint-badanie").hidden = bare;
    // Legenda symboli: tylko we wprowadzeniu
    $("hint-leg").hidden = !bare;
    $("hint-leg-text").innerHTML = legendaHtml(s) || TODO;
    $("hint-pw-text").innerHTML =
      (s.pozycja_obraz ? '<div class="hint__fig"><img class="hint__img" src="' + esc(src(pid, s.pozycja_obraz)) +
        '" alt="Schemat pozycji wyjściowej pacjenta"></div>' : "") +
      (s.pozycja ? "<p>" + fmt(s.pozycja) + "</p>" : "") || TODO;
    $("hint-badanie-text").innerHTML = (s.badanie && s.badanie.length) ? paras(s.badanie) : TODO;
    // Notatka: przycisk w pasku przycisków otwiera okno notatki do tej sekcji
    var bn = $("btn-note");
    bn.hidden = bare;
    bn.dataset.sec = s.id;
    bn.classList.toggle("has-note", !!getNotes()[s.id]);
    closeInfo();
    tO.setAttribute("aria-selected", String(tab === "obraz"));
    tN.setAttribute("aria-selected", String(tab === "nagranie" || (s.wstep && tab === "postep")));

    // treść
    $("view").innerHTML = s.wstep ? (tab === "postep" ? viewIntro(s) : viewToc(s)) :
      tab === "nagranie" ? (s.nagranie ? viewNagranie(s) : viewSoon(s)) :
      s.wkrotce ? viewSoon(s) : viewObraz(s);

    // poprzednia / następna (ta sama zakładka)
    var suffix = tab === "nagranie" ? "/nagranie" : "";
    var prev = data.sekcje[idx - 1], next = data.sekcje[idx + 1];
    prevHash = prev ? base() + prev.id + suffix : null;
    nextHash = next ? base() + next.id + suffix : null;

    document.title = s.id + ". " + plain(s.tytul) + " – " + plain(data.tytul);
  }

  // ---------- router ----------
  function route() {
    $("lightbox").hidden = true;
    $("lightbox-frame").innerHTML = "";
    document.documentElement.classList.remove("zoom-open");
    var h = location.hash.replace(/^#\/?/, "");

    // stare adresy (#/1, #/1/nagranie) -> #/bark/...
    if (/^\d+(\/|$)/.test(h)) { location.replace("#/bark/" + h); return; }

    var m = h.match(/^([\w-]+)(?:\/(\d+))?(?:\/(obraz|nagranie|postep))?/);
    var p = m && findProt(m[1]);
    if (!p || p.wkrotce) {
      if (h) { location.replace("#/"); return; }
      renderHome();
      window.scrollTo(0, 0);
      return;
    }
    var sectionId = m[2] ? +m[2] : null;   // bez numeru: pierwsza sekcja (wprowadzenie)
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
    var lb = $("lightbox"), img = lb.querySelector("img"), lbFrame = $("lightbox-frame");
    document.addEventListener("input", function (e) {
      if (e.target.classList && e.target.classList.contains("zslide__input")) setZestaw(+e.target.value);
    });
    // dwuklik w kółko suwaka „Pozycja głowicy” → wraca na pozycję 1
    var zHit = false, zT = 0;
    document.addEventListener("pointerdown", function (e) {
      var r = e.target.classList && e.target.classList.contains("zslide__input") ? e.target : null;
      if (!r) return;
      var b = r.getBoundingClientRect(), max = +r.max || 1;
      var tx = b.left + 11 + (b.width - 22) * (zIdx / max);
      var now = Date.now();
      if (now - zT > 500) zHit = Math.abs(e.clientX - tx) <= 16;   // trafienie w kółko liczymy przy pierwszym kliknięciu
      zT = now;
    });
    document.addEventListener("dblclick", function (e) {
      var r = e.target.classList && e.target.classList.contains("zslide__input") ? e.target : null;
      if (r && zHit) { setZestaw(0); r.value = 0; }
      zT = 0;
    });
    // suwak poziomu: przeciąganie / kliknięcie punktu; kliknięcie wybranego punktu czyści wybór; ← → na klawiaturze
    var drag = null;
    document.addEventListener("pointerdown", function (e) {
      var el = e.target.closest && e.target.closest(".lvs");
      if (!el) return;
      e.preventDefault(); el.focus();
      var v = sliderAt(el, e.clientX), before = getLevels()[el.dataset.sec];
      drag = { el: el, moved: false, start: v, before: before };
      updateSlider(el, setLevel(el.dataset.sec, v, true));
      try { el.setPointerCapture(e.pointerId); } catch (x) {}
    });
    document.addEventListener("pointermove", function (e) {
      if (!drag) return;
      var v = sliderAt(drag.el, e.clientX);
      if (v !== getLevels()[drag.el.dataset.sec]) { drag.moved = true; updateSlider(drag.el, setLevel(drag.el.dataset.sec, v, true)); }
    });
    document.addEventListener("pointerup", function () {
      if (drag && !drag.moved && drag.before === drag.start) updateSlider(drag.el, setLevel(drag.el.dataset.sec, null));
      drag = null;
    });
    document.addEventListener("keydown", function (e) {
      var el = e.target.closest && e.target.closest(".lvs");
      if (!el || !/^(ArrowLeft|ArrowRight|ArrowUp|ArrowDown|Delete|Backspace)$/.test(e.key)) return;
      e.preventDefault(); e.stopImmediatePropagation();
      var cur = getLevels()[el.dataset.sec], v;
      if (e.key === "Delete" || e.key === "Backspace") v = null;
      else v = typeof cur !== "number" ? 0 : Math.max(0, Math.min(3, cur + (/Right|Up/.test(e.key) ? 1 : -1)));
      updateSlider(el, setLevel(el.dataset.sec, v, true));
    }, true);
    document.addEventListener("click", function (e) {
      var t = e.target;
      var lab = t.closest && t.closest(".lab");
      if (lab) {
        // kliknięcie / dotknięcie opisu przypina podpowiedź (na ekranach dotykowych nie ma najechania)
        var was = lab.classList.contains("is-pinned");
        unpin();
        if (!was) lab.classList.add("is-pinned");
        return;
      }
      unpin();
      var zb = t.closest && t.closest(".obraz__close");
      if (zb) { setZoom(false); return; }
      if (t.classList && t.classList.contains("zoomable")) {
        var ob = t.closest(".obraz");
        if (ob && t.closest(".obraz__frame")) {
          // powiększenie: cały widok Obraz (zdjęcie głowicy, suwak, kierunek, USG z opisami) na cały ekran – działa jak na stronie
          setZoom(!ob.classList.contains("is-zoom"));
          return;
        }
        img.src = t.currentSrc || t.src;
        img.alt = t.alt;
        lb.classList.remove("is-frame");
        lb.hidden = false;
      } else if (!lb.hidden && lb.contains(t)) {
        lb.hidden = true;
      }
    });
    $("toggle-labels").addEventListener("click", function () { setLabels(!labelsOn); });
    $("view").addEventListener("click", function (e) {
      var kb = e.target.closest && e.target.closest(".seg__btn");
      if (kb) {
        setKierunek(+kb.getAttribute("data-k"));
      }
    });
    // notatki: kliknięcie pola otwiera większe okno; tekst zapisuje się w trakcie pisania
    var nb = $("notebox"), nbText = $("notebox-text"), nbBtn = null;
    function openNote(btn) {
      nbBtn = btn;
      var sec = data.sekcje.find(function (x) { return String(x.id) === btn.dataset.sec; });
      if (!sec) return;
      $("notebox-title").textContent = "Notatka – " + sec.id + ". " + plain(sec.tytul);
      nbText.value = getNotes()[sec.id] || "";
      nb.hidden = false;
      nbText.focus();
    }
    function closeNote() {
      if (nb.hidden) return;
      nb.hidden = true;
      if (nbBtn) nbBtn.focus();
    }
    nbText.addEventListener("input", function () {
      var v = nbText.value.trim();
      setNote(nbBtn.dataset.sec, v);
      if (nbBtn.classList.contains("note")) {          // pole w spisie treści
        // treści notatki nie pokazujemy w tabeli – tylko „Pokaż”, gdy notatka istnieje
        nbBtn.textContent = v ? "Pokaż" : "Dodaj notatkę…";
        nbBtn.classList.toggle("is-empty", !v);
        nbBtn.classList.toggle("has-note", !!v);
      } else {                                          // przycisk „Notatka” w pasku przycisków
        nbBtn.classList.toggle("has-note", !!v);
      }
    });
    $("notebox-close").addEventListener("click", closeNote);
    nb.addEventListener("click", function (e) { if (e.target === nb) closeNote(); });
    nb.addEventListener("keydown", function (e) { if (e.key === "Escape") { e.stopPropagation(); closeNote(); } });
    $("view").addEventListener("click", function (e) {
      var b = e.target.closest && e.target.closest(".note");
      if (b) openNote(b);
    });
    $("btn-note").addEventListener("click", function (e) { e.stopPropagation(); closeInfo(); openNote(this); });
    // 2× klik w ikonę skrótów: przyciski od „Oś” w prawo zwijają się do samych ikon (zapamiętane)
    var topbar = document.querySelector("#protocol .topbar");
    function setCompact(on) {
      topbar.classList.toggle("is-compact", on);
      try { localStorage.setItem("usg-pasek-ikony", on ? "1" : "0"); } catch (e) {}
    }
    try { if (localStorage.getItem("usg-pasek-ikony") === "1") topbar.classList.add("is-compact"); } catch (e) {}
    topbar.querySelector(".hint__btn--icon").addEventListener("dblclick", function (e) {
      e.preventDefault();
      setCompact(!topbar.classList.contains("is-compact"));
    });
    // PW pacjenta / Badanie: na komputerze po najechaniu, na dotyku po kliknięciu
    Array.prototype.forEach.call(document.querySelectorAll(".hint--info"), function (h) {
      h.querySelector(".hint__btn").addEventListener("click", function (e) {
        e.stopPropagation();
        var open = h.classList.contains("is-open");
        closeInfo();
        if (!open) h.classList.add("is-open");
      });
    });
    document.addEventListener("click", closeInfo);
    // Oś w pasku USG (element powstaje przy każdym renderze – obsługa delegowana)
    document.addEventListener("click", function (e) {
      var b = e.target.closest && e.target.closest(".hint--os .hint__btn");
      document.querySelectorAll(".hint--os.is-open").forEach(function (h) { if (!b || h !== b.parentNode) h.classList.remove("is-open"); });
      if (b) { e.stopPropagation(); b.parentNode.classList.toggle("is-open"); }
    }, true);
    // hover sterowany z JS (CSS :hover potrafi „zostać” po wjechaniu kursora na odtwarzacz w iframe)
    Array.prototype.forEach.call(document.querySelectorAll(".hint--info"), function (h) {
      h.addEventListener("mouseenter", function () { if (window.matchMedia("(hover: hover)").matches) { closeInfo(); h.classList.add("is-open"); } });
      h.addEventListener("mouseleave", function () { h.classList.remove("is-open"); });
    });
    $("menu-toggle").addEventListener("click", function () {
      setMenuOpen(!$("menu").classList.contains("is-open"));
    });

    document.addEventListener("keydown", function (e) {
      var inField = e.target && e.target.closest && e.target.closest("input,textarea,select,[contenteditable]");
      if (inField || e.ctrlKey || e.metaKey || e.altKey || !list) return;
      var onHome = !$("home").hidden;

      // Esc zamyka tylko powiększenie / menu (w trybie pełnoekranowym Safari i tak wychodzi z fullscreen)
      if (e.key === "Escape") {
        if (!lb.hidden) { lb.hidden = true; return; }
        if (zoomOn()) { setZoom(false); return; }
        if ($("menu").classList.contains("is-open")) { setMenuOpen(false); return; }
        return;
      }
      // Backspace: zamknij powiększenie / menu, a potem wróć do listy protokołów
      if (e.key === "Backspace") {
        e.preventDefault();
        if (!lb.hidden) { lb.hidden = true; return; }
        if (zoomOn()) { setZoom(false); return; }
        if ($("menu").classList.contains("is-open")) { setMenuOpen(false); return; }
        if (!onHome) location.hash = "#/";
        return;
      }
      if (!lb.hidden) return;
      var k = e.key.toLowerCase();
      // w pełnym ekranie działają tylko skróty obrazu: O, K, Z i Shift + ← →
      if (zoomOn() && !/^(o|k|z)$/.test(k) && !(e.shiftKey && /^Arrow(Left|Right)$/.test(e.key))) return;

      if (onHome) {
        var p = /^[1-9]$/.test(k) && list.protokoly[+k - 1];
        if (p && !p.wkrotce) location.hash = "#/" + p.id;
        return;
      }
      if (k === "o" && !$("toggle-labels").hidden) { setLabels(!labelsOn); return; }   // O: pokaż / ukryj opisy
      if (k === "k" && !e.ctrlKey && !e.metaKey) { setKierunek(kIdx + 1); return; }                // K: kierunek obrazowania
      if (k === "z") { setZestaw(zIdx + 1); return; }                                     // Z: następny zestaw obrazów
      if ((k === "w" || (k === "tab" && !e.shiftKey)) && data && $("notebox").hidden) {  // W lub Tab: wprowadzenie
        e.preventDefault();
        var intro = data.sekcje.find(function (x) { return x.wstep; });
        if (intro) location.hash = base() + intro.id;
        return;
      }
      if (/^[0-9]$/.test(k) && data && data.sekcje.some(function (s) { return s.id === +k; })) {
        location.hash = base() + k + (/\/nagranie$/.test(location.hash) ? "/nagranie" : "");
      }
      // Shift + ← → : poprzednia / następna pozycja głowicy (punkty suwaka)
      if (e.shiftKey && (e.key === "ArrowLeft" || e.key === "ArrowRight")) {
        var zr = document.querySelector(".zslide__input");
        if (zr) {
          e.preventDefault();
          var zn = +zr.max + 1, zt = zIdx + (e.key === "ArrowRight" ? 1 : -1);
          if (zt >= 0 && zt < zn) setZestaw(zt);
        }
        return;
      }
      // ← → : zakładki Obraz / Nagranie
      if (e.key === "ArrowLeft" && !$("tab-obraz").hidden) { e.preventDefault(); location.hash = $("tab-obraz").hash; }
      if (e.key === "ArrowRight" && !$("tab-nagranie").hidden) { e.preventDefault(); location.hash = $("tab-nagranie").hash; }
      // ↑ ↓ : poprzednia / następna sekcja
      if (e.key === "ArrowUp" && prevHash) { e.preventDefault(); location.hash = prevHash; }
      if (e.key === "ArrowDown" && nextHash) { e.preventDefault(); location.hash = nextHash; }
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
