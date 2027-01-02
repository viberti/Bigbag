# Schema da BD + Funções de Tool Use — para implementação

> Entrada para o Claude Code. Define a estrutura de dados e o contrato das funções de consulta. Decisões de design explicadas em comentário; a implementação (migrações, ORM/queries, validação) é do Claude Code.
>
> Premissas: MySQL 8 (`app_<PROJ>`), utilizador único (sem `user_id`), charset `utf8mb4`.

---

## 1. Schema MySQL

```sql
-- ─────────────────────────────────────────────────────────────
-- LOJA: cada estabelecimento físico. Cadeia + localização em Braga.
-- ─────────────────────────────────────────────────────────────
CREATE TABLE loja (
  id            BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
  cadeia        VARCHAR(40)  NOT NULL,           -- 'Continente','Pingo Doce','Mercadona','Aldi','Lidl'
  tipo          VARCHAR(30)  NOT NULL DEFAULT 'outro', -- 'supermercado','farmacia','outro' (migração 002)
  nome          VARCHAR(120) NOT NULL,           -- nome impresso na fatura
  nif           VARCHAR(20),                     -- NIF do estabelecimento (chave natural útil)
  localizacao   VARCHAR(160),                    -- morada/zona em Braga
  criado_em     TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_loja_nif (nif),
  KEY idx_loja_cadeia (cadeia)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ─────────────────────────────────────────────────────────────
-- SKU_NORMALIZADO: o produto canónico. É o que liga o MESMO produto
-- escrito de formas diferentes entre lojas/datas. Coração da comparação.
-- ─────────────────────────────────────────────────────────────
CREATE TABLE sku_normalizado (
  id            BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
  nome_canonico VARCHAR(160) NOT NULL,           -- 'Bolacha Digestive de Aveia'
  marca         VARCHAR(80),                     -- 'Continente', 'Mimosa', null se desconhecida
  -- proveniência da marca (migração 036): marcador (CNT/PD/ARO no talão) |
  -- gazetteer (marca impressa, dicionário do catálogo) | catalogo | ean | prior |
  -- llm (palpite) | manual. NULL = pré-036. Marca lida ≠ marca adivinhada.
  marca_origem  VARCHAR(12),
  categoria     VARCHAR(80),                     -- 'Mercearia Doce', 'Laticínios'... (texto livre, detalhe)
  -- GRUPO de alto nível, vocabulário FECHADO (migração 041, B1): 11 valores
  -- (frutas|carne|peixe|lacticinios|padaria|bebidas|doces|congelados|higiene|
  -- mercearia|outros), determinístico (food_groups do OFF → categoria → nome,
  -- normaliza/categoria.js). É o eixo estável para agrupar/filtrar; a `categoria`
  -- texto-livre fica como detalhe. mestre_id liga ao Produto Mestre facetado (§1d).
  grupo         VARCHAR(16),
  mestre_id     BIGINT UNSIGNED,                 -- → produto_mestre (agrupar p/ comparar marcas)
  -- unidade-base para comparação de preço (ver nota de design sobre quantidades).
  -- DECIDIDA determinística-primeiro: se a descrição traz peso/volume EXPLÍCITO
  -- (g/kg/ml/cl/L, incl. multipack "4X125G"=500g), o formato GANHA ao LLM
  -- (corrige fruta/legumes/queijo a peso que o LLM punha como 'un'); exceção:
  -- categorias contadas (ovos, sabonete) ficam 'un'. Ver decidirUnidadeBase().
  unidade_base  ENUM('un','kg','L') NOT NULL DEFAULT 'un',
  formato_valor DECIMAL(10,3),                   -- 0.425 (kg), 1.000 (L), 1 (un)
  criado_em     TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  KEY idx_sku_nome (nome_canonico),
  KEY idx_sku_categoria (categoria)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ─────────────────────────────────────────────────────────────
-- SKU_ALIAS: cache descrição-de-talão → SKU. A 1ª vez que uma descrição
-- aparece é resolvida (LLM/match); a partir daí o alias evita nova chamada.
-- ─────────────────────────────────────────────────────────────
CREATE TABLE sku_alias (
  descricao_original VARCHAR(200) PRIMARY KEY,      -- chave única → determina o resto
  sku_id             BIGINT UNSIGNED NOT NULL,
  origem             ENUM('llm','manual') NOT NULL, -- manual = associação/fusão do operador
  confianca          TINYINT NULL                   -- 0–100 do mapeamento, por via (migração 016):
  --   100 manual/fusão · 90 match · 75 match-llm (juiz) · 60 SKU novo · NULL legado
);

-- ─────────────────────────────────────────────────────────────
-- FATURA: uma compra. Guarda total impresso E reconciliado para
-- validar a extração (Σ itens − desconto_global deve bater com o total).
-- ─────────────────────────────────────────────────────────────
CREATE TABLE fatura (
  id                  BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
  loja_id             BIGINT UNSIGNED NOT NULL,
  data_compra         DATETIME NOT NULL,
  numero_fatura       VARCHAR(60),               -- nº do documento fiscal (ATCUD/FS/Nº) p/ dedup
  nif_comprador       VARCHAR(20),               -- NIF do CLIENTE quando impresso (migração 042) → atribuir compra ao membro do agregado; dígitos
  forma_pagamento     VARCHAR(20),               -- dinheiro|cartao|mbway|outro (migração 042) — completa os Gastos
  total_impresso      DECIMAL(10,2) NOT NULL,    -- o que vinha escrito na fatura
  total_reconciliado  DECIMAL(10,2),             -- Σbase − desconto_global (calculado); deve ≈ total_impresso
  discrepancia        DECIMAL(10,2),             -- Σbase − desconto − total; 0 = extração bate (migração 003)
  needs_review        BOOLEAN DEFAULT FALSE,     -- TRUE se não bate; EXCLUÍDA das análises de preço (migração 003)
  extracao_json       JSON,                      -- snapshot do que o VLM extraiu, p/ debug (migração 003)
  desconto_global     DECIMAL(10,2) DEFAULT 0,   -- ex. Desconto Cartão Continente; desconto DA NOTA, NÃO espalhado pelos itens
  precos_com_iva      TINYINT(1) DEFAULT 1,      -- 1=preços das linhas JÁ com IVA (supermercado); 0=sem IVA (grossista/Makro) — migração 015
  ficheiro_original   VARCHAR(255),              -- caminho em /var/lib/<PROJ>/comprovantes
  metodo_extracao     ENUM('vlm','ocr_llm') ,    -- qual abordagem gerou estes dados (para a comparação)
  origem_captura      VARCHAR(16),               -- 'scan'|'foto'|'galeria'|'arquivo' — caminho de captura (migração 010)
  criado_em           TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_fatura_loja FOREIGN KEY (loja_id) REFERENCES loja(id),
  KEY idx_fatura_data (data_compra)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ─────────────────────────────────────────────────────────────
-- ITEM: cada linha da fatura. Guarda descrição original (para debug
-- da extração) E a ligação ao SKU canónico. Preço por unidade-base
-- é o que torna a comparação entre lojas correta.
-- ─────────────────────────────────────────────────────────────
CREATE TABLE item (
  id                   BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
  fatura_id            BIGINT UNSIGNED NOT NULL,
  sku_id               BIGINT UNSIGNED,           -- null até ser normalizado
  descricao_original   VARCHAR(200) NOT NULL,     -- NOME limpo (qtd/peso/preço/IVA vão fora) — 'BOL DIGESTIVE AVEIA CNT 425GR'
  ean                  VARCHAR(20),               -- EAN-13 impresso NA LINHA do talão (cash-and-carry/Makro: "Nº Código Artigo"); validado pelo dígito verificador antes de gravar → autoritativo sobre o lido à mão; migração 027
  linha_peso           VARCHAR(80),               -- peso de balcão à parte do nome ('2,426 kg x 1,20 EUR/kg') — fonte do €/kg; migração 013
  quantidade           DECIMAL(10,3) NOT NULL DEFAULT 1,  -- 3 (un) ou 0.418 (kg)
  preco_unitario       DECIMAL(10,4),             -- preço por unidade tal como na fatura
  preco_liquido        DECIMAL(10,2) NOT NULL,    -- preço IMPRESSO na linha (líquido do desconto da própria linha); o desconto de cartão NÃO entra aqui
  preco_por_base       DECIMAL(10,4),             -- preço normalizado p/ unidade_base do SKU (€/kg, €/L, €/un); SEMPRE com IVA (grossista convertido × (1+taxa))
  peso_em_falta        TINYINT(1) NOT NULL DEFAULT 0, -- produto a peso (kg/L) sem peso na nota → ppb=NULL honesto, marcado p/ sair do €/kg; migração 018
  ppb_inferido         TINYINT(1) DEFAULT 0,      -- preco_por_base auto-corrigido por inferência (outlier de pack); recompute não o sobrescreve — migração 014
  taxa_iva             DECIMAL(4,3),              -- taxa de IVA do produto (0.060/0.130/0.230), resolvida na extração pelo código+legenda — migração 015
  is_clearance         BOOLEAN DEFAULT FALSE,     -- fim de validade: isolar da série histórica
  desconto_direto      DECIMAL(10,2) DEFAULT 0,   -- 'Poupança' na linha
  is_non_product       BOOLEAN DEFAULT FALSE,     -- saco, taxa: fora do histórico de preços
  CONSTRAINT fk_item_fatura FOREIGN KEY (fatura_id) REFERENCES fatura(id) ON DELETE CASCADE,
  CONSTRAINT fk_item_sku FOREIGN KEY (sku_id) REFERENCES sku_normalizado(id),
  KEY idx_item_sku (sku_id),
  KEY idx_item_fatura (fatura_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
```

### 1b. Conselheiro de saúde alimentar — identificação de produto + nutrição (migrações 019–026)

Bloco para o Bigbag conhecer o **produto** (não só o preço): identificar por EAN/fotos, herdar nutrição (Open Food Facts ou tabela de composição para frescos), analisar de forma factual e avaliar à luz do perfil de cada membro. Ver `docs/Visao_Conselheiro_Saude_Alimentar.md`.

