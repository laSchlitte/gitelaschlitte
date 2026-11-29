/* Page « À vélo » : statistiques et profil calculés depuis le fichier GPX,
   carte Leaflet (OpenStreetMap) chargée uniquement au clic. */
(function () {
    'use strict';

    var zone = document.getElementById('carte-gpx');
    if (!zone) { return; }

    var URL_GPX = zone.getAttribute('data-gpx');
    var LEAFLET_CSS = 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.css';
    var LEAFLET_JS = 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.js';
    var VITESSE_KMH = 16;   // hypothèse pour l'estimation de durée
    var SEUIL_M = 3;        // seuil de lissage du dénivelé cumulé (bruit d'altitude)

    var trace = null;       // { pts: [[lat, lon, ele]], cumul: [m], total: m }
    var promesseTrace = null;

    function fmt(n, d) {
        return n.toLocaleString('fr-FR', { minimumFractionDigits: d, maximumFractionDigits: d });
    }

    function distance(a, b) {
        var R = 6371008.8, rad = Math.PI / 180;
        var p1 = a[0] * rad, p2 = b[0] * rad;
        var dp = p2 - p1, dl = (b[1] - a[1]) * rad;
        var h = Math.sin(dp / 2) * Math.sin(dp / 2) + Math.cos(p1) * Math.cos(p2) * Math.sin(dl / 2) * Math.sin(dl / 2);
        return 2 * R * Math.asin(Math.sqrt(h));
    }

    function chargerTrace() {
        if (promesseTrace) { return promesseTrace; }
        promesseTrace = fetch(URL_GPX)
            .then(function (r) { if (!r.ok) { throw new Error('GPX'); } return r.text(); })
            .then(function (txt) {
                var xml = new DOMParser().parseFromString(txt, 'application/xml');
                var nodes = xml.getElementsByTagName('trkpt');
                var pts = [], cumul = [], total = 0, i;
                for (i = 0; i < nodes.length; i++) {
                    var ele = nodes[i].getElementsByTagName('ele')[0];
                    pts.push([
                        parseFloat(nodes[i].getAttribute('lat')),
                        parseFloat(nodes[i].getAttribute('lon')),
                        ele ? parseFloat(ele.textContent) : NaN
                    ]);
                    if (i > 0) { total += distance(pts[i - 1], pts[i]); }
                    cumul.push(total);
                }
                if (pts.length < 2) { throw new Error('GPX vide'); }
                trace = { pts: pts, cumul: cumul, total: total };
                return trace;
            });
        return promesseTrace;
    }

    function denivele(pts) {
        var ref = pts[0][2], plus = 0, moins = 0, i, e;
        for (i = 1; i < pts.length; i++) {
            e = pts[i][2];
            if (e - ref >= SEUIL_M) { plus += e - ref; ref = e; }
            else if (ref - e >= SEUIL_M) { moins += ref - e; ref = e; }
        }
        return { plus: plus, moins: moins };
    }

    function remplir(t) {
        var d = denivele(t.pts);
        var net = t.pts[t.pts.length - 1][2] - t.pts[0][2];
        var minutes = Math.round((t.total / 1000) / VITESSE_KMH * 60 / 5) * 5;
        var maj = function (nom, texte) {
            var el = document.querySelector('[data-stat="' + nom + '"]');
            if (el) { el.textContent = texte; }
        };
        maj('distance', fmt(t.total / 1000, 1) + ' km');
        maj('net', fmt(Math.abs(net), 0) + ' m de ' + (net < 0 ? 'descente' : 'montée') + ' au total');
        maj('cumul', '≈ ' + fmt(d.plus, 0) + ' m / ≈ ' + fmt(d.moins, 0) + ' m');
        maj('duree', '≈ ' + minutes + ' min');
    }

    function profil(t) {
        var cont = document.getElementById('profil');
        if (!cont) { return; }
        var W = 600, H = 170, g = 44, d = 14, b = 24, h = 8;
        var eles = t.pts.map(function (p) { return p[2]; });
        var emin = Math.floor(Math.min.apply(null, eles) / 10) * 10;
        var emax = Math.ceil(Math.max.apply(null, eles) / 10) * 10;
        var x = function (m) { return g + (m / t.total) * (W - g - d); };
        var y = function (e) { return h + (1 - (e - emin) / (emax - emin)) * (H - h - b); };
        var ligne = t.pts.map(function (p, i) {
            return (i ? 'L' : 'M') + x(t.cumul[i]).toFixed(1) + ' ' + y(p[2]).toFixed(1);
        }).join(' ');
        var zoneP = ligne + ' L' + x(t.total).toFixed(1) + ' ' + (H - b) + ' L' + x(0).toFixed(1) + ' ' + (H - b) + ' Z';
        cont.innerHTML =
            '<svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Profil d\'altitude de l\'itinéraire">' +
            '<line class="p-axe" x1="' + g + '" y1="' + (H - b) + '" x2="' + (W - d) + '" y2="' + (H - b) + '"/>' +
            '<line class="p-axe" x1="' + g + '" y1="' + h + '" x2="' + g + '" y2="' + (H - b) + '"/>' +
            '<path class="p-zone" d="' + zoneP + '"/>' +
            '<path class="p-ligne" d="' + ligne + '"/>' +
            '<text x="' + (g - 6) + '" y="' + (h + 8) + '" text-anchor="end">' + emax + ' m</text>' +
            '<text x="' + (g - 6) + '" y="' + (H - b) + '" text-anchor="end">' + emin + ' m</text>' +
            '<text x="' + g + '" y="' + (H - 6) + '" text-anchor="start">Gîte</text>' +
            '<text x="' + (W - d) + '" y="' + (H - 6) + '" text-anchor="end">' + fmt(t.total / 1000, 1) + ' km</text>' +
            '</svg>';
        cont.removeAttribute('aria-hidden');
    }

    function chargerScript(src) {
        return new Promise(function (ok, ko) {
            var s = document.createElement('script');
            s.src = src; s.onload = ok; s.onerror = ko;
            document.head.appendChild(s);
        });
    }

    function chargerStyle(href) {
        var l = document.createElement('link');
        l.rel = 'stylesheet'; l.href = href;
        document.head.appendChild(l);
    }

    function afficherCarte(t) {
        var L = window.L;
        zone.innerHTML = '';
        zone.classList.add('is-map');
        var mobile = L.Browser.mobile;
        var carte = L.map(zone, { scrollWheelZoom: false, dragging: !mobile, tap: false });
        L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
            maxZoom: 18,
            attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>'
        }).addTo(carte);
        var latlngs = t.pts.map(function (p) { return [p[0], p[1]]; });
        var ligne = L.polyline(latlngs, { color: '#4b4521', weight: 5, opacity: .9 }).addTo(carte);
        var icone = function (cls, txt) {
            return L.divIcon({ className: '', html: '<span class="velo-marqueur ' + cls + '">' + txt + '</span>', iconSize: [26, 26], iconAnchor: [13, 13] });
        };
        L.marker(latlngs[0], { icon: icone('velo-marqueur--depart', 'G'), title: 'Le gîte' }).addTo(carte).bindPopup('Le gîte la Schlitte');
        L.marker(latlngs[latlngs.length - 1], { icon: icone('velo-marqueur--arrivee', 'V'), title: 'Début de la voie verte' }).addTo(carte).bindPopup('Début de la voie verte');
        carte.fitBounds(ligne.getBounds(), { padding: [24, 24] });
        if (mobile) {
            var aide = document.getElementById('carte-aide');
            if (aide) { aide.hidden = false; }
        }
    }

    function erreurCarte() {
        zone.innerHTML = '<div><p>La carte n\'a pas pu se charger. Vous pouvez tout de même télécharger le tracé GPX ci-dessous.</p></div>';
    }

    // Statistiques et profil : dès l'ouverture de la page (aucun service tiers)
    chargerTrace().then(function (t) { remplir(t); profil(t); }).catch(function () { /* les valeurs écrites dans le HTML restent affichées */ });

    // Carte : seulement au clic
    var bouton = document.getElementById('carte-bouton');
    if (bouton) {
        bouton.addEventListener('click', function () {
            bouton.disabled = true;
            bouton.textContent = 'Chargement…';
            chargerStyle(LEAFLET_CSS);
            Promise.all([chargerScript(LEAFLET_JS), chargerTrace()])
                .then(function (r) { afficherCarte(r[1]); })
                .catch(erreurCarte);
        });
    }
}());
