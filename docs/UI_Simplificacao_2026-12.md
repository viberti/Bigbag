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
| Botão central na Lista: ler código para a lista | Ícone de código dentro do campo de adicionar da Lista (desde 2026-12-20) |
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

## Lista mais simples (2026-12-20, dono)

Pedido: "precisamos deixá-la mais simples e útil, primeiro simplificar a entrada de dados e a
apresentação". Cabiam 3 produtos na tela; agora cabem 7 (mesmo telefone simulado, 375×812).
**Versão anterior:** tag `v0.0.190.80`, foto `v2_2026-12_simplificada/04_lista.png` · **depois:** `docs/ui/v2_2026-12-20_lista/`.

| Antes | Agora |
|---|---|
| 4 botões redondos: habituais, microfone, escrever, código | Uma faixa: campo sempre à vista (código dentro) + microfone, que vira "+" ao escrever |
| Um produto de cada vez | Vários: "leite, pão, 6 iogurtes" (`v2/listaTexto.js`) |
| "Será que você precisa de…" no topo | Sugestões de um toque por cima do campo |
| Botão Habituais | "Ver todos", no fim das sugestões |
| −/+ em cada linha | "⋯" → detalhes; na linha só quando é mais de 1 ou um peso escolhido |
| Marca, tamanho, promoção completa, "levar N", "N formas" na linha | "⋯" → detalhes; na linha só preço ou promoção |
| Apagar só arrastando, sem volta | Também "Apagar da lista" nos detalhes; sempre com Desfazer (6 s) |
| Produtos riscados ficavam presos no carrinho | "Tirar os riscados" (saem como comprados), com Desfazer |
| Etiqueta com o total no topo | "Total estimado" no fim da folha; no topo, o número de produtos |
| "Onde ir hoje?" com resumo de cobertura | Uma linha; a cobertura está ao abrir |

Código em `AppV2.jsx`: `Lista`, `ItemLista`, `ItemSheet`. Desfazer: `repor` em `v2/listaFila.js`.

## Mais tela para a lista (2026-12-20, dono)

Pedido: "não mostra o que dá para cozinhar junto com a lista, otimiza o espaço da tela dedicado à lista".
**Versão anterior:** tag `v0.0.190.84`. Foto: `docs/ui/v2_2026-12-20_mercado/mais_espaco.png`.

- Saiu "Dá para cozinhar" (as receitas continuam em Mais › Receitas; a app já não pede `/api/lista/refeicoes`, só a v1).
- "Onde ir hoje?" passou da faixa própria para um botão na barra do título (`.irbtn`); o total do mercado vê-se ao abrir.
- Sugestões de um toque só aparecem ao tocar no campo. Número de produtos foi para a linha do total.
- Linhas, seções, campo e margens mais baixos; os alvos de toque ficam com 44 px ou mais.

## Lista feita para um mercado (2026-12-20, dono)

Pedido: "permite a escolha do mercado como opcional, por exemplo hoje a Sue quer ir ao Continente".
Tocar em "Onde ir hoje?" (no topo) → escolher o mercado → "Fazer a lista para o…". Fotos: `docs/ui/v2_2026-12-20_mercado/`.

- Cada linha mostra o produto que a casa compra lá (nome, marca, tamanho), o preço e a promoção **só desse mercado**.
- Sem preço lá → o que a casa paga noutro mercado, ou o do site de outro, com "~" e dentro do total (o detalhe diz de onde vem).
- "sem compra lá" = a casa não comprou lá nos últimos 12 meses; **não** quer dizer que o mercado não tenha.
- Vale só hoje e só neste telefone (`v2/mercadoDoDia.js`): não muda a lista dos outros. "trocar" volta ao normal.
- Código: `soDoMercado` em `routes/lista.js`, `normaliza/comprasNoMercado.js`.

## Início sem saudação (2026-12-19, dono)

Saiu "Olá, {nome} / vamos às compras?" do topo do Início. A faixa de título saiu por inteiro (gastava ~60 px): o avatar com a inicial fica no canto direito do topo da prancheta e abre o menu da conta (perfil de saúde, país, versão, sair). Para trazer de volta: `Ctop` aceita `title` e `sub`; textos antigos `inicio.ola` / `inicio.sub` no git.

## Início: "Último mês" em vez de "Últimas compras" (2026-12-19, dono)

As 4 últimas compras em linhas ocupavam quase tanto como a lista, que é o mais importante. Agora são só os logos dos mercados dos últimos 30 dias (começou por 7; não é o mês do calendário, esse está em Compras), juntos como autocolantes (o maior é onde se gastou mais; "2×" = duas idas), e o total. As etiquetas de promoção ficaram baixas (logo ao lado, sem o nome do mercado, nome em até duas linhas; de 125 para 62 px). O espaço ganho foi para a lista: de 5 linhas para as que couberem na altura do telefone (6 a 14). Cálculo em `v2/comprasRecentes.js`. Saíram daqui o talão com as linhas e o "total em {mês}" (as linhas e os totais por mês continuam em Compras); para trazer de volta: versão 0.0.190.74.