```sql
-- ─────────────────────────────────────────────────────────────
-- CATEGORIA_NUTRICAO (migração 019): cache de nutrição POR CATEGORIA — a
-- nutrição pendura-se na CLASSE, não no item. Busca-uma-vez ao OFF (mediana +
-- dispersão da categoria) e reusa. A dispersão é o sinal de CONFIANÇA:
-- estreita → estimativa fiável; larga → vale um scan (EAN).
-- ─────────────────────────────────────────────────────────────
CREATE TABLE categoria_nutricao (
  categoria      VARCHAR(120) PRIMARY KEY,        -- categoria do Mestre (ex.: 'queijo')
  off_tag        VARCHAR(80),                     -- tag OFF (ex.: 'cheeses'); NULL p/ whole/meat
  origem         VARCHAR(12) NOT NULL,            -- 'off' | 'whole' | 'meat' | 'manual'
  n_amostra      INT,                             -- nº de produtos OFF na amostra
  nutriscore     CHAR(1),                         -- modal A..E (ou NULL)
  nova_group     TINYINT,                         -- modal 1..4 (ou NULL)
  acucar_med     DECIMAL(6,2),                    -- mediana açúcar/100g
  gord_sat_med   DECIMAL(6,2),                    -- mediana gordura saturada/100g
  sal_med        DECIMAL(6,3),                    -- mediana sal/100g
  dispersao      VARCHAR(10),                     -- 'estreita' | 'larga' (confiança)
  atualizado_em  TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ─────────────────────────────────────────────────────────────
-- PRODUTO_EAN (migração 020, +item_id na 021): produto identificado por EAN.
-- Guarda o que o VLM extraiu dos rótulos (vlm_json) E o que o Open Food Facts
-- tem para esse EAN (off_json), para alimentar o conselheiro e comparar fontes.
-- item_id NULL = produto consultado/autónomo (scan no mercado ou EAN da linha do
-- talão), SEM ligação a uma compra; item_id preenchido = veio de um item de nota.
-- ─────────────────────────────────────────────────────────────
CREATE TABLE produto_ean (
  id            BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
  ean           VARCHAR(20),                 -- código de barras (NULL se não obtido)
  sku_id        BIGINT UNSIGNED,             -- liga ao produto canónico
  item_id       BIGINT UNSIGNED,             -- item da nota de onde veio; NULL = autónomo (migração 021)
  nome          VARCHAR(200),
  marca         VARCHAR(120),
  quantidade    VARCHAR(60),                 -- peso/volume líquido (ex.: "500 g")
  -- conteúdo da embalagem ESTRUTURADO (migração 035; parseado de `quantidade`
  -- por normaliza/conteudo.js): um EAN implica embalagem fixa → o conteúdo é
  -- propriedade do PRODUTO e entra na cadeia do ppb (linha_peso → conteúdo da
  -- ficha via item.ean → formato do SKU → peso_em_falta).
  conteudo_valor   DECIMAL(10,3),            -- 1.000 (kg), 0.500 (kg), 18 (un)
  conteudo_unidade ENUM('kg','L','un'),
  conteudo_pack    SMALLINT,                 -- nº de unidades do multipack (4×125g → 4)
  categoria     VARCHAR(120),
  ingredientes  TEXT,
  alergenios    TEXT,
  validade      VARCHAR(30),                 -- data impressa (texto, como lida do rótulo)
  nutricao      JSON,                        -- por 100 g/ml (melhor fonte disponível)
  fonte         VARCHAR(10),                 -- proveniência do NOME ('auchan','off','vlm','anterior','fusao'…)
  vlm_json      JSON,                        -- bruto do VLM (debug)
  off_json      JSON,                        -- bruto do OFF (debug)
  fusao         JSON,                        -- (052) resolvedor único: {proveniencia:{campo→fonte},
                                             --  divergencias:[…], fontes_hash, fundido_em}
  criado_em     TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_ean (ean)                    -- MySQL permite vários NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ─────────────────────────────────────────────────────────────
-- PRODUTO_FOTO (migração 021): fotos do rótulo (frente, ingredientes, validade)
-- GUARDADAS em disco (/var/lib/bigbag/produtos/, chmod 600), ligadas ao ITEM da
-- nota e/ou ao EAN. Servidas (com auth) por GET /api/produto/foto/:id.
-- ─────────────────────────────────────────────────────────────
CREATE TABLE produto_foto (
  id         BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
  item_id    BIGINT UNSIGNED,           -- item da nota a que a foto pertence
  ean        VARCHAR(20),               -- EAN associado (se houver)
  ficheiro   VARCHAR(255) NOT NULL,     -- caminho do ficheiro guardado (fora do static root)
  mime       VARCHAR(40),
  ordem      TINYINT DEFAULT 0,
  criado_em  TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  KEY idx_pf_item (item_id),
  KEY idx_pf_ean (ean)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ─────────────────────────────────────────────────────────────
-- PRODUTO_ANALISE (migração 022): cache da análise factual (LLM) de um produto.
-- Chave = EAN (embalados) OU 'sku:<id>' (frescos genéricos) — a análise depende
-- do PRODUTO, não do item da nota. Re-gera-se apagando a linha (ou ?forcar=1).
-- ─────────────────────────────────────────────────────────────
CREATE TABLE produto_analise (
  ean        VARCHAR(20) PRIMARY KEY,    -- EAN ou 'sku:<id>'
  analise    JSON NOT NULL,
  modelo     VARCHAR(80),
  criado_em  TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ─────────────────────────────────────────────────────────────
-- PRODUTO_GENERICO (migração 023): caracterização de um produto pelo NOME (sem
-- EAN). Fresco vs. embalado; para frescos (fruta, legume, carne/peixe), nutrição
-- típica por 100 g de tabela de composição. Chave = SKU canónico (partilhada).
-- ─────────────────────────────────────────────────────────────
CREATE TABLE produto_generico (
  sku_id     BIGINT UNSIGNED PRIMARY KEY,
  tipo       VARCHAR(20),          -- 'fresco' | 'processado'
  alimento   VARCHAR(120),         -- alimento genérico identificado
  categoria  VARCHAR(160),
  nutricao   JSON,                 -- por 100 g (só para 'fresco'); NULL para 'processado'
  modelo     VARCHAR(80),
  criado_em  TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ─────────────────────────────────────────────────────────────
-- PRODUTO_NOME (migração 024): todos os NOMES vistos para um produto (por EAN) —
-- do talão, o canónico, o lido pelo VLM, o do OFF (pode vir noutra língua). Servem
-- para matching de descrições e para construir/afinar o nome canónico. Dedup (ean,nome).
-- ─────────────────────────────────────────────────────────────
CREATE TABLE produto_nome (
  id        BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
  ean       VARCHAR(20) NOT NULL,
  sku_id    BIGINT UNSIGNED,
  nome      VARCHAR(200) NOT NULL,
  origem    VARCHAR(20),          -- 'talao' | 'canonico' | 'vlm' | 'off'
  criado_em TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_ean_nome (ean, nome),
  KEY idx_pn_sku (sku_id),
  KEY idx_pn_ean (ean)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ─────────────────────────────────────────────────────────────
-- NOME_SUGESTAO (migração 025): sugestão de nome canónico (LLM, das variantes em
-- produto_nome) para o operador rever na aba "Nomes" do /admin. Uma por SKU.
-- ─────────────────────────────────────────────────────────────
CREATE TABLE nome_sugestao (
  sku_id      BIGINT UNSIGNED PRIMARY KEY,
  atual       VARCHAR(200),
  sugerido    VARCHAR(200) NOT NULL,
  variantes   TEXT,                                    -- variantes separadas por '||'
  estado      VARCHAR(12) NOT NULL DEFAULT 'pendente', -- pendente | aplicado | rejeitado
  criado_em   TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  decidido_em TIMESTAMP NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ─────────────────────────────────────────────────────────────
-- PERFIL_MEMBRO (migração 026): perfil nutricional por membro do agregado
-- (carregado de um texto gerado por LLM dos exames/objetivos/cardápio). Guarda o
-- texto bruto (nuance) + um resumo estruturado (alertas determinísticos). UM perfil
-- ATIVO de cada vez (é o usado nas avaliações personalizadas).
-- ─────────────────────────────────────────────────────────────
CREATE TABLE perfil_membro (
  id            BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
  nome          VARCHAR(80) NOT NULL,
  texto         MEDIUMTEXT,        -- perfil em texto (bruto)
  resumo        JSON,              -- { objetivos, restricoes, alergias, intolerancias, condicoes, preferir, evitar, nutrientes, notas }
  ativo         TINYINT DEFAULT 0, -- 1 = perfil usado nas avaliações personalizadas
  criado_em     TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  atualizado_em TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
```

#### Notas de design — identificação de produto
- **EAN é a identidade forte do produto.** Sempre que entra um EAN (manual, lido na foto, ou impresso na linha do talão), é **validado pelo dígito verificador** (`eanValido`, check-digit GTIN-8/12/13) ANTES de gravar. Um código que falha o dígito verificador é descartado (`ean_rejeitado`) para não criar produtos-fantasma. O `item.ean` (da linha do talão) é **autoritativo** sobre o lido à mão e dispensa foto.
- **Duas vias de nutrição, por confiança:** EAN/rótulo (preciso, por produto) vs. genérico por categoria/nome (estimado). Frescos (fruta/legume/carne) herdam nutrição de tabela de composição via `produto_generico`; embalados ficam com `nutricao NULL` no genérico (a nutrição vem do rótulo, não se inventa).
- **Cache em todo o lado:** `consultarOFF` por EAN, análise factual em `produto_analise` (chave EAN ou `sku:<id>`), nutrição de categoria em `categoria_nutricao`. Re-geração explícita (`?forcar=1` / apagar a linha).
- **Fotos guardadas em disco** (não na BD), ligadas ao item; o caminho fica em `produto_foto.ficheiro` e é servido com auth (nunca via static root).

