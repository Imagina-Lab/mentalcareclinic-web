(function () {
  var menu = document.querySelector("details.menu");
  if (!menu) return;
  var summary = menu.querySelector("summary");

  function cerrar() {
    menu.open = false;
    if (summary) summary.focus();
  }

  document.addEventListener("keydown", function (event) {
    if (event.key !== "Escape" || !menu.open) return;
    event.preventDefault();
    cerrar();
  });

  document.addEventListener("click", function (event) {
    if (!menu.open || menu.contains(event.target)) return;
    cerrar();
  });
})();
