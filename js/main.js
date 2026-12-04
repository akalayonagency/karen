/* Page : menu, barre d'appel, horaires, galerie, Instagram.
   Chaque partie est isolée : si l'une échoue, les autres continuent
   et le contenu écrit dans le HTML reste visible. */
(function () {
  'use strict';

  var racine = document.documentElement;
  var mouvementReduit = matchMedia('(prefers-reduced-motion: reduce)').matches;
  var contenu = window.CONTENU && typeof window.CONTENU === 'object' ? window.CONTENU : {};

  function essayer(partie) {
    try { partie(); } catch (erreur) { console.error(erreur); }
  }
  function texte(valeur) {
    return typeof valeur === 'string' ? valeur.trim() : '';
  }
  function liste(valeur) {
    return Array.isArray(valeur) ? valeur.filter(function (v) { return v && typeof v === 'object'; }) : [];
  }
  function creer(balise, classe, contenuTexte) {
    var el = document.createElement(balise);
    if (classe) el.className = classe;
    if (contenuTexte) el.textContent = contenuTexte;
    return el;
  }
  /* « rose.jpg » devient « images/photos/rose.jpg ». Toujours un fichier du site. */
  function chemin(fichier) {
    var nom = texte(fichier).replace(/\\/g, '/').replace(/^(\.?\/)+/, '');
    if (!nom) return '';
    if (nom.indexOf('images/') !== 0) nom = 'images/photos/' + nom;
    return nom.split('/').map(encodeURIComponent).join('/');
  }

  /* Intro : filet de sécurité ------------------------------------------------
     L'animation du premier écran part quand « intro-active » est retirée
     (voir style.css), donc au moment de pv:intro-fin. Si intro.js ne s'est
     jamais lancé (#intro vide), on rend la page nous-mêmes. */
  essayer(function () {
    if (!racine.classList.contains('intro-active')) return;
    var intro = document.getElementById('intro');
    function liberer() {
      if (!racine.classList.contains('intro-active') || (intro && intro.childElementCount)) return;
      racine.classList.remove('intro-active');
      document.getElementById('site').inert = false;
    }
    /* Fichier ouvert par double-clic : les modules ne se chargent pas. */
    if (location.protocol === 'file:') { liberer(); return; }
    var minuteur = setTimeout(liberer, 9000);
    document.addEventListener('pv:intro-fin', function () { clearTimeout(minuteur); }, { once: true });
  });

  /* Menu sur téléphone -------------------------------------------------------- */
  essayer(function () {
    var bouton = document.querySelector('.entete__menu');
    var nav = document.getElementById('menu');

    function regler(ouvert) {
      nav.classList.toggle('nav--ouverte', ouvert);
      bouton.setAttribute('aria-expanded', String(ouvert));
      bouton.textContent = ouvert ? 'Fermer' : 'Menu';
    }
    function estOuvert() { return bouton.getAttribute('aria-expanded') === 'true'; }

    bouton.addEventListener('click', function () { regler(!estOuvert()); });
    nav.addEventListener('click', function (e) { if (e.target.closest('a')) regler(false); });
    document.addEventListener('click', function (e) {
      if (estOuvert() && !e.target.closest('.entete')) regler(false);
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && estOuvert()) { regler(false); bouton.focus(); }
    });
    nav.addEventListener('focusout', function (e) {
      if (estOuvert() && e.relatedTarget && !e.relatedTarget.closest('.entete')) regler(false);
    });
  });

  /* Barre d'appel : repliée quand un grand bouton d'appel est déjà à l'écran ---- */
  essayer(function () {
    var barre = document.querySelector('.barre');
    if (!('IntersectionObserver' in window)) return;
    var visibles = new Set();
    var observateur = new IntersectionObserver(function (entrees) {
      entrees.forEach(function (e) {
        if (e.isIntersecting) visibles.add(e.target); else visibles.delete(e.target);
      });
      barre.classList.toggle('barre--repliee', visibles.size > 0);
    }, { threshold: 0.6 });
    document.querySelectorAll('[data-appel]').forEach(function (b) { observateur.observe(b); });
  });

  /* Jour courant, à l'heure de Paris --------------------------------------------- */
  essayer(function () {
    var format = new Intl.DateTimeFormat('en-GB', { weekday: 'short', timeZone: 'Europe/Paris' });
    function marquer() {
      var jour = format.format(new Date()).slice(0, 3);
      document.querySelectorAll('.horaires tr').forEach(function (ligne) {
        var actif = ligne.dataset.jour === jour;
        var titre = ligne.querySelector('th');
        var mention = titre.querySelector('small');
        ligne.classList.toggle('aujourdhui', actif);
        if (actif) ligne.setAttribute('aria-current', 'date'); else ligne.removeAttribute('aria-current');
        if (actif && !mention) titre.append(' ', creer('small', '', 'aujourd’hui'));
        if (!actif && mention) mention.remove();
      });
    }
    marquer();
    document.addEventListener('visibilitychange', function () { if (!document.hidden) marquer(); });
  });

  /* Galerie ------------------------------------------------------------------------- */
  var pretes = [];   /* photos réellement chargées, dans l'ordre de contenu.js */

  essayer(function () {
    var galerie = document.getElementById('galerie');
    var visionneuse = creerVisionneuse();
    var photos = liste(contenu.photos);
    var emplacements = Array.prototype.slice.call(galerie.querySelectorAll('li'));

    photos.forEach(function (photo, rang) {
      var source = chemin(photo.fichier);
      if (!source) return;
      var emplacement = emplacements[rang] || ajouterEmplacement();
      poser(emplacement, source, photo, rang);
    });

    /* Au-delà de six photos, la même composition recommence dessous. */
    function ajouterEmplacement() {
      var ul = galerie.lastElementChild;
      if (ul.children.length >= 6) {
        ul = creer('ul', 'galerie');
        galerie.append(ul);
      }
      var li = creer('li');
      var figure = creer('figure');
      var cadre = creer('div', 'cadre');
      cadre.append(creer('p', '', 'Photo à venir'));
      figure.append(cadre);
      li.append(figure);
      ul.append(li);
      return li;
    }

    function poser(li, source, photo, rang) {
      var cadre = li.querySelector('.cadre');
      var image = new Image();
      var fiche = {
        rang: rang,
        source: source,
        description: texte(photo.description) || texte(photo.legende) || 'Création de Karen',
        legende: texte(photo.legende),
        image: image
      };
      image.alt = fiche.description;
      image.loading = 'lazy';
      image.decoding = 'async';

      image.addEventListener('load', function () {
        var bouton = creer('button', 'cadre__photo');
        bouton.type = 'button';
        bouton.setAttribute('aria-haspopup', 'dialog');
        bouton.append(creer('span', 'lecteur', 'Agrandir la photo : '), image);
        cadre.append(bouton);
        cadre.classList.add('cadre--photo');
        if (fiche.legende) li.querySelector('figure').append(creer('figcaption', '', fiche.legende));
        fiche.bouton = bouton;
        pretes.push(fiche);
        pretes.sort(function (a, b) { return a.rang - b.rang; });
        bouton.addEventListener('click', function () { visionneuse.ouvrir(fiche); });
      }, { once: true });

      /* Fichier introuvable : le cadre vide reste en place. */
      image.addEventListener('error', function () { image.remove(); }, { once: true });

      image.src = source;
      cadre.append(image);
    }
  });

  function creerVisionneuse() {
    var dialogue = document.getElementById('visionneuse');
    var figure = document.getElementById('visionneuse-figure');
    var rangTexte = document.getElementById('visionneuse-rang');
    var bas = dialogue.querySelector('.visionneuse__bas');
    var courante = null;
    var origine = null;

    function montrer(fiche) {
      courante = fiche;
      var grande = new Image();
      grande.alt = fiche.description;
      grande.src = fiche.source;
      figure.replaceChildren(grande);
      if (fiche.legende) figure.append(creer('figcaption', '', fiche.legende));
      var plusieurs = pretes.length > 1;
      bas.hidden = !plusieurs;
      rangTexte.textContent = plusieurs
        ? 'Photo ' + (pretes.indexOf(fiche) + 1) + ' sur ' + pretes.length
        : '';
    }
    function avancer(pas) {
      if (pretes.length < 2) return;
      montrer(pretes[(pretes.indexOf(courante) + pas + pretes.length) % pretes.length]);
    }

    dialogue.addEventListener('click', function (e) {
      var bouton = e.target.closest('button');
      if (!bouton) {
        if (e.target === dialogue || e.target === figure) dialogue.close();
        return;
      }
      if (bouton.dataset.action === 'fermer') dialogue.close();
      if (bouton.dataset.action === 'precedente') avancer(-1);
      if (bouton.dataset.action === 'suivante') avancer(1);
    });
    dialogue.addEventListener('keydown', function (e) {
      if (e.key === 'ArrowLeft') { e.preventDefault(); avancer(-1); }
      if (e.key === 'ArrowRight') { e.preventDefault(); avancer(1); }
    });
    dialogue.addEventListener('close', function () {
      racine.classList.remove('visionneuse-ouverte');
      figure.replaceChildren();
      if (origine) origine.focus({ preventScroll: true });
    });

    return {
      ouvrir: function (fiche) {
        origine = fiche.bouton;
        /* Les photos pas encore vues se chargent pour la navigation. */
        document.querySelectorAll('.cadre > img').forEach(function (i) { i.loading = 'eager'; });
        montrer(fiche);
        racine.classList.add('visionneuse-ouverte');
        dialogue.showModal();
      }
    };
  }

  /* Apparition des cadres --------------------------------------------------------------- */
  essayer(function () {
    if (mouvementReduit || !('IntersectionObserver' in window)) return;
    var observateur = new IntersectionObserver(function (entrees) {
      var ordre = 0;
      entrees.forEach(function (e) {
        if (!e.isIntersecting) return;
        observateur.unobserve(e.target);
        e.target.style.setProperty('--delai', (ordre++ * 0.12) + 's');
        e.target.classList.remove('a-peindre');
        e.target.classList.add('peint');
      });
    }, { threshold: 0.15 });
    document.querySelectorAll('.galerie li').forEach(function (li) {
      if (li.getBoundingClientRect().top < innerHeight) return;
      li.classList.add('a-peindre');
      observateur.observe(li);
    });
  });

  /* Instagram ------------------------------------------------------------------------------ */
  essayer(function () {
    var reglages = contenu.instagram && typeof contenu.instagram === 'object' ? contenu.instagram : {};
    var pseudo = texte(reglages.pseudo)
      .replace(/^https?:\/\/(www\.)?instagram\.com\//i, '')
      .replace(/^@/, '')
      .replace(/[/?#].*$/, '');

    if (/^[A-Za-z0-9._]{1,30}$/.test(pseudo)) {
      var lien = lienExterne('https://www.instagram.com/' + pseudo + '/');
      lien.append('@' + pseudo, creer('span', 'lecteur', ' (ouvre Instagram dans un nouvel onglet)'));
      document.getElementById('instagram-compte').replaceChildren(lien);
      document.getElementById('instagram-texte').textContent = 'Retrouvez le salon sur son compte Instagram.';
    }

    var ul = document.getElementById('instagram-publications');
    liste(reglages.publications).forEach(function (publication) {
      var source = chemin(publication.fichier);
      if (!source) return;
      var li = creer('li');
      var image = new Image();
      image.alt = texte(publication.description) || 'Publication Instagram du salon';
      image.loading = 'lazy';
      image.decoding = 'async';
      image.addEventListener('error', function () {
        li.remove();
        ul.hidden = !ul.children.length;
      }, { once: true });
      image.src = source;

      var adresse = texte(publication.lien);
      if (/^https:\/\/(www\.)?instagram\.com\/./i.test(adresse)) {
        var a = lienExterne(adresse);
        a.append(image);
        li.append(a);
      } else {
        li.append(image);
      }
      ul.append(li);
      ul.hidden = false;
    });

    function lienExterne(adresse) {
      var a = creer('a');
      a.href = adresse;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      return a;
    }
  });
})();