### 1c. Catálogo, matching de EAN e telemetria (migrações 028–032)
- **`catalogo_produto` (028/029):** catálogo multi-fonte com **EAN por nome PT** (scrapes Auchan/Continente — só esses expõem EAN em HTML estático). Chave `fonte`+`sku_fonte` UNIQUE; campos `nome, marca, categoria_path, ean, formato/formato_valor, preco, url, imagem`. Dá candidatos de EAN/ficha aos itens do talão **sem EAN** (`src/normaliza/resolverProduto.js`, `mestreEan.js`).
- **`match_ean_sugestao` (030, +métricas 031):** propostas de EAN por matching de nome do talão → catálogo, para o operador rever na **aba EANs** (uma por descrição; estado pendente/aprovado/rejeitado, **sem LLM — o operador é o juiz**). A 031 acrescenta `preco_pago/preco_cand/formato_pago/formato_cand` para comparar (mesma loja: preço≈preço e formato≈formato confirmam).
- **`evento_uso` (032):** **telemetria de USO** self-hosted (sem terceiros, NUNCA conteúdo — só QUAL ação). Campos `fonte` (api|ui), `utilizador`, `sessao` (id por visita, sem fingerprint), `evento`, `props` JSON, `criado_em`. `api` = middleware (`src/telemetria.js`) regista o **padrão da rota** de cada pedido `/api`; `ui` = ações só-frontend (`track()`) via `POST /api/telemetria`. Mapa na **aba Uso** do `/admin` (`GET /admin/uso?dias=`).

### 1d. Tabelas e colunas posteriores (migrações 033–068; DDL nas próprias migrações)
- **`produto_mestre` (017, facetas-colunas em 043):** o **Produto Mestre facetado** — agrupa SKUs comparáveis (várias marcas/tamanhos do mesmo equivalente). `chave` UNIQUE = tuplo de 10 slots por `|` (`categoria|apresentacao|corte|processamento|variedade|sabor|teor|estilo|funcao|fonte`, `normaliza/mestre.js chaveMestre`); a 043 **materializou os 9 slots não-categoria como COLUNAS** (`facetasDaChave` = split puro, sem LLM) → SQL pode filtrar/agrupar por `teor='magro'`, `estilo='grego'`, `sabor='morango'`. `sku_normalizado.mestre_id` liga. **Resolve a crítica "string ≠ taxonomia" pela via facetada** (níveis = projeções de colunas, não árvore): "iogurte magro" casa "…Natural **Ligeiro**" pela coluna `teor`, impossível pelo nome. Ver `Taxonomia_Produto.md §11`.
- **`produto_ean` — `nutricao_confirmada` (033)** + **conteúdo estruturado (035):** `nutricao_confirmada=0` isola nutrição lida só por VLM (provisória) até operador/OFF confirmar; `conteudo_valor/unidade/pack` (parse de `quantidade` por `conteudo.js`) entram na cadeia do ppb.
- **`lista_item` / `lista_pessoal` (034; `ean` em 050):** lista de compras PARTILHADA da família (servidor é fonte de verdade); estados `ativo|carrinho|comprado|removido`, `adicionado_por`/`marcado_por` (cor do membro), `fatura_id` (reconciliação), **`ean` (050)** = código de barras quando o item entra por scan (liga ao produto EXATO: preço de referência, marca, tamanho). `lista_pessoal` = listas individuais (UNIQUE user+nome). **Lista inteligente fase 1 (2026-06-11, derivado do histórico em runtime):** `produto_sugerido`/`variantes_n`/`qtd_habitual` por item; `GET /lista/variantes?nome=`; `PATCH :id {nome}` concretiza. **Sprints 1–2 + lista mágica (2026-06-11/12):** consolidação por `chaveItemLista` (plurais/acentos somam, não duplicam); `POST /lista/lote` (voz, 1 round-trip); `PATCH {inc}` delta concorrente; `GET /lista` com **ETag/304** (assinatura inclui mercado, MAX(item.id) e `versaoPesoImg`); `POST /limpar` devolve snapshot e `POST /restaurar` repõe (Desfazer; também o que `/concluir` tirou, exceto o confirmado por um talão); `GET /lista/sugestoes` (cadência mediana por SKU, urgência 0,85–3×, zero LLM); `GET /lista/refeicoes` (única chamada LLM da lista, cache por hash dos itens). Por item a API resolve ainda `marca` (catálogo > ficha por EAN > deteção no nome), `tamanho` (quantidade da ficha → formato do catálogo → match por nome → peso-pela-imagem), `grupo` (a seção; o voto-por-catálogo só decide os que ficaram em 'outros' — o campo `cat_exib` saiu em 2027-01-01, nenhuma tela o lia) e a **cadeia de preço completa (v0.0.147.0)**: FACTO por nome→SKU **e por EAN** (`item.ean` do talão + `produto_ean.item_id` da identificação — caso Picles-Aldi, 2026-06-14) → `preco_ref` "online" (MENOR preço de catálogo do EAN) → `preco_ref_tipo='estimado'` em 3 níveis (irmão mesma-marca → primo mesmos-distintivos → primo família+distintivos-de-dieta) → nada. Preço de catálogo é só referência, nunca critério.
- **`verificacao_nome` (037):** registo da 2.ª opinião de leitura (`lido`/`opiniao`/scores/`resultado` confirmado|corrigido|duvida|nao_verificado (098); `modelo` = verificador, `config.openrouter.modelVerificacao`, outra família que o extrator) — ground truth p/ harness de leitores.
- **`off_produto` (038):** extrato LOCAL do dump do Open Food Facts (~27k: PT + marcas próprias dos mercados); `consultarOFF` é **local-first** (esta tabela antes da API). DAG de categorias em `categorias_tags`/`grupos_alimento`.
- **`catalogo_produto.nome_pt` (040):** tradução PT do nome (catálogos em ES, ex. Mercadona) — `buscarCatalogo` tokeniza `nome_pt||nome` para o talão PT casar na própria cadeia.
- **`custo_chamada`:** custo de CADA chamada LLM/VLM (`contexto`=feature, `modelo`, tokens, `custo`). **Todas** as chamadas registam (incl. as que usavam fetch direto). Aba **Custos** do `/admin` (`GET /admin/custos?dias=`): gasto por feature/modelo/dia.
- **Migrações 044–048 (consolidação de catálogo/fichas):** 044 `produto_ean` campos largos (categoria 255/validade 60 — OFF estourava varchar e abortava INSERTs); 045 `catalogo_produto.ean_inferido` (matching nome→EAN por 4 sinais, operador é juiz); 046 `catalogo.descricao_curta` (verbatim PD); 047 `catalogo.nutricao/nutricao_base/ingredientes` (nutrição OFICIAL de loja raspada do HTML — Auchan ~7,5k; passa a 3.ª fonte de nutrição e a melhor p/ ingredientes+alergénios); 048 **colação única** (`catalogo_produto`→utf8mb4_unicode_ci; era a única tabela em 0900_ai_ci e causou 3 "Illegal mix of collations" num dia).
- **`despensa` (049):** inventário do que a casa TEM, alimentado por **scan** (decisão 2026-06-12 — substitui a despensa derivada de compras, que não dizia o que ainda há em casa). 1 linha/EAN (UNIQUE; re-scan atualiza `atualizado_em`), `nome` PT no momento do scan, `marca`, `validade`, `utilizador`. O scan-para-lista grava na lista E aqui.
- **`catalogo_produto.peso_img_em` (051):** marcador tentado-uma-vez da ferramenta **peso-pela-imagem** (`ingest/pesoImagem.js`): NULL=por tentar; data+formato preenchido=peso lido da imagem; data+formato "Nun"=tentado sem sucesso (não repete o custo VLM).
- **`normaliza/classificarCatalogo.js` (sem migração — runtime):** classificação POR CATÁLOGO (Fase D): `classificarPorCatalogo(pool,{nome,ean})` — voto das linhas diretas (EAN) ou dos top-80 vizinhos por nome, ponderado pela profundidade do caminho, vencedor por **FAMÍLIA** (2.º nível); flag `fiavel` (via-EAN sempre; vizinhança conf≥0.5 e ≥5 + guarda anti-colisão por sobreposição de tokens nome↔catálogo); `exibirFolha` re-acentua slugs. Consumidores: lista (seção de quem ficou em `outros`). Avaliador: `scripts/avaliar_classificacao_catalogo.mjs`.
- **`cortarQuantidadeNome` (categoria.js, partilhada):** quantidade embutida no nome sai (par "20 Saq"/"2 Rolos" + unidade órfã no fim); usada na fusão (`limparNomeProduto`) e na exibição da lista.
- **Migrações 053–057 (match-por-imagem + EANs + histórico):** 053 `catalogo_produto.foto_em/vetor_em` (tracking do pipeline match-por-imagem: foto baixada p/ disco em `/var/lib/bigbag/imagens/{id}.jpg` + vetor no Qdrant; bulk reentrante/mensurável); 054 **índice `catalogo_produto.marca`** (a lista/despensa fazem `WHERE marca = ?`/`IN (...)`; eram full-scans de ~62k linhas → o grosso dos 6-7s da despensa); 055 **vista `v_ean_universo`** (mapa/denominador do UNIVERSO de EANs distintos das fontes c/ flags de presença por área — analítico/vetorização, NÃO lookup quente: para resolver um EAN usar `fundirFichaEan`); 056 **`catalogo_match`** (elos CROSS-LOJA por imagem+metadados: liga produto SEM EAN — PD/Lidl — ao mesmo COM EAN; camada de sugestões/proveniência, 1 linha/origem, reentrante; distinta de `match_ean_sugestao` que liga descrições de talão); 057 **`historico_produto`** (produtos CONSULTADOS pelo utilizador — toda ficha aberta; `chave` dedup `e:<ean>·s:<sku_id>·n:<nome>` com `n_consultas`/`ultima_em`; alimenta a tela Histórico da v2).
- **`catalogo_produto.product_type` (058) + `normaliza/tipoProduto.js` — ALIMENTO vs NÃO-ALIMENTO (2026-06-14):** classificação persistente `'food'|'non_food'|NULL`. `tipoProduto({nome,temNutricao,foodGroups,categoria})` é **puro+testado** (`test/tipoProduto.test.mjs`, gate), de-acentua a entrada (o `\b` do JS falha junto a acentos) e decide por ordem: tem nutrição/food_groups → **food**; padrões de NÃO-ALIMENTO no NOME (fiáveis mesmo com categoria errada) → non_food; categoria de loja/OFF de não-alimento (PT+ES p/ Mercadona) → non_food; alimento-sem-nutrição pelo nome (água/vinho/especiarias) → food; categoria de alimento → food; senão NULL. Backfill determinístico `scripts/backfill_product_type.mjs` (~65%: food 40.300, non_food 14.414, NULL 29.742 em 84.456) + os ambíguos por LLM `scripts/classificar_ambiguos_llm.mjs` (gemini-2.5-flash, lotes configuráveis, cursor por id, contexto `classificar_tipo`, ~$1 total). Consumidores: `consolidarProduto` (`routes/produto.js`) devolve `tipo` (preferindo o `product_type` gravado, fallback live `tipoProduto`) + `catalogo_categoria`; a ficha v2 esconde Para-Sue/nutrição em não-alimentos.
- **`off_full` — OFF COMPLETO LOCAL (2026-06-15, sem migração numerada — criada por script):** ~**4,5M** produtos do dump CSV do Open Food Facts, importados por **DuckDB** (`scripts/` no PC + `/home/dev/offdump`). Colunas: `ean` (PK), `nome`, `marca`, `quantidade`, `categoria`, `categorias_tags`, `paises_tags`, `ingredientes`, `alergenios`, `nutriscore`, `nova`, **`imagem_url`/`imagem_small`** (3,3M têm), e **nutrição em colunas planas** (`energia_kcal`, `gordura`, `gordura_sat`, `hidratos`, `acucares`, `proteinas`, `sal`, `fibra`; 2,2M têm). **`consultarOFF` (`ingest/produto.js`) e a fusão (`fichaEan.js`) leem o `off_full` como BACKSTOP** do `off_produto` (nutrição+imagem por EAN) ANTES da API live → corta milhões de chamadas. Colação `utf8mb4_0900_ai_ci` (joins por ean precisam `COLLATE`). FULLTEXT `ft_nome(nome,marca)` adicionado (resolução por nome de EAN desconhecido — ver `acharPorNomeMarca`). **NÃO é superfície de busca por nome PT** (multilíngue, recall baixa); para isso → `produto_busca`. *Bug corrigido (v0.0.180.0): um `off_json.nutricao_100g={}` vazio bloqueava o off_full bom — `offLive` só vence se `temNut`.*
- **`produto_busca` (migração 059) — índice de BUSCA por nome (2026-06-15):** materializado (~54k) do catálogo PT-comprável (lojas PT + Mercadona-ES/Lidl-FR traduzidos, dedup por EAN/nome) por `scripts/construir_produto_busca.mjs` (TRUNCATE+rebuild; idempotente). Colunas: `generico` (1=genérico, topo), `nome`, `marca`, `tamanho`, `ean`, `product_type`, `popularidade` (vezes listado/comprado pela casa), `tem_nutricao`; **FULLTEXT `ft_nome(nome,marca)`**. **Genéricos** = substantivo-cabeça por frequência (`singularizar` da 1.ª palavra) + termos do `lista_item` (histórico da casa). **Sem uso na app desde 2027-01-02** (as sugestões vinham daqui: a primeira palavra de cada nome do catálogo, que inclui livros, brinquedos e marcas; ver §2b). Settings globais do FULLTEXT NÃO tocadas (`min_token_size=3`, MySQL partilhado com pitacos.ai/1417).
- **`produto_ean.fusao` (052) — RESOLVEDOR ÚNICO da ficha por EAN (2026-06-13):** a ficha deixa de ser "first-wins com remendos" e passa a ser a **FUSÃO campo-a-campo de TODAS as fontes locais** (linhas de `catalogo_produto` do EAN + dump `off_produto` + `off_json` live + `vlm_json`), com a **tabela de prioridades num só sítio** (`normaliza/fichaEan.js`, caixa no topo): marca = catálogo(moda)>OFF>VLM; tamanho = VLM>OFF>catálogo; **nome** = candidatos PT *limpos de marca+formato* → colapso → consenso de tokens (≥2 fontes) vence órfãos de marketing, nativo>traduzido-por-léxico, nunca vazio; categoria = caminho de loja PT mais fundo; **nutrição INVERTIDA**: catálogo-oficial(047)>OFF>VLM-plausível; **ingredientes** = o MAIS COMPLETO (com penalização de lixo-OCR e de língua estrangeira — PT vence ES/FR/IT de igual tamanho); alergénios = preferência PT (alimentam os alertas do perfil) com 'Leite' a vencer 'en:milk'. O JSON `fusao` guarda `proveniencia` por campo, `divergencias` (só registo, sem worklist — decisão do dono), `fontes_hash` (re-fusão barata: mesmo hash → skip write) e `fundido_em`. **'manual' é sagrado** (nunca sobrescrito); o valor `anterior` (já gravado) concorre — é assim que a **tradução LLM** (`garantirFichaPT`, que corre FORA da fusão) sobrevive a re-fusões. `consultarOuGuardar` e `POST /identificar` delegam aqui; **OFF live só quando nada local dá nome**. Backfill `scripts/refundir_fichas.mjs` (aplica + regista diff JSONL p/ revisão — decisão do dono); idempotência provada (ronda final: 0 mudanças em 206 fichas). `fonte` da linha passa a registar a proveniência do NOME.
- **Migrações 062–066 (locale por utilizador + sinais de EAN + fila de vetores + perfil de saúde):**
  - **`usuario` (062):** camada PREÇO+LOCALE por país (`Visao_Multi_Pais`). `email` PK, `pais` CHAR(2) default `'PT'`, `locale` VARCHAR(5) default `'pt-BR'`. O país decide moeda + fontes de preço; a IDENTIDADE (por EAN) continua partilhada. Resolve-se por email na auth. Semente idempotente dos dois utilizadores conhecidos. Alterável por `POST /api/me/pais`.
  - **`ean_empresa` (063):** prefixo GS1 de empresa → **marca dominante minada por prefixo** (`Classificacao_Fusor §5.4`). `prefixo` (8 dígitos) PK, `marca`, `pais` (GS1, via `paisDoEan`), `n_produtos`, `share` DECIMAL(4,3) = **pureza/coerência** do prefixo = peso do voto (alto → empresa-especialista, rotear com confiança; baixo → prefixo partilhado, não asserir marca). Minado dos nossos `(ean,marca)`; reconstruível.
  - **`catalogo_produto` FULLTEXT `ft_nome_marca(nome,marca)` (064):** a busca de **gémeo por texto** (`acharGemeo`/`acharPorNomeMarca`) passa a varrer TODAS as nossas fontes (lojas PT/ES/BR, Nutripédia, harvests) ALÉM do `off_full` — apanha gémeos que só existem no nosso catálogo. `min_token_size=3` global (partilhado) não tocado.
  - **`fila_vetorizar` (065):** fila de **vetorização em fundo** ("falha hoje, acerta amanhã"). Quando o download da imagem de um candidato OFF dá timeout no caminho síncrono do `acharGemeo`, enfileira-se aqui; um worker (`ingest/filaVetor.js`) baixa com calma, vetoriza e faz upsert no Qdrant. `ean` PK, `imagem_url`, `fonte`, `tentativas`, `ultimo_erro`, `criado_em`, `processado_em`; índice `ix_pendente(processado_em,tentativas,criado_em)`. Idempotente.
  - **`perfil_membro.saude_estado` JSON (066):** estado do **editor de perfil de saúde** (handoff cartoon v13): `{ inativas:{...}, demografia:{email,idade,sexo,peso,altura} }` (características desativadas + demografia do membro). Fica à parte para o `resumo` ficar **PURO** — só as características ATIVAS, que `avaliarParaPerfil` serializa inteiro no prompt.