**Desenhos no Início (dono, 2026-12-22):** a prancheta mostra cada item num quadro com desenho e nome, em vez de linhas. Desenho escolhido pelo nome em `v2/iconesLista.js` (sem rede nem servidor); ícones de licença livre em `v2/iconesSvg.js`. Testou-se antes com a foto do produto (commit 423dbb3) e ficou o desenho. Na visão Figuras a moldura da prancheta saiu (só ocupava espaço); na visão Nomes continua. 
**Duas visões (dono, 2026-12-22):** em Minha conta › "Como ver a lista" escolhe-se *Nomes* (linhas, o de antes) ou *Figuras* (o ponto de partida; quadros com desenho e nome, no Início, na Lista e no talão aberto). Guardada em cada telefone (`v2/visao.js`). Nas figuras não há títulos de corredor (fica a ordem deles, e cada seção tem a sua cor: `COR_SECAO`) e apaga-se pelo "⋯", não arrastando. Também não há folha de caderno, argolas nem a faixa com a cor de quem pediu (o nome está nos detalhes do item). No talão aberto o quadro parte do nome da casa (`nome_casa`, sem marca) e corta mais do que a lista (`nomeQuadro`): fica só o produto. Linhas do mesmo produto juntam-se num item (`agregarItensTalao`), menos numa leitura por conferir. Na lista, o mesmo item também é um só, com as quantidades somadas, ao adicionar, mudar o nome ou desfazer (`juntarNo` no telefone, `juntarNoItem` no servidor). No Início e na Lista usa-se `nomesDaLista` (sem marca nem enfeite), que corta menos: "sabão para máquina de lavar roupa", "light", "sem lactose" e o que se escreveu à mão ficam, e dois itens que ficariam iguais mostram o nome maior.
**Nome curto (dono, 2026-12-22):** no Início, na Lista e nos quadros do talão, "Hambúrguer da Vazia" mostra-se "Hambúrguer" (`normaliza/nomeLista.js`); o nome completo continua guardado e vê-se ao abrir o item. Fica o que é outro produto (de frango, sem sal, meio gordo).

## Verificação de uso (2026-12-23)

24 telas percorridas num celular simulado. Mudou (versão anterior: tag `v0.0.190.110`):

- **Voltar do celular** desfaz um passo (fecha o painel ou volta à tela anterior; das abas ao Início; no Início sai). Antes fechava o
  app em qualquer tela. Lógica em `v2/navegacao.js`; painel novo = `useVoltarFecha(fechar)` (`v2/voltarFecha.js`).
- **Perfil de saúde grava sozinho**; saiu o botão "Guardar perfil", que perdia as mudanças de quem saísse sem tocar nele.
- **Gráfico de gastos** com altura proporcional; **letras** com contraste de pelo menos 4,5 nos tons de texto; barra de baixo com 12 px.
- **Ficha:** a cor diz se é bom, médio ou a evitar; pouca fibra ou proteína fica cinza.
- Sem seta de voltar em Lista e Compras (já estão na barra), sem Perfil de saúde repetido no menu da conta e sem o total do mês atual
  repetido em Compras. Cada tela tem o nome do botão que a abre (Despensa, Receitas, Compras, Nome).

### Perfil, Despensa e Comparar (2026-12-23, aprovado com imagens; versão anterior: tag `v0.0.190.112`)

- **Perfil de saúde:** só o que está ativo (o × tira); "Adicionar" abre a lista com busca, com o que já se usou primeiro. Notas, idade/peso/altura
  (agora editáveis) e importar são três linhas. Saíram as abas Ativas/Desativadas/Adicionar, os contadores e o cartão com o nome repetido.
- **Despensa:** quadros como na Lista (ou linhas, na visão Nomes); tocar abre "Acabou" e "Ver o produto". Sugere o que veio no último talão
  e entra só o que se toca; vazia, sugere as últimas compras. Aceita produtos sem código de barras (migr. 107). "Ler código de barras"
  voltou a guardar na despensa: na v2 abria a ficha e não guardava nada.
- **Comparar:** escolhe-se entre o que a casa já comprou, por tipo; o que se lê pelo código junta-se à mesma escolha. Só entram produtos
  com código e tabela nutricional; o preço mostrado é o pago. Regras puras em `normaliza/compradosCasa.js`.

## Lista no centro: montar, comprar, terminar (2026-12-23, aprovado com imagens; versão anterior: tag `v0.0.190.114`)

Dono: "nosso uso atual do app está centrado na lista de compras"; "marcamos os produtos enquanto compramos para tirá-los da lista e
simplificar a visão do que falta".

