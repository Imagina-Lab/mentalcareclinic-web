(function () {
  var menu = document.querySelector("details.menu");
  if (!menu) return;
  var summary = menu.querySelector("summary");
  var escritorio = window.matchMedia("(min-width: 1080px)");

  function cerrar() {
    menu.open = false;
    if (summary) summary.focus();
  }

  document.addEventListener("keydown", function (event) {
    if (event.key !== "Escape" || !menu.open) return;
    event.preventDefault();
    cerrar();
  });

  document.addEventListener("pointerdown", function (event) {
    if (!menu.open || menu.contains(event.target)) return;
    cerrar();
  });

  menu.addEventListener("focusout", function (event) {
    if (!menu.open) return;
    var siguiente = event.relatedTarget;
    if (siguiente && menu.contains(siguiente)) return;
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
