# Fontes de dados, colheita e cron

> Inventário de TODAS as fontes do BigBag, como/quando se atualizam, e as regras duras da colheita. Consolidado em 2026-06-30 (auditoria de frescura + reposição/criação de crons pós-migração netcup). O CLAUDE.md tem só o ponteiro.

## Regras DURAS da colheita (dono)
1. **Incremental, UPSERT — NUNCA DELETE.** Toda a colheita faz `INSERT … ON DUPLICATE KEY UPDATE`: produtos novos entram, existentes atualizam, **produtos que saem da loja FICAM**, campos **enriquecidos** (nutrição, `product_type`, `nome_pt`, vetores) **preservam-se** (não estão no INSERT ou usam `COALESCE`). Nunca `DELETE`/`TRUNCATE`+recolher.
2. **Histórico de preço append-only.** Quando o preço muda (ou é novo), o anterior **não se perde** — vai para `catalogo_preco_hist` (`fonte, sku_fonte, ean, preco, moeda, preco_por_base, visto_em`). O preço "vivo" fica em `catalogo_produto.preco`; o histórico é a série.
3. **Guard 0-linhas.** Uma colheita que volta vazia (host bloqueou/mudou) **não apaga** os dados bons.

> **Auditoria de conformidade (2026-06-30):** 3 scripts violavam (1): `scrape_catalogo` e `scrape_mercadona` atualizavam o preço no lugar **sem** escrever o histórico; `carregar_nutripedia` fazia `DELETE`+INSERT. **Os três corrigidos** para UPSERT + histórico.

## Cron (crontab do user `dev` no netcup)
| Job | Quando | Script | Fontes |
|---|---|---|---|
| Monitor de remédios | **4/4h** | `monitorar_precos.mjs` | preço+estoque dos remédios monitorados |
| Continente | noturno (drip, 2000/noite) | `RELER_DIAS=30 … scrape_catalogo.mjs continente` (novos primeiro; o resto do limite relê os de >30 dias → volta completa em ~5 semanas; desde 2026-12-20 os produtos que a casa compra vão à frente e relêem-se todas as semanas, e as fichas sem tamanho ganham-no — `CASA=1` lê só esses) | PT |
| Backup BD | diário 04:10 | `backup_db.sh` | local 14d + R2 off-site 90d |
| Farmácias BR | Dom 00:00 (`refresh_farmacias`) | manifesto `fontes_farmacia.json` | ~16 redes (VTEX/RD/Panvel/Nissei/Araújo) |
| **VTEX BR (supermercados)** | **Sáb 01:00** | `refresh_fontes.mjs` → `fontes_vtex.json` | 25 supermercados |
| **Auchan** | **Ter 01:00** | `scrape_catalogo.mjs auchan` | PT |
| **Pingo Doce** | **Qua 01:00** | `scrape_catalogo.mjs pingodoce` (preço lido do HTML, `normaliza/precoPingoDoce.js`, desde 2026-12-16 — o JSON-LD não o traz; sem EAN) | PT |
| **Lidl** | **Diário 05:20** | `harvest_lidl.mjs` (pesquisa do site, 6 pedidos) | PT |
| **Aldi** PT + ES | **Seg 05:30** | `harvest_aldi.mjs pt` e depois `es` (~1 h) | PT/ES |
| **Mercadona** | **Qui 01:00** | `SO_NOVOS=0 scrape_mercadona.mjs` (sem `SO_NOVOS=0` só vê produtos novos e os preços congelam) | ES |
| **Nutripédia (carregador)** | **Dom 05:00** | `carregar_nutripedia.mjs` (cond. ao NDJSON) | PT nutrição |
| CMED | Qua 01:30 | `carregar_cmed.mjs` | identidade remédios BR |
| Captura programa lab | diário/semanal | `diag/captura_prod.mjs` | sinal de programa |
| `ean_lookup` (Noteca) | **diário 06:30** | `build_ean_lookup.mjs` (rebuild atómico + guard) | deriva de `catalogo_produto` + `medicamento` |
| Pet shops BR | Sáb 03:00 | `refresh_fontes.mjs --manifesto=fontes_pet.json --only=cobasi,americanas-pet` | Cobasi + americanas-pet (~56k, ~92% EAN); Petz/Petlove fora: só abrem a partir do Brasil |

> As linhas a **negrito** foram **criadas em 2026-06-30** (não tinham cron — catálogos de supermercado 2-3 semanas velhos). As outras foram repostas com o crontab pós-migração.

