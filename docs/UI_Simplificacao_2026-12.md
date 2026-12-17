# Simplificação da interface v2 (2026-12-17)

Registo do que a interface era, do que mudou e de como trazer cada coisa de volta. **Nenhuma função foi
removida**: mudaram os lugares. Pedido do dono: "não perde nada da atual, documenta, porque podemos
querer trazer algo de volta".

- **Versão anterior completa:** tag git `ui-antes-simplificacao` (app 0.0.190.65).
- **Fotos de antes:** `docs/ui/v2_2026-12/` (20 telas) · **de depois:** `docs/ui/v2_2026-12_simplificada/`.
  Dados inventados, feitas num celular simulado de 375×812.

## Porquê

Dias com uso de cada função, de julho a 17 de dezembro de 2026 (92 dias com algum uso):
ler talão 77 · abrir talão 28 · abrir lista 18 · ficha 14 · identificar por foto 12 · gastos 4 ·
histórico 3 · despensa 2 · receitas 2 · comparar 1. O mais usado ("Ler talão", "Minhas compras") estava
no meio do Início; a barra tinha Histórico e Perfil, quase sem uso; o botão central mudava de função.

## Onde foi parar cada coisa

| Antes | Agora |
|---|---|
| Barra: Início · Lista · [código de barras] · Histórico · Perfil | Início · Lista · **[Ler talão]** · Compras · Mais |
| Botão central no Início, Histórico, Perfil, ficha: consultar produto | Mais › Consultar produto |
| Botão central na Lista: ler código para a lista | 4.º botão redondo da própria Lista |
| Botão central em Comparar: ler código para comparar | Botão "Ler código de barras" na própria tela |
| Botão central em Minhas compras: ler talão | Igual, agora em todas as telas com barra |
| Início: cartão verde grande "A minha lista" | Cartão simples "Lista de compras" |
| Início: ícones Receitas, Comparar, Despensa | Mais |
| Início: ícone Gastos | Compras › cartão verde "ver análise" |
| Início: ícone Buscar | Compras › lupa no topo |
| Início: ícone Promoções com número vermelho | Cartão "Promoções" no Início, sem número |
| Início: cartão "Ler novo talão" | Botão central |
| Início: "Comprado há pouco" (2 compras) | "Últimas compras" (4) com o total do mês |
| Início: avatar (país, versão, sair) | Mais › Conta e país (mesmo menu) |
| Aba Histórico | Mais › Histórico |
| Aba Perfil (avatar com um botão) | Mais › Perfil de saúde, direto no editor |
| Consultar produto: barra Foto · Voz · Texto | Código · Foto · Voz · Texto |
| Comparar: até 4 na tela, 6 escolhidos no Histórico (só 4 entravam) | 6 nos dois |

Também corrigido: voltar de um talão às Compras reenviava a foto que as tinha aberto.

## Como trazer algo de volta

- **Ver o código antigo:** `git show ui-antes-simplificacao:frontend/src/v2/AppV2.jsx`
  (funções `Nav`, `Home`, `Perfil`, e em `Shell` o `navCur`/`onScan`/`scanNotas`).
- **Uma peça só:** copiar o bloco da função antiga. Os estilos antigos continuam em `cartoon.css`
  (`.herolist`, `.quick`, `.round-act`, `.circ-n`, `.talao-cta`, `.perfil-hero`, `.cmp-arrow`).
- **Pôr algo na barra:** lista `tabs` em `Nav` + `TABS`. **No Início:** mais um `<Atalho …/>` em `Home`.
- **Tudo como era:** repor `AppV2.jsx`, `cartoon.css` e `i18n.js` a partir da tag, commit e
  `bash scripts/deploy.sh -f`. Antes, confirmar se houve outras mudanças nesses arquivos depois da tag.

## Proposto e ainda NÃO feito: a Lista

Um só campo para adicionar, com voz e código dentro dele; sugestões numa linha; promoção como etiqueta;
− e + só ao tocar na quantidade; forma visível de apagar (hoje só arrastando).
