# Bigbag — Normalização de produto (análise de engenharia)

> Documento técnico para análise. Descreve o **problema** da normalização, as
> **dificuldades** reais encontradas, a **solução** adotada e os **problemas em
> aberto**. Sem segredos, credenciais nem dados de utilizador.
> Última atualização: 2026-06-08.
>
> **Ver também:** [`Taxonomia_Produto.md`](Taxonomia_Produto.md) — o **modelo-alvo**
> facetado (standards OFF/GS1/IFPS, níveis e coortes), com o iogurte grego como
> template. Este documento é o **estado atual**; esse é **para onde deve ir**.

## 1. O problema

O valor do Bigbag é comparar **o mesmo produto** ao longo do tempo e entre lojas
("onde está mais barato o leite?", "a banana subiu?"). Para isso, duas coisas têm
de ser resolvidas a partir de uma linha de talão:

1. **Identidade canónica** — reconhecer que `BOL DIGESTIVE AVEIA CNT 425GR` (Continente),
   `DIGESTIVE AVEIA` (Lidl) e `Bolacha Digestive` são **o mesmo produto**.
2. **Preço comparável** — `preco_por_base` em €/kg, €/L ou €/un, para que formatos
   diferentes (250 g vs 1 kg, pack de 6 vs 1 unidade) comparem na mesma escala.

A entrada é **hostil**: descrições abreviadas e inconsistentes, erros de OCR/VLM,
convenções diferentes por cadeia (posição do código de IVA, separador de multipack,
peso impresso ou não), marcas que aparecem ou não, e acentuação variável. Não há
EAN/código de barras nas linhas. É, na prática, um problema de *entity resolution*
sobre texto sujo — a parte mais difícil do sistema.

### 1.1 Os três níveis de NOME (decisão de design, 2026-06-08)

O mesmo produto físico tem **três nomes diferentes**, cada um com o seu papel — e
**confundi-los** é a raiz de boa parte da dívida de normalização. São níveis, não
sinónimos:

1. **Nome da nota** — `item.descricao_original`: a abreviatura do talão
   (`KETCH 500ML`, `IOG MYTHOS CNT EQ NAT LIG`). É o que se leu; varia por cadeia,
   é ruidoso. Serve de **entrada** da resolução, não de identidade.
2. **Nome do produto real** — a identificação **por EAN** (`produto_ean`), **com
   marca e tamanho** (ex.: *Ketchup* da **Heinz**, 500 g). É a identidade física
   exata. A **marca mostra-se ao NÍVEL DO ITEM** na app (o item comprado é de uma
   marca concreta), não no nome canónico.
3. **Nome normalizado** — `sku_normalizado.nome_canonico`: a **família genérica**,
   **partilhada por várias marcas e lojas** (ex.: *Ketchup*, *Iogurte Grego
   Natural*, *Queijo Grana Padano*). É o que agrupa para **comparar preços entre
   marcas**.

**Decisão: a marca NÃO entra no nome normalizado.** Pô-la lá *estraga* o nível 3 —
o nome canónico é partilhado, e cravar "Heinz" partia o "Ketchup" em tantos SKUs
quantas as marcas. A marca vive no **nível do produto real** (nível 2, por EAN) e no
item. O que o nome normalizado **mantém** é a **variedade / tipo que DEFINE a
família** (*Grego*, *Ligeiro*, *Grana Padano*, *Curado*…) — isso não é marca, é o
que distingue uma família da outra. Este modelo de 3 níveis alinha com o modelo
facetado-alvo (ver `Taxonomia_Produto.md` §4): o nome normalizado ≈ o **Produto
Mestre** genérico; marca/tamanho/EAN são **facetas do específico**.

## 2. Modelo de dados

```
item.descricao_original ──(resolução)──► sku_normalizado ◄──(cache)── sku_alias
                                              ▲
                          preco_por_base, taxa_iva (no item)
```

- **`sku_normalizado`** — o **produto canónico**:
  - `nome_canonico` — **sem marca e sem formato** ("a classe": é o que agrupa).
  - `marca`, `categoria`.
  - `unidade_base` (`un`/`kg`/`L`) — **autoritativa**: a unidade em que o produto
    compara (decisão de design "Fase 1"). Todos os itens do mesmo SKU usam-na.
  - `formato_valor` — formato fixo quando aplicável (ex.: 0,425 kg para um pacote
    de 425 g); `NULL` para peso variável (€/kg de balcão).
  - `nome_simplificado` — agrupamento grosseiro opcional (operador).
- **`sku_alias`** — cache `descricao_original → sku_id` (com `origem`: `llm`/`manual`).
  As descrições repetem-se muito; o alias evita re-canonicalizar. **A chave é a
  descrição LIMPA** (sem qtd/peso/preço/IVA) — senão o peso variável por compra
  fazia a mesma banana nunca reusar o alias (ver §4.1).
- **`item`** — guarda `descricao_original` (nome **limpo**; o ruído estrutural vai
  fora), `linha_peso` (peso de balcão, à parte do nome), `preco_por_base`
  (comparável; **sempre com IVA**), `taxa_iva`, **`peso_em_falta`** (produto a
  peso/volume sem peso na nota → `ppb=NULL` honesto, marcado p/ sair do €/kg), e
  **`ean`** (migração **027**) — EAN-13 do artigo quando o talão o imprime
  (cash-and-carry como o Makro, coluna "Nº Código Artigo"). **Validado pelo dígito
  verificador** antes de gravar; identifica o produto real (nível 2) **sem foto** e
  é enriquecido pelo OFF na ingestão.

**Tabelas de apoio aos 3 níveis de nome (§1.1) e à caracterização:**
- **`produto_nome`** (migração **024**) — guarda **todas as variantes de nome**
  vistas para um produto (chaveado por EAN): `origem` ∈ {`talao`, `canonico`, `vlm`,
  `off`}. Dedup por `(ean, nome)`. Alimenta o *matching* de descrições e serve de
  matéria-prima para **afinar o nome canónico**. Preenchida na identificação por
  EAN (`guardarNomes` em `routes/produto.js`) e por `scripts/backfill_nomes.mjs`.
- **`nome_sugestao`** (migração **025**) — fila de sugestões de nome canónico
  geradas por LLM (`sugerirNomeCanonico`) a partir das variantes; o operador
  **aplica/rejeita** na aba "Nomes" do `/admin`. Estado ∈ {`pendente`, `aplicado`,
  `rejeitado`}; `scripts/sugerir_nomes.mjs` gera em lote.
- **`produto_generico`** (migração **023**) — classificação por **SKU**: `tipo`
  (`fresco`/`processado`) + `nutricao` típica por 100 g **só para os frescos**
  (a dos embalados vem do rótulo/OFF, não se inventa). Preenchida por
  `caracterizarProdutoNome` (LLM) / `scripts/enriquecer_genericos.mjs`. Distingue,
  por SKU, o que precisa de foto/EAN do que já se conhece pela tabela de composição.

## 3. O pipeline (3 camadas + pós-processos)

### Camada 1 — Formato → `preco_por_base` (`formato.js`, determinística)
Faz parsing do formato/peso/contagem na descrição e calcula o €/base. Padrões, do
mais específico ao mais geral:
1. peso + €/kg impresso: `0,540 kg x 6,19 EUR/kg`;
2. peso sem unidades: `1,170 X 1,29`;
3. **€/kg ou €/L impresso em qualquer ordem** (apanha leituras mal formadas);
4. multipack `4X115G`, `6*1L`, `3*200ML` (aceita `x`, `×`, `*`);
5. formato simples `425GR`, `1,5L`, `2K`;
6. unidades/contagem: `16UN`, dúzias, ovos.

