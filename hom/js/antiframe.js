// Anti-enquadramento (S-11). O GitHub Pages não deixa definir cabeçalhos e o `frame-ancestors` não vale em <meta>,
// então este script (externo, compatível com a CSP) esconde a página se ela estiver dentro de outro site e tenta sair.
// Sem JavaScript o app também não funciona, então não há caminho que mostre a tela de PIN enquadrada.
(function () {
  if (window.top === window.self) return;
  document.documentElement.style.setProperty('display', 'none', 'important');
  try { window.top.location = window.self.location; } catch (e) { /* navegador bloqueou: a página continua oculta */ }
})();
