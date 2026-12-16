(function () {
  var menu = document.querySelector("details.menu");
  if (!menu) return;
  var summary = menu.querySelector("summary");
  var escritorio = window.matchMedia("(min-width: 1080px)");

  function cerrar(devolverFoco) {
    menu.open = false;
    if (devolverFoco && summary) summary.focus();
  }

  document.addEventListener("keydown", function (event) {
    if (event.key !== "Escape" || !menu.open) return;
    event.preventDefault();
    cerrar(true);
  });

  document.addEventListener("pointerdown", function (event) {
    if (!menu.open || menu.contains(event.target)) return;
    cerrar(false);
  });

  menu.addEventListener("focusout", function (event) {
    if (!menu.open) return;
    var siguiente = event.relatedTarget;
    if (siguiente && menu.contains(siguiente)) return;
    if (!siguiente && menu.contains(document.activeElement)) return;
    menu.open = false;
  });

  function alPasarAEscritorio(evento) {
    if (evento.matches) menu.open = false;
  }

  if (typeof escritorio.addEventListener === "function") {
    escritorio.addEventListener("change", alPasarAEscritorio);
  } else if (typeof escritorio.addListener === "function") {
    escritorio.addListener(alPasarAEscritorio);
  }
})();