`precoPorBase(item, formato, unidadeAlvo)`: usa a **unidade autoritativa do SKU**.
Se o alvo é peso/volume mas a descrição não traz peso → devolve **`null`**
(incomputável honesto), em vez de um €/embalagem enganador.

**Peso estruturado na extração (2026-06-07):** o VLM passou a devolver `peso_kg` e
`preco_base_impresso` (€/kg) em **campos próprios** do JSON, em vez de colar o peso
no nome. `normalizarItens` reconstrói o `linha_peso` canónico desses campos — o nome
fica limpo na origem e o €/kg vem direto do talão (sem regex). Os caminhos regex
mantêm-se como rede de segurança (PDF-texto / retrocompatibilidade).

**Derivação por pacote fixo (`ppb.js`, `pacoteFixoFiavel`):** quando o produto é a
peso mas a linha não traz peso E o SKU é um **pacote fixo fiável** (`formato_valor`
real ≠1, **nunca** pesado ao balcão, sem marcador `KG`/`GRANEL` nem multipack na
descrição), deriva-se `€/base = preço / tamanho do pacote`. Recupera packs de peso
fixo (ex.: mirtilo 500 g → 10,30 €/kg) **sem** fabricar €/kg para itens pesados ao
balcão (banana, carne — esses ficam `peso_em_falta`).

### Camada 2 — Canonicalização por LLM (`canonical.js`) + pré-passos determinísticos (v2, 2026-06-10)
Texto-only (barato). Devolve `{ nome_canonico (sem marca/formato), marca,
categoria, unidade_base, confianca }`. **Antes do LLM correm três passos
determinísticos** (Fase A da `Analise_Fontes_Normalizacao.md`):
1. **Motor de busca interno** (`buscarCatalogo`, `resolverProduto.js`): o nome do
   talão procurado no catálogo (46,6k, incl. PD/Lidl sem EAN) por prefixo+IDF+gate
   de sabor+formato+prior da mesma cadeia → o produto real provável entra no prompt
   como pista (só com margem ≥0,05 sobre o 2.º nome distinto — genéricos ficam sem pista).
2. **Dicionário de abreviaturas** (`abreviaturas.js`): curadas + minadas dos pares
   validados (`minar_abreviaturas.mjs`) → pistas dirigidas (só as presentes na
   descrição); ambíguas (NAT=Natural|Natas) vão com as duas hipóteses.
3. **Marca determinística** (`marca.js`): marcador de cadeia (CNT/PD/ARO…) ou
   gazetteer (~3,5k marcas, blocklist+IDF contra falsos "Grainha"/"Pato") — quando
   bate, GANHA ao palpite do LLM e a proveniência fica em `sku.marca_origem`.
Guarda-corpos no prompt:
- **unidade_base por regra** (peso→kg, líquido→L, contado→un; na dúvida sólido a
  peso → kg);
- expande abreviaturas (`BOL`→Bolacha, `QJ`→Queijo, `M/G`→Meio-Gordo…);
- marcadores de cadeia (`CNT`, `PD`…) vão para `marca`, não para o nome;
- **corrige OCR óbvio** com conhecimento de produto (`OLO GIRASSOL`→Óleo de Girassol),
  mas **nunca inventa**: ilegível → confiança baixa; só números → `(desconhecido)`.

### Camada 3 — Resolução/Match (`matcher.js` → `resolverSku`)
Cascata determinística com **um** passo LLM opcional:
1. **alias exato** (cache) → instantâneo;
2. **canonicalizar** (Camada 2, com contexto da cadeia);
*(Desde 2026-12-20 corre antes o reconhecimento entre os produtos da casa — última secção. O passo 3 fica para quando a IA falha.)*
3. **candidatos** = SKUs com **a mesma marca + a mesma unidade** + formato compatível
   + **sem conflito de facetas** (`facetas.js`, v2: sabor/teor/dieta multilingue —
   morango≠baunilha, magro≠meio-gordo excluem POR REGRA; faceta **ausente** num dos
   lados nunca auto-casa: desce à banda do juiz — política do ausente, Taxonomia §11.3);
4. **similaridade** de nome = **Dice sobre tokens normalizados** (acentos/maiúsculas
   fora, stopwords removidas) + reforço de subconjunto;
5. **limiares**: ≥ 0,85 → match automático; 0,6–0,85 → **juiz LLM** confirma;
   < 0,6 → cria SKU novo. **Nome canónico idêntico** (normalizado) reutiliza sempre
   o SKU (mesma marca/unidade);
6. grava o **alias** para a próxima vez.

### Pós-processos
- **Auto-fusão** (`mergeNomesIdenticos`): funde SKUs com `nome_canonico`
  **normalizado idêntico** (acentos/maiúsculas fora) num só — mantém o mais usado,
  move itens e aliases. Corre na ingestão (filtrada aos nomes da nota) e no
  reprocesso; e global a partir do `/admin`.
- **Recompute** (`ppb.js`): recalcula `preco_por_base` respeitando a unidade
  autoritativa; **converte grossista (sem IVA) para o preço final** (× (1+taxa)),
  para Makro comparar com supermercados; **não sobrescreve** valores inferidos.
- **Auto-correção de outliers** (`autoCorrige.js`): se o `ppb` está ≫ a mediana do
  SKU e dividir por um pack plausível (÷6, ÷12…) o traz à faixa, corrige e marca
  `ppb_inferido` (reversível). Apanha packs não capturados (ovos à dúzia, leite 6×1L).
- **IVA por produto**: `taxa_iva` (lida do código + legenda do talão) +
  `fatura.precos_com_iva` (grossista distingue-se por aritmética, robusto a erro do LLM).

A correspondência **produto em linguagem natural → SKU** no tempo de **consulta**
(`queries.js`, `matchProduto`) passou a uma **cascata** (B2 + facetas, 2026-06-11):
1. **valor de faceta** no pedido ("iogurte **magro**", "grego de **morango**") →
   filtra pelas **colunas** do `produto_mestre` (`teor`/`sabor` canónicos) — apanha
   "…Natural **Ligeiro**" pela coluna `teor=magro`, que o nome nunca traria;
2. **termo amplo** ("laticínios", "bebidas") → `sku.grupo` (vocabulário fechado, B1);
3. **tokens-palavra** sobre os SKUs, com prioridade ao **substantivo-cabeça** —
   "leite" já **não** mistura "Doce de Leite";
4. **fuzzy** (Levenshtein) para typos/plurais; 5. `LIKE` substring só como último
   recurso (apanha itens ainda sem SKU, pelo nome cru do talão).

## 4. Dificuldades encontradas (casos reais)

A normalização foi endurecida caso a caso, ao **ver os dados**. As dificuldades
agrupam-se em três famílias:

### 4.1 Formato / preço por base (Camada 1)
- **Separador de multipack varia**: o Continente usa `6*1L`, não `6x1L`. O parser
  só aceitava `x`/`×` → ignorava o "6×" e dividia pelo formato errado (leite a
  **5,16 €/L** em vez de 0,86). Afetava todos os multipacks da cadeia.