- **`base_local` + `base_local_evento` (migrações 067-068) — BASE LOCAL no telefone, medida e que CRESCE (2026-06-17):** réplica de **identificação+nutrição** no IndexedDB para o scan responder **instantâneo/offline**, agora também na **v2** (antes só a v1 usava base local). Decisão do dono: *"começar com menos, medir a taxa de hits, ajustar"*.
  - **`base_local`** (EAN PK): `nome`, `marca`, `quantidade`, `categoria`, `product_type`, `alergenios`, `nutriscore`, `nova`, `nutricao` JSON (por 100g, shape `{sal,fibra,gordura,acucares,hidratos,proteina,energia_kcal,gordura_saturada}`), `ingredientes`, `origem` (`pt_cat`|`merc_es`|`pt_off`|**`uso`** = crescido com o uso, nome PT-fiável | **`uso_es`** = crescido mas nome ainda estrangeiro, fora do atalho da lista), `atualizado_em`, **`seq` BIGINT AUTO_INCREMENT UNIQUE (068)**. **Bootstrap** por `scripts/build_base_local.mjs` (fusão **offline** sem LLM/live: catálogo PT `auchan/continente/pingodoce/nutripedia` + Mercadona ES + EANs PT do `off_full`; nutrição catálogo>off_full): **~63k fichas** (46% com nutrição), ~37 MB no telefone. Build **idempotente por upsert (sem TRUNCATE)** → re-correr preserva as linhas `uso`. LIDL/ALDI ficam **de fora de propósito** (medir o miss antes de incluir).
  - **CRESCE COM O USO:** todo o EAN resolvido FORA do cliente (um MISS) entra na `base_local` PARTILHADA via `upsertBaseLocal` dentro do `consultarOuGuardar` (origem `uso`) → vira HIT na próxima sync de TODOS. Por isso a sync é por **`seq` monotónico** (068), não por `ean` (o cursor por ean não descia uma inserção viva com ean menor). Limitação: ENRIQUECER uma linha existente (ganhar nutrição) não re-sincroniza até um rebuild (o `seq` não muda no UPDATE).
  - **`base_local_evento`** (`id` PK, `ean`, `hit` TINYINT, `origem`, `em`): telemetria — cada scan regista **hit** (resolvido no telefone) vs **miss** (foi ao servidor). Mede a cobertura e, pelos misses, o que falta. Medição: `scripts/taxa_base_local.mjs` (CLI) **ou** aba **`/admin` "Base local"**.

### 1e. Índice das migrações 058–100 (movido do CLAUDE.md em 2026-09-29)
Uma linha por migração, da mais recente para a mais antiga; DDL nas próprias migrações (`backend/migrations/`). Aditivas por regra. *(`off_full` e `ean_lookup` foram criadas por script, não por migração numerada — ver §1d e abaixo.)*

