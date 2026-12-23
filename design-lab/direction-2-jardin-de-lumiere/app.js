/* Direction 1 — « Lettre à deux » : interactions de maquette (local, sans réseau). */
(function () {
	'use strict';
	var BASE = new Date('2026-12-23T22:20:00+01:00');
	var BASE_UTC = Date.UTC(2026, 11, 23);
	var KH_MONTHS = ['មករា', 'កុម្ភៈ', 'មីនា', 'មេសា', 'ឧសភា', 'មិថុនា', 'កក្កដា', 'សីហា', 'កញ្ញា', 'តុលា', 'វិច្ឆិកា', 'ធ្នូ'];

	var toastEl = document.querySelector('[data-toast]');
	var toastTimer = null;
	function toast(msg) {
		if (!toastEl) return;
		toastEl.textContent = msg;
		toastEl.classList.add('is-open');
		clearTimeout(toastTimer);
		toastTimer = setTimeout(function () {
			toastEl.classList.remove('is-open');
		}, 3200);
	}


	/* Press feedback immédiat (pointerdown), doublé du :active CSS */
	var pressing = null;
	document.addEventListener('pointerdown', function (ev) {
		var el = ev.target.closest ? ev.target.closest('.tab, .iconbtn, .send, .linkbtn, .btn, .add-btn, .trans-toggle') : null;
		if (!el) return;
		pressClear();
		el.classList.add('is-pressing');
		pressing = el;
	}, { passive: true });
	function pressClear() {
		if (pressing) {
			pressing.classList.remove('is-pressing');
			pressing = null;
		}
	}
	document.addEventListener('pointerup', pressClear);
	document.addEventListener('pointercancel', pressClear);
	window.addEventListener('blur', pressClear);

	document.addEventListener('click', function (ev) {
		var el = ev.target.closest ? ev.target.closest('[data-demo-action]') : null;
		if (!el) return;
		ev.preventDefault();
		toast(el.getAttribute('data-demo-action'));
	});

	/* ───────────── Horloge ───────────── */
	var clockEl = document.querySelector('[data-clock]');
	var ppEl = document.querySelector('[data-pp-time]');
	if (clockEl) {
		var start = Date.now();
		var pad = function (n) {
			return String(n).padStart(2, '0');
		};
		var renderClock = function () {
			var elapsed = Math.floor((Date.now() - start) / 1000);
			var parisSec = (22 * 3600 + 20 * 60 + 22 + elapsed) % 86400;
			var ph = Math.floor(parisSec / 3600);
			var pm = Math.floor((parisSec % 3600) / 60);
			var ps = parisSec % 60;
			clockEl.textContent = pad(ph) + ':' + pad(pm) + ':' + pad(ps);
			if (ppEl) {
				var ppSec = (ph * 3600 + pm * 60 + ps + 6 * 3600) % 86400;
				ppEl.textContent = pad(Math.floor(ppSec / 3600)) + ':' + pad(Math.floor((ppSec % 3600) / 60));
			}
		};
		renderClock();
		setInterval(renderClock, 1000);
	}

	function parseIso(v) {
		var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v || '');
		if (!m) return null;
		var y = +m[1], mo = +m[2], d = +m[3];
		var dt = new Date(Date.UTC(y, mo - 1, d));
		if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) return null;
		return { y: y, m: mo, d: d, utc: dt.getTime() };
	}
	function frDate(v) {
		var p = parseIso(v);
		if (!p) return v;
		try {
			return new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(p.utc));
		} catch (e) {
			return v;
		}
	}
	function khDate(v) {
		var p = parseIso(v);
		if (!p) return '';
		return p.d + ' ' + KH_MONTHS[p.m - 1] + ' ' + p.y;
	}
	function diffDays(v) {
		var p = parseIso(v);
		if (!p) return 0;
		return Math.round((BASE_UTC - p.utc) / 86400000);
	}
	function detailFromDays(days) {
		if (days < 0) return 'À partir du ' + frDate('');
		var mo = Math.floor(days / 30);
		var d = days % 30;
		if (mo === 0) return d + (d > 1 ? ' jours' : ' jour');
		return mo + (mo > 1 ? ' mois ' : ' mois ') + d + (d > 1 ? ' jours' : ' jour');
	}

	/* Compteurs : Modifier / Enregistrer / Annuler */
	document.querySelectorAll('.since-card').forEach(function (card) {
		var view = card.querySelector('[data-view]');
		var form = card.querySelector('[data-edit-form]');
		if (!view || !form) return;
		var input = form.querySelector('[data-date-input]');
		var err = form.querySelector('[data-error]');
		var openBtn = card.querySelector('[data-edit-open]');
		var cancelBtn = card.querySelector('[data-edit-cancel]');
		var current = input.getAttribute('value');

		openBtn.addEventListener('click', function () {
			input.value = current;
			err.hidden = true;
			view.hidden = true;
			form.hidden = false;
			input.focus();
		});
		cancelBtn.addEventListener('click', function () {
			form.hidden = true;
			view.hidden = false;
			openBtn.focus();
		});
		form.addEventListener('submit', function (ev) {
			ev.preventDefault();
			if (!parseIso(input.value)) {
				err.textContent = 'Choisissez une date valide.';
				err.hidden = false;
				input.focus();
				return;
			}
			current = input.value;
			var days = diffDays(current);
			var daysEl = view.querySelector('[data-days]');
			var detailEl = view.querySelector('[data-detail]');
			var sinceEl = view.querySelector('[data-since]');
			if (daysEl) daysEl.textContent = String(Math.max(0, days));
			if (detailEl) detailEl.textContent = days < 0 ? 'À partir du ' + frDate(current) : detailFromDays(days);
			if (sinceEl) sinceEl.textContent = (days < 0 ? 'À partir du ' : 'Depuis le ') + frDate(current);
			form.hidden = true;
			view.hidden = false;
			openBtn.focus();
			toast('Date enregistrée dans la maquette (aucune donnée réelle modifiée).');
		});
	});

	/* Dates à fêter : ajouter / modifier / supprimer */
	var feastList = document.querySelector('[data-feast-list]');
	var feastForm = document.querySelector('[data-feast-form]');
	if (feastList && feastForm) {
		var labelInput = feastForm.querySelector('[data-feast-label]');
		var dateInput = feastForm.querySelector('[data-feast-date]');
		var feastErr = feastForm.querySelector('[data-feast-error]');
		var submitLabel = feastForm.querySelector('[data-feast-submit-label]');
		var openFeast = document.querySelector('[data-feast-open]');
		var cancelFeast = feastForm.querySelector('[data-feast-cancel]');
		var editingId = null;

		function nextOccurrence(v) {
			var p = parseIso(v);
			if (!p) return null;
			var target = Date.UTC(2026, p.m - 1, p.d);
			if (target < BASE_UTC) target = Date.UTC(2027, p.m - 1, p.d);
			return Math.round((target - BASE_UTC) / 86400000);
		}
		function countdownHtml(days) {
			if (days === 0) return "Aujourd'hui <span class=\"kh\" lang=\"km\">ថ្ងៃនេះ</span>";
			if (days === 1) return 'Demain <span class="kh" lang="km">ស្អែក</span>';
			return 'Dans ' + days + ' jours <span class="kh" lang="km">នៅសល់ ' + days + ' ថ្ងៃ</span>';
		}
		function escapeHtml(s) {
			return String(s).replace(/[&<>"']/g, function (c) {
				return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
			});
		}
		function buildItem(id, label, date) {
			var li = document.createElement('li');
			li.className = 'feast-item';
			li.setAttribute('data-feast-id', id);
			var days = nextOccurrence(date);
			var safeLabel = escapeHtml(label);
			li.innerHTML =
				'<div class="feast-top"><span class="feast-label">' + safeLabel + '</span>' +
				'<span class="feast-actions">' +
				'<button type="button" class="iconbtn" aria-label="Modifier ' + safeLabel + '" data-feast-edit><svg class="ic" aria-hidden="true"><use href="#i-pencil"/></svg></button>' +
				'<button type="button" class="iconbtn danger" aria-label="Supprimer ' + safeLabel + '" data-feast-delete><svg class="ic" aria-hidden="true"><use href="#i-trash"/></svg></button>' +
				'</span></div>' +
				'<div class="feast-sub"><span class="feast-date">' + frDate(date) + ' · <span lang="km">' + khDate(date) + '</span></span>' +
				'<span class="feast-cd">' + countdownHtml(days) + '</span></div>';
			return li;
		}
		function openForm(mode, li) {
			editingId = mode === 'edit' ? li.getAttribute('data-feast-id') : null;
			if (mode === 'edit') {
				labelInput.value = li.querySelector('.feast-label').textContent;
				var existing = li.querySelector('.feast-date');
				dateInput.value = existing ? existing.getAttribute('data-iso') || '' : '';
				if (!dateInput.value) {
					var m = /^(\d{1,2})/.exec(existing ? existing.textContent : '');
					var label = li.querySelector('.feast-label').textContent;
					dateInput.value = label === 'Noël' ? '2026-12-25' : label === 'Nouvel An' ? '2027-01-01' : '';
					void m;
				}
				submitLabel.textContent = 'Enregistrer';
			} else {
				labelInput.value = '';
				dateInput.value = '';
				submitLabel.textContent = 'Ajouter';
			}
			feastErr.hidden = true;
			feastForm.hidden = false;
			labelInput.focus();
		}
		function closeForm() {
			feastForm.hidden = true;
			editingId = null;
			openFeast.focus();
		}
		// mémorise les dates ISO des lignes existantes
		feastList.querySelectorAll('.feast-item').forEach(function (li) {
			var label = li.querySelector('.feast-label').textContent;
			var d = label === 'Noël' ? '2026-12-25' : label === 'Nouvel An' ? '2027-01-01' : '';
			var ed = li.querySelector('.feast-date');
			if (ed && d) ed.setAttribute('data-iso', d);
		});

		openFeast.addEventListener('click', function () {
			openForm('add', null);
		});
		cancelFeast.addEventListener('click', closeForm);
		feastList.addEventListener('click', function (ev) {
			var btn = ev.target.closest ? ev.target.closest('button') : null;
			if (!btn) return;
			var li = btn.closest('.feast-item');
			if (!li) return;
			if (btn.hasAttribute('data-feast-edit')) {
				openForm('edit', li);
			} else if (btn.hasAttribute('data-feast-delete')) {
				var label = li.querySelector('.feast-label').textContent;
				li.remove();
				toast('« ' + label + ' » supprimé de la maquette.');
				if (!feastList.querySelector('.feast-item')) {
					var empty = document.createElement('li');
					empty.className = 'feast-item';
					empty.textContent = "Aucune date à fêter pour l'instant.";
					feastList.appendChild(empty);
				}
			}
		});
		feastForm.addEventListener('submit', function (ev) {
			ev.preventDefault();
			var label = labelInput.value.trim();
			if (!label) {
				feastErr.textContent = 'Un libellé est requis.';
				feastErr.hidden = false;
				labelInput.focus();
				return;
			}
			if (!parseIso(dateInput.value)) {
				feastErr.textContent = 'Choisissez une date valide.';
				feastErr.hidden = false;
				dateInput.focus();
				return;
			}
			var emptyRow = feastList.querySelector('.feast-item:not([data-feast-id])');
			if (emptyRow && !emptyRow.querySelector('.feast-label')) emptyRow.remove();
			if (editingId) {
				var old = feastList.querySelector('[data-feast-id="' + editingId + '"]');
				if (old) old.replaceWith(buildItem(editingId, label, dateInput.value));
			} else {
				var id = 'f' + Date.now().toString(36);
				feastList.appendChild(buildItem(id, label, dateInput.value));
			}
			feastForm.hidden = true;
			editingId = null;
			openFeast.focus();
			toast('Date ajoutée à la maquette (aucune donnée réelle modifiée).');
		});
	}

	/* ───────────── Chat ───────────── */
	var messagesEl = document.querySelector('[data-messages]');
	if (messagesEl) {
		var tpl = document.getElementById('tpl-yesterday');
		var todayHTML = messagesEl.innerHTML;
		var dateFr = document.querySelector('[data-date-fr]');
		var dateKh = document.querySelector('[data-date-kh]');
		var dateline = document.querySelector('[data-dateline]');
		var prevBtn = document.querySelector('[data-prev-day]');
		var nextBtn = document.querySelector('[data-next-day]');
		var status = 'today';

		var setDay = function (which) {
			status = which;
			if (which === 'yesterday' && tpl) {
				messagesEl.innerHTML = tpl.innerHTML;
				if (dateFr) dateFr.textContent = 'Hier';
				if (dateKh) dateKh.textContent = 'ម្សិលមិញ';
				if (dateline) dateline.textContent = 'Mardi 22 décembre · Montévrain ↔ Phnom Penh';
				if (prevBtn) prevBtn.disabled = true;
				if (nextBtn) nextBtn.disabled = false;
			} else {
				messagesEl.innerHTML = todayHTML;
				if (dateFr) dateFr.textContent = "Aujourd'hui";
				if (dateKh) dateKh.textContent = 'ថ្ងៃនេះ';
				if (dateline) dateline.textContent = 'Mercredi 23 décembre · Montévrain ↔ Phnom Penh';
				if (prevBtn) prevBtn.disabled = false;
				if (nextBtn) nextBtn.disabled = true;
			}
			var scroller = document.querySelector('.chat-scroll');
			if (scroller) scroller.scrollTop = 0;
		};
		if (prevBtn) prevBtn.addEventListener('click', function () { setDay('yesterday'); });
		if (nextBtn) nextBtn.addEventListener('click', function () { setDay('today'); });

		// Traductions : délégation pour fonctionner aussi sur le jour précédent
		var scrollerEl = document.querySelector('.chat-scroll');
		if (scrollerEl) {
			scrollerEl.addEventListener('click', function (ev) {
				var btn = ev.target.closest ? ev.target.closest('[data-trans-toggle]') : null;
				if (!btn) return;
				var bubble = btn.closest('.bubble');
				var panel = bubble ? bubble.querySelector('.translation') : null;
				if (!panel) return;
				var open = btn.getAttribute('aria-expanded') === 'true';
				btn.setAttribute('aria-expanded', open ? 'false' : 'true');
				panel.hidden = open;
			});
		}

		var form = document.querySelector('[data-composer]');
		var input = document.querySelector('[data-input]');
		var send = document.querySelector('[data-send]');
		if (form && input && send) {
			var sync = function () {
				send.disabled = input.value.trim().length === 0;
				input.style.height = 'auto';
				input.style.height = Math.min(120, input.scrollHeight) + 'px';
			};
			input.addEventListener('input', sync);
			input.addEventListener('keydown', function (ev) {
				if (ev.key === 'Enter' && !ev.shiftKey) {
					ev.preventDefault();
					if (!send.disabled) form.requestSubmit();
				}
			});
			form.addEventListener('submit', function (ev) {
				ev.preventDefault();
				var text = input.value.trim();
				if (!text) return;
				var group = document.createElement('div');
				group.className = 'group mine';
				var bubbles = document.createElement('div');
				bubbles.className = 'bubbles';
				var article = document.createElement('article');
				article.className = 'bubble';
				var p = document.createElement('p');
				p.className = 'bubble-text';
				var tag = document.createElement('span');
				tag.className = 'tag fr-tag';
				tag.setAttribute('lang', 'fr');
				tag.textContent = 'FR';
				p.appendChild(tag);
				p.appendChild(document.createTextNode(text));
				article.appendChild(p);
				bubbles.appendChild(article);
				group.appendChild(bubbles);
				var time = document.createElement('p');
				time.className = 'stamp-time';
				time.textContent = '18:52 Paris · 00:52 Phnom Penh';
				group.appendChild(time);
				messagesEl.appendChild(group);
				input.value = '';
				sync();
				if (scrollerEl) scrollerEl.scrollTop = scrollerEl.scrollHeight;
				input.focus();
				toast('Message ajouté à la maquette (non envoyé).');
			});
			sync();
		}
	}
})();