- **O app abre na Lista.** Saiu a tela Início (repetia a lista). Promoções: em "Onde ir hoje?". Resumo do mês: em Compras. Conta: em Mais.
- **"O que falta?"** (mudou no mesmo dia, a pedido do dono): já não é uma tela com "Pronto". Os quadros estão por baixo da lista: até 120 produtos
  frequentes, por seção, com estrela dourada nos 15 mais comprados (2026-12-24: saiu o grupo "Já deve estar acabando"; os da merenda e os produtos de casa, higiene, pet, temperos, molhos, peixes, farinha, milho, maizena, farinhas de mandioca, de amêndoa e de linhaça, açúcar, azeite em spray, musli, cereais Frosties e integrais, chocolate em pó, chá, clara de ovo, aveia, amêndoas, alho, cebola e pimentão sempre à vista (`SEMPRE`), drágeas, cerveja, pouch proteico, pernil, pinsa, pão de Deus, pain au chocolat, burrata, castanha do Brasil, palmito, vinho e água das Pedras nunca; sem título nem legenda; Merenda (leite de 200 ml, achocolatado, suco de laranja), Temperos e especiarias, Higiene e Limpeza e casa são seções separadas (`grupoNaLista`); dentro da seção os parentes ficam seguidos, tabela `PARENTES`). O toque faz o quadro voar para a lista (`v2/voo.js`); o lugar fica vazio, e tocar nele desfaz.
  Com a lista fora da vista, uma faixa fixa mostra-a em miniatura. No mercado os quadros somem; "Juntar" volta a mostrá-los. Regras em `v2/montarLista.js`.
- **Desenho dos quadros** (2026-12-24, "melhora o design"; antes: tag `v0.0.190.134`): sem contorno nem "+", desenho num círculo da cor da seção, nome em tinta escura e com as mesmas maiúsculas,
  aviso da lista vazia baixo. O que já está na lista fica como lugar vazio, com o visto. Bloco no fim de `cartoon.css`.
- **No mercado**, a partir do primeiro produto marcado neste telefone: só o que falta, "Faltam 14" no topo, "Desfazer" até marcar o próximo, o marcado
  vai para o fim da lista, esmaecido (antes saía da vista; dono, 2026-12-23), e tocar nele devolve-o, a tela não apaga (`v2/telaAcesa.js`), sem campo de escrever nem régua. O marcado sai ao fim de 0,8 s sem toques
  (`PAUSA_ARRUMAR_MS`) para o quadro seguinte não fugir para debaixo do dedo. A seta ou o voltar do celular dão a lista completa.
- **Nomes curtos** (dono, 2026-12-23): revistos todos os produtos já comprados; "Leite Desnatado" → "Leite", "Croissant de Manteiga" → "Croissant", muçarela e parmesão ficam, os demais queijos são "Queijo" (um quadro só, como carne e fruta; sem escolha, o preço é o do gouda). Tabela `PEDIDO` em `normaliza/nomeLista.js`, só para mostrar. Figuras maiores nos quadros.
- **Toque longo** num item (0,5 s) abre os detalhes, também no mercado e no que já está no carrinho (dono, 2026-12-23).
- **"Terminei"** mostra o que faltou (fica na lista) e oferece ler o talão. Substitui "Tirar os riscados".
- Só na v2; a app Lista (`/lista`) fica como estava.

## "Carne", "Fruta" e sugestões por frequência (2026-12-23)

Dono: "qualquer carne na lista pode virar 'carne'; se tocar no botão podemos escolher qual é; se não tocar, simplesmente será 'carne'. Carne aqui em
casa significa bovina"; "o mesmo para fruta, a exceção de banana"; "gelo e caju frito compramos só eventualmente".

- **Um quadro para cada**, na lista e em "O que falta?". O que se escolheu lê-se por baixo ("maçã, pera"). "Qual carne?" / "Quais frutas?" é opcional.
- **Só a tela junta** (`juntarGerais` em `backend/src/normaliza/gruposLista.js`): os itens guardados continuam "Alcatra", "Maçã", com preço, promoção e baixa
  pelo talão. "Carne" ou "Fruta" sem escolha ficam sem preço, e saem com qualquer carne bovina ou fruta (menos banana) do talão.
- **Duas ou mais escolhidas**: ao marcar no mercado pergunta-se "O que você pegou?", para a pera não sair da lista por se ter pegado a maçã.
- À parte: hambúrguer, frango, porco, peru, cordeiro, carne moída que não diz ser bovina, fruta seca ou congelada.
- **Sugestões**: só compras dos últimos 4 meses (`normaliza/ritmoCompra.js`). A cadência pede 4 compras em 3 meses diferentes (na v2 só dá a quantidade); "O que vocês
  compram", 3 compras em 2 meses diferentes (ou o mesmo na lista). Vale também na app Lista, que usa as mesmas sugestões.

## Lista com sinal fraco e abertura dos dois apps (2026-12-26)
- O que se escreve ou dita fica guardado no telefone antes de ir ao servidor (`juntarNaLista` → fila); a v2 já não usa `/api/lista/lote`. Cada pedido da lista desiste ao fim de 15 s e volta a tentar.
- O service worker abre a página certa por domínio (`vite.config.js`): `lista.hal9klabs.com` abria o BigBag a partir da 2.ª vez.