- **107** — `despensa.sku_id` (único) e `ean` opcional: uma linha é um código de barras OU um produto da casa. `GET /api/produto/despensa` só traz os sem código com `?todos=1` (v2); `GET /despensa/sugestoes` = o que veio no último talão; `GET /comparaveis` = já comprados com tabela nutricional, por tipo.
- **106** — `fatura_job.envio` (id gerado no telefone, único por utilizador): a mesma foto reenviada devolve o mesmo job em `POST /api/faturas`, não cria outra leitura.
- **105** — `fatura.revisto_em`/`revisto_por`: leitura duvidosa conferida por uma pessoa. `GET /api/faturas/:id` devolve `nota.duvida` (porquê: soma, total, dia, linhas; e se há foto), `POST /api/faturas/:id/confirmar {data?}` põe `needs_review=0` e os preços voltam a contar (`normaliza/duvidaTalao.js`).
- **104** — `lista_op` (`op` = id gerado no telefone, `item_id`): adicionar e +/- da lista feitos uma só vez, mesmo reenviados com rede fraca (`src/listaOp.js`; o campo `op` é opcional em `POST /lista`, em cada produto do `/lote` e no `PATCH {inc}`).
- **103** — `cupom` (loja, cartão, desconto, texto, validade, `por_ativar`, `atual`): cupons dos cartões de cliente. `GET /api/lista` devolve `cupons[]` em cada item (`normaliza/cuponsLista.js`); entram por `scripts/importar_cupons.mjs`.
- **102** — QR fiscal lido no telefone: `fatura_job.qr` (texto do QR enviado com a foto) e `fatura.atcud` (código único do documento, com índice; dedup exata em `duplicadaPeloQr`; `GET /api/faturas` devolve também `nif`, `numero_fatura` e `atcud`, para o telefone reconhecer repetidos). `POST /api/faturas` aceita o campo opcional `qr`. Ver Conceito §4.10.
- **101** — `catalogo_preco_datado.condicao` (ex.: 'Lidl Plus'; NULL = preço para todos) e a vista `v_preco_vigente` com ela. Usado em `normaliza/promocoesLista.js`: cada item de `/api/lista` traz `promo` (`loja, nome, marca, tamanho, preco, antes, por_kg, condicao, de, ate, comeca_depois`) ou null. Só descontos verdadeiros do Aldi/Lidl, em vigor ou a começar em ≤7 dias, do mesmo tipo de produto e abaixo do que a casa paga por kg/L; na dúvida não avisa.
- **100** — `catalogo_preco_datado` + vista `v_preco_vigente`: preços com datas (Aldi PT: promoção desta semana, da próxima e preço normal). `catalogo_produto.preco` fica NULL nessas fontes; ler sempre pela vista.
- **099** — `lista_item.lista` VARCHAR(16) NOT NULL DEFAULT `'bigbag'` + índice `(lista, estado)`: várias listas de compras na mesma casa. `'bigbag'` = a do BigBag (todas as linhas antigas); `'simples'` = a da app `/lista`. O pedido escolhe a lista pelo header `X-Lista` (ou `?lista=`), validado em `src/listaId.js` (desconhecido → `bigbag`). Todas as rotas de `/api/lista` filtram por ela; `reconciliarListaComFatura` (talão lido) atua nas duas de propósito.
- **098** — verificação de nomes com **falha visível**: `verificacao_nome.resultado` ganha `'nao_verificado'` (suspeito que a 2.ª opinião não chegou a ver — modelo em baixo, timeout, JSON inválido) + `fatura_job.verificacao_nomes` (`nao_aplicavel`|`sem_suspeitos`|`verificado`|`nao_verificado`). Antes a falha devolvia `[]` em silêncio
- **097** — `fatura.data_compra` DATETIME→**DATE** — a data da compra é um DIA-calendário, não um instante (bug real: servidor Europe/Berlin + browser BR recuava a compra 1 dia). Par com `db.js` `dateStrings:['DATE']` (colunas DATE voltam `'YYYY-MM-DD'`, nunca `Date`) e `normaliza/dia.js` `parseDia` partilhado front/back (teste corre sob `TZ=America/Sao_Paulo` e UTC)
- **096** — `nutricao_auditoria`, veredictos da **auditoria de nutrição por LLM** ANTES da revisão humana — gemini-flash julga os suspeitos determinísticos [envelope C2, `sal=0` em família salgada] e dá ok|erro|incerto + campo errado + valor típico [`ingest/auditarNutricaoLLM.js`, `scripts/auditar_nutricao_llm.mjs`]; NÃO altera dados, só analisa; ex.: "Gouda sal=0→erro, ~1,8 g"
- **095** — `base_local.ns_nota100`/`ns_grau`/`ns_pontos`/`ns_classe`/`ns_familia`, Nutri-Score numérico **materializado** p/ AUDITORIA — cache regenerável (`scripts/calcular_nutriscore_base_local.mjs`, chamada no fim do `build_base_local`), NUNCA canónica (a verdade é `nutriScore()` on-the-fly no `/info`); auditar inconsistências = `SELECT … GROUP BY LOWER(nome) HAVING MAX(ns_nota100)-MIN(ns_nota100) grande`
- **094** — `usuario.senha_hash`/`nome`, auth própria — ver §Autenticação
- **093** — collation `historico_produto`→unicode_ci
- **092** — `fatura_job`, fila do talão ASSÍNCRONO — ver Pipeline
- **085-091** — receitas/foto/imagem/idx, ver `migrations/`
- **084** — `programa_sinal`, sinal QUALITATIVO de programa de laboratório por EAN×fonte (postura 2): VLM só detecta existência+nome do programa (nunca preço/percentual), validação obrigatória (estruturado/texto→VALIDADO; só-VLM→≥2 capturas), expira_em=ultima_confirmacao+14d, percentual_indicativo NULL (porta p/ regras curadas); só schema, captura/cron/UI = tarefas seguintes
- **083** — `alerta_log.preco_cond`+`preco_cond_fonte`+`preco_cond_obs`, PBM informativo no alerta do Trilho A — o motor de gatilho dispara só sobre TABELA, captura o condicional p/ informar
- **082** — `usuario_monitor`+`alerta_log`, monitor de preço GLP-1 POR USUÁRIO — schema do Trilho A: baseline declarado/sugerido, gatilho limiar 8% E piso R$80, FK→usuario(email) CASCADE p/ exclusão LGPD; motor de gatilho+push = tarefas seguintes
- **081** — `medicamento_curado`, override curado de força clínica+qtd da classe GLP-1 (Cluster 2, aditivo; a equivalência lê COALESCE(curado,medicamento))
- **080** — `medicamento_monitor_hist.preco_cond`, PBM no histórico do monitor
- **079** — `catalogo_produto.preco_cond`/`preco_cond_obs`, preço condicional (desconto do laboratório/PBM)
- **078** — `medicamento_monitorado` + `medicamento_monitor_hist`, monitor 4/4h de preço+estoque dos remédios monitorados — ver §Medicamentos
- **077** — `medicamento_explicacao`, cache do "para que serve" LLM
- **076** — `anvisa_registro` + `medicamento.categoria_anvisa`/`principio_ativo`, enriquecimento oficial ANVISA Dados Abertos — ver §Medicamentos
- **075** — `medicamento`, vertical de remédios BR — ver abaixo
- **074** — `catalogo_preco_hist`, histórico de preço do catálogo append-only — ver harvest
- **073** — `lista_item.unidade`/`qtd_medida`, quantidade por peso
- **072** — `nutricao_usda`, USDA SR Legacy/FoodData Central — ~6,5k alimentos GENÉRICOS por 100g, DOMÍNIO PÚBLICO, 3.º nível do matcher (cauda longa)
- **071** — `nutricao_fao`, FAO/INFOODS uFiSh+uPulses — 100 alimentos globais por 100g (peixes+leguminosas), COMPLEMENTA a TACO (tapa pescados/leguminosas que a TACO cobre mal), licença CC BY-NC-SA permite uso não-comercial
- **070** — `nutricao_taco`, TACO/NEPA-UNICAMP — 591 alimentos GENÉRICOS BR por 100g, nutrição AUTORITATIVA grátis p/ arroz/feijão/frango/frutas que o OFF/retalho BR não cobre
- **069** — `catalogo_produto.pdp_em` (timestamp do enriquecimento PDP Pão de Açúcar)
- **068** — `base_local.seq` AUTO_INCREMENT, sync por seq monotónico p/ apanhar crescimento vivo
- **067** — `base_local` + `base_local_evento`, base de identificação+nutrição pré-construída p/ o telefone + telemetria hit/miss
- **066** — `perfil_membro.saude_estado` JSON, editor de saúde
- **065** — `fila_vetorizar`, fila de vetorização em fundo
- **064** — FULLTEXT `catalogo_produto(nome,marca)`
- **063** — `ean_empresa`, prefixo→marca
- **062** — `usuario`, país/locale
- **061** — `categoria_ancora`
- **060** — `marca_perfil`
- **059** — `produto_busca`
- **058** — `catalogo_produto.product_type`

- **`ean_lookup` (tabela materializada, sem migração — `scripts/build_ean_lookup.mjs`, 2026-07-02) + vista `v_ean_lookup`:** EAN → (`nome`, `marca`, `categoria`, `grupo`, **`vertical`** mercearia|pet|farmacia) para **consulta cross-projeto** (a Noteca lê-a). Fonte: `catalogo_produto` deduplicado + `medicamento`; `grupo` via `grupoDeNome`; ração → `grupo='pet'`. Rebuild no **cron diário 06:30** (2026-09-29): tabela nova + `RENAME TABLE` atómico (o grant da Noteca, user `lerqrcode`, é só na VISTA, que resolve o nome por query → nunca vê vazio) + guard de encolhimento (<90% → aborta, `--forcar` passa por cima).