- **Ordem do peso/€/kg**: leituras mal formadas do Lidl (`BANANA B kg x1,056 1,19
  EUR/kgEUR`) traziam o €/kg mas com o `kg` antes do número → o parser falhava.
- **Contagem depois do tamanho** (grossista): Makro `1LT 6` = caixa de 6×1L, com
  `quantidade=1`. Auto-parsear isto colide com itens tipo `350G 2` (onde a contagem
  já está no `quantidade`) → dupla contagem. Não há regra segura genérica.
- **Peso simplesmente ausente**: o talão **simplificado do Continente NÃO imprime
  o peso** de produtos a granel (`(A) BANANA 2,07`) — só o total. O €/kg é
  **estruturalmente irrecuperável** dessa fonte → hoje fica `peso_em_falta` (§5).
- **Pré-embalados sem peso**: `QUEIJO GOUDA 3,85` (Lidl) — queijo a peso vendido por
  embalagem, sem peso impresso → €/kg desconhecido (`peso_em_falta`).
- **Ruído no nome capturado** (resolvido): a descrição trazia qtd/peso/preço/IVA
  colados (`1 BANANA 2,880 kg`, `BANANA B kg x1,056 1,19 EUR/kgEUR`, `(A) IOG…`).
  Além de feio, **quebrava o cache de aliases** — o peso varia a cada compra, logo
  a mesma banana nunca reusava o alias e re-corria fuzzy/LLM. **Solução:**
  `limparDescricao` corre como passo final em `normalizarItens` (preserva o peso em
  `linha_peso` antes de o tirar) e a **chave do alias é a descrição limpa**. A nova
  extração estruturada já entrega o nome limpo na origem.

### 4.2 Unidade autoritativa errada (Camada 2) — **resolvido**
- A canonicalização **adivinhava mal a unidade**: classificou `DIOSPIRO MOLE 350 G`
  como `un` (fruta = "contado") apesar do peso explícito → €/un em vez de €/kg.
  A regra "peso → kg" perdia para o palpite "fruta = unidade" do LLM.
- **Correção (determinística-primeiro):** quando o formato traz **peso/volume
  explícito** (g/kg/ml/cl/L, incl. multipack `4X125G` = 500 g), o formato **ganha**
  ao LLM (`decidirUnidadeBase`). Volume → sempre L. Exceção: **categorias contadas**
  (ovos — onde `53-63G` é o calibre, não o pacote; sabonete) ficam `un`. Testado em
  `test/unidade.test.mjs`. Sem peso/volume no formato, mantém-se a unidade do LLM.

### 4.3 Identidade / duplicados (Camadas 2-3 + fusão)
- **Fragmentação por marca**: o `matcher` filtra candidatos por **mesma marca**
  (filtro duro). Mas o `nome_canonico` é *brand-agnostic* por design. Resultado:
  "Maçã Gala" (sem marca) e "Maçã Gala" (marca Nacional) tornam-se **SKUs separados**
  — o mesmo produto, dois registos. Há uma tensão de design: a Camada 3 fragmenta
  por marca; a auto-fusão (por nome) consolida. Em regime estável dependem uma da outra.
- **Variantes de acento/grafia**: "Maca Gala" vs "Maçã Gala" (sem til/cedilha de OCR).
  Mitigado: `normalizarNome` tira acentos, logo a fusão junta-os.
- **Não-determinismo do LLM**: a Camada 2 pode devolver nomes/marcas ligeiramente
  diferentes para a mesma descrição em momentos diferentes → cria duplicados.
- **Reprocesso sem fusão (regressão)**: um reprocesso em lote re-canonicalizou todas
  as notas mas **não chamava a auto-fusão** (só a ingestão chamava) → criou **38
  grupos duplicados (50 SKUs)** de uma vez ("Maçã Gala", "Ovos", "Rúcula"…). Corrigido.
- **Match na consulta por substring**: `LIKE '%leite%'` apanha "Doce de Leite" e
  "Leite Achocolatado" ao perguntar por "leite". Valores certos por item, mas
  **produtos misturados**.
- **Faturas duplicadas por nome/data mal lidos** (resolvido): o VLM leu o Mercadona
  como "Irmadona" e errou a data → a mesma compra entrou **duas vezes** (a dedup
  antiga era por `loja_id`+data+total). **Solução:** dedup robusta em `persist.js` —
  `cadeia + total + nº de itens`, confirmada por **sobreposição de preços**
  (`sobreposicaoPrecos`, tolera ±0,02 de OCR). Forte porque, com itens a peso, dois
  trajetos reais quase nunca dão o total exatamente igual.

### 4.4 IVA (transversal ao preço comparável)
- O **grossista (Makro) imprime preços SEM IVA**, somado no fim; supermercados com
  IVA. Comparar €/kg dos dois é enganador. E o código de IVA por linha **varia por
  cadeia** e o **mesmo símbolo significa taxas diferentes** ("A"=6% no Continente,
  23% no Lidl) → tem de ser resolvido pela legenda de cada talão.

## 5. Soluções adotadas

- **Camada determinística onde dá** (formato, similaridade, fusão, auto-correção):
  testável, sem custo de LLM, sem não-determinismo. O LLM só faz o que só ele faz
  bem (interpretar texto livre, desambiguar).
- **Alias-cache**: a esmagadora maioria das linhas resolve-se instantânea e
  deterministicamente; o LLM só corre para descrições novas.
- **Unidade autoritativa por SKU** + **recompute**: garante base comum; o operador
  corrige a unidade no `/admin` e recalcula todas as compras do produto.
- **Unidade determinística-primeiro** (`decidirUnidadeBase`): o peso/volume explícito
  do formato ganha ao palpite do LLM (com exceção de categorias contadas) — ver 4.2.
- **Confiança do mapeamento por via** (`sku_alias.confianca`, 0–100: manual/fusão 100,
  match 90, juiz 75, SKU novo 60): guardada **no alias** (durável, sobrevive a
  reprocessos). Alimenta a **aba Revisão** do `/admin` — worklist do pior para o melhor
  (itens sem SKU + mapeamentos de baixa confiança), tornando a curadoria dirigida por
  dados em vez de caça aleatória. Limpeza de SKUs órfãos (0 itens, sem alias manual)
  corre no fim de cada reprocesso.
- **Sinais honestos, não números forçados**: `preco_por_base = null` + **`peso_em_falta`**
  quando o produto é a peso mas a nota não traz peso (em vez de assumir 1 kg ou um
  €/peça enganador); `(desconhecido)` quando a descrição não tem produto;
  `needs_review` quando a reconciliação não bate.
- **Nome limpo na origem + chave de alias limpa**: `limparDescricao` tira qtd/peso/
  preço/IVA do nome (preservando o peso em `linha_peso`); o alias passa a reusar. A
  extração estruturada (`peso_kg`) entrega o nome já limpo.
- **Derivação de €/kg por pacote fixo** (`pacoteFixoFiavel`): para packs de peso fixo
  sem peso na linha (mirtilo 500 g), deriva do tamanho do pacote — nunca para itens
  pesados ao balcão (evita €/kg fabricado).
- **Dedup robusta a leituras erradas**: `cadeia + total + nº de itens` + sobreposição
  de preços — apanha duplicados mesmo com nome de loja ou data mal lidos.
- **Peça cortada a peso → kg**: `decidirUnidadeBase` força kg para "partido/partida/
  metade/granel" (mamão partido), para o €/kg ficar `null` honesto em vez de €/peça.