## Motores de colheita (qual script por tipo de fonte)
- **VTEX** (BR supermercados + farmácias): `harvest_vtex.mjs` (orquestrado por `refresh_fontes.mjs`/`refresh_farmacias.mjs`). UPSERT + histórico nativos.
- **Sitemap PT** (auchan/continente/pingodoce): `scrape_catalogo.mjs <fonte>` (robots-compliant, sitemap+ficha). UPSERT + histórico (corrigido 2026-06-30).
- **Mercadona ES**: `scrape_mercadona.mjs` (API). UPSERT + histórico (corrigido).
- **Farmácias não-VTEX**: `harvest_raiadrogasil.mjs` (JSON-LD por EAN), `harvest_panvel.mjs` (BFF), `harvest_nissei.mjs`, `harvest_araujo.mjs` (schema.org PDP). Todas UPSERT + histórico.
- **JSON-LD genérico** (sitemap+schema.org): `harvest_jsonld.mjs`.
- **Só abrem a partir do Brasil** (Pacheco, Drogaria São Paulo, Ultrafarma, Petz, Petlove): **não se colhem** desde 2026-12-27, a saída no Brasil foi apagada. Ver CLAUDE.md.

## Casos especiais
- **Nutripédia (PT):** a RECOLHA corre **no PC** (Cloudflare 403 a IPs de datacenter) → produz NDJSON → `scp` p/ `/home/dev/nutripedia.ndjson`; o **carregador** (`carregar_nutripedia.mjs`, agendado Dom) lê-o e faz UPSERT. Sem NDJSON novo, o cron não faz nada.
- **off_full (~5 M OFF):** import MANUAL por `scripts/importar_off_full.mjs` (`baixar` · `carregar` ao lado da atual · `comparar` · `trocar` · `voltar`; ~1 h) (DuckDB do dump CSV); última importação 21 dez 2026 (a de 15 jun fica em `off_full_velho` até o dono mandar apagar). Trouxe os hidratos, que faltavam: `scripts/completar_hidratos.mjs` preencheu fichas e `base_local`, e a fusão (`completarHidratos`, `validadores.js`) completa as cópias antigas quando as calorias batem. Re-importar é operação grande à parte, não cron.
- **Nutrição genérica** (`nutricao_taco` 591, `nutricao_fao` 100, `nutricao_usda` 6 514, `off_produto` 27 k): **referência estática** — carregadas uma vez, não precisam refresh.
- **ANVISA** (registos): manual (o servidor não alcança a ANVISA → baixar no PC + `scp` + `carregar_anvisa.mjs`).
- **`ean_lookup`** (lookup EAN→nome/marca/grupo/vertical lido pela **Noteca**): materializado por `build_ean_lookup.mjs` — **cron diário 06:30** (depois das colheitas noturnas). Rebuild numa tabela nova + troca atómica; se a construção encolher >10% aborta e mantém a atual (exit 1 no log `logs/ean_lookup.log`).
- **base_local** (réplica do telefone): materializada por `build_base_local.mjs` (idempotente; inclui limpeza A/B + materialização do Nutri-Score) — correr após mudanças grandes.

## Como auditar a frescura (1 query)
Preço/scrape mais recente por fonte de catálogo:
```sql
SELECT c.fonte, COUNT(*) n, MAX(c.scraped_at) ult_scrape,
       (SELECT MAX(h.visto_em) FROM catalogo_preco_hist h WHERE h.fonte=c.fonte) ult_preco
  FROM catalogo_produto c GROUP BY c.fonte ORDER BY ult_preco DESC;
```
Imports em massa: `MAX(importado_em)` (off_full), `MAX(atualizado_em)` (anvisa_registro/base_local), `MAX(cmed_versao)` (medicamento).

> **Verificação de todas as fontes (16 dez 2026):** 45 de 67 em dia. Corrigido: preços da **Mercadona** (parados desde junho, o cron saltava os conhecidos) e do **Continente** (só entravam novos); **CMED** (o ficheiro passou a chamar-se `lista_pmc_…`); **Nissei** (esgotava a memória e não gravava nada → grava a cada 100); recusas 403 da **Araújo** contavam como "não tem"; colheita vazia agora sai com código 1 e aparece como falha no resumo. **Paradas por recusa do site (não contornar):** atacadao, comper, zonasul, paulistao, drogasil, drogaraia, araujo. **Paradas por o proxy BR não responder:** pacheco, drogariasaopaulo (e petz/petlove). **Sem agendamento:** lidl-fr, mercadona-off, consum, piccantino, leclerc, condor, mundial, paodeacucar, superprix, extra; nutripedia espera recolha no PC. **Aldi PT avaliado:** o site publica ~500 promoções da semana (nome, marca, tamanho, preço, €/kg, datas; ~metade não-alimentar), sem EAN nem nutrição, e as categorias normais estão vazias; a app mostra o mesmo folheto.