### Notas de design
- **`preco_por_base` é o que faz a comparação funcionar.** Para itens por peso (fruta a granel), `preco_liquido` sozinho não é comparável; `preco_por_base` (€/kg) é. Para itens por unidade, é o preço por unidade. As funções de comparação consultam sempre `preco_por_base`.
- **`preco_liquido` = preço impresso na linha, NÃO raspado pelo desconto de cartão.** O desconto global ("Desconto Cartão Utilizado") é um desconto da NOTA aplicado no pagamento, não atribuível a produtos — espalhá-lo cêntimo a cêntimo distorcia cada preço (um sumo de 2,49 aparecia como 2,37). Fica só em `fatura.desconto_global`. Consequência: `Σ preco_liquido` = subtotal (valor dos produtos), não o total pago; a diferença é o benefício do cartão.
- **`total_reconciliado` vs `total_impresso`** é a tua métrica de qualidade da extração embutida no schema: se não baterem (`Σbase − desconto_global ≠ total`), a extração perdeu/inventou/leu mal um item ou um desconto.
- **`metodo_extracao`** na fatura permite-te, mais tarde, comparar VLM vs OCR+LLM em dados reais (a tua experiência) — sabes que abordagem gerou cada registo.
- **`is_clearance` / `is_non_product`** são as flags das regras de negócio; as funções de consulta filtram-nas para não poluir o histórico.
- **`descricao_original`** é o **nome limpo** do produto (qtd/peso/preço/IVA vão para os campos próprios: `quantidade`, `linha_peso`, `preco_*`, `taxa_iva`). A extração estruturada (`peso_kg`/`preco_base_impresso`) entrega-o limpo na origem; `limparDescricao` é a rede de segurança. **Fonte de auditoria do que foi lido = a imagem da nota** (`ficheiro_original`) + o `extracao_json`.
- **Normalização de SKU corre na ingestão (Camadas 1-3).** Logo após gravar a fatura, cada item é resolvido para um `sku_normalizado` (alias-cache → canonicalização por LLM → match por similaridade); o script de lote `normalizar_skus` é a rede de segurança para o que ficar sem SKU. A canonicalização **corrige erros óbvios de leitura/OCR** ("OLO GIRASSOL"→"Óleo de Girassol", "RUPA TOMATE"→"Polpa de Tomate") usando conhecimento de produto — mas com guarda-corpos: **nunca altera números** (quantidade/preço vêm intactos da extração, não passam por esta camada), **nunca inventa** (se ilegível/ambíguo, baixa a confiança e o item fica para revisão com `sku_id` null), e a imagem da nota fica sempre para auditoria. As consultas mostram `COALESCE(nome_canonico, descricao_original)`, por isso o nome corrigido aparece automaticamente.
- **Interface de operador (`/admin`) + tabela `revisao` (migração 011).** Tela desktop para gerir SKUs canónicos (renomear, associar/dissociar descrições, fundir dois produtos) e rever a leitura de cada nota (imagem + itens, marcar certa/errada com comentário). API em `/api/admin/*` (protegida); a imagem da nota vem de `GET /api/faturas/:id/imagem`. A tabela `revisao` (fatura_id, veredicto ok/erro, comentário, operador) guarda o feedback humano — o sinal para priorizar melhorias por mercado/produto. A **aba Revisão** (`GET /api/admin/baixa-confianca`) é uma worklist ordenada por confiança: itens sem SKU (não resolvidos) + mapeamentos de baixa confiança (`sku_alias.confianca` < limiar), do pior para o melhor; os legados sem pontuação (NULL) contam à parte e pontuam-se ao reprocessar.

---

## 2. Funções de Tool Use (contrato para o LLM)

Formato compatível com OpenRouter / OpenAI tools. O LLM recebe a consulta (transcrita ou escrita) e escolhe a função; o backend executa a query e devolve JSON; o LLM formula a resposta em português.

```json
[
  {
    "type": "function",
    "function": {
      "name": "buscar_ultima_compra",
      "description": "Devolve a compra mais recente de um produto: preço pago, loja e data. Usar quando o utilizador pergunta quanto pagou ou onde comprou um produto da última vez.",
      "parameters": {
        "type": "object",
        "properties": {
          "produto": {
            "type": "string",
            "description": "Nome do produto em linguagem natural, ex. 'manteiga', 'leite meio-gordo'. O backend faz a correspondência ao SKU canónico."
          }
        },
        "required": ["produto"]
      }
    }
  },
  {
    "type": "function",
    "function": {
      "name": "comparar_precos_por_loja",
      "description": "Compara o preço de um produto entre as várias lojas, do mais barato ao mais caro, usando o preço por unidade-base (€/kg, €/L ou €/un). Usar para perguntas do tipo 'onde está mais barato'. Exclui itens em fim de validade.",
      "parameters": {
        "type": "object",
        "properties": {
          "produto": {
            "type": "string",
            "description": "Nome do produto em linguagem natural."
          }
        },
        "required": ["produto"]
      }
    }
  },
  {
    "type": "function",
    "function": {
      "name": "historico_preco",
      "description": "Devolve a evolução do preço de um produto ao longo do tempo (lista de preço por data e loja). Usar para perguntas sobre subida/descida de preço ou 'quanto custava antes'.",
      "parameters": {
        "type": "object",
        "properties": {
          "produto": {
            "type": "string",
            "description": "Nome do produto em linguagem natural."
          },
          "desde": {
            "type": "string",
            "description": "Data inicial opcional, formato ISO 'YYYY-MM-DD'. Se omitida, todo o histórico."
          }
        },
        "required": ["produto"]
      }
    }
  },
  {
    "type": "function",
    "function": {
      "name": "total_gasto",
      "description": "Soma quanto foi gasto num produto, categoria, ou no total, num período. Usar para 'quanto gastei em X este mês/ano'.",
      "parameters": {
        "type": "object",
        "properties": {
          "alvo": {
            "type": "string",
            "description": "Produto ('café'), categoria ('Laticínios'), ou 'tudo' para o total geral."
          },
          "periodo_inicio": {
            "type": "string",
            "description": "Data inicial ISO 'YYYY-MM-DD'."
          },
          "periodo_fim": {
            "type": "string",
            "description": "Data final ISO 'YYYY-MM-DD'. Se omitida, até hoje."
          }
        },
        "required": ["alvo", "periodo_inicio"]
      }
    }
  },
  {
    "type": "function",
    "function": {
      "name": "tendencia_precos",
      "description": "Produtos que ficaram MAIS CAROS ou MAIS BARATOS ao longo do tempo: variação % entre a 1ª e a última observação de cada produto (preço por unidade-base). Usar para 'que produtos subiram/desceram de preço', 'o que ficou mais caro/barato ultimamente', 'tendência de preços'.",
      "parameters": {
        "type": "object",
        "properties": {
          "desde": { "type": "string", "description": "Opcional ISO 'YYYY-MM-DD'. Para 'ultimamente/recentemente', ~90 dias atrás. Omitido = todo o histórico." },
          "loja": { "type": "string", "description": "Opcional: cadeia/loja." }
        },
        "required": []
      }
    }
  },
  {
    "type": "function",
    "function": {
      "name": "comparar_lojas",
      "description": "Que CADEIA/supermercado tende a ser mais barato para os produtos do usuário. Compara o preço por unidade-base dos produtos vistos em ≥2 lojas e ordena as lojas por 'vitorias_pct' (% de vezes que é a mais barata). Usar para 'onde costumo comprar mais barato', 'qual o supermercado mais barato para mim'. Sem parâmetros.",
      "parameters": { "type": "object", "properties": {}, "required": [] }
    }
  }
]
```

### Notas sobre o contrato
- **Correspondência produto → SKU é do backend, não do LLM.** O LLM passa "manteiga" em texto livre; o backend resolve para o(s) SKU(s) canónico(s) — provavelmente fuzzy match / embeddings sobre `nome_canonico`. Isto isola a parte difícil (a normalização) numa camada testável, em vez de a empurrar para o prompt.
- **Datas sempre ISO** no contrato; o LLM converte "este mês" → intervalo antes de chamar (ou o backend interpreta — decidir na implementação, mas ISO no contrato evita ambiguidade).
- **Filtros implícitos:** as comparações e históricos excluem `is_clearance` e `is_non_product` por omissão. A poupança de fim-de-validade pode ser uma função futura à parte.
- **Resposta do backend → LLM:** JSON simples e achatado (ex. `{"produto":"manteiga Mimosa","preco":2.19,"loja":"Pingo Doce","data":"2026-05-28"}`), para o LLM formular naturalmente.

---

## 2b. Rotas HTTP (contrato da API) — todas atrás de `requireAuth`

Resumo das rotas montadas em `backend/src/routes/`. Todas exigem sessão. **`requireAuth` (`backend/src/auth.js`, 2026-06-14)** aceita, por ordem: (1) **Bearer JWT do Zitadel** — valida assinatura via JWKS + issuer (`jose`, `createRemoteJWKSet`/`jwtVerify`), obtém o email (token ou `/oidc/v1/userinfo` cacheado) e exige-o na **allowlist** (`config.auth.allowlist` ← `AUTH_ALLOWLIST`); **403** se autenticado mas fora da allowlist; (2) **HTTP Basic** (`ENABLE_TEST_AUTH`/`TEST_USERS`) de fallback durante a migração. `config.auth.oidcIssuer` (`OIDC_ISSUER`, default `https://auth.hal9klabs.com`). **NÃO envia `WWW-Authenticate: Basic` no 401** (senão o browser abria o diálogo nativo de Basic e tapava o login OIDC da app). **Login Google a funcionar** (utilizador regista-se sozinho; allowlist por email). Detalhe completo do IdP em `docs/Auth_Zitadel.md`.

**Sessão / utilizador (`server.js`, top-level):**
- **`GET /api/me`** — devolve `{ user }` com email + **`nome`** (primeiro nome legível das claims OIDC: `given_name` do Google, senão a 1.ª palavra de `name`; `null` → o frontend cai no email).
- **`POST /api/me/pais`** — atualiza o `pais` do `usuario` (062) e invalida o cache da auth (o próximo `/api/me` já reflete).

**Busca por nome (2026-06-15):**
- **`GET /api/produto/autocomplete?q=`** — sugestões ao escrever na lista (v2 e app Lista), desde 2027-01-02 **só produtos** (`src/sugestoesCasa.js`, em memória, ~30 ms). Três origens: o que a casa já ESCREVEU, o que já COMPROU (talões; renovado a cada 10 min) e a tabela de produtos comuns em PT-BR (`normaliza/produtosLista.js`, ~700, revista à mão). O que vem de talão ou código de barras só entra se começar por um produto da tabela e se repetir. Ordem: nome inteiro > começa pelo texto > está mais à frente; depois, o que mais se escreve e compra. Com duas letras, só o que começa por elas. Devolve `{sugestoes:[{nome, mostrar, casa, …}]}`: `nome` vai para a lista (acha o preço), `mostrar` é o que se lê. `modo` já não conta. Falta um produto? Acrescentar à tabela.
- **`acharPorNomeMarca(pool,{nome,marca,tamanho,termos})`** (`normaliza/resolverPorNome.js`, **LIGADA** — usada por `consolidarProduto` e por `acharGemeo`) — EAN desconhecido → busca o **mesmo produto sob OUTRO EAN** no `off_full` E no nosso `catalogo_produto` (FULLTEXT `ft_nome`/`ft_nome_marca` 064; marca = gate forte via `nomeCondizGemeo`; tamanho desempata) → candidatos com nutrição+`imagem_url`. `acharGemeo` cruza ainda com o match-por-imagem (`matchImagem.js`) e enfileira a vetorização em fundo (`fila_vetorizar` 065) quando o download da imagem demora.