- **Auto-fusão por nome normalizado** (acentos fora) na ingestão **e no reprocesso**
  (corrigido), + fusão global no `/admin`.
- **Auto-correção de outliers** por mediana do SKU (≥3×) com divisão por pack
  plausível, marcada como inferida e reversível.
- **IVA por produto**: a extração lê o código + a legenda do talão e devolve a
  **taxa por item**; um **guarda aritmético** decide se o IVA é somado (grossista)
  comparando a reconciliação com e sem IVA — robusto a o LLM ler a tabela
  informativa como IVA-somado. `preco_por_base` fica **sempre com IVA**.
- **Nome canónico afinado pelas variantes** (3 níveis, §1.1): o LLM
  (`sugerirNomeCanonico`) propõe o **melhor nome GENÉRICO** (PT, **sem marca**, com
  o tipo/variedade que define a família) a partir de todas as variantes de
  `produto_nome`; o operador aplica/rejeita na **aba "Nomes"** do `/admin`. A
  aplicação tem **guarda anti-colisão** (recusa se o nome sugerido já existir noutro
  SKU — não duplica). A geração ignora SKUs já rejeitados.
- **EAN da linha do talão como identidade forte** (migração 027): quando a cadeia
  imprime o EAN na linha (Makro), `item.ean` identifica o **produto real** (nível 2)
  sem foto e é enriquecido pelo OFF na ingestão (`enriquecerEansFatura`).
- **Validação de EAN pelo dígito verificador** (`eanValido`, GTIN-8/12/13/14): todo
  o EAN — lido da linha, do scanner, do VLM ou da foto — passa pela soma de
  controlo antes de gravar. Apanha leituras erradas (1.º dígito 4→2…) **sem
  internet** e evita produtos-fantasma. EAN que falha a soma é rejeitado e
  assinalado (`ean_rejeitado`).
- **Limpeza de marca** (`limparMarca`, frontend): o OFF lista várias marcas por
  vírgula, incluindo a **holding** (`Continente, Continente Seleção, SONAE`). Tira a
  holding (lista `MARCAS_HOLDING`) e fica com a **1.ª marca real** — para a marca
  mostrada ao nível do item ser a do fabricante, não o grupo.
- **Caracterização fresco/processado por SKU** (`produto_generico`): o LLM
  classifica o produto pelo **nome** (fresco vs. embalado) e, para os frescos, dá a
  **nutrição típica** por 100 g (das tabelas de composição) — dispensa foto/EAN para
  a parte conhecida; os embalados ficam com nutrição a `NULL` (vem do rótulo).
- **Operador no ciclo** (`/admin`): renomear, associar/dissociar descrições (alias
  `manual`, confiança máxima), fundir, definir unidade, editar quantidade/peso,
  ver outliers de preço, e **aprovar nomes canónicos** (aba "Nomes"). A correção
  humana alimenta a cache de imediato.

### 5.1 Identificação por EAN — worklist "por identificar" (2026-06-09)
Para a worklist de produtos a identificar (embalados sem EAN, não-frescos), um item
**sai da lista** quando: (a) tem `item.ean`; (b) a mesma descrição+cadeia já tem ficha
por EAN **ou** por foto/VLM/OFF (captura só-fotos também resolve); ou (c) **reuso entre
cadeias pelo MESMO EAN** — a descrição do talão está ligada a **um único EAN** em
`produto_nome` (nome↔EAN). É o critério do *mesmo EAN*, **não** de marca/SKU: "CARLSBERG
LATA" e "...TP" têm EANs distintos (cada um resolve o seu); nomes genéricos ligados a
**vários** EANs (LEITE MEIO GORDO, IOGURTE GREGO = marca-própria diferente por loja)
ficam na lista (ambíguos). Foram **descartadas** duas heurísticas frouxas (só-SKU;
marca-no-nome) que escondiam produtos diferentes.
- **Carimbar EAN** (`scripts/carimbar_ean.mjs`, idempotente): grava `item.ean` nas linhas
  sem EAN cujo nome liga a um EAN único em `produto_nome` (nome idêntico → mesmo produto).
- **Merge de SKU** (`/skus/merge`) passou a preservar `sku_alias`+`produto_nome`+
  `produto_ean`+genérico — os nomes de talão ficam ligados ao SKU que fica, matching futuro intacto.
- **EAN à mão** na **aba Itens** do `/admin`: define/limpa `item.ean` (valida dígito
  verificador + enriquece a ficha por OFF/catálogo).

### 5.2 Categoria de exibição — taxonomia de FAMÍLIAS PT (`normaliza/familia.js`, 2026-06-27)

