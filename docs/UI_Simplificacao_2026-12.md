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
| Início: cartão verde grande "A minha lista" | Prancheta verde com os primeiros produtos |
| Início: ícones Receitas, Comparar, Despensa | Mais |
| Início: ícone Gastos | Compras › cartão verde "ver análise" |
| Início: ícone Buscar | Compras › lupa no topo |
| Início: ícone Promoções com número vermelho | Etiquetas de preço no Início + "ver as N" |
| Início: cartão "Ler novo talão" | Botão central |
| Início: "Comprado há pouco" (2 compras) | "Últimas compras" (4) num talão de papel, com o total do mês |
| Início: avatar (país, versão, sair) | Mais › Conta e país (mesmo menu) |
| Aba Histórico | Mais › Histórico |
| Aba Perfil (avatar com um botão) | Mais › Perfil de saúde, direto no editor |
| Consultar produto: barra Foto · Voz · Texto | Código · Foto · Voz · Texto |
| Comparar: até 4 na tela, 6 escolhidos no Histórico (só 4 entravam) | 6 nos dois |

Também corrigido: voltar de um talão às Compras reenviava a foto que as tinha aberto.

## Desenho (mesmo dia, 2.ª volta)

O dono gostou da simplificação mas não do desenho: "são todos cards, fica muito monótono". Regra: **cada
parte tem a forma do que é**, em vez de uma pilha de caixas iguais.

- **Início:** prancheta (lista), etiquetas de preço (promoções), talão de papel picotado (compras).
- **Compras:** cada mês é um talão (`LinhaCompra`, partilhada com o Início).
- **Mais:** painel "Consultar produto" com Código · Foto · Voz · Nome, quatro blocos de cor
  (receitas, despensa, comparar, histórico) e duas linhas simples (perfil de saúde, conta).
- **Logos das lojas** (`LojaLogo`) no lugar do quadrado com iniciais, que fica para quem não tem logo.
  Ficheiros em `frontend/src/v2/logos/<cadeia>.webp` (120×120, dos sites e apps oficiais); loja nova =
  acrescentar o ficheiro.

A 1.ª volta (tudo em cartões) está na tag `v0.0.190.66`.

## Como trazer algo de volta

- **Ver o código antigo:** `git show ui-antes-simplificacao:frontend/src/v2/AppV2.jsx`
  (funções `Nav`, `Home`, `Perfil`, e em `Shell` o `navCur`/`onScan`/`scanNotas`).
- **Uma peça só:** copiar o bloco da função antiga. Os estilos antigos continuam em `cartoon.css`
  (`.herolist`, `.quick`, `.round-act`, `.circ-n`, `.talao-cta`, `.perfil-hero`, `.cmp-arrow`).
- **Pôr algo na barra:** lista `tabs` em `Nav` + `TABS`. **No Início:** mais um bloco em `Home`.
- **Tudo como era:** repor `AppV2.jsx`, `cartoon.css` e `i18n.js` a partir da tag, commit e
  `bash scripts/deploy.sh -f`. Antes, confirmar se houve outras mudanças nesses arquivos depois da tag.

## Lista e Promoções (3.ª volta)

- **Lista:** folha de caderno pautada em vez de cartões. O quadradinho à esquerda tem a cor de quem pediu
  (antes: borda direita do cartão) e também serve para apanhar. Sugestões numa linha que desliza.
- **Onde ir hoje?:** faixa com toldo no topo da lista → comparação dos mercados (`OndeIr`, `OndeIrSheet`).
- **Promoções:** prateleira de etiquetas, duas por linha (antes: cartões). Só as mais baratas do que a casa paga.

A versão anterior está na tag `v0.0.190.67`.

## Proposto e ainda NÃO feito: a Lista

Um só campo para adicionar, com voz e código dentro dele; − e + só ao tocar na quantidade; forma visível
de apagar (hoje só arrastando).

## Início sem saudação (2026-12-19, dono)

Saiu "Olá, {nome} / vamos às compras?" do topo do Início. A faixa de título saiu por inteiro (gastava ~60 px): o avatar com a inicial fica no canto direito do topo da prancheta e abre o menu da conta (perfil de saúde, país, versão, sair). Para trazer de volta: `Ctop` aceita `title` e `sub`; textos antigos `inicio.ola` / `inicio.sub` no git.

## Início: "Último mês" em vez de "Últimas compras" (2026-12-19, dono)

As 4 últimas compras em linhas ocupavam quase tanto como a lista, que é o mais importante. Agora são só os logos dos mercados dos últimos 30 dias (começou por 7; não é o mês do calendário, esse está em Compras), juntos como autocolantes (o maior é onde se gastou mais; "2×" = duas idas), e o total. As etiquetas de promoção ficaram baixas (logo ao lado, sem o nome do mercado, nome em até duas linhas; de 125 para 62 px). O espaço ganho foi para a lista: de 5 linhas para as que couberem na altura do telefone (6 a 14). Cálculo em `v2/comprasRecentes.js`. Saíram daqui o talão com as linhas e o "total em {mês}" (as linhas e os totais por mês continuam em Compras); para trazer de volta: versão 0.0.190.74.