### Faturas — `/api/faturas` (`faturas.js`)
- **`POST /`** — ingestão (multipart, campo `fatura` = imagem **ou** PDF; campo opcional `origem` = `scan|foto|galeria|arquivo`). PDF → texto+LLM; imagem → VLM. Auto-correção em loop (realimenta discrepância do total + linhas inconsistentes), normalização (formato → `preco_por_base`), persistência com **deduplicação endurecida**, canonicalização inline (resolve `sku_id`), recompute de ppb, auto-correção de outliers, merge de nomes idênticos, e **enriquecimento OFF dos EANs vindos na linha do talão** (Makro → `produto_ean` autónomo). Devolve resumo + sinal de qualidade (`extracao_bate`, `needs_review`, `discrepancia`, itens). Se duplicada: `{ duplicada:true, fatura_id }` e apaga a imagem órfã.
- **`GET /`** — lista de notas (data, loja, nº de itens, total), data desc.
- **`GET /gastos`** — resumo de gastos doméstico: `{ atual, anterior, media, total_geral, variacao, serie }` (série mensal, últimos 12 meses) + `por_loja` do mês corrente. (Declarada ANTES de `/:id` para não colidir.)
- **`GET /:id`** — itens de uma nota. Por item devolve agora também **`ean`** (`COALESCE(item.ean, EAN da identificação por foto)`), **`marca`** (do OFF/VLM), **`tipo_alimento`** (`produto_generico.tipo`) e `tem_generico` — para a app mostrar identificação/nutrição.
- **`GET /:id/imagem`** — serve a imagem original (revisão do operador).

### Produto / conselheiro de saúde — `/api/produto` (`produto.js`)
- **`POST /identificar`** (multipart `fotos[]` ≤10, + `ean`/`sku_id`/`item_id` opcionais) — corre o **VLM** sobre as fotos do rótulo E consulta o **OFF** pelo EAN; valida o EAN pelo dígito verificador (`ean_rejeitado` se falhar); guarda as fotos em disco (ligadas ao item) e faz upsert em `produto_ean` + `produto_nome` — **a ficha gravada é a FUSÃO** (`fundirFichaEan`, ver migração 052), com o VLM/OFF desta chamada como fontes extra. Devolve `{ ean, vlm, off, fonte, custo, n_fotos, fotos_guardadas, ean_rejeitado }`.
- **`GET /info`** (`item_id` **ou** `ean`) — `consolidarProduto`: consolida TUDO o que sabemos do produto (funde as linhas de `produto_ean`, genérico dos frescos, fotos; EAN do talão é autoritativo). Devolve ainda **`marca`/`marca_via`** (marca resolvida + proveniência), **`analise_ean`** (país/empresa/validade via `normaliza/ean.js`), **`ficha_magra`** (ficha sem nutrição nem imagem → a UI oferece adotar gémeo) e **`sugestao_nome`** (gémeo achado sob outro EAN). **Gate da sugestão a 3 sinais (2026-06-17):** (1) `nomeCondizGemeo` (nome/termos condizem, não só a marca); (2) **família tem de bater** (`familiaPorNome`; só rejeita quando ambas conhecidas e diferem — Páprica/especiarias ≠ Milho/conservas) e **nunca em não-alimento** (`tipo!=='non_food'`); (3) **`confirmarGemeoPorImagem`** (CLIP) — a sugestão ganha **`confirmada_imagem`** (`score≥0.72`) comparando a foto do utilizador (`produto_foto`) com a imagem do candidato; a UI só mostra a **foto** do candidato com `confirmada_imagem` (sem foto de referência → escondida).
- **`GET /analise`** (`item_id` ou `ean`, `?forcar=1`) — análise **factual e não clínica** (ingredientes, NOVA, Nutri-Score, destaques), cacheada em `produto_analise` (chave EAN ou `sku:<id>`).
- **`GET /personalizado`** (`item_id` ou `ean`) — avaliação à luz do **perfil ativo**: alertas determinísticos (`alertasDoPerfil`) + parecer do LLM (`avaliarParaPerfil`). `{ perfil:null }` se não houver perfil ativo.
- **`POST /ler-ean`** (multipart `foto`) — VLM lê os dígitos do código de barras de uma foto (fallback do scanner ao vivo); valida o dígito verificador.
- **`GET /consultar`** (`?ean=`, `?pt=1`) — consulta por EAN SEM ligação a nota (scan no mercado): nossa base → OFF → catálogo; guarda (`item_id` NULL) para uso futuro. **Resolução do NOME é PT-first** (`nomeCatalogoPt`: nome de loja PT do catálogo para o MESMO EAN ganha ao OFF estrangeiro; senão tradução LLM — em fundo na ficha, **síncrona com `?pt=1`** para o scan→lista nunca mostrar FR/EN/ES). EAN que não resolve em lado nenhum é **registado** (`fonte='pendente'`) em vez de descartado. `{ ean, encontrado, fonte, nome }`.
- **`POST /foto`** (multipart `foto`) — câmara "inteligente": classifica a foto (`talao`/`produto`/`outro`); se produto, tenta o EAN (rótulo ou OFF-por-nome) e devolve a consulta.
- **`GET /despensa`** — inventário por SCAN (tabela `despensa`, 049), ordenado pelo scan mais recente. **`POST /despensa`** (`{ean, nome?}`) — upsert por EAN ("tenho isto em casa"); completa nome PT/marca/validade pela ficha. **`DELETE /despensa/:ean`** — tira (consumido/engano).
- **`GET /por-identificar`** — worklist de itens embalados (não-frescos) sem EAN identificado, por compra desc.
- **`GET /foto/:id`** — serve uma foto de produto (caminho da BD, com auth).
- **BASE LOCAL (telefone, migrações 067-068):**
  - **`GET /base-local-fichas`** (`?desde_seq=`) — serve a `base_local` (~63k EANs PT+Mercadona-ES com nutrição) **incremental por cursor de `seq`** (apanha o crescimento vivo) + `versao`. O telefone (`baseLocal.js → sincronizarFichasBulk`) escreve na store `fichas` do IndexedDB; o scan resolve **local-first** (instantâneo/offline).
  - **`POST /local-hit`** (`{ean, hit, origem}`) — telemetria: o telefone diz se RESOLVEU o EAN localmente (hit) ou foi ao servidor (miss) → `base_local_evento`.
  - **`GET /base-local`** (legado v1) — fichas resolvidas (`produto_ean`+análise, completas) + catálogo nome→EAN incremental por id. Usado pela v1 (App.jsx, congelada); a v2 usa o `base-local-fichas` acima.
  - *Crescimento:* `consultarOuGuardar` faz `upsertBaseLocal` (origem `uso`) a cada EAN resolvido no servidor → entra na base partilhada de todos.

### Perfil nutricional — `/api/perfil` (`perfil.js`)
- **`GET /`** — lista perfis, o ativo primeiro; por perfil devolve **`resumo`** (características ativas) + **`saude_estado`** (inativas + demografia, 066).
- **`POST /`** (`{ nome, texto, demografia? }`) — carrega/atualiza um perfil: extrai o `resumo` estruturado (LLM) e fica **ativo** (upsert por nome; ativa só este); a **`demografia`** (email/idade/sexo/peso/altura) entra em `saude_estado` sem poluir o `resumo`.
- **`POST /:id/ativar`** — torna esse perfil o ativo (`ativo = IF(id=?,1,0)`).
- **`POST /:id/saude`** (`{ ativas, inativas, demografia, notas }`) — editor de saúde (066): só as **ativas** entram no `resumo` (que a avaliação lê); **inativas** + **demografia** ficam em `saude_estado`; não mexe no `texto` original.

### Operador — `/api/admin` (`admin.js`)
- **Nomes:** `GET /nomes` (sugestões pendentes), `POST /nomes/gerar` (LLM das variantes em `produto_nome`), `POST /nomes/:skuId/aplicar` (renomeia, guarda anti-colisão → 409), `POST /nomes/:skuId/rejeitar`.
- **EANs:** `GET /match-eans` + `POST /match-eans/gerar` (propostas de EAN por matching de nome → `match_ean_sugestao`), `POST /match-eans/:id/aprovar|rejeitar` (ao aprovar, o produto ganha ficha+nutrição; propaga o EAN aos irmãos OCR).
- **SKUs:** `POST /skus/merge` (funde `de`→`para`; **preserva** itens + `sku_alias` + `produto_nome` + `produto_ean` + genérico — nomes de talão intactos p/ matching futuro), `POST /skus/auto-merge`.
- **Itens** (inspeção/correção do item cru): `GET /itens?q=&ordenar=loja&todos=1` (todas as propriedades extraídas; por defeito só com EAN ou a precisar; colapsa iguais), `GET /itens-resumo` (cartões EANs distintos / por-identificar), `POST /itens/:id/ean` (define/limpa o EAN à mão — valida dígito verificador + enriquece ficha por OFF/catálogo), `PATCH /itens/:id` (edita qualquer campo; dar peso recalcula €/base e limpa `peso_em_falta`).
- **Uso** (telemetria): `GET /uso?dias=` — mapa por funcionalidade (usos · última vez · quem). Eventos `ui` entram por `POST /api/telemetria` (top-level, `server.js`).
- **Base local** (cobertura do telefone, 067-068): `GET /base-local?dias=` — `{ resumo (taxa hit telefone vs servidor), base (tamanho por origem), porOrigem, porDia, misses }`. Os **top misses** vêm cruzados com `off_full` (nome/marca/país) = candidatos a adicionar à base (p.ex. LIDL/ALDI). Aba "Base local" no `/admin`.