A categoria que o utilizador VÊ (ficha, lista, despensa, planilha de export) deixou de ser a
string crua do OFF/loja (muitas vezes ES/multilíngue) e passou a ser sempre a **família PT**.
Ordem de resolução (em `consolidarProduto` e no export, mesmas funções):
`família` (rótulo específico) → `conserva` → `grupo` (corredor, rótulo PT) → balde de
não-alimentar (**"Cozinha e utilidades"** alumínio/película/moldes/sacos · **"Casa e
utilidades"** resto). **Nunca** a string estrangeira crua.

**Famílias por grupo** (`FAMILIAS` em `familia.js`; o `grupo` é o corredor/lente-de-loja, a
`label` é o que se exibe):
- *mercearia*: Massa · Arroz · Cereais · Leguminosas · **Conservas de Peixe** · **Conservas
  Vegetais** · Molhos e Condimentos · **Azeite** · **Óleo** · Especiarias e Temperos ·
  Farinhas/Açúcar · **Café** · **Chá e Infusões**.
- *laticínios*: Iogurtes · Queijos (inclui cottage/burrata/mascarpone/cream cheese) · Leite ·
  Manteiga e Margarina · Natas e Cremes · Requeijão · **Ovos**.
- *doces*: Chocolates · Bolachas e Biscoitos · Cacau e Achocolatados · Gelados · Doces e
  Compotas · Bolos e Sobremesas.
- *bebidas*: Sumos e Néctares · Refrigerantes · Água · Cervejas · Vinhos.
- *carne*: **Charcutaria** (enchidos/fiambres, distinta do fresco) + **ESPÉCIE** (Frango ·
  Boi · Porco · Peru · Pato · Cordeiro · Misto). Cortes sem espécie no nome → grupo "Carne".
- *peixe*: por **ESPÉCIE** (Salmão · Bacalhau · Atum · Pescada · Dourada · Robalo · Sardinha ·
  Cavala · Polvo · Lulas e Chocos · Marisco · Truta); a **conserva de peixe** só dispara com
  indicador de enlatado (em lata/conserva/óleo/azeite/água/tomate/escabeche) — senão é a
  espécie FRESCA ("Bife de Atum" → Atum, não "Conservas de Peixe").
- *frutas*: **Frutas** vs **Vegetais** (separados; o grupo continua "frutas").

**Guards gerais** (`familiaPorNome`, leftmost-wins; cada um é uma REGRA, não um caso):
1. **Conserva ≠ fresco**: peixe/carne em lata/conserva/óleo/azeite e fruta "em calda" →
   conservas (mercearia), nunca o corredor do fresco. Aplicado também em `grupoDeTexto`
   (gate do golden; ver §conservas no histórico de commits).
2. **"manteiga" variedade**: "abóbora/feijão/alface/pera manteiga", "butternut" ≠ a
   manteiga-lacticínio (só conta como cabeça).
3. **Cabeça preparada** (`RE_CABECA_PREPARADO` + `FILL_PREPARADO`): pão/croissant/empada/
   pizza/folhado (com "mini/maxi" à frente) → o recheio (carne/manteiga/queijo) é ignorado;
   `FRASE_GRUPO` manda croissant/brioche/baguete → padaria mesmo com "manteiga" no nome.
4. **"massa de alho/pimentão/tomate…"** = pasta-tempero, não massa alimentícia.
5. **"Peito"/"Pechuga" sem espécie → Frango** (espécie prototípica do peito); qualquer
   espécie explícita ("Peito de Peru/Vaca") casa primeiro.
6. **Espécie casa o ANIMAL, não o corte** — "Bife/Lombo de Atum" fica peixe (bife/lombo
   ficaram FORA do grupo carne por colidirem com peixe).

Tudo determinístico e PARTILHADO front/back; gate no golden (`grupoDe`/`grupoDeNome`) +
testes próprios de família (`test/familia.test.mjs`). A planilha de export usa exatamente
estas funções → o que está na app e na planilha bate.

### 5.3 Quantidade/tamanho — ARMAZENAR canónico, FORMATAR na borda (dono, 2026-06-28)

Princípio: **a quantidade guarda-se sempre na mesma unidade** — peso em **gramas**, volume em
**mililitros**, contagem em **un** — para a comparação interna ser trivial (não há que converter
kg↔g ou L↔cl ao comparar). A unidade "amiga" (kg/L) só aparece na **exibição**.

- **Escrita/armazenamento (`limparQuantidade` em `normaliza/fichaEan.js`):** corre no fusor e
  normaliza tudo para canónico — `1 kg`→`1000 g`, `0,25 kg`→`250 g`, `25 cl`→`250 ml`, `1 L`→
  `1000 ml`, `500 mg`→`0,5 g`. Também extrai a 1.ª medida válida de strings sujas (parênteses de
  breakdown `(6x125g)`, `neto`/`bruto`, `Unidades`/`teabags`, letra colada `150 ge`/`25 cle`).
  `produto_ean.quantidade` e `base_local.quantidade` ficam ambos canónicos.
- **Exibição (regra: ≥1000 g → kg, ≥1000 ml → L; abaixo fica g/ml):**
  - Backend: `formatarMedida` (em `fichaEan.js`) aplicado no `/info` (`consolidarProduto`) →
    a ficha online já vem amiga (`1000 g`→`1 kg`).
  - Frontend: `fmtTamanho` (em `v2/AppV2.jsx`) em TODOS os pontos onde o tamanho aparece
    (listas, ficha, sugestões). É **agnóstico à unidade de entrada** e **idempotente** — formata
    tanto o canónico como qualquer valor legado da `base_local` (`0,25 kg`→`250 g`) sem precisar
    de re-limpar a tabela.
- **Planilha de export:** mantém-se em **g/ml puros** (não aplica a regra ≥1000) — é uma tabela de
  COMPARAÇÃO, não de leitura individual; tudo na mesma unidade facilita ordenar/comparar.
- **Casos que ficam como estão:** bare-numbers sem unidade ("250", "500") e comprimentos ("80 m",
  rolos de alumínio) — não são peso/volume.

## 6. Problemas em aberto

1. ~~**Unidade adivinhada errada**~~ **resolvido** (ver 4.2): peso/volume explícito
   no formato força kg/L (`decidirUnidadeBase`), com exceção das categorias contadas.
   O iogurte `4×125 g` **não** era ambíguo — é 500 g → €/kg (o parser já multiplica).
   Resíduo: a lista de "categorias contadas" é uma heurística curta de palavras-chave
   (ovos, sabonete); itens contados raros com peso impresso podem precisar de a estender.
2. **Fragmentação por marca** vs `nome_canonico` brand-agnostic: a tensão entre o
   filtro-duro-de-marca (Camada 3) e a fusão-por-nome obriga à auto-fusão como
   muleta. Repensar se a marca deve ser filtro duro (talvez só para embalados, não
   para produto a granel/fruta).
3. **Quase-duplicados** (nomes parecidos mas **não** idênticos): "Maçã Gala" vs
   "Maçã Royal Gala", "Iogurte Grego" vs "Iogurte Grego Natural". A auto-fusão (nome
   idêntico) não os apanha — e fundir por similaridade automaticamente arrisca juntar
   produtos diferentes. Fica para fusão **manual** no `/admin`.
4. ~~**Match na consulta por substring** (`LIKE '%termo%'`)~~ **resolvido (2026-06-11):**
   `matchProduto` em cascata (facetas-colunas → grupo fechado → tokens-cabeça →
   fuzzy → LIKE só em último recurso) — "leite" já não mistura "Doce de Leite",
   "iogurte magro" casa pela coluna `teor`. Embeddings ficam para se o resíduo o
   justificar (Fase C), mas o token+faceta cobre o caso comum sem custo.
5. **€/kg irrecuperável na origem** (mitigado): lojas que não imprimem €/kg
   (Mercadona/Aldi a granel) e pré-embalados a peso sem peso impresso. Investigação
   (2026-06-07): re-ler as notas recuperou **só 1 item** — o resto é mesmo ausência
   na fonte (causa 1), não perda de extração. Hoje: itens a peso sem peso → `null` +
   **`peso_em_falta`** (fora do €/kg, honesto); packs de peso fixo recuperados por
   `pacoteFixoFiavel`. Resíduo: peças variáveis (mamão partido) ficam sem €/kg — o
   operador pode escrever o peso à mão. Enriquecer pela web: rejeitado (preço atual ≠
   histórico, matching frágil, ToS).
6. **Não-determinismo do LLM na canonicalização**: ainda pode introduzir variantes;
   a auto-fusão e a cache amortecem, mas não eliminam.
7. **Dependência da qualidade da leitura (a montante)**: a normalização só é tão boa
   quanto a extração; muitos €/kg estranhos vêm de erros de formato/quantidade na
   leitura, não da normalização em si.

### ⚠️ Calibração
As observações vêm de uma amostra **pequena e benigna** (utilizador único, fotos
cuidadas, quase só Continente/Lidl/Pingo Doce, sobretudo PDFs). Num cenário público
(volume, fotos descuidadas, muitas cadeias) vários destes problemas agravam-se.
**Re-medir com dados reais antes de fechar qualquer decisão.**

## Regras do €/base acrescentadas em 2026-12-15
- **Várias embalagens iguais:** 2 caixas de 12 = 24 unidades (antes dividia só por 12 e o €/un saía a dobrar).
- **Peça impressa como peso:** "15 kg x 0,15 EUR/kg" num produto vendido à unidade → 0,15 € a peça, só se a conta bater com o valor pago (`precoPecaImpresso`).
- **Valor inferido não congela:** quando a unidade do produto muda (edição ou fusão), o `ppb_inferido` é limpo e o item recalculado.
- **€/kg ou €/L impresso no talão é facto:** a correção automática de embalagens não lhe toca.
- **Fusão de produtos = `fundirSku` (`matcher.js`)**, única para o botão do /admin e para a automática.
- **"Fruta" e "legumes" nas perguntas de gastos** usam a família (`familia.js`), não o corredor, que junta os dois.

## Unidade de comparação: caixas, pesos e embalagens iguais (2026-12-15)

- **Contados são sempre `un`:** ovos, cápsulas, sacos do lixo, sabonete em barra (`comparaPorUnidade`, `formato.js`), diga a IA o que disser. "Com ovo", "clara de ovo", "ovo/sabonete líquido" não contam: são a peso/volume.
- **Caixa sem contagem → sem €/unidade** (`vendidoEmCaixa` + `peso_em_falta`), nunca o preço da caixa como se fosse o da unidade.
- **Contagem em falta na ficha → a dos catálogos pelo mesmo EAN** (`conteudoDoCatalogo`; "1un" é omissão; em desacordo, null).
- **Linha sem código de barras herda o conteúdo** de outra compra com a mesma descrição, SKU e cadeia, a preço semelhante (±50%), se as identificadas concordarem (`IRMA`, `ppb.js`). Não herda da etiqueta da balança da loja (código 2… com o valor pago dentro, `ETIQUETA_DE_PESO`): esse peso é só daquela peça.
- **O conteúdo aprende-se depois da compra:** `refrescarPpb` corre após cada talão, só em linhas sem €/base ou com o preço da embalagem.
- "4*200" com ficha de 200 ml multiplica pelas 4 peças; "1OUN" = 10 un; "025 LT" = 0,25 L; "OVO … DZ" = 12.
- Reparação do histórico: `scripts/corrigir_unidades.mjs` (ensaio por omissão; `--aplicar` grava e guarda cópia). Tetos conhecidos: feijão preto do Pingo Doce/Aldi, sacos do lixo sem contagem e Nicola Mundi ficam sem preço por unidade até alguém ler o código de barras.

## Lista: secção e preço de itens nunca comprados (2026-12-16)

Caso: "Creme de barbear" escrito à mão caía em *Outros* e *sem preço*.

- **Secção pelo nome:** `ehHigiene` (`categoria.js`) reconhece higiene, beleza e limpeza por CLASSE de produto, antes da
  palavra-cabeça ("Água de colónia" não é bebida). Auditado contra 33,5 mil alimentos: só marca artigos de limpeza mal rotulados.
- **Secção pelo catálogo** (`referenciaCatalogo.js`): quando nem o nome nem o histórico a dizem, os produtos do mesmo tipo
  (mesma cabeça + todas as palavras) votam no corredor onde a loja os arruma. Vota-se por secção, não pelo nome do corredor;
  mínimo 4 produtos e 60% de consenso. O departamento manda sobre as palavras mais fundas do caminho.
- **Preço aproximado** (mesma busca): mediana desses produtos, "~", nunca no histórico; sem consenso fica "sem preço".
- **Casamento com o histórico:** uma raiz curta já não casa ("Granola" ≠ presunto "Gran Reserva") e comida não herda de
  limpeza ("Vinagre" ≠ "Vinagre de Limpeza").

## Cupão da compra espalhado pelas linhas (2026-12-16)

O Lidl Plus aplica um cupão ("−10 € numa compra de 30 €") baixando TODAS as linhas na mesma proporção, impressas como
"Promoção Lidl Plus". Não é promoção de produto: `separarCupao` (`ingest/reconcile.js`) reconhece a taxa igual em ≥80% das
linhas (mínimo 4), repõe o preço e põe o valor em `fatura.desconto_global`, como o Desconto Cartão do Continente. Uma linha com
desconto maior tem promoção própria, que fica nela (framboesa: −1,00 €). Talões antigos: `scripts/separar_cupao.mjs`.

## Nomes do Brasil e de Portugal para o mesmo produto (2026-12-16)

A casa escreve "Abobrinha" e "Brócolis"; talões e catálogos dizem "Curgete"/"Courgette" e "Brócolos". O mesmo para suco/sumo, abacaxi/ananás, berinjela/beringela e açougue/talho. A tabela `REGIONAIS`
(`categoria.js`) leva todas as grafias à forma dos talões, só para COMPARAR (o nome mostrado fica como foi escrito): secção,
preço, perguntas, busca no catálogo, junção de repetidos na lista e risco pelo talão. Ao contrário dos `SINONIMOS` (só
matching), entra também em `chaveItemLista`. Só pares inequívocos: "presunto" e "pimentão" mudam de produto entre países.

## Secção pelo TIPO do produto (2026-12-16)

Regra do dono: classifica-se o **produto em si**, não o que foi comprado. "Creme dental" é higiene, seja qual for a marca, o tamanho ou a embalagem.

- **Tabela:** `backend/src/normaliza/tiposProduto.js` (tipo → grupo; juízo humano, com data de revisão). Para ensinar um tipo novo, acrescenta-se aí, no singular.
- **`grupoPorTipo(nome)`** (`categoria.js`) casa o INÍCIO do nome e ganha a frase mais longa ("leite de coco" vence "leite"). Exceções por classe: para animais → outros; congelado no nome → congelados; fruta seca, moída, em calda → mercearia; frutos secos com chocolate → doces; bife/lombo/hambúrguer de peixe → peixe.
- **Na lista**, o tipo vence a secção do SKU comprado. **No SKU** (`grupoDe`) só a categoria de loja "Congelados" passa à frente, porque é o estado físico.
- **Convenções:** fruta seca, frutos secos, sementes e especiarias = mercearia; pastelaria individual e salgados de balcão = padaria; bolos e tartes = doces; gelados, gelo e pizza = congelados; "atum" sozinho = lata (mercearia).
- **Testes:** `tiposProduto.test.mjs` e o golden. Auditoria feita sobre os 807 SKUs.

### Auditoria de preços e unidades das compras (2026-12-16)
Revistas as 2.387 linhas compradas. Regras que ficaram (gerais, com testes em `unidadeCaixa`/`normalize`):
- **Pack de garrafas = N unidades soltas** (`pecasDaLinha`, `formato.js`): "LEITE 6*1L 5,16" continua com `quantidade`=1 (uma embalagem, contrato da extração), mas a lista e o talão mostram 6 × 0,86. Só peças de ≥0,9 L; as minis (6×200 ml) são um pacote. Sem "6×" no nome, usa-se o €/L já deduzido. Ovos contam-se em dúzias (caixa de 24 = 2).
- **Contagens que passaram a ser lidas:** `1LT*6`, `10 CAP`, rolos `9R`/`4R 2F`/`2=4`, wraps `6X25 CM`, `120+30G`, `LATA 33`. Papel higiénico e rolos sem nº de rolos ficam SEM preço por unidade.
- **Peso que não é peso:** valor copiado para o peso ("3,37 kg" = 3,37 €) ignora-se; "16,000 X 0,15" são 16 pães.
- **Auto-correção de packs** não mexe em doses < 0,5 com tamanho impresso.
- **Preço por embalagem da Makro** na lista passa a incluir o IVA, como o €/base já incluía.
- ⚠️ Não recalcular o €/base de todas as linhas às cegas: ~170 têm valor conferido/deduzido que as regras sozinhas apagariam.
- **Pesagem colada à linha de cima** (Aldi imprime o peso antes do produto): desce para o produto cujo valor bate (`realinharPesos`).

### Habituais na forma geral (2026-12-16)
Fruta e legumes sugerem-se sem a variedade ("Ameixa Roxa" → "Ameixa", "Tomate Cacho" → "Tomate"): `frescoGeral` em
`src/nomeGeral.js`, só quando todas as palavras a mais são variedade conhecida (Batata Doce e Tomate Cherry ficam). A folha
Habituais (`/api/habituais`, `src/habituais.js`) junta as variedades num só hábito e mostra o preço por kg no que é pesado.
O histórico e os talões mantêm o nome completo. "PACK 18-36" de papel higiénico conta 18 rolos (o talão cobra 18 × 0,383).

### Folha "N formas": uma só medida (2026-12-16)
`src/precoVariantes.js`: se nada ali se vende solto, todas mostram o preço de uma embalagem (com o tamanho quando o talão o
diz); se há algo pesado ao balcão (≥30% das compras com "x kg × €/kg"), todas as que têm €/kg conhecido mostram €/kg. Sem
peso conhecido fica o preço da embalagem — nunca se inventa o €/kg. Ovos à dúzia.

### Marca e tamanho nas "formas" (2026-12-16)
`src/marcaCompra.js`: uma forma = produto + marca. A marca vem da COMPRA (ficha do EAN, senão o que o talão imprime), nunca do
SKU, que por vezes junta marcas; sem marca, separa-se pela loja e não se inventa. Fruta, legumes e o que se pesa ao balcão ficam
numa forma só. Escolher uma forma põe a marca no nome do item ("Ketchup Heinz") e o preço da lista passa a contar só as compras
dessa marca (`RESOLVER_V` 16). Tamanho: valor pago ÷ €/base, senão a ficha. No leite simples a marca não
importa (`MARCA_INDIFERENTE`): uma forma só.

### Reconhecer entre os produtos da casa (2026-12-20)
**Problema:** a IA dava um nome sem ver os produtos que já existem, e o matcher só procurava na MESMA marca e unidade, apesar de o SKU ser sem marca (§1). Resultado: um terço dos nomes confirmados à mão dava produto repetido ("AMORA 125 G" → "Framboesas" novo, com "AMORA" já ligada).
**Agora** (`src/normaliza/produtosDaCasa.js`, limiares em `REGRAS`):
1. mesmo nome, só muda o tamanho ou a pontuação → mesmo produto, sem IA (alias `regra`). Não se aplica se os tamanhos diferem mais de 1,5× (feijão 500 g seco ≠ 260 g cozido) nem se a casa já ligou esse nome a dois produtos;
2. 12 candidatos por semelhança com todos os nomes de talão já ligados (o certo está nos 15 primeiros em 99% dos casos; sabor/teor/dieta em conflito ficam fora);
3. a IA escolhe um ou "nenhum". Se o nome escolhido é diferente do que leu, o `modelConfirma` (outra família) responde à mesma pergunta, às cegas; desacordo → produto novo. Sozinho, o modelo barato juntava demais (sal grosso → sal fino);
4. IA em falha → regra antiga (marca + unidade).

**Medido** (`scripts/avaliar_reconhecimento.mjs`: esconde um nome e pergunta de novo; não grava produtos). Caminho completo em 160 nomes não usados antes:

| | certo | repetido | juntou errado |
|---|---|---|---|
| 110 confirmados à mão, antes | 71 | 32 | 7 |
| 110 confirmados à mão, agora | 97 | 8 | 3 (+2 falhas de IA) |
| 50 ligados pela IA antiga, antes | 46 | 2 | 2 |
| 50 ligados pela IA antiga, agora | 43 | 0 | 7 |

O segundo grupo favorece o método antigo (o "certo" foi ele que o deu, nunca confirmado) e parte dos 7 são repetidos já existentes (Gorgonzola Picante / Queijo Gorgonzola Picante). **Limite conhecido:** variedades ("Café Brasil" → Café Moído) ainda podem juntar-se ao genérico.
**Saldo baixo no OpenRouter:** sem `max_tokens` cada chamada reserva o custo da resposta máxima e várias ao mesmo tempo dão 402; `chatCompletion` aceita `maxTokens`.

### Menos IA por talão (2026-12-22)
Perguntar os nomes novos era ~70% do custo de um talão, quase tudo na 2.ª opinião do `claude-sonnet-5`.
- **2.ª opinião = `claude-haiku-5.5` sem raciocínio** (`modelConfirma` / `esforcoConfirma`), também na ligação ao catálogo. O sonnet-5
  continua só a reler nomes na FOTO (`modelVerificacao`). A pensar, os modelos baratos rejeitam produtos certos: não ligar o raciocínio.
- **Nomes lidos em lotes de 12** (`canonicalizarLote`): as regras do pedido pagam-se uma vez. Cada resposta repete a descrição que leu e só
  conta se bater com a linha; o que faltar ou falhar pergunta-se sozinho. A escolha entre produtos da casa continua uma a uma (quase todo o
  pedido são os candidatos: juntar poupava pouco).

2.ª opinião, 320 nomes, mesma 1.ª escolha para todos:

| | certo | repetido | errado | por pergunta |
|---|---|---|---|---|
| sonnet-5 (antes) | 279 | 27 | 13 | $0,0025 |
| **haiku-5.5 sem raciocínio** | 285 | 27 | 8 | ~$0,0001 |
| haiku-5.5 a pensar | 266 | 49 | 4 | $0,0002 |
| gpt-6-luna sem raciocínio | 280 | 33 | 7 | ~$0,0001 |
| mistral-small-2603 | 286 | 22 | 12 | $0,0001 |

Leitura dos nomes, 300 nomes com as pistas reais, caminho completo: um a um 269 e 266 certos, 13 e 13 errados (duas passagens);
em lotes de 12, 269 e 270 certos, 12 e 13 errados, por ~$0,0002 em vez de $0,00045 por nome. Lotes de 25 poupam pouco mais e demoram o dobro.
Ligação ao catálogo (`ligar_catalogo.mjs --avaliar`, 181 nomes): sonnet-5 109/111, haiku-5.5 107/109; os 2 erros são os mesmos.

### Geral na lista, detalhe na compra (dono, 2026-12-20)
Na lista escreve-se "ovos", "papel higiênico", "chocolate", "café"; na compra guarda-se o que muda o preço.
- **Compra** (`src/normaliza/detalheCompra.js`): classe do ovo, nº de folhas do papel (higiênico, guardanapo; o rolo de cozinha é sempre de 2 folhas, só se separa se disser outro número) % de cacau e ave "do campo" (mais cara que a normal; o talão pode dizer só "COXAS CAMPO") separam produtos. O detalhe lê-se do talão por regra e entra no nome ("OVOS M …" → "Ovos Classe M"); detalhe diferente, ou dito só de um lado, nunca é o mesmo produto. Talão que não diz a classe fica "Ovos".
- **Lista** (`formaLista` em `src/nomeGeral.js`): sugestões, habituais e cadência juntam tudo no pedido geral. Só corta quando todas as palavras a mais são detalhe conhecido: chocolate culinário continua a ser outro pedido. **Café, café em cápsulas, café descafeinado e café solúvel são pedidos diferentes** (`tipoCafe`; combinam-se: cápsulas descafeinadas e solúvel descafeinado são pedidos próprios): um não dá o preço nem a promoção do outro, e a compra de um não risca o outro da lista. O mesmo na padaria (`mesmoPedido`): o pacote de peças pequenas/industriais não dá o preço a "croissant" nem o risca, só a quem pede o pequeno. O que a casa escreveu não se altera. As promoções continuam a comparar com a variante comprada. O preço da lista sai das 3 últimas compras do PEDIDO (não de cada variante); se nenhuma tem €/base conhecido, vale a última dos 6 meses que o tem.
- **Curadoria dos nomes guardados:** repetidos juntam-se com `fundirSku`, só com a aprovação do dono e com backup antes; comprar uma vez só não justifica rever.
- **Medido (2026-12-20, os mesmos 160 nomes da secção anterior, depois da curadoria e desta regra):** 151 certos, 4 repetidos, 5 errados (antes 140 / 8 / 10, mais 2 falhas de IA). Parte do ganho vem de já não haver produtos repetidos a competir. O limite que resta é a variedade de café ("CAFE BRASIL" → Café Moído).

**Testado e NÃO adotado: exemplos do mesmo mercado na leitura do nome (2026-12-20).** Ideia: dar à IA até 8 nomes
parecidos do mesmo mercado, já identificados, para ela entender as siglas. Em 289 nomes reais, com a pista do catálogo:
produto certo 258 → 257, errado 16 → 15, repetido 14 → 16 (empate). O nome fica mais parecido com o que já temos, mas só
nos produtos conhecidos, onde a escolha final já acertava; nos produtos novos não melhora (22 → 22 em 43) e às vezes
copia o exemplo ("PERCBNTO SÓD" → Bicarbonato; "FEIJAO PRETO" → Feijão Preto Cozido). Um ensaio menor e sem a pista do
catálogo tinha parecido bom: medir sempre com a pista. Siglas com sentido diferente entre mercados são raras (4 em 221).

## Nomes em português do Brasil na tela (2026-12-20)

Pedido do dono: "usar PT-BR, por exemplo curgete e abobrinha". `normaliza/nomesBr.js`, tabela de frases
curada (com data e responsável):

- **Nada do que está guardado muda:** SKU, item do talão e item da lista ficam com o nome original; o
  histórico e o reconhecimento de produtos dependem dele.
- **Mostrar:** `nomeTalao` (frontend) aplica `nomeBr`. Vale para lista, talões, ficha e histórico.
- **Comparar:** lista ↔ histórico, talão que risca a lista, catálogo e autocomplete passam **os dois lados**
  por `paraTalao` (forma do talão). Escrever "abobrinha" ou "curgete" dá o mesmo produto e o mesmo preço.
  Legume já ralado ("ralada" = "ripada") é pedido à parte do inteiro: "Cenoura" não herda o €/kg do saquinho (`mesmoCorte` em `detalheCompra.js`).
  "Granola musli" e "musli" procuram o muesli, "queijo creme" o queijo fresco para barrar, sem mudar o nome na lista (`SO_PROCURA`).
- **Preço do site do mercado escolhido** (`referenciaCatalogo.js`): sem compra lá, vale a marca da própria loja (basta um
  produto), senão a mediana da loja. Frescos a peso: €/kg do site, se até 1,9× do que a casa paga (`MAX_DESVIO_KG`); senão, o
  de outro mercado. Sempre com "~".
- **De fora, por serem ambíguos:** presunto (serrano ou cozido?), requeijão, lima, esfregão, frutos secos.
- Palavra nova = uma linha em `REGRAS` + `nomesBr.test.mjs` (a ida e volta tem de dar o mesmo produto).

**Requeijão e skyr (dono, 2026-12-20):** na lista escreve-se só "requeijão" (ovelha, cabra, mistura, serrano) e "skyr" (natural). É só simplificação do nome: preço e modo vêm do produto que a casa mais compra (`pedeHabitual`, em `nomeGeral.js`), não da variante mais barata; na lista para um mercado, do que mais se compra lá.

## Ligar o nome do talão ao produto exato da loja online (2026-12-20)

`normaliza/ligarCatalogo.js` (regras em `REGRAS`) + `scripts/ligar_catalogo.mjs`. Só Continente: é o catálogo com código de
barras e preço em todos os produtos. Corre a cada talão novo (`ligarCatalogoFatura`, processo à parte, 2–4 s).

- **Regra:** nome + preço + tamanho. Só propõe com preço igual a um que o site já teve (`catalogo_preco_hist`) e folga sobre o 2.º.
- **Conferência:** a IA (família diferente da que lê o talão) escolhe às cegas entre os candidatos. Desacordo, ou dois códigos
  com o mesmo nome, fica como sugestão pendente em `/admin` › EANs (`fonte = 'auto-continente'`). O que o dono aprovou ou recusou não é alterado.
- **Medido em 95 nomes já conhecidos:** 48 confirmados, 1 errado (fiambre "fatiado" × "fatias finíssimas"); sem o preço, o nome sozinho acertava menos.
  Medir de novo com `--avaliar` antes de mexer nos limiares ou abrir outra cadeia.
- **Preço:** serve só para escolher o produto; o histórico continua a vir só dos talões.
- **Cuidados:** ficha que já existe não é reescrita (tem correções à mão, ex. peso escorrido); o €/kg só se calcula onde faltava;
  quando o site não diz o tamanho, o "preço por unidade" dele repete o preço e não serve.
- **Desfazer:** `logs/ligacoes_catalogo.ndjson` guarda linha, código e €/kg anterior → `--desfazer=ficheiro`.
- **Lista:** produto com código de fabricante conta-se por embalagem. O preço tem de vir do mesmo produto que decidiu isso
  (o "Pão" de forma não leva o preço do pãozinho).

- **Item pesado na balança (2026-12-22):** a linha "0,532 kg x 2,99 EUR/kg" passa à IA como pista e fixa a unidade em kg. Só pelo nome, "AMEIXA" tinha virado "Sumo de Ameixa".
- **Tamanho que o talão não imprime (2026-12-22, `normaliza/tamanhosLoja.js`):** tabela por loja + descrição impressa, com a fonte de cada tamanho e uma faixa de preço (fora dela não se inventa). Entra depois do peso impresso e do código de barras, antes do formato do produto; `null` impede herdar o tamanho de outra loja. Só casos com fonte; os duvidosos perguntam-se em casa.

## O nome da lista e o produto do talão (2026-12-26)
- **Riscar** (`reconciliarLista.js`): casa quando os dois nomes se mostram iguais na lista; fresco e seco, e secções diferentes, não casam ("Figo" ≠ "Figo Seco", "Água" ≠ "Água Micelar").
- **Preço** (`skusDoNome`): "de", "em" e "para" não contam; um produto tem duas cabeças ("Queijo Mozzarella" é queijo e é mussarela); palavra solta no meio do nome só vale na mesma secção.
- **Ficha por foto** (`juntarLeitura`): a leitura nova junta-se à guardada campo a campo; uma falhada, ou só da frente do pacote, não apaga a tabela nutricional.

**Produto de bicho só para pedido de bicho (2027-01-02):** `mesmoPedido` (`detalheCompra.js`) exige que pedido e produto sejam os dois de animal ou nenhum (`ehPet`, `categoria.js`). Antes "Biscoito" na lista achava o petisco do cachorro, com o preço dele; agora "biscoito" é o mesmo que "bolacha" (`SO_PROCURA`, `nomesBr.js`), no preço e no que o talão risca.

**Feijão (dono, 2027-01-02):** "Feijão" é o preto cru e "Feijão em Lata" o preto cozido: dois pedidos no nome, no preço, no que o talão risca e no desenho (`FEIJAO_LATA` em `detalheCompra.js`, `DETALHE` em `nomeLista.js`). As outras cores ficam com a cor. Loja que imprime o mesmo nome nos dois (Mercadona): o preço da embalagem decide (`PELO_PRECO`, `tamanhosLoja.js`). Petisco de cachorro compara-se por pacote, nunca por kg (`PETISCO`, `formato.js`).
