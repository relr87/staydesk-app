/* StayDesk siempre en modo claro (v36). Va en <head>, justo después del script que lee las preferencias guardadas,
   para que la app nunca se vea oscura ni por un instante. Si algo intenta volver al modo oscuro, se deja en claro. */
(function () {
  var d = document.documentElement;
  function claro() { if (d.dataset.theme !== 'light') d.dataset.theme = 'light'; }
  claro();
  try { localStorage.setItem('staydesk.theme', 'light'); } catch (e) {}
  // la barra de estado del celular: siempre del color claro
  var ms = document.querySelectorAll('meta[name="theme-color"]');
  for (var i = 0; i < ms.length; i++) { ms[i].setAttribute('content', '#F3F6FA'); ms[i].removeAttribute('media'); }
  new MutationObserver(claro).observe(d, { attributes: true, attributeFilter: ['data-theme'] });
})();