### Funções de apoio (ingestão)
- **`ingest/produto.js`:** `extrairProdutoFotos` (VLM sobre N fotos, **com RETRY 2× em JSON malformado**), `consultarOFF` (Open Food Facts por EAN), `analisarProduto` (análise factual), `caracterizarProdutoNome` (fresco vs. processado + nutrição típica), `sugerirNomeCanonico` (melhor nome PT genérico das variantes), `eanValido` (check-digit GTIN-8/12/13), `lerEanDeFoto`, `analisarFotoProduto` (classifica talão/produto/outro), `buscarOffPorNome`, **`arbitrarMarcaNome({off,vlm,fotos})`** — árbitro **multimodal** de nome/marca (modelo de extração, lê as fotos + julga OFF↔VLM); só é chamado **no conflito** OFF↔VLM (em `consolidarProduto`).
- **`normaliza/ean.js` (sinais do EAN, puro):** `eanValido` (check-digit), `eanInterno` (EAN de loja/interno, sem GS1), `paisDoEan` (país GS1 pelo prefixo), `analiseEan(ean,{empresa})` (objeto consolidado país/empresa/validade — exposto pelo `/info` como `analise_ean`).
- **`ingest/filaVetor.js` (fila de vetorização, 065):** `enfileirar(pool,itens)`, `processarFila(pool,{lote})`, `iniciarWorkerFila(pool,{intervaloMs,lote})` — worker em fundo que esvazia `fila_vetorizar` (baixa imagem → vetoriza → upsert no Qdrant).
- **`normaliza/matchImagem.js` (match-por-imagem / Qdrant):** `vetorizarVariasB64(b64s)` (CLIP em lote), `cosseno(a,b)`, `uuidDoEan(ean)` (id determinístico do ponto), `upsertVetores(pontos)`, `eansNoQdrant(eans)` (quais já estão vetorizados), + `matchImagemB64`/`matchPorVetor`/`estadoMatchImagem`.
- **`normaliza/resolverPorNome.js` (gémeo por nome):** `acharGemeo(pool,{fotoB64,nome,marca,tamanho,termos,tipoTexto,eanProprio})` — orquestra texto (catálogo+`off_full` via `ft_nome_marca`/`ft_nome`) **e** imagem; `nomeCondizGemeo({nome,marca,termos,candNome})` (gate de coerência do candidato); `acharPorNomeMarca` (busca textual pura — ver §2b). A **sugestão da ficha** (`consolidarProduto`) acrescenta a estes o gate de **família** (`familiaPorNome`) + **não-alimento** e a **confirmação por imagem** `confirmarGemeoPorImagem` (CLIP: foto do utilizador × imagem do candidato → `confirmada_imagem`).
- **`normaliza/categoria.js`:** `marcaEhTipo(marca)` — marca que é, na prática, um tipo de produto (entra na decisão de grupo/exibição).
- **`ingest/extract.js`:** `parseJsonLoose` agora tolera **vírgulas finais** (trailing commas) no JSON do VLM/LLM antes de desistir.
- **`ingest/perfil.js`:** `perfilParaTexto(resumo)` — serializa o resumo do perfil num **bloco etiquetado** (em vez de JSON cru) para o prompt de `avaliarParaPerfil`/`compararProdutosLLM`.
- **`ingest/perfil.js`:** `extrairPerfil` (texto → resumo estruturado), `alertasDoPerfil` (determinístico; grupos de sinónimos de alergénios PT↔EN/OFF, limpa prefixos `en:`/`pt:`), `avaliarParaPerfil` (parecer do LLM, factual não clínico), `perfilParaTexto` (resumo → bloco etiquetado p/ o prompt).
- **Modelos:** ver `Conceito §4.7` (fonte única; valores em `config.js`, reservas em `modelos.js`).

#### Deduplicação de faturas (endurecida — `ingest/persist.js`)
Quatro redes, em cascata, para sobreviver a erros de leitura do VLM (nome de loja, data):
1. **Número do documento por CADEIA** (`l.cadeia = ? AND numero_fatura = ?`) — o critério mais fiável; sobrevive a `loja_id` diferente por nome mal lido.
2. **Por loja:** `numero_fatura` OU `DATE(data_compra) = DATE(?) AND total_impresso` (apanha as antigas sem número).
3. **Assinatura forte:** cadeia + `DATE()` igual + total + nº de itens (praticamente impossível colidir entre compras distintas).
4. **Sobreposição de preços:** cadeia + total + nº de itens, confirmada por interseção dos `preco_liquido` (`sobreposicaoPrecos`, tolerância ±0,02 de OCR; exige ≥70% de sobreposição). Apanha duplicados com data/preços lidos de forma diferente entre leituras.

`item.ean` (EAN da linha do talão) é gravado só se passar `eanValido`.

---

## 3. Notas de implementação v1 (2026-06-05) — suposições registadas

Implementação inicial das 4 funções em `backend/src/queries.js`, com teste de integração (`backend/test/queries.test.mjs`, 7 casos, transação + `ROLLBACK`). Decisões tomadas com autonomia (reversíveis), a confirmar/afinar:

- **Correspondência produto→SKU = LIKE ingénuo v1.** `matchProduto()` faz `LIKE '%termo%'` sobre `nome_canonico`, `marca` e `descricao_original`. É o ponto de troca para fuzzy/embeddings (conceito §4.2); está isolado numa função para não mexer nas queries quando evoluir. A collation `utf8mb4_unicode_ci` dá match insensível a maiúsculas/acentos de borla.
- **`buscar_ultima_compra`** exclui `is_non_product` mas **inclui** `is_clearance` (é uma compra real); devolve a flag `is_clearance` para o caller saber.
- **`comparar_precos_por_loja`** usa a observação **mais recente por loja** (`ROW_NUMBER()`), exclui clearance/não-produto e exige `preco_por_base IS NOT NULL`.
- **`total_gasto`** exclui `is_non_product` e **inclui** `is_clearance` (gasto real). `'tudo'` = total de gasto **em produtos** (sacos/taxas fora), não a fatura bruta — reversível se preferires o total absoluto. `alvo` casa categoria **ou** produto.
- **Datas de saída** via `DATE_FORMAT(...,'%Y-%m-%d')` → strings ISO no JSON (não objetos `Date`).
- **Sem rota HTTP de consulta ainda.** As funções são uma biblioteca testável; a exposição por endpoint fica **atrás de auth** (requisito de segurança), a implementar com o OAuth.

### Adições (2026-06-06) — `tendencia_precos` e `comparar_lojas`
- **`tendencia_precos`** — para cada produto com ≥2 observações de `preco_por_base` em datas diferentes, compara a 1ª e a última (via `FIRST_VALUE` em janelas asc/desc) e devolve a variação %, ordenado pelo maior movimento. Exclui clearance/não-produto/revisão. *"Ultimamente"* → o LLM passa `desde` ≈ 90 dias atrás. (Nota: alguns movimentos extremos refletem ruído de formato a montante, não preço real — é o sinal honesto da `preco_por_base`.)
- **`comparar_lojas`** — para os produtos vistos em **≥2 cadeias**, compara o `preco_por_base` mais recente por cadeia ao mínimo; ordena as cadeias por **`vitorias_pct`** (% de produtos em que é a mais barata). O `premio_medio_pct` é **limitado a 100%/produto** para um outlier não dominar a média. Devolve `produtos_comparados` para o LLM assinalar amostras pequenas. Vazio se não houver produtos comparáveis (honesto).
- **Modelo de consulta** (atual: `Conceito §4.7`). *Histórico:* era o `gemini-2.5-flash` (full), não o "lite" da mesma geração: o lite era inconsistente a chamar ferramentas (ora chamava, ora devolvia bolha vazia). A consulta é fração mínima do custo. Defensivas no loop: normalização do nome da ferramenta (modelos que prefixam `namespace.funcao`, ex. `default_api.detalhes_fatura`) e guarda anti-resposta-vazia.

## `GET /api/lista?mercado=<loja>&so=1` — lista feita para um mercado (2026-12-20)
Com `so=1` (no `POST /api/lista/lote`: `so: true`), preço, estimativa de catálogo e promoção vêm só desse mercado e
cada item ganha `la` = `{vezes, data, nome, marca, tamanho, pago?}` (o produto mais comprado lá em 12 meses; `pago` só
quando não há preço comparável) ou `null` (sem compra lá). Só conta o mesmo tipo de produto (`mesmoProduto`).
Sem preço lá, o item leva o de outro mercado e `preco_outro` = a loja, ou `'catalogo'` (mostra-se com "~").
Modo peso/unidade e quantidade habitual continuam a vir de toda a casa. Sem `so`, `mercado` mantém o sentido antigo
(`preco_mercado`, usado pela v1). Conferir com dados reais: `scripts/simular_lista.mjs --mercado=Continente`.
O `onde-ir` devolve também `ativas`: todos os mercados que se podem escolher.

## `GET /api/lista/onde-ir` — a que mercado ir (2026-12-17)

Módulo puro `normaliza/ondeIr.js`; `conselhoMercado` em `routes/lista.js` junta as compras e as promoções. Só leitura.

- **Mercados:** os que a casa visitou ≥3 vezes em 6 meses.
- **Preço de um item num mercado:** mediana das últimas 3 compras lá (12 meses), por kg/L/un com o mesmo tamanho de embalagem para todos; sem isso, o preço da embalagem. Marca pedida → só compras dessa marca. Liquidações e linhas sem peso não contam. Promoção em vigor entra se for mais barata do que o habitual.
- **Nunca comprado lá:** conta o preço habitual e pesa 1 € (outra paragem). Preço 1,8× fora do habitual, ou comprado noutra unidade = outro produto: conta o habitual e não compara.
- **Resposta:** `{ total_itens, com_dados, sem_dados[], mercados:[{ loja, total, tem, faltam, mais_barato, itens:[{ nome, custo, habitual, data, compara, promo | falta }] }], empate, dupla:{ lojas, total, poupa, a_mais } }`. Menos de 3 itens com preço → `mercados: []`.
- **Prova (41 talões de out–dez 2026, escondendo as compras desse dia em diante):** erro mediano do total previsto 5,6%; 253 de 326 linhas a menos de 15% do pago. Mede o preço previsto nos produtos já comprados lá e comparáveis, não se o conselho é o melhor.