> **Aldi (16 dez 2026, `harvest_aldi.mjs`, config `scripts/fontes_aldi.json`):** PT, ES e NL usam a mesma plataforma (Aldi Nord); só comida, higiene e limpeza, pelo departamento no caminho da imagem. 1.ª colheita: **PT 328** produtos e 536 preços; **ES 2.588**, só identificação. Sem EAN. **Preços com datas** em `catalogo_preco_datado` (migr. 100): o site mostra já a semana seguinte, por isso `catalogo_produto.preco` fica NULL e lê-se por `v_preco_vigente`. `tipo='normal'` = sem data de fim; `'promocao'` = preço de folheto com data de fim, só é desconto quando há `preco_normal` ou quando é menor que o normal. **Fora do reconhecimento de talões** (`FONTES_FORA_DO_MATCH`): medido com `medir_fonte_talao.mjs` em 151 linhas reais do Aldi, nunca deu melhor candidato que as fontes atuais (PT 0, ES 0). Aldi Süd (Irlanda, Suíça, Reino Unido) é outra empresa e outra API.
>
> **Talões digitais do Lidl (20 dez 2026):** a tarefa agendada no PC (app Claude, `lidl-cupons-taloes-diario`, 8h) lê o site com a sessão do dono (`scripts/lidl_site_pagina.js`, só leitura) e grava os que faltam com `scripts/importar_lidl_site.mjs` (`--ultimos` · ensaio · `--gravar`; regras em `src/ingest/lidlSite.js`). Texto exato, sem foto nem IA na leitura; soma ≠ total ou linha desconhecida → não grava; repetidos recusados pelo código fiscal.

> **Lidl (16 dez 2026, `harvest_lidl.mjs`, config `scripts/fontes_lidl.json`):** lê a pesquisa do próprio site (~280 produtos da semana): tamanho, €/kg ou €/L, promoções com datas e o preço só com Lidl Plus (`condicao`). Substituiu o `scrape_catalogo.mjs lidl`, que gravava "1un" quando não via o tamanho (5.330 linhas corrigidas para sem tamanho; cópia em `/home/dev/lidl_1un_2026-12-16.json`). O site só responde a quem pede o formato dele (`accept` em `fontes_lidl.json`): entre 17 e 21 dez 2026 deu 401 a `application/json` e as promoções do Lidl sumiram da app sem aviso; o formato certo vem no cabeçalho `accept` da própria resposta 401 e agora fica escrito no log. Outro 401/403 conta como recusa (código 1, tenta no dia seguinte). 
>
> **Aviso de leitura parada (21 dez 2026):** se a leitura das promoções de Lidl (>2 dias), Aldi ou Pingo Doce (>8) ou Continente (>4) parar, o Início e a página de promoções dizem "Lidl: promoções sem atualizar desde 16/12". Prazos e tamanho mínimo de uma leitura: `LEITURA` em `normaliza/promocoesLista.js`. Continente: conta também a leitura noturna, por isso só a falha das promoções de terça/sexta não se nota.

> **Continente e Auchan, tamanhos (16 dez 2026, `normaliza/tamanhoCatalogo.js`):** tinham o mesmo "1un" inventado (74,6 mil e 8,6 mil linhas). Regra: o tamanho só se guarda se estiver escrito na página ou no nome ("350(200)G" = peso escorrido, "80PASTILHAS", "… Kg" = preço ao quilo), ou se sair do €/kg que a loja publica; senão fica vazio. Corrigidas 82.125 linhas com `corrigir_1un_inventado.mjs` (cópia em `/home/dev/cont_auchan_1un_2026-12-16.json`). Medido em 1.206 linhas de talão distintas: 4 passam a ter candidato, 0 perdem, 135 mudam, quase todas para o produto certo (o "1un" contava como tamanho diferente e afastava os produtos do próprio Continente). O Auchan completa-se na releitura semanal; o Continente aos poucos, com a releitura noturna. **Mesmo defeito por corrigir:** lojas brasileiras (`harvest_vtex`), `importar_leclerc`, `scrape_jsonld`.
>
> **Pingo Doce (16 dez 2026):** releitura completa, 16.716 produtos, 11.962 com preço (os outros estão indisponíveis online).

> **Promoções do Pingo Doce e do Continente (16 dez 2026, `normaliza/promocaoPagina.js`):** a página do produto traz o preço anterior e a data de fim; a data de início não é publicada (grava-se o dia em que foi vista). Pingo Doce: vem na leitura semanal (Qua 01:00); de balança grava-se o €/kg. Continente: **Ter e Sex 13:00**, `PROMOCOES=1` — percorre as páginas de categoria e abre só os produtos em promoção ainda não conhecidos; cada categoria mostra só os primeiros 36 produtos. Promoções com saldo em cartão ficam de fora. O radarsuper.com foi avaliado e não adotado: folhetos só em imagem, recolhidos dos sites das próprias lojas.

> **Frescura medida (30 jun 2026):** farmácias/VTEX-BR/Continente frescos (≤3 d, nos crons); PT retalho (auchan/pingodoce/lidl/mercadona) estava 2-3 semanas velho → agora agendado; off_full 15 d (import único).
